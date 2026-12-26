-- 0406: a vendor payment can be made with the shop card.
-- GW-053. Run after 0405. Safe to run twice. No table data is changed.
-- Paste ALL of this into Supabase > SQL Editor and press Run.
--
-- What was wrong: a payment could be a check, cash, a wire, an ACH or "other", and "other"
-- came out of the bank account. Accessories are often bought on the shop card, which is
-- money owed to the card company (33000), not money out of the bank.

alter table public.vendor_manifest_payments drop constraint if exists vendor_manifest_payments_payment_method_check;
alter table public.vendor_manifest_payments add constraint vendor_manifest_payments_payment_method_check
  check (payment_method in ('ach', 'check', 'cash', 'card', 'wire', 'other'));

-- PROOF. Both rows should say ok = true.
select n, what, ok from (
  select 1 n, 'a payment can be made with the shop card' what,
    exists (select 1 from pg_constraint where conrelid = 'public.vendor_manifest_payments'::regclass and conname = 'vendor_manifest_payments_payment_method_check' and pg_get_constraintdef(oid) like '%card%') ok
  union all select 2, 'the old ways to pay still work',
    exists (select 1 from pg_constraint where conrelid = 'public.vendor_manifest_payments'::regclass and conname = 'vendor_manifest_payments_payment_method_check'
      and pg_get_constraintdef(oid) like '%ach%' and pg_get_constraintdef(oid) like '%check%' and pg_get_constraintdef(oid) like '%cash%' and pg_get_constraintdef(oid) like '%wire%' and pg_get_constraintdef(oid) like '%other%')
) z order by n;
