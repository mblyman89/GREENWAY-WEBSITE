-- scripts/recon/job-last-runs-0402-pg-check.sql  (GW-116 - migration 0402). One transaction, rolled back.
begin;
\i supabase/migrations/0402_job_last_runs.sql
\i supabase/migrations/0402_job_last_runs.sql
do $c$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(r, 'public.job_last_runs', 'select') and not has_table_privilege(r, 'public.job_last_runs', 'insert'), r || ' must not touch the job times';
  end loop;
  assert not has_table_privilege('service_role', 'public.job_last_runs', 'delete'), 'no deletes';
end $c$;
set local role service_role;
insert into public.job_last_runs (job, last_ok, last_good_at) values ('atm-sync', true, '2027-01-01T14:00:00Z');
insert into public.job_last_runs (job, last_ok, last_error) values ('atm-sync', false, 'no answer')
  on conflict (job) do update set last_ok = excluded.last_ok, last_error = excluded.last_error;
do $c$ begin
  assert (select not last_ok and last_good_at = '2027-01-01T14:00:00Z' from public.job_last_runs where job = 'atm-sync'), 'a failed run keeps the last good time';
  begin
    insert into public.job_last_runs (job, last_ok) values ('Bad Name', true);
    raise exception 'a bad name was allowed';
  exception when check_violation then null;
  end;
end $c$;
reset role;
\i supabase/rollbacks/0402_job_last_runs.rollback.sql
do $c$ begin assert to_regclass('public.job_last_runs') is null, 'the rollback removes it'; end $c$;
select 'JOB LAST RUNS 0402 CHECK PASSED' as result;
rollback;
