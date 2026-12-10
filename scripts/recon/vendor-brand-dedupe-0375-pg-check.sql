-- scripts/recon/vendor-brand-dedupe-0375-pg-check.sql  (DEDUPE V1 - migration 0375)
-- ONE transaction, rolled back. Applies 0375 twice (idempotent), then proves merge_brands:
--   * repoints a lot and a draft from the duplicate brand to the survivor, keeps the old name as an alias,
--     archives the duplicate with merged_into_id (nothing deleted);
--   * a lot written later against the merged brand lands on the survivor (trigger);
--   * refuses an archived survivor and the survivor listed as its own duplicate;
--   * only service_role may execute it.
-- "DEDUPE 0375 CHECK PASSED" then ROLLBACK = all clear.
begin;

\i supabase/migrations/0375_vendor_brand_dedupe.sql
\i supabase/migrations/0375_vendor_brand_dedupe.sql

do $$
declare
  a uuid; b uuid; l1 uuid; l2 uuid; d1 uuid; r jsonb; ok boolean;
begin
  assert has_function_privilege('service_role', 'public.merge_brands(uuid, uuid[])', 'execute'), 'service_role merges';
  assert not has_function_privilege('anon', 'public.merge_brands(uuid, uuid[])', 'execute'), 'anon cannot merge';
  assert not has_function_privilege('authenticated', 'public.merge_brands(uuid, uuid[])', 'execute'), 'authenticated cannot merge';

  insert into public.brands (display_name, slug, status) values ('__0375 Keep__', '__0375-keep', 'published') returning id into a;
  insert into public.brands (display_name, slug, status, about) values ('__0375 Dup__', '__0375-dup', 'draft', 'from dup') returning id into b;
  insert into public.inventory_lots (brand_id) values (b) returning id into l1;
  insert into public.catalog_product_drafts (brand_id) values (b) returning id into d1;

  r := public.merge_brands(a, array[b]);
  assert (r->>'ok')::boolean, 'merge ok';
  assert (select brand_id from public.inventory_lots where id = l1) = a, 'lot moved to survivor';
  assert (select brand_id from public.catalog_product_drafts where id = d1) = a, 'draft moved to survivor';
  assert (select status::text from public.brands where id = b) = 'archived', 'duplicate archived';
  assert (select merged_into_id from public.brands where id = b) = a, 'merged_into_id stamped';
  assert (select about from public.brands where id = a) = 'from dup', 'survivor gap-filled';
  assert exists (select 1 from public.brand_aliases where brand_id = a and source_name = '__0375 Dup__'), 'old name kept as alias';

  insert into public.inventory_lots (brand_id) values (b) returning id into l2;
  assert (select brand_id from public.inventory_lots where id = l2) = a, 'late row follows the merge';

  r := public.merge_brands(a, array[b]);  -- re-merging the same pair is harmless
  assert (r->>'ok')::boolean, 're-merge ok';

  ok := false;
  begin perform public.merge_brands(b, array[a]); exception when others then ok := position('archived or merged' in sqlerrm) > 0; end;
  assert ok, 'archived survivor refused';
  ok := false;
  begin perform public.merge_brands(a, array[a]); exception when others then ok := position('cannot also be listed' in sqlerrm) > 0; end;
  assert ok, 'self merge refused';

  raise notice 'DEDUPE 0375 CHECK PASSED';
end
$$;

select 'DEDUPE 0375 CHECK PASSED';

rollback;
