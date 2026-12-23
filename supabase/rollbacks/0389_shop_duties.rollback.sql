-- Rollback for 0389_shop_duties.sql (D-LIST-2 S5).
-- DESTROYS the shop duty catalog, every check-off and every supply report.
-- Only run it to undo the migration on a database where nothing was recorded.
drop trigger if exists trg_shop_duty_completions_fixed on public.shop_duty_completions;
drop trigger if exists trg_shop_duty_completions_guard on public.shop_duty_completions;
drop trigger if exists trg_shop_supply_requests_guard on public.shop_supply_requests;
drop trigger if exists trg_shop_duties_guard on public.shop_duties;
drop table if exists public.shop_duty_completions;
drop table if exists public.shop_supply_requests;
drop table if exists public.shop_duties;
drop function if exists public.shop_duty_completions_fixed();
drop function if exists public.shop_duties_guard();
delete from public.site_settings where key = 'shop_duty_nag';
