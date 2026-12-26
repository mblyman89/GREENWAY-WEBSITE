-- scripts/recon/shop-card-0406-pg-check.sql  (GW-053). One transaction, rolled back.
begin;
\i supabase/migrations/0406_shop_card_payments.sql
\i supabase/migrations/0406_shop_card_payments.sql
insert into public.noncannabis_invoices (id, invoice_number, vendor_name, invoice_date, total_minor_units, status)
  values ('00000000-0000-4000-8000-000000000406', 'T-406', 'Test Glass', '2027-01-05', 3000, 'open');
insert into public.vendor_manifest_payments (noncannabis_invoice_id, vendor_name, manifest_number, amount_minor_units, owed_minor_units, is_partial, payment_method)
  values ('00000000-0000-4000-8000-000000000406', 'Test Glass', 'T-406', 3000, 3000, false, 'card');
do $c$ begin
  begin
    insert into public.vendor_manifest_payments (noncannabis_invoice_id, vendor_name, manifest_number, amount_minor_units, owed_minor_units, is_partial, payment_method)
      values ('00000000-0000-4000-8000-000000000406', 'Test Glass', 'T-406', 1, 3000, true, 'barter');
    raise exception 'an unknown way to pay was allowed';
  exception when check_violation then null;
  end;
end $c$;
select 'SHOP CARD 0406 CHECK PASSED' as result;
rollback;
