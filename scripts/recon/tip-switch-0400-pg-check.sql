-- scripts/recon/tip-switch-0400-pg-check.sql  (GW-154 - migration 0400)
-- Behavioural check with every migration applied. One transaction, rolled back.
begin;
\i supabase/migrations/0400_tip_switch.sql
\i supabase/migrations/0400_tip_switch.sql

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
    assert not has_table_privilege(r, 'public.payroll_tip_switch', 'select') and not has_table_privilege(r, 'public.payroll_tip_switch', 'insert'), r || ' must not touch the switch';
  end loop;
  assert not has_table_privilege('service_role', 'public.payroll_tip_switch', 'delete') and not has_any_column_privilege('service_role', 'public.payroll_tip_switch', 'update'), 'choices are never edited';
  assert (select relrowsecurity from pg_class where oid = 'public.payroll_tip_switch'::regclass), 'row security on';
  assert not exists (select 1 from public.payroll_tip_switch), 'a new database starts with the switch off';
end $c$;

set local role service_role;
insert into public.payroll_tip_switch (tax_tips, from_payday, reason, set_by, set_by_name) values
  (true, '2027-02-05', 'try it', gen_random_uuid(), 'Owner'), (false, '2027-02-05', 'back to off', gen_random_uuid(), 'Owner');
select pg_temp.refused($q$insert into public.payroll_tip_switch (tax_tips, from_payday, reason, set_by, set_by_name) values (true, '2026-12-01', 'too early', gen_random_uuid(), 'Owner')$q$, '%payday_chk%');
select pg_temp.refused($q$insert into public.payroll_tip_switch (tax_tips, from_payday, reason, set_by, set_by_name) values (true, '2027-02-05', '  ', gen_random_uuid(), 'Owner')$q$, '%reason_chk%');
select pg_temp.refused($q$update public.payroll_tip_switch set tax_tips = true$q$, '%permission denied%');
select pg_temp.refused($q$delete from public.payroll_tip_switch$q$, '%permission denied%');
do $c$ begin
  assert (select not tax_tips from public.payroll_tip_switch order by saved_seq desc limit 1), 'the last choice saved is last';
end $c$;
reset role;

insert into public.payroll_runs (id, label, pay_date) values ('00000000-0000-4000-8000-0000000a0400', '0400 check', '2027-02-05');
insert into public.payroll_run_lines (run_id, employee_name, net_pay_cents) values ('00000000-0000-4000-8000-0000000a0400', 'Test', 100);
do $c$ begin
  assert (select cash_tips_cents = 0 and oasdi_tips_cents = 0 and overtime_premium_cents is null from public.payroll_run_lines where run_id = '00000000-0000-4000-8000-0000000a0400'), 'a line saved without tips says 0';
end $c$;
select pg_temp.refused($q$update public.payroll_run_lines set oasdi_tips_cents = 1 where run_id = '00000000-0000-4000-8000-0000000a0400'$q$, '%tips_chk%');
select pg_temp.refused($q$update public.payroll_run_lines set cash_tips_cents = -1 where run_id = '00000000-0000-4000-8000-0000000a0400'$q$, '%tips_chk%');

\i supabase/rollbacks/0400_tip_switch.rollback.sql
do $c$ begin
  assert (select not tax_tips from public.payroll_tip_switch order by saved_seq desc limit 1), 'the rollback leaves it off';
  assert not has_table_privilege('service_role', 'public.payroll_tip_switch', 'insert'), 'the rollback locks it';
end $c$;

select 'TIP SWITCH 0400 CHECK PASSED' as result;
rollback;
