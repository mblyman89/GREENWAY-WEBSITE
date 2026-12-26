-- scripts/recon/dated-pay-rates-0398-pg-check.sql  (GW-140 - migration 0398)
-- ONE transaction, rolled back. Applies 0398 twice, then gives a raise, corrects it and saves the setup form again.
begin;
\i supabase/migrations/0398_dated_pay_rates.sql
\i supabase/migrations/0398_dated_pay_rates.sql
do $$
declare
  e uuid; a uuid; b uuid; r jsonb; ok boolean; n integer; v_role text; per uuid; boss uuid := gen_random_uuid();
  w4 jsonb := '{"form_year":2026,"filing_status":"single_or_married_filing_separately","step2_multiple_jobs":false,"step3_annual_credit_cents":0,"step4a_other_income_cents":0,"step4b_deductions_cents":0,"step4c_extra_per_period_cents":0,"exempt_from_federal_income_tax":false,"signed_on":"2025-03-01","effective_from":"2025-03-01","employee_signed":true}';
  pay jsonb;
begin
  insert into public.employees (full_name) values ('Test Person') returning id into e;
  select code into v_role from public.gl_payroll_labor_roles order by code limit 1;
  pay := jsonb_build_object('basis','hourly','hourly_rate_milli_cents',1713000,'pay_frequency','biweekly','labor_role_code',v_role,'cogs_split_basis_points',0,'effective_from','2025-03-01','minimum_wage_milli_cents_at_hire',1713000);
  perform public.employee_setup_replace_forms(e, w4, pay);
  select id into a from public.employee_pay where employee_id = e and is_current;
  assert a is not null, 'setup saves a pay record';
  insert into auth.users (id, email) values (boss, 'm0398@x.test');
  insert into public.staff_profiles (id, email, role, active) values (boss, 'm0398@x.test', 'owner', true)
    on conflict (id) do update set role = excluded.role, active = excluded.active;
  insert into public.pay_periods (label, start_date, end_date, pay_date, pay_frequency, quarter, tax_year, status, approved_by, approved_at)
  values ('check', '2031-12-22', '2032-01-04', '2032-01-09', 'biweekly', 1, 2032, 'approved', boss, now()) returning id into per;

  r := public.employee_pay_set_rate(e, a, 1773000, '2032-01-01', 1773000, 'minimum wage');
  b := (r->>'pay_id')::uuid;
  assert (select effective_to = '2031-12-31' and not is_current from public.employee_pay where id = a), 'the old rate ends the day before';
  assert (select is_current and effective_from = '2032-01-01' and labor_role_code = v_role from public.employee_pay where id = b), 'the new rate starts on its day and keeps the job';
  assert (select status = 'planned' from public.pay_periods where id = per), 'the approval came off';

  ok := false; begin perform public.employee_pay_set_rate(e, a, 1900000, '2032-02-01', 1773000, null); exception when others then ok := sqlerrm like 'PAY_RATE_CHANGED%'; end;
  assert ok, 'a stale page cannot save';
  ok := false; begin perform public.employee_pay_set_rate(e, b, 1900000, '2031-06-01', 1773000, null); exception when others then ok := sqlerrm like 'PAY_RATE_ORDER%'; end;
  assert ok, 'a raise cannot start before the newest one';
  ok := false; begin perform public.employee_pay_set_rate(e, b, 1700000, '2032-02-01', 1773000, null); exception when others then ok := sqlerrm like 'PAY_RATE_LOW%'; end;
  assert ok, 'under the minimum is refused';

  perform public.employee_pay_set_rate(e, b, 1800000, '2032-01-01', 1773000, 'typed wrong');
  assert (select effective_to is null and not is_current from public.employee_pay where id = b), 'a corrected rate gets no end date, so it is never used';

  perform public.employee_setup_replace_forms(e, w4, pay || '{"hourly_rate_milli_cents":1800000}');
  assert (select effective_from = '2032-01-01' and hourly_rate_milli_cents = 1800000 from public.employee_pay where employee_id = e and is_current), 'saving setup again keeps the raise day';
  select count(*) into n from public.employee_w4 where employee_id = e and is_current;
  assert n = 1, 'one current W-4';

  ok := false; begin perform public.employee_setup_replace_forms(e, w4, pay || '{"hourly_rate_milli_cents":1713000}'); exception when others then ok := sqlerrm like 'PAY_RATE_USE_RAISES%'; end;
  assert ok, 'the setup form cannot undo a raise';

  -- A bad pay record leaves the W-4 and the pay record as they were.
  select id into a from public.employee_pay where employee_id = e and is_current;
  ok := false; begin perform public.employee_setup_replace_forms(e, w4, pay || '{"basis":"nonsense"}'); exception when others then ok := true; end;
  assert ok and (select is_current from public.employee_pay where id = a), 'a failed save changes nothing';
  raise notice 'DATED PAY RATES 0398 CHECK PASSED';
end
$$;
select 'DATED PAY RATES 0398 CHECK PASSED';
rollback;
