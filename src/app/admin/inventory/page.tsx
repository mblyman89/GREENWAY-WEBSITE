import Link from "next/link";
import { fixerHref, missingBrandSummary } from "@/lib/inventory/brand-fixer-core";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { SopSheetLink } from "@/components/admin/SopSheetLink";
import { BackLink, Breadcrumbs, HelpPanel, EmptyState } from "@/components/admin/ux";
import { StatCard } from "@/components/admin/StatCard";
import { Button, IssuesList, IssuesSummaryLine, PageTabs } from "@/components/admin/ui";
import { CatalogStageStrip } from "@/components/admin/catalog/CatalogStageStrip";
import { listAllLotsForFiltering, computeInventoryStats, EXPIRING_SOON_DAYS } from "@/lib/inventory/store";
// S28 — one Issues tab: every attention surface, built from stored state.
import {
  buildInventoryIssues,
  buildIntelIssues,
  countExpiredLotRows,
  issuesTabBadge,
  sortIssues,
  summarizeIssues,
} from "@/lib/admin/issues-core";
import { resolveTab, tabHrefCarry } from "@/lib/admin/page-tabs-core";
import { INVENTORY_PAGE_BASE, INVENTORY_PAGE_TABS } from "@/lib/admin/page-tab-sets";
import { pacificToday } from "@/lib/reports/timezone";
import { getTaxSettings } from "@/lib/reports/tax";
// SLICE 13 — enterprise filtering, sorting and smart search. All pure cores.
import {
  buildInventoryPage,
  countLeaflyLots,
  LEAFLY_STATUS_TAB,
  withDefaultStatus,
  type PageLot,
} from "@/lib/inventory/inventory-page-core";
import { InventoryFilterPanel } from "@/components/admin/inventory/InventoryFilterPanel";
import { SortableHeader } from "@/components/admin/inventory/SortableHeader";
import { paramsFrom, clearAllFiltersHref, type RawParams } from "@/lib/inventory/inventory-url-core";
import { lotReceivedDate, lotTypeLabel, lotSizeLabel, lotSoldQty, lotStrainLabel, lotStrainTypeLabel, lotPotencyLabel } from "@/lib/inventory/lot-table-core";
import { lotThcValue, lotCbdValue, lotMinorValue, lotPotencySource } from "@/lib/pos/lot-potency-core";
import { listWindow, parsePageParam } from "@/lib/admin/list-window-core";
// R38 S2-S4: enterprise table — column registry, numbered pager, toolbar, metrics, totals.
import { InventoryTablePager } from "@/components/admin/inventory/InventoryTablePager";
import { InventoryTableToolbar } from "@/components/admin/inventory/InventoryTableToolbar";
import { attachInventoryMetrics, inventoryTotals } from "@/lib/inventory/inventory-metrics-core";
import {
  parseColumnView,
  parsePageSize,
  effectivePageSize,
  complianceFlags,
  packFactLines,
  costSourceLabel,
  expirySourceLabel,
  dispositionLabel,
  type TableLot,
} from "@/lib/inventory/inventory-table-core";
import { receivedOnSourceLabel } from "@/lib/inventory/received-date-core";
import { lotManifestHref } from "@/lib/inventory/migration-lot-fix-core";
import { inventoryGapInsights } from "@/lib/insight/inventory";
import { describeCostIncompleteness } from "@/lib/inventory/lot-gap-core";
import { getInventoryCommandCenter } from "@/lib/inventory/inventory-intel";
import { receivedDateFlagMessage } from "@/lib/inventory/received-date-core";
import { InventoryIntelPanel } from "@/components/admin/inventory/InventoryIntelPanel";
// SLICE 16 — the owner found the register/back-office divergence by scanning
// packages at the counter. This surfaces the same answer here, before a shift.
import { RegisterSellabilityBanner, RestoreToSalePanel } from "@/components/admin/inventory/RegisterSellabilityBanner";
import { getRegisterSellabilityReport } from "@/lib/inventory/register-sellability-store";
import { loadUnlinkedSummary } from "@/lib/inventory/unlinked-stock-store";
import { unlinkedStockIssue } from "@/lib/inventory/unlinked-stock-core";
// SLICE 8 — bulk fill of the fields the one-time Cultivera import never carried.
import BulkFillPanel from "@/components/admin/inventory/BulkFillPanel";
// Owner request: a LEAFLY badge in the Status column for products on Leafly.
import { isLotOnLeafly } from "@/lib/inventory/leafly-badge-core";
import { loadLeaflyBadgeData } from "@/lib/inventory/leafly-badge-server";
// R50 S3d: the one difference a migrated lot shows - a "via Cultivera" flag.
import { CULTIVERA_FLAG_LABEL, CULTIVERA_FLAG_TITLE, lotFlaggedCultivera } from "@/lib/inventory/cultivera-received-flag-core";
import { loadCultiveraManifestIds } from "@/lib/inventory/cultivera-received-flag-server";
// R32 (T-328): what Product Onboarding decided, joined onto every lot.
import { loadLotOnboardingIndex } from "@/lib/inventory/lot-onboarding-server";
import { attachLotOnboarding, fmtLotMoney, fmtLotMargin } from "@/lib/inventory/lot-onboarding-core";
// R38 S1: the effective website category (any source), joined onto every lot.
import { attachLotWebsiteCategories } from "@/lib/inventory/lot-website-category-server";
import { loadLotLivePrices } from "@/lib/inventory/lot-live-price-server";
import { attachLotParity, lotAcidFigures, shelfPriceSourceLabel } from "@/lib/inventory/lot-live-price-core";
import { getMenuClassificationFlags } from "@/lib/inventory/classification-status-store";
// Phase 0.4 (G-31): cannabis lots filed under a non-cannabis category.
import { buildCannabisLineIssue } from "@/lib/compliance/cannabis-line-core";
// Fix Phase 1.6c (G-25 req 1, 3, 4): recall plan review, LCB deadlines, weekly
// report, and open pickup orders holding a recalled product.
import { recallPlanIssues, recallEventIssues, ordersHoldingRecalled, openOrdersIssue } from "@/lib/inventory/recall-event-core";
import { getRecallPlan, listOpenRecallEventFacts, listOpenOrderLines } from "@/lib/inventory/recall-event-store";
import { recalledProductKeys } from "@/lib/pos/recall-hold-store";

export const dynamic = "force-dynamic";

function fmtMoney(minor: number): string {
  return `$${(minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtQty(qty: number, unit: string): string {
  const n = Number.isInteger(qty) ? qty.toString() : qty.toFixed(2);
  return `${n} ${unit}`;
}

const STATUS_TABS: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "quarantine", label: "Quarantine" },
  { key: "recalled", label: "Recalled" },
  { key: "sold_out", label: "Sold out" },
  { key: "destroyed", label: "Destroyed" },
  // Owner request: filter by the LEAFLY badge. Not a lot status; matched by
  // the badge's own rule in inventory-page-core (LEAFLY_STATUS_TAB).
  { key: LEAFLY_STATUS_TAB, label: "Leafly" },
];

/**
 * Same shape as StatusBadge (rounded, 10px, bold, uppercase, soft fill), in
 * the purple token. Shown only when our record of what Leafly accepted holds
 * this lot's product. See src/lib/inventory/leafly-badge-core.ts.
 */
function LeaflyBadge({ title }: { title: string }) {
  return (
    <span
      title={title}
      className="rounded bg-[var(--admin-purple-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--admin-purple)]"
    >
      leafly
    </span>
  );
}

/**
 * R50 S3d: same badge shape as LEAFLY, neutral outline. Shown only when the
 * lot's manifest is a Cultivera migration manifest or the lot carries the
 * import marker (cultivera-received-flag-core.ts). Nothing else differs.
 */
function CultiveraBadge() {
  return (
    <span
      data-testid="inventory-cultivera-flag"
      title={CULTIVERA_FLAG_TITLE}
      className="rounded border border-[var(--admin-border)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--admin-text-muted)]"
    >
      {CULTIVERA_FLAG_LABEL}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]",
    quarantine: "bg-[var(--admin-gold-soft)] text-[var(--admin-gold)]",
    recalled: "bg-[var(--admin-danger)]/15 text-[var(--admin-danger)]",
    sold_out: "bg-white/10 text-[var(--admin-text-muted)]",
    destroyed: "bg-white/10 text-[var(--admin-text-faint)]",
  };
  const cls = map[status] ?? "bg-white/10 text-[var(--admin-text-muted)]";
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${cls}`}>
      {status.replace("_", " ")}
    </span>
  );
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    back?: string;
    page?: string;
    sort?: string;
    coa?: string;
    sample?: string;
    medical?: string;
    expiring?: string;
    /** SLICE 77: only lots from this vendor (vendors ⇄ inventory cross-link). */
    vendor?: string;
    /**
     * SLICE 2: only lots with no evidenced received date (`received_on is
     * null`), excluding destroyed lots. This is the compliance worklist the
     * orange banner links to — the owner's queue for adding real dates.
     */
    needsReceivedDate?: string;
    /**
     * SLICE 7: the enrichment-gap worklist knobs reached from "What's missing".
     * Each isolates exactly the lots its badge counts.
     */
    missingProductLink?: string;
    emptyActive?: string;
    missingExpiry?: string;
    unknownCost?: string;
    /**
     * SLICE 8: bulk fill. `bulk=1` enters bulk-fill MODE (an explicit mode, per
     * the Basis Design System pattern, so the normal browsing view stays
     * uncluttered). The remaining knobs are the preview/result state the server
     * action round-trips through the URL — no client state, so the panel can
     * never disagree with the server's decision.
     */
    bulk?: string;
    bulkField?: string;
    bulkValue?: string;
    bulkPreview?: string;
    bulkSkipped?: string;
    bulkIds?: string;
    bulkDone?: string;
    bulkFailed?: string;
    bulkError?: string;
    // SLICE 18 - restore-to-sale result messages from the server action.
    restored?: string;
    restoreError?: string;
    /** S28: Lots | Issues | Insights. */
    tab?: string;
  }>;
}) {
  const staffSession = await requirePermission("inventory.manage");
  // R36 #3: a bare arrival opens on the Active tab. `sp` carries the
  // effective status explicitly from here on, so every tab, chip, pager,
  // filter form and bulk return link agrees with what the table shows
  // (deep links that scope by q / vendor / worklist / fStatus still mean all
  // statuses - see effectiveInventoryStatus).
  const sp = withDefaultStatus(await searchParams) as Awaited<typeof searchParams>;
  const { status, back, page } = sp;
  const activeStatus = status ?? "all";
  const rawPage = parsePageParam(page);
  /**
   * SLICE 13 — the knob parsing that used to live here (COA, sample, medical,
   * expiring, vendor uuid, the received-date worklist and the four gap flags)
   * now lives in `parseLegacyFilters`, with the SAME rules and the same
   * "garbage silently means filter off" doctrine, but under test. Two copies
   * of a filter definition is how a list and the badge that links to it start
   * disagreeing, so there is now exactly one.
   */
  const vendorId =
    sp.vendor && /^[0-9a-f-]{36}$/i.test(sp.vendor) ? sp.vendor : undefined;

  if (!isSupabaseServiceConfigured) {
    return (
      <div>
        <AdminPageHeader title="Inventory" subtitle="Lots, COAs & traceability." />
        <div className="px-5 py-6 sm:px-8">
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] p-5 text-sm text-[var(--admin-gold)]">
            The database isn&apos;t fully set up yet. Once your administrator applies migration 0023,
            inventory lots will appear here.
          </div>
        </div>
      </div>
    );
  }

  /**
   * SLICE 13 — load the whole (hydrated) lot set and do the work in pure code.
   *
   * WHY THE WHOLE SET. `listLotsPaged` resolved vendor name, brand name and
   * the COA only for the 100 rows it had already chosen, which made the
   * owner's request impossible to satisfy: a query cannot filter or sort by a
   * value it has never seen. Those three fields live in other tables and the
   * "Type" column is a derived label, not a column at all.
   *
   * The extra read is real but modest in context: `computeInventoryStats()`
   * and `getInventoryCommandCenter()` below ALREADY walk every lot row on
   * every load of this page. This is a third walk of the same table, in
   * parallel with them, and in exchange every field becomes filterable and
   * sortable. See docs/slice-13-inventory-filtering-recon.md.
   */
  /**
   * SLICE 16 — `getRegisterSellabilityReport()` joins the same lot set to the
   * PUBLISHED menu snapshot and reports the lots that hold real stock but that
   * the register still cannot sell. It runs in parallel with the three reads
   * above and returns an empty report (summary `null`) on any failure, so a
   * degraded read can never invent a verdict. See
   * docs/slice-16-register-inventory-parity.md.
   */
  // S28: the medical-endorsement flag decides whether the WAC 314-55-080
  // stock rule applies (read, never assumed). Started before the parallel
  // reads so it costs no extra round-trip; getTaxSettings never throws.
  const taxSettingsPromise = getTaxSettings();
  // R32 (T-328): one paged read of the approved drafts linked to lots, started
  // with the other reads (like taxSettingsPromise) so it costs no extra
  // round-trip. Never throws; `complete: false` puts a notice above the table.
  const onboardingPromise = loadLotOnboardingIndex();
  // Fix Phase 1.6c (G-25): recall reads, started with the others; each never throws.
  const recallPromise = Promise.all([getRecallPlan(), listOpenRecallEventFacts(), listOpenOrderLines(), recalledProductKeys()]);
  // D195 step 2: received lots on no published menu card (best effort; null = no verdict).
  const unlinkedPromise = loadUnlinkedSummary();
  const [allLots, stats, intel, sellability, leafly] = await Promise.all([
    listAllLotsForFiltering(),
    computeInventoryStats(),
    getInventoryCommandCenter(),
    getRegisterSellabilityReport(),
    loadLeaflyBadgeData(),
  ]);
  // VB S6: on-hand lots with no brand (pure count over the lots already loaded).
  const missingBrands = missingBrandSummary(allLots);
  // R50 S3d: which manifests are Cultivera migration manifests (fails soft to
  // the notes marker; started now, awaited before render).
  const cultiveraManifestsPromise = loadCultiveraManifestIds(allLots);
  // PERF-S9: the live-price + menu-flag reads only need each lot's key and
  // linked size, which are known as soon as the lots load (the onboarding and
  // category joins below keep every lot, in order). Start them now so they
  // overlap the onboarding/category work instead of waiting behind it.
  const lotKeys = allLots.map((l) => l.pos_product_key);
  const lotPriceRefs = allLots.map((l) => ({ key: l.pos_product_key, linked: l.menu_source_variant_id ?? null }));
  const parityPromise = Promise.all([loadLotLivePrices(lotPriceRefs), getMenuClassificationFlags(lotKeys)]);
  parityPromise.catch(() => undefined); // awaited below; avoid an unhandled-rejection warning meanwhile
  const onboardingIndex = await onboardingPromise;
  // R32: every lot carries its onboarding decision (type, strain type,
  // website category, approved price, margin, KB + draft links) so the new
  // columns, facets and sorts all read the same joined values.
  const onboardedLots = attachLotOnboarding(allLots, onboardingIndex.byLot);
  // R38 S1: the Website category column was blank for every lot whose category
  // was never hand-picked at onboarding. Resolve the category the WEBSITE uses
  // for every lot (override > live menu > onboarding pick > type map > product
  // name), with its source, so the column, its filter and its sort all agree.
  const categorizedRaw = await attachLotWebsiteCategories(onboardedLots, onboardingIndex.byLot);
  // R74 S24 (owner round 11): "the table does not show all of the data in the
  // columns even though it exists in the detail ... the price column". The lot
  // page shows the LIVE menu price of the lot's own variant and the compliance
  // flags from the MENU row; the table now reads the same two sources (one
  // bulk read each), so Price, Margin, Ext. retail and Compliance match it.
  // R74 S30: each lot's own menu size (0294) so a multi-size card prices per size.
  const [livePrices, menuFlags] = await parityPromise;
  const categorized = attachLotParity(categorizedRaw, livePrices.index, menuFlags);
  // R38 S2: derived metrics (age, sell-through, velocity, days of supply,
  // extended cost/retail, ABC, on-menu) computed ONCE per lot, so the cells,
  // the sorts, the totals footer and the export all read the same number.
  const joinedLots = attachInventoryMetrics(categorized.lots, {
    today: pacificToday(),
    liveKeys: categorized.liveKeys,
    abcByLot: intel.center.abcByLot,
  });
  // R38 S3: rows per page — 25 / 50 / 100 (default) / 250 / all.
  const pageChoice = parsePageSize(sp as RawParams);
  const pageSize = effectivePageSize(pageChoice, joinedLots.length);
  // R38 S2: which columns are on screen (view preset or custom cols=).
  const columnView = parseColumnView(sp as RawParams);
  const show = (id: string) => columnView.ids.includes(id);
  const compact = (sp as RawParams).density === "compact";

  // Every knob — legacy and new — is parsed and applied by pure, tested code.
  const view = buildInventoryPage({
    lots: joinedLots as PageLot[],
    params: sp as RawParams,
    page: rawPage,
    pageSize,
    now: new Date(),
    leaflyKeys: leafly.keys,
  });
  // Count on the Leafly tab: the same rule the badge and the tab use.
  const leaflyLotCount = countLeaflyLots(allLots as PageLot[], leafly.keys);
  // R32: buildInventoryPage filters/sorts/pages the SAME objects it was given,
  // so each row still carries its onboarding join (narrow the type back).
  const lots = view.rows as typeof joinedLots;
  const total = view.total;
  const win = listWindow(total, view.page, pageSize);
  // R38 S2: totals over EVERY matching lot (all pages), not just this page.
  const totals = inventoryTotals(view.matched as unknown as TableLot[]);
  // SLICE 2 — banner text for lots with no evidenced received date. Returns
  // null when there is nothing to flag, so a clean store shows no badge at all
  // rather than a green "0 problems" row that trains the eye to skip it.
  const receivedDateFlag = receivedDateFlagMessage({
    missingTotal: stats.missingReceivedDate,
    missingWithStock: stats.missingReceivedDateWithStock,
  });

  /**
   * Current view state as URL params (page excluded — added per link).
   *
   * SLICE 13: this used to rebuild the query string from a hand-written
   * whitelist of the five filters that existed at the time. With twelve
   * facets, ten flags and seven ranges added, a whitelist is a liability: any
   * knob someone forgets to list is silently dropped the moment the owner
   * pages forward or switches a status tab, and the list changes underneath
   * them for no visible reason.
   *
   * So it now carries EVERY incoming param through verbatim (repeated keys
   * included, so a comma-bearing vendor name survives), and only `page` is
   * managed per-link. Adding a filter can no longer break pagination.
   */
  const filterParams = () => {
    const params = paramsFrom(sp as RawParams);
    params.delete("page");
    return params;
  };
  // R38 S3: page links are built by the numbered pager (pageNumberHref in
  // inventory-table-core), which carries every param the same way.
  /**
   * SLICE 8 — bulk-fill mode. Only the literal "1" enters it, matching the
   * `parseGapFlag` discipline (junk params silently mean "off").
   */
  const bulkMode = sp.bulk === "1";
  /** Entering bulk mode PRESERVES the current filters — that is the whole point:
   *  filter to the gap you want, then fill exactly those lots. */
  const bulkEnterHref = (() => {
    const params = filterParams();
    params.set("bulk", "1");
    return `/admin/inventory?${params.toString()}`;
  })();
  /** Status-tab links carry every OTHER filter and reset to page 1. */
  const statusHref = (key: string) => {
    const params = filterParams();
    params.delete("status");
    // R36 #3: "all" must be explicit now - a bare URL means Active.
    params.set("status", key);
    const qs = params.toString();
    return `/admin/inventory${qs ? `?${qs}` : ""}`;
  };
  // SLICE 77: name the vendor being filtered so the banner reads plainly.
  const vendorFilterName = vendorId
    ? lots.find((l) => l.vendor_id === vendorId)?.vendor_name ?? "this vendor"
    : null;
  const gaps = inventoryGapInsights(stats);

  // Rule 8: the store's business day (Pacific), the same clock the stats and
  // the intel command center use — a UTC slice flips "expired" at 5pm.
  const today = pacificToday();

  // S28: the Issues tab. Every row is computed from what this page already
  // read (lot stats, the sellability report, the intel command center), so a
  // row disappears as soon as its cause is fixed — never because a banner
  // was dismissed.
  const taxSettings = await taxSettingsPromise;
  const cultiveraManifestIds = await cultiveraManifestsPromise;
  const intelIssues = buildIntelIssues(intel.center, {
    today,
    lots: intel.lots,
    medicalEndorsement: taxSettings.medicalEndorsement,
    canPlanCount: can(staffSession.profile.role, "inventory.audit"),
  });
  // Phase 0.4 (G-31 req. 4): any cannabis lot whose effective website category
  // is non-cannabis is a blocking Issue (it changes tax and purchase limits).
  const cannabisLineIssue = buildCannabisLineIssue(categorized.lots);
  const [recallPlan, openRecallEvents, openOrders, recalledKeys] = await recallPromise;
  const recallOrdersIssue = openOrdersIssue(ordersHoldingRecalled(openOrders, recalledKeys));
  const unlinkedIssue = unlinkedStockIssue(await unlinkedPromise);
  const issues = sortIssues([
    ...(cannabisLineIssue ? [cannabisLineIssue] : []),
    ...recallEventIssues(openRecallEvents, new Date().toISOString(), today),
    ...(recallOrdersIssue ? [recallOrdersIssue] : []),
    ...(unlinkedIssue ? [unlinkedIssue] : []),
    ...recallPlanIssues(recallPlan, today),
    ...intelIssues,
    ...buildInventoryIssues({
      receivedDateFlag,
      receivedMissingWithStock: stats.missingReceivedDateWithStock,
      gaps,
      blockedByCause: sellability.summary ? sellability.summary.byCode : null,
      restorableCount: sellability.restorable.length,
      intelExpiredRows: countExpiredLotRows(intelIssues),
    }),
  ]);
  const issueSummary = summarizeIssues(issues);
  const tabs = INVENTORY_PAGE_TABS.map((t) => (t.key === "issues" ? { ...t, ...issuesTabBadge(issueSummary) } : t));
  const activeTab = resolveTab(INVENTORY_PAGE_TABS, { tab: sp.tab, restored: sp.restored, restoreError: sp.restoreError }, "lots");
  // Tabs carry the WHOLE filter state (repeated keys included) — the same
  // doctrine as filterParams() — but not paging or one-shot results.
  const tabCarry = paramsFrom(sp as RawParams).toString();
  const TAB_CARRY_DROP = ["page", "restored", "restoreError", "bulkDone", "bulkFailed", "bulkError"] as const;
  const issuesTabHref = tabHrefCarry(INVENTORY_PAGE_BASE, "issues", tabCarry, TAB_CARRY_DROP);

  return (
    <div>
      <AdminPageHeader
        title="Inventory"
        subtitle="Every lot tied to its vendor, brand, COA, and manifest — the traceability backbone most WA retailers don't have. Compliance reports are built on top of this real data, never re-entered."
        breadcrumbs={<Breadcrumbs items={[{ label: "Inventory" }]} />}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* VB S3: tick products into the right brand, per vendor ("a page that you access from main inventory page"). */}
            <Button href="/admin/inventory/brands" variant="neutral" size="sm" data-testid="inventory-brands-button">
              Vendors & brands
            </Button>
            {/* register-sell-everything-fix-later: lots the register sells anyway, to fix properly. */}
            <Button href="/admin/inventory/fix-later" variant="neutral" size="sm" data-testid="inventory-fix-later-button">
              Fix later
            </Button>
            {/* register-scan-fixes A/B: every register scan (failed, duplicate barcodes, all). */}
            <Button href="/admin/inventory/scans" variant="neutral" size="sm" data-testid="inventory-scans-button">
              Register scans
            </Button>
            {/* R34: owner expiration rules (best-by dates for lots with no manufacturer date). */}
            <Button href="/admin/inventory/expiration-rules" variant="neutral" size="sm">
              Expiration rules
            </Button>
            {/* R49 S5: owner product tags (New / Staff Pick ...) shown on menu cards + the Tags filter. */}
            <Button href="/admin/inventory/tags" variant="neutral" size="sm" data-testid="inventory-tags-button">
              Tags
            </Button>
            {/* R36: the Washington testing labs + the hosts lab certificates are read from. */}
            <Button href="/admin/inventory/labs" variant="neutral" size="sm" data-testid="inventory-testing-labs-button">
              Testing labs
            </Button>
            <Button href="/admin/inventory/intake" variant="save" size="sm">
              + Import vendor JSON
            </Button>
          </div>
        }
        help={
          <HelpPanel
            id="inventory"
            title="How inventory lots work"
            steps={[
              "Each received batch becomes a lot, linked to its vendor, brand, and COA (lab result).",
              "Lots carry an expiry date and a lifecycle status (active, quarantine, recalled, etc.).",
              "Use adjustments to record shrink, damage, samples, destructions, and cycle-counts.",
              "Vendor JSON intake (next slice) drafts lots + COAs for you to review and accept.",
            ]}
          >
            <p>
              The Issues tab lists recalls, expired and undated stock, lots the register cannot sell and
              crossed compliance limits — each with the one button that fixes it. The Insights tab holds
              months of supply, shrink, ABC and aging.
            </p>
            <SopSheetLink slug="publish" />
          </HelpPanel>
        }
      />

      <div className="space-y-6 px-5 py-6 sm:px-8">
        <div>
          <BackLink
            fallback="/admin/catalog"
            back={back}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--admin-text-muted)] hover:text-[var(--admin-accent)]"
          >
            ← Back to Product Intake Hub
          </BackLink>
        </div>
        {/* SLICE 76: Inventory is its own journey stage now (between Master and Pay). */}
        <CatalogStageStrip current="inventory" />

        {/* VB S6 (owner R1/R4): products the register can sell with no brand.
            A warning, never a block; one click into the fixer. */}
        {missingBrands.missing > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-4 py-3 text-sm text-[var(--admin-gold)]"
            data-testid="inventory-missing-brand-warning"
          >
            <span>
              {missingBrands.missing} on-hand {missingBrands.missing === 1 ? "lot has" : "lots have"} no brand, so shop cards show the vendor name instead.
              {missingBrands.noVendor > 0 ? ` ${missingBrands.noVendor} on-hand ${missingBrands.noVendor === 1 ? "lot has" : "lots have"} no vendor (owner fix).` : ""}
            </span>
            <span className="flex flex-wrap gap-2">
              {missingBrands.topVendorId && (
                <Button href={fixerHref({ vendorId: missingBrands.topVendorId })} variant="neutral" size="sm">
                  Start with the worst vendor ({missingBrands.topVendorCount})
                </Button>
              )}
              <Button href="/admin/inventory/brands" variant="save" size="sm">Fix brands</Button>
            </span>
          </div>
        )}

        {/* Top KPI band */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total lots" value={stats.total} accent="muted" />
          <StatCard label="Active lots" value={stats.active} accent="green" />
          {/*
            SLICE 7 — an honest on-hand total. Lots with no unit cost on file
            contribute 0 to this figure (store.ts skips them), so the number was
            understated by an unknown amount with nothing on screen to say so.
            That is the remaining half of the owner's original "wrong on-hand
            cost" report; the other half was the 1,000-row truncation.
          */}
          <StatCard
            label="On-hand cost"
            value={fmtMoney(stats.onHandCostMinor)}
            hint={
              describeCostIncompleteness(stats.costSkippedUnknown) ?? "On-hand qty × unit cost"
            }
            accent={stats.costSkippedUnknown > 0 ? "orange" : "gold"}
          />
          {/*
            SLICE 7 — `missingExpiry` joins this tile. Before this slice a lot
            with NO expiry date was counted by nothing: the stats loop read
            `if (r.expires_on)`, so an unknown expiry fell through both the
            expired and expiring-soon branches and never reached this number.
            Unknown is raised, never treated as fine (the SLICE 2 doctrine).
          */}
          <StatCard
            label="Needs attention"
            value={
              stats.recalled +
              stats.quarantine +
              stats.expired +
              stats.expiringSoon +
              stats.missingCoa +
              stats.missingExpiry
            }
            hint="Recalls, expiry, quarantine, missing COA"
            accent={
              stats.recalled +
                stats.quarantine +
                stats.expired +
                stats.missingCoa +
                stats.missingExpiry >
              0
                ? "orange"
                : "muted"
            }
          />
        </div>

        {/* SLICE 18 — the result of a restore, said plainly. `restored` is a
            success, `restoreError` is the honest refusal (no stock, recall
            hold, hidden card). Both come straight from the server action and
            show on whichever tab is active (S28: the action lands on Issues). */}
        {typeof sp.restored === "string" && sp.restored && (
          <p className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-accent)]/40 bg-[var(--admin-accent)]/10 px-4 py-3 text-sm text-[var(--admin-text)]">
            {sp.restored}
          </p>
        )}
        {typeof sp.restoreError === "string" && sp.restoreError && (
          <p
            role="alert"
            className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-orange)]/40 bg-[var(--admin-orange)]/10 px-4 py-3 text-sm text-[var(--admin-text)]"
          >
            {sp.restoreError}
          </p>
        )}

        {/* S28: Lots | Issues | Insights. Filters survive a tab switch. */}
        <PageTabs
          base={INVENTORY_PAGE_BASE}
          tabs={tabs}
          active={activeTab}
          ariaLabel="Inventory views"
          carry={tabCarry}
          carryDrop={TAB_CARRY_DROP}
        />

        {activeTab === "issues" && (
          <div className="space-y-6">
            {/*
              SLICE 2 — THE RECEIVED-DATE FLAG (owner-mandated) is now an
              Issues row ("Received dates missing" → Show these lots), blocking
              while any undated lot still holds stock. NULL is never quietly
              filled in (standing rule 3); the row stays until the dates exist.
              Expiry window for the "expiring soon" row: EXPIRING_SOON_DAYS.
            */}
            <IssuesList
              issues={issues}
              emptyText={`Nothing needs attention. No recalls, expired or undated stock, no blocked lots, and no crossed compliance limits (expiry window: ${EXPIRING_SOON_DAYS} days).`}
            />

            {/* SLICE 16 — lots with real stock that the register still cannot
                sell, each with the one action that fixes it. Silent when clean. */}
            <RegisterSellabilityBanner
              summary={sellability.summary}
              blocked={sellability.blocked}
            />

            {/* SLICE 18 — the undo the register's "86" button never had. Silent
                unless something is flagged unavailable while stock sits behind it. */}
            <RestoreToSalePanel restorable={sellability.restorable} />
          </div>
        )}

        {/* Task L — professional inventory intelligence (ABC, FEFO, aging,
            months-of-supply vs the WAC 4-month ceiling, shrink telemetry).
            S28 (D-R2-7): the whole panel lives on Insights; a crossed
            threshold is ALSO an Issues row with its fix link. */}
        {activeTab === "insights" && <InventoryIntelPanel center={intel.center} sellFirst={intel.sellFirst} />}

        {activeTab === "lots" && (
          <>
        {/* S28 (D-R2-2): at most ONE line, only when something blocks. */}
        <IssuesSummaryLine summary={issueSummary} href={issuesTabHref} />

        {/* SLICE 77: vendors ⇄ inventory cross-link banner. When the list is
            filtered to one vendor's lots, say so in plain English and offer a
            one-click way back to everything (or over to the vendor's page). */}
        {vendorId && (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--admin-radius-lg)] border border-[var(--admin-accent)]/30 bg-[var(--admin-accent)]/10 px-4 py-3 text-sm">
            <span className="text-[var(--admin-text)]">
              Showing only lots from <strong>{vendorFilterName}</strong>.
            </span>
            <Link
              href={`/admin/vendors/${vendorId}`}
              className="font-semibold text-[var(--admin-accent)] hover:underline"
            >
              Open vendor page →
            </Link>
            <Link
              href="/admin/inventory?status=all"
              className="font-semibold text-[var(--admin-text-muted)] hover:text-[var(--admin-accent)]"
            >
              ✕ Clear filter (show all lots)
            </Link>
          </div>
        )}

        {/* Filters (SLICE 26: full control — status tabs, search, COA /
            sample / medical tri-states, expiry window, and sort, all
            URL-driven and combinable). */}
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_TABS.map((t) => {
            const isActive = activeStatus === t.key;
            const isLeaflyTab = t.key === LEAFLY_STATUS_TAB;
            return (
              <Link
                key={t.key}
                href={statusHref(t.key)}
                title={isLeaflyTab ? `${leafly.title} Lists every lot with the LEAFLY badge.` : undefined}
                data-testid={isLeaflyTab ? "inventory-leafly-tab" : undefined}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  isActive
                    ? isLeaflyTab
                      ? "bg-[var(--admin-purple)] text-black"
                      : "bg-[var(--admin-accent)] text-black"
                    : "bg-white/5 text-[var(--admin-text-muted)] hover:bg-white/10"
                }`}
              >
                {t.label}
                {isLeaflyTab && <span className="ml-1 tabular-nums opacity-80">({leaflyLotCount})</span>}
              </Link>
            );
          })}
        </div>

        {/*
          SLICE 13 — the filter panel replaces the old five-control strip.

          The owner asked to "refine my inventory list in every way
          imaginable": twelve multi-select facets built from the real data with
          live counts, ten tri-state flag filters, five numeric ranges, two
          date ranges, and removable chips for whatever is engaged. Every
          control is a link or a GET field, so the URL stays the single source
          of truth and a filtered view can still be bookmarked or shared.
        */}
        <InventoryFilterPanel
          raw={sp as RawParams}
          state={view.filters}
          allLots={view.facetSource}
          activeCount={view.activeFilterCount}
          open={view.activeFilterCount > 0}
        />

        {/*
          SLICE 8 — BULK FILL MODE.

          Entered explicitly from the button below (Basis Design System: a bulk
          edit "mode" triggered from a button above the table), so the normal
          browsing view stays uncluttered. Pairs with the SLICE 7 gap worklists:
          filter to "Missing expiry", enter bulk fill, and complete them all in
          one reviewed pass.
        */}
        {bulkMode ? (
          <BulkFillPanel
            visibleLotIds={lots.map((l) => l.id)}
            returnQs={filterParams().toString()}
            field={sp.bulkField}
            value={sp.bulkValue}
            previewCount={sp.bulkPreview}
            skippedCount={sp.bulkSkipped}
            previewIds={sp.bulkIds}
            doneCount={sp.bulkDone}
            failedCount={sp.bulkFailed}
            error={sp.bulkError}
          />
        ) : (
          lots.length > 0 && (
            <div className="mb-4 flex justify-end">
              <Link
                href={bulkEnterHref}
                className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] px-3 py-2 text-xs font-semibold text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
              >
                Bulk fill missing fields…
              </Link>
            </div>
          )
        )}

        {/*
          SLICE 13 — the "did you mean" disclosure.

          The owner asked for a search that shows its "best guess rather than
          showing me nothing". It does — but a guess must SAY it is a guess.
          This banner appears only when the exact-match pass found nothing and
          the typo-tolerant pass had to rescue the search, so the owner always
          knows whether they are looking at what they asked for or at what the
          system thinks they meant.
        */}
        {view.didYouMean && (
          <div className="rounded-[var(--admin-radius)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] px-4 py-2.5 text-xs text-[var(--admin-gold)]">
            No exact match for <span className="font-semibold">{sp.q}</span>. Showing the closest
            matches instead.
          </div>
        )}

        {/* R38 S2-S4: views, columns, density and export, then the numbered
            pager (top). GW-033's exact result count lives in the pager. */}
        <div id="inventory-table-top" className="scroll-mt-4" />
        <InventoryTableToolbar
          raw={sp as RawParams}
          view={columnView}
          density={compact ? "compact" : "comfortable"}
          matchedCount={total}
          pageCount={lots.length}
          allCount={joinedLots.length}
        />
        <InventoryTablePager window={win} total={total} raw={sp as RawParams} pageSize={pageChoice} position="top" topAnchorId="inventory-table-top" />

        {stats.total === 0 && (
          <EmptyState
            icon="📦"
            title="No inventory lots yet"
            description="Lots will appear here once you import a vendor JSON manifest (next slice) or add one manually."
          />
        )}

        {/* R32 (T-328): the onboarding columns are only as good as the read
            behind them. A failed or truncated read is said out loud rather
            than shown as blanks that look like "never onboarded". */}
        {!onboardingIndex.complete && (
          <div
            data-testid="inventory-onboarding-incomplete"
            className="rounded-[var(--admin-radius)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] px-4 py-2.5 text-xs text-[var(--admin-gold)]"
          >
            The onboarding columns (price, margin, onboarded, and onboarding website-category picks) could not be fully loaded,
            so some lots may show &ldquo;&mdash;&rdquo; even though they were onboarded. Reload the page to try again.
          </div>
        )}

        {!livePrices.complete && (
          <div
            data-testid="inventory-live-price-incomplete"
            className="rounded-[var(--admin-radius)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] px-4 py-2.5 text-xs text-[var(--admin-gold)]"
          >
            The live menu prices could not be fully loaded, so the Price, Margin and Ext. retail columns show the
            onboarding price (or &ldquo;&mdash;&rdquo;) instead of the price on each lot&apos;s page. Reload the page to try again.
          </div>
        )}

        {!categorized.complete && (
          <div
            data-testid="inventory-website-category-incomplete"
            className="rounded-[var(--admin-radius)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] px-4 py-2.5 text-xs text-[var(--admin-gold)]"
          >
            The website categories could not be fully resolved, so some lots may show &ldquo;Unmapped&rdquo; or an
            onboarding pick instead of their live-menu category. Reload the page to try again.
          </div>
        )}

        {lots.length > 0 && (
          /* R32: 22 columns — scroll sideways inside the card instead of
             clipping the right-hand columns off the screen.
             R38 S2: up to 39 columns. The inner frame scrolls BOTH ways so the
             header row stays pinned while scrolling down and the Product / lot
             column stays pinned while scrolling right (enterprise data-grid
             convention: sticky header + frozen first column). */
          <div className="overflow-x-auto rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)]">
            <div className="max-h-[78vh] overflow-auto" data-table-scroll data-testid="inventory-table-scroll">
            <table className="w-full text-sm" data-testid="inventory-table">
              <thead className="sticky top-0 z-20 bg-[var(--admin-surface-2)] text-left text-xs uppercase tracking-wide text-[var(--admin-text-faint)] shadow-[0_1px_0_var(--admin-border)]">
                {/* SLICE 50 (owner request): Received / Type / Size / Sold / Strain columns
                    added beside the existing ones. Received = the lot's true arrival date
                    (import backdates created_at to the POS Received date); Sold = received
                    minus on hand, never negative. All values come straight from the lot row
                    via the pure lot-table-core helpers — nothing invented. */}
                {/* SLICE 13: every header is now a link that sorts the list.
                    Click once for the sensible direction (names A→Z, dates
                    newest-first, numbers highest-first), again to reverse,
                    again to turn the sort off.
                    R38 S2: the order and the set come from the column registry
                    (inventory-table-core); `show(id)` honours the chosen view. */}
                <tr>
                  <SortableHeader columnKey="product" label="Product / lot" raw={sp as RawParams} className="sticky left-0 z-30 min-w-[15rem] bg-[var(--admin-surface-2)]" />
                  {show("ids") && <SortableHeader columnKey="lotcode" label="IDs" raw={sp as RawParams} />}
                  {show("vendor") && <SortableHeader columnKey="vendor" label="Vendor · brand" raw={sp as RawParams} />}
                  {show("type") && <SortableHeader columnKey="type" label="Type" raw={sp as RawParams} />}
                  {show("strain") && <SortableHeader columnKey="strain" label="Strain" raw={sp as RawParams} />}
                  {/* SLICE 54: strain TYPE from its own column (migration 0138, Rule 1.4). */}
                  {show("strainType") && <SortableHeader columnKey="strainType" label="Strain Type" raw={sp as RawParams} />}
                  {show("size") && <SortableHeader columnKey="size" label="Size" raw={sp as RawParams} />}
                  {show("pack") && <th className="px-4 py-3 text-left">Pack facts</th>}
                  {show("coa") && <SortableHeader columnKey="coa" label="COA" raw={sp as RawParams} align="center" />}
                  {show("thc") && <SortableHeader columnKey="thc" label="THC" raw={sp as RawParams} align="right" />}
                  {/* R15a: CBD / CBN / CBC beside THC. COA first, else the Cultivera export. */}
                  {show("cbd") && <SortableHeader columnKey="cbd" label="CBD" raw={sp as RawParams} align="right" />}
                  {/* R74 S24: THCA / CBDA, as on the lot page (COA, else Cultivera export). */}
                  {show("acids") && <SortableHeader columnKey="thca" label="THCA · CBDA" raw={sp as RawParams} align="right" />}
                  {/* R29: CBG joins CBN / CBC (verified package mg, minor_cannabinoids_json). */}
                  {show("cbg") && <SortableHeader columnKey="cbg" label="CBG" raw={sp as RawParams} align="right" />}
                  {show("cbn") && <SortableHeader columnKey="cbn" label="CBN" raw={sp as RawParams} align="right" />}
                  {show("cbc") && <SortableHeader columnKey="cbc" label="CBC" raw={sp as RawParams} align="right" />}
                  {show("lab") && <SortableHeader columnKey="lab" label="Lab" raw={sp as RawParams} />}
                  {show("coaexp") && <SortableHeader columnKey="coaexp" label="COA expiry" raw={sp as RawParams} />}
                  {show("received") && <SortableHeader columnKey="received" label="Received" raw={sp as RawParams} />}
                  {show("age") && <SortableHeader columnKey="age" label="Age" raw={sp as RawParams} align="right" />}
                  {show("onhand") && <SortableHeader columnKey="onhand" label="On hand" raw={sp as RawParams} align="right" />}
                  {show("sold") && <SortableHeader columnKey="sold" label="Sold" raw={sp as RawParams} align="right" />}
                  {show("sellthrough") && <SortableHeader columnKey="sellthrough" label="Sell-through" raw={sp as RawParams} align="right" />}
                  {show("velocity") && <SortableHeader columnKey="velocity" label="Velocity" raw={sp as RawParams} align="right" />}
                  {show("supply") && <SortableHeader columnKey="supply" label="Days of supply" raw={sp as RawParams} align="right" />}
                  {show("abc") && <SortableHeader columnKey="abc" label="ABC" raw={sp as RawParams} align="center" />}
                  {show("counted") && <SortableHeader columnKey="counted" label="Last counted" raw={sp as RawParams} />}
                  {/* R32 (T-328): what onboarding decided + the money it implies.
                      Unit cost = the lot's cost; Price = the APPROVED onboarding
                      shelf price (tax-inclusive); Margin = pre-tax margin on it. */}
                  {show("cost") && <SortableHeader columnKey="cost" label="Unit cost" raw={sp as RawParams} align="right" />}
                  {show("extcost") && <SortableHeader columnKey="extcost" label="Ext. cost" raw={sp as RawParams} align="right" />}
                  {show("price") && <SortableHeader columnKey="price" label="Price" raw={sp as RawParams} align="right" />}
                  {show("margin") && <SortableHeader columnKey="margin" label="Margin" raw={sp as RawParams} align="right" />}
                  {show("extretail") && <SortableHeader columnKey="extretail" label="Ext. retail" raw={sp as RawParams} align="right" />}
                  {show("shelf") && <SortableHeader columnKey="shelf" label="Website category" raw={sp as RawParams} />}
                  {show("onboarded") && <SortableHeader columnKey="onboarded" label="Onboarded" raw={sp as RawParams} />}
                  {show("menu") && <SortableHeader columnKey="menu" label="On menu" raw={sp as RawParams} align="center" />}
                  {show("expires") && <SortableHeader columnKey="expires" label="Expires" raw={sp as RawParams} />}
                  {show("compliance") && <th className="px-4 py-3 text-left">Compliance</th>}
                  {show("disposition") && <th className="px-4 py-3 text-left">Disposition</th>}
                  {show("notes") && <th className="px-4 py-3 text-left">Notes</th>}
                  {show("updated") && <SortableHeader columnKey="updated" label="Updated" raw={sp as RawParams} />}
                  {show("status") && <SortableHeader columnKey="status" label="Status" raw={sp as RawParams} align="center" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--admin-border)] tabular-nums">
                {lots.map((l) => {
                  const expired = l.expires_on != null && l.expires_on < today;
                  // R38: the extra 0138/0191/0215/0059 fields are on the row
                  // (select("*")) but not on LotWithDetail's declared type.
                  const t = l as unknown as TableLot;
                  const m = l.inv_metrics;
                  const td = `${compact ? "px-3 py-1.5" : "px-4 py-3"} align-top`;
                  const sub = "text-[11px] text-[var(--admin-text-faint)]";
                  const manifestHref = lotManifestHref(t.manifest_id);
                  return (
                    <tr
                      key={l.id}
                      className="group bg-[var(--admin-surface)] transition hover:bg-[var(--admin-surface-hover)]"
                    >
                      <td className={`${td} sticky left-0 z-10 bg-[var(--admin-surface)] group-hover:bg-[var(--admin-surface-hover)]`}>
                        <Link
                          href={`/admin/inventory/${l.id}`}
                          className="font-medium text-[var(--admin-text)] hover:text-[var(--admin-accent)]"
                        >
                          {l.product_name ?? "(unnamed lot)"}
                        </Link>
                        <div className="text-xs text-[var(--admin-text-faint)]">
                          {l.lot_code ?? "no lot code"}
                          {!l.pos_product_key && (
                            <span className="ml-2 text-[var(--admin-orange)]">· unlinked</span>
                          )}
                          {/* R50 S3d: always-visible column, so the flag shows in every view. */}
                          {lotFlaggedCultivera(l, cultiveraManifestIds) && (
                            <span className="ml-2 align-middle">
                              <CultiveraBadge />
                            </span>
                          )}
                        </div>
                        {/* R32: one click to the product's identity (KB) and to the
                            onboarding decision that put it on the menu. */}
                        {(l.onboarding.kbHref || l.onboarding.draftHref) && (
                          <div className="mt-0.5 flex gap-2 text-[11px]" data-testid="inventory-identity-links">
                            {l.onboarding.kbHref && (
                              <Link href={l.onboarding.kbHref} className="text-[var(--admin-accent)] hover:underline">
                                KB product
                              </Link>
                            )}
                            {l.onboarding.draftHref && (
                              <Link href={l.onboarding.draftHref} className="text-[var(--admin-accent)] hover:underline">
                                Onboarding
                              </Link>
                            )}
                          </div>
                        )}
                      </td>
                      {show("ids") && (
                        <td className={`${td} text-xs text-[var(--admin-text-muted)]`} data-testid="inventory-ids">
                          <div title="POS product key">{l.pos_product_key ?? "\u2014"}</div>
                          {t.ccrs_inventory_external_id && <div className={sub} title="CCRS inventory ID">CCRS {t.ccrs_inventory_external_id}</div>}
                          {manifestHref && (
                            <Link href={manifestHref} className="text-[11px] text-[var(--admin-accent)] hover:underline">
                              Manifest
                            </Link>
                          )}
                        </td>
                      )}
                      {show("vendor") && (
                        <td className={`${td} text-[var(--admin-text-muted)]`}>
                          {l.vendor_name ?? l.vendor_id ?? "—"}
                          {l.brand_name && (
                            <span className="text-[var(--admin-text-faint)]"> · {l.brand_name}</span>
                          )}
                        </td>
                      )}
                      {show("type") && (
                        <td className={`${td} text-[var(--admin-text-muted)]`}>
                          {lotTypeLabel(l)}
                          {/* R32: name where an onboarding type came from — only when it is the one shown. */}
                          {l.onboarding.houseTypeBasis && lotTypeLabel(l) === l.onboarding.houseType && (
                            <div className="text-[11px] text-[var(--admin-text-faint)]" data-testid="inventory-type-basis">
                              {l.onboarding.houseTypeBasis}
                            </div>
                          )}
                        </td>
                      )}
                      {show("strain") && <td className={`${td} text-[var(--admin-text-muted)]`}>{lotStrainLabel(l)}</td>}
                      {show("strainType") && (
                        <td className={`${td} text-[var(--admin-text-muted)]`}>
                          {lotStrainTypeLabel(l)}
                          {/* R32: where the strain type came from (manifest, your pick,
                              strain library, remembered, onboarding …). */}
                          {l.onboarding.strainTypeBasis && (
                            <div className="text-[11px] text-[var(--admin-text-faint)]" data-testid="inventory-strain-type-basis">
                              {l.onboarding.strainTypeBasis}
                            </div>
                          )}
                        </td>
                      )}
                      {show("size") && <td className={`${td} whitespace-nowrap text-[var(--admin-text-muted)]`}>{lotSizeLabel(l)}</td>}
                      {show("pack") && (
                        <td className={`${td} whitespace-nowrap text-xs text-[var(--admin-text-muted)]`} data-testid="inventory-pack-facts">
                          {packFactLines(t).length > 0 ? packFactLines(t).map((line) => <div key={line}>{line}</div>) : "\u2014"}
                        </td>
                      )}
                      {show("coa") && (
                        <td className={`${td} text-center`}>
                          {l.lab ? "✅" : <span className="text-[var(--admin-orange)]">—</span>}
                        </td>
                      )}
                      {show("thc") && (
                        <td className={`${td} text-right text-[var(--admin-text-muted)]`}>
                          {/* SLICE 61: mg-dosed types (edibles/drinks/topicals/tinctures) show mg, not "%". */}
                          {/* R15a: COA figure when on file, else the Cultivera export's (0241). */}
                          <span title={lotPotencySource(l) === "pos" ? "From the Cultivera export (not a COA)" : lotPotencySource(l) === "coa" ? "From the COA" : lotPotencySource(l) === "package" ? "Verified package total" : undefined}>
                            {lotPotencyLabel(lotThcValue(l), l)}
                          </span>
                        </td>
                      )}
                      {show("cbd") && <td className={`${td} text-right text-[var(--admin-text-muted)]`}>{lotPotencyLabel(lotCbdValue(l), l)}</td>}
                      {show("acids") && (() => {
                        const acids = lotAcidFigures(t);
                        const fmt = (v: number | null) => (v == null ? "\u2014" : acids.source === "coa" ? `${v}%` : lotPotencyLabel(v, l));
                        return (
                          <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`} data-testid="inventory-acids">
                            <div title="THCA">{fmt(acids.thca)}</div>
                            <div className={sub} title="CBDA">{fmt(acids.cbda)}</div>
                            {acids.source && <div className={sub}>{acids.source === "coa" ? "COA" : "Cultivera export"}</div>}
                          </td>
                        );
                      })()}
                      {show("cbg") && (
                        <td className={`${td} text-right text-[var(--admin-text-muted)]`}>
                          {lotMinorValue(l, "cbg") == null ? "\u2014" : `${lotMinorValue(l, "cbg")} mg`}
                        </td>
                      )}
                      {show("cbn") && (
                        <td className={`${td} text-right text-[var(--admin-text-muted)]`}>
                          {lotMinorValue(l, "cbn") == null ? "\u2014" : `${lotMinorValue(l, "cbn")} mg`}
                        </td>
                      )}
                      {show("cbc") && (
                        <td className={`${td} text-right text-[var(--admin-text-muted)]`}>
                          {lotMinorValue(l, "cbc") == null ? "\u2014" : `${lotMinorValue(l, "cbc")} mg`}
                        </td>
                      )}
                      {show("lab") && (
                        <td className={`${td} text-xs text-[var(--admin-text-muted)]`} data-testid="inventory-lab">
                          {l.lab ? (
                            <>
                              <div>{l.lab.lab_name ?? "Lab not named"}</div>
                              <div className={sub}>
                                {l.lab.tested_on ? `tested ${l.lab.tested_on.slice(0, 10)}` : "test date \u2014"}
                                {l.lab.total_cannabinoids_pct != null && ` · total ${l.lab.total_cannabinoids_pct}%`}
                              </div>
                              {l.lab.passed != null && (
                                <div className={l.lab.passed ? sub : "text-[11px] font-semibold text-[var(--admin-danger)]"}>
                                  {l.lab.passed ? "PASS" : "FAIL"}
                                </div>
                              )}
                            </>
                          ) : (
                            "\u2014"
                          )}
                        </td>
                      )}
                      {show("coaexp") && (
                        <td className={`${td} whitespace-nowrap text-xs text-[var(--admin-text-muted)]`} data-testid="inventory-coa-expiry">
                          {l.lab?.coa_expire_date ? (
                            <span className={m.coaDaysToExpiry != null && m.coaDaysToExpiry < 0 ? "font-semibold text-[var(--admin-danger)]" : ""}>
                              {l.lab.coa_expire_date.slice(0, 10)}
                            </span>
                          ) : (
                            "\u2014"
                          )}
                          {m.coaDaysToExpiry != null && (
                            <div className={sub}>{m.coaDaysToExpiry < 0 ? `expired ${-m.coaDaysToExpiry} d ago` : `${m.coaDaysToExpiry} d left`}</div>
                          )}
                          {l.lab?.coa_storage_path ? (
                            <a href={`/admin/inventory/coa/${l.lab.id}`} target="_blank" rel="noopener noreferrer" className="text-[11px] text-[var(--admin-accent)] hover:underline">
                              COA PDF (archived)
                            </a>
                          ) : l.lab?.coa_url ? (
                            <a href={l.lab.coa_url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-[var(--admin-accent)] hover:underline">
                              COA PDF (lab)
                            </a>
                          ) : null}
                        </td>
                      )}
                      {show("received") && (
                        <td className={`${td} whitespace-nowrap text-[var(--admin-text-muted)]`}>
                          {lotReceivedDate(l)}
                          {l.received_on_source && <div className={sub}>{receivedOnSourceLabel(l.received_on_source)}</div>}
                        </td>
                      )}
                      {show("age") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`} data-testid="inventory-age">
                          {m.ageDays == null ? "\u2014" : `${m.ageDays} d`}
                          {m.agingBucket && (
                            <div className={m.agingBucket === "90+" ? "text-[11px] font-semibold text-[var(--admin-orange)]" : sub}>{m.agingBucket} days</div>
                          )}
                        </td>
                      )}
                      {show("onhand") && (
                        <td className={`${td} whitespace-nowrap text-right font-medium text-[var(--admin-text)]`}>
                          {fmtQty(l.on_hand_qty, l.unit)}
                          {l.is_sample && (
                            <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--admin-text-faint)]">
                              sample
                            </span>
                          )}
                        </td>
                      )}
                      {show("sold") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`}>
                          {fmtQty(lotSoldQty(l), l.unit)}
                          <div className={sub}>of {fmtQty(l.received_qty, l.unit)}</div>
                        </td>
                      )}
                      {show("sellthrough") && (
                        <td className={`${td} text-right text-[var(--admin-text-muted)]`} data-testid="inventory-sell-through">
                          {m.sellThroughPct == null ? "\u2014" : `${m.sellThroughPct}%`}
                          {m.sellThroughPct != null && (
                            <div className="ml-auto mt-1 h-1 w-16 rounded bg-white/10" aria-hidden="true">
                              <div className="h-1 rounded bg-[var(--admin-accent)]" style={{ width: `${Math.min(100, Math.max(0, m.sellThroughPct))}%` }} />
                            </div>
                          )}
                        </td>
                      )}
                      {show("velocity") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`} title="Units sold per day since received (7-day minimum age)">
                          {m.velocityPerDay == null ? "\u2014" : `${m.velocityPerDay}/day`}
                        </td>
                      )}
                      {show("supply") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`} title="On hand ÷ velocity">
                          {m.daysOfSupply == null ? "\u2014" : `${m.daysOfSupply} d`}
                        </td>
                      )}
                      {show("abc") && (
                        <td className={`${td} text-center`} title="ABC class by on-hand value among active lots (A = top 80%)">
                          {m.abc ? (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--admin-text)]">{m.abc}</span>
                          ) : (
                            <span className="text-[var(--admin-text-faint)]">{"\u2014"}</span>
                          )}
                        </td>
                      )}
                      {show("counted") && (
                        <td className={`${td} whitespace-nowrap text-xs text-[var(--admin-text-muted)]`}>
                          {t.last_counted_at ? t.last_counted_at.slice(0, 10) : "never"}
                          {(t.count_times_total ?? 0) > 0 && <div className={sub}>{t.count_times_total}× counted</div>}
                        </td>
                      )}
                      {show("cost") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`}>
                          {fmtLotMoney(l.unit_cost_minor_units)}
                          {costSourceLabel(t.unit_cost_source) && <div className={sub}>{costSourceLabel(t.unit_cost_source)}</div>}
                        </td>
                      )}
                      {show("extcost") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`} title="On hand × unit cost">
                          {m.extCostMinor == null ? "\u2014" : fmtMoney(m.extCostMinor)}
                        </td>
                      )}
                      {show("price") && (
                        <td
                          className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`}
                          data-testid="inventory-price"
                          title={l.shelf_price_source === "menu" ? "Live menu price of this lot's variant, tax included (same as the lot page)" : l.shelf_price_source === "onboarding" ? "Shelf price approved at Product Onboarding (tax included)" : undefined}
                        >
                          {fmtLotMoney(l.shelf_price_minor)}
                          {shelfPriceSourceLabel({ source: l.shelf_price_source, ambiguous: l.shelf_price_ambiguous }) && (
                            <div className={sub} data-testid="inventory-price-source">
                              {shelfPriceSourceLabel({ source: l.shelf_price_source, ambiguous: l.shelf_price_ambiguous })}
                            </div>
                          )}
                          {l.shelf_floor_minor != null && <div className={sub}>floor {fmtLotMoney(l.shelf_floor_minor)}</div>}
                        </td>
                      )}
                      {show("margin") && (
                        <td
                          className={`${td} text-right ${l.shelf_margin_pct != null && l.shelf_margin_pct < 0 ? "font-semibold text-[var(--admin-danger)]" : "text-[var(--admin-text-muted)]"}`}
                          title={l.shelf_margin_pct != null ? "Pre-tax margin: (price before tax − unit cost) ÷ price before tax" : "Needs both a price and a unit cost"}
                        >
                          {fmtLotMargin(l.shelf_margin_pct)}
                        </td>
                      )}
                      {show("extretail") && (
                        <td className={`${td} whitespace-nowrap text-right text-[var(--admin-text-muted)]`} title="On hand × the price shown (tax included)">
                          {m.extRetailMinor == null ? "\u2014" : fmtMoney(m.extRetailMinor)}
                        </td>
                      )}
                      {show("shelf") && (
                        <td className={`${td} text-[var(--admin-text-muted)]`} title={l.website_category_info.sourceTitle} data-testid="inventory-website-category">
                          {l.website_category_info.unmapped ? (
                            <span className="font-semibold text-[var(--admin-orange)]">Unmapped</span>
                          ) : (
                            l.website_category ?? "\u2014"
                          )}
                          <div className="text-[11px] text-[var(--admin-text-faint)]" data-testid="inventory-website-category-source">
                            {l.website_category_info.sourceText}
                          </div>
                        </td>
                      )}
                      {show("onboarded") && <td className={`${td} whitespace-nowrap text-[var(--admin-text-muted)]`}>{l.onboarded_on ?? "\u2014"}</td>}
                      {show("menu") && (
                        <td className={`${td} text-center text-xs`} data-testid="inventory-on-menu" title="Has a card on the published menu">
                          {m.onMenu ? (
                            <span className="font-semibold text-[var(--admin-accent)]">Live</span>
                          ) : (
                            <span className="text-[var(--admin-text-faint)]">Not on menu</span>
                          )}
                        </td>
                      )}
                      {show("expires") && (
                        <td className={`${td} whitespace-nowrap text-[var(--admin-text-muted)]`}>
                          {l.expires_on ? (
                            <span className={expired ? "font-semibold text-[var(--admin-danger)]" : ""}>
                              {l.expires_on}
                              {expired && " (expired)"}
                            </span>
                          ) : (
                            "—"
                          )}
                          {m.daysToExpiry != null && m.daysToExpiry >= 0 && <div className={sub}>{m.daysToExpiry} d left</div>}
                          {expirySourceLabel(t.expires_on_source) && <div className={sub}>{expirySourceLabel(t.expires_on_source)}</div>}
                        </td>
                      )}
                      {show("compliance") && (
                        <td className={`${td} text-xs`} data-testid="inventory-compliance">
                          {complianceFlags(t).length > 0 ? (
                            <div className="flex max-w-[14rem] flex-wrap gap-1">
                              {complianceFlags(t).map((f) => (
                                <span key={f} className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--admin-text-muted)]">
                                  {f}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[var(--admin-text-faint)]">{"\u2014"}</span>
                          )}
                        </td>
                      )}
                      {show("disposition") && (
                        <td className={`${td} text-xs text-[var(--admin-text-muted)]`}>
                          {dispositionLabel(t.disposition) ?? "\u2014"}
                          {t.reject_reason && <div className={sub}>{t.reject_reason}</div>}
                        </td>
                      )}
                      {show("notes") && (
                        <td className={`${td} text-xs text-[var(--admin-text-muted)]`} title={l.notes ?? undefined}>
                          <div className="line-clamp-2 max-w-[16rem]">{l.notes ?? "\u2014"}</div>
                        </td>
                      )}
                      {show("updated") && (
                        <td className={`${td} whitespace-nowrap text-xs text-[var(--admin-text-muted)]`}>
                          {l.updated_at ? l.updated_at.slice(0, 10) : "\u2014"}
                          {l.created_at && <div className={sub}>created {l.created_at.slice(0, 10)}</div>}
                        </td>
                      )}
                      {show("status") && (
                      <td className={`${td} text-center`}>
                        <div className="flex flex-col items-center gap-1">
                          <StatusBadge status={l.status} />
                          {isLotOnLeafly(l.pos_product_key, leafly.keys) && <LeaflyBadge title={leafly.title} />}
                        </div>
                      </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {/* R38 S2: totals over EVERY matching lot (all pages), so the
                  footer answers "what is this filtered view worth", not just
                  this page. Units are never mixed into one number. */}
              <tfoot className="sticky bottom-0 z-20 bg-[var(--admin-surface-2)] text-xs text-[var(--admin-text)] shadow-[0_-1px_0_var(--admin-border)]" data-testid="inventory-totals">
                <tr>
                  {columnView.ids.map((id) => (
                    <td
                      key={id}
                      className={`${compact ? "px-3 py-1.5" : "px-4 py-2"} align-top tabular-nums ${id === "product" ? "sticky left-0 z-30 bg-[var(--admin-surface-2)] font-semibold" : "text-right"}`}
                    >
                      {id === "product" && (
                        <>
                          Totals · {totals.lots} lot{totals.lots === 1 ? "" : "s"}
                          <div className="font-normal text-[var(--admin-text-faint)]">{win.totalPages > 1 ? "across all pages" : "this view"}</div>
                        </>
                      )}
                      {id === "onhand" &&
                        Object.entries(totals.onHandByUnit)
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([u, q]) => <div key={u} className="whitespace-nowrap">{fmtQty(q, u)}</div>)}
                      {id === "extcost" && (
                        <>
                          <div className="whitespace-nowrap font-semibold">{fmtMoney(totals.extCostMinor)}</div>
                          {totals.extCostUnknown > 0 && <div className="text-[var(--admin-text-faint)]">{totals.extCostUnknown} without cost</div>}
                        </>
                      )}
                      {id === "extretail" && (
                        <>
                          <div className="whitespace-nowrap font-semibold">{fmtMoney(totals.extRetailMinor)}</div>
                          {totals.extRetailUnknown > 0 && <div className="text-[var(--admin-text-faint)]">{totals.extRetailUnknown} without price</div>}
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
            </div>
          </div>
        )}
        {/* R38 S3: the numbered pager again at the bottom, with Back to top. */}
        {lots.length > 0 && (
          <InventoryTablePager window={win} total={total} raw={sp as RawParams} pageSize={pageChoice} position="bottom" topAnchorId="inventory-table-top" />
        )}
        {lots.length === 0 && stats.total > 0 && (
          /*
            SLICE 13 — a dead end must offer a way out. The old message said
            only "No lots match your filter", which leaves the owner to work
            out which of twenty-odd knobs is responsible. Now it says how many
            are engaged and gives one click to clear them.
          */
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-5 text-center">
            <p className="text-sm text-[var(--admin-text-muted)]">
              {activeStatus === LEAFLY_STATUS_TAB && leafly.keys.size === 0
                ? "We have no record of sending any products to Leafly yet, so no lot carries the LEAFLY badge."
                : <>No lots match {view.activeFilterCount > 0 || sp.q ? "these filters" : "your filter"}.</>}
            </p>
            {(view.activeFilterCount > 0 || sp.q) && (
              <p className="mt-2 text-xs text-[var(--admin-text-faint)]">
                {view.activeFilterCount > 0 && (
                  <>
                    {view.activeFilterCount} filter
                    {view.activeFilterCount === 1 ? " is" : "s are"} active.{" "}
                  </>
                )}
                <Link
                  href={clearAllFiltersHref(sp as RawParams)}
                  className="text-[var(--admin-accent)] underline-offset-2 hover:underline"
                >
                  Clear everything
                </Link>{" "}
                to see the full list.
              </p>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
