-- scripts/recon/payroll-sage-parity-0380-pg-check.sql  (PS1 - migration 0380)
-- ONE transaction, rolled back. Applies 0380 twice (idempotent), then proves the shape.
begin;

\i supabase/migrations/0380_payroll_sage_parity.sql
\i supabase/migrations/0380_payroll_sage_parity.sql

do $$
declare ok boolean := false; eid uuid;
begin
  insert into public.annual_form_comparisons (tax_year, form, source, figures) values (2026, '940', 'sage', '{"l3": 100}');
  begin
    insert into public.annual_form_comparisons (tax_year, form, source) values (2026, '941', 'sage');
  exception when check_violation then ok := true;
  end;
  assert ok, 'form 940/w3 only';
  ok := false;
  begin
    insert into public.annual_form_comparisons (tax_year, form, source) values (2026, '940', 'sage');
  exception when unique_violation then ok := true;
  end;
  assert ok, 'one row per year/form/source';

  insert into public.employees (full_name) values ('Parity Check') returning id into eid;
  update public.employees set gender = 'female', ethnicity = 'asian', employee_type = 'part_time',
    personal_email = 'a@b.co', phone_mobile = '360-555-0100', emergency_contact_name = 'X' where id = eid;
  ok := false;
  begin
    update public.employees set gender = 'guess' where id = eid;
  exception when check_violation then ok := true;
  end;
  assert ok, 'gender values checked';
  ok := false;
  begin
    update public.employees set personal_email = 'nope' where id = eid;
  exception when check_violation then ok := true;
  end;
  assert ok, 'email shape checked';

  insert into public.employee_sage_accounts (employee_id, side, field_key, liability_account, expense_account)
    values (eid, 'employer', 'soc_sec_er', '23400', '72000');
  ok := false;
  begin
    insert into public.employee_sage_accounts (employee_id, side, field_key) values (eid, 'boss', 'gross');
  exception when check_violation then ok := true;
  end;
  assert ok, 'side employee/employer only';
  raise notice 'PAYROLL SAGE PARITY 0380 CHECK PASSED';
end
$$;

select 'PAYROLL SAGE PARITY 0380 CHECK PASSED';

rollback;
