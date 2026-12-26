-- Rollback for 0406_shop_card_payments.sql
-- Takes the shop card back off the list. If a card payment is already recorded this refuses and changes nothing.
begin;
alter table public.vendor_manifest_payments drop constraint if exists vendor_manifest_payments_payment_method_check;
alter table public.vendor_manifest_payments add constraint vendor_manifest_payments_payment_method_check
  check (payment_method in ('ach', 'check', 'cash', 'wire', 'other'));
commit;
