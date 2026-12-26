-- Rollback for 0398_dated_pay_rates.sql (GW-140). Rates already saved stay on file.
-- The Raises card and the payroll setup form stop saving until 0398 is run again.
drop function if exists public.employee_pay_set_rate(uuid, uuid, bigint, date, bigint, text);
drop function if exists public.employee_setup_replace_forms(uuid, jsonb, jsonb);
notify pgrst, 'reload schema';
