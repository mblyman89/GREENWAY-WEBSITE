-- scripts/recon/payroll-rate-notices-0390-pg-check.sql  (BA-13 - migration 0390)
-- ONE transaction, rolled back. Applies 0390 twice (idempotent), then proves the shape.
begin;

\i supabase/migrations/0390_payroll_rate_notices.sql
\i supabase/migrations/0390_payroll_rate_notices.sql

do $$
declare
  ok boolean;
  who uuid := '00000000-0000-4000-8000-000000000001';
begin
  insert into public.payroll_rate_notices (agency, rate_year, total_rate, part_a, part_b, notice_date, entered_by)
    values ('esd', 2027, 440, 410, 30, '2026-12-10', who);

  ok := false;
  begin
    insert into public.payroll_rate_notices (agency, rate_year, total_rate, part_a, part_b, notice_date, entered_by)
      values ('lni', 2027, 55931, 16445, 39485, '2026-12-10', who);
  exception when check_violation then ok := true;
  end;
  assert ok, 'the parts must add to the printed total';

  ok := false;
  begin
    insert into public.payroll_rate_notices (agency, rate_year, total_rate, part_a, part_b, notice_date, entered_by)
      values ('esd', 2027, 440, 410, 30, '2026-12-10', who);
  exception when unique_violation then ok := true;
  end;
  assert ok, 'one row per agency, year and revision';

  ok := false;
  begin
    insert into public.payroll_rate_notices (agency, rate_year, revision, total_rate, part_a, part_b, notice_date, entered_by)
      values ('esd', 2027, 2, 450, 420, 30, '2026-12-10', who);
  exception when check_violation then ok := true;
  end;
  assert ok, 'a correction needs a reason';

  insert into public.payroll_rate_notices (agency, rate_year, revision, total_rate, part_a, part_b, notice_date, correction_reason, entered_by)
    values ('esd', 2027, 2, 450, 420, 30, '2026-12-10', 'typed the wrong digit', who);

  ok := false;
  begin
    insert into public.payroll_rate_notices (agency, rate_year, total_rate, part_a, part_b, notice_date, entered_by)
      values ('esd', 2026, 400, 370, 30, '2025-12-10', who);
  exception when check_violation then ok := true;
  end;
  assert ok, '2026 is already built in';

  assert not has_table_privilege('service_role', 'public.payroll_rate_notices', 'UPDATE'), 'never edited';
  assert not has_table_privilege('service_role', 'public.payroll_rate_notices', 'DELETE'), 'never deleted';
  assert has_table_privilege('service_role', 'public.payroll_rate_notices', 'INSERT'), 'service role may add';
  assert not has_table_privilege('authenticated', 'public.payroll_rate_notices', 'SELECT'), 'signed-in users cannot read';
  assert not has_table_privilege('anon', 'public.payroll_rate_notices', 'SELECT'), 'public cannot read';
  raise notice 'RATE NOTICES 0390 CHECK PASSED';
end
$$;

select 'RATE NOTICES 0390 CHECK PASSED';

rollback;
