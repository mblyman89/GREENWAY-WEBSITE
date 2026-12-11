-- scripts/recon/bo-tax-rates-0381-pg-check.sql  (migration 0381)
-- ONE transaction, rolled back. "BO RATES 0381 CHECK PASSED" then ROLLBACK = all clear.
begin;
do $$
declare
  n int;
begin
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'tax_settings'
     and column_name in ('bo_retailing_rate_millionths', 'bo_service_rate_millionths');
  assert n = 2, 'both B&O rate columns exist';
  insert into public.tax_settings (id) values (true) on conflict (id) do nothing;
  select count(*) into n from public.tax_settings
   where id and bo_retailing_rate_millionths = 4710 and bo_service_rate_millionths = 15000;
  assert n = 1, 'defaults are the filed July 2026 rates';
  begin
    update public.tax_settings set bo_service_rate_millionths = 200000 where id;
    raise exception 'out-of-range rate was ACCEPTED';
  exception when check_violation then null;
  end;
  assert has_table_privilege('service_role', 'public.tax_settings', 'select'), 'service_role reads tax_settings';
  assert has_table_privilege('service_role', 'public.tax_settings', 'update'), 'service_role updates tax_settings';
  raise notice 'BO RATES 0381 CHECK PASSED';
end $$;
rollback;
