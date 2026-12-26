-- scripts/recon/officer-coverage-0409-pg-check.sql  (GW-101 - migration 0409)
-- Behavioural check with every migration applied. One transaction, rolled back.
begin;
\i supabase/migrations/0409_officer_coverage.sql
\i supabase/migrations/0409_officer_coverage.sql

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
    assert not has_table_privilege(r, 'public.payroll_officer_coverage', 'select') and not has_table_privilege(r, 'public.payroll_officer_coverage', 'insert'), r || ' must not touch the answers';
  end loop;
  assert not exists (select 1 from public.payroll_officer_coverage), 'a new database starts with no answer';
end $c$;

set local role service_role;
insert into public.payroll_officer_coverage (covered, officer_ids, from_payday, answer_date, answer, set_by, set_by_name) values
  (false, array[gen_random_uuid()], '2027-01-08', '2026-12-30', 'ESD said no election is on file', gen_random_uuid(), 'Owner'),
  (true, '{}', '2027-04-02', '2027-02-01', 'Election accepted', gen_random_uuid(), 'Owner');
select pg_temp.refused($q$insert into public.payroll_officer_coverage (covered, officer_ids, from_payday, answer_date, answer, set_by, set_by_name) values (false, '{}', '2027-01-08', '2026-12-30', 'nobody named', gen_random_uuid(), 'Owner')$q$, '%officers_chk%');
select pg_temp.refused($q$insert into public.payroll_officer_coverage (covered, officer_ids, from_payday, answer_date, answer, set_by, set_by_name) values (true, '{}', '2026-12-24', '2026-12-30', 'too early', gen_random_uuid(), 'Owner')$q$, '%payday_chk%');
select pg_temp.refused($q$insert into public.payroll_officer_coverage (covered, officer_ids, from_payday, answer_date, answer, set_by, set_by_name) values (true, '{}', '2027-01-08', '2026-12-30', ' ', gen_random_uuid(), 'Owner')$q$, '%answer_chk%');
select pg_temp.refused($q$update public.payroll_officer_coverage set covered = true$q$, '%permission denied%');
select pg_temp.refused($q$delete from public.payroll_officer_coverage$q$, '%permission denied%');
reset role;

insert into public.payroll_runs (id, label, pay_date) values ('00000000-0000-4000-8000-0000000a0409', '0409 check', '2027-02-05');
insert into public.payroll_run_lines (run_id, employee_name, net_pay_cents) values ('00000000-0000-4000-8000-0000000a0409', 'Test', 100);
do $c$ begin
  assert (select not wa_suta_excluded from public.payroll_run_lines where run_id = '00000000-0000-4000-8000-0000000a0409'), 'a line counts as covered unless it says otherwise';
end $c$;

\i supabase/rollbacks/0409_officer_coverage.rollback.sql
do $c$ begin
  assert (select covered from public.payroll_officer_coverage order by saved_seq desc limit 1), 'the rollback charges everyone again';
  assert not has_table_privilege('service_role', 'public.payroll_officer_coverage', 'insert'), 'the rollback locks it';
end $c$;

select 'OFFICER COVERAGE 0409 CHECK PASSED' as result;
rollback;
