-- scripts/recon/sage-bridge-0377-pg-check.sql  (SB1 - migration 0377)
-- ONE transaction, rolled back. Applies 0377 twice (idempotent), then proves the shape.
begin;

\i supabase/migrations/0377_sage_bridge.sql
\i supabase/migrations/0377_sage_bridge.sql

do $$
declare v uuid; ok boolean := false;
begin
  insert into public.sage_accounts (account_id, description) values ('zz-10000-GRNWY', 'Cash') on conflict do nothing;
  assert exists (select 1 from public.sage_accounts where account_id = 'zz-10000-GRNWY'), 'chart row stored';
  insert into public.vendors (display_name, slug, status, vendor_kind) values ('__0377 Lowes__', '__0377-lowes', 'published', 'non_cannabis') returning id into v;
  begin
    update public.vendors set vendor_kind = 'bogus' where id = v;
  exception when check_violation then ok := true;
  end;
  assert ok, 'vendor_kind check enforced';
  insert into public.sage_bank_rules (merchant_key, direction, vendor_id, gl_account) values ('LOWES', 'out', v, '70000');
  ok := false;
  begin
    insert into public.sage_bank_rules (merchant_key, direction, gl_account) values ('LOWES', 'out', '70001');
  exception when unique_violation then ok := true;
  end;
  assert ok, 'one rule per merchant + direction';
  assert (select count(*) from information_schema.columns where table_schema = 'public'
          and ((table_name = 'accounting_settings' and column_name in ('sage_excise_agency_id','sage_state_tax_agency_id','sage_local_tax_agency_id','sage_time_activity_item_id','sage_time_pay_level','sage_time_recorded_by'))
            or (table_name = 'plaid_accounts' and column_name = 'sage_cash_account')
            or (table_name = 'employees' and column_name = 'sage_employee_id'))) = 8, 'new columns present';
  assert exists (select 1 from information_schema.tables where table_name = 'sage_bank_assignments'), 'assignments table';
  raise notice 'SAGE BRIDGE 0377 CHECK PASSED';
end
$$;

select 'SAGE BRIDGE 0377 CHECK PASSED';

rollback;
