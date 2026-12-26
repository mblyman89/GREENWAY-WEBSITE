-- scripts/recon/lunch-choices-0401-pg-check.sql  (GW-155 - migration 0401)
-- Behavioural check with every migration applied. One transaction, rolled back.
begin;
\i supabase/migrations/0401_lunch_choices.sql
\i supabase/migrations/0401_lunch_choices.sql

create function pg_temp.refused(p_sql text, p_like text) returns void language plpgsql as $f$
begin
  begin
    execute p_sql;
  exception when others then
    assert sqlerrm like p_like, format('expected %s, got %s', p_like, sqlerrm);
    return;
  end;
  raise exception 'expected % but it was allowed: %', p_like, p_sql;
end $f$;

do $c$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(r, 'public.lunch_choices', 'select') and not has_table_privilege(r, 'public.lunch_choices', 'insert'), r || ' must not touch the choices';
  end loop;
  assert not has_table_privilege('service_role', 'public.lunch_choices', 'delete') and not has_any_column_privilege('service_role', 'public.lunch_choices', 'update'), 'choices are never edited';
  assert (select relrowsecurity from pg_class where oid = 'public.lunch_choices'::regclass), 'row security on';
  assert not exists (select 1 from public.lunch_choices), 'a new database starts with lunch breaks as normal';
end $c$;

set local role service_role;
insert into public.lunch_choices (skips_lunch, from_day, note, set_by, set_by_name) values (true, '2027-01-04', 'staff asked', gen_random_uuid(), 'Owner');
select pg_temp.refused($q$insert into public.lunch_choices (skips_lunch, from_day, note, set_by, set_by_name) values (true, '2027-01-04', '  ', gen_random_uuid(), 'Owner')$q$, '%note_chk%');
select pg_temp.refused($q$insert into public.lunch_choices (skips_lunch, from_day, signed_on, note, set_by, set_by_name) values (true, '2027-01-04', '2027-01-03', 'store row', gen_random_uuid(), 'Owner')$q$, '%signed_chk%');
select pg_temp.refused($q$insert into public.lunch_choices (employee_id, skips_lunch, from_day, note, set_by, set_by_name) values (gen_random_uuid(), true, '2027-01-04', 'nobody', gen_random_uuid(), 'Owner')$q$, '%foreign key%');
select pg_temp.refused($q$update public.lunch_choices set skips_lunch = false$q$, '%permission denied%');
select pg_temp.refused($q$delete from public.lunch_choices$q$, '%permission denied%');
reset role;

\i supabase/rollbacks/0401_lunch_choices.rollback.sql
do $c$ begin
  assert (select not skips_lunch from public.lunch_choices where employee_id is null order by saved_seq desc limit 1), 'the rollback turns it off';
  assert not has_table_privilege('service_role', 'public.lunch_choices', 'insert'), 'the rollback locks it';
end $c$;

select 'LUNCH CHOICES 0401 CHECK PASSED' as result;
rollback;
