/**
 * src/lib/inventory/brand-fixer-store.ts  (VB S3)  SERVER-ONLY.
 *
 * Reads and writes for the "Vendors & brands" fixer page
 * (/admin/inventory/brands). The owner, verbatim: "add a page that you access
 * from main inventory page. This new page has a drop down selector, as well as
 * filters, to select a vendor to fix, edit, add brands, and then check off
 * which products belong to which brand."
 *
 * Every decision lives in the pure cores:
 *   - brand-suggest-core.ts  name-based suggestions (never writes)
 *   - brand-assign-core.ts   the ONE bulk brand write plan
 * This file gathers rows in BATCHES (standing rule 18: chunked reads, never a
 * query per lot) and applies the plan in the documented order
 * (docs/VENDOR-BRAND-CONNECTIVITY.md section 5):
 *   lots -> approved drafts -> enrichment brand overlay -> published + staged
 *   cards. The caller revalidates the public surfaces and audits.
 * A failed READ writes nothing; a failed WRITE is reported in plain words.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { chunkedIn, pagedAllChecked } from "@/lib/supabase/chunked-in";
import { getPublishedVersion } from "@/lib/pos/menu-version";
import { ONBOARDED_VARIANT_SUFFIX, lotKeyFromVariantId } from "@/lib/pos/variant-lot-core";
import type { DetailsCard, SiblingLotFacts } from "@/lib/inventory/lot-details-propagation-core";
import { planBrandAssign, type AssignLot, type BrandAssignPlan } from "@/lib/inventory/brand-assign-core";
import type { SuggestAlias, SuggestBrand } from "@/lib/inventory/brand-suggest-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type FixerLot = {
  id: string;
  posProductKey: string | null;
  productName: string | null;
  brandId: string | null;
  vendorId: string | null;
  onHand: number;
  status: string;
  lotCode: string | null;
  createdAt: string;
};

const LOT_COLS = "id, pos_product_key, product_name, brand_id, vendor_id, on_hand_qty, status, lot_code, created_at";
type LotRow = {
  id: string;
  pos_product_key: string | null;
  product_name: string | null;
  brand_id: string | null;
  vendor_id: string | null;
  on_hand_qty: number | string | null;
  status: string;
  lot_code: string | null;
  created_at: string;
};
const toLot = (r: LotRow): FixerLot => ({
  id: r.id,
  posProductKey: r.pos_product_key,
  productName: r.product_name,
  brandId: r.brand_id,
  vendorId: r.vendor_id,
  onHand: Number(r.on_hand_qty ?? 0) || 0,
  status: r.status,
  lotCode: r.lot_code,
  createdAt: r.created_at,
});

/** Every lot of one vendor (paged, complete or flagged). vendorId "none" = lots with no vendor. */
export async function readVendorLots(vendorId: string): Promise<{ ok: true; lots: FixerLot[]; complete: boolean } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "The database is not configured here." };
  const admin = createSupabaseAdminClient();
  const res = await pagedAllChecked<LotRow>(async (from, to) => {
    let q = admin.from("inventory_lots").select(LOT_COLS).order("id", { ascending: true }).range(from, to);
    q = vendorId === "none" ? q.is("vendor_id", null) : q.eq("vendor_id", vendorId);
    const { data, error } = await q;
    return error ? { rows: [], ok: false } : { rows: (data ?? []) as unknown as LotRow[], ok: true };
  }, { maxRows: 20000 });
  if (!res.verdict.complete && res.rows.length === 0) return { ok: false, error: `The products could not be read (${res.verdict.message}).` };
  return { ok: true, lots: res.rows.map(toLot), complete: res.verdict.complete };
}

/** Lots by id (chunked). */
async function readLotsById(admin: Admin, ids: readonly string[]): Promise<LotRow[]> {
  return chunkedIn<string, LotRow>(ids, async (chunk, from, to) => {
    const { data, error } = await admin.from("inventory_lots").select(LOT_COLS).in("id", chunk).order("id").range(from, to);
    if (error) throw new Error(`the products could not be read (${error.message})`);
    return (data ?? []) as unknown as LotRow[];
  });
}

/** Every brand (id, name, home vendor) and every remembered alias. */
export async function readBrandsAndAliases(): Promise<{ brands: SuggestBrand[]; aliases: SuggestAlias[]; complete: boolean }> {
  if (!isSupabaseServiceConfigured) return { brands: [], aliases: [], complete: false };
  const admin = createSupabaseAdminClient();
  const b = await pagedAllChecked<SuggestBrand>(async (from, to) => {
    const { data, error } = await admin.from("brands").select("id, display_name, vendor_id").order("id").range(from, to);
    return error ? { rows: [], ok: false } : { rows: (data ?? []) as SuggestBrand[], ok: true };
  });
  const a = await pagedAllChecked<SuggestAlias>(async (from, to) => {
    const { data, error } = await admin.from("brand_aliases").select("id, brand_id, source_name").order("id").range(from, to);
    return error ? { rows: [], ok: false } : { rows: (data ?? []) as SuggestAlias[], ok: true };
  });
  return { brands: b.rows, aliases: a.rows, complete: b.verdict.complete && a.verdict.complete };
}

/**
 * VB S7: on-hand stock per vendor for the vendor picker: lots on hand, how many
 * distinct brands those lots carry, and how many have no brand.
 */
export type VendorStock = { onHand: number; brands: number; missing: number };
export async function readVendorStockCounts(): Promise<{ byVendor: Map<string, VendorStock>; noVendor: number; ok: boolean }> {
  const out = { byVendor: new Map<string, VendorStock>(), noVendor: 0, ok: false };
  if (!isSupabaseServiceConfigured) return out;
  const admin = createSupabaseAdminClient();
  type R = { id: string; vendor_id: string | null; brand_id: string | null };
  const res = await pagedAllChecked<R>(async (from, to) => {
    const { data, error } = await admin
      .from("inventory_lots")
      .select("id, vendor_id, brand_id")
      .gt("on_hand_qty", 0)
      .order("id")
      .range(from, to);
    return error ? { rows: [], ok: false } : { rows: (data ?? []) as R[], ok: true };
  }, { maxRows: 40000 });
  const brandSets = new Map<string, Set<string>>();
  for (const r of res.rows) {
    if (!r.vendor_id) {
      if (!r.brand_id) out.noVendor += 1;
      continue;
    }
    const cur = out.byVendor.get(r.vendor_id) ?? { onHand: 0, brands: 0, missing: 0 };
    cur.onHand += 1;
    if (r.brand_id) {
      const set = brandSets.get(r.vendor_id) ?? new Set<string>();
      set.add(r.brand_id);
      brandSets.set(r.vendor_id, set);
      cur.brands = set.size;
    } else cur.missing += 1;
    out.byVendor.set(r.vendor_id, cur);
  }
  out.ok = res.verdict.complete;
  return out;
}

type CardRow = {
  id: string;
  menu_version_id: string;
  source_item_id: string;
  name: string;
  product_name: string | null;
  brand_name: string | null;
  vendor_name: string | null;
  strain_name: string | null;
  description: string | null;
};
const CARD_COLS = "id, menu_version_id, source_item_id, name, product_name, brand_name, vendor_name, strain_name, description";

/**
 * Every published + intake-staged card that sells any of these keys (own key
 * or "<key>-onboarded" variant), with all variant ids. Batched: one versions
 * read, then chunked .in() reads.
 */
async function loadCardsForKeys(admin: Admin, keys: readonly string[]): Promise<(DetailsCard & { cardId: string })[]> {
  if (keys.length === 0) return [];
  const versions = await admin.from("menu_versions").select("id, status, import_id").in("status", ["published", "staged"]);
  if (versions.error) throw new Error(`the live menu could not be read (${versions.error.message})`);
  const statusById = new Map<string, string>();
  for (const v of (versions.data ?? []) as { id: string; status: string; import_id: string | null }[]) {
    if (v.status === "published" || (v.status === "staged" && v.import_id === null)) statusById.set(v.id, v.status);
  }
  const versionIds = [...statusById.keys()];
  if (versionIds.length === 0) return [];

  const own = await chunkedIn<string, CardRow>(keys, async (chunk, from, to) => {
    const { data, error } = await admin.from("menu_items").select(CARD_COLS).in("menu_version_id", versionIds).in("source_item_id", chunk).order("id").range(from, to);
    if (error) throw new Error(`the website cards could not be read (${error.message})`);
    return (data ?? []) as unknown as CardRow[];
  });
  const onboardIds = keys.map((k) => `${k}${ONBOARDED_VARIANT_SUFFIX}`);
  const viaVariant = await chunkedIn<string, { menu_item_id: string }>(onboardIds, async (chunk, from, to) => {
    const { data, error } = await admin.from("menu_variants").select("id, menu_item_id").in("source_variant_id", chunk).order("id").range(from, to);
    if (error) throw new Error(`the website cards could not be read (${error.message})`);
    return (data ?? []) as { menu_item_id: string }[];
  });
  const byId = new Map<string, CardRow>();
  for (const r of own) byId.set(r.id, r);
  const extra = [...new Set(viaVariant.map((r) => r.menu_item_id))].filter((id) => !byId.has(id));
  if (extra.length > 0) {
    const rows = await chunkedIn<string, CardRow>(extra, async (chunk, from, to) => {
      const { data, error } = await admin.from("menu_items").select(CARD_COLS).in("id", chunk).in("menu_version_id", versionIds).order("id").range(from, to);
      if (error) throw new Error(`the mastered cards could not be read (${error.message})`);
      return (data ?? []) as unknown as CardRow[];
    });
    for (const r of rows) byId.set(r.id, r);
  }
  const ids = [...byId.keys()];
  const vars = await chunkedIn<string, { menu_item_id: string; source_variant_id: string }>(ids, async (chunk, from, to) => {
    const { data, error } = await admin.from("menu_variants").select("id, menu_item_id, source_variant_id").in("menu_item_id", chunk).order("id").range(from, to);
    if (error) throw new Error(`the card sizes could not be read (${error.message})`);
    return (data ?? []) as { menu_item_id: string; source_variant_id: string }[];
  });
  const varsByCard = new Map<string, string[]>();
  for (const v of vars) {
    const list = varsByCard.get(v.menu_item_id) ?? [];
    list.push(v.source_variant_id);
    varsByCard.set(v.menu_item_id, list);
  }
  return [...byId.values()].map((r) => ({
    cardId: r.id,
    id: r.id,
    versionStatus: statusById.get(r.menu_version_id) ?? "staged",
    sourceItemId: r.source_item_id,
    name: r.name,
    productName: r.product_name,
    brandName: r.brand_name,
    vendorName: r.vendor_name,
    strainName: r.strain_name,
    description: r.description,
    variantSourceIds: varsByCard.get(r.id) ?? [],
  }));
}

export type BrandAssignOutcome = {
  plan: BrandAssignPlan | null;
  lotsWritten: number;
  draftsWritten: number;
  enrichmentsWritten: number;
  cardsWritten: { published: number; staged: number };
  errors: string[];
  websiteChanged: boolean;
};

/**
 * THE single write path for giving lots a brand (VB S3). `brand.id` null
 * clears the brand. Never throws.
 */
export async function assignBrandToLots(input: { lotIds: readonly string[]; brand: { id: string | null; name: string | null }; actorId: string | null }): Promise<BrandAssignOutcome> {
  const out: BrandAssignOutcome = { plan: null, lotsWritten: 0, draftsWritten: 0, enrichmentsWritten: 0, cardsWritten: { published: 0, staged: 0 }, errors: [], websiteChanged: false };
  if (!isSupabaseServiceConfigured) {
    out.errors.push("the database is not configured here");
    return out;
  }
  const admin = createSupabaseAdminClient();
  let plan: BrandAssignPlan;
  try {
    const rows = await readLotsById(admin, input.lotIds);
    const brandIds = [...new Set(rows.map((r) => r.brand_id).filter((x): x is string => Boolean(x)))];
    const names = new Map<string, string>();
    if (brandIds.length > 0) {
      const { data, error } = await admin.from("brands").select("id, display_name").in("id", brandIds);
      if (error) throw new Error(`the brands could not be read (${error.message})`);
      for (const b of (data ?? []) as { id: string; display_name: string }[]) names.set(b.id, b.display_name);
    }
    const lots: AssignLot[] = rows.map((r) => ({ id: r.id, posProductKey: r.pos_product_key, brandId: r.brand_id, brandName: r.brand_id ? names.get(r.brand_id) ?? null : null }));
    const selectedIds = new Set(lots.map((l) => l.id));
    const keys = [...new Set(lots.map((l) => (l.posProductKey ?? "").trim()).filter(Boolean))];
    const cards = await loadCardsForKeys(admin, keys);

    // Siblings: every lot under any key on those cards that is NOT ticked.
    const sibKeys = new Set<string>(keys);
    for (const c of cards) {
      if (c.sourceItemId) sibKeys.add(c.sourceItemId);
      for (const v of c.variantSourceIds) {
        const k = lotKeyFromVariantId(v);
        if (k) sibKeys.add(k);
      }
    }
    const sibRows = await chunkedIn<string, { id: string; pos_product_key: string; vendor_id: string | null; brand_id: string | null; strain_name: string | null; strain_type: string | null }>(
      [...sibKeys],
      async (chunk, from, to) => {
        const { data, error } = await admin.from("inventory_lots").select("id, pos_product_key, vendor_id, brand_id, strain_name, strain_type").in("pos_product_key", chunk).order("id").range(from, to);
        if (error) throw new Error(`the other lots on these cards could not be read (${error.message})`);
        return (data ?? []) as { id: string; pos_product_key: string; vendor_id: string | null; brand_id: string | null; strain_name: string | null; strain_type: string | null }[];
      },
    );
    const siblings = new Map<string, SiblingLotFacts>();
    for (const r of sibRows) {
      if (selectedIds.has(r.id)) continue;
      const cur = siblings.get(r.pos_product_key);
      // A disagreeing brand wins the summary, so the card is protected.
      const keep = cur && cur.brandId !== null && cur.brandId !== input.brand.id;
      if (!cur || (!keep && r.brand_id !== null)) {
        siblings.set(r.pos_product_key, { strainType: r.strain_type, strainName: r.strain_name, vendorId: r.vendor_id, brandId: r.brand_id });
      }
    }

    const drafts = await chunkedIn<string, { id: string; lot_id: string; brand_name: string | null }>([...selectedIds], async (chunk, from, to) => {
      const { data, error } = await admin.from("catalog_product_drafts").select("id, lot_id, brand_name").in("lot_id", chunk).eq("status", "approved").order("id").range(from, to);
      if (error) throw new Error(`the onboarding records could not be read (${error.message})`);
      return (data ?? []) as { id: string; lot_id: string; brand_name: string | null }[];
    });
    const enrich = await chunkedIn<string, { pos_product_key: string; brand_id: string | null }>(keys, async (chunk, from, to) => {
      const { data, error } = await admin.from("product_enrichments").select("pos_product_key, brand_id").in("pos_product_key", chunk).order("pos_product_key").range(from, to);
      if (error) throw new Error(`the product enrichments could not be read (${error.message})`);
      return (data ?? []) as { pos_product_key: string; brand_id: string | null }[];
    });

    plan = planBrandAssign({
      lots,
      brand: input.brand,
      cards,
      siblings,
      drafts: drafts.map((d) => ({ id: d.id, lotId: d.lot_id, brandName: d.brand_name })),
      enrichments: enrich.map((e) => ({ posProductKey: e.pos_product_key, brandId: e.brand_id })),
    });
    out.plan = plan;
  } catch (err) {
    out.errors.push(`${err instanceof Error ? err.message : String(err)}; nothing was changed`);
    return out;
  }

  // 1. Lots (chunked .in update).
  for (let i = 0; i < plan.lotIds.length; i += 200) {
    const chunk = plan.lotIds.slice(i, i + 200);
    const { data, error } = await admin.from("inventory_lots").update({ brand_id: input.brand.id, updated_by: input.actorId }).in("id", chunk).select("id");
    if (error) out.errors.push(`${chunk.length} product(s) kept their old brand (${error.message})`);
    else out.lotsWritten += ((data as unknown[] | null) ?? []).length;
  }
  // 2. Approved drafts (the next delivery recalls the brand).
  const draftIds = plan.draftPatches.map((d) => d.id);
  for (let i = 0; i < draftIds.length; i += 200) {
    const chunk = draftIds.slice(i, i + 200);
    const { data, error } = await admin.from("catalog_product_drafts").update({ brand_name: input.brand.name, brand_id: input.brand.id }).in("id", chunk).select("id");
    if (error) out.errors.push(`the onboarding memory was not updated (${error.message})`);
    else out.draftsWritten += ((data as unknown[] | null) ?? []).length;
  }
  // 3. Enrichment overlay (existing rows only; never creates enrichments).
  for (let i = 0; i < plan.enrichmentKeys.length; i += 200) {
    const chunk = plan.enrichmentKeys.slice(i, i + 200);
    const { data, error } = await admin.from("product_enrichments").update({ brand_id: input.brand.id }).in("pos_product_key", chunk).select("pos_product_key");
    if (error) out.errors.push(`the product enrichment brand was not updated (${error.message})`);
    else {
      out.enrichmentsWritten += ((data as unknown[] | null) ?? []).length;
      if (out.enrichmentsWritten > 0) out.websiteChanged = true;
    }
  }
  // 4. Cards (published + staged). Few per click; one update each (patches differ).
  for (const p of plan.cardPatches) {
    const { error } = await admin.from("menu_items").update(p.patch).eq("id", p.id);
    if (error) {
      out.errors.push(`a ${p.versionStatus} website card was not updated (${error.message})`);
      continue;
    }
    if (p.versionStatus === "published") out.cardsWritten.published += 1;
    else out.cardsWritten.staged += 1;
    out.websiteChanged = true;
  }
  return out;
}

/**
 * Remember a product-name prefix as an alias of the brand, so the suggester
 * (and anyone reading brand_aliases) knows "Rove" -> the Rove brand next time.
 * Idempotent (unique source_system + source_name). Best effort.
 */
export async function rememberBrandPrefix(brandId: string, phrase: string): Promise<boolean> {
  const name = phrase.trim();
  if (!isSupabaseServiceConfigured || !brandId || name.length < 2 || name.length > 80) return false;
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("brand_aliases")
    .upsert({ brand_id: brandId, source_name: name, source_system: "product-prefix" }, { onConflict: "source_system,source_name", ignoreDuplicates: true });
  return !error;
}

/**
 * VB S6: which of these product keys have a card on the PUBLISHED menu.
 * `/admin/products/<key>` calls notFound() for any other key (fix-link
 * contract rule 4), so the fixer and the vendor page link a key that is not
 * live to Product onboarding instead. A failed read returns null: callers
 * then link nowhere rather than to a page that may 404.
 */
export async function liveCardKeys(keys: readonly (string | null)[]): Promise<Set<string> | null> {
  const want = [...new Set(keys.filter((k): k is string => Boolean(k)))];
  if (want.length === 0) return new Set();
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  // The same version the product page reads (getPublishedVersion), so a key
  // listed here never lands on its notFound().
  const published = await getPublishedVersion().catch(() => null);
  if (!published) return null;
  const versionId = published.id;
  try {
    const rows = await chunkedIn<string, { source_item_id: string }>(want, async (chunk, from, to) => {
      const { data, error } = await admin.from("menu_items").select("source_item_id").eq("menu_version_id", versionId).in("source_item_id", chunk).order("source_item_id").range(from, to);
      if (error) throw new Error(error.message);
      return (data ?? []) as { source_item_id: string }[];
    });
    return new Set(rows.map((r) => r.source_item_id));
  } catch {
    return null;
  }
}
