-- scripts/recon/pastime-dedupe-0376-pg-check.sql  (DEDUPE V2 - migration 0376)
-- ONE transaction, rolled back. Applies 0376 twice: on a database without the Pastime rows (CI) it is a
-- no-op; then seeds look-alike rows with the same ids and proves the vendor + brand merge and idempotence.
-- "DEDUPE 0376 CHECK PASSED" then ROLLBACK = all clear.
begin;

\i supabase/migrations/0376_pastime_dedupe.sql

do $$
declare
  vk uuid := '549946a1-ca6e-4103-b13b-dcf3328f656e'; vd uuid := '8f19a19f-d963-4b77-af84-6bdb52b1651b';
  bk uuid := '03e2ec1e-c2e5-49a3-a310-04cc66cea805'; bd uuid := '4df317b8-e84a-4946-9910-f7d912231b72';
  l1 uuid;
begin
  if not exists (select 1 from public.vendors where id = vk) then
    insert into public.vendors (id, display_name, slug, status) values (vk, '__0376 Pastime Brands__', '__0376-pb', 'published');
  end if;
  if not exists (select 1 from public.vendors where id = vd) then
    insert into public.vendors (id, display_name, slug, status) values (vd, '__0376 My Weed Bunny__', '__0376-mwb', 'published');
  end if;
  if not exists (select 1 from public.brands where id = bk) then
    insert into public.brands (id, display_name, slug, status, vendor_id) values (bk, '__0376 Pastime__', '__0376-p', 'published', vd);
  end if;
  if not exists (select 1 from public.brands where id = bd) then
    insert into public.brands (id, display_name, slug, status, vendor_id) values (bd, '__0376 Pasttime__', '__0376-pp', 'draft', vk);
  end if;
  insert into public.inventory_lots (brand_id, vendor_id) values (bd, vk) returning id into l1;
  -- rev 2: both cards hold the same BudAlerts slug (the owner's real failure on budalerts_brand_links_uq)
  delete from public.budalerts_brand_links where vendor_id in (vk, vd) and slug = 'zz-0376-slug';
  insert into public.budalerts_brand_links (vendor_id, slug, brand_name) values (vk, 'zz-0376-slug', 'x'), (vd, 'zz-0376-slug', 'x');
  perform set_config('dedupe0376.lot', l1::text, true);
end
$$;

\i supabase/migrations/0376_pastime_dedupe.sql
\i supabase/migrations/0376_pastime_dedupe.sql

do $$
declare
  vk uuid := '549946a1-ca6e-4103-b13b-dcf3328f656e'; vd uuid := '8f19a19f-d963-4b77-af84-6bdb52b1651b';
  bk uuid := '03e2ec1e-c2e5-49a3-a310-04cc66cea805'; bd uuid := '4df317b8-e84a-4946-9910-f7d912231b72';
begin
  assert (select merged_into_id from public.vendors where id = vd) = vk, 'My Weed Bunny merged into Pastime Brands';
  assert (select status::text from public.vendors where id = vd) = 'archived', 'old vendor archived, not deleted';
  assert (select vendor_id from public.brands where id = bk) = vk, 'Pastime brand now under Pastime Brands';
  assert (select merged_into_id from public.brands where id = bd) = bk, 'Pasttime merged into Pastime';
  assert (select brand_id from public.inventory_lots where id = current_setting('dedupe0376.lot')::uuid) = bk, 'lot follows to Pastime';
  assert exists (select 1 from public.brand_aliases where brand_id = bk), 'old brand name kept as alias';
  assert (select count(*) from public.budalerts_brand_links where slug = 'zz-0376-slug') = 1, 'one BudAlerts link kept, no collision';
  raise notice 'DEDUPE 0376 CHECK PASSED';
end
$$;

select 'DEDUPE 0376 CHECK PASSED';

rollback;
