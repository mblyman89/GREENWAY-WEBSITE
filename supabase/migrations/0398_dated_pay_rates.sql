-- 0398_dated_pay_rates.sql   (GW-140)
--
-- A raise gets a start day. The old rate is closed the day before and kept, so
-- each day worked can be paid at its own rate and the rates stay on file for
-- three years (WAC 296-126-050(2)(a)).
--
-- Two functions, no table change, no data change. Safe to run again.
--   employee_pay_set_rate          a raise, or a correction of the newest rate
--   employee_setup_replace_forms   the setup form's W-4 and pay record together,
--                                  so a failure can never leave somebody with none

create or replace function public.employee_pay_set_rate(
  p_employee_id uuid,
  p_expected_pay_id uuid,
  p_hourly_rate_milli_cents bigint,
  p_starts_on date,
  p_minimum_wage_milli_cents bigint,
  p_note text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cur public.employee_pay%rowtype;
  v_closed date;
  v_new uuid;
  v_reopened integer;
begin
  select * into cur from public.employee_pay where employee_id = p_employee_id and is_current for update;
  if not found then
    raise exception 'PAY_RATE_NONE: no pay record is on file for this person' using errcode = 'raise_exception';
  end if;
  if cur.id <> p_expected_pay_id then
    raise exception 'PAY_RATE_CHANGED: the pay record changed since the page was opened' using errcode = 'raise_exception';
  end if;
  if cur.basis <> 'hourly' then
    raise exception 'PAY_RATE_SALARY: this person is on a salary' using errcode = 'raise_exception';
  end if;
  if p_hourly_rate_milli_cents is null or p_minimum_wage_milli_cents is null or p_starts_on is null
     or p_hourly_rate_milli_cents < p_minimum_wage_milli_cents then
    raise exception 'PAY_RATE_LOW: the rate is missing or under the minimum wage' using errcode = 'raise_exception';
  end if;
  select max(effective_to) into v_closed from public.employee_pay where employee_id = p_employee_id and not is_current;
  if p_starts_on < cur.effective_from or p_starts_on <= v_closed then
    raise exception 'PAY_RATE_ORDER: a later rate is already on file' using errcode = 'raise_exception';
  end if;

  -- Same start day: the newest rate was wrong, so it is replaced and gets no end
  -- date. Later start day: the old rate was right until the day before.
  update public.employee_pay
     set is_current = false,
         effective_to = case when p_starts_on = cur.effective_from then null else p_starts_on - 1 end,
         updated_at = now()
   where id = cur.id;

  insert into public.employee_pay (employee_id, basis, hourly_rate_milli_cents, annual_salary_cents, pay_frequency,
    labor_role_code, cogs_split_basis_points, effective_from, minimum_wage_milli_cents_at_hire, is_current, notes)
  values (cur.employee_id, 'hourly', p_hourly_rate_milli_cents, null, cur.pay_frequency,
    cur.labor_role_code, cur.cogs_split_basis_points, p_starts_on, p_minimum_wage_milli_cents, true, nullif(btrim(p_note), ''))
  returning id into v_new;

  -- An approval was given to the old numbers.
  update public.pay_periods set status = 'planned', approved_by = null, approved_at = null
   where status = 'approved' and end_date >= p_starts_on;
  get diagnostics v_reopened = row_count;

  return jsonb_build_object('pay_id', v_new, 'reopened', v_reopened);
end
$$;

create or replace function public.employee_setup_replace_forms(p_employee_id uuid, p_w4 jsonb, p_pay jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  w public.employee_w4%rowtype;
  p public.employee_pay%rowtype;
  v_from date;
begin
  w := jsonb_populate_record(null::public.employee_w4, p_w4);
  p := jsonb_populate_record(null::public.employee_pay, p_pay);

  update public.employee_w4 set is_current = false, updated_at = now() where employee_id = p_employee_id and is_current;
  insert into public.employee_w4 (employee_id, form_year, filing_status, step2_multiple_jobs, step3_annual_credit_cents,
    step4a_other_income_cents, step4b_deductions_cents, step4c_extra_per_period_cents, exempt_from_federal_income_tax,
    legacy_allowances, signed_on, effective_from, employee_signed, is_current)
  values (p_employee_id, w.form_year, w.filing_status, w.step2_multiple_jobs, w.step3_annual_credit_cents,
    w.step4a_other_income_cents, w.step4b_deductions_cents, w.step4c_extra_per_period_cents, w.exempt_from_federal_income_tax,
    w.legacy_allowances, w.signed_on, w.effective_from, w.employee_signed, true);

  -- Somebody who already had a raise keeps the day it started. A rate on file is
  -- never changed here: this form has no start day, so earlier days would be
  -- worked out again at the new rate, and a coming raise would be lost.
  if exists (select 1 from public.employee_pay c where c.employee_id = p_employee_id and c.is_current and c.basis = 'hourly'
               and p.basis = 'hourly' and c.hourly_rate_milli_cents <> p.hourly_rate_milli_cents) then
    raise exception 'PAY_RATE_USE_RAISES: change this rate in the Raises section' using errcode = 'raise_exception';
  end if;
  select effective_from into v_from from public.employee_pay
   where employee_id = p_employee_id and is_current
     and exists (select 1 from public.employee_pay h where h.employee_id = p_employee_id and h.effective_to is not null);
  update public.employee_pay set is_current = false, updated_at = now() where employee_id = p_employee_id and is_current;
  insert into public.employee_pay (employee_id, basis, hourly_rate_milli_cents, annual_salary_cents, pay_frequency,
    labor_role_code, cogs_split_basis_points, effective_from, minimum_wage_milli_cents_at_hire, is_current)
  values (p_employee_id, p.basis, p.hourly_rate_milli_cents, p.annual_salary_cents, p.pay_frequency,
    p.labor_role_code, p.cogs_split_basis_points, coalesce(v_from, p.effective_from), p.minimum_wage_milli_cents_at_hire, true);
  return 2;
end
$$;

revoke all on function public.employee_pay_set_rate(uuid, uuid, bigint, date, bigint, text) from public, anon, authenticated;
revoke all on function public.employee_setup_replace_forms(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.employee_pay_set_rate(uuid, uuid, bigint, date, bigint, text) to service_role;
grant execute on function public.employee_setup_replace_forms(uuid, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';

-- PROOF. Both rows should say ok = true.
select what, ok from (
  select 'raises can be saved, by the server only' as what,
         has_function_privilege('service_role', 'public.employee_pay_set_rate(uuid, uuid, bigint, date, bigint, text)', 'execute')
         and not has_function_privilege('authenticated', 'public.employee_pay_set_rate(uuid, uuid, bigint, date, bigint, text)', 'execute') as ok
  union all
  select 'the setup form saves in one step, by the server only',
         has_function_privilege('service_role', 'public.employee_setup_replace_forms(uuid, jsonb, jsonb)', 'execute')
         and not has_function_privilege('authenticated', 'public.employee_setup_replace_forms(uuid, jsonb, jsonb)', 'execute')
) z;
