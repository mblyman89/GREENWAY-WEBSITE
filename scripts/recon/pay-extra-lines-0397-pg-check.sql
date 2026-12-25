-- scripts/recon/pay-extra-lines-0397-pg-check.sql  (GW-102 - migration 0397)
-- ONE transaction, rolled back. Applies 0397 twice (idempotent), then proves the shape.
begin;

\i supabase/migrations/0397_pay_extra_lines.sql
\i supabase/migrations/0397_pay_extra_lines.sql

do $$
declare
  n int;
begin
  select count(*) into n from pg_constraint where conrelid = 'public.pay_extra_lines'::regclass and contype = 'c';
  assert n = 5, 'kind, amount, holiday hours, note and take-back rules are on';
  select count(*) into n from pg_constraint where conrelid = 'public.pay_extra_lines'::regclass and contype = 'f';
  assert n = 1, 'tied to a real person';
  select count(*) into n from pg_indexes where indexname = 'pay_extra_lines_no_double_idx';
  assert n = 1, 'a double press cannot save twice';
  assert has_table_privilege('service_role', 'public.pay_extra_lines', 'SELECT'), 'service role may read';
  assert has_table_privilege('service_role', 'public.pay_extra_lines', 'INSERT'), 'service role may add';
  assert not has_table_privilege('service_role', 'public.pay_extra_lines', 'DELETE'), 'never deleted';
  assert not has_column_privilege('service_role', 'public.pay_extra_lines', 'amount_cents', 'UPDATE'), 'amount never edited';
  assert has_column_privilege('service_role', 'public.pay_extra_lines', 'void_reason', 'UPDATE'), 'can be taken back';
  assert not has_table_privilege('authenticated', 'public.pay_extra_lines', 'SELECT'), 'signed-in users cannot read';
  assert not has_table_privilege('anon', 'public.pay_extra_lines', 'SELECT'), 'public cannot read';
  raise notice 'PAY EXTRA LINES 0397 CHECK PASSED';
end
$$;

select 'PAY EXTRA LINES 0397 CHECK PASSED';

rollback;
