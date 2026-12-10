-- 0375_vendor_brand_dedupe.sql - DEDUPE V1
-- Owner: "first assign those 35 or so products to their vendors, since we know them. Will you then combine all
-- vendors/ brands that show up more than once in our system ... so I only ever have to deal with one vendor for all
-- things related to that vendor."
--
-- 1. merge_brands(survivor, duplicates): the brand twin of merge_vendors_v2 (0350). One transaction: every brand_id
--    reference (found from the catalog, so a future table is covered too) moves to the survivor, brand media usages
--    follow, the survivor gap-fills empty fields, the duplicate's name is kept as a brand alias, and the duplicate is
--    ARCHIVED with merged_into_id (nothing deleted). Service role only.
-- 2. The 7 deliveries (33 review drafts) that came in with no vendor get the vendor their manifest label names.
--    R&B GROUP and TTL HOLDINGS were already merged into Dope Synergy, FIREBROS into Fire Bros.: those manifests
--    go to the surviving card and keep the sending license on the manifest (CCRS), the same as 0350 does.
-- 3. The live duplicates among CURRENT vendors/brands are combined (EVERI GREENE -> Everigreene; High Tide ->
--    HighTide; Rays Lemonade -> Ray's Lemonade; 4.20 Bar -> 420 Bar; Sub X -> SUBX).
--
-- Every step is guarded (only when both cards exist and are not already merged), so re-running is a no-op and a
-- database without these rows (CI) is untouched. Idempotent.

-- -- 1. brands.merged_into_id + merge_brands ------------------------------------
alter table public.brands add column if not exists merged_into_id uuid;
alter table public.brands add column if not exists merged_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'brands_merged_into_fk') then
    alter table public.brands
      add constraint brands_merged_into_fk foreign key (merged_into_id) references public.brands(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'brands_merged_into_not_self') then
    alter table public.brands
      add constraint brands_merged_into_not_self check (merged_into_id is null or merged_into_id <> id);
  end if;
end
$$;

create index if not exists idx_brands_merged_into on public.brands(merged_into_id) where merged_into_id is not null;

comment on column public.brands.merged_into_id is
  '0375 (DEDUPE V1): this brand card was merged into that one (archived, never deleted). Pickers hide merged cards.';

create or replace function public.merge_brands(survivor_id uuid, duplicate_ids uuid[])
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  survivor public.brands%rowtype;
  dup      public.brands%rowtype;
  dup_id   uuid;
  fk       record;
  n        integer;
  counts   jsonb := '{}'::jsonb;
  total    integer := 0;
begin
  if survivor_id is null then
    raise exception 'merge_brands: survivor_id is required';
  end if;
  if duplicate_ids is null or array_length(duplicate_ids, 1) is null then
    raise exception 'merge_brands: at least one duplicate brand id is required';
  end if;
  if survivor_id = any(duplicate_ids) then
    raise exception 'merge_brands: the surviving brand cannot also be listed as a duplicate';
  end if;
  if array_length(duplicate_ids, 1) > 4 then
    raise exception 'merge_brands: merge at most 4 duplicates per call (got %)', array_length(duplicate_ids, 1);
  end if;
  select * into survivor from public.brands where id = survivor_id;
  if not found then
    raise exception 'merge_brands: surviving brand % not found', survivor_id;
  end if;
  if survivor.merged_into_id is not null or survivor.status = 'archived' then
    raise exception 'merge_brands: "%" is archived or merged; pick a live brand card to keep', survivor.display_name;
  end if;
  foreach dup_id in array duplicate_ids loop
    select * into dup from public.brands where id = dup_id;
    if not found then
      raise exception 'merge_brands: duplicate brand % not found', dup_id;
    end if;
    if dup.merged_into_id is not null and dup.merged_into_id <> survivor_id then
      raise exception 'merge_brands: "%" was already merged into a different brand (%)', dup.display_name, dup.merged_into_id;
    end if;
  end loop;

  -- Every single-column FK to brands(id), straight from the catalog.
  for fk in
    select c.conrelid::regclass as tbl, cl.relname as tname, a.attname as col
      from pg_constraint c
      join pg_class cl     on cl.oid = c.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace
      join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.brands'::regclass
       and array_length(c.conkey, 1) = 1
       and ns.nspname = 'public'
       and not (cl.relname = 'brands' and a.attname = 'merged_into_id')
     order by cl.relname, a.attname
  loop
    execute format('update %s set %I = $1 where %I = any($2)', fk.tbl, fk.col, fk.col)
      using survivor_id, duplicate_ids;
    get diagnostics n = row_count;
    if n > 0 then
      counts := counts || jsonb_build_object(fk.tname, coalesce((counts->>fk.tname)::integer, 0) + n);
      total := total + n;
    end if;
  end loop;

  update public.media_usages set entity_id = survivor_id::text
   where entity_type = 'brand' and entity_id in (select d::text from unnest(duplicate_ids) d);
  get diagnostics n = row_count;
  if n > 0 then counts := counts || jsonb_build_object('media_usages', n); total := total + n; end if;

  foreach dup_id in array duplicate_ids loop
    select * into dup from public.brands where id = dup_id;

    update public.brands s set
      about              = coalesce(nullif(s.about, ''), nullif(dup.about, '')),
      mission_statement  = coalesce(nullif(s.mission_statement, ''), nullif(dup.mission_statement, '')),
      product_philosophy = coalesce(nullif(s.product_philosophy, ''), nullif(dup.product_philosophy, '')),
      website            = coalesce(nullif(s.website, ''), nullif(dup.website, '')),
      known_for          = coalesce(nullif(s.known_for, ''), nullif(dup.known_for, '')),
      house_style        = coalesce(nullif(s.house_style, ''), nullif(dup.house_style, '')),
      logo_media_id      = coalesce(s.logo_media_id, dup.logo_media_id),
      vendor_id          = coalesce(s.vendor_id, dup.vendor_id),
      social_json        = coalesce(dup.social_json, '{}'::jsonb) || coalesce(s.social_json, '{}'::jsonb),
      product_count      = s.product_count + coalesce(dup.product_count, 0)
    where s.id = survivor_id;

    insert into public.brand_aliases (brand_id, source_name, source_system)
    values (survivor_id, dup.display_name, 'merge')
    on conflict (source_system, source_name) do nothing;

    update public.brands set
      status         = 'archived',
      product_count  = 0,
      merged_into_id = survivor_id,
      merged_at      = coalesce(merged_at, now()),
      slug           = case when slug like '%-merged-%' then slug else slug || '-merged-' || left(dup_id::text, 8) end
    where id = dup_id;
  end loop;

  return jsonb_build_object('ok', true, 'survivor_id', survivor_id, 'duplicate_ids', to_jsonb(duplicate_ids),
                            'tables', counts, 'total_rows_repointed', total);
end;
$$;

revoke all on function public.merge_brands(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.merge_brands(uuid, uuid[]) to service_role;

comment on function public.merge_brands(uuid, uuid[]) is
  '0375 (DEDUPE V1): combine duplicate brand cards into one. Repoints every brand_id FK (catalog-driven) and brand media, keeps the old name as a brand alias, archives the duplicate with merged_into_id. Nothing deleted.';

-- A row written later against a merged brand (an old alias, a stale picker) lands on the survivor.
-- No column dependency (reads brand_id through jsonb), so the older rollbacks that drop brand_id still run.
create or replace function public.brand_follow_merge()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  b    uuid;
  cur  uuid;
  nxt  uuid;
  hops integer := 0;
begin
  b := nullif(to_jsonb(new)->>'brand_id', '')::uuid;
  if b is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and b is not distinct from nullif(to_jsonb(old)->>'brand_id', '')::uuid then
    return new;
  end if;
  cur := b;
  loop
    select merged_into_id into nxt from public.brands where id = cur;
    exit when nxt is null or nxt = cur or nxt = b;
    cur := nxt;
    hops := hops + 1;
    exit when hops >= 16;
  end loop;
  if cur = b then
    return new;
  end if;
  return jsonb_populate_record(new, jsonb_build_object('brand_id', cur));
end;
$$;

revoke all on function public.brand_follow_merge() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'inventory_lots', 'inbound_manifests', 'catalog_product_drafts', 'product_enrichments', 'kb_products',
    'kb_brands'
  ] loop
    if to_regclass('public.' || t) is not null
       and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = t and column_name = 'brand_id') then
      execute format('drop trigger if exists trg_brand_follow_merge on public.%I', t);
      execute format('create trigger trg_brand_follow_merge before insert or update on public.%I '
                     'for each row execute function public.brand_follow_merge()', t);
    end if;
  end loop;
end
$$;

-- -- 2. Deliveries that arrived with no vendor -----------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- GF41702900003427 GREEN NETWORK (7 drafts)
      ('4d1279ba-cacd-45cd-9cfe-6d06173d4cde'::uuid, '82783d5b-1d0f-4f5e-a520-e12a99cdc9b0'::uuid, null::text),
      -- 21141239310866109 / 21142206605495589 SOUTH BAY MASTER GROWERS (3 + 1 drafts)
      ('2d9892bb-4cd1-4553-921e-26592d23ff93'::uuid, '5f480ea7-97df-4f89-89e9-c3ac69e0e3a5'::uuid, null::text),
      ('1fedff96-9695-4905-b82b-67a565a73a13'::uuid, '5f480ea7-97df-4f89-89e9-c3ac69e0e3a5'::uuid, null::text),
      -- GF41261500006369 / 6833 / 11306 R&B GROUP (1 + 2 + 3 drafts) -> Dope Synergy (R&B GROUP 412615 was merged into it)
      ('ae10f612-2af8-43be-bb4d-f2e87542b3c4'::uuid, 'b243e60a-7b53-456e-bf80-dcd03b764130'::uuid, '412615'),
      ('1669ab76-d5eb-48b6-ba0a-66e328bd8dfc'::uuid, 'b243e60a-7b53-456e-bf80-dcd03b764130'::uuid, '412615'),
      ('58fc7ff0-ed5c-4237-ba7f-971f3f458619'::uuid, 'b243e60a-7b53-456e-bf80-dcd03b764130'::uuid, '412615'),
      -- GF43212800008925 TTL HOLDINGS LLC (16 drafts) -> Dope Synergy (TTL HOLDINGS 432128 was merged into it)
      ('0aeca5a9-1869-44f1-8e92-148a7199cebb'::uuid, 'b243e60a-7b53-456e-bf80-dcd03b764130'::uuid, '432128'),
      -- GF41602500008152 FIREBROS (lot only) -> Fire Bros. (FIREBROS 416025 was merged into it)
      ('3cda86e1-25de-40b9-9142-63babec7eb51'::uuid, 'f69231c1-18ef-4e19-92de-834dbb12352b'::uuid, '416025')
    ) as t(manifest_id, vendor_id, from_license)
  loop
    update public.inbound_manifests m
       set vendor_id = public.vendor_survivor_id(r.vendor_id),
           raw_payload = case
             when r.from_license is null
               or coalesce(nullif(btrim(m.raw_payload->>'from_license_number'), ''),
                           nullif(btrim(m.raw_payload->>'vendor_license'), '')) is not null
             then m.raw_payload
             else coalesce(m.raw_payload, '{}'::jsonb)
                  || jsonb_build_object('from_license_number', r.from_license, 'license_stamped_by', '0375 vendor dedupe')
           end
     where m.id = r.manifest_id
       and m.vendor_id is null
       and exists (select 1 from public.vendors v where v.id = r.vendor_id);
  end loop;
end
$$;

-- -- 3. Combine the live duplicates among current vendors and brands -------------
do $$
declare
  p record;
begin
  -- Vendors: Everigreene 431776 (33 lots, 4 manifests) <- EVERI GREENE 412840 (draft, nothing on it)
  for p in
    select * from (values
      ('c25873f0-0dfa-400e-ac5b-0f12db81f850'::uuid, '99baf1a9-ae72-4d6a-b93b-bfed9dbb7a75'::uuid)
    ) as t(survivor, dup)
  loop
    if exists (select 1 from public.vendors where id = p.survivor and merged_into_id is null and status <> 'archived')
       and exists (select 1 from public.vendors where id = p.dup and merged_into_id is null) then
      perform public.merge_vendors_v2(p.survivor, array[p.dup]);
    end if;
  end loop;

  for p in
    select * from (values
      -- HighTide (46 lots) <- High Tide (1 lot)
      ('b881a86a-8d34-428c-b23c-3fc72e0c8b59'::uuid, '37b42cd3-15e3-410e-8615-dbbdfc37948d'::uuid),
      -- Ray's Lemonade <- Rays Lemonade (same vendor, Dogtown Pioneers)
      ('fcf16ad9-d729-4ef4-8ecf-ab5e27588a60'::uuid, '69d17f75-bbf4-4b72-8bcf-009e45b0a2a4'::uuid),
      -- 420 Bar <- 4.20 Bar (same vendor, Evergreen Herbal)
      ('27210f66-cbfe-4c19-8505-26653ab7cfb1'::uuid, '55534951-4437-4dc9-8fb5-d42d75d86e62'::uuid),
      -- SUBX (34 lots) <- Sub X (0 lots, unlisted vendor)
      ('aac44ba7-aeea-498f-a042-cf383dcf704c'::uuid, '1bf71f7e-2177-4702-996c-c39375a4e738'::uuid)
    ) as t(survivor, dup)
  loop
    if exists (select 1 from public.brands where id = p.survivor and merged_into_id is null and status <> 'archived')
       and exists (select 1 from public.brands where id = p.dup and merged_into_id is null) then
      perform public.merge_brands(p.survivor, array[p.dup]);
    end if;
  end loop;
end
$$;
