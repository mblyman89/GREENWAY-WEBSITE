import { suspectedDuplicateOf } from "@/lib/inventory/intake-store";
import { fixerHref } from "@/lib/inventory/brand-fixer-core";
import { notFound } from "next/navigation";
import { safeAdminPath } from "@/lib/media/return-state-core";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import {
  MANUAL_ADJUSTMENT_REASONS,
  MANUAL_ADJUSTMENT_REASON_LABELS,
  adjustmentReasonLabel,
  adjustmentActorName,
} from "@/lib/inventory/manual-adjustment-core";
import {
  MANUAL_LOT_STATUSES,
  MANUAL_LOT_STATUS_LABELS,
  formatPacificDateTime,
} from "@/lib/inventory/lot-lifecycle-core";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs } from "@/components/admin/ux";
import { StatCard } from "@/components/admin/StatCard";
import { Field, Input, Textarea, Select, Button } from "@/components/admin/ui";
import Link from "next/link";
import {
  getLotById,
  listLotAdjustments,
  getStaffNames,
  listLotStatusHistory,
  getManifestById,
} from "@/lib/inventory/store";
import { loadMenuCategoriesForKeys, resolveWebsiteCategoryForLot } from "@/lib/inventory/website-category-resolver-server";
import { lotLabPercentLabel, lotPotencyLabel, lotTypeLabel } from "@/lib/inventory/lot-table-core";
import { expiryProvenance, expiryStatus } from "@/lib/inventory/expiry-rules-core";
import { STRAIN_TYPE_OPTIONS } from "@/lib/inventory/lot-edit-core";
import { strainDrift } from "@/lib/inventory/lot-details-propagation-core";
import { loadLotWebsiteStrainCards } from "@/lib/inventory/lot-propagation-store";
import { listVendors, listAllBrands } from "@/lib/vendors/store";
import { getEnrichment, mediaUrlsForIds } from "@/lib/enrichment/store";
// PR-D1b: read the durable KB backbone (where vendor-menu saves land) KB-first,
// so a saved photo + description is visible on THIS product's detail page.
import { getKbProductByPosKey } from "@/lib/ai/kb/store";
// Option A: per-product website Type/Category override (migration 0150).
import { listWebsiteCategoryTypes, listInventoryTypes } from "@/lib/pos/types-store";
import { getOverrideForKey } from "@/lib/pos/product-classification-overrides";
// D246: what the REGISTER does with this product (category, source, legal bucket).
import { explainRegisterLimit } from "@/lib/inventory/register-limit-explain-core";
// T-324: after-tax price correction (current price read + pure formula math).
import { getLotPriceState } from "@/lib/inventory/price-write-store";
// D208: the onboarding floor for the off-menu price box (same math the approval enforces).
import { getPricingSettings } from "@/lib/inventory/pricing";
import { computePriceFloorMinor } from "@/lib/inventory/price-explain-core";
import { sharedSizeFloor, sizeOptionLabel, priceScopeNote, type SizeLot } from "@/lib/inventory/lot-size-link-core";
import { listLotsSharingSize, listActiveLotsForKey } from "@/lib/inventory/lot-size-link-store";
// S26: fix links land here (#coa, #website-category); KB + enrichment buttons
// are pre-searched / live-guarded (F-100, F-101).
import { kbProductsHref, lotEnrichmentHref } from "@/lib/pos/issue-fix-link-core";
import {
  priceFormulaLabel,
  afterTaxFloorMinor,
  baseFromAfterTax,
  fmtUsd,
} from "@/lib/inventory/price-correction-core";
import {
  adjustLotAction,
  setLotStatusAction,
  updateLotDetailsAction,
  pushLotStrainTypeAction,
  updateLotWebsiteClassificationAction,
  updateLotAfterTaxPriceAction,
  setOffMenuLotPriceAction,
  sendLotToOnboardingAction,
  attachLotCoaDocumentAction,
  updateLotReceivedDateAction,
  updateLotComplianceClassificationAction,
  linkLotProductAction,
  linkLotCoaAction,
  rereadLotCoaAction,
  setLotSizeAction,
} from "../actions";
// R28: the lab certificate the system read, and the product facts (view + edit).
import { labCertificateView, coaFactsView, lotFactRows, coaRereadBanner, factSaveBanner } from "@/lib/inventory/coa-panel-core";
import { loadLotFactsContext } from "@/lib/inventory/coa-panel-server";
import { LabCertificatePanel, ProductFactsSection } from "@/components/admin/inventory/LabCertificatePanels";
// S37: the two "fill only when empty" doors (product link, attach a lab result).
import {
  productLinkEligibility,
  coaLinkEligibility,
  parseLabtestSearch,
  sortCoaCandidates,
  coaCandidateView,
  keySourceLabel,
  PRODUCT_LINK_ANCHOR,
  type CoaCandidateView,
  type LotDraftHint,
} from "@/lib/inventory/lot-link-core";
import { findLabResultsByLabtestId, listDraftHintsForLot, listDraftsForKey } from "@/lib/inventory/lot-link-store";
import { lotOnboardVerdict, onboardBanner, showOffMenuPriceBox, ONBOARD_ANCHOR } from "@/lib/inventory/lot-onboard-core";
import { LotProductLinkPanel, LotCoaAttach, LotCoaDocumentAttach } from "@/components/admin/inventory/LotLinkPanels";
// SLICE 18A: the compliance-classification panel. Status is derived by the
// pure core from MENU truth (the only surface the register enforces from).
import {
  assessClassificationStatus,
  describeClassificationGap,
  classificationBadgeLabel,
} from "@/lib/inventory/classification-status-core";
import { getMenuClassificationFlags } from "@/lib/inventory/classification-status-store";
// SLICE 18E: report a lot-vs-menu classification conflict AS a conflict.
// Display only — the register always enforces the menu answer.
import { assessClassificationDisagreement } from "@/lib/inventory/classification-disagreement-core";
// SLICE 2: received-date vocabulary (floor date + provenance labels) comes
// from the pure core so the UI and the validator can never disagree.
import {
  RECEIVED_DATE_FLOOR,
  receivedOnSourceLabel,
} from "@/lib/inventory/received-date-core";
import { pacificToday } from "@/lib/reports/timezone";
import { salesTaxPercentText, salesTaxRatesToday } from "@/lib/tax/sales-tax-schedule-core";
import { migrationLotCallout, lotManifestHref } from "@/lib/inventory/migration-lot-fix-core";
// R50 S3d: the one difference a migrated lot shows - a "Received via Cultivera" flag.
import { CULTIVERA_FLAG_TITLE, isReceivedViaCultivera, manifestPayloadKind } from "@/lib/inventory/cultivera-received-flag-core";

export const dynamic = "force-dynamic";
// R28: "Re-read lab certificate" runs LlamaParse (up to 90 s) on this page.
export const maxDuration = 300;

function fmtMoney(minor: number | null): string {
  if (minor == null) return "—";
  return `$${(minor / 100).toFixed(2)}`;
}

function fmtQty(qty: number, unit: string): string {
  const n = Number.isInteger(qty) ? qty.toString() : qty.toFixed(2);
  return `${n} ${unit}`;
}

// PR-D1b — compact "last saved" label for the KB backbone panel; blank when
// the timestamp is missing or unparseable.
function formatKbSaved(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "—";
  return t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Fix Phase 1.2 (G-23, D39): no Receive (add), Destruction or Recall removal;
// Theft and Seizure added. The list comes from manual-adjustment-core.
const REASONS = MANUAL_ADJUSTMENT_REASONS.map((value) => ({ value, label: MANUAL_ADJUSTMENT_REASON_LABELS[value] }));

// Fix Phase 1.1 (G-22 req 2): Destroyed is NOT a manual choice. Destruction
// only goes through Inventory -> Returns & Destruction (SOP-15).
const STATUSES = MANUAL_LOT_STATUSES.map((value) => ({ value, label: MANUAL_LOT_STATUS_LABELS[value] }));

export default async function LotDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string; back?: string; coaSearch?: string; coa?: string; restaged?: string; fact?: string; fact_msg?: string; fact_warn?: string; lot_msg?: string; class_warn?: string; onb?: string }>;
}) {
  const session = await requirePermission("inventory.manage");
  // Fix Phase 1.1 (G-22 req 4): only the owner / admin (recall coordinator,
  // D37) may lift a recall hold. The server action enforces it; the page says it.
  const canReleaseRecall = can(session.profile.role, "inventory.recall.release");
  // VB S1: changing a lot's vendor is owner-only (vendors.reassign); the
  // server action refuses it for anyone else, this only explains it.
  const canReassignVendor = can(session.profile.role, "vendors.reassign");
  const { id } = await params;
  const { saved, error, back, coaSearch, coa, restaged, fact, fact_msg, fact_warn, lot_msg, class_warn, onb } = await searchParams;
  // S31: vendors/[id] and products/[key] link here with ?back=<admin path>.
  // Validated with the same guard the media actions use (in-app /admin paths
  // only), so a crafted link can never make this an open redirect.
  const backPath = back ? safeAdminPath(back, "") : "";

  const lot = await getLotById(id);
  if (!lot) notFound();
  // D215: is this lot's delivery a suspected duplicate of another delivery?
  // (Shown above the status form; Active is refused without the tick.)
  const dupSuspect = lot.manifest_id && lot.status !== "active" ? await suspectedDuplicateOf(lot.manifest_id) : null;

  // SLICE 77: vendors + brands feed the correction form's pickers; the
  // enrichment record (keyed by the lot's POS product key) surfaces the
  // customer-facing photo/description right here.
  const [adjustments, manifest, vendors, brands, enrichment, kbProduct, categoryTypes, inventoryTypes, override, priceState] =
    await Promise.all([
      listLotAdjustments(id),
      lot.manifest_id ? getManifestById(lot.manifest_id) : Promise.resolve(null),
      listVendors(),
      listAllBrands(),
      lot.pos_product_key ? getEnrichment(lot.pos_product_key) : Promise.resolve(null),
      // PR-D1b: the durable KB record for THIS product (vendor-menu saves land
      // here). Read KB-first, mirroring the customer menu's read path.
      lot.pos_product_key ? getKbProductByPosKey(lot.pos_product_key) : Promise.resolve(null),
      // Option A: the LIVE registries feed the override pickers, and the current
      // stored override prefills them (so re-opening shows the owner's choice).
      listWebsiteCategoryTypes({ includeInactive: false }),
      listInventoryTypes({ includeInactive: false }),
      lot.pos_product_key ? getOverrideForKey(lot.pos_product_key) : Promise.resolve(null),
      // T-324 / R74 S30: the CURRENT after-tax (out-the-door) price of THIS
      // lot's size on the published menu (its 0294 size link first), or why
      // there is none (several sizes and no link / not published / unreadable).
      getLotPriceState({ posProductKey: lot.pos_product_key, menuSourceVariantId: lot.menu_source_variant_id ?? null }),
    ]);
  const currentAfterTaxMinor = priceState.status === "priced" ? priceState.priceMinor : null;
  // R74 S30: the sizes on this lot's published card, for "Which size is this lot?".
  const cardSizes = priceState.status === "priced" || priceState.status === "ambiguous" ? priceState.sizes : [];
  // Round 12: Cultivera-upload lots get a callout pointing at Bulk fill.
  const migrationCallout = migrationLotCallout(lot);
  // R50 S3d: same rule as the Inventory list (manifest kind, or the import marker).
  const receivedViaCultivera = isReceivedViaCultivera(
    lot,
    manifest ? { manifest_number: manifest.manifest_number, payload_kind: manifestPayloadKind(manifest.raw_payload) } : null,
  );
  // S26 (F-101): is this product's card on the PUBLISHED menu? The product
  // page 404s otherwise, so the enrichment button falls back to a search.
  // D246: the same one read also gives the register's category (below).
  const liveMenuCategories = lot.pos_product_key
    ? await loadMenuCategoriesForKeys([lot.pos_product_key])
    : new Map<string, string>();
  const isLive = lot.pos_product_key ? liveMenuCategories.has(lot.pos_product_key) : false;
  const enrichHref = lotEnrichmentHref(lot.pos_product_key, isLive, enrichment?.display_name || lot.product_name, lot.id);
  const kbHref = kbProductsHref(kbProduct?.display_name || lot.product_name);
  const enrichImageId = enrichment?.primary_media_id ?? enrichment?.image_media_ids?.[0] ?? null;
  // PR-D1b: the KB record's saved image (primary, else first in its gallery).
  const kbImageId = kbProduct?.primary_media_id ?? kbProduct?.image_media_ids?.[0] ?? null;
  // Resolve both media ids in ONE query, then pick each url back out.
  const mediaUrlMap = await mediaUrlsForIds(
    [enrichImageId, kbImageId].filter((x): x is string => Boolean(x)),
  );
  const enrichImageUrl = enrichImageId ? mediaUrlMap.get(enrichImageId) ?? null : null;
  const kbImageUrl = kbImageId ? mediaUrlMap.get(kbImageId) ?? null : null;

  // Convert the raw LCB classification to OUR website category for display
  // (Request B). Read-only — the stored LCB category/inventory_type are never
  // changed; they remain the CCRS source of truth.
  const categoryResolution = await resolveWebsiteCategoryForLot({
    posProductKey: lot.pos_product_key,
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    category: lot.category,
  });

  // ── SLICE 18A: the compliance classification, read from the surface that
  // actually enforces it.
  //
  // We deliberately do NOT show lot.otherwise_taken here. The register reads
  // the limit flags off the MENU row (live-menu.ts:94-100), and every lot from
  // the one-time Cultivera import carries NULL lot-flags whether or not a
  // human already classified it in fact review (import-service.ts:588-616
  // writes none of them). Showing the lot column would tell the owner a
  // product is unclassified when the register is already enforcing an answer —
  // and would send him to re-do settled work.
  const menuFlags = lot.pos_product_key
    ? (await getMenuClassificationFlags([lot.pos_product_key])).get(lot.pos_product_key) ?? null
    : null;
  const effectiveWebsiteCategory =
    override?.website_category ?? categoryResolution.websiteCategory;
  // D246: the register's view of this product. The menu row's OWN category
  // (onboarding) plus your re-file, exactly as loadLiveMenuAll applies them.
  const registerMenuCategory = lot.pos_product_key
    ? liveMenuCategories.get(lot.pos_product_key) ?? null
    : null;
  const unitWeightUom = String(lot.unit_weight_uom ?? "").trim().toLowerCase();
  const registerUnitGrams =
    typeof lot.unit_weight === "number" && (unitWeightUom === "" || unitWeightUom.startsWith("g"))
      ? lot.unit_weight
      : null;
  const registerLimit = explainRegisterLimit({
    menuCategory: registerMenuCategory,
    overrideCategory: override?.website_category ?? null,
    inventoryType: lot.inventory_type,
    productName: lot.product_name,
    unitGrams: registerUnitGrams,
  });
  const complianceStatus = assessClassificationStatus({
    posProductKey: lot.pos_product_key,
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    resolvedWebsiteCategory: effectiveWebsiteCategory,
    otherwiseTaken: menuFlags?.otherwiseTaken ?? null,
    unitsPerPackage: menuFlags?.unitsPerPackage ?? null,
    lowThcLiquid: menuFlags?.lowThcLiquid ?? null,
    unitThcMg: menuFlags?.unitThcMg ?? null,
  });

  // ── SLICE 18E: lot-vs-menu disagreement.
  //
  // This does NOT walk back the decision above. The STATUS still comes from
  // the menu, and a NULL lot value is treated as silence, never as a
  // contradiction — so the thousands of historical lots that were never
  // mirrored stay quiet exactly as 18A intended.
  //
  // What this adds is the one case 18A could not produce and 18E now can:
  // since the approver's answers are mirrored onto the lot row (migration
  // 0219), a lot can hold a REAL answer that CONTRADICTS what the register is
  // enforcing. Showing the two values side by side without comment would make
  // the reader adjudicate it; reporting it as a disagreement, with the menu
  // named as the one in force, does not.
  const classificationDisagreement = assessClassificationDisagreement({
    menu: menuFlags
      ? {
          otherwiseTaken: menuFlags.otherwiseTaken ?? null,
          unitsPerPackage: menuFlags.unitsPerPackage ?? null,
          lowThcLiquid: menuFlags.lowThcLiquid ?? null,
          unitThcMg: menuFlags.unitThcMg ?? null,
        }
      : null,
    lot: {
      otherwiseTaken: lot.otherwise_taken ?? null,
      unitsPerPackage: lot.units_per_package ?? null,
      lowThcLiquid: lot.low_thc_liquid ?? null,
      unitThcMg: lot.unit_thc_mg ?? null,
    },
  });

  // Fix Phase 1.1 (G-22 req 5): Status history from the audit rows.
  const statusHistory = await listLotStatusHistory(id);
  // Fix Phase 1.2 (F-05a-13): who made each adjustment.
  const adjustmentNames = await getStaffNames(adjustments.map((a) => a.actor_id));
  const adjustAction = adjustLotAction.bind(null, id);
  const statusAction = setLotStatusAction.bind(null, id);
  const detailsAction = updateLotDetailsAction.bind(null, id);
  // R33: "the website shows a different strain type than this lot" check.
  // Reads the PUBLISHED cards for this lot; [] (no notice) on any failure.
  const strainDriftRows = strainDrift(lot.strain_type, await loadLotWebsiteStrainCards(lot.pos_product_key));
  const pushStrainAction = pushLotStrainTypeAction.bind(null, id);
  // R33: React 19 resets an uncontrolled <form> after its action resolves,
  // and a <select defaultValue> then snaps back to the value it was FIRST
  // rendered with (react#32362 / next.js#68232) - the "my strain type does
  // not stick" symptom. Keying the form on the saved values remounts it with
  // the fresh defaults after every save.
  const detailsFormKey = [lot.vendor_id ?? "", lot.brand_id ?? "", lot.strain_name ?? "", lot.strain_type ?? "", lot.updated_at].join("|");
  const classificationAction = updateLotWebsiteClassificationAction.bind(null, id);
  const complianceAction = updateLotComplianceClassificationAction.bind(null, id);
  const priceAction = updateLotAfterTaxPriceAction.bind(null, id);
  // D207: a lot whose product is on no menu card and has no onboarding row
  // (e.g. a delivery refused by accident) gets a "Send to Product Onboarding".
  const onboardVerdict =
    priceState.status === "not-on-menu" && lot.pos_product_key
      ? lotOnboardVerdict(
          {
            status: lot.status,
            disposition: (lot as { disposition?: string | null }).disposition ?? null,
            is_sample: lot.is_sample,
            pos_product_key: lot.pos_product_key,
            manifest_id: lot.manifest_id,
          },
          priceState.status,
          await listDraftsForKey(lot.pos_product_key),
        )
      : null;
  const onboardAction = sendLotToOnboardingAction.bind(null, id);
  // D208: the off-menu price box (set the price here; it approves onto the menu).
  const offMenuPriceAction = setOffMenuLotPriceAction.bind(null, id);
  const offMenuBox = showOffMenuPriceBox(onboardVerdict);
  const onboardMsg = onboardBanner(onb);
  // SLICE 2: the owner's received-date entry form.
  const receivedDateAction = updateLotReceivedDateAction.bind(null, id);
  // Standing rule 8: the business clock is America/Los_Angeles. Using the UTC
  // date here made "today" roll over at 4pm/5pm Pacific, which could mark a
  // lot expired a day early and cap the received-date picker a day short.
  // (S37: declared here because the COA candidates read it too.)
  const today = pacificToday();

  // S37: the narrow link doors. Eligibility decides whether each form shows.
  const productLinkAction = linkLotProductAction.bind(null, id);
  const coaLinkAction = linkLotCoaAction.bind(null, id);
  const productGate = productLinkEligibility(lot);
  const coaGate = coaLinkEligibility(lot);
  const draftHints: LotDraftHint[] = productGate.ok ? await listDraftHintsForLot(id) : [];
  const coaTerm = parseLabtestSearch(coaSearch);
  let coaCandidates: CoaCandidateView[] = [];
  let coaSearchError: string | null = coaTerm.ok ? null : coaTerm.error;
  if (coaGate.ok && coaTerm.ok && coaTerm.value) {
    const found = await findLabResultsByLabtestId(coaTerm.value, id);
    if (found.ok) {
      coaCandidates = sortCoaCandidates(found.rows).map((r) =>
        coaCandidateView(r, today, found.linkedLots.get(r.id) ?? null),
      );
    } else {
      coaSearchError = `Could not search lab results: ${found.error}`;
    }
  }

  // T-324: everything the price row + edit field need. The category that drives
  // the tax divisor/floor is the SAME website category the menu/cart use.
  const priceCategory = categoryResolution.websiteCategory;
  // The onboarding floor (2x cost + tax, whole dollar) is what the approval enforces.
  const offMenuFloorMinor = offMenuBox
    ? computePriceFloorMinor(lot.unit_cost_minor_units, (await getPricingSettings()).min_markup_multiple, priceCategory)
    : null;
  const saleRates = salesTaxRatesToday();
  const salesTaxText = salesTaxPercentText(saleRates.combinedBps);
  const priceFormula = priceFormulaLabel(currentAfterTaxMinor, priceCategory);
  const priceFloorMinor = afterTaxFloorMinor(lot.unit_cost_minor_units, priceCategory);
  const currentBaseMinor =
    currentAfterTaxMinor != null ? baseFromAfterTax(currentAfterTaxMinor, priceCategory) : null;
  // R74 S30: one menu price can be shared by several lots (same size). The
  // save enforces the HIGHEST cost + tax among them; show it up front. A read
  // failure only hides the hint (the save re-checks and fails closed).
  let sharingLots: SizeLot[] = [];
  let sharingReadFailed = false;
  if (priceState.status === "priced" && lot.pos_product_key) {
    try {
      sharingLots =
        priceState.kind === "linked"
          ? await listLotsSharingSize(lot.pos_product_key, lot.menu_source_variant_id ?? "")
          : await listActiveLotsForKey(lot.pos_product_key);
    } catch {
      sharingReadFailed = true;
    }
  }
  const sharedFloor = sharedSizeFloor(
    [{ id: lot.id, lot_code: lot.lot_code, product_name: lot.product_name, unit_cost_minor_units: lot.unit_cost_minor_units }, ...sharingLots],
    priceCategory,
  );
  const scopeNote =
    priceState.status === "priced" ? priceScopeNote(priceState.kind, priceState.sizeLabel, sharedFloor.lotCount) : null;
  const sizeAction = setLotSizeAction.bind(null, id);

  const expired = lot.expires_on != null && lot.expires_on < today;
  // R34: where the expiration date came from (document vs owner rule) + countdown.
  const expiryProv = expiryProvenance(lot as unknown as { expires_on: string | null; expires_on_source?: string | null; expires_on_rule_note?: string | null });
  const expiryState = expiryStatus(lot.expires_on, today);

  // R28: what the system read from this lot's lab certificate, what that
  // gives this product, the facts on the lot now, and the editable facts.
  const labView = labCertificateView(lot.lab ?? null);
  const coaFacts = coaFactsView(lot.lab ?? null, { name: lot.product_name ?? null, inventoryType: lot.inventory_type ?? null });
  const lotFacts = lotFactRows(lot as unknown as Record<string, unknown>);
  const factsCtx = await loadLotFactsContext(id);
  const rereadAction = rereadLotCoaAction.bind(null, id);

  return (
    <div>
      <AdminPageHeader
        title={lot.product_name ?? "Inventory lot"}
        subtitle={`Lot ${lot.lot_code ?? "(no code)"} · ${lot.vendor_name ?? "unknown vendor"}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* D177: the Label Studio, for a re-barcode sticker (damaged / wrong / missing barcode). */}
            <Link
              href={`/admin/inventory/lots/${lot.id}/label`}
              className="rounded-full border border-[var(--admin-accent)]/50 px-4 py-2 text-sm font-semibold text-[var(--admin-accent)] hover:bg-[var(--admin-accent-soft)]"
            >
              🏷 Print label
            </Link>
            {backPath ? (
              <Link
                href={backPath}
                className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 hover:border-[var(--admin-accent)] hover:text-white"
              >
                ← Back
              </Link>
            ) : null}
          </div>
        }
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Inventory", href: "/admin/inventory" },
              { label: lot.lot_code ?? lot.product_name ?? "Lot" },
            ]}
          />
        }
      />

      <div className="space-y-6 px-5 py-6 sm:px-8">
        {class_warn ? (
          /* Phase 4b (G-32 item 10, F-05b-13): the register IS enforcing the new
             classification, but the lot row did not take the copy, so the
             worklist may still show it unclassified. Said out loud, not "Saved." */
          <div className="rounded-[var(--admin-radius)] border border-amber-500/50 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="lot-class-warn-banner" role="alert">
            <strong>Partly saved.</strong> The register is enforcing the new purchase-limit classification, but the
            copy on this lot didn&apos;t save ({class_warn.slice(0, 300)}), so the classification worklist may still list
            this product as unclassified. Save the classification again; if this keeps showing, tell the owner.
          </div>
        ) : null}
        {/* D208: the off-menu price was saved (the product may now show the normal price box). */}
        {onboardMsg && (onb === "priced" || onb === "priced_pending") ? (
          <div className="rounded-[var(--admin-radius)] border border-[var(--admin-accent)]/40 bg-[var(--admin-accent-soft)] px-4 py-2 text-sm text-[var(--admin-accent)]" data-testid="lot-offmenu-price-banner">
            {onboardMsg.text}
          </div>
        ) : null}
        {saved && !class_warn && (
          <div className="rounded-[var(--admin-radius)] border border-[var(--admin-accent)]/40 bg-[var(--admin-accent-soft)] px-4 py-2 text-sm text-[var(--admin-accent)]" data-testid="lot-saved-banner">
            {lot_msg ? `Saved. ${lot_msg.slice(0, 600)}` : "Saved."}
          </div>
        )}
        {error && (
          <div className="rounded-[var(--admin-radius)] border border-[var(--admin-danger)]/40 bg-[var(--admin-danger)]/10 px-4 py-2 text-sm text-[var(--admin-danger)]">
            {error === "qty"
              ? "Enter a non-zero quantity."
              : error === "reason"
                ? "Choose a valid reason."
                : error === "status"
                  ? "Choose a valid status."
                  : error === "save"
                    ? "Something went wrong saving that."
                    : /* SLICE 77: the details-correction action sends real plain-English messages. */
                      decodeURIComponent(error)}
          </div>
        )}

        {/* KPI band */}
        <div className="grid gap-4 sm:grid-cols-4">
          <StatCard label="On hand" value={fmtQty(lot.on_hand_qty, lot.unit)} accent="green" />
          <StatCard label="Received" value={fmtQty(lot.received_qty, lot.unit)} accent="muted" />
          <StatCard label="Unit cost" value={fmtMoney(lot.unit_cost_minor_units)} accent="gold" />
          <StatCard
            label="Status"
            value={lot.status.replace("_", " ")}
            accent={
              lot.status === "recalled"
                ? "orange"
                : lot.status === "active"
                  ? "green"
                  : "muted"
            }
          />
        </div>

        {/*
          SLICE 2 — RECEIVED DATE (owner-mandated compliance capability).

          `received_on` is the day the lot was ACTUALLY received. It is stored
          separately from `created_at` (the immutable FIFO/import key) and is
          what CCRS Inventory.CreatedDate reports. When it is null we say so
          loudly and ask the owner to supply it — we never guess a date, and
          we never silently fall back to the import day (standing rule 3).
        */}
        <div
          className={`rounded-[var(--admin-radius-lg)] border p-5 ${
            lot.received_on
              ? "border-[var(--admin-border)] bg-[var(--admin-surface)]"
              : "border-orange-500/40 bg-orange-500/10"
          }`}
        >
          <h2 className="mb-1 text-sm font-bold text-[var(--admin-text)]">Received date</h2>
          {lot.received_on ? (
            <p className="mb-4 text-xs text-[var(--admin-text-faint)]">
              This lot is on file as received on <strong>{lot.received_on}</strong> (source:{" "}
              {receivedOnSourceLabel(lot.received_on_source)}). This is the date reported to
              the LCB as the CCRS inventory date. Correcting
              it is recorded in the audit trail.
            </p>
          ) : (
            <p className="mb-4 text-xs text-orange-200">
              <strong>No received date on file.</strong> The POS export for this lot had a
              blank received date, so we did not invent one. Until you enter the real date,
              CCRS reporting falls back to the day this lot was imported, which is not when
              you actually received it. Please enter the date from the vendor manifest or
              invoice.
            </p>
          )}
          <form action={receivedDateAction} className="space-y-4">
            <Field
              label="Date received"
              help={`Use the date on the vendor manifest or invoice. Must be on or after ${RECEIVED_DATE_FLOOR} (WA retail sales began) and cannot be in the future. Leave blank to clear it back to unknown.`}
              htmlFor="received_on"
            >
              <Input
                id="received_on"
                name="received_on"
                type="date"
                defaultValue={lot.received_on ?? ""}
                min={RECEIVED_DATE_FLOOR}
                max={today}
              />
            </Field>
            <Button type="submit">
              {lot.received_on ? "Update received date" : "Save received date"}
            </Button>
          </form>
        </div>

        {/* T-324 — SELL PRICE (product-details section). The big number is the
            after-tax / out-the-door price the customer pays; the formula below
            it shows the full math (Base × tax = out-the-door) so it's crystal
            clear how the price is built. Editing lives in the corrections
            section below. */}
        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--admin-text-faint)]">
                Sell price (after tax, out-the-door)
              </p>
              <p className="mt-1 text-3xl font-bold text-[var(--admin-accent)]">
                {currentAfterTaxMinor != null ? fmtUsd(currentAfterTaxMinor) : "—"}
              </p>
              {/* The full formula, right below the after-tax value. */}
              <p className="mt-1 text-sm text-[var(--admin-text-muted)]">{priceFormula}</p>
              {priceState.status === "priced" && priceState.sizes.length > 1 ? (
                <p className="mt-0.5 text-xs text-[var(--admin-text-faint)]" data-testid="lot-price-size">
                  Size: {priceState.sizeLabel}
                  {priceState.kind === "linked" ? "" : " (the card's only matching size)"}
                </p>
              ) : null}
            </div>
            <div className="text-right text-xs text-[var(--admin-text-faint)]">
              {currentAfterTaxMinor != null ? (
                <>
                  <p>Legal floor: {priceFloorMinor != null ? fmtUsd(priceFloorMinor) : "— (cost unknown)"}</p>
                  <p className="mt-0.5">Edit it in “Correct the sell price” below ↓</p>
                </>
              ) : (
                <p className="max-w-[16rem]">
                  {priceState.status === "ambiguous"
                    ? "This product has several sizes on its menu card. Pick this lot\u2019s size in \u201cWhich size is this lot?\u201d below to see and set its price."
                    : priceState.status === "unavailable" && priceState.reason !== "no-key"
                      ? "The menu price couldn\u2019t be read right now. Reload the page in a moment."
                      : offMenuBox
                        ? "Not on the menu yet. Set its price in \u201cCorrect the sell price\u201d below \u2193"
                        : "No published price yet. A price appears once this product\u2019s import is published to the menu."}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* S37: #product-link is where "Not linked to a product" fix links land.
            The id is literal so the fix-link contract test can see it. */}
        <div id="product-link" className="scroll-mt-24">
          <LotProductLinkPanel
            currentKey={lot.pos_product_key?.trim() ? lot.pos_product_key : null}
            keySourceLabel={keySourceLabel(lot.pos_product_key_source)}
            refusal={productGate.ok ? null : productGate.reason}
            drafts={draftHints}
            action={productLinkAction}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Lot facts */}
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <h2 className="mb-4 text-sm font-bold text-[var(--admin-text)]">Lot details</h2>
            <dl className="space-y-2 text-sm">
              {/* SLICE 77: the vendor is a REAL link into the vendors database
                  (not free text) whenever the lot carries a vendor_id. */}
              {lot.vendor_id ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[var(--admin-text-faint)]">Vendor</dt>
                  <dd className="text-right">
                    <Link
                      href={`/admin/vendors/${lot.vendor_id}`}
                      className="font-medium text-[var(--admin-accent)] hover:underline"
                    >
                      {lot.vendor_name ?? "View vendor"} →
                    </Link>
                  </dd>
                </div>
              ) : (
                <Row label="Vendor" value={lot.vendor_name ?? "—"} />
              )}
              <Row label="Brand" value={lot.brand_name ?? "—"} />
              <Row label="Strain" value={lot.strain_name ?? "—"} />
              {/* SLICE 63 (E1): OUR product type on screen — house labeler
                  reads the LCB type + name; raw CCRS values stay on the
                  "LCB classification" row below, untouched. */}
              <Row label="Type" value={lotTypeLabel(lot)} />
              <Row
                label="Category"
                value={
                  categoryResolution.unmapped
                    ? "— (unmapped)"
                    : categoryResolution.label || "—"
                }
              />
              <Row
                label="LCB classification"
                value={[lot.category, lot.inventory_type].filter(Boolean).join(" · ") || "—"}
              />
              {categoryResolution.unmapped && (lot.category || lot.inventory_type) ? (
                <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-gold)] bg-[var(--admin-gold-soft)] px-3 py-2 text-[11px] text-[var(--admin-gold)]">
                  This LCB type isn&apos;t mapped to a website category yet, so the
                  menu and back office can&apos;t convert it.{" "}
                  <Link href="/admin/settings/types" className="underline">
                    Add a mapping in Settings → Types →
                  </Link>
                </div>
              ) : null}
              <Row
                label="Unit weight"
                value={lot.unit_weight != null ? `${lot.unit_weight} ${lot.unit_weight_uom ?? ""}`.trim() : "—"}
              />
              <Row label="Sample" value={lot.is_sample ? "Yes (vendor sample)" : "No"} />
              {/* Fix Phase 1.4 (G-44): units held for a customer-return destruction. */}
              {Number(lot.held_qty ?? 0) > 0 ? (
                <Row
                  label="Held for destruction"
                  value={`${Number(lot.held_qty)} (customer return; on hand but never sellable)`}
                />
              ) : null}
              <Row label="Medical" value={lot.is_medical ? "Yes (DOH compliant)" : "No"} />
              {/* S37: an unlinked lot links straight to the form below. */}
              {lot.pos_product_key ? (
                <Row label="POS product key" value={lot.pos_product_key} />
              ) : (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[var(--admin-text-faint)]">POS product key</dt>
                  <dd className="text-right">
                    <a
                      href={`#${PRODUCT_LINK_ANCHOR}`}
                      data-testid="lot-key-not-linked"
                      className="font-medium text-[var(--admin-orange)] underline"
                    >
                      Not linked — Link this lot to a product
                    </a>
                  </dd>
                </div>
              )}
              <Row
                label="Expires"
                value={
                  lot.expires_on
                    ? expired
                      ? `${lot.expires_on} (EXPIRED)`
                      : lot.expires_on
                    : "—"
                }
                danger={expired}
              />
              <div className="flex items-baseline justify-between gap-3" data-testid="lot-expiry-source">
                <dt className="text-[var(--admin-text-faint)]">Expiry source</dt>
                <dd className="text-right text-[var(--admin-text)]">
                  {expiryProv.sourceLabel}
                  {lot.expires_on ? <span className="ml-1 text-[var(--admin-text-faint)]">· {expiryState.label}</span> : null}
                  {expiryProv.ruleNote ? (
                    <span className="block text-xs text-[var(--admin-text-faint)]">{expiryProv.ruleNote}</span>
                  ) : null}
                  {expiryProv.source === "none" || expiryProv.isRule ? (
                    <Link href="/admin/inventory/expiration-rules" className="block text-xs text-[var(--admin-accent)] underline">
                      Expiration rules
                    </Link>
                  ) : null}
                </dd>
              </div>
              {lotManifestHref(lot.manifest_id) ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[var(--admin-text-faint)]">Manifest</dt>
                  <dd className="text-right">
                    <Link
                      data-testid="lot-manifest-link"
                      href={lotManifestHref(lot.manifest_id)!}
                      className="text-[var(--admin-accent)] underline"
                    >
                      {manifest?.manifest_number ?? lot.manifest_id}
                    </Link>
                    {receivedViaCultivera ? (
                      <span
                        data-testid="lot-cultivera-flag"
                        title={CULTIVERA_FLAG_TITLE}
                        className="ml-2 rounded border border-[var(--admin-border)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--admin-text-muted)]"
                      >
                        Received via Cultivera
                      </span>
                    ) : null}
                  </dd>
                </div>
              ) : (
                <Row label="Manifest" value={receivedViaCultivera ? "Received via Cultivera" : "—"} />
              )}
              {lot.notes && <Row label="Notes" value={lot.notes} />}
            </dl>
            {/* Round 12 — Cultivera-upload lots: the blank fields here are
                filled with Bulk fill on the Inventory list (migration lots
                only), not on this page. Point at it, narrowed to this lot. */}
            {migrationCallout ? (
              <div
                data-testid="migration-lot-callout"
                className="mt-4 rounded-[var(--admin-radius)] border border-[var(--admin-gold)] bg-[var(--admin-gold-soft)] px-3 py-3 text-xs text-[var(--admin-gold)]"
              >
                <p className="font-semibold">From the one-time Cultivera import</p>
                <p className="mt-1">{migrationCallout.summary}</p>
                {migrationCallout.links.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {migrationCallout.links.map((l) => (
                      <li key={l.field}>
                        <Link data-testid="migration-lot-fix" href={l.href} className="underline">
                          {l.label} {"→"}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {migrationCallout.costMissing ? (
                  // Phase 0.5 (G-27, D38): cannabis cost is never typed.
                  <p data-testid="migration-lot-cost-missing" className="mt-2">
                    Cost missing {"\u2014"} correct from the manifest. Cannabis cost is never typed; it comes from
                    the state CCRS manifest created by the vendor (owner rule D38).
                  </p>
                ) : null}
                {migrationCallout.coaMissing ? (
                  <p className="mt-2">
                    The import brought no lab results. A COA spreadsheet import for these lots is on the
                    roadmap; until then, a lab result that is already imported can be attached in the
                    COA panel ({"\u201c"}Attach a lab result{"\u201d"}).
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* COA panel (S26: #coa is the potency_capped fix-link target) */}
          <div id="coa" className="scroll-mt-24 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <h2 className="mb-4 text-sm font-bold text-[var(--admin-text)]">
              COA / lab result
            </h2>
            {lot.lab ? (
              <dl className="space-y-2 text-sm">
                <Row
                  label="Lab test ID"
                  value={lot.lab.labtest_external_identifier ?? "—"}
                />
                <Row label="Lab" value={lot.lab.lab_name ?? "—"} />
                {/* R29: lab figures are ALWAYS percent of weight (WCIA uom "pct"), whatever the
                    product type - an edible's mg totals are on Product facts, never here. */}
                <Row
                  label="Total THC"
                  value={lotLabPercentLabel(lot.lab.total_thc_pct)}
                />
                <Row
                  label="THCA"
                  value={lotLabPercentLabel(lot.lab.thca_pct)}
                />
                <Row
                  label="Total cannabinoids"
                  value={lotLabPercentLabel(lot.lab.total_cannabinoids_pct)}
                />
                <Row
                  label="CBD"
                  value={lotLabPercentLabel(lot.lab.total_cbd_pct ?? lot.lab.cbd_pct)}
                />
                <Row
                  label="Result"
                  value={lot.lab.passed == null ? "—" : lot.lab.passed ? "PASS" : "FAIL"}
                  danger={lot.lab.passed === false}
                />
                <Row label="COA released" value={lot.lab.coa_release_date ?? "—"} />
                <Row label="COA expires" value={lot.lab.coa_expire_date ?? "—"} />
                {(lot.lab.coa_url || lot.lab.coa_storage_path) && (
                  <div className="flex items-baseline justify-between gap-3 pt-1">
                    <dt className="text-[var(--admin-text-faint)]">COA PDF</dt>
                    <dd className="space-x-3 text-right">
                      {lot.lab.coa_storage_path ? (
                        <a
                          href={`/admin/inventory/coa/${lot.lab.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[var(--admin-accent)] hover:underline"
                          title="Archived copy in our records"
                        >
                          📄 Download (archived)
                        </a>
                      ) : (
                        <span className="text-xs text-[var(--admin-orange)]">not archived yet</span>
                      )}
                      {lot.lab.coa_url && (
                        <a
                          href={lot.lab.coa_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--admin-text-muted)] hover:underline"
                        >
                          vendor link ↗
                        </a>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <div className="rounded-[var(--admin-radius)] border border-[var(--admin-orange)]/30 bg-[var(--admin-orange-soft)] px-3 py-3 text-sm text-[var(--admin-orange)]">
                No COA linked to this lot. WA CCRS manifest reporting requires the COA&apos;s
                LabtestexternalIdentifier — link or import the lab result before selling.
              </div>
            )}
            {/* S37: attach an already-imported lab result (fill only when empty). */}
            <LotCoaAttach
              lotId={lot.id}
              back={backPath}
              refusal={coaGate.ok ? null : coaGate.reason}
              search={coaTerm.ok ? coaTerm.value : null}
              candidates={coaCandidates}
              searchError={coaSearchError}
              action={coaLinkAction}
            />
            {/* D207d: paste a COA link (Drive / Dropbox / lab) or upload the PDF. */}
            <LotCoaDocumentAttach lotId={lot.id} refusal={coaGate.ok ? null : coaGate.reason} action={attachLotCoaDocumentAction.bind(null, id)} />
            {/* R15a: the Cultivera export's own potency figures (migration 0241),
                labelled as NOT a COA. The COA above always outranks these. */}
            {(lot.pos_thc != null || lot.pos_cbd != null || lot.pos_thca != null || lot.pos_cbda != null ||
              (Array.isArray(lot.minor_cannabinoids_json) && lot.minor_cannabinoids_json.length > 0)) && (
              <div className="mt-4 border-t border-[var(--admin-border)] pt-3" data-testid="lot-pos-potency">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--admin-text-faint)]">
                  From the Cultivera export (not a COA)
                </h3>
                <dl className="space-y-2 text-sm">
                  <Row label="THC" value={lotPotencyLabel(lot.pos_thc ?? null, lot)} />
                  <Row label="THCA" value={lotPotencyLabel(lot.pos_thca ?? null, lot)} />
                  <Row label="CBD" value={lotPotencyLabel(lot.pos_cbd ?? null, lot)} />
                  <Row label="CBDA" value={lotPotencyLabel(lot.pos_cbda ?? null, lot)} />
                  {(Array.isArray(lot.minor_cannabinoids_json) ? (lot.minor_cannabinoids_json as { type?: string; value?: string; unit?: string }[]) : []).map((m, i) => (
                    <Row key={`${m.type}-${i}`} label={String(m.type ?? "").toUpperCase()} value={`${m.value ?? "—"} ${m.unit ?? ""}`.trim()} />
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>

        {/* R28: the lab certificate read + the product facts (view and edit). */}
        <div className="grid gap-6 lg:grid-cols-2">
          <LabCertificatePanel view={labView} facts={coaFacts} rereadAction={lot.lab ? rereadAction : undefined} banner={coaRereadBanner(coa, restaged)} />
          <ProductFactsSection lotFacts={lotFacts} ctx={factsCtx} returnTo={`/admin/inventory/${lot.id}`} banner={factSaveBanner(fact, fact_msg, fact_warn)} />
        </div>

        {/* SLICE 77 — correct the descriptive linkage (the ONLY legally
            hand-editable lot fields). Quantities, lot codes, costs, LCB
            classification, dates and COA links stay locked to manifests and
            audited adjustments — WA traceability numbers are never hand-edited. */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <h2 className="mb-1 text-sm font-bold text-[var(--admin-text)]">Correct lot details</h2>
            <p className="mb-4 text-xs text-[var(--admin-text-faint)]">
              Fix who supplied it and what it is: vendor, brand, strain, and strain type.
              Everything else on this lot (quantities, lot code, cost, LCB classification,
              dates, COA) is compliance data and can only change through receiving or an
              audited adjustment. Every correction here is recorded in the audit trail.
            </p>
            {strainDriftRows.length > 0 && (
              <div className="mb-4 rounded-[var(--admin-radius)] border border-[var(--admin-orange)]/40 bg-[var(--admin-orange-soft)] px-3 py-2 text-xs text-[var(--admin-text)]" data-testid="lot-strain-drift">
                <p className="font-semibold">The website shows a different strain type than this lot.</p>
                <ul className="mt-1 list-disc pl-4">
                  {strainDriftRows.slice(0, 5).map((d, i) => (
                    <li key={`${d.cardName}-${i}`}>
                      {d.cardName}: website says {d.websiteType}, this lot says {d.lotType}.
                    </li>
                  ))}
                </ul>
                <form action={pushStrainAction} className="mt-2">
                  <Button type="submit" variant="save" size="sm">
                    Send {strainDriftRows[0].lotType} to the website
                  </Button>
                </form>
              </div>
            )}
            <form key={detailsFormKey} action={detailsAction} className="space-y-4">
              <Field
                label="Vendor"
                help={
                  canReassignVendor
                    ? "Owner only: who supplied this lot (the licensed vendor on the manifest). Changing it moves the lot to that vendor's page."
                    : "Only the owner can change which vendor a product came from."
                }
                htmlFor="vendor_id"
              >
                {/* A disabled select submits nothing, so the current vendor rides along unchanged. */}
                {!canReassignVendor && <input type="hidden" name="vendor_id" value={lot.vendor_id ?? ""} />}
                <Select id="vendor_id" name={canReassignVendor ? "vendor_id" : undefined} defaultValue={lot.vendor_id ?? ""} disabled={!canReassignVendor}>
                  <option value="">— No vendor —</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.display_name}
                      {v.license_number ? ` (${v.license_number})` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Brand"
                help="The name customers see on the product card. Any brand can be picked, even one that lives on another vendor's page."
                htmlFor="brand_id"
              >
                <Select id="brand_id" name="brand_id" defaultValue={lot.brand_id ?? ""}>
                  <option value="">— No brand —</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.display_name}
                    </option>
                  ))}
                </Select>
                {/* VB S6: the same product often has several lots and cards;
                    the fixer moves them all at once (and a brand that is not
                    in this list yet can be created there). */}
                {lot.vendor_id && (
                  <Link
                    href={fixerHref({ vendorId: lot.vendor_id, show: lot.brand_id ? "brand" : "missing", brandId: lot.brand_id ?? null, onHandOnly: false })}
                    className="mt-1 inline-block text-[11px] font-semibold text-[var(--admin-accent)] hover:underline"
                    data-testid="lot-brand-fixer-link"
                  >
                    New brand, or move many products at once →
                  </Link>
                )}
              </Field>
              <Field label="Strain name" htmlFor="strain_name">
                <Input id="strain_name" name="strain_name" defaultValue={lot.strain_name ?? ""} placeholder="e.g. Blue Dream" maxLength={120} />
              </Field>
              <Field label="Strain type" htmlFor="strain_type">
                <Select id="strain_type" name="strain_type" defaultValue={lot.strain_type ?? ""}>
                  <option value="">— Unknown —</option>
                  {STRAIN_TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t === "cbd" ? "CBD" : t.charAt(0).toUpperCase() + t.slice(1).replace("-", " ")}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" variant="save" size="sm">
                Save corrections
              </Button>
            </form>
          </div>

          {/* PR-D1b — the durable KB backbone record for THIS product. Vendor-menu
              saves (Cultivera / LeafLink / GrowFlow) land in kb_products, and the
              customer menu reads it KB-first — but this page used to show ONLY the
              enrichment layer, so a KB-only save was invisible here. Now you can
              confirm the exact saved photo + description attached to this product. */}
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--admin-text)]">Saved to Knowledge Base</h2>
              {kbProduct && (
                <span
                  className={
                    kbProduct.status === "published"
                      ? "rounded-full bg-[var(--admin-accent-soft)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--admin-accent)]"
                      : "rounded-full bg-[var(--admin-surface-2)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--admin-text-muted)]"
                  }
                >
                  {kbProduct.status}
                </span>
              )}
            </div>
            <p className="mb-3 text-[11px] text-[var(--admin-text-faint)]">
              The durable per-product record — the backbone the customer menu and
              the AI read first. This is where a saved vendor-menu photo &amp;
              description live.
            </p>
            {lot.pos_product_key ? (
              kbProduct ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-4">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--admin-border)] bg-black">
                      {kbImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img loading="lazy" decoding="async" src={kbImageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-[var(--admin-text-faint)]">no photo saved</div>
                      )}
                    </div>
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-[var(--admin-text)]">
                        {kbProduct.display_name || lot.product_name || "(unnamed)"}
                      </p>
                      {(kbProduct.description || kbProduct.short_description) ? (
                        <p className="mt-1 line-clamp-4 text-xs text-[var(--admin-text-muted)]">
                          {kbProduct.description || kbProduct.short_description}
                        </p>
                      ) : (
                        <span className="mt-1 inline-block rounded bg-[var(--admin-gold-soft)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--admin-gold)]">
                          no description saved
                        </span>
                      )}
                      <p className="mt-1 truncate text-[11px] text-[var(--admin-text-faint)]">
                        {kbProduct.source ? `Source: ${kbProduct.source}` : "Source: —"}
                        {` · Saved ${formatKbSaved(kbProduct.updated_at)}`}
                      </p>
                    </div>
                  </div>
                  <Button href={kbHref} variant="neutral" size="sm">
                    View in KB Product records →
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 text-sm text-[var(--admin-text-muted)]">
                  <p>
                    Nothing saved to the Knowledge Base for this product yet — save a
                    photo &amp; description from a vendor menu and it will appear here.
                  </p>
                  <Button href={kbHref} variant="neutral" size="sm">
                    Open KB Product records →
                  </Button>
                </div>
              )
            ) : (
              <p className="text-sm text-[var(--admin-text-faint)]">
                This lot isn&apos;t linked to a POS product key yet, so there&apos;s no
                Knowledge Base record to show.
              </p>
            )}
          </div>

          {/* SLICE 77 — what shoppers see: the enrichment record for this
              product (photo, description, tags), pulled in by POS product key,
              with a jump straight into the enrichment editor. */}
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <h2 className="mb-1 text-sm font-bold text-[var(--admin-text)]">On the menu (enrichment)</h2>
            {lot.pos_product_key ? (
              enrichment ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-4">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--admin-border)] bg-black">
                      {enrichImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img loading="lazy" decoding="async" src={enrichImageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-[var(--admin-text-faint)]">no photo</div>
                      )}
                    </div>
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-[var(--admin-text)]">
                        {enrichment.display_name || lot.product_name || "(unnamed)"}
                      </p>
                      <p className="mt-1 line-clamp-3 text-xs text-[var(--admin-text-muted)]">
                        {enrichment.short_description || enrichment.description || "No description written yet."}
                      </p>
                      {enrichment.tags.length > 0 && (
                        <p className="mt-1 truncate text-[11px] text-[var(--admin-text-faint)]">
                          {enrichment.tags.join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <Button href={enrichHref} variant="neutral" size="sm">
                    {isLive ? "Open in Product Enrichment \u2192" : "Find it in Product Enrichment \u2192"}
                  </Button>
                  {!isLive && (
                    <p className="text-[11px] text-[var(--admin-text-faint)]">
                      Not on the live menu yet {"\u2014"} its own enrichment page opens once it{"\u2019"}s published.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-3 text-sm text-[var(--admin-text-muted)]">
                  <p>
                    This product hasn&apos;t been enriched yet — no photo or description
                    for the customer menu.
                  </p>
                  <Button href={enrichHref} variant="neutral" size="sm">
                    {isLive ? "Start enriching \u2192" : "Find it in Product Enrichment \u2192"}
                  </Button>
                  {!isLive && (
                    <p className="text-[11px] text-[var(--admin-text-faint)]">
                      Not on the live menu yet {"\u2014"} its own enrichment page opens once it{"\u2019"}s published.
                    </p>
                  )}
                </div>
              )
            ) : (
              <p className="text-sm text-[var(--admin-text-faint)]">
                This lot isn&apos;t linked to a POS product key yet, so there&apos;s no
                enrichment record to show. The link is made automatically when the
                product goes onto the menu.
              </p>
            )}
          </div>
        </div>

        {/* T-324 — correct the SELL price. You type the AFTER-TAX (out-the-door)
            price the customer pays; we back out the pre-tax base and enforce the
            legal cost+tax floor. Saving updates ONLY this product on the live
            menu + POS (and any staged menu) — mastered-together siblings are
            untouched. */}
        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
          <h2 className="mb-1 text-sm font-bold text-[var(--admin-text)]">Correct the sell price</h2>
          <p className="mb-4 text-xs text-[var(--admin-text-faint)]">
            Enter the <strong>after-tax, out-the-door</strong> price the customer
            pays at the register. We fold in{" "}
            {priceCategory && ["merch", "accessories", "accessory", "paraphernalia"].includes(priceCategory)
              ? `${salesTaxText} sales tax`
              : `37% excise + ${salesTaxText} sales tax`}{" "}
            and show the pre-tax base, so the math is always clear. Saving updates{" "}
            <strong>this product only</strong> — everywhere it appears (the live
            menu and the register) — and never changes any other product it may
            be grouped with. It can never go below the legal cost+tax floor
            {priceFloorMinor != null ? <> (<strong>{fmtUsd(priceFloorMinor)}</strong> for this lot)</> : null}.
          </p>
          {scopeNote ? (
            <p className="mb-3 text-xs text-[var(--admin-text-muted)]" data-testid="lot-price-scope">
              {scopeNote}
              {sharedFloor.lotCount > 1 && sharedFloor.floorMinor != null && sharedFloor.lotId !== lot.id ? (
                <>
                  {" "}Because lot {sharedFloor.lotLabel ?? "?"} costs more, the minimum for this shared price is{" "}
                  <strong>{fmtUsd(sharedFloor.floorMinor)}</strong>.
                </>
              ) : null}
              {sharingReadFailed ? " (The other lots sharing this price couldn\u2019t be read just now; the save re-checks them.)" : null}
            </p>
          ) : null}
          {lot.pos_product_key ? (
            currentAfterTaxMinor != null ? (
              <form action={priceAction} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2 text-xs">
                    <span className="text-[var(--admin-text-faint)]">Current out-the-door: </span>
                    <span className="font-semibold text-[var(--admin-text)]">{fmtUsd(currentAfterTaxMinor)}</span>
                  </div>
                  <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2 text-xs">
                    <span className="text-[var(--admin-text-faint)]">Current pre-tax base: </span>
                    <span className="font-semibold text-[var(--admin-text)]">
                      {currentBaseMinor != null ? fmtUsd(currentBaseMinor) : "—"}
                    </span>
                  </div>
                </div>
                <Field
                  label="New after-tax price ($)"
                  help={
                    priceFloorMinor != null
                      ? `The out-the-door price the customer pays. Minimum allowed for this lot is ${fmtUsd(priceFloorMinor)} (cost + tax).`
                      : "Cost is unknown for this lot, so no price can be saved. Enter the cost from the vendor\u2019s CCRS manifest first (owner rule)."
                  }
                  htmlFor="after_tax_price"
                  required
                >
                  <Input
                    id="after_tax_price"
                    name="after_tax_price"
                    type="text"
                    inputMode="decimal"
                    placeholder={currentAfterTaxMinor > 0 ? fmtUsd(currentAfterTaxMinor).replace("$", "") : "0.00"}
                    defaultValue={currentAfterTaxMinor > 0 ? (currentAfterTaxMinor / 100).toFixed(2) : ""}
                  />
                </Field>
                <p className="text-[11px] text-[var(--admin-text-faint)]">
                  Reverse math: the price you type is divided by{" "}
                  {priceCategory && ["merch", "accessories", "accessory", "paraphernalia"].includes(priceCategory)
                    ? String(saleRates.nonCannabisInclusiveBps / 10_000)
                    : String(saleRates.cannabisInclusiveBps / 10_000)}{" "}
                  to get the pre-tax base. Example — {priceFormula}. The new base
                  updates automatically from whatever you enter.
                </p>
                {priceFloorMinor == null ? (
                  <p className="text-xs font-semibold text-[var(--admin-danger,#b91c1c)]" data-testid="lot-price-cost-unknown">
                    Blocked until the cost is entered: this lot has no cost on file, so the legal minimum (cost + tax)
                    can&apos;t be checked. Nobody can save a price here until the manifest cost is entered.
                  </p>
                ) : null}
                <Button type="submit" variant="save" size="sm" disabled={priceFloorMinor == null}>
                  Save sell price
                </Button>
              </form>
            ) : (
              <div className="text-sm text-[var(--admin-text-faint)]" data-testid="lot-price-unavailable">
                {priceState.status === "ambiguous" ? (
                  <>
                    This product has several sizes on one menu card and this lot isn&apos;t linked to one yet, so
                    we can&apos;t tell which price is its. Pick its size in{" "}
                    <a href="#lot-size" className="underline">Which size is this lot?</a> below; the price field
                    appears here right after.
                  </>
                ) : priceState.status === "unavailable" ? (
                  <>The menu price couldn&apos;t be read right now, so it can&apos;t be edited. Reload the page in a moment.</>
                ) : (
                  <span id={ONBOARD_ANCHOR} data-testid="lot-onboard" className="block space-y-2">
                    {onboardMsg ? (
                      <span className={"block text-xs font-semibold " + (onboardMsg.tone === "ok" ? "text-[var(--admin-green,#15803d)]" : "text-[var(--admin-danger,#b91c1c)]")}>
                        {onboardMsg.text}
                      </span>
                    ) : null}
                    {offMenuBox ? (
                      <span className="block space-y-3" data-testid="lot-offmenu-price">
                        <span className="block">
                          This product isn&apos;t on the menu yet, so it has no price. Set it here: saving approves it
                          onto the menu at this price (the same as approving it in Product Onboarding), and the register
                          sells it at this price on its next refresh.
                        </span>
                        <form action={offMenuPriceAction} className="space-y-3">
                          <Field
                            label="After-tax price ($)"
                            help={
                              offMenuFloorMinor != null
                                ? `The out-the-door price the customer pays. Minimum for a new product is ${fmtUsd(offMenuFloorMinor)} (2\u00d7 cost + tax, the same floor as onboarding).`
                                : "Cost is unknown for this lot, so no price can be saved. Enter the cost from the vendor\u2019s CCRS manifest first."
                            }
                            htmlFor="offmenu_after_tax_price"
                            required
                          >
                            <Input
                              id="offmenu_after_tax_price"
                              name="after_tax_price"
                              type="text"
                              inputMode="decimal"
                              placeholder={offMenuFloorMinor != null ? (offMenuFloorMinor / 100).toFixed(2) : "0.00"}
                            />
                          </Field>
                          <Button type="submit" variant="save" size="sm" disabled={offMenuFloorMinor == null} data-testid="lot-offmenu-price-save">
                            Save sell price
                          </Button>
                        </form>
                        {onboardVerdict?.kind === "open_draft" ? (
                          <span className="block text-xs">
                            It also has a row waiting in{" "}
                            <a href={onboardVerdict.href} className="underline" data-testid="lot-onboard-open">
                              Product Onboarding
                            </a>{" "}
                            if you prefer to finish it there.
                          </span>
                        ) : (
                          <form action={onboardAction} className="text-xs">
                            Or{" "}
                            <button type="submit" className="underline" data-testid="lot-onboard-send">
                              Send to Product Onboarding
                            </button>{" "}
                            to set everything there instead.
                          </form>
                        )}
                      </span>
                    ) : onboardVerdict?.kind === "approved" ? (
                      <span className="block">
                        This product was approved but the menu with it isn&apos;t published yet.{" "}
                        <a href={onboardVerdict.href} className="underline">
                          Publish the menu
                        </a>{" "}
                        and the price box appears here.
                      </span>
                    ) : (
                      <span className="block">
                        This product isn&apos;t on the published menu, so there&apos;s no menu price to set yet.
                        {onboardVerdict?.kind === "none" ? ` ${onboardVerdict.reason}` : " Publish its import (Menu imports) and the price field appears here."}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )
          ) : (
            <p className="text-sm text-[var(--admin-text-faint)]">
              This lot isn&apos;t linked to a POS product key yet, so it has no
              menu price to edit. The link is made automatically when the product
              goes onto the menu.
            </p>
          )}
        </div>

        {/* R74 S30 — WHICH SIZE IS THIS LOT? A Cultivera card can carry several
            sizes (e.g. 1g and 3.5g) each with its own price. The lot's link to its
            size (0294) decides which price the lot shows and edits. The import
            fills it; the owner can pick or correct it here (an owner pick is never
            overwritten by a later import). */}
        {lot.pos_product_key && cardSizes.length > 1 ? (
          <div
            id="lot-size"
            className="scroll-mt-24 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5"
            data-testid="lot-size-panel"
          >
            <h2 className="mb-1 text-sm font-bold text-[var(--admin-text)]">Which size is this lot?</h2>
            <p className="mb-3 text-xs text-[var(--admin-text-faint)]">
              This product&apos;s menu card has {cardSizes.length} sizes, each with its own price. Pick the one this lot
              sells as; its price above then edits only that size.{" "}
              {lot.menu_source_variant_id
                ? lot.menu_source_variant_source === "owner"
                  ? "You picked this size."
                  : "The Cultivera import set this size."
                : "Not linked yet. Until it is, scanning this lot at the register may ask the budtender to pick the size (the package weight is used when it proves the size). Saving a size here makes every scan of this lot add exactly that size."}
            </p>
            <form action={sizeAction} className="flex flex-wrap items-end gap-3">
              <Field label="Size" htmlFor="lot_size">
                <Select id="lot_size" name="size" defaultValue={lot.menu_source_variant_id ?? ""}>
                  <option value="" disabled>
                    Pick a size…
                  </option>
                  {cardSizes.map((o) => (
                    <option key={o.sourceVariantId} value={o.sourceVariantId}>
                      {sizeOptionLabel(o)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" variant="save" size="sm">
                Save size
              </Button>
            </form>
            {lot.menu_source_variant_id ? (
              <form action={sizeAction} className="mt-2">
                <input type="hidden" name="clear" value="1" />
                <Button type="submit" variant="neutral" size="sm">
                  Clear the size link
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}

        {/* Option A — correct THIS product's WEBSITE Type & Category (what the
            menu filters by). Behaves like the onboarding approval card: pick an
            existing value, or create a new one on the fly (saved into the same
            Types & Categories registries). NEVER touches the LCB classification
            (that stays locked as the WA traceability source of truth). */}
        <div id="website-category" className="scroll-mt-24 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
          <h2 className="mb-1 text-sm font-bold text-[var(--admin-text)]">Website type &amp; category (menu)</h2>
          <p className="mb-4 text-xs text-[var(--admin-text-faint)]">
            These are the Type and Category <strong>our website</strong> uses to
            file this product on the menu — the system fills them in
            automatically, but if it got one wrong you can re-file just this
            product here. You can also add a brand-new category or type on the
            fly; it saves to your{" "}
            <Link href="/admin/settings/types" className="underline">
              Types &amp; Categories
            </Link>{" "}
            list so it&apos;s reusable everywhere. This does <strong>not</strong>{" "}
            change the LCB classification (that stays locked for WA state
            reporting).
          </p>
          {lot.pos_product_key ? (
            <>
              <div className="mb-4 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2">
                  <span className="text-[var(--admin-text-faint)]">Category now: </span>
                  <span className="font-medium text-[var(--admin-text)]">
                    {override?.website_category
                      ? `${categoryResolution.label || override.website_category} (your override)`
                      : categoryResolution.unmapped
                        ? "— (unmapped, auto)"
                        : `${categoryResolution.label || "—"} (auto)`}
                  </span>
                </div>
                <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2">
                  <span className="text-[var(--admin-text-faint)]">Type now: </span>
                  <span className="font-medium text-[var(--admin-text)]">
                    {override?.house_type
                      ? `${override.house_type} (your override)`
                      : `${lotTypeLabel(lot)} (auto)`}
                  </span>
                </div>
              </div>
              {/* D246: At the register — the category the register rings this
                  product under, where it came from, and the legal limit it
                  counts against. A wrong bucket here is fixed by re-filing
                  the Website category below. */}
              <div
                id="at-the-register"
                className={`mb-4 rounded-[var(--admin-radius-sm)] border px-3 py-2 text-xs ${
                  registerLimit.looksLikeFlowerFiledAsInfused || registerLimit.oneUnitOverLimit
                    ? "border-amber-500 bg-amber-50 text-amber-950"
                    : "border-[var(--admin-border)] bg-[var(--admin-bg)] text-[var(--admin-text)]"
                }`}
              >
                <p className="font-semibold">At the register</p>
                <p className="mt-1">
                  Rings up as <strong>{registerLimit.category ?? "—"}</strong>, from {registerLimit.sourceText}.
                  {" "}Legal limit bucket: <strong>{registerLimit.bucketLabel}</strong>
                  {registerLimit.limitText ? <> (max {registerLimit.limitText} per sale, recreational)</> : null}.
                </p>
                {registerLimit.advice.length > 0 ? (
                  <ul className="mt-1 list-disc pl-5">
                    {registerLimit.advice.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <form action={classificationAction} className="space-y-4">
                <Field
                  label="Website category"
                  help="Leave on “Keep current” to change nothing. Pick “Auto” to remove your override and let the system decide."
                  htmlFor="website_category"
                >
                  <Select id="website_category" name="website_category" defaultValue="__keep__">
                    <option value="__keep__">Keep current</option>
                    <option value="__clear__">Auto (remove my override)</option>
                    {categoryTypes.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                    <option value="__new__">➕ Create a new category…</option>
                  </Select>
                </Field>
                <Field
                  label="New category name"
                  help="Only used when you picked “Create a new category…” above."
                  htmlFor="new_category_label"
                >
                  <Input
                    id="new_category_label"
                    name="new_category_label"
                    placeholder="e.g. Live Rosin"
                    maxLength={60}
                  />
                </Field>
                <Field
                  label="Website type"
                  help="Leave on “Keep current” to change nothing. Pick “Auto” to remove your override."
                  htmlFor="house_type"
                >
                  <Select id="house_type" name="house_type" defaultValue="__keep__">
                    <option value="__keep__">Keep current</option>
                    <option value="__clear__">Auto (remove my override)</option>
                    {inventoryTypes.map((t) => (
                      <option key={t.key} value={t.label}>
                        {t.label}
                      </option>
                    ))}
                    <option value="__new_type__">➕ Create a new type…</option>
                  </Select>
                </Field>
                <Field
                  label="New type name"
                  help="Only used when you picked “Create a new type…” above."
                  htmlFor="new_type_label"
                >
                  <Input
                    id="new_type_label"
                    name="new_type_label"
                    placeholder="e.g. Diamonds"
                    maxLength={60}
                  />
                </Field>
                <Button type="submit" variant="save" size="sm">
                  Save website type &amp; category
                </Button>
              </form>
            </>
          ) : (
            <p className="text-sm text-[var(--admin-text-faint)]">
              This lot isn&apos;t linked to a POS product key yet, so there&apos;s no
              menu listing to re-file. The link is made automatically when the
              product goes onto the menu.
            </p>
          )}
        </div>

        {/* ── SLICE 18A: compliance classification ──────────────────────────
            Only rendered when the answer could change a legal outcome (the
            liquid-edible shelf, or a suspected suppository). Showing it on
            every flower SKU would train the reader to scroll past the one
            place in the back office that carries a statutory consequence. */}
        {complianceStatus.inScope && lot.pos_product_key ? (
          // id="classification" is the landing target for the worklist's
          // "Classify →" link. Without it the link drops the reader at the top
          // of a 900-line page and they have to hunt for the panel they were
          // sent to fill in — which is how a worklist stops getting used.
          <div
            id="classification"
            className="scroll-mt-24 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5"
          >
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[var(--admin-text)]">
                Sales-limit classification
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  complianceStatus.settled
                    ? "bg-emerald-500/15 text-emerald-300"
                    : complianceStatus.urgent
                      ? "bg-red-500/15 text-red-300"
                      : "bg-amber-500/15 text-amber-300"
                }`}
              >
                {classificationBadgeLabel(complianceStatus)}
              </span>
            </div>
            <p className="mb-4 text-xs text-[var(--admin-text-faint)]">
              Washington gives two kinds of product their own transaction limit:
              low-THC beverages (WAC 314-55-095(1)(d)(i)(E)/(F)) and products
              taken otherwise into the body, such as suppositories
              (WAC 314-55-095(1)(d)(i)(D)). This product is on a shelf where one
              of those could apply. Saving here updates the live menu, which is
              what the register enforces from.
            </p>

            {complianceStatus.reasons.length > 0 ? (
              <ul className="mb-4 space-y-2">
                {complianceStatus.reasons.map((r) => (
                  <li
                    key={r}
                    className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2 text-xs text-[var(--admin-text)]"
                  >
                    {describeClassificationGap(r)}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mb-4 grid gap-2 text-xs sm:grid-cols-2">
              <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2">
                <span className="text-[var(--admin-text-faint)]">
                  Taken otherwise into the body:{" "}
                </span>
                <span className="font-medium text-[var(--admin-text)]">
                  {menuFlags?.otherwiseTaken == null
                    ? "— not answered"
                    : menuFlags.otherwiseTaken
                      ? `Yes${
                          menuFlags.unitsPerPackage != null
                            ? ` · ${menuFlags.unitsPerPackage} units per package`
                            : ""
                        }`
                      : "No"}
                </span>
              </div>
              <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-2">
                <span className="text-[var(--admin-text-faint)]">Low-THC beverage: </span>
                <span className="font-medium text-[var(--admin-text)]">
                  {menuFlags?.lowThcLiquid == null
                    ? "— not answered"
                    : menuFlags.lowThcLiquid
                      ? `Yes${
                          menuFlags.unitThcMg != null ? ` · ${menuFlags.unitThcMg} mg per unit` : ""
                        }`
                      : "No"}
                </span>
              </div>
            </div>

            {/* ── SLICE 18E: the receiving paperwork disagrees ─────────────
                Only rendered when the lot row holds a REAL answer that
                contradicts the enforced one. A missing lot answer is silence,
                not a contradiction, so historical lots never trigger this. */}
            {classificationDisagreement.disagrees ? (
              <div className="mb-4 rounded-[var(--admin-radius)] border border-amber-500/30 bg-amber-500/10 p-3">
                <p className="text-[12px] font-semibold text-amber-200">
                  This lot&rsquo;s paperwork says something different
                </p>
                <dl className="mt-2 space-y-1">
                  {classificationDisagreement.items.map((d) => (
                    <div key={d.label} className="flex flex-wrap gap-x-2 text-[12px]">
                      <dt className="font-medium text-[var(--admin-text)]">{d.label}:</dt>
                      <dd className="text-[var(--admin-text-muted)]">
                        register is enforcing <strong className="text-[var(--admin-text)]">{d.menu}</strong>
                        {" · "}
                        this lot&rsquo;s paperwork said{" "}
                        <strong className="text-[var(--admin-text)]">{d.lot}</strong>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-[11px] leading-relaxed text-[var(--admin-text-muted)]">
                  {classificationDisagreement.message}
                </p>
              </div>
            ) : null}

            <form action={complianceAction} className="space-y-4">
              <Field
                label="Is this taken otherwise into the body?"
                help="Suppositories and similar products. Answer honestly: leaving it unanswered makes the register sell it under the 100-unit limit instead of the 10-unit one."
                htmlFor="otherwise_taken"
                required
              >
                <Select
                  id="otherwise_taken"
                  name="otherwise_taken"
                  defaultValue={
                    menuFlags?.otherwiseTaken == null
                      ? ""
                      : menuFlags.otherwiseTaken
                        ? "yes"
                        : "no"
                  }
                >
                  <option value="">Pick yes or no…</option>
                  <option value="no">No — ordinary product</option>
                  <option value="yes">Yes — taken otherwise into the body</option>
                </Select>
              </Field>
              <Field
                label="Units per package"
                help="Required when you answer yes. One suppository is one unit; a 6-pack is 6 units."
                htmlFor="units_per_package"
              >
                <Input
                  id="units_per_package"
                  name="units_per_package"
                  inputMode="numeric"
                  placeholder="e.g. 6"
                  defaultValue={menuFlags?.unitsPerPackage ?? ""}
                />
              </Field>
              {complianceStatus.isLiquidShelf ? (
                <>
                  <Field
                    label="Is this a low-THC beverage?"
                    help="Only when each sealed container holds 4 mg or less of active delta-9 THC. Leaving it blank is safe — the product simply stays in the stricter 72 oz bucket."
                    htmlFor="low_thc_liquid"
                  >
                    <Select
                      id="low_thc_liquid"
                      name="low_thc_liquid"
                      defaultValue={
                        menuFlags?.lowThcLiquid == null ? "" : menuFlags.lowThcLiquid ? "yes" : "no"
                      }
                    >
                      <option value="">Not answered</option>
                      <option value="no">No — ordinary liquid</option>
                      <option value="yes">Yes — low-THC beverage</option>
                    </Select>
                  </Field>
                  <Field
                    label="Active delta-9 THC per unit (mg)"
                    help="The mg in ONE sealed container, from the label. One can is one unit; a 4-pack is 4 units."
                    htmlFor="unit_thc_mg"
                  >
                    <Input
                      id="unit_thc_mg"
                      name="unit_thc_mg"
                      inputMode="decimal"
                      placeholder="e.g. 2"
                      defaultValue={menuFlags?.unitThcMg ?? ""}
                    />
                  </Field>
                </>
              ) : null}
              <Button type="submit" variant="save" size="sm">
                Save sales-limit classification
              </Button>
            </form>
          </div>
        ) : null}

        {/* Adjustment + status controls */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div id="adjust" className="scroll-mt-24 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <h2 className="mb-4 text-sm font-bold text-[var(--admin-text)]">Adjust quantity</h2>
            <form action={adjustAction} className="space-y-4" data-testid="adjust-form">
              <Field label="Quantity change" help="Use a negative number to remove stock. An adjustment can never take the lot below zero." htmlFor="qty_delta" required>
                <Input id="qty_delta" name="qty_delta" type="number" step="any" placeholder="-1" />
              </Field>
              <Field label="Reason" htmlFor="reason" required>
                <Select id="reason" name="reason" defaultValue="shrink">
                  {REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Note"
                htmlFor="note"
                help="Write one every time: what happened, who found it, where the product is now. Required for Employee sample, Theft and Other (CCRS withholds the row without it, E13). Sent to CCRS as the adjustment detail (250 characters)."
              >
                <Textarea id="note" name="note" rows={2} maxLength={250} placeholder="What happened, who found it, where the product is now" />
              </Field>
              <Field
                label="Incident reference (Theft and Seizure)"
                htmlFor="incident_reference"
                help="Required for Theft and Seizure: the police or LCB report number (SOP-20). Call the owner before recording either."
              >
                <Input id="incident_reference" name="incident_reference" maxLength={100} placeholder="e.g. police case number" />
              </Field>
              <p className="text-xs text-[var(--admin-text-faint)]" data-testid="adjust-destruction-link">
                Destroying product, or removing recalled product, is never an adjustment.{" "}
                {lot.status === "destroyed" ? null : (
                  <Link href={`/admin/inventory/disposition?lot=${lot.id}#schedule-destruction`} className="font-semibold text-[var(--admin-accent)] underline">
                    Schedule destruction
                  </Link>
                )}{" "}
                (Returns & Destruction, SOP-15).
              </p>
              <Button type="submit" variant="save" size="sm">
                Record adjustment
              </Button>
            </form>
          </div>

          <div id="lifecycle" className="scroll-mt-24 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
            <h2 className="mb-4 text-sm font-bold text-[var(--admin-text)]">Lifecycle status</h2>
            {lot.status === "destroyed" ? (
              <p className="text-sm text-[var(--admin-text-muted)]" data-testid="lifecycle-destroyed">
                This lot is Destroyed. A destruction is final and has been reported to CCRS; its status cannot be changed.
              </p>
            ) : (
            <form action={statusAction} className="space-y-4" data-testid="lifecycle-form">
              {dupSuspect && (
                <div
                  className="space-y-2 rounded-[var(--admin-radius)] border border-[var(--admin-danger)]/40 bg-[var(--admin-danger-soft)] px-3 py-2 text-sm text-[var(--admin-danger)]"
                  data-testid="lot-duplicate-delivery-warning"
                >
                  <p>
                    <strong>This lot&apos;s delivery looks like a DUPLICATE</strong> of delivery{" "}
                    <Link href={`/admin/inventory/intake/${dupSuspect.keepId}`} className="font-semibold underline">
                      {dupSuspect.keepId.slice(0, 8)}
                    </Link>{" "}
                    ({dupSuspect.why}). Making it Active would count the same product twice. Open{" "}
                    {lot.manifest_id ? (
                      <Link href={`/admin/inventory/intake/${lot.manifest_id}`} className="font-semibold underline">
                        this lot&apos;s delivery
                      </Link>
                    ) : (
                      "this lot's delivery"
                    )}{" "}
                    and use <strong>Dismiss duplicate</strong>.
                  </p>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" name="not_duplicate" value="1" /> I checked: this is NOT a duplicate (two separate deliveries) - allow Active.
                  </label>
                </div>
              )}
              <Field
                label="Set status"
                help="Active runs the go-live check (CCRS identifier, a COA on file, not FAILED). Recalled lots are blocked at the register. Destroyed is never set here: use Returns & Destruction."
                htmlFor="status"
              >
                <Select id="status" name="status" defaultValue={lot.status}>
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Reason (required)" htmlFor="status_reason" help="Saved in the status history with your name and the time.">
                <Textarea id="status_reason" name="status_reason" rows={2} required maxLength={500} placeholder="Why is the status changing?" />
              </Field>
              <Field
                label={lot.status === "recalled" ? "Clearance reference (required to release the recall)" : "Reference (recall notice, Issues row, COA)"}
                htmlFor="status_reference"
              >
                <Input id="status_reference" name="status_reference" maxLength={200} required={lot.status === "recalled"} />
              </Field>
              {lot.status === "recalled" && !canReleaseRecall && (
                <p className="text-xs text-[var(--admin-orange)]" data-testid="recall-release-note">
                  Only the owner or the admin (recall coordinator) can release this recall hold.
                </p>
              )}
              <Button type="submit" variant="neutral" size="sm">
                Update status
              </Button>
              <p className="text-xs text-[var(--admin-text-faint)]">
                To destroy product, use{" "}
                <Link href="/admin/inventory/disposition" className="underline">
                  Returns & Destruction
                </Link>
                .
              </p>
            </form>
            )}
          </div>
        </div>

        {/* Fix Phase 1.1 (G-22 req 5): Status history, from the audit rows, Pacific time, with names. */}
        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5" data-testid="status-history">
          <h2 className="mb-3 text-sm font-bold text-[var(--admin-text)]">Status history</h2>
          {!statusHistory.complete ? (
            <p className="text-sm text-[var(--admin-danger)]">The status history could not be read just now. Reload to try again.</p>
          ) : statusHistory.rows.length === 0 ? (
            <p className="text-sm text-[var(--admin-text-faint)]">No status changes recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {statusHistory.rows.map((h) => (
                <li key={h.id} className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-[var(--admin-text)]">
                      {(h.from ?? "?").replace("_", " ")} {"\u2192"} {(h.to ?? "?").replace("_", " ")}
                    </span>
                    <span className="text-xs text-[var(--admin-text-faint)]">
                      {formatPacificDateTime(h.at)} {"\u00b7"} {h.who}
                    </span>
                  </div>
                  {h.reason && <div className="text-[var(--admin-text-muted)]">{h.reason}</div>}
                  {h.reference && <div className="text-xs text-[var(--admin-text-faint)]">Reference: {h.reference}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Adjustment history */}
        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
          <h2 className="mb-3 text-sm font-bold text-[var(--admin-text)]">Adjustment history</h2>
          {adjustments.length === 0 ? (
            <p className="text-sm text-[var(--admin-text-faint)]">No adjustments recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {adjustments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between rounded-[var(--admin-radius)] border border-[var(--admin-border)] px-3 py-2"
                >
                  <span className="text-[var(--admin-text-muted)]">
                    <span
                      className={`font-semibold ${a.qty_delta >= 0 ? "text-[var(--admin-accent)]" : "text-[var(--admin-danger)]"}`}
                    >
                      {a.qty_delta >= 0 ? "+" : ""}
                      {a.qty_delta}
                    </span>{" "}
                    · {adjustmentReasonLabel(a.reason)}
                    {a.note && <span className="text-[var(--admin-text-faint)]"> — {a.note}</span>}
                  </span>
                  <span className="text-right text-xs text-[var(--admin-text-faint)]" data-testid="adjustment-who-when">
                    {formatPacificDateTime(a.created_at)} {"\u00b7"} {adjustmentActorName(a.actor_id, adjustmentNames)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[var(--admin-text-faint)]">{label}</dt>
      <dd className={`text-right ${danger ? "font-semibold text-[var(--admin-danger)]" : "text-[var(--admin-text)]"}`}>
        {value}
      </dd>
    </div>
  );
}
