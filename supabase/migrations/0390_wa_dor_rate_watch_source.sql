-- ============================================================================
-- 0390 - WA DOR TAX-RATE WATCH SOURCE (BA-9)
--
-- WHY. Owner: "make sure all tax rates and such are recorded in the system
-- and are verified by authoritative sources ... monitor any and all tax/rate
-- changes."
--
-- WHAT. One row in regulatory_sources so the daily regulatory-watch cron's
-- tax-rate check (WA DOR address-rate lookup for 4851 Geiger Rd SE, loc. code
-- 1802, plus the verified rate schedule in tax-rate-verification-core.ts)
-- shows under "Watched sources" with its last-checked time. Findings land as
-- regulatory_items with source_key 'wa-dor-rates'. No new table, no new
-- feature: the existing Regulatory Watch carries it.
--
-- Idempotent.
-- ============================================================================

insert into public.regulatory_sources (source_key, label, url, kind, notes) values
  ('wa-dor-rates',
   'WA DOR sales & B&O tax rates (store address)',
   'https://webgis.dor.wa.gov/webapi/AddressRates.aspx?output=xml&addr=4851%20Geiger%20Rd%20SE&city=Port%20Orchard&zip=98367',
   'feed',
   'Daily: DOR address-rate lookup (state + Port Orchard local, loc. code 1802) and the verified rate schedule are compared to Settings > Tax. Any mismatch or upcoming change becomes an item here.')
on conflict (source_key) do nothing;
