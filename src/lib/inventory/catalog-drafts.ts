/**
 * src/lib/inventory/catalog-drafts.ts
 *
 * POS Slice 8 — when a received lot doesn't match a product in the published
 * menu, we seed a DRAFT catalog product (from the transfer JSON + COA) so an
 * employee can validate and later publish it. Standing rule: machine output is
 * never auto-live — drafts must be approved by a human.
 */
import "server-only";
import { SAMPLE_NOT_FOR_SALE_MESSAGE, isSampleLot } from "@/lib/inventory/sample-lot-core";
import { unitWeightGrams } from "@/lib/catalog/serving-facts-view-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { strainSlug } from "@/lib/catalog/slug-core";
import { usableCount } from "@/lib/supabase/read-completeness-core";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";
import { getPublishedVersion } from "@/lib/pos/menu-version";
// S14: the onboarding list's query plan, picker filter and counts (pure).
import {
  DRAFT_LEGACY_LIMIT,
  PICKER_MAX_MANIFESTS,
  buildDraftListPlan,
  isPastEndError,
  pickerManifestFilter,
  pickerSinceIso,
  summarizeManifestDrafts,
  type DraftListInput,
  type DraftListPlan,
  type ManifestDraftCounts,
  type PickerManifestRow,
} from "@/lib/catalog/onboarding-list-core";
import {
  classifyInsertError,
  planDraftSeeding,
  type SeedLotInput,
} from "@/lib/inventory/draft-seed-core";
// S05 - stamp identity at the door (see identity-stamp-core.ts).
import { identityForLot } from "@/lib/catalog/product-identity-core";
import {
  identityKeyForStorage,
  isMissingIdentityColumnError,
  withoutIdentityColumns,
} from "@/lib/catalog/identity-columns-core";
import {
  IDENTITY_STAMP_ENV,
  LIVE_MENU_IDENTITY_COLUMNS,
  buildLiveIdentityIndex,
  identityStampEnabled,
  type LiveMenuRow,
  type LotIdentityStamp,
} from "@/lib/inventory/identity-stamp-core";
import { isPromotableLot } from "@/lib/inventory/manifest-kb-bridge-core";
import {
  assessDraftClassification,
  validateClassificationChoice,
} from "@/lib/inventory/draft-approval-gate-core";
// SLICE 18-0: the COMPLIANCE classification gate. Product Onboarding is the
// only classification step a RECEIVED lot can reach - fact review is scoped to
// an import_id, which a manifest-sourced lot never has.
import { extractNameFacts } from "@/lib/inventory/fact-extraction-core";
// SLICE L5 — the SAME derivation draft-injection-core.ts runs at injection
// time. catalog_product_drafts stores no net_volume_ml, so the gate must ask
// the question injection would otherwise have answered with silence.
import {
  deriveNetVolumeMl,
  deriveNetWeightGrams,
} from "@/lib/compliance/liquid-volume-derivation-core";
import {
  assessReceivingClassification,
  validateReceivingClassificationChoice,
  // SLICE L5 — the volume gate. Same module, same fail-closed discipline.
  assessReceivingVolume,
  validateReceivingVolumeChoice,
  RECEIVING_CLASSIFICATION_PROVENANCE,
} from "@/lib/inventory/receiving-classification-core";
// SLICE 18E: mirror the approver's compliance answers back onto the LOT row as
// provenance. Pure policy; the write below obeys it. See migration 0219 - this
// is a paper trail, never enforcement.
import { planClassificationMirror } from "@/lib/inventory/classification-mirror-core";
import { LOT_STRAIN_TYPE_HUMAN_PROVENANCE, planLotStrainTypeMirror } from "@/lib/inventory/intake-lot-facts-core";
import {
  ONBOARDING_PICK_PROVENANCE,
  ONBOARDING_PROVENANCE_KEYS,
  effectiveHouseType,
  effectiveStrainType,
  planLotStrainFill,
  recallOnboardingPicks,
  submittedPickProvenance,
  type EffectiveStrain,
  type PriorOnboardingPick,
} from "@/lib/inventory/onboarding-recall-core";
import {
  resolveWebsiteCategories,
  resolveWebsiteCategoryForLot,
} from "@/lib/inventory/website-category-resolver-server";
import { loadCategoryLabelMap } from "@/lib/pos/category-registry";
// SLICE 92: owner-created product types (inventory_types) are legal picks too.
import { listInventoryTypes } from "@/lib/pos/types-store";
import { INVENTORY_TYPE_CATALOG } from "@/lib/pos/inventory-type-catalog";
// SLICE 93: strain-type intelligence - validate the approver's pick, fold the
// kb/lot/name signals into one >=90% verdict, and gap-fill the strain library
// so the type auto-attaches on future lots of the same strain.
import {
  validateStrainTypeChoice,
  suggestStrainType,
  decideKbStrainTypeWrite,
  STRAIN_TYPE_AUTO_MIN_CONFIDENCE,
} from "@/lib/inventory/strain-type-intel-core";
import { recordAudit } from "@/lib/auth/audit";
import { lotPackageLabel } from "@/lib/pos/intake-mastering-core";
// S17: "Approve all priced" - one menu version per approve batch.
import {
  BATCH_APPROVE_MAX,
  BATCH_STAGING_ENV,
  batchAuditAfter,
  batchStagingEnabled,
  planBatchApprove,
  runBatchApprove,
  type BatchDraftRow,
  type BatchResult,
} from "@/lib/inventory/batch-staging-core";
import { isUuid } from "@/lib/catalog/draft-deep-link-core";
import {
  LIVE_PRICE_RATIONALE,
  NO_LIVE_PRICE_RATIONALE,
  livePricesByKey,
  planReonboardSeeding,
  reonboardApproval,
  stagingSkipForManifestKind,
} from "@/lib/inventory/cultivera-onboarding-core";
import { CARD_REFRESH_ENV, refreshStagingForKind } from "@/lib/inventory/cultivera-card-refresh-core";
// R74 S15: a card held for a category needs a person's pick at approval.
import { categoryGate, type CategoryHoldRead } from "@/lib/inventory/cultivera-category-gate-core";
import { loadPublishedCategoryHoldKeys } from "@/lib/inventory/cultivera-category-gate";
import { categoryHoldPickProvenance } from "@/lib/inventory/cultivera-category-release-core";
// SLICE 18F: the onboarding memory. This module only SUPPLIES rows to it.
import {
  recallClassification,
  CLASSIFICATION_MEMORY_PROVENANCE,
  type PriorClassification,
} from "@/lib/inventory/classification-memory-core";
import {
  getPricingSettings,
  getVelocityForProduct,
  suggestPrice,
  validatePrice,
} from "@/lib/inventory/pricing";

export type CatalogDraft = {
  id: string;
  pos_product_key: string | null;
  source_item_id: string | null;
  name: string;
  brand_name: string | null;
  vendor_name: string | null;
  category: string | null;
  inventory_type: string | null;
  strain_name: string | null;
  thc_pct: number | null;
  cbd_pct: number | null;
  total_thc_pct: number | null;
  total_cannabinoids_pct: number | null;
  potency_json: Record<string, number> | null;
  manifest_id: string | null;
  lot_id: string | null;
  lab_result_id: string | null;
  unit_cost_minor_units: number | null;
  price_floor_minor_units: number | null;
  suggested_price_minor_units: number | null;
  price_minor_units: number | null;
  price_rationale: string | null;
  status: string; // draft | approved | dismissed
  notes: string | null;
  /**
   * SLICE 64 (migration 0141): the HUMAN's classification picks from the
   * approval card. Optional - absent on databases where 0141 hasn't run.
   */
  chosen_website_category?: string | null;
  chosen_house_type?: string | null;
  /**
   * SLICE 93 (migration 0146): the HUMAN's strain-type pick from the approval
   * card. Optional - absent on databases where 0146 hasn't run.
   */
  chosen_strain_type?: string | null;
  /**
   * SLICE 18-0 (migration 0218): the HUMAN's compliance classification from
   * the approval card - the only classification step a RECEIVED lot can reach.
   * Optional - absent on databases where 0218 hasn't run.
   */
  chosen_otherwise_taken?: boolean | null;
  chosen_units_per_package?: number | null;
  chosen_low_thc_liquid?: boolean | null;
  chosen_unit_thc_mg?: number | null;
  /** How each value came to exist - see receiving-classification-core.ts. */
  chosen_classification_provenance?: Record<string, string> | null;
  /**
   * S04 (migration 0234): product identity + known-product links, copied from
   * the lot at seeding time (S05). Optional - absent on databases where 0234
   * hasn't run. identity_key is ADDITIVE evidence, never a match wildcard:
   * pos_product_key stays the draft's matching key. restock_of_card_key is a
   * HINT for the approval card ("this looks like a restock of ...") and never
   * suppresses a draft.
   */
  identity_key?: string | null;
  kb_product_id?: string | null;
  brand_id?: string | null;
  vendor_id?: string | null;
  lot_code?: string | null;
  sku?: string | null;
  strain_type?: string | null;
  restock_of_card_key?: string | null;
  created_at: string;
  updated_at: string;
};

type LotForMatch = {
  id: string;
  pos_product_key: string | null;
  product_name: string | null;
  brand_id: string | null;
  vendor_id: string | null;
  category: string | null;
  inventory_type: string | null;
  strain_name: string | null;
  lab_result_id: string | null;
  unit_cost_minor_units: number | null;
  // S05: pre-0234 columns (0024 / 0138 / base), read by name.
  lot_code: string | null;
  strain_type: string | null;
  unit_weight: number | null;
  unit_weight_uom: string | null;
  status: string | null;
  disposition: string | null;
};

/**
 * S05 - the lot read, as a named list (usage rule: never `*`). Every column
 * predates 0234, so this read is safe before the owner applies it.
 */
export const SEED_LOT_COLUMNS =
  "id, pos_product_key, product_name, brand_id, vendor_id, category, inventory_type, strain_name, lab_result_id, unit_cost_minor_units, lot_code, strain_type, unit_weight, unit_weight_uom, status, disposition";

/** Live-menu rows read for the restock hint are capped; a full page = skip. */
const LIVE_IDENTITY_READ_CAP = 1000;

/**
 * Result of checking a manifest's lots against the published catalog.
 */
export type CatalogMatchResult = {
  matched: number;
  unmatched: number;
  /** Whether a published menu version exists to match against. */
  hasPublishedMenu: boolean;
  /** Draft rows actually WRITTEN this run (verified inserts, not attempts). */
  draftsCreated: number;
  /** Inserts that FAILED with a real error (not benign duplicates). */
  draftsFailed: number;
  /** First real insert error message, for the timeline/UI. */
  firstError: string | null;
  /**
   * S05: every non-destroyed lot's identity (computed, never read from a 0234
   * column) for the finalize link step. Absent when the stamp is switched off.
   */
  lotIdentities?: LotIdentityStamp[];
  /** S05: drafts written with a single-card restock hint. */
  restockHints?: number;
  /** S05: seeded lots whose identity matched 2+ live cards (no hint set). */
  restockAmbiguous?: number;
  /** S05: true when a draft insert proved migration 0234 is not applied. */
  identityColumnsMissing?: boolean;
  /**
   * R50 S3: present only in re-onboarding mode (a manifest rebuilt from the
   * Cultivera export). Why each lot was or was not given a draft.
   */
  reonboard?: {
    skippedOpen: number;
    skippedOnboarded: number;
    sameCard: number;
    noKey: number;
    seededOnMenu: number;
  };
};

/**
 * R50 S3: the LIVE price of each card key on the published menu version, read
 * from menu_items + menu_variants. A key whose sizes are priced differently
 * (or that has an unpriced size) maps to null - one price is never picked out
 * of several. Keys not on the published menu are absent from both outputs.
 * Chunked .in() reads; any read error is returned, never treated as "no price".
 */
export async function loadLivePricesForKeys(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  publishedVersionId: string,
  keys: readonly string[],
): Promise<
  | { ok: true; publishedKeys: Set<string>; prices: Map<string, number | null> }
  | { ok: false; error: string }
> {
  const CHUNK = 150;
  const items: { id: string; source_item_id: string | null }[] = [];
  const unique = Array.from(new Set(keys.filter(Boolean)));
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await admin
      .from("menu_items")
      .select("id, source_item_id")
      .eq("menu_version_id", publishedVersionId)
      .in("source_item_id", unique.slice(i, i + CHUNK));
    if (error) return { ok: false, error: error.message };
    items.push(...((data as { id: string; source_item_id: string | null }[] | null) ?? []));
  }
  const variants: { menu_item_id: string; price_minor_units: unknown }[] = [];
  const itemIds = items.map((it) => it.id);
  for (let i = 0; i < itemIds.length; i += CHUNK) {
    const { data, error } = await admin
      .from("menu_variants")
      .select("menu_item_id, price_minor_units")
      .in("menu_item_id", itemIds.slice(i, i + CHUNK));
    if (error) return { ok: false, error: error.message };
    variants.push(...((data as { menu_item_id: string; price_minor_units: unknown }[] | null) ?? []));
  }
  const publishedKeys = new Set<string>();
  for (const it of items) if (it.source_item_id) publishedKeys.add(it.source_item_id);
  return { ok: true, publishedKeys, prices: livePricesByKey(items, variants) };
}

/**
 * For each lot on a manifest, check if its pos_product_key matches a
 * source_item_id in the published menu. For unmatched lots, seed a draft.
 * Returns HONEST counts for the UI — draftsCreated only counts rows the
 * database confirmed, and real insert errors are surfaced, never swallowed.
 *
 * Task AK fix: this used to `.upsert(..., { onConflict: "pos_product_key" })`,
 * but the only unique index on that column is PARTIAL (0026), which PostgREST
 * cannot target in ON CONFLICT (Postgres 42P10) — and the error was never
 * read, so EVERY insert failed silently and no draft was ever created. The
 * dedupe now happens up front in the pure planner (planDraftSeeding:
 * published-menu match → existing open draft → within-run duplicates) and the
 * writes are PLAIN INSERTS with errors read. The partial unique index still
 * backstops races: a 23505 unique violation is classified as a benign
 * duplicate, anything else counts as a failure.
 */
export async function seedDraftsForManifest(
  manifestId: string,
  actorId: string | null,
  /**
   * R50 S3: `reonboard` = the manifest was REBUILT from the Cultivera export,
   * so its card keys are already on the live menu. Instead of skipping them
   * (planDraftSeeding's "match"), seed ONE draft per card key that has no
   * open and no approved draft, carrying the LIVE price (not a computed
   * suggestion, no 2x floor). Everything else - the insert, the identity
   * stamp, lotIdentities for the KB link - is the native path.
   */
  opts: { reonboard?: boolean; lotIds?: readonly string[] } = {},
): Promise<CatalogMatchResult> {
  const reonboard = opts.reonboard === true;
  // D207: the lot page's "Send to Product Onboarding" seeds ONE lot of a
  // delivery (a lot that never got a draft, e.g. on a delivery refused by
  // mistake). Same planner, same insert; only the lot read is narrowed.
  const onlyLotIds = opts.lotIds && opts.lotIds.length > 0 ? [...opts.lotIds] : null;
  const empty: CatalogMatchResult = {
    matched: 0,
    unmatched: 0,
    hasPublishedMenu: false,
    draftsCreated: 0,
    draftsFailed: 0,
    firstError: null,
  };
  if (!isSupabaseServiceConfigured) return empty;
  const admin = createSupabaseAdminClient();

  const published = await getPublishedVersion();
  const hasPublishedMenu = Boolean(published);

  let lotQuery = admin
    .from("inventory_lots")
    .select(SEED_LOT_COLUMNS)
    .eq("manifest_id", manifestId)
    .neq("status", "destroyed")
    // Fix Phase 0.2 (G-51): a trade sample never gets a menu draft
    // (WAC 314-55-096(1)(i); owner D68). is_sample is NOT NULL (0024).
    .eq("is_sample", false);
  if (onlyLotIds) lotQuery = lotQuery.in("id", onlyLotIds);
  const { data: lotsData, error: lotsError } = await lotQuery;
  if (lotsError) {
    console.error("[catalog-drafts] lots read failed:", lotsError.message);
    return { ...empty, hasPublishedMenu, firstError: lotsError.message };
  }
  const lots = (lotsData as LotForMatch[] | null) ?? [];
  if (lots.length === 0) return { ...empty, hasPublishedMenu };

  // Batched lookups for the pure planner: which of THIS manifest's keys are
  // already on the published menu, and which already have an OPEN draft.
  const lotKeys = Array.from(
    new Set(lots.map((l) => l.pos_product_key).filter((k): k is string => Boolean(k))),
  );
  const publishedKeys = new Set<string>();
  let livePrices = new Map<string, number | null>();
  if (reonboard && published && lotKeys.length > 0) {
    const live = await loadLivePricesForKeys(admin, published.id, lotKeys);
    if (!live.ok) {
      console.error("[catalog-drafts] live-price read failed:", live.error);
      return { ...empty, hasPublishedMenu, firstError: live.error };
    }
    for (const k of live.publishedKeys) publishedKeys.add(k);
    livePrices = live.prices;
  } else if (published && lotKeys.length > 0) {
    const { data: itemRows, error: itemsError } = await admin
      .from("menu_items")
      .select("source_item_id")
      .eq("menu_version_id", published.id)
      .in("source_item_id", lotKeys);
    if (itemsError) {
      console.error("[catalog-drafts] published-items read failed:", itemsError.message);
      return { ...empty, hasPublishedMenu, firstError: itemsError.message };
    }
    for (const r of (itemRows as { source_item_id: string }[] | null) ?? []) {
      publishedKeys.add(r.source_item_id);
    }
  }
  const openDraftKeys = new Set<string>();
  if (lotKeys.length > 0) {
    const { data: draftRows, error: draftsError } = await admin
      .from("catalog_product_drafts")
      .select("pos_product_key")
      .eq("status", "draft")
      .in("pos_product_key", lotKeys);
    if (draftsError) {
      console.error("[catalog-drafts] open-drafts read failed:", draftsError.message);
      return { ...empty, hasPublishedMenu, firstError: draftsError.message };
    }
    for (const r of (draftRows as { pos_product_key: string | null }[] | null) ?? []) {
      if (r.pos_product_key) openDraftKeys.add(r.pos_product_key);
    }
  }
  // R50 S3: keys already onboarded (an APPROVED draft) are never re-seeded.
  const onboardedKeys = new Set<string>();
  if (reonboard && lotKeys.length > 0) {
    const { data: doneRows, error: doneError } = await admin
      .from("catalog_product_drafts")
      .select("pos_product_key")
      .eq("status", "approved")
      .in("pos_product_key", lotKeys);
    if (doneError) {
      console.error("[catalog-drafts] approved-drafts read failed:", doneError.message);
      return { ...empty, hasPublishedMenu, firstError: doneError.message };
    }
    for (const r of (doneRows as { pos_product_key: string | null }[] | null) ?? []) {
      if (r.pos_product_key) onboardedKeys.add(r.pos_product_key);
    }
  }

  // Vendor/brand display names. S05: prefetched in ONE .in() read per table
  // (it used to be one read per distinct id inside the loop). Same columns,
  // same source of truth (the display name the draft stores), so the draft
  // payload is unchanged. Best-effort, exactly as before: a failed read
  // leaves the name null.
  const vendorNames = new Map<string, string | null>();
  const brandNames = new Map<string, string | null>();
  await prefetchDisplayNames(admin, "vendors", lots.map((l) => l.vendor_id), vendorNames);
  await prefetchDisplayNames(admin, "brands", lots.map((l) => l.brand_id), brandNames);

  // S05: the product identity of every lot (INTAKE_IDENTITY_STAMP=off -> skip).
  const stampOn = identityStampEnabled(process.env[IDENTITY_STAMP_ENV]);
  const identityByLot = new Map<string, LotIdentityStamp>();
  if (stampOn) {
    try {
      const resolutions = await resolveWebsiteCategories(
        lots.map((l) => ({
          posProductKey: l.pos_product_key,
          productName: l.product_name,
          inventoryType: l.inventory_type,
          category: l.category,
        })),
      );
      lots.forEach((l, i) => {
        const id = identityForLot(l, {
          vendorName: l.vendor_id ? vendorNames.get(l.vendor_id) ?? null : null,
          brandName: l.brand_id ? brandNames.get(l.brand_id) ?? null : null,
          websiteCategory: resolutions[i]?.websiteCategory ?? null,
        });
        identityByLot.set(l.id, {
          lotId: l.id,
          identityKey: identityKeyForStorage(id.identityKey),
          kb: id.kb,
          promotable: isPromotableLot(l.status, l.disposition),
        });
      });
    } catch (err) {
      // Identity is additive evidence: never let it block onboarding drafts.
      console.error("[catalog-drafts] identity computation failed (drafts unaffected):", err);
      identityByLot.clear();
    }
  }

  const seedInputs: SeedLotInput[] = lots.map((l) => ({
    lotId: l.id,
    posProductKey: l.pos_product_key,
    identityKey: identityByLot.get(l.id)?.identityKey ?? null,
  }));
  const liveIdentityToCardKeys =
    !reonboard && stampOn && published && identityByLot.size > 0
      ? await loadLiveIdentityIndex(
          admin,
          published.id,
          lots
            .filter((l) => !(l.pos_product_key && publishedKeys.has(l.pos_product_key)))
            .map((l) => (l.vendor_id ? vendorNames.get(l.vendor_id) ?? null : null)),
        )
      : undefined;
  const rePlan = reonboard
    ? planReonboardSeeding({ lots: seedInputs, publishedKeys, openDraftKeys, onboardedKeys })
    : null;
  const plan: {
    matched: number;
    unmatched: number;
    restockAmbiguous: number;
    toSeed: { lotId: string; restockOfCardKey?: string | null }[];
  } = rePlan
    ? {
        // Re-onboarding: "matched" = lots that got no draft (already covered).
        matched: rePlan.decisions.length - rePlan.toSeed.length,
        unmatched: rePlan.toSeed.length,
        restockAmbiguous: 0,
        toSeed: rePlan.toSeed.map((t) => ({ lotId: t.lotId, restockOfCardKey: null })),
      }
    : planDraftSeeding({
        lots: seedInputs,
        publishedKeys,
        openDraftKeys,
        liveIdentityToCardKeys,
      });
  const lotById = new Map(lots.map((l) => [l.id, l] as const));
  const labCache = new Map<
    string,
    {
      thc_pct: number | null;
      cbd_pct: number | null;
      total_thc_pct: number | null;
      total_cannabinoids_pct: number | null;
      potency_json: Record<string, number> | null;
    }
  >();

  const pricingSettings = await getPricingSettings();

  let draftsCreated = 0;
  let draftsFailed = 0;
  let firstError: string | null = null;
  // S05: once a draft insert proves 0234 is missing, stop sending its columns
  // (one wasted round trip per finalize, not one per lot).
  let identityColumnsMissing = false;
  let restockHints = 0;

  for (const seed of plan.toSeed) {
    const lot = lotById.get(seed.lotId);
    if (!lot) continue;

    // Display names (prefetched above; best-effort).
    const vendorName: string | null = lot.vendor_id ? vendorNames.get(lot.vendor_id) ?? null : null;
    const brandName: string | null = lot.brand_id ? brandNames.get(lot.brand_id) ?? null : null;

    // Carry potency from the lab result.
    let lab = {
      thc_pct: null as number | null,
      cbd_pct: null as number | null,
      total_thc_pct: null as number | null,
      total_cannabinoids_pct: null as number | null,
      potency_json: null as Record<string, number> | null,
    };
    if (lot.lab_result_id) {
      if (!labCache.has(lot.lab_result_id)) {
        const { data } = await admin
          .from("lab_results")
          .select("thc_pct, cbd_pct, total_thc_pct, total_cannabinoids_pct, potency_json")
          .eq("id", lot.lab_result_id)
          .maybeSingle();
        const d = data as typeof lab | null;
        labCache.set(lot.lab_result_id, d ?? lab);
      }
      lab = labCache.get(lot.lab_result_id) ?? lab;
    }

    // Pricing: compute the 2× floor + a velocity-aware suggested price.
    // R32 (T-328): widen the sales lookup to EVERY delivery of this same
    // product (same identity_key + same size). Without a vendor SKU the
    // pos_product_key is new on each delivery, so restocks used to read
    // "no sales history". Identity is optional evidence: null → this key only.
    // R50 S3: re-onboarding never computes a price - the card is already
    // selling at its live price, which is what the draft carries (no floor:
    // approving it changes nothing on the menu).
    let suggestion: { floorMinor: number | null; suggestedMinor: number | null; rationale: string };
    if (reonboard) {
      const live = lot.pos_product_key ? livePrices.get(lot.pos_product_key.trim()) ?? null : null;
      suggestion = {
        floorMinor: null,
        suggestedMinor: live,
        rationale: live !== null ? LIVE_PRICE_RATIONALE : NO_LIVE_PRICE_RATIONALE,
      };
    } else {
      const velocity = await getVelocityForProduct(lot.pos_product_key, 60, {
        identityKey: identityByLot.get(lot.id)?.identityKey ?? null,
        unitWeight: lot.unit_weight ?? null,
        unitWeightUom: lot.unit_weight_uom ?? null,
      });
      // T-319: pass the category so the auto price folds the RIGHT tax divisor
      // (cannabis 1.463 vs merch 1.093) and lands on a clean whole dollar.
      suggestion = suggestPrice(
        lot.unit_cost_minor_units,
        velocity,
        pricingSettings,
        lot.category,
      );
    }

    // PLAIN INSERT (dedupe already planned above) — READ the error. The old
    // upsert targeted a PARTIAL unique index (impossible in ON CONFLICT via
    // PostgREST → 42P10) and never read the error, so drafts silently never
    // existed. A 23505 here is the partial index catching a race (the draft
    // already exists — benign); anything else is a real failure we surface.
    const baseRow = {
      pos_product_key: lot.pos_product_key,
      source_item_id: lot.pos_product_key,
      name: lot.product_name ?? "",
      brand_name: brandName,
      vendor_name: vendorName,
      category: lot.category,
      inventory_type: lot.inventory_type,
      strain_name: lot.strain_name,
      thc_pct: lab.thc_pct,
      cbd_pct: lab.cbd_pct,
      total_thc_pct: lab.total_thc_pct,
      total_cannabinoids_pct: lab.total_cannabinoids_pct,
      potency_json: lab.potency_json,
      manifest_id: manifestId,
      lot_id: lot.id,
      lab_result_id: lot.lab_result_id,
      unit_cost_minor_units: lot.unit_cost_minor_units,
      price_floor_minor_units: suggestion.floorMinor,
      suggested_price_minor_units: suggestion.suggestedMinor,
      price_rationale: suggestion.rationale,
      status: "draft",
      created_by: actorId,
      updated_by: actorId,
    };
    // S05 (0234 columns). sku is deliberately NOT written: inventory_lots has
    // no sku column - the parser folds a manifest sku into pos_product_key
    // (intake-parser.ts), which the draft already carries. kb_product_id is
    // set by the finalize link step, after the KB write-back has settled.
    const identityRow =
      stampOn && !identityColumnsMissing
        ? {
            identity_key: identityByLot.get(lot.id)?.identityKey ?? null,
            brand_id: lot.brand_id,
            vendor_id: lot.vendor_id,
            lot_code: lot.lot_code,
            strain_type: lot.strain_type,
            restock_of_card_key: seed.restockOfCardKey ?? null,
          }
        : {};
    let { error: insertError } = await admin
      .from("catalog_product_drafts")
      .insert({ ...baseRow, ...identityRow });
    if (insertError && isMissingIdentityColumnError("catalog_product_drafts", insertError)) {
      // Pre-0234 database: the owner has not applied the migration yet. Retry
      // ONCE without exactly the 0234 columns; any other error still surfaces.
      identityColumnsMissing = true;
      console.warn(
        "[catalog-drafts] migration 0234 not applied - drafts written without identity columns",
      );
      ({ error: insertError } = await admin
        .from("catalog_product_drafts")
        .insert(withoutIdentityColumns("catalog_product_drafts", { ...baseRow, ...identityRow })));
    }
    if (!insertError) {
      draftsCreated += 1;
      if (seed.restockOfCardKey && !identityColumnsMissing) restockHints += 1;
    } else if (classifyInsertError(insertError.code) === "duplicate") {
      // Race backstop: another finalize seeded this key between our planning
      // read and this write. The draft exists — that's the desired end state.
      console.warn(
        `[catalog-drafts] draft for key ${lot.pos_product_key ?? "(none)"} already exists (race) — skipped`,
      );
    } else {
      draftsFailed += 1;
      if (!firstError) firstError = insertError.message;
      console.error(
        `[catalog-drafts] draft insert FAILED for lot ${lot.id} (key ${lot.pos_product_key ?? "(none)"}):`,
        insertError.message,
      );
    }
  }

  return {
    matched: plan.matched,
    unmatched: plan.unmatched,
    hasPublishedMenu,
    draftsCreated,
    draftsFailed,
    firstError,
    ...(stampOn
      ? {
          lotIdentities: Array.from(identityByLot.values()),
          restockHints,
          restockAmbiguous: plan.restockAmbiguous,
          identityColumnsMissing,
        }
      : {}),
    ...(rePlan
      ? {
          reonboard: {
            skippedOpen: rePlan.counts.skip_open_draft,
            skippedOnboarded: rePlan.counts.skip_onboarded,
            sameCard: rePlan.counts.skip_same_card,
            noKey: rePlan.counts.skip_no_key,
            seededOnMenu: rePlan.seededOnMenu,
          },
        }
      : {}),
  };
}

/** S05: one `.in()` read of display names for a set of ids (chunked). */
async function prefetchDisplayNames(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  table: "vendors" | "brands",
  ids: Array<string | null>,
  into: Map<string, string | null>,
): Promise<void> {
  const unique = Array.from(new Set(ids.filter((v): v is string => Boolean(v))));
  const CHUNK = 200;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const { data, error } = await admin.from(table).select("id, display_name").in("id", slice);
    if (error) {
      console.error(`[catalog-drafts] ${table} name read failed:`, error.message);
      continue;
    }
    for (const r of (data as { id: string; display_name: string | null }[] | null) ?? []) {
      into.set(r.id, r.display_name ?? null);
    }
  }
  for (const id of unique) if (!into.has(id)) into.set(id, null);
}

/**
 * S05: live cards grouped by identity, for the restock hint. Reads ONLY the
 * published cards of the vendors on this manifest (named 0002 columns), so
 * egress is bounded by one vendor's menu, not the whole store's.
 *
 * Why vendor_name equality is safe: a live card's vendor_name is the draft's
 * vendor_name, which is vendors.display_name - the same string this manifest
 * resolved. A card spelled differently (e.g. an old import) simply yields no
 * hint - the pre-S05 behaviour - never a wrong one.
 *
 * NEVER GUESS: a failed read or a full page (possible truncation, which
 * could make an ambiguous identity look single) returns undefined = no hints.
 */
async function loadLiveIdentityIndex(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  publishedVersionId: string,
  vendorNames: Array<string | null>,
): Promise<Map<string, string[]> | undefined> {
  const names = Array.from(new Set(vendorNames.filter((v): v is string => Boolean(v && v.trim()))));
  if (names.length === 0) return undefined;
  const { data, error } = await admin
    .from("menu_items")
    .select(LIVE_MENU_IDENTITY_COLUMNS)
    .eq("menu_version_id", publishedVersionId)
    .in("vendor_name", names)
    .range(0, LIVE_IDENTITY_READ_CAP - 1);
  if (error) {
    console.error("[catalog-drafts] live identity read failed (no restock hints):", error.message);
    return undefined;
  }
  const rows = (data as unknown as LiveMenuRow[] | null) ?? [];
  if (rows.length >= LIVE_IDENTITY_READ_CAP) {
    console.warn("[catalog-drafts] live identity read hit its cap - restock hints skipped (never a guess)");
    return undefined;
  }
  return buildLiveIdentityIndex(rows);
}

/**
 * List drafts in one tab, optionally narrowed to one delivery.
 *
 * S02 filters (both optional, both validated as UUIDs here — never trusted
 * from the URL — and silently ignored when malformed):
 *   - manifestId: only that manifest's drafts (the finalize/accept banner
 *     target, F-080). Served by catalog_drafts_manifest_idx (0026).
 *   - draftId: the pinned row is ALWAYS included, whatever its status or
 *     manifest, so a deep link cannot dead-end (F-060). Still ONE round trip:
 *     `(status [and manifest]) OR id = draftId`. The caller compares the
 *     pinned row's real status with the tab it asked for.
 *
 * `select("*")` is deliberate and unchanged: CatalogDraft carries columns
 * that exist only after optional migrations (0141/0146/0218), and a named
 * list would error on databases that have not run them.
 */
export async function listCatalogDrafts(
  status = "draft",
  filters: { manifestId?: string | null; draftId?: string | null } = {},
): Promise<CatalogDraft[]> {
  // S14: the same query, now built by the pure plan (legacy mode = the S02
  // shape, byte for byte: status [+ manifest] | pinned OR, newest first, 500).
  const res = await runDraftListPlan(buildDraftListPlan({ status, manifestId: filters.manifestId, draftId: filters.draftId }));
  return res.rows;
}

/**
 * S14 - one page of the onboarding list plus its total, in ONE round trip
 * (`count: "exact"` rides on the same select). Filters: tab, delivery,
 * delivery vendor (joined through the only FK, drafts.manifest_id ->
 * inbound_manifests), and a GW-021-escaped search. A pinned draft (S02
 * `?draft=`) keeps S02's unpaged query so a deep link always lands on its
 * product. `total: null` means "could not count" - never shown as 0.
 */
export type DraftListPage = {
  rows: CatalogDraft[];
  total: number | null;
  plan: DraftListPlan;
  /** True when the page asked for is past the end (PostgREST 416). */
  pastEnd: boolean;
  error: string | null;
};

export async function listCatalogDraftsPage(input: DraftListInput): Promise<DraftListPage> {
  return runDraftListPlan(buildDraftListPlan(input));
}

async function runDraftListPlan(plan: DraftListPlan): Promise<DraftListPage> {
  if (!isSupabaseServiceConfigured) return { rows: [], total: null, plan, pastEnd: false, error: null };
  const admin = createSupabaseAdminClient();
  // Values in the plan's filter strings are a closed enum, validated UUIDs or
  // an escaped term (onboarding-list-core.ts), so the grammar cannot be broken.
  let q = plan.count
    ? admin.from("catalog_product_drafts").select(plan.select, { count: "exact" })
    : admin.from("catalog_product_drafts").select(plan.select);
  for (const f of plan.filters) {
    q = f.op === "eq" ? q.eq(f.column, f.value) : q.or(f.filter);
  }
  for (const o of plan.order) q = q.order(o.column, { ascending: o.ascending });
  const { data, error, count } = await (plan.range ? q.range(plan.range.from, plan.range.to) : q.limit(plan.limit ?? DRAFT_LEGACY_LIMIT));
  if (error) {
    if (isPastEndError(error)) return { rows: [], total: null, plan, pastEnd: true, error: null };
    console.error("[catalog-drafts] listCatalogDrafts failed:", error.message);
  }
  const rawRows = ((data as unknown as (CatalogDraft & { inbound_manifests?: unknown })[] | null) ?? []).slice();
  // Speed fix: the pinned read is one page now; when the pinned row is older
  // than that page, fetch it by id (one tiny read) so the link still lands.
  const capped = plan.mode === "paged" || (plan.mode === "pinned" && (plan.limit ?? DRAFT_LEGACY_LIMIT) < DRAFT_LEGACY_LIMIT);
  if (!error && plan.pinnedId && capped && !rawRows.some((r) => r?.id === plan.pinnedId)) {
    const { data: one } = await admin.from("catalog_product_drafts").select("*").eq("id", plan.pinnedId).maybeSingle();
    if (one) rawRows.push(one as CatalogDraft);
  }
  const rows = rawRows.map((r) => {
    if (!r || typeof r !== "object" || !("inbound_manifests" in r)) return r as CatalogDraft;
    // The vendor join adds an embedded object; the draft row stays a draft.
    const { inbound_manifests: _join, ...draft } = r;
    void _join;
    return draft as CatalogDraft;
  });
  return {
    rows,
    total: plan.count && usableCount(count) ? count : null,
    plan,
    pastEnd: false,
    error: error ? error.message : null,
  };
}

/**
 * S14 - the manifest picker + header, in TWO parallel named-column reads:
 *   1. inbound_manifests accepted in the last 30 days (accepted |
 *      partially_accepted, accepted_at >= since) OR the focused delivery,
 *      newest first, capped at PICKER_MAX_MANIFESTS;
 *   2. those deliveries' drafts (manifest_id, status, suggested price only)
 *      for "n drafts" and "(9 need a price)".
 * Read 2 needs read 1's ids, so it runs after it; both are bounded. Any error
 * returns null (the picker hides; the list still works).
 */
export type OnboardingPicker = {
  manifests: PickerManifestRow[];
  counts: Map<string, ManifestDraftCounts>;
  /** False when the draft-count read failed or hit its cap (counts hidden). */
  countsComplete: boolean;
};

const PICKER_DRAFT_COUNT_CAP = 5000;

export async function loadOnboardingPicker(
  focusManifestId: string | null,
  now: Date = new Date(),
): Promise<OnboardingPicker | null> {
  if (!isSupabaseServiceConfigured) return null;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("inbound_manifests")
      .select("id, manifest_number, vendor_id, vendor_label, transfer_date, received_at, accepted_at, status")
      .or(pickerManifestFilter(pickerSinceIso(now), focusManifestId))
      .order("accepted_at", { ascending: false, nullsFirst: false })
      .limit(PICKER_MAX_MANIFESTS);
    if (error) {
      console.error("[catalog-drafts] onboarding picker read failed:", error.message);
      return null;
    }
    const manifests = (data as PickerManifestRow[] | null) ?? [];
    if (manifests.length === 0) return { manifests, counts: new Map(), countsComplete: true };
    const ids = manifests.map((m) => m.id);
    const { data: drafts, error: draftErr } = await admin
      .from("catalog_product_drafts")
      .select("manifest_id, status, suggested_price_minor_units")
      .in("manifest_id", ids)
      .limit(PICKER_DRAFT_COUNT_CAP);
    const rows = (drafts as { manifest_id: string | null; status: string; suggested_price_minor_units: number | null }[] | null) ?? [];
    if (draftErr) console.error("[catalog-drafts] onboarding picker counts failed:", draftErr.message);
    // NEVER GUESS: a failed or capped read hides the counts instead of
    // printing a number that could be short.
    const countsComplete = !draftErr && rows.length < PICKER_DRAFT_COUNT_CAP;
    return { manifests, counts: countsComplete ? summarizeManifestDrafts(rows) : new Map(), countsComplete };
  } catch (err) {
    console.error("[catalog-drafts] onboarding picker threw:", err);
    return null;
  }
}

/**
 * VENDOR PICKER FIX: the vendor dropdown used to be built from the delivery
 * picker (last 30 days, max 100 deliveries), so vendors whose drafts sit on
 * older (e.g. Cultivera-reconstructed) deliveries never appeared. This reads
 * EVERY draft in the tab (paged, two-ish pages) with its delivery's vendor
 * and returns each vendor once with its draft count. `null` on failure so the
 * page can fall back to the old picker-derived list.
 */
export async function loadOnboardingVendorChoices(
  status: string,
): Promise<{ id: string; label: string; count: number }[] | null> {
  if (!isSupabaseServiceConfigured) return null;
  try {
    const admin = createSupabaseAdminClient();
    type Row = { id: string; inbound_manifests: { vendor_id: string | null; vendor_label: string | null } | null };
    const res = await pagedAllChecked<Row>(
      async (from, to) => {
        const { data, error } = await admin
          .from("catalog_product_drafts")
          .select("id, inbound_manifests!inner(vendor_id, vendor_label)")
          .eq("status", status)
          .order("id", { ascending: true })
          .range(from, to);
        if (error) console.error("[catalog-drafts] vendor choices read failed:", error.message);
        return { rows: (data as unknown as Row[] | null) ?? [], ok: !error };
      },
      { pageSize: 1000, maxRows: 20000 },
    );
    const byId = new Map<string, { label: string; count: number }>();
    for (const r of res.rows) {
      const m = Array.isArray(r.inbound_manifests) ? r.inbound_manifests[0] : r.inbound_manifests;
      const id = m?.vendor_id?.trim().toLowerCase();
      if (!id) continue;
      const cur = byId.get(id);
      if (cur) cur.count++;
      else byId.set(id, { label: (m?.vendor_label ?? "").trim() || "Unnamed vendor", count: 1 });
    }
    if (byId.size === 0 && res.rows.length === 0 && !res.verdict.complete) return null;
    return Array.from(byId.entries())
      .map(([id, v]) => ({ id, label: v.label, count: v.count }))
      .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }) || (a.id < b.id ? -1 : 1));
  } catch (err) {
    console.error("[catalog-drafts] vendor choices threw:", err);
    return null;
  }
}

/**
 * SLICE 18F — prior compliance classifications, for the onboarding memory.
 *
 * READ-ONLY. This function writes nothing and decides nothing; it hands rows
 * to `recallClassification()` in classification-memory-core.ts, which owns
 * every rule about what may and may not be remembered.
 *
 * WHY THIS READS `approved` DRAFTS AND NOT `menu_items`
 * -----------------------------------------------------
 * `menu_items` carries the four ENFORCEMENT columns but has NO classification
 * provenance column — verified: 0138 added `fact_provenance` for dose facts,
 * and 0216/0217/0219 added no provenance for the classification flags. Only
 * `catalog_product_drafts.chosen_classification_provenance` (0218) records
 * whether a human answered or the machine defaulted.
 *
 * That distinction is the whole safety property of the memory: replaying a
 * machine default as a remembered human answer would launder a non-answer
 * into an answer. A source that cannot tell the two apart is therefore
 * unusable here, however convenient it looks.
 *
 * Approved drafts are never deleted (nothing in this module deletes a draft),
 * so the history is durable.
 */
export async function listPriorClassifications(limit = 1000): Promise<PriorClassification[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("catalog_product_drafts")
    .select(
      "name, brand_name, vendor_name, category, chosen_website_category, chosen_otherwise_taken, chosen_units_per_package, chosen_low_thc_liquid, chosen_unit_thc_mg, chosen_classification_provenance, updated_by, updated_at",
    )
    .eq("status", "approved")
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) {
    // A missing 0218 column must NOT break the approval card. The gate still
    // works exactly as it did before this slice; it simply has no memory.
    console.error("[catalog-drafts] prior-classification read failed:", error.message);
    return [];
  }

  type PriorRow = {
    name: string | null;
    brand_name: string | null;
    vendor_name: string | null;
    category: string | null;
    chosen_website_category: string | null;
    chosen_otherwise_taken: boolean | null;
    chosen_units_per_package: number | null;
    chosen_low_thc_liquid: boolean | null;
    chosen_unit_thc_mg: number | null;
    chosen_classification_provenance: Record<string, string> | null;
    updated_by: string | null;
    updated_at: string | null;
  };

  return ((data as PriorRow[] | null) ?? []).map((r) => ({
    vendorName: r.vendor_name,
    brandName: r.brand_name,
    productName: r.name,
    // The human's shelf pick wins over the raw LCB value when one was made —
    // it is the category the product ACTUALLY sits in, which is what the
    // memory key must agree with on the next delivery.
    category: r.chosen_website_category ?? r.category,
    // `?? null` throughout, never `||`: a human's literal `false` is a real
    // answer ("no, not a suppository") and must survive the trip.
    otherwiseTaken: r.chosen_otherwise_taken ?? null,
    unitsPerPackage: r.chosen_units_per_package ?? null,
    lowThcLiquid: r.chosen_low_thc_liquid ?? null,
    unitThcMg: r.chosen_unit_thc_mg ?? null,
    decidedAt: r.updated_at,
    decidedBy: r.updated_by,
    // The per-field provenance blob records otherwiseTaken separately from
    // lowThcLiquid. The otherwise-taken value is the gated one, so it decides
    // recallability.
    provenance: r.chosen_classification_provenance?.otherwiseTaken ?? null,
  }));
}

/**
 * R32 — every APPROVED draft's onboarding picks (shelf, product type, strain
 * type) with the per-field provenance blob, newest first. Feeds
 * recallOnboardingPicks() so a product that was typed once never shows
 * "Needs type" again on its next delivery. A separate reader (not a wider
 * listPriorClassifications select) so the SLICE 18F plumbing stays untouched.
 * Any read failure (e.g. a missing column) degrades to "no memory".
 */
export async function listPriorOnboardingPicks(maxRows = 20000): Promise<PriorOnboardingPick[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  // PAGED (SLICE 5C): PostgREST clamps one response at db.max_rows (1000)
  // with NO error, so a single .limit() read would silently forget every
  // product approved before the newest thousand. Ordered newest-first with a
  // stable id tiebreak so pages never skip or repeat a row.
  const read = await pagedAllChecked<unknown>(
    async (from, to) => {
      const { data, error } = await admin
        .from("catalog_product_drafts")
        .select(
          "id, name, brand_name, vendor_name, category, chosen_website_category, chosen_house_type, chosen_strain_type, chosen_classification_provenance, updated_by, updated_at",
        )
        .eq("status", "approved")
        .order("updated_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);
      if (error) console.error("[catalog-drafts] prior-onboarding-pick read failed:", error.message);
      return { rows: (data as unknown[] | null) ?? [], ok: !error };
    },
    { maxRows },
  );
  // A failed page = no memory at all (never a half memory that could recall
  // an OLDER decision because the newer one was on the page that failed).
  if (read.verdict.reason === "read_failed") return [];
  const data = read.rows;
  type Row = {
    id: string;
    name: string | null;
    brand_name: string | null;
    vendor_name: string | null;
    category: string | null;
    chosen_website_category: string | null;
    chosen_house_type: string | null;
    chosen_strain_type: string | null;
    chosen_classification_provenance: unknown;
    updated_by: string | null;
    updated_at: string | null;
  };
  return ((data as Row[] | null) ?? []).map((r) => ({
    draftId: r.id,
    vendorName: r.vendor_name,
    brandName: r.brand_name,
    productName: r.name,
    category: r.category,
    chosenWebsiteCategory: r.chosen_website_category ?? null,
    chosenHouseType: r.chosen_house_type ?? null,
    chosenStrainType: r.chosen_strain_type ?? null,
    provenance: r.chosen_classification_provenance ?? null,
    decidedAt: r.updated_at,
    decidedBy: r.updated_by,
  }));
}

export async function countCatalogDrafts(): Promise<{ draft: number; approved: number; dismissed: number }> {
  const empty = { draft: 0, approved: 0, dismissed: 0 };
  if (!isSupabaseServiceConfigured) return empty;
  const admin = createSupabaseAdminClient();
  // SLICE 5C — this read existed ONLY to produce three numbers, yet it pulled
  // up to 5,000 `status` strings across the wire and tallied them in JS. Two
  // problems: `.limit(5000)` cannot exceed PostgREST's 1,000-row cap
  // (chunked-in.ts:13-14), so every count silently stopped at 1,000; and
  // transferring rows to count them is the wrong shape entirely.
  //
  // `count:"exact", head:true` is a SERVER-side COUNT with no row payload and
  // is therefore immune to `db.max_rows` (SLICE4_WORKPLAN.md:40-43; the house
  // pattern at vendors/store.ts:136). Three cheap counts replace a 5,000-row
  // transfer AND are correct at any table size.
  //
  // NEVER GUESS: a null count means "we could not find out", which is NOT the
  // same as zero. An unusable count leaves that bucket at its empty value
  // rather than asserting a confident 0.
  const [draftRes, approvedRes, dismissedRes] = await Promise.all([
    admin
      .from("catalog_product_drafts")
      .select("id", { count: "exact", head: true })
      .eq("status", "draft"),
    admin
      .from("catalog_product_drafts")
      .select("id", { count: "exact", head: true })
      .eq("status", "approved"),
    admin
      .from("catalog_product_drafts")
      .select("id", { count: "exact", head: true })
      .eq("status", "dismissed"),
  ]);
  const counts = { ...empty };
  if (usableCount(draftRes.count)) counts.draft = draftRes.count;
  if (usableCount(approvedRes.count)) counts.approved = approvedRes.count;
  if (usableCount(dismissedRes.count)) counts.dismissed = dismissedRes.count;
  return counts;
}

/** Mark a draft approved (validated by an employee) or dismissed. */
export async function setCatalogDraftStatus(
  draftId: string,
  status: "approved" | "dismissed" | "draft",
  actorId: string | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("catalog_product_drafts")
    .update({ status, updated_by: actorId })
    .eq("id", draftId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * SLICE 93: batched strain-type suggestions for the Product Onboarding page.
 * One kb_strains read (by slug) + one inventory_lots read (by id) for ALL
 * drafts, folded per draft by the pure suggestStrainType (kb > lot > name).
 * Null entry = no signal ("Set strain type…" in the picker).
 */
export async function loadStrainTypeSuggestions(
  drafts: Pick<CatalogDraft, "id" | "name" | "strain_name" | "lot_id">[],
): Promise<Map<string, ReturnType<typeof suggestStrainType>>> {
  return (await loadStrainTypeSignals(drafts)).suggestions;
}

/**
 * S10: the raw readings behind each suggestion, from the SAME two reads (no
 * extra query). The fact-attach policy corroborates a looked-up strain type
 * against the strain library AND the manifest separately. The folded
 * suggestion alone would hide a manifest that disagrees with the library.
 */
export type StrainTypeEvidence = { kb: string | null; manifest: string | null };

export async function loadStrainTypeSignals(
  drafts: Pick<CatalogDraft, "id" | "name" | "strain_name" | "lot_id">[],
): Promise<{
  suggestions: Map<string, ReturnType<typeof suggestStrainType>>;
  evidence: Map<string, StrainTypeEvidence>;
  /**
   * S34: the size label Approve will write for each draft's variant, from the
   * SAME lot read (no extra query) and the same derivation staging uses
   * (lotPackageLabel). Absent = no lot / no unit weight / read failed.
   */
  sizeLabels: Map<string, string>;
  /**
   * R37 S2: each draft's lot unit weight in GRAMS (g / mg / oz converted),
   * from the SAME lot read - the serving solver divides it by the lab's
   * serving weight. Absent = unknown or not a weight.
   */
  unitWeightsG: Map<string, number>;
}> {
  const out = new Map<string, ReturnType<typeof suggestStrainType>>();
  const evidence = new Map<string, StrainTypeEvidence>();
  const sizeLabels = new Map<string, string>();
  const unitWeightsG = new Map<string, number>();
  if (!isSupabaseServiceConfigured || drafts.length === 0) {
    for (const d of drafts) {
      out.set(d.id, suggestStrainType({ productName: d.name }));
      evidence.set(d.id, { kb: null, manifest: null });
    }
    return { suggestions: out, evidence, sizeLabels, unitWeightsG };
  }
  const admin = createSupabaseAdminClient();

  const slugs = Array.from(
    new Set(
      drafts
        .map((d) => strainSlug(d.strain_name))
        .filter(Boolean),
    ),
  );
  const kbTypeBySlug = new Map<string, string>();
  if (slugs.length > 0) {
    const { data } = await admin.from("kb_strains").select("slug, strain_type").in("slug", slugs);
    for (const s of (data as { slug: string; strain_type: string | null }[] | null) ?? []) {
      if (s.strain_type) kbTypeBySlug.set(s.slug, s.strain_type);
    }
  }

  const lotIds = Array.from(new Set(drafts.map((d) => d.lot_id).filter((v): v is string => Boolean(v))));
  const lotTypeById = new Map<string, string>();
  const lotSizeById = new Map<string, string>();
  const lotGramsById = new Map<string, number>();
  if (lotIds.length > 0) {
    const { data } = await admin
      .from("inventory_lots")
      .select("id, strain_type, unit_weight, unit_weight_uom")
      .in("id", lotIds);
    for (const l of (data as
      | { id: string; strain_type: string | null; unit_weight: number | null; unit_weight_uom: string | null }[]
      | null) ?? []) {
      if (l.strain_type) lotTypeById.set(l.id, l.strain_type);
      const size = lotPackageLabel(l);
      if (size) lotSizeById.set(l.id, size);
      const grams = unitWeightGrams(l.unit_weight, l.unit_weight_uom);
      if (grams !== null) lotGramsById.set(l.id, grams);
    }
  }

  for (const d of drafts) {
    const slug = strainSlug(d.strain_name);
    const kb = slug ? kbTypeBySlug.get(slug) ?? null : null;
    const manifest = d.lot_id ? lotTypeById.get(d.lot_id) ?? null : null;
    out.set(
      d.id,
      suggestStrainType({
        kbStrainType: kb,
        lotStrainType: manifest,
        productName: d.name,
      }),
    );
    evidence.set(d.id, { kb, manifest });
    const size = d.lot_id ? lotSizeById.get(d.lot_id) : undefined;
    if (size) sizeLabels.set(d.id, size);
    const grams = d.lot_id ? lotGramsById.get(d.lot_id) : undefined;
    if (grams !== undefined) unitWeightsG.set(d.id, grams);
  }
  return { suggestions: out, evidence, sizeLabels, unitWeightsG };
}

/**
 * Approve a draft with a final price. Enforces the hard 2× cost floor — the
 * price can never be saved below it. This is the guard rail that guarantees
 * margin regardless of who's at the keyboard.
 */
export async function approveDraftWithPrice(
  draftId: string,
  priceMinor: number,
  actorId: string | null,
  classification?: {
    chosenWebsiteCategory?: string | null;
    chosenHouseType?: string | null;
    /** SLICE 93: the approver's strain-type pick (canonical taxonomy value). */
    chosenStrainType?: string | null;
    /**
     * SLICE 18-0: the approver's COMPLIANCE picks. Raw form strings, validated
     * server-side against the assessment - "yes" / "no" / absent, never
     * coerced. See receiving-classification-core.ts for why one of these is a
     * gate and the other only a prompt.
     */
    otherwiseTaken?: string | null;
    unitsPerPackage?: string | null;
    lowThcLiquid?: string | null;
    unitThcMg?: string | null;
    /**
     * SLICE L5: the approver's MEASURED package volume, as raw form strings.
     * Required only when the shelf is metered by volume and SLICE L3 could not
     * derive a size from the product name. Validated server-side and REFUSED
     * rather than coerced — including a bare "oz", which is ambiguous on a
     * liquid and is never guessed at.
     */
    volumeQuantity?: string | null;
    volumeUnit?: string | null;
  },
  /**
   * S17: `skipStaging` = the caller ("Approve all priced") approves several
   * drafts and stages ONCE itself afterwards. Every gate above still runs;
   * only the per-approval menu staging is deferred to that single call.
   *
   * D247: `backgroundStaging` = the onboarding Approve button. The approval
   * is saved here exactly as before (every gate, the KB attach, the audit);
   * only the menu rebuild + publish is put on the coalesced background queue
   * (menu-restage-queue.ts) so the click returns at once. If the queue cannot
   * be written, the rebuild runs inline as before - never skipped.
   */
  opts: { skipStaging?: boolean; backgroundStaging?: boolean } = {},
): Promise<{ ok: boolean; error?: string; stagingQueued?: boolean }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured." };
  const admin = createSupabaseAdminClient();

  const { data } = await admin
    .from("catalog_product_drafts")
    .select(
      // SLICE 18F: vendor_name + brand_name are read because the memory key is
      // rebuilt from product IDENTITY, not from pos_product_key (which is
      // `sku ?? lot_code` and therefore unstable across deliveries).
      "unit_cost_minor_units, manifest_id, pos_product_key, name, brand_name, vendor_name, inventory_type, category, strain_name, lot_id",
    )
    .eq("id", draftId)
    .maybeSingle();
  const row = data as {
    unit_cost_minor_units: number | null;
    manifest_id: string | null;
    pos_product_key: string | null;
    name: string;
    brand_name: string | null;
    vendor_name: string | null;
    inventory_type: string | null;
    category: string | null;
    strain_name: string | null;
    lot_id: string | null;
  } | null;
  const cost = row?.unit_cost_minor_units ?? null;

  // Fix Phase 0.2 (G-51): a draft made from a trade SAMPLE lot (for example
  // one seeded before this fix) can never be approved onto the menu. Fails
  // closed: if the lot cannot be read, the approval is refused.
  if (row?.lot_id) {
    const { data: lotRow, error: lotErr } = await admin
      .from("inventory_lots")
      .select("id, is_sample")
      .eq("id", row.lot_id)
      .maybeSingle();
    if (lotErr) {
      return { ok: false, error: "Could not check whether this product is a trade sample, so it was not approved. Try again." };
    }
    if (isSampleLot(lotRow as { is_sample?: boolean | null } | null)) {
      return { ok: false, error: SAMPLE_NOT_FOR_SALE_MESSAGE };
    }
  }

  // R50 S3: a draft on a manifest REBUILT from the Cultivera export is a card
  // that is already selling. Approving it catalogues the product (KB, facts,
  // golden record); it never prices or stages anything. The recorded price is
  // the LIVE one, re-read now (never the form's), and only when every size of
  // the card agrees; otherwise none. If the manifest kind cannot be read the
  // approval is refused - we cannot tell which rules apply (fail closed).
  let reonboarding = false;
  let refreshesCard = false;
  // R74 S17: true when the S15 gate saw a category hold on this product and
  // passed it with a person's pick in THIS submission. Marked on the draft's
  // provenance so the card refresh may un-hide that one card.
  let heldPickedNow = false;
  let recordedPrice: number | null = priceMinor;
  if (row?.manifest_id) {
    const { data: kindRow, error: kindErr } = await admin
      .from("inbound_manifests")
      .select("id, payload_kind:raw_payload->>kind")
      .eq("id", row.manifest_id)
      .maybeSingle();
    if (kindErr) {
      return { ok: false, error: "Could not read this product's delivery, so it was not approved. Try again." };
    }
    const kind = (kindRow as { payload_kind?: string | null } | null)?.payload_kind ?? null;
    reonboarding = stagingSkipForManifestKind(kind) !== null;
    // R50 S3c: a manifest rebuilt from Cultivera now STAGES on approval in
    // refresh mode (the live card is rebuilt from our records; its price,
    // sizes and visibility never change). CULTIVERA_CARD_REFRESH=off and the
    // POS-import migration manifest keep the S3 rule (no staging).
    refreshesCard = refreshStagingForKind(kind, process.env[CARD_REFRESH_ENV]);
  }
  if (reonboarding) {
    let live: number | null = null;
    const key = row?.pos_product_key?.trim() ?? "";
    const published = key ? await getPublishedVersion() : null;
    if (published && key) {
      const read = await loadLivePricesForKeys(admin, published.id, [key]);
      if (!read.ok) {
        return { ok: false, error: "Could not read the live menu price, so it was not approved. Try again." };
      }
      live = read.prices.get(key) ?? null;
    }
    // R74 S15: the "pick a category before finishing" gate. A live card the
    // transform HELD for a category (hidden_reason "needs_category") carries
    // a placeholder category, which the resolver below would accept as
    // resolved. It needs a person's pick in THIS submission - never the
    // placeholder, never a remembered pick. An unreadable hold refuses.
    // The published version is re-read STRICTLY here (getPublishedVersion
    // answers null on a read error too, which would look like "no hold").
    let holdRead: CategoryHoldRead = { ok: true, held: false };
    if (key) {
      const holds = await loadPublishedCategoryHoldKeys(admin, [key]);
      holdRead = holds.ok ? { ok: true, held: holds.held.has(key) } : { ok: false };
    }
    const hold = categoryGate(holdRead, classification?.chosenWebsiteCategory ?? null);
    if (!hold.ok) {
      return { ok: false, error: hold.error };
    }
    heldPickedNow = holdRead.ok && holdRead.held;
    const plan = reonboardApproval(live);
    recordedPrice = plan.priceMinor; // null = no single live price; nothing recorded
    // A batch caller's skipStaging is always kept (it stages once itself).
    opts = { ...opts, skipStaging: opts.skipStaging || (plan.skipStaging && !refreshesCard) };
  } else {
    // R50 S3: only a re-onboarding may approve without a price; an ordinary
    // draft always needs a positive whole-cent price (validatePrice allows
    // anything when there is no cost, so this check is not redundant).
    if (!Number.isInteger(priceMinor) || priceMinor <= 0) {
      return { ok: false, error: "Enter a price greater than $0." };
    }
    const settings = await getPricingSettings();
    // T-319: validate the override against the SAME tax-inclusive, whole-dollar
    // floor the auto price used (category picks the tax divisor).
    const check = validatePrice(priceMinor, cost, settings, row?.category ?? null);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
  }

  // SLICE 64 (owner bug B3): the classification GATE. Re-run the resolver +
  // labeler server-side (NEVER trust the form's idea of what was needed):
  // when the resolver has no website category, or the type labeler is below
  // 90% confidence, the approval must carry a human pick from OUR closed
  // taxonomy - otherwise the approved product would be silently refused at
  // injection time. Picks are validated against the closed vocabularies.
  const resolution = await resolveWebsiteCategoryForLot({
    posProductKey: row?.pos_product_key ?? null,
    productName: row?.name ?? null,
    inventoryType: row?.inventory_type ?? null,
    category: row?.category ?? null,
  });
  const assessment = assessDraftClassification({
    productName: row?.name ?? null,
    inventoryType: row?.inventory_type ?? null,
    resolvedWebsiteCategory: resolution.websiteCategory,
  });
  // SLICE 78: owner-created categories (DB registry) are legal picks too —
  // the closed set becomes hardcoded taxonomy ∪ active registry values.
  // SLICE 92: same for owner-created product types (inventory_types labels —
  // includes rows created inline during onboarding moments earlier).
  const [registryLabels, ownerTypes] = await Promise.all([
    loadCategoryLabelMap(),
    listInventoryTypes({ includeInactive: false }),
  ]);
  // R32: IDENTITY MEMORY. "I often see a yellow needs type warning, even
  // after I have received the same product before and had it set before."
  // Re-derived server-side from the approved history (never from the form):
  // this product's own earlier human decisions (shelf, type, strain type),
  // then the labeler, then a category with exactly one product type. The
  // card shows the SAME effectiveHouseType verdict, so what the approver
  // saw is what the gate enforces - including "Approve all priced".
  const priorPicks = await listPriorOnboardingPicks();
  const recall = recallOnboardingPicks({
    candidate: { vendorName: row?.vendor_name ?? null, brandName: row?.brand_name ?? null, productName: row?.name ?? null },
    resolvedWebsiteCategory: resolution.websiteCategory,
    history: priorPicks,
    allowedTypeLabels: new Set<string>([...ownerTypes.map((t) => t.label), ...INVENTORY_TYPE_CATALOG.map((e) => e.label)]),
  });
  const submittedCategory = classification?.chosenWebsiteCategory?.trim() || null;
  const effectiveShelf = submittedCategory ?? resolution.websiteCategory ?? recall.websiteCategory?.value ?? null;
  const effectiveType = effectiveHouseType({
    labeler: {
      houseType: assessment.house.houseType,
      confidence: assessment.house.confidence,
      autoAssigned: !assessment.needsTypePick,
    },
    recalled: recall.houseType,
    websiteCategory: effectiveShelf,
    ownerTypes: ownerTypes.map((t) => ({ label: t.label, websiteCategory: t.website_category })),
  });
  const gateAssessment = {
    needsCategoryPick: assessment.needsCategoryPick && recall.websiteCategory === null,
    needsTypePick: effectiveType.needsTypePick,
  };
  const choice = validateClassificationChoice({
    assessment: gateAssessment,
    chosenWebsiteCategory: classification?.chosenWebsiteCategory ?? null,
    chosenHouseType: classification?.chosenHouseType ?? null,
    extraCategoryValues: Object.keys(registryLabels),
    extraTypeLabels: ownerTypes.map((t) => t.label),
  });
  if (!choice.ok) {
    return { ok: false, error: choice.error };
  }

  // SLICE 93: validate the approver's strain-type pick against the canonical
  // taxonomy (empty / "unknown" = no pick; junk is refused - the form is
  // never trusted). Strain type is never a GATE - it stays optional.
  const strainChoice = validateStrainTypeChoice(classification?.chosenStrainType);
  if (!strainChoice.ok) {
    return { ok: false, error: strainChoice.error };
  }

  // SLICE 18-0: the COMPLIANCE classification gate.
  //
  // Assessed against the category this product will ACTUALLY sit in, which is
  // the human's pick when they made one and the resolver's verdict otherwise.
  // Using the resolver's value alone would let somebody re-shelve a product
  // onto `topical` in the same submission that skips the suppository question.
  //
  // Re-derived server-side from the row we already loaded - the form's idea of
  // what was required is never trusted, exactly as with SLICE 64 above.
  const complianceAssessment = assessReceivingClassification({
    productName: row?.name ?? null,
    inventoryType: row?.inventory_type ?? null,
    resolvedWebsiteCategory: choice.chosenWebsiteCategory ?? resolution.websiteCategory ?? recall.websiteCategory?.value ?? null,
  });
  const compliance = validateReceivingClassificationChoice({
    assessment: complianceAssessment,
    otherwiseTaken: classification?.otherwiseTaken ?? null,
    unitsPerPackage: classification?.unitsPerPackage ?? null,
    lowThcLiquid: classification?.lowThcLiquid ?? null,
    unitThcMg: classification?.unitThcMg ?? null,
  });
  if (!compliance.ok) {
    return { ok: false, error: compliance.error };
  }

  // SLICE L5: the VOLUME gate.
  //
  // Assessed against the SAME category the compliance gate used (the human's
  // pick when they made one, the resolver's verdict otherwise), so a product
  // cannot be re-shelved onto a liquid shelf in the very submission that skips
  // the measurement.
  //
  // The DERIVED volume is re-read from the draft row we already loaded, never
  // taken from the form: a client that could assert "L3 already measured this"
  // could switch the gate off for the products that need it most.
  //
  // It is derived HERE with the SAME two calls draft-injection-core.ts makes at
  // injection time (extractNameFacts -> deriveNetVolumeMl), because
  // catalog_product_drafts stores no net_volume_ml — verified against the
  // migrations, not assumed. Using the same pair is what guarantees the gate
  // asks exactly when injection would otherwise have recorded nothing.
  const derivedFacts = extractNameFacts(row?.name ?? null);
  const derivedVolume = deriveNetVolumeMl({
    rawName: row?.name ?? null,
    sizes: derivedFacts.sizes,
    packCount: derivedFacts.packCount,
  });
  // SLICE T1 — the weight comes from the SAME sizes array the volume came
  // from, so a salve labelled "2oz" is already measured and the gate has
  // nothing to ask. Deriving it from a second source is how the two would
  // drift apart.
  const derivedWeightGrams = deriveNetWeightGrams(derivedFacts.sizes);
  const volumeAssessment = assessReceivingVolume({
    resolvedWebsiteCategory: choice.chosenWebsiteCategory ?? resolution.websiteCategory ?? recall.websiteCategory?.value ?? null,
    derivedVolumeMl: derivedVolume.netVolumeMl,
    derivedWeightGrams,
  });
  const volume = validateReceivingVolumeChoice({
    assessment: volumeAssessment,
    volumeQuantity: classification?.volumeQuantity ?? null,
    volumeUnit: classification?.volumeUnit ?? null,
  });
  if (!volume.ok) {
    return { ok: false, error: volume.error };
  }

  // Persist the picks ONLY when the human made one - on a pre-0141 database
  // an approval without picks keeps working exactly as before, and an
  // approval WITH picks fails with a friendly pointer at the migration.
  const update: Record<string, unknown> = {
    price_minor_units: recordedPrice,
    status: "approved",
    updated_by: actorId,
  };
  if (choice.chosenWebsiteCategory !== null) update.chosen_website_category = choice.chosenWebsiteCategory;
  if (choice.chosenHouseType !== null) update.chosen_house_type = choice.chosenHouseType;
  // SLICE 93 (migration 0146): the strain-type pick, only when made.
  if (strainChoice.value !== null) update.chosen_strain_type = strainChoice.value;

  // R32: carry the KEPT verdicts onto the draft so they reach the menu
  // (draft-injection reads chosen_* first) and the NEXT delivery's memory.
  // Only remembered human decisions and the deterministic one-type-category
  // verdict are persisted; a >=90 labeler verdict is re-derived by the menu
  // exactly as before. Every value carries its provenance stamp below.
  const onboardingProvenance: Record<string, string> = {};
  if (choice.chosenWebsiteCategory !== null) {
    onboardingProvenance[ONBOARDING_PROVENANCE_KEYS.websiteCategory] = submittedPickProvenance(choice.chosenWebsiteCategory, recall.websiteCategory);
  } else if (!resolution.websiteCategory && recall.websiteCategory) {
    update.chosen_website_category = recall.websiteCategory.value;
    onboardingProvenance[ONBOARDING_PROVENANCE_KEYS.websiteCategory] = ONBOARDING_PICK_PROVENANCE.remembered;
  }
  if (choice.chosenHouseType !== null) {
    onboardingProvenance[ONBOARDING_PROVENANCE_KEYS.houseType] = submittedPickProvenance(choice.chosenHouseType, recall.houseType);
  } else if (effectiveType.value !== null && effectiveType.persistProvenance !== null) {
    update.chosen_house_type = effectiveType.value;
    onboardingProvenance[ONBOARDING_PROVENANCE_KEYS.houseType] = effectiveType.persistProvenance;
  }
  let effectiveStrain: EffectiveStrain | null = null;
  if (strainChoice.value !== null) {
    onboardingProvenance[ONBOARDING_PROVENANCE_KEYS.strainType] = submittedPickProvenance(strainChoice.value, recall.strainType);
  } else {
    const strainSignal = (await loadStrainTypeSignals([
      { id: draftId, name: row?.name ?? "", strain_name: row?.strain_name ?? null, lot_id: row?.lot_id ?? null },
    ])).suggestions.get(draftId) ?? null;
    effectiveStrain = effectiveStrainType({ recalled: recall.strainType, suggestion: strainSignal });
    if (effectiveStrain.persistOnDraft && effectiveStrain.value !== null) {
      update.chosen_strain_type = effectiveStrain.value;
      onboardingProvenance[ONBOARDING_PROVENANCE_KEYS.strainType] = ONBOARDING_PICK_PROVENANCE.remembered;
    }
  }

  // SLICE 18-0 (migration 0218): the compliance classification.
  //
  // Unlike the picks above, otherwise_taken is written on EVERY approval, not
  // only when a human answered. That is the point: after this slice, an
  // approved product always carries a definite answer, so the ten-unit limit
  // can never fail to engage merely because nobody filled a box in. What
  // distinguishes the two cases is the provenance column, not the absence of
  // a value - "the machine assumed no" and "a person said no" are both
  // recorded, and 18A's worklist reads them apart.
  update.chosen_otherwise_taken = compliance.otherwiseTaken;
  // SLICE 18F: was this answer CONFIRMED FROM MEMORY rather than freshly
  // asserted? The owner chose Option B, so the two must not look identical in
  // the audit trail.
  //
  // THE MEMORY IS RE-DERIVED SERVER-SIDE, exactly as the assessment above is.
  // The form never gets to claim "this was remembered" - a client that could
  // assert its own provenance could launder a fresh guess into a value that
  // reads as corroborated by history. We re-read the history, recompute the
  // recall, and only then decide.
  //
  // It counts as remembered ONLY when a real memory existed AND the human's
  // submitted answer matches it. If they changed the answer, that is a fresh
  // human decision about a product whose formulation may have changed - and
  // recording it as `remembered` would credit it to a prior decision that in
  // fact disagreed.
  let classificationProvenance: Record<string, string> = compliance.provenance;
  if (compliance.provenance.otherwiseTaken === RECEIVING_CLASSIFICATION_PROVENANCE.human) {
    const remembered = recallClassification({
      candidate: {
        vendorName: row?.vendor_name ?? null,
        brandName: row?.brand_name ?? null,
        productName: row?.name ?? null,
        category: choice.chosenWebsiteCategory ?? resolution.websiteCategory ?? row?.category ?? null,
      },
      history: await listPriorClassifications(),
    });
    if (remembered !== null && remembered.otherwiseTaken === compliance.otherwiseTaken) {
      classificationProvenance = {
        ...classificationProvenance,
        otherwiseTaken: CLASSIFICATION_MEMORY_PROVENANCE.remembered,
      };
    }
  }
  classificationProvenance = { ...classificationProvenance, ...onboardingProvenance, ...categoryHoldPickProvenance(heldPickedNow) };
  update.chosen_classification_provenance = classificationProvenance;
  if (compliance.unitsPerPackage !== null) update.chosen_units_per_package = compliance.unitsPerPackage;
  // The low-THC pair stays absent when unanswered - here silence is safe (the
  // product simply keeps the tighter liquid limit) and inventing a `false`
  // would be a claim nobody made.
  if (compliance.lowThcLiquid !== null) update.chosen_low_thc_liquid = compliance.lowThcLiquid;
  if (compliance.unitThcMg !== null) update.chosen_unit_thc_mg = compliance.unitThcMg;
  // SLICE L5 (migration 0224): the measured package volume, written ONLY when a
  // human actually measured. Absent stays absent — inventing a number here
  // would be precisely the failure the gate exists to prevent, because the
  // register would then enforce a statutory limit against a size nobody read
  // off the package.
  if (volume.netVolumeMl !== null) update.chosen_net_volume_ml = volume.netVolumeMl;

  const { error } = await admin
    .from("catalog_product_drafts")
    .update(update)
    .eq("id", draftId);
  if (error) {
    const missingColumn =
      error.code === "42703" ||
      /column .* does not exist|could not find .* column/i.test(error.message ?? "");
    // SLICE 18-0 (0218) is checked FIRST because it is the only one of the
    // three that is written on every approval - on a database missing 0218
    // every approval fails, so naming 0141 or 0146 would send the owner to
    // the wrong migration.
    if (missingColumn && update.chosen_otherwise_taken !== undefined) {
      return {
        ok: false,
        error:
          "Saving the compliance classification needs database migration 0218 " +
          "(supabase/migrations/0218_receiving_classification.sql). Run it, then approve again.",
      };
    }
    if (missingColumn && update.chosen_strain_type !== undefined) {
      return {
        ok: false,
        error:
          "Saving your strain-type pick needs database migration 0146 (supabase/migrations/0146_draft_strain_type_choice.sql). Run it, then approve again.",
      };
    }
    if (
      missingColumn &&
      (update.chosen_website_category !== undefined || update.chosen_house_type !== undefined)
    ) {
      return {
        ok: false,
        error:
          "Saving your category/type pick needs database migration 0141 (supabase/migrations/0141_draft_classification_choice.sql). Run it, then approve again.",
      };
    }
    return { ok: false, error: error.message };
  }

  // SLICE 18E: MIRROR THE CLASSIFICATION ONTO THE LOT ROW (provenance).
  //
  // Until this slice the approver's answers stopped at the draft and the menu.
  // The receiving dock reads `inventory_lots.otherwise_taken` to tell "nobody
  // has classified this yet" from "somebody already answered"
  // (intake-store.ts:1470, intake-review-core.ts:158), and the receiving insert
  // always writes null there because a WA manifest has no such field
  // (intake-store.ts:562-565). So the column could never stop being null and
  // the suppository warning could never be silenced - on the very product a
  // human had just classified. That is warning fatigue, and a checklist people
  // scroll past is worse than no checklist.
  //
  // ORDER MATTERS, and it is the same order actions.ts:756-790 uses for the
  // manager-facing correction:
  //
  //   1. the AUTHORITATIVE write (the draft update above, which the staging
  //      path carries to `menu_items` - the surface the register enforces
  //      from) happens FIRST and may fail the approval;
  //   2. this PROVENANCE write happens after and is BEST-EFFORT.
  //
  // It must never fail the approval. By this point the answer is already
  // saved; aborting here would tell the owner nothing was recorded when in
  // fact the classification IS in force. A failure is recorded in the audit
  // trail instead - the `lot_row_write_failed` precedent - so a reader can
  // see that the lot row disagrees rather than being quietly misled.
  let mirrorOutcome: Record<string, unknown> = {};
  try {
    const mirror = planClassificationMirror({
      lotId: row?.lot_id ?? null,
      otherwiseTaken: compliance.otherwiseTaken,
      unitsPerPackage: compliance.unitsPerPackage,
      lowThcLiquid: compliance.lowThcLiquid,
      unitThcMg: compliance.unitThcMg,
    });
    if (!mirror.write) {
      mirrorOutcome = { lot_mirror_skipped: mirror.code };
    } else {
      const { error: mErr } = await admin
        .from("inventory_lots")
        .update({ ...mirror.patch, updated_by: actorId })
        .eq("id", mirror.lotId);
      if (mErr) {
        // A database missing 0216/0217 has no columns to mirror into. Name the
        // migrations rather than surfacing a raw PostgREST string, and keep
        // going - the classification is already saved where it counts.
        const missing =
          mErr.code === "42703" ||
          /column .* does not exist|could not find .* column/i.test(mErr.message ?? "");
        mirrorOutcome = {
          lot_row_write_failed: missing
            ? "The compliance columns aren't in the database yet (migrations 0216 and 0217)."
            : mErr.message,
        };
      } else {
        mirrorOutcome = {
          lot_mirrored: mirror.lotId,
          lot_mirror_patch: mirror.patch,
        };
      }
    }
  } catch (err) {
    mirrorOutcome = {
      lot_row_write_failed: err instanceof Error ? err.message : String(err),
    };
  }

  // The provenance write is auditable on its own terms: what was mirrored,
  // where, or precisely why not. Without this record a silent skip would be
  // indistinguishable from a successful mirror.
  await recordAudit({
    actorId,
    action: "catalog_draft.classification_mirrored",
    entityType: "inventory_lot",
    entityId: row?.lot_id ?? draftId,
    after: {
      draft_id: draftId,
      pos_product_key: row?.pos_product_key ?? null,
      otherwise_taken: compliance.otherwiseTaken,
      units_per_package: compliance.unitsPerPackage,
      low_thc_liquid: compliance.lowThcLiquid,
      unit_thc_mg: compliance.unitThcMg,
      provenance: compliance.provenance,
      ...mirrorOutcome,
      basis:
        "WAC 314-55-095(1)(d)(i)(D) ten-unit 'otherwise taken into the body' limit and (E)/(F) " +
        "low-THC liquid limit. Answered by a human at Product Onboarding. The enforcement copy " +
        "lives on menu_items; this lot-row write is provenance only (migration 0219) and never " +
        "changes what the register does.",
    },
  }).catch(() => {});

  // R25 A: THE STRAIN TYPE ON THE LOT. Owner: "the strain type did not get
  // saved to the inventory page, or it is unaware of them. I entered the
  // strain type for all products in onboarding." The pick above reached the
  // draft, the strain library and the menu, but never inventory_lots, the
  // column the inventory list and the lot page read. Mirror the HUMAN pick
  // (only a pick; no pick = the lot keeps the manifest's stated value) with
  // fact_provenance.strain_type = "reviewer". Same ordering doctrine as the
  // classification mirror above: the approval is already saved, so this is
  // best-effort and every outcome (written, skipped and why, failed) is in
  // the audit trail.
  await mirrorStrainTypePickToLot(admin, {
    draftId,
    lotId: row?.lot_id ?? null,
    humanPick: strainChoice.value,
    actorId,
    // R32: no pick -> fill an EMPTY lot with the effective (remembered or
    // >=90 machine) value, machine provenance, never over an existing value.
    machineFill: effectiveStrain,
  });

  // SLICE 93: "It should save to the kb as well so it auto attaches on that
  // product when we get new lots in." Fold the machine signals (curated KB >
  // manifest's stated fact > name parse) with the human's pick on top, then
  // gap-fill kb_strains under the pure policy: create a missing row, fill a
  // null/unknown type, and only a HUMAN pick may flip a curated value. The
  // machine never overrides curation. Best-effort - a KB hiccup never fails
  // the approval (the pick is already persisted on the draft).
  //
  // R24 (bible S12.2 + S12.6): with GOLDEN_RECORD_ON_APPROVE on (the default)
  // the approval goes through the attach door instead (attachOnApproval): the
  // SAME strain-type rules, PLUS the kb_products row at the lot's natural key
  // (created as a hidden draft, gap-filled with the facts the draft already
  // counts) and the fill-only kb_product_id links on the draft and lot.
  // GOLDEN_RECORD_ON_APPROVE=off is the rollback: the SLICE 93 path below,
  // unchanged. Dynamic import, like the staging below: the door's graph is
  // only loaded by an approval.
  try {
    const { goldenRecordOn } = await import("@/lib/catalog/golden-record-server");
    if (goldenRecordOn()) {
      const { attachOnApproval } = await import("@/lib/catalog/attach-facts");
      const attached = await attachOnApproval({
        draftId,
        humanStrainPick: strainChoice.value,
        productName: row?.name ?? null,
        actorId,
      });
      if (!attached.ok) console.error("[catalog-drafts] approval KB attach failed:", attached.error ?? attached.note);
    } else {
      await saveStrainTypeToKb(admin, {
        strainName: row?.strain_name ?? null,
        lotId: row?.lot_id ?? null,
        productName: row?.name ?? null,
        humanPick: strainChoice.value,
        actorId,
      });
    }
  } catch (err) {
    console.error("[catalog-drafts] strain-type KB save failed:", err);
  }

  // Intake auto-carry + auto-publish (owner-approved Option 1): the moment a
  // received product is APPROVED with a price, stage an intake-origin menu
  // version (current live menu carried forward + this newly approved product)
  // and publish it immediately — pressing "Approve" IS the go-live decision,
  // so the product reaches the customer menu + front POS with no further
  // clicks. On a publish hiccup (or a fact-review hold) the staged version
  // waits in the Publish command center (Admin → Publish Menu) as the manual
  // fallback. Best-effort + dynamic import to avoid pulling
  // server-only menu code into every caller of this module; a staging/publish
  // hiccup must never fail the approval itself.
  if (row?.manifest_id && !opts.skipStaging) {
    // D247: the onboarding button hands the rebuild to the background queue
    // (one worker, coalesced: ten approvals in a minute = about two rebuilds).
    if (opts.backgroundStaging) {
      const { queueMenuRestage } = await import("@/lib/pos/menu-restage-queue");
      const { restageBackgroundOn, MENU_RESTAGE_ENV } = await import("@/lib/pos/menu-restage-queue-core");
      if (restageBackgroundOn(process.env[MENU_RESTAGE_ENV]) && (await queueMenuRestage(row.manifest_id, actorId))) {
        return { ok: true, stagingQueued: true };
      }
    }
    try {
      const { stageIntakeMenuVersionForManifest } = await import("@/lib/pos/intake-menu-staging");
      await stageIntakeMenuVersionForManifest(row.manifest_id, actorId);
    } catch (err) {
      console.error("[catalog-drafts] intake auto-carry after approve failed:", err);
    }
  }

  return { ok: true };
}

/**
 * S17 (bible S17.2 bullet 1): "Approve all priced" for ONE delivery.
 *
 * Reads the delivery's in-review drafts that have an automatic price (named
 * columns, oldest first, capped at BATCH_APPROVE_MAX with an exact count so
 * the rest is reported, never silently dropped), approves each one AT that
 * price through approveDraftWithPrice - so every server gate (price floor,
 * classification, compliance, volume) still runs, and a refused row is
 * skipped and reported - and then stages the menu ONCE for the whole batch
 * (one version, one publish: bible S17.6).
 */
export async function approveAllPricedForManifest(
  manifestId: string,
  actorId: string | null,
): Promise<{ ok: boolean; error?: string; result?: BatchResult; versionId?: string | null }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured." };
  if (!batchStagingEnabled(process.env[BATCH_STAGING_ENV])) {
    return { ok: false, error: "Approving a whole delivery at once is switched off (INTAKE_BATCH_STAGING)." };
  }
  if (!isUuid(manifestId)) return { ok: false, error: "That delivery link is not valid." };
  const admin = createSupabaseAdminClient();
  const { data, error, count } = await admin
    .from("catalog_product_drafts")
    .select("id, status, suggested_price_minor_units", { count: "exact" })
    .eq("manifest_id", manifestId)
    .eq("status", "draft")
    .not("suggested_price_minor_units", "is", null)
    .order("created_at", { ascending: true })
    .limit(BATCH_APPROVE_MAX);
  if (error) return { ok: false, error: error.message };
  const rows = (data as BatchDraftRow[] | null) ?? [];
  const plan = planBatchApprove(rows);
  // Rows beyond this read (exact count) are reported for another click.
  const overflow = Math.max(0, (count ?? rows.length) - rows.length) + plan.overflow;
  const { result, versionId } = await runBatchApprove(
    { approve: plan.approve, overflow, refused: rows.length - plan.approve.length - plan.overflow },
    // Every gate runs; only the per-approval staging is deferred ...
    (id, priceMinor) => approveDraftWithPrice(id, priceMinor, actorId, undefined, { skipStaging: true }),
    // ... to this ONE staging for the whole batch (bible S17.6).
    async (batchCount) => {
      const { stageIntakeMenuVersionForManifest } = await import("@/lib/pos/intake-menu-staging");
      const staged = await stageIntakeMenuVersionForManifest(manifestId, actorId, { batchCount });
      return { versionId: staged.versionId };
    },
  );
  await recordAudit({
    actorId,
    action: "catalog_draft.batch_approved",
    entityType: "inbound_manifest",
    entityId: manifestId,
    after: batchAuditAfter(manifestId, result, versionId),
  });
  return { ok: true, result, versionId };
}

/**
 * SLICE 93: persist an approval's strain-type verdict into kb_strains so it
 * auto-attaches on FUTURE lots of the same strain (injection + staging read
 * kb_strains by slug). Pure policy in decideKbStrainTypeWrite: create the
 * missing row, gap-fill a null/unknown type, flip ONLY on a human pick -
 * the machine never overrides curation. Every write is audited.
 */
/** R25 A: audit action for the lot strain-type mirror (approval). */
export const LOT_STRAIN_TYPE_MIRROR_AUDIT_ACTION = "catalog_draft.strain_type_mirrored";

/**
 * R25 A: copy the approver's strain-type pick onto the inventory lot. Planned
 * by the pure intake-lot-facts-core; never throws; always audited.
 */
export async function mirrorStrainTypePickToLot(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  input: {
    draftId: string;
    lotId: string | null;
    humanPick: string | null;
    actorId: string | null;
    /**
     * R32: the approval's effective strain type when NO human pick was made
     * (remembered decision for this product, else a >=90 machine verdict).
     * Fill-only (planLotStrainFill): an empty lot gets it with machine
     * provenance; a lot that already carries any value is never touched.
     */
    machineFill?: Pick<EffectiveStrain, "value" | "lotProvenance"> | null;
  },
): Promise<{ written: boolean; code: string }> {
  let outcome: Record<string, unknown> = {};
  let result: { written: boolean; code: string } = { written: false, code: "not_run" };
  let before: string | null = null;
  const fill = !input.humanPick && input.machineFill && input.machineFill.value ? input.machineFill : null;
  try {
    let lot: { strain_type: string | null; fact_provenance: unknown } | null = null;
    if (input.lotId && (input.humanPick || fill)) {
      const { data, error } = await admin
        .from("inventory_lots")
        .select("id, strain_type, fact_provenance")
        .eq("id", input.lotId)
        .maybeSingle();
      if (error) {
        // Never write blind over a value we could not read.
        outcome = { lot_read_failed: error.message };
        result = { written: false, code: "lot_read_failed" };
      } else if (!data) {
        outcome = { lot_mirror_skipped: "lot_not_found" };
        result = { written: false, code: "lot_not_found" };
      } else {
        lot = data as { strain_type: string | null; fact_provenance: unknown };
      }
    }
    if (result.code === "not_run" && fill) {
      const fp = planLotStrainFill({
        lotId: input.lotId,
        effective: fill,
        lotStrainType: lot?.strain_type ?? null,
        lotFactProvenance: lot?.fact_provenance ?? null,
      });
      if (!fp.write) {
        outcome = { lot_mirror_skipped: fp.code, reason: fp.reason, machine_fill: fill.value };
        result = { written: false, code: fp.code };
      } else {
        before = lot?.strain_type ?? null;
        const { error: wErr } = await admin
          .from("inventory_lots")
          .update({ ...fp.patch, updated_by: input.actorId })
          .eq("id", fp.lotId);
        if (wErr) {
          outcome = { lot_row_write_failed: wErr.message };
          result = { written: false, code: "write_failed" };
        } else {
          outcome = { lot_mirrored: fp.lotId, strain_type: fp.patch.strain_type, provenance: fp.patch.fact_provenance.strain_type, machine_fill: true };
          result = { written: true, code: "filled" };
        }
      }
    }
    if (result.code === "not_run") {
      const plan = planLotStrainTypeMirror({
        lotId: input.lotId,
        humanPick: input.humanPick,
        lotStrainType: lot?.strain_type ?? null,
        lotFactProvenance: lot?.fact_provenance ?? null,
      });
      if (!plan.write) {
        outcome = { lot_mirror_skipped: plan.code, reason: plan.reason };
        result = { written: false, code: plan.code };
      } else {
        before = plan.before;
        const { error: wErr } = await admin
          .from("inventory_lots")
          .update({ ...plan.patch, updated_by: input.actorId })
          .eq("id", plan.lotId);
        if (wErr) {
          outcome = { lot_row_write_failed: wErr.message };
          result = { written: false, code: "write_failed" };
        } else {
          outcome = { lot_mirrored: plan.lotId, strain_type: plan.patch.strain_type, provenance: LOT_STRAIN_TYPE_HUMAN_PROVENANCE };
          result = { written: true, code: "written" };
        }
      }
    }
  } catch (err) {
    outcome = { lot_row_write_failed: err instanceof Error ? err.message : String(err) };
    result = { written: false, code: "threw" };
  }
  await recordAudit({
    actorId: input.actorId,
    action: LOT_STRAIN_TYPE_MIRROR_AUDIT_ACTION,
    entityType: "inventory_lot",
    entityId: input.lotId ?? input.draftId,
    before: { strain_type: before },
    after: { draft_id: input.draftId, human_pick: input.humanPick, ...outcome },
  }).catch(() => {});
  return result;
}

async function saveStrainTypeToKb(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  input: {
    strainName: string | null;
    lotId: string | null;
    productName: string | null;
    /** The approver's validated pick (canonical), or null when none was made. */
    humanPick: string | null;
    actorId: string | null;
  },
): Promise<void> {
  const name = input.strainName?.trim();
  if (!name) return; // no strain on the draft - nothing to attach the type to.
  const slug = strainSlug(name);

  // Existing curated row (the same slug convention injection/staging read by).
  const { data: strainData } = await admin
    .from("kb_strains")
    .select("id, strain_type")
    .eq("slug", slug)
    .maybeSingle();
  const existing = strainData as { id: string; strain_type: string | null } | null;

  // The manifest's stated fact ([H]/[I]/[S] intake split on inventory_lots).
  let lotStrainType: string | null = null;
  if (input.lotId) {
    const { data: lotData } = await admin
      .from("inventory_lots")
      .select("strain_type")
      .eq("id", input.lotId)
      .maybeSingle();
    lotStrainType = (lotData as { strain_type: string | null } | null)?.strain_type ?? null;
  }

  // The verdict: the human's pick, else the >=90% machine suggestion. A
  // below-bar hint is never written - never guess.
  let verdict = input.humanPick;
  let source: "human" | "auto" = "human";
  if (!verdict) {
    const suggestion = suggestStrainType({
      kbStrainType: existing?.strain_type ?? null,
      lotStrainType,
      productName: input.productName,
    });
    if (
      !suggestion ||
      suggestion.confidence < STRAIN_TYPE_AUTO_MIN_CONFIDENCE ||
      suggestion.source === "strain library" // already in the KB - nothing to save.
    ) {
      return;
    }
    verdict = suggestion.value;
    source = "auto";
  }

  const decision = decideKbStrainTypeWrite({
    exists: Boolean(existing?.id),
    existingType: existing?.strain_type ?? null,
    verdict: verdict as Parameters<typeof decideKbStrainTypeWrite>[0]["verdict"],
    source,
  });
  if (decision.action === "skip") return;

  if (decision.action === "create") {
    const { error } = await admin.from("kb_strains").insert({
      slug,
      name,
      strain_type: verdict,
      active: true,
      created_by: input.actorId,
      updated_by: input.actorId,
    });
    if (error) throw new Error(error.message);
  } else {
    // set (gap-fill) or flip (human override of a curated value).
    const { error } = await admin
      .from("kb_strains")
      .update({ strain_type: verdict, updated_by: input.actorId })
      .eq("id", existing!.id);
    if (error) throw new Error(error.message);
  }

  await recordAudit({
    actorId: input.actorId,
    action: "kb.strain.type_from_onboarding",
    entityType: "kb_strain",
    entityId: slug,
    before: { strain_type: existing?.strain_type ?? null },
    after: { strain_type: verdict, decision: decision.action, source, reason: decision.reason },
  }).catch(() => {});
}
