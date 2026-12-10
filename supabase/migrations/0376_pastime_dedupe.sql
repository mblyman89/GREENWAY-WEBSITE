-- 0376_pastime_dedupe.sql - DEDUPE V2
-- Owner: "My weed bunny should go under pastime brands."
--
-- 1. Vendor: My Weed Bunny (license 412031, 0 lots, 0 deliveries, brand "Pastime") is merged into
--    Pastime Brands (license 441644, 69 lots, 10 deliveries) with merge_vendors_v2 (0350): its brand moves,
--    its name and license are kept as vendor aliases, the old card is archived (nothing deleted).
-- 2. Brand: the misspelled "Pasttime" (69 lots, draft) is merged into "Pastime" (published, slug pastime)
--    with merge_brands (0375): every lot/draft follows, "Pasttime" is kept as a brand alias.
--
-- Every step is guarded (only when both cards exist and are not already merged), so re-running is a no-op
-- and a database without these rows (CI) is untouched. Idempotent.
-- Rev 2: drops the duplicate BudAlerts link (same slug) before the vendor merge (owner hit budalerts_brand_links_uq).

do $$
declare
  v_keep constant uuid := '549946a1-ca6e-4103-b13b-dcf3328f656e'; -- Pastime Brands
  v_dup  constant uuid := '8f19a19f-d963-4b77-af84-6bdb52b1651b'; -- My Weed Bunny
  b_keep constant uuid := '03e2ec1e-c2e5-49a3-a310-04cc66cea805'; -- Pastime
  b_dup  constant uuid := '4df317b8-e84a-4946-9910-f7d912231b72'; -- Pasttime
begin
  if exists (select 1 from public.vendors where id = v_keep and merged_into_id is null and status <> 'archived')
     and exists (select 1 from public.vendors where id = v_dup and merged_into_id is null) then
    -- Fix: both cards carry a BudAlerts link with slug 'pastime'; budalerts_brand_links_uq (vendor_id, slug)
    -- would collide when the link is re-pointed. The keeper already has it (snapshots are keyed by slug),
    -- so the duplicate's identical link is dropped first. Other slugs (none today) still move.
    delete from public.budalerts_brand_links d
     where d.vendor_id = v_dup
       and exists (select 1 from public.budalerts_brand_links k where k.vendor_id = v_keep and k.slug = d.slug);
    perform public.merge_vendors_v2(v_keep, array[v_dup]);
  end if;

  if exists (select 1 from public.brands where id = b_keep and merged_into_id is null and status <> 'archived')
     and exists (select 1 from public.brands where id = b_dup and merged_into_id is null) then
    perform public.merge_brands(b_keep, array[b_dup]);
  end if;
end
$$;
