-- 0381_bo_tax_rates.sql
--
-- Owner, verbatim: "I also need the atm revenue to be shown in the reports and
-- to be included in the sales tax calculation. it is an additional b&o tax on
-- other revenue ... maybe just give me a way to enter the rate I use somewhere
-- appropriate in the back office."
--
-- Adds the two WA B&O rates to the existing tax_settings singleton (Settings ->
-- Tax), next to excise / state / local. Stored in MILLIONTHS of the base
-- (bo-tax-core.ts: 0.004710 = 4710) because B&O rates are not whole basis
-- points. Defaults are the rates on the owner's filed July 2026 return
-- (bo-tax-core.ts DEFAULT_BO_RATES):
--   Retailing                                      0.004710 -> 4710
--   Service and Other Activities (ATM surcharge)   0.015000 -> 15000
--
-- Idempotent. Adds columns only: tax_settings' existing grants (0030 / 0190)
-- are unchanged and still govern these columns (rule 15). Owner applies
-- manually in the SQL editor.
alter table public.tax_settings
  add column if not exists bo_retailing_rate_millionths integer not null default 4710;
alter table public.tax_settings
  add column if not exists bo_service_rate_millionths integer not null default 15000;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tax_settings_bo_rates_range') then
    alter table public.tax_settings
      add constraint tax_settings_bo_rates_range
      check (bo_retailing_rate_millionths between 0 and 100000
         and bo_service_rate_millionths between 0 and 100000);
  end if;
end $$;

comment on column public.tax_settings.bo_retailing_rate_millionths is
  'WA B&O Retailing rate x 1,000,000 (0.004710 = 4710). Settings -> Tax.';
comment on column public.tax_settings.bo_service_rate_millionths is
  'WA B&O Service and Other Activities rate x 1,000,000 (0.015000 = 15000); applies to ATM surcharge income. Settings -> Tax.';
