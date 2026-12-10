/**
 * src/lib/inventory/intake-store.ts
 *
 * POS Slice 4 — persists a parsed vendor manifest as DRAFT rows for review,
 * and accepts/rejects a staged manifest.
 *
 * ============================================================================
 * THIS IS THE REAL PIPELINE. PRODUCTS ENTER GREENWAY THROUGH RECEIVING INTAKE.
 * ----------------------------------------------------------------------------
 * A vendor manifest / invoice arrives with physical inventory, and THIS module
 * turns it into `inventory_lots`. That is the ONLY door, and it is permanent,
 * business-critical infrastructure that runs every time a truck arrives.
 *
 * The Cultivera menu import (src/lib/purchasing/cultivera-*) is a ONE-TIME
 * event that will NEVER be used again after the changeover. It is crap vendor
 * data we drag into our own system once. It is NOT how products enter the
 * store, and we do NOT build the system around it.
 *
 * Fix pipeline bugs HERE first. See docs/RECEIVING-IS-THE-REAL-PIPELINE.md and
 * standing rule 11 in AGENTS.md.
 * ============================================================================
 *
 * Draft model (standing rule: machine output is never auto-live):
 *   - inbound_manifests.status = 'pending'
 *   - lab_results inserted (one per line that has a COA)
 *   - inventory_lots.status   = 'quarantine'  (held until accepted)
 * On accept: manifest → 'accepted', its quarantine lots → 'active', and a
 * 'receive' adjustment is logged per lot for the audit trail.
 * On reject: manifest → 'rejected', its lots → 'destroyed' (never sellable).
 */
import "server-only";
import { MAX_SURVIVOR_HOPS, mergedTargetOf, resolveSurvivor, type SurvivorCard } from "@/lib/vendors/vendor-survivor-core";
import { nativeLabRow } from "@/lib/inventory/cultivera-wcia-core";
import { PAYLOAD_KIND_SELECT } from "@/lib/accounting/migration-stock-core";
import { NOT_REBUILT_OR, isRebuiltKind } from "@/lib/inventory/cultivera-rehome-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import type { ParsedManifest, ParsedTransport } from "@/lib/inventory/intake-parser";
import { extractCoaLinks, transportHasData } from "@/lib/inventory/intake-parser";
import { planTransportBackfill } from "@/lib/inventory/manifest-merge-core";
import type { InboundManifest, ManifestTransportInput } from "@/lib/inventory/types";
import { seedDraftsForManifest } from "@/lib/inventory/catalog-drafts";
import { archiveCoasForManifest } from "@/lib/inventory/coa-archive";
import { extractCoasForManifest } from "@/lib/inventory/coa-extract";
import { COA_EXTRACT_EVENT, coaExtractRunNote, isMissingColumnError } from "@/lib/inventory/coa-extract-core";
import { attachLabFactsToManifestDrafts } from "@/lib/catalog/lab-facts-attach";
import { LAB_FACTS_ATTACH_EVENT, labFactsAttachNote } from "@/lib/catalog/lab-facts-attach-core";
import { promoteManifestToKb } from "@/lib/inventory/manifest-kb-bridge";
import { intakeIdCandidates, intakeInventoryExternalId } from "@/lib/compliance/ccrs-intake-id-core";
import {
  normalizeLicense,
  pickVendorByNormalizedName,
  vendorSlugCandidate,
  stripLicenseSuffix,
  extractLicenseFromLabel,
  type VendorNameCandidate,
} from "@/lib/inventory/vendor-resolve-core";
import { chunkedIn, pagedAllChecked } from "@/lib/supabase/chunked-in";
import { intakeExpirySource, intakeExpiryNote, isExpirySourceCheckViolation } from "@/lib/inventory/expiry-rules-core";
import { applyExpiryRules } from "@/lib/inventory/expiry-rules-store";
// RECEIVING INTAKE IS THE REAL PIPELINE (rule 11). Brand identity is decided by
// the SHARED matcher so receiving and promotions can never drift apart again.
import {
  resolveBrandDecision,
  brandIdFromOutcome,
  describeBrandOutcome,
  type BrandAlias,
  type BrandCandidate,
  type BrandResolveOutcome,
} from "@/lib/inventory/brand-resolve-core";
import type { ReadCompletenessVerdict } from "@/lib/supabase/read-completeness-core";
import {
  decideVendorCreate,
  licenseFilterCandidates,
} from "@/lib/inventory/vendor-search-safety-core";
import { quarterKeyFromYmd } from "@/lib/compliance/trade-samples-core";
import { getSampleSettings, incomingUnitsForProcessor } from "@/lib/compliance/trade-samples";
import { sampleProductTypeForLine } from "@/lib/compliance/sample-product-type-core";
import type { SampleCapNoticeInput } from "@/lib/compliance/sample-cap-notice-core";
import {
  evaluateIntakeSampleCap,
  type IntakeSampleLine,
} from "@/lib/inventory/sample-intake-cap-core";
import {
  countStages,
  emptyStageCounts,
  normalizeEtaInput,
  type StageCounts,
} from "@/lib/inventory/manifest-pipeline-core";
import {
  evaluateLotBatchActivation,
  type LotGateFacts,
  type LotGateVerdict,
} from "@/lib/inventory/lot-activation-gate-core";
import {
  usualTransportFromManifest,
  parseUsualTransport,
  mergeUsualTransport,
} from "@/lib/inventory/vendor-transport-core";
import {
  BLOCKING_STATUSES,
  buildManifestIdentity,
  dedupeKeyFor,
  isBlockingStatus,
  findBlockingDuplicate,
  type ExistingManifestRow,
} from "@/lib/inventory/manifest-dedupe-core";
import {
  checkDismiss,
  describeDismissResult,
  dismissErrorMessage,
  findDuplicateTwins,
  isDedupeKeyConflict,
  type DismissCheckRow,
  type TwinRow,
} from "@/lib/inventory/inbound-dedupe-core";
import {
  cleanVendorLabel,
  describeSiblingEvidence,
  findLiveSibling,
  findSiblingTwins,
  normLot,
  siblingEvidence,
  type SiblingCandidate,
} from "@/lib/inventory/manifest-sibling-core";
import { autoReceiveManifestPo } from "@/lib/inventory/po-receive-store";
import { stageIntakeMenuVersionForManifest } from "@/lib/pos/intake-menu-staging";
import { CUTOVER_HOLD_COPY, CUTOVER_REASON } from "@/lib/inventory/cutover-guard-core";
// S30: the fact-hold copy points at the control that settles it.
import { FACT_HOLD_CARRY_COPY } from "@/lib/pos/intake-fact-review-core";
// S05 - stamp identity at the door.
import { identityForLot } from "@/lib/catalog/product-identity-core";
import {
  LOT_INSERT_FAILED_EVENT,
  missingLinesGate,
  openStagingFailures,
  stagingFailureNote,
  undecidedFinalizeNote,
  type StagingFailure,
} from "@/lib/inventory/intake-staging-core";
import { DELIVERY_BRAND_DEFAULT_EVENT, intakeBrandForLine } from "@/lib/inventory/delivery-brand-core";
import { readVendorDefaultBrand } from "@/lib/inventory/delivery-brand-store";
import {
  identityKeyForStorage,
  isMissingIdentityColumnError,
  withoutIdentityColumns,
} from "@/lib/catalog/identity-columns-core";
import {
  IDENTITY_STAMP_ENV,
  KB_WRITEBACK_ERROR_EVENT,
  identityStampEnabled,
  kbWritebackErrorNote,
} from "@/lib/inventory/identity-stamp-core";
import { resolveWebsiteCategories } from "@/lib/inventory/website-category-resolver-server";
import { linkKbProductsToDrafts } from "@/lib/inventory/kb-link-store";
import {
  RECEIVED_DATE_STAMP_ERROR_EVENT,
  isMissingReceivedOnColumns,
  planReceivedOnStamp,
} from "@/lib/inventory/intake-lot-facts-core";
import { pacificToday } from "@/lib/reports/timezone";
import {
  COUNT_SHORT_EVENT,
  COUNT_SHORT_CLEARED_EVENT,
  countClearedNote,
  countShortNote,
  finalizeShortSummary,
  fmtCountQty,
  isMissingCountColumns,
  planDockCount,
  receiveAdjustmentNote,
  statusWithShortLines,
  type ShortLine,
} from "@/lib/inventory/intake-count-core";
import { vendorIdSourceFor } from "@/lib/compliance/ccrs-transfer-core";
import {
  deriveManifestStatus,
  normalizePartialNote,
} from "@/lib/inventory/intake-disposition-core";

/** R28: the certificate read's share of the finalize (page maxDuration 300s). */
const COA_EXTRACT_FINALIZE_BUDGET_MS = 120_000;

/**
 * Memory ceiling for a full vendors scan. `vendors` held 1,775 rows when last
 * measured (docs/ROADMAP_VENDORS_AND_KB_ENRICHMENT.md:30); reaching this
 * ceiling is REPORTED as an incomplete search (which blocks vendor
 * auto-creation) rather than silently accepted.
 */
const VENDOR_SCAN_MAX_ROWS = 50_000;
/**
 * Ceiling for the COMPLETE brand scan used on an exact-match miss. The real
 * table holds ~168 brands (back-office database), so this is generous headroom
 * that still refuses to spin forever on a runaway read.
 */
const BRAND_SCAN_MAX_ROWS = 50_000;

/** Memory ceiling for a full inbound_manifests scan (stage counts). */
const MANIFEST_SCAN_MAX_ROWS = 100_000;

/**
 * The Receiving work queue (newest first). R50 S2c (bible §1.3b): the ~700
 * manifests rebuilt from Cultivera's transfers are history, not work, so they
 * are left out unless `includeMigration` (the full intake export). The single
 * POS-IMPORT manifest is unchanged (SLICE 58). Null-safe server filter + the
 * same rule in code.
 */
export async function listManifests(opts?: {
  status?: string;
  limit?: number;
  includeMigration?: boolean;
}): Promise<InboundManifest[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  let q = admin
    .from("inbound_manifests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(opts?.limit ?? 200);
  if (opts?.status && opts.status !== "all") q = q.eq("status", opts.status);
  if (!opts?.includeMigration) q = q.or(NOT_REBUILT_OR);
  const { data } = await q;
  const rows = (data as InboundManifest[] | null) ?? [];
  return opts?.includeMigration ? rows : rows.filter((m) => !isRebuiltKind(payloadKindOf(m)));
}

/**
 * R6-2 (0285): the vendor-id columns for a staged lot. Empty / over-long codes
 * are left NULL (the 0285 shape check refuses them); the owner can type the id
 * on the manifest page later.
 */
function vendorIdColumnsFor(lotCode: string | null | undefined, sourceFormat: string | null | undefined): {
  vendor_inventory_external_id?: string;
  vendor_inventory_external_id_source?: string;
} {
  const v = typeof lotCode === "string" ? lotCode.trim() : "";
  if (v === "" || v.length > 100) return {};
  return { vendor_inventory_external_id: v, vendor_inventory_external_id_source: vendorIdSourceFor(sourceFormat) };
}

/**
 * C1 (D-2): which of these vendor ids some lot already carries as its CCRS id.
 * null = the read failed: the caller then mints every id (never a guess).
 */
async function readTakenIntakeIds(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  ids: readonly string[],
): Promise<ReadonlySet<string> | null> {
  const taken = new Set<string>();
  if (ids.length === 0) return taken;
  try {
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const { data, error } = await admin.from("inventory_lots").select("ccrs_inventory_external_id").in("ccrs_inventory_external_id", chunk);
      if (error) {
        console.error("[intake-store] C1 vendor-id collision check failed (minting instead):", error.message);
        return null;
      }
      for (const r of (data as { ccrs_inventory_external_id: string | null }[] | null) ?? []) {
        const v = (r.ccrs_inventory_external_id ?? "").trim();
        if (v) taken.add(v);
      }
    }
    return taken;
  } catch (err) {
    console.error("[intake-store] C1 vendor-id collision check threw (minting instead):", err);
    return null;
  }
}

function payloadKindOf(m: { raw_payload?: unknown }): unknown {
  const p = m.raw_payload;
  return p && typeof p === "object" ? (p as { kind?: unknown }).kind : undefined;
}

/**
 * Full lifecycle counts across every stage (pending / in_transit / received /
 * accepted / rejected) plus the `open` and `awaitingIntake` rollups. This is a
 * superset of the old {pending, accepted, rejected} return, so existing callers
 * keep working while the pipeline dashboard gets the interim states too.
 */
export async function countManifestsByStatus(): Promise<StageCounts> {
  if (!isSupabaseServiceConfigured) return emptyStageCounts();
  const admin = createSupabaseAdminClient();
  // SLICE 5B: `.limit(2000)` could not exceed PostgREST's 1,000-row cap, so
  // every dashboard stage count silently stopped at 1,000 manifests. Paged
  // completely instead. A per-status `count:"exact"` would be cheaper but
  // would NOT be equivalent: countStages() routes unrecognised statuses
  // through normalizeStage() (manifest-pipeline-core.ts:135-144), so counting
  // only the known enum values would silently drop rows. Reading the statuses
  // and rolling them up preserves that behaviour exactly.
  const { rows } = await pagedAllChecked<{ id: string; status: string; payload_kind: string | null }>(
    async (from, to) => {
      const { data, error } = await admin
        .from("inbound_manifests")
        .select(`id, status, ${PAYLOAD_KIND_SELECT}`)
        // Stable UNIQUE ordering — REQUIRED for deterministic paging.
        .order("id", { ascending: true })
        .range(from, to);
      if (error) return { rows: [], ok: false };
      return { rows: (data as unknown as { id: string; status: string; payload_kind: string | null }[] | null) ?? [], ok: true };
    },
    { maxRows: MANIFEST_SCAN_MAX_ROWS },
  );
  // R50 S2c: manifests rebuilt from Cultivera are counted apart ("moved from Cultivera"),
  // never in the Accepted stage or the intake queue.
  const native = rows.filter((r) => !isRebuiltKind(r.payload_kind));
  return { ...countStages(native.map((r) => r.status)), migrated: rows.length - native.length };
}

/**
 * H17 — resolve the manifest's sender to a vendors row, CREATING a draft
 * vendor when none exists. The old resolver was a bare
 * `ilike(display_name, label)` — case-insensitive EQUALITY — so any spelling
 * drift (or simply a vendor we hadn't added yet, like Seattles Private
 * Reserve) silently left vendor_id NULL: lots and catalog drafts carried no
 * vendor and vendor-axis product mastering had nothing to group on.
 *
 * Resolution ladder (most-authoritative first, all read-only until the last):
 *   1. LICENSE NUMBER — the manifest's from_license_number vs
 *      vendors.license_number (digits-only compare). The WA license is the
 *      stable public id; names drift, licenses don't.
 *   2. Exact ilike on display_name (the old behavior, kept).
 *   3. vendor_aliases (source_name, any source_system) — the alias-merge tool
 *      already maintains these.
 *   4. Normalized-name scan of display_name/dba/legal_name
 *      ("Seattle's Private-Reserve" === "seattles private reserve").
 *   5. AUTO-CREATE a status='draft' vendors row from the manifest header
 *      (display_name = label, license_number when present) + a vendor_aliases
 *      row (source_system 'manifest') so the next delivery hits step 3.
 *      Drafts-only rule respected: a draft vendor is back-office bookkeeping,
 *      not a published website page — vendor surfaces filter by status.
 *
 * Best-effort: any step's failure degrades to the next; a total failure
 * returns null exactly like before (staging never breaks on vendor lookup).
 */
export async function resolveOrCreateVendor(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  label: string | null,
  license: string | null,
  actorId: string | null,
): Promise<string | null> {
  const found = await resolveOrCreateVendorCard(admin, label, license, actorId);
  return found ? followVendorMerge(admin, found) : null;
}

/**
 * D220 - a merged (archived) card keeps its license number, so the license
 * lookup below kept finding it and deliveries landed on the old card (240 lots
 * and 41 manifests on production). Walk to the live survivor: merged_into_id
 * (migration 0350) or, before 0350, the "Merged into ... (<uuid>)" note. Best
 * effort - any read failure keeps the card that was found (the 0350 trigger is
 * the database-side backstop).
 */
export async function followVendorMerge(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  vendorId: string,
): Promise<string> {
  const cards = new Map<string, SurvivorCard>();
  const read = async (id: string): Promise<SurvivorCard | undefined> => {
    if (cards.has(id)) return cards.get(id);
    const first = await admin.from("vendors").select("id, status, internal_notes, merged_into_id").eq("id", id).limit(1);
    // Before 0350 the column does not exist: retry without it (the note still names the survivor).
    const res: { data: unknown; error: { message: string } | null } =
      first.error && /merged_into_id/i.test(first.error.message)
        ? await admin.from("vendors").select("id, status, internal_notes").eq("id", id).limit(1)
        : first;
    if (res.error) return undefined;
    const row = ((res.data as SurvivorCard[] | null) ?? [])[0];
    if (row) cards.set(id, row);
    return row;
  };
  try {
    let cur = vendorId;
    for (let i = 0; i < MAX_SURVIVOR_HOPS; i += 1) {
      const card = await read(cur);
      if (!card) break;
      const next = mergedTargetOf(card);
      if (!next || cards.has(next)) break;
      if (!(await read(next))) break;
      cur = next;
    }
    const { survivorId } = resolveSurvivor(vendorId, (id) => cards.get(id));
    if (survivorId !== vendorId) {
      console.info(`[intake-store] vendor ${vendorId} was merged; delivery follows to ${survivorId}`);
    }
    return survivorId;
  } catch (err) {
    console.error("[intake-store] follow vendor merge failed:", err);
    return vendorId;
  }
}

async function resolveOrCreateVendorCard(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  label: string | null,
  license: string | null,
  actorId: string | null,
): Promise<string | null> {
  const cleanLabel = (label ?? "").trim();
  const licenseKey = normalizeLicense(license);

  // SLICE 5B — evidence that the SEARCH steps below actually read everything.
  // Step 5 auto-creates a vendor, which is irreversible without a merge, so it
  // may only run when a MISS was genuinely established. See
  // vendor-search-safety-core.ts for the full reasoning.
  let searchComplete = true;
  let incompleteStep: string | null = null;
  let incompleteVerdict: ReadCompletenessVerdict | null = null;
  const noteIncomplete = (step: string, verdict: ReadCompletenessVerdict) => {
    if (searchComplete) {
      searchComplete = false;
      incompleteStep = step;
      incompleteVerdict = verdict;
    }
  };

  // 1) License number — the stable identifier.
  //
  // SLICE 5B: this used to fetch up to 2,000 vendors and filter in JS. The
  // table holds 1,775 rows, PostgREST caps the response at 1,000, and
  // `.limit(2000)` cannot raise that cap — so ~775 vendors were invisible and
  // (with no .order()) which 775 was arbitrary. A miss then fell through to
  // step 5 and DUPLICATED an existing vendor.
  //
  // Fixed in two parts:
  //   (a) a targeted DB filter as a FAST PATH — the server finds the row
  //       instead of us downloading the table. `license_number` is free-form
  //       text (migration 0064, no normalizing constraint), so a single .eq()
  //       could miss "417-068"; we try the known formattings.
  //   (b) on a miss, a COMPLETE paged scan preserving the original digits-only
  //       JS comparison EXACTLY, so matching semantics never regress.
  if (licenseKey) {
    try {
      const candidates = licenseFilterCandidates(licenseKey);
      if (candidates.length) {
        const { data } = await admin
          .from("vendors")
          .select("id, license_number")
          .in("license_number", candidates)
          .limit(1);
        const row = (data as { id: string }[] | null)?.[0];
        if (row) return row.id;
      }

      // Fast path missed — scan every vendor that has a license, completely.
      const { rows, verdict } = await pagedAllChecked<{ id: string; license_number: string | null }>(
        async (from, to) => {
          const { data, error } = await admin
            .from("vendors")
            .select("id, license_number")
            .not("license_number", "is", null)
            // Stable UNIQUE ordering — REQUIRED for deterministic paging.
            .order("id", { ascending: true })
            .range(from, to);
          if (error) return { rows: [], ok: false };
          return {
            rows: (data as { id: string; license_number: string | null }[] | null) ?? [],
            ok: true,
          };
        },
        { maxRows: VENDOR_SCAN_MAX_ROWS },
      );
      const hit = rows.find((r) => normalizeLicense(r.license_number) === licenseKey);
      if (hit) return hit.id;
      if (!verdict.complete) noteIncomplete("license lookup", verdict);
    } catch (err) {
      console.error("[intake-store] vendor license lookup failed:", err);
      searchComplete = false;
      incompleteStep = incompleteStep ?? "license lookup";
    }
  }

  if (!cleanLabel) return null;

  // 2) Exact ilike on display_name (previous behavior).
  {
    const { data } = await admin
      .from("vendors")
      .select("id, display_name")
      .ilike("display_name", cleanLabel)
      .limit(1);
    const row = (data as { id: string }[] | null)?.[0];
    if (row) return row.id;
  }

  // 3) vendor_aliases by source_name (case-insensitive equality).
  try {
    const { data } = await admin
      .from("vendor_aliases")
      .select("vendor_id, source_name")
      .ilike("source_name", cleanLabel)
      .limit(1);
    const row = (data as { vendor_id: string }[] | null)?.[0];
    if (row) return row.vendor_id;
  } catch (err) {
    console.error("[intake-store] vendor alias lookup failed:", err);
  }

  // 4) Normalized-name scan (pure core decides; we just fetch candidates).
  //
  // SLICE 5B: same 1,775-vs-1,000 truncation as step 1 — this scan could not
  // see every vendor, so a name that DID exist was reported missing and step 5
  // duplicated it. Now paged completely. The rows are still sorted by
  // display_name before matching, because pickVendorByNormalizedName returns
  // the FIRST match and its callers pass rows in a stable order
  // (vendor-resolve-core.ts:66-67) — preserved exactly.
  try {
    const { rows: scanned, verdict } = await pagedAllChecked<VendorNameCandidate & { id: string }>(
      async (from, to) => {
        const { data, error } = await admin
          .from("vendors")
          .select("id, display_name, dba, legal_name")
          // Stable UNIQUE ordering — REQUIRED for deterministic paging.
          .order("id", { ascending: true })
          .range(from, to);
        if (error) return { rows: [], ok: false };
        return {
          rows: (data as (VendorNameCandidate & { id: string })[] | null) ?? [],
          ok: true,
        };
      },
      { maxRows: VENDOR_SCAN_MAX_ROWS },
    );
    const rows = [...scanned].sort((a, b) =>
      (a.display_name ?? "").localeCompare(b.display_name ?? ""),
    );
    const hit = pickVendorByNormalizedName(cleanLabel, rows);
    if (hit) return hit.id;
    if (!verdict.complete) noteIncomplete("normalized name scan", verdict);
  } catch (err) {
    console.error("[intake-store] vendor normalized scan failed:", err);
    searchComplete = false;
    incompleteStep = incompleteStep ?? "normalized name scan";
  }

  // SLICE 5B — the create guard. Steps 1–4 all missed. That is only a genuine
  // "this vendor does not exist" if every search READ EVERYTHING; otherwise
  // "not found" is merely unknown, and creating a row here is how an existing
  // vendor gets duplicated (splitting its lots, drafts and CCRS lineage).
  // Leaving vendor_id null is recoverable and visible; a duplicate is neither.
  {
    const decision = decideVendorCreate({
      searchComplete,
      incompleteStep,
      verdict: incompleteVerdict,
    });
    if (!decision.mayCreate) {
      console.error(`[intake-store] vendor auto-create SKIPPED: ${decision.message}`);
      return null;
    }
  }

  // 5) Auto-create a DRAFT vendor from the manifest header.
  try {
    // SLICE 66 (owner D1): the row is born CLEAN — a manifest header like
    // "CERES - 435011" becomes display_name "CERES", and the trailing digits
    // land in license_number when the document itself carried none. The
    // verbatim header is still preserved as the vendor_aliases source_name
    // below, so future manifests keep matching at step 3.
    const displayLabel = stripLicenseSuffix(cleanLabel) || cleanLabel;
    const labelLicense = licenseKey ?? normalizeLicense(extractLicenseFromLabel(cleanLabel));
    const baseSlug = vendorSlugCandidate(displayLabel) || "vendor";
    let slug = baseSlug;
    {
      const { data } = await admin.from("vendors").select("id").eq("slug", slug).limit(1);
      if (((data as { id: string }[] | null) ?? []).length > 0) {
        slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`.slice(0, 80);
      }
    }
    const { data: created, error } = await admin
      .from("vendors")
      .insert({
        display_name: displayLabel,
        slug,
        license_number: labelLicense,
        status: "draft",
        internal_notes:
          "Auto-created from an inbound manifest header (intake vendor resolution). Verify details, then publish when ready.",
        created_by: actorId,
        updated_by: actorId,
      })
      .select("id")
      .single();
    if (error || !created) {
      console.error("[intake-store] vendor auto-create failed:", error?.message);
      return null;
    }
    const vendorId = (created as { id: string }).id;
    // Alias so future manifests hit step 3 even if the display name is edited.
    // Best-effort: a duplicate alias (unique source_system+source_name) just
    // returns an error object — PostgREST never throws here.
    await admin
      .from("vendor_aliases")
      .insert({ vendor_id: vendorId, source_name: cleanLabel, source_system: "manifest" });
    return vendorId;
  } catch (err) {
    console.error("[intake-store] vendor auto-create threw:", err);
    return null;
  }
}

/**
 * Match a manifest brand label to a brand id (optionally within a vendor).
 *
 * RECEIVING INTAKE IS THE REAL PIPELINE — this function runs every time a
 * truck arrives, forever. (The Cultivera menu import is a ONE-TIME event that
 * will never be used again; it is not how products enter the store.) See
 * docs/RECEIVING-IS-THE-REAL-PIPELINE.md and standing rule 11.
 *
 * This used to be a single `.ilike("display_name", label).limit(1)`. Postgres
 * ILIKE with no wildcard metacharacters is an EXACT match that ignores case
 * ONLY — it does not ignore doubled spaces, hyphens, punctuation or a trailing
 * space. Measured over the 168 real brands in the back-office database across
 * 771 realistic manifest spellings (scripts/recon/receiving-brand-gap.py):
 *
 *     resolved by ILIKE    : 318  (41.2%)
 *     resolved by brandKey : 771  (100.0%)
 *     silently missed      : 453
 *
 * A miss returned NULL with no error, `inventory_lots.brand_id` went NULL
 * (there is no brand_name column — migration 0023:92), the menu item came out
 * UNBRANDED, and the item fell off Top Shelf Thursday at full price.
 *
 * Now: fast exact path first (one indexed query, unchanged), then a COMPLETE
 * paged scan matched with the SHARED brandKey() via resolveBrandDecision, so
 * receiving and promotions cannot drift apart again. Ambiguous squeezes
 * ('High Tide' vs 'HighTide', two different vendors) are REFUSED, not guessed.
 */
export async function resolveBrandId(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  label: string | null,
  vendorId: string | null,
): Promise<string | null> {
  return (await resolveBrandIdDetailed(admin, label, vendorId)).brandId;
}

/**
 * The same resolution, but returning WHY — so the caller can log an ambiguity
 * or a miss instead of writing NULL in total silence.
 */
export async function resolveBrandIdDetailed(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  label: string | null,
  vendorId: string | null,
): Promise<{ brandId: string | null; outcome: BrandResolveOutcome }> {
  const clean = (label ?? "").trim();
  if (!clean) return { brandId: null, outcome: { kind: "no-label" } };

  // 1) FAST PATH — the original indexed query, byte-for-byte the old
  //    behaviour. Most manifests spell the brand exactly, so this is the
  //    common case and costs exactly what it always cost.
  {
    let q = admin.from("brands").select("id, display_name, vendor_id").ilike("display_name", clean).limit(1);
    if (vendorId) q = q.eq("vendor_id", vendorId);
    const { data } = await q;
    const row = (data as BrandCandidate[] | null)?.[0];
    if (row?.id) {
      return {
        brandId: row.id,
        outcome: { kind: "exact", brandId: row.id, matched: row.display_name ?? clean },
      };
    }
  }

  // 2) SQUEEZED PATH — only reached on a miss. Scan COMPLETELY (PostgREST caps
  //    a response at 1,000 rows and `.limit(n)` cannot raise that cap; the
  //    vendor resolver above was already burned by exactly that), then let the
  //    PURE core decide using the shared brandKey().
  const { rows, verdict } = await pagedAllChecked<BrandCandidate>(
    async (from, to) => {
      let q = admin
        .from("brands")
        .select("id, display_name, vendor_id")
        // Stable UNIQUE ordering — REQUIRED for deterministic paging.
        .order("id", { ascending: true })
        .range(from, to);
      if (vendorId) q = q.eq("vendor_id", vendorId);
      const { data, error } = await q;
      if (error) return { rows: [], ok: false };
      return { rows: (data as BrandCandidate[] | null) ?? [], ok: true };
    },
    { maxRows: BRAND_SCAN_MAX_ROWS },
  );

  // An INCOMPLETE read must never be reported as a confident miss: that is how
  // a real brand gets dropped. Leave the brand unset and say why.
  if (!verdict.complete) {
    const outcome: BrandResolveOutcome = {
      kind: "read-incomplete",
      label: clean,
      // `reason` is a required ReadStopReason enum, never null.
      reason: verdict.reason,
    };
    console.error(`[intake-store] ${describeBrandOutcome(outcome)}`);
    return { brandId: null, outcome };
  }

  let outcome = resolveBrandDecision(clean, rows);
  // INTAKE ALIASES: on a true miss, try remembered old names (brand_aliases, incl. 0375/0376 merges).
  // Read only on a miss; a failed/incomplete alias read keeps the honest miss (never a guess).
  if (outcome.kind === "miss") {
    const al = await pagedAllChecked<BrandAlias>(
      async (from, to) => {
        const { data, error } = await admin.from("brand_aliases").select("brand_id, source_name").order("id", { ascending: true }).range(from, to);
        if (error) return { rows: [], ok: false };
        return { rows: (data as BrandAlias[] | null) ?? [], ok: true };
      },
      { maxRows: BRAND_SCAN_MAX_ROWS },
    );
    if (al.verdict.complete) outcome = resolveBrandDecision(clean, rows, al.rows);
    else console.warn(`[intake-store] brand alias read incomplete (${al.verdict.reason}); "${clean}" left as a miss`);
  }
  const brandId = brandIdFromOutcome(outcome);

  if (outcome.kind === "ambiguous") {
    // Physical inventory ownership is not a coin flip (standing rule 3).
    console.error(`[intake-store] ${describeBrandOutcome(outcome)}`);
  } else if (outcome.kind === "squeezed" || outcome.kind === "alias") {
    console.warn(`[intake-store] ${describeBrandOutcome(outcome)}`);
  }

  return { brandId, outcome };
}

/** One live delivery of a vendor, with its lots, for the sibling rules. */
async function readSiblingCandidates(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  filter: { vendorIds?: string[]; lotCodes?: string[]; ids?: string[]; numbers?: string[] },
): Promise<SiblingCandidate[] | null> {
  // Lots first (the evidence), then their deliveries.
  let manifestIds: string[] = [];
  if (filter.lotCodes && filter.lotCodes.length > 0) {
    const rows = await chunkedIn<string, { manifest_id: string | null }>(filter.lotCodes, async (chunk, from, to) => {
      const { data, error } = await admin
        .from("inventory_lots")
        .select("manifest_id")
        .in("lot_code", chunk)
        .not("manifest_id", "is", null)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(error.message);
      return (data as { manifest_id: string | null }[] | null) ?? [];
    });
    manifestIds = [...new Set(rows.map((r) => r.manifest_id).filter((x): x is string => Boolean(x)))];
    if (manifestIds.length === 0) return [];
  }
  const readManifests = async (cols: string) => {
    let q = admin
      .from("inbound_manifests")
      .select(cols)
      .in("status", [...BLOCKING_STATUSES, "rejected"])
      .order("created_at", { ascending: true })
      .limit(200);
    if (manifestIds.length > 0) q = q.in("id", manifestIds.slice(0, 200));
    if (filter.ids && filter.ids.length > 0) q = q.in("id", filter.ids.slice(0, 200));
    if (filter.vendorIds && filter.vendorIds.length > 0) q = q.in("vendor_id", filter.vendorIds);
    // D215: every live row printing one of these manifest #s, whatever its vendor reads.
    if (filter.numbers && filter.numbers.length > 0) q = q.in("manifest_number", filter.numbers.slice(0, 200));
    return await q;
  };
  let { data: mRows, error: mErr } = await readManifests("id, status, created_at, vendor_id, manifest_number, invoice_number_detected, invoice_number_override");
  // Before 0151 / 0245 there are no invoice columns - the lot rule still works.
  if (mErr && isMissingColumnError(mErr)) ({ data: mRows, error: mErr } = await readManifests("id, status, created_at, vendor_id, manifest_number"));
  if (mErr) return null;
  const ms = (mRows ?? []) as unknown as {
    id: string;
    status: string | null;
    created_at: string | null;
    vendor_id: string | null;
    manifest_number?: string | null;
    invoice_number_detected?: string | null;
    invoice_number_override?: string | null;
  }[];
  if (ms.length === 0) return [];
  const lots = await chunkedIn<string, { manifest_id: string; lot_code: string | null; received_qty: number | string | null; shipped_qty?: number | string | null }>(
    ms.map((m) => m.id),
    async (chunk, from, to) => {
      const { data, error } = await admin
        .from("inventory_lots")
        .select("manifest_id, lot_code, received_qty, shipped_qty")
        .in("manifest_id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (error && isMissingColumnError(error)) {
        const r2 = await admin
          .from("inventory_lots")
          .select("manifest_id, lot_code, received_qty")
          .in("manifest_id", chunk)
          .order("id", { ascending: true })
          .range(from, to);
        if (r2.error) throw new Error(r2.error.message);
        return (r2.data as { manifest_id: string; lot_code: string | null; received_qty: number | string | null }[] | null) ?? [];
      }
      if (error) throw new Error(error.message);
      return (data as { manifest_id: string; lot_code: string | null; received_qty: number | string | null; shipped_qty: number | string | null }[] | null) ?? [];
    },
  );
  const byManifest = new Map<string, { lot: string | null; qty: number | null }[]>();
  for (const l of lots) {
    // The MANIFEST quantity (shipped_qty when a short count moved received_qty).
    const raw = l.shipped_qty ?? l.received_qty;
    const qty = raw === null || raw === undefined || raw === "" ? null : Number(raw);
    const arr = byManifest.get(l.manifest_id) ?? [];
    arr.push({ lot: l.lot_code, qty: Number.isFinite(qty as number) ? (qty as number) : null });
    byManifest.set(l.manifest_id, arr);
  }
  return ms.map((m) => ({
    id: m.id,
    status: m.status,
    created_at: m.created_at,
    vendor_id: m.vendor_id,
    invoice: (m.invoice_number_override ?? "").trim() || (m.invoice_number_detected ?? "").trim() || null,
    lots: byManifest.get(m.id) ?? [],
    number: m.manifest_number ?? null,
  }));
}

/** Fix 3.3: the live delivery this parsed manifest is the same transfer as, or null. Never throws. */
async function findStagingSibling(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  vendorId: string | null,
  parsed: ParsedManifest,
  invoiceNumber: string | null,
): Promise<ReturnType<typeof findLiveSibling>> {
  const lotCodes = [...new Set(parsed.lines.map((l) => normLot(l.lot_code)).filter((x): x is string => Boolean(x)))];
  const number = (parsed.manifest_number ?? "").trim();
  if (lotCodes.length === 0 && !number) return null;
  try {
    // lot_code is stored as printed; the parsers print GF / 16-digit ids without spaces.
    const byLots =
      vendorId && lotCodes.length > 0
        ? await readSiblingCandidates(admin, { vendorIds: [vendorId], lotCodes: [...new Set([...lotCodes, ...parsed.lines.map((l) => (l.lot_code ?? "").trim()).filter(Boolean)])] })
        : [];
    // D215: the live rows printing the SAME manifest #, whatever vendor name
    // they were staged under (the owner's "Green Revolution" / "Green
    // Revolution Vehicle ID" pair).
    const byNumber = number ? await readSiblingCandidates(admin, { numbers: [number] }) : [];
    const cands = [...new Map([...(byLots ?? []), ...(byNumber ?? [])].map((c) => [c.id, c])).values()];
    if (cands.length === 0) return null;
    return findLiveSibling(
      { vendor_id: vendorId, invoice: invoiceNumber, lots: parsed.lines.map((l) => ({ lot: l.lot_code, qty: l.received_qty })), number: parsed.manifest_number },
      cands,
    );
  } catch (err) {
    console.warn("[intake-store] sibling dedupe read skipped:", err);
    return null;
  }
}

/**
 * Stage a parsed manifest as DRAFT rows. Returns the new manifest id.
 */
export async function stageManifest(
  parsed: ParsedManifest,
  rawPayload: unknown,
  actorId: string | null,
  meta?: {
    sourceUrl?: string | null;
    /** Fix 3.3: the invoice # the email's documents print (sibling dedupe evidence). */
    invoiceNumber?: string | null;
  },
): Promise<
  | {
      ok: true;
      manifestId: string;
      /**
       * Fix Phase 3.2b (F-04-11): lines that did not save. Present only when
       * at least one failed; the timeline already carries the
       * lot_insert_failed problem event and the review page shows the banner.
       */
      lineFailures?: { count: number; note: string };
    }
  | { ok: false; error: string; duplicate?: true; existingManifestId?: string }
> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const admin = createSupabaseAdminClient();

  // Fix 3.3: a document field LABEL ("Manifest ID", "Licensee Name:") is never
  // a vendor name - it would create a junk vendor and defeat the vendor-scoped
  // dedupe below. Staged with no label instead (the license still resolves).
  if (parsed.vendor_label !== null && cleanVendorLabel(parsed.vendor_label) === null) {
    console.warn(`[intake-store] vendor label "${parsed.vendor_label}" is a field label, not a vendor - ignored`);
    parsed = { ...parsed, vendor_label: null };
  } else if (parsed.vendor_label !== null && cleanVendorLabel(parsed.vendor_label) !== parsed.vendor_label.replace(/\s+/g, " ").trim()) {
    // D215: "Green Revolution Vehicle ID" -> "Green Revolution" (a shipping-form label is never part of the name).
    console.warn(`[intake-store] vendor label "${parsed.vendor_label}" carried a shipping-form label - cut`);
    parsed = { ...parsed, vendor_label: cleanVendorLabel(parsed.vendor_label) };
  }

  const vendorId = await resolveOrCreateVendor(
    admin,
    parsed.vendor_label,
    parsed.vendor_license,
    actorId,
  );

  // H16b-7 DEDUPE: prevent the SAME manifest entering the table twice (owner:
  // "if for what ever reason the vendor sends us the email twice or something, I
  // dont want to accidentally accept the manifest twice"). Identity = normalized
  // manifest_number + vendor. We query the rows that share this manifest_number
  // and let the PURE findBlockingDuplicate decide: a LIVE row (pending /
  // in_transit / accepted) with the same vendor blocks re-staging; a previously
  // REJECTED row does NOT (a corrected re-send is allowed). A manifest with no
  // number has no reliable identity and is never deduped (staging proceeds so we
  // never silently drop a real, distinct transfer).
  const identity = buildManifestIdentity({
    manifest_number: parsed.manifest_number,
    vendor_label: parsed.vendor_label,
  });
  if (identity) {
    // R36: created_at rides along so the OLDEST live twin is the target
    // (the row the owner keeps), and the read is ordered so the 50-row cap
    // can never hide the oldest one.
    const { data: dupRows } = await admin
      .from("inbound_manifests")
      .select("id, manifest_number, vendor_label, status, created_at")
      .eq("manifest_number", parsed.manifest_number)
      .order("created_at", { ascending: true })
      .limit(50);
    const existing = (dupRows as ExistingManifestRow[] | null) ?? [];
    const blockingId = findBlockingDuplicate(identity, existing);
    if (blockingId) {
      return {
        ok: false,
        duplicate: true,
        existingManifestId: blockingId,
        error: `Duplicate manifest ${parsed.manifest_number} from ${
          parsed.vendor_label ?? "this vendor"
        } is already in intake (manifest ${blockingId}); not staged again.`,
      };
    }
  }

  // Fix 3.3 SIBLING DEDUPE: the same transfer staged under ANOTHER number (the
  // owner's Canna Processing pair "GF41918900002835-1634964-1" and
  // "603353555"). Same vendor + (same invoice # and a shared lot id, or the
  // identical lots with identical quantities) = the same delivery -> the
  // duplicate path (the caller backfills transport / invoice / documents onto
  // the live row). Read failures never block staging (a real delivery is
  // never dropped on a hiccup).
  {
    const sibling = await findStagingSibling(admin, vendorId, parsed, meta?.invoiceNumber ?? null);
    if (sibling) {
      return {
        ok: false,
        duplicate: true,
        existingManifestId: sibling.id,
        error: `Duplicate delivery: ${describeSiblingEvidence(sibling.evidence)} as manifest ${sibling.id} already in intake (manifest # ${
          parsed.manifest_number ?? "none"
        } is another document's number for the same transfer); not staged again.`,
      };
    }
  }

  // Snapshot the COA references so they're preserved in our KB even if the
  // vendor's links later expire. De-duplicated by coa_url.
  const coaLinks = extractCoaLinks(parsed);

  // 1) manifest (pending)
  // R36 (migration 0255): dedupe_key is UNIQUE while the row is live, so two
  // stagings of the same manifest racing each other (the owner's twin rows:
  // a webhook retry arriving while the first delivery was still reading the
  // PDFs) can no longer BOTH insert - the read-then-check above cannot close
  // that window on its own. The loser gets 23505 and becomes the duplicate it
  // is. Before 0255 is applied the column is missing: retry once without it
  // (exactly the old behaviour).
  const dedupeKey = dedupeKeyFor(identity);
  const manifestRow: Record<string, unknown> = {
    manifest_number: parsed.manifest_number,
    vendor_id: vendorId,
    vendor_label: parsed.vendor_label,
    transfer_date: parsed.transfer_date,
    raw_payload: rawPayload,
    source_url: meta?.sourceUrl ?? null,
    source_format: parsed.source_format,
    coa_links: coaLinks,
    status: "pending",
    created_by: actorId,
    updated_by: actorId,
  };
  if (dedupeKey) manifestRow.dedupe_key = dedupeKey;
  let { data: mData, error: mErr } = await admin
    .from("inbound_manifests")
    .insert(manifestRow)
    .select("id")
    .single();
  if (mErr && "dedupe_key" in manifestRow && isMissingColumnError(mErr)) {
    delete manifestRow.dedupe_key;
    ({ data: mData, error: mErr } = await admin
      .from("inbound_manifests")
      .insert(manifestRow)
      .select("id")
      .single());
  }
  if (mErr && dedupeKey && isDedupeKeyConflict(mErr)) {
    // Lost the race: the winner's row holds the key. Point the duplicate path
    // at it (the caller then fills its invoice #, documents and transport).
    let { data: winner } = await admin
      .from("inbound_manifests")
      .select("id, status")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    // Self-heal: a key still held by a row that is no longer LIVE (rejected /
    // dismissed by a path that did not release it) must not block a corrected
    // re-send. Release it - only if that row is still not live - and retry
    // the insert once.
    const holder = winner as { id: string; status: string | null } | null;
    if (holder && !isBlockingStatus(holder.status)) {
      await admin
        .from("inbound_manifests")
        .update({ dedupe_key: null })
        .eq("id", holder.id)
        .eq("dedupe_key", dedupeKey)
        .not("status", "in", `(${BLOCKING_STATUSES.join(",")})`);
      ({ data: mData, error: mErr } = await admin
        .from("inbound_manifests")
        .insert(manifestRow)
        .select("id")
        .single());
      if (mErr && isDedupeKeyConflict(mErr)) {
        ({ data: winner } = await admin
          .from("inbound_manifests")
          .select("id, status")
          .eq("dedupe_key", dedupeKey)
          .maybeSingle());
      }
    }
  }
  if (mErr && dedupeKey && isDedupeKeyConflict(mErr)) {
    const { data: winner } = await admin
      .from("inbound_manifests")
      .select("id")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    const winnerId = (winner as { id: string } | null)?.id;
    return {
      ok: false,
      duplicate: true,
      ...(winnerId ? { existingManifestId: winnerId } : {}),
      error: `Duplicate manifest ${parsed.manifest_number} from ${
        parsed.vendor_label ?? "this vendor"
      } was staged a moment ago by another delivery${
        winnerId ? ` (manifest ${winnerId})` : ""
      }; not staged again.`,
    };
  }
  if (mErr || !mData) {
    return { ok: false, error: mErr?.message ?? "Failed to create manifest." };
  }
  const manifestId = (mData as { id: string }).id;

  // H15a: seed transport / ETA drafts when the parser lifted them from the
  // document (WCIA est_*/route/transporter, PDF Depart/Arrive, CCRS header).
  // Best-effort — never blocks staging.
  await seedTransportFromParsed(manifestId, parsed, actorId);

  // Dedupe lab_results within this manifest by external id (the WCIA file shares
  // one lab_result_id across multiple lots — items 17/18, 27/28 in the example).
  const labIdCache = new Map<string, string>();

  // S05 - identity inputs, fetched ONCE per manifest (not per line): the
  // vendor's display name (the same string the onboarding draft stores) and
  // every line's website category in one batched resolve. Best-effort: any
  // failure just leaves identity_key NULL - it never blocks staging.
  const stampOn = identityStampEnabled(process.env[IDENTITY_STAMP_ENV]);
  let stampVendorName: string | null = null;
  let stampCategories: Array<string | null> = [];
  if (stampOn) {
    try {
      if (vendorId) {
        const { data: v } = await admin
          .from("vendors")
          .select("display_name")
          .eq("id", vendorId)
          .maybeSingle();
        stampVendorName = (v as { display_name: string | null } | null)?.display_name ?? null;
      }
      stampCategories = (
        await resolveWebsiteCategories(
          parsed.lines.map((l) => ({
            posProductKey: l.pos_product_key,
            productName: l.product_name,
            inventoryType: l.inventory_type,
            category: l.category,
          })),
        )
      ).map((r) => r.websiteCategory);
    } catch (err) {
      console.error("[intake-store] identity inputs failed (staging unaffected):", err);
      stampCategories = [];
    }
  }
  // Set once a lot insert proves 0234 is not applied: stop sending the column.
  let identityColumnsMissing = false;
  // R6-2 (0285): false once the vendor-id columns are known to be missing.
  let vendorIdColumnsMissing = false;
  // R28: set once a lab insert proves 0252 is not applied.
  let labJsonUrlColumnMissing = false;

  // R37 S5: the brand remembered for this vendor (vendors.default_brand_id,
  // migration 0257). It fills ONLY a line that carries no brand label - a
  // label that named some other brand is never overwritten (pure rule:
  // delivery-brand-core intakeBrandForLine). Unreadable / unmigrated = null.
  const vendorDefaultBrand = await readVendorDefaultBrand(admin, vendorId);
  let defaultBrandLines = 0;
  // Fix Phase 3.2b (F-04-11): every line whose lot did not save. It used to
  // reach only the server log; now it is a problem event on the timeline, a
  // banner on the review page, and Finalize refuses until it is confirmed.
  const lineFailures: StagingFailure[] = [];

  // C1 (D-2): the vendor ids (trusted source only) that some lot ALREADY
  // carries. Such an id keeps today's minted id instead, so C1 never creates
  // a collision. Unreadable = null = every line keeps its minted id
  // (ccrs-intake-id-core rule 3).
  const takenIntakeIds = await readTakenIntakeIds(admin, intakeIdCandidates(parsed.lines, parsed.source_format));
  let vendorIdLots = 0;

  // 2) per line: lab_result (if any) + quarantine lot
  for (const [lineIndex, line] of parsed.lines.entries()) {
    let labId: string | null = null;
    if (line.lab) {
      const extId = line.lab.labtest_external_identifier;
      if (extId && labIdCache.has(extId)) {
        labId = labIdCache.get(extId)!;
      } else {
        // R50 S3b: the ONE native row builder (shared with the Cultivera
        // transfer-file attach, cultivera-wcia-core.ts). R28: it keeps the
        // transfer's lab_result_link (the lab JSON) so the certificate reader
        // can follow it - sent only when present, and dropped once if the
        // database predates 0252 (missing column).
        const labRow = nativeLabRow(line.lab, parsed.source_format, actorId, { withJsonUrl: !labJsonUrlColumnMissing });
        let { data: lData, error: lErr } = await admin.from("lab_results").insert(labRow).select("id").single();
        if (lErr && "wcia_json_url" in labRow && isMissingColumnError(lErr)) {
          labJsonUrlColumnMissing = true;
          delete labRow.wcia_json_url;
          ({ data: lData, error: lErr } = await admin.from("lab_results").insert(labRow).select("id").single());
        }
        labId = (lData as { id: string } | null)?.id ?? null;
        if (extId && labId) labIdCache.set(extId, labId);
      }
    }

    // S05: the detailed resolve (same queries as resolveBrandId) also hands
    // back the brand's display name for the identity - no extra read.
    const brandRes = await resolveBrandIdDetailed(admin, line.brand_name, vendorId);
    const brandPick = intakeBrandForLine(brandRes.outcome, brandRes.brandId, vendorDefaultBrand?.id ?? null);
    const brandId = brandPick.brandId;
    if (brandPick.source === "vendor-default") defaultBrandLines += 1;
    const matchedBrand =
      brandRes.outcome.kind === "exact" || brandRes.outcome.kind === "squeezed" || brandRes.outcome.kind === "alias"
        ? brandRes.outcome.matched
        : brandPick.source === "vendor-default"
          ? vendorDefaultBrand?.name ?? null
          : null;
    const identityKey =
      stampOn && !identityColumnsMissing
        ? identityKeyForStorage(
            identityForLot(line, {
              vendorName: stampVendorName,
              brandName: matchedBrand,
              websiteCategory: stampCategories[lineIndex] ?? null,
            }).identityKey,
          )
        : undefined;

    const intakeId = intakeInventoryExternalId({
      pos_product_key: line.pos_product_key,
      lot_code: line.lot_code,
      source_format: parsed.source_format,
      takenIds: takenIntakeIds,
    });
    if (intakeId.basis === "vendor-id") vendorIdLots += 1;
    const lotRow = {
      lot_code: line.lot_code,
      vendor_id: vendorId,
      brand_id: brandId,
      manifest_id: manifestId,
      lab_result_id: labId,
      pos_product_key: line.pos_product_key,
      // Canonical CCRS InventoryExternalIdentifier, assigned once and reused
      // across Inventory/LabTest/Sale/Transfer/Adjustment files (CCRS spec).
      // C1 (D-2): the vendor's own id, byte for byte, when the source is
      // trusted (WCIA JSON / CCRS csv) and no other lot has it; else minted
      // as before [EXAM2 L0056] [G L0224-L0225].
      ccrs_inventory_external_id: intakeId.externalId,
      product_name: line.product_name,
      strain_name: line.strain_name,
      // Rule 1.4 (docs/data-governance.md): strain TYPE lives in its own box,
      // split from the strain name at the parser door (migration 0138).
      strain_type: line.strain_type,
      category: line.category,
      inventory_type: line.inventory_type,
      unit_weight: line.unit_weight,
      unit_weight_uom: line.unit_weight_uom,
      is_sample: line.is_sample,
      is_medical: line.is_medical,
      received_qty: line.received_qty,
      on_hand_qty: line.received_qty,
      unit: line.unit,
      unit_cost_minor_units: line.unit_cost_minor_units,
      expires_on: line.expires_on,
      // R34 (0253): a date that arrived with the intake documents is a
      // DOCUMENT date - expiration rules never replace it.
      expires_on_source: intakeExpirySource(line.expires_on),
      // SLICE 18-0 — the compliance classification columns (migrations 0216 /
      // 0217) were added to inventory_lots but nothing on the receiving path
      // ever wrote them, so they were dead on every received lot. They are
      // carried here rather than derived: the parser always sets them null
      // (a WA manifest has no such field), and the real answer arrives later
      // from the Product Onboarding gate. Writing them explicitly means the
      // column is part of the row's shape from day one instead of appearing
      // only after somebody classifies, which keeps the "has anyone looked at
      // this?" query honest.
      low_thc_liquid: line.low_thc_liquid,
      unit_thc_mg: line.unit_thc_mg,
      otherwise_taken: line.otherwise_taken,
      units_per_package: line.units_per_package,
      status: "quarantine", // held until the manifest is accepted
      created_by: actorId,
      updated_by: actorId,
      // S05 (0234): omitted entirely when the stamp is off or 0234 is missing.
      ...(identityKey === undefined ? {} : { identity_key: identityKey }),
      // R6-2 (0285): the VENDOR's InventoryExternalIdentifier exactly as the
      // manifest gave it: InventoryTransfer.FromInventoryExternalIdentifier is
      // "the original ... InventoryExternalIdentifier from the producer"
      // [FAQ L0058-L0059]. Stamped with where it was read so a PDF guess is
      // never filed unconfirmed. Omitted while 0285 is not applied.
      ...(vendorIdColumnsMissing ? {} : vendorIdColumnsFor(line.lot_code, parsed.source_format)),
    };
    let { error: lotErr } = await admin.from("inventory_lots").insert(lotRow);
    if (lotErr && !vendorIdColumnsMissing && isMissingColumnError(lotErr) && /vendor_inventory_external_id/.test(lotErr.message ?? "")) {
      vendorIdColumnsMissing = true;
      console.warn("[intake-store] migration 0285 not applied - lots staged without the vendor inventory id");
      delete (lotRow as Record<string, unknown>).vendor_inventory_external_id;
      delete (lotRow as Record<string, unknown>).vendor_inventory_external_id_source;
      ({ error: lotErr } = await admin.from("inventory_lots").insert(lotRow));
    }
    // R34: before 0253 the source CHECK has no "manifest" - retry once with
    // no source (the pre-R34 row shape) so receiving never breaks over it.
    if (lotErr && isExpirySourceCheckViolation(lotErr)) {
      console.warn("[intake-store] migration 0253 not applied - lot staged without expires_on_source");
      lotRow.expires_on_source = null;
      ({ error: lotErr } = await admin.from("inventory_lots").insert(lotRow));
    }
    if (lotErr && isMissingIdentityColumnError("inventory_lots", lotErr)) {
      identityColumnsMissing = true;
      console.warn("[intake-store] migration 0234 not applied - lots staged without identity_key");
      const { error: retryErr } = await admin
        .from("inventory_lots")
        .insert(withoutIdentityColumns("inventory_lots", lotRow));
      lotErr = retryErr;
    }
    if (lotErr) {
      // Fix Phase 3.2b (F-04-11): still non-blocking (the rest of the
      // delivery stages), but recorded for the people, not only the log.
      console.error("[intake-store] lot insert failed:", lotErr.message);
      lineFailures.push({
        lineNo: lineIndex + 1,
        productName: line.product_name ?? null,
        lotCode: line.lot_code ?? null,
        qty: typeof line.received_qty === "number" ? line.received_qty : null,
        unit: line.unit ?? null,
        error: lotErr.message ?? "unknown error",
      });
    }
  }

  let failureReport: { count: number; note: string } | undefined;
  if (lineFailures.length > 0) {
    const note = stagingFailureNote(lineFailures, parsed.lines.length);
    await logManifestEvent(manifestId, LOT_INSERT_FAILED_EVENT, note, actorId);
    failureReport = { count: lineFailures.length, note };
  }

  if (vendorIdLots > 0) {
    console.info(`[intake-store] C1: ${vendorIdLots} lot(s) on manifest ${manifestId} keep the vendor's own CCRS id.`);
  }

  // R37 S5: say where the brand came from, and remember it on the delivery.
  if (defaultBrandLines > 0 && vendorDefaultBrand) {
    await logManifestEvent(
      manifestId,
      DELIVERY_BRAND_DEFAULT_EVENT,
      `Brand "${vendorDefaultBrand.name ?? "?"}" filled from the vendor's remembered brand on ${defaultBrandLines} line(s) with no brand on the manifest.`,
      actorId,
    );
    const { error: brandErr } = await admin.from("inbound_manifests").update({ brand_id: vendorDefaultBrand.id }).eq("id", manifestId);
    if (brandErr && !isMissingColumnError(brandErr)) console.error("[intake-store] delivery brand not remembered:", brandErr.message);
  }

  return failureReport ? { ok: true, manifestId, lineFailures: failureReport } : { ok: true, manifestId };
}

// S-11 (GAP M-8): the legacy acceptManifest() helper was DELETED. It activated
// every quarantined lot with NO compliance gate. The only activation path is
// finalizeManifestDispositions() below, which runs evaluateLotBatchActivation
// on every accepted lot (CCRS id + COA + passing lab result) and HOLDS dirty
// lots in quarantine.

/**
 * Reject the WHOLE manifest (refuse-at-dock).
 *
 * RESEARCH-GROUNDED (docs/ccrs-rejection-and-returns.md): refused product stays
 * on the truck and never enters our reported inventory. We therefore mark its
 * quarantine lots `rejected` (NOT `destroyed`) with a mandatory reason, and file
 * NOTHING with CCRS — the VENDOR corrects their own manifest via CCRS
 * Update/Delete. This intentionally no longer destroys product.
 */
export async function rejectManifest(
  manifestId: string,
  actorId: string | null,
  rejection?: { reasonCode: string; reasonText: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { data: lots } = await admin
    .from("inventory_lots")
    .select("id, status")
    .eq("manifest_id", manifestId);
  const rows = (lots as { id: string; status: string }[] | null) ?? [];
  let rejected = 0;
  for (const lot of rows) {
    // Only reject lots not already active/sold (don't claw back accepted stock).
    if (lot.status === "active" || lot.status === "sold_out") continue;
    await admin
      .from("inventory_lots")
      .update({
        status: "rejected",
        disposition: "rejected_at_dock",
        reject_reason_code: rejection?.reasonCode ?? null,
        reject_reason: rejection?.reasonText ?? "Whole manifest rejected at dock.",
        dispositioned_by: actorId,
        dispositioned_at: nowIso,
        updated_by: actorId,
      })
      .eq("id", lot.id);
    rejected += 1;
  }
  // Fix Phase 3.1: lines counted short read the manifest quantity again.
  {
    const back = await restoreShippedQtyOnRefusal(
      admin,
      rows.filter((r) => r.status !== "active" && r.status !== "sold_out").map((r) => r.id),
      actorId,
    );
    if (back.error) {
      await logManifestEvent(manifestId, "note", `A short count could not be removed from a refused line: ${back.error.slice(0, 300)}`, actorId);
    }
  }

  const { error } = await admin
    .from("inbound_manifests")
    .update({
      status: "rejected",
      rejected_at: nowIso,
      accepted_lot_count: 0,
      rejected_lot_count: rejected,
      updated_by: actorId,
    })
    .eq("id", manifestId);
  if (error) return { ok: false, error: error.message };
  // R36 (0255): a rejected manifest is no longer live - release its dedupe key
  // so the vendor's corrected re-send can stage. Separate, best-effort write
  // so a database without 0255 still rejects cleanly (missing column is the
  // only expected failure; the staging path also self-heals a stale key).
  {
    const { error: keyErr } = await admin
      .from("inbound_manifests")
      .update({ dedupe_key: null })
      .eq("id", manifestId);
    if (keyErr && !isMissingColumnError(keyErr)) {
      console.error("[intake-store] reject: dedupe key release failed:", keyErr.message);
    }
  }
  await logManifestEvent(
    manifestId,
    "rejected",
    `Manifest rejected at dock (${rejection?.reasonText ?? "no reason given"}); ${rejected} lot(s) refused — never received. No CCRS filing; vendor to Update/Delete their manifest.`,
    actorId,
  );
  return { ok: true };
}

/**
 * Set a SINGLE lot's disposition (accepted | rejected_at_dock). Rejection needs
 * a normalized reason. This only records the decision; inventory side-effects
 * happen in finalizeManifestDispositions so accept/COA/drafts run once.
 */
export async function setLotDisposition(
  lotId: string,
  disposition: "accepted" | "rejected_at_dock",
  actorId: string | null,
  rejection?: { reasonCode: string; reasonText: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const admin = createSupabaseAdminClient();
  const patch: Record<string, unknown> = {
    disposition,
    dispositioned_by: actorId,
    dispositioned_at: new Date().toISOString(),
    updated_by: actorId,
  };
  if (disposition === "rejected_at_dock") {
    patch.reject_reason_code = rejection?.reasonCode ?? null;
    patch.reject_reason = rejection?.reasonText ?? null;
  } else {
    patch.reject_reason_code = null;
    patch.reject_reason = null;
  }
  const { error } = await admin.from("inventory_lots").update(patch).eq("id", lotId);
  if (error) return { ok: false, error: error.message };
  // Fix Phase 3.1: a short-counted line that is refused reads the manifest quantity again.
  if (disposition === "rejected_at_dock") {
    const back = await restoreShippedQtyOnRefusal(admin, [lotId], actorId);
    if (back.error) return { ok: false, error: `Refused, but its short count could not be removed: ${back.error}` };
  }
  return { ok: true };
}

/**
 * Fix Phase 3.1 (G-16): a line counted short and then REFUSED goes back to
 * the manifest quantity (received_qty = shipped_qty, short columns cleared),
 * so a refused lot always reads what the vendor shipped. Only staged lots.
 * Before migration 0319 there is nothing to restore (missing columns = no-op);
 * any other failure is returned so the caller can put it on the timeline.
 */
async function restoreShippedQtyOnRefusal(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  lotIds: readonly string[],
  actorId: string | null,
): Promise<{ restored: number; error: string | null }> {
  if (lotIds.length === 0) return { restored: 0, error: null };
  const { data, error } = await admin
    .from("inventory_lots")
    .select("id, shipped_qty")
    .in("id", [...lotIds])
    .not("shipped_qty", "is", null);
  if (error) return { restored: 0, error: isMissingCountColumns(error) ? null : error.message };
  let restored = 0;
  for (const r of (data ?? []) as { id: string; shipped_qty: number | string }[]) {
    const shipped = Number(r.shipped_qty);
    const { error: uErr } = await admin
      .from("inventory_lots")
      .update({ received_qty: shipped, on_hand_qty: shipped, shipped_qty: null, short_reason_code: null, short_reason: null, updated_by: actorId })
      .eq("id", r.id)
      .not("status", "in", "(active,sold_out)");
    if (uErr) return { restored, error: uErr.message };
    restored += 1;
  }
  return { restored, error: null };
}

/**
 * Fix Phase 3.1 (G-16, F-04-1, owner D29) — "18 of 20". A manager enters the
 * dock count for ONE staged line. The pure planDockCount decides (counted <=
 * manifest; 0 = refuse the whole line; equal = clear an earlier short count;
 * a reason for the refused part). A short count rewrites received_qty /
 * on_hand_qty to the COUNTED quantity and keeps the manifest's in shipped_qty
 * (migration 0319), so Finalize, the receive adjustment, the CCRS
 * InventoryTransfer, the goods receipt and the vendor bill all follow the
 * count. Only while the delivery is open and the lot is still staged; the
 * write is guarded on the quantity it read (a second person's count in
 * between is refused, never overwritten). Timeline event + audit row.
 */
export async function setLotDockCount(
  manifestId: string,
  lotId: string,
  input: { counted: unknown; reasonCode?: string | null; reasonText?: string | null },
  actorId: string | null,
): Promise<{ ok: true; kind: "short" | "refuse_whole" | "clear"; note: string } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase service role not configured." };
  const admin = createSupabaseAdminClient();
  const { data: before, error: readErr } = await admin
    .from("inventory_lots")
    .select("id, manifest_id, product_name, lot_code, unit, received_qty, on_hand_qty, shipped_qty, short_reason_code, short_reason, status, disposition")
    .eq("id", lotId)
    .eq("manifest_id", manifestId)
    .maybeSingle();
  if (readErr) {
    return {
      ok: false,
      error: isMissingCountColumns(readErr)
        ? "Migration 0319 is not applied yet, so a short count cannot be saved. Nothing was changed: refuse the whole short line for now (SOP-04 \u00a74.11)."
        : `The line could not be read: ${readErr.message}`,
    };
  }
  if (!before) return { ok: false, error: "That line is not on this delivery." };
  const lot = before as {
    id: string;
    product_name: string | null;
    lot_code: string | null;
    unit: string | null;
    received_qty: number | string | null;
    on_hand_qty: number | string | null;
    shipped_qty: number | string | null;
    short_reason_code: string | null;
    short_reason: string | null;
    status: string;
    disposition: string | null;
  };
  const { data: m, error: mErr } = await admin.from("inbound_manifests").select("status").eq("id", manifestId).maybeSingle();
  if (mErr) return { ok: false, error: `The delivery could not be read: ${mErr.message}` };
  const mStatus = (m as { status: string | null } | null)?.status ?? null;
  if (mStatus !== "pending" && mStatus !== "in_transit" && mStatus !== "received") {
    return { ok: false, error: "This delivery is already finalized. A count can only be entered before Finalize." };
  }
  const receivedBefore = Number(lot.received_qty ?? 0);
  const plan = planDockCount(
    {
      receivedQty: receivedBefore,
      shippedQty: lot.shipped_qty == null ? null : Number(lot.shipped_qty),
      status: lot.status,
      disposition: lot.disposition,
    },
    input,
  );
  if (!plan.ok) return { ok: false, error: plan.error };

  const label = lot.product_name || lot.lot_code || "A line";
  const nowIso = new Date().toISOString();
  let patch: Record<string, unknown>;
  let eventType: string;
  let note: string;
  if (plan.kind === "short") {
    patch = {
      received_qty: plan.counted,
      on_hand_qty: plan.counted,
      shipped_qty: plan.shipped,
      short_reason_code: plan.reasonCode,
      short_reason: plan.reasonText,
      counted_by: actorId,
      counted_at: nowIso,
      disposition: "accepted",
      dispositioned_by: actorId,
      dispositioned_at: nowIso,
      updated_by: actorId,
    };
    eventType = COUNT_SHORT_EVENT;
    note = countShortNote(label, plan, lot.unit);
  } else if (plan.kind === "clear") {
    patch = {
      received_qty: plan.shipped,
      on_hand_qty: plan.shipped,
      shipped_qty: null,
      short_reason_code: null,
      short_reason: null,
      counted_by: actorId,
      counted_at: nowIso,
      updated_by: actorId,
    };
    eventType = COUNT_SHORT_CLEARED_EVENT;
    note = countClearedNote(label, plan.shipped, lot.unit);
  } else {
    // Counted 0: nothing of this line came in. The existing whole-line
    // refusal (never received, nothing filed), with the manifest quantity put
    // back so the refused lot reads what the vendor shipped.
    patch = {
      received_qty: plan.shipped,
      on_hand_qty: plan.shipped,
      shipped_qty: null,
      short_reason_code: null,
      short_reason: null,
      counted_by: actorId,
      counted_at: nowIso,
      disposition: "rejected_at_dock",
      reject_reason_code: plan.reasonCode,
      reject_reason: `Counted 0 of ${fmtCountQty(plan.shipped)} \u2014 ${plan.reasonText}`.slice(0, 2000),
      dispositioned_by: actorId,
      dispositioned_at: nowIso,
      updated_by: actorId,
    };
    eventType = "note";
    note = `${label}: counted 0 of ${fmtCountQty(plan.shipped)} shipped, so the whole line is refused at the dock (${plan.reasonText}).`;
  }
  const { data: written, error: wErr } = await admin
    .from("inventory_lots")
    .update(patch)
    .eq("id", lotId)
    .eq("manifest_id", manifestId)
    .in("status", ["quarantine", "pending"])
    .eq("received_qty", receivedBefore)
    .select("id");
  if (wErr) {
    return {
      ok: false,
      error: isMissingCountColumns(wErr)
        ? "Migration 0319 is not applied yet, so a short count cannot be saved. Nothing was changed (SOP-04 \u00a74.11)."
        : `The count was not saved: ${wErr.message}`,
    };
  }
  if (!written || (written as unknown[]).length !== 1) {
    return { ok: false, error: "The line changed while you were counting (someone else saved a count, or it was finalized). Nothing was saved: reload and count again." };
  }
  await logManifestEvent(manifestId, eventType, note, actorId);
  const { error: auditErr } = await admin.from("audit_logs").insert({
    actor_id: actorId,
    action: `inventory_lot.dock_count_${plan.kind}`,
    entity_type: "inventory_lot",
    entity_id: lotId,
    before_json: {
      received_qty: lot.received_qty,
      on_hand_qty: lot.on_hand_qty,
      shipped_qty: lot.shipped_qty,
      short_reason_code: lot.short_reason_code,
      disposition: lot.disposition,
    },
    after_json: patch,
  });
  if (auditErr) console.error("[intake-store] dock count audit row failed:", auditErr.message);
  return { ok: true, kind: plan.kind, note };
}

/**
 * Fix Phase 3.1 (0319): the short counts of a delivery's lines. A SEPARATE
 * read so the receiving page keeps working before 0319 is applied
 * (absent = the columns are missing). Any other read error is returned as
 * an error, never as "no short lines".
 */
export async function listLotShortCounts(
  manifestId: string,
): Promise<
  | { kind: "absent" }
  | { kind: "error"; error: string }
  | { kind: "loaded"; byLot: Map<string, { shippedQty: number; reason: string | null }> }
> {
  if (!isSupabaseServiceConfigured) return { kind: "absent" };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("inventory_lots")
    .select("id, shipped_qty, short_reason")
    .eq("manifest_id", manifestId)
    .not("shipped_qty", "is", null);
  if (error) return isMissingCountColumns(error) ? { kind: "absent" } : { kind: "error", error: error.message };
  const byLot = new Map<string, { shippedQty: number; reason: string | null }>();
  for (const r of (data ?? []) as { id: string; shipped_qty: number | string | null; short_reason: string | null }[]) {
    if (r.shipped_qty == null) continue;
    byLot.set(r.id, { shippedQty: Number(r.shipped_qty), reason: r.short_reason });
  }
  return { kind: "loaded", byLot };
}

/**
 * H16b Samples Slice B — PRE-FLIGHT incoming trade-sample cap check.
 *
 * WAC 314-55-096(1)(f)(ii): a processor may transfer no more than 120 sample
 * units per quarter to a given retailer. Slice A auto-records EVERY accepted
 * sample line as an incoming trade_sample_events row, so we cannot partially
 * accept sample lines through this flow — the only way to guarantee the cap is
 * never breached is to refuse the WHOLE finalize BEFORE anything activates when
 * accepting this manifest would push the vendor over 120 units this quarter.
 *
 * This mirrors EXACTLY what Slice A will seed, so the pre-flight and the ledger
 * never disagree:
 *   • only is_sample = true lots that are being ACCEPTED (disposition is not
 *     rejected_at_dock) count;
 *   • a "dirty" lot that the activation gate would HOLD in quarantine never goes
 *     live and Slice A never seeds it, so it does NOT count here either;
 *   • a line whose LCB type/name doesn't map to a lawful cannabis sample product
 *     (accessory/merch) is skipped (product_type null), matching Slice A;
 *   • a lot that ALREADY has an incoming event (idempotent re-finalize) is NOT
 *     re-counted, so re-running finalize on an already-accepted manifest never
 *     falsely blocks.
 *
 * The block honors the owner-tunable settings: it only hard-blocks when
 * `enforce && hardBlock` are on (evaluateCap.block). Warn-only mode never blocks.
 * A manifest with zero addable sample units is never blocked.
 *
 * Returns the cap evaluation (or null when there is nothing to check / Supabase
 * is not configured). `blocked` is true only when the finalize must be refused.
 */
export async function preflightManifestSampleCap(
  manifestId: string,
): Promise<{
  blocked: boolean;
  addUnits: number;
  message: string | null;
  /** H16b vendor-notice: numbers + identity the notice/email needs. Additive. */
  usedUnits: number;
  capUnits: number;
  processorName: string | null;
  quarterKey: string;
  vendorId: string | null;
} | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();

  // Supplying processor (vendor) + the quarter this accept would land in.
  const { data: m } = await admin
    .from("inbound_manifests")
    .select("vendor_id, vendor_label, accepted_at")
    .eq("id", manifestId)
    .maybeSingle();
  const processorName: string = ((m?.vendor_label as string | null) ?? "").trim();
  const vendorId = (m?.vendor_id as string | null) ?? null;
  // Quarter of the (pending) accept date: use the manifest's accepted_at if it
  // already has one (re-finalize), else today — the same rule Slice A uses.
  const acceptedIso = (m?.accepted_at as string | null) ?? new Date().toISOString();
  const quarterKey = quarterKeyFromYmd(acceptedIso.slice(0, 10));

  // Every sample line on this manifest, with the fields the activation gate and
  // the product-type mapper need. We look at ALL non-terminal lots (the ones a
  // finalize could still flip to active), not just those already active.
  const { data: lots } = await admin
    .from("inventory_lots")
    .select(
      "id, product_name, inventory_type, received_qty, is_sample, status, disposition, ccrs_inventory_external_id, lab_result_id, lab_results ( passed )",
    )
    .eq("manifest_id", manifestId)
    .eq("is_sample", true);
  type PreflightLotRow = {
    id: string;
    product_name: string | null;
    inventory_type: string | null;
    received_qty: number | null;
    is_sample: boolean;
    status: string;
    disposition: string | null;
    ccrs_inventory_external_id: string | null;
    lab_result_id: string | null;
    lab_results: { passed: boolean | null } | { passed: boolean | null }[] | null;
  };
  const rows = (lots as PreflightLotRow[] | null) ?? [];
  // Nothing addable → never blocked; identity fields carried for a uniform shape.
  const nothingToAdd = {
    blocked: false,
    addUnits: 0,
    message: null,
    usedUnits: 0,
    capUnits: 0,
    processorName: processorName || null,
    quarterKey,
    vendorId,
  };
  if (rows.length === 0) return nothingToAdd;

  // Only lines that will actually be ACCEPTED (not refused at dock).
  const accepting = rows.filter((r) => r.disposition !== "rejected_at_dock");
  if (accepting.length === 0) return nothingToAdd;

  // A dirty lot the activation gate would HOLD never goes live — exclude it, so
  // the pre-flight counts exactly what Slice A will seed (clean, activatable).
  const facts: LotGateFacts[] = accepting.map((r) => {
    const lab = Array.isArray(r.lab_results) ? r.lab_results[0] : r.lab_results;
    return {
      id: r.id,
      label: r.product_name || null,
      ccrsExternalId: r.ccrs_inventory_external_id,
      hasLabResult: r.lab_result_id != null,
      labPassed: lab ? lab.passed : null,
    };
  });
  const canActivate = new Map<string, boolean>();
  for (const v of evaluateLotBatchActivation(facts).verdicts) canActivate.set(v.lotId, v.canActivate);

  // Idempotency: lots that already have an incoming event were counted before —
  // never re-count them (re-finalize must not falsely block).
  const acceptIds = accepting.map((r) => r.id);
  const { data: existing } = await admin
    .from("trade_sample_events")
    .select("lot_id")
    .eq("direction", "incoming")
    .in("lot_id", acceptIds);
  const alreadySeeded = new Set(
    ((existing as { lot_id: string | null }[] | null) ?? [])
      .map((e) => e.lot_id)
      .filter((x): x is string => !!x),
  );

  // Reduce each accepting sample lot to the fields the PURE cap core needs, then
  // let the core do the deterministic summation + block decision (same rules the
  // Slice A ledger uses, so pre-flight and ledger can never disagree).
  const lines: IntakeSampleLine[] = accepting.map((lot) => ({
    receivedQty: Number(lot.received_qty) || 0,
    rejectedAtDock: false, // `accepting` already excludes rejected_at_dock
    canActivate: canActivate.get(lot.id) !== false,
    alreadyRecorded: alreadySeeded.has(lot.id),
    productType: sampleProductTypeForLine({
      productName: lot.product_name,
      inventoryType: lot.inventory_type,
    }),
  }));

  // Evaluate against the vendor's existing quarter usage + owner settings.
  const settings = await getSampleSettings();
  const usedUnits = await incomingUnitsForProcessor(processorName, quarterKey);
  const verdict = evaluateIntakeSampleCap({ lines, usedUnits, settings });
  return {
    blocked: verdict.blocked,
    addUnits: verdict.addUnits,
    message: verdict.message,
    usedUnits,
    capUnits: verdict.capUnits,
    processorName: processorName || null,
    quarterKey,
    vendorId,
  };
}

/**
 * H16b Samples vendor-notice: gather everything the processor-facing sample-cap
 * notice + its email need for a manifest whose finalize was refused by the
 * incoming cap. Reuses preflightManifestSampleCap (single source of truth for
 * the numbers) and looks up the vendor's email + the manifest number.
 *
 * Returns null when Supabase is not configured. `blocked` echoes the pre-flight
 * so the caller can refuse to send a notice for a manifest that would not
 * actually be over cap (defense against a stale banner / double click).
 */
export async function gatherSampleCapNotice(manifestId: string): Promise<
  | {
      blocked: boolean;
      vendorEmail: string | null;
      notice: SampleCapNoticeInput;
    }
  | null
> {
  if (!isSupabaseServiceConfigured) return null;
  const cap = await preflightManifestSampleCap(manifestId);
  if (!cap) return null;
  const admin = createSupabaseAdminClient();

  // Manifest number (vendor's reference) for the notice.
  const { data: m } = await admin
    .from("inbound_manifests")
    .select("manifest_number")
    .eq("id", manifestId)
    .maybeSingle();
  const manifestNumber = ((m?.manifest_number as string | null) ?? "").trim() || null;

  // Vendor email (owner-approved: TO the vendor when on file, else internal only).
  let vendorEmail: string | null = null;
  if (cap.vendorId) {
    const { data: v } = await admin
      .from("vendors")
      .select("email")
      .eq("id", cap.vendorId)
      .maybeSingle();
    vendorEmail = ((v?.email as string | null) ?? "").trim() || null;
  }

  return {
    blocked: cap.blocked,
    vendorEmail,
    notice: {
      processorName: cap.processorName,
      usedUnits: cap.usedUnits,
      capUnits: cap.capUnits,
      addUnits: cap.addUnits,
      quarterKey: cap.quarterKey,
      manifestNumber,
    },
  };
}

/**
 * Finalize a manifest after per-lot dispositions are set: activate ACCEPTED lots
 * (quarantine → active + a `receive` adjustment), leave REJECTED lots out of
 * inventory (status `rejected`, never destroyed), seed drafts + archive COAs for
 * the accepted set only, and stamp the manifest's derived status + counts
 * (accepted | rejected | partially_accepted).
 *
 * Any lot left `pending` is treated as ACCEPTED by default (an employee who
 * finalizes without explicitly rejecting a line is accepting it). Callers that
 * want stricter behavior can require all lots to be dispositioned first.
 *
 * H16b Samples Slice B: BEFORE any lot is activated, a pre-flight incoming
 * trade-sample cap check runs (preflightManifestSampleCap). If accepting this
 * manifest would push the supplying processor over the 120-unit/quarter cap AND
 * enforcement is on (enforce && hardBlock), the ENTIRE finalize is refused
 * (returns ok:false) so nothing activates and no sample event is recorded.
 */
export async function finalizeManifestDispositions(
  manifestId: string,
  actorId: string | null,
  opts?: {
    /**
     * SLICE 101 — the owner's rule: when the finalize is PARTIAL (some lines
     * refused at dock or held dirty in quarantine) a note explaining why is
     * MANDATORY for the audit trail. Validated BEFORE any lot is touched.
     */
    partialNote?: string | null;
    /**
     * Fix Phase 3.2b (F-04-11): the person ticked "The missing lines go back
     * with the driver". Needed only when lines did not save at staging
     * (lot_insert_failed events); without it such a finalize is refused
     * before any lot is touched.
     */
    missingLinesConfirmed?: boolean;
  },
): Promise<
  | {
      ok: true;
      derivedStatus: "accepted" | "rejected" | "partially_accepted";
      activated: number;
      rejected: number;
      draftsCreated: number;
      /** Slice 107: accepted lots BLOCKED from going live because they were dirty. */
      blocked: LotGateVerdict[];
    }
  | { ok: false; error: string }
> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  // H17 — accept-time vendor repair. Manifests staged BEFORE the resolver
  // upgrade (or while the vendors table was missing the sender) carry
  // vendor_id NULL, so their lots → catalog drafts would get no vendor_name
  // and vendor-axis mastering couldn't group them. Re-run the full resolution
  // ladder now (license → name → alias → normalized → auto-create draft
  // vendor) and back-fill the manifest + its lots. Best-effort — a lookup
  // hiccup never blocks the finalize.
  try {
    const { data: mv } = await admin
      .from("inbound_manifests")
      .select("vendor_id, vendor_label")
      .eq("id", manifestId)
      .maybeSingle();
    const mvRow = mv as { vendor_id: string | null; vendor_label: string | null } | null;
    if (mvRow && !mvRow.vendor_id && (mvRow.vendor_label ?? "").trim()) {
      const repairedId = await resolveOrCreateVendor(admin, mvRow.vendor_label, null, actorId);
      if (repairedId) {
        await admin
          .from("inbound_manifests")
          .update({ vendor_id: repairedId, updated_by: actorId })
          .eq("id", manifestId);
        await admin
          .from("inventory_lots")
          .update({ vendor_id: repairedId, updated_by: actorId })
          .eq("manifest_id", manifestId)
          .is("vendor_id", null);
        await logManifestEvent(
          manifestId,
          "vendor_link",
          `Vendor linked at accept time: "${mvRow.vendor_label}" → vendors row ${repairedId} (was unlinked at staging).`,
          actorId,
        );
      }
    }
  } catch (err) {
    console.error("[intake-store] accept-time vendor repair failed:", err);
  }

  // H16b Samples Slice B: HARD-BLOCK the whole finalize BEFORE touching any lot
  // if accepting this manifest's sample lines would exceed the supplying
  // processor's 120-unit/quarter incoming cap (WAC 314-55-096(1)(f)(ii)).
  // Nothing activates and no sample event is recorded when this trips. A
  // best-effort guard failure never breaks a normal (non-sample) finalize.
  try {
    const capCheck = await preflightManifestSampleCap(manifestId);
    if (capCheck?.blocked) {
      await logManifestEvent(
        manifestId,
        "sample_cap_block",
        `Finalize refused: accepting would exceed the processor's quarterly sample cap. ${capCheck.message ?? ""}`.trim(),
        actorId,
      );
      return {
        ok: false,
        error: capCheck.message ?? "Blocked: this would exceed the processor's quarterly sample cap.",
      };
    }
  } catch (err) {
    console.error("[intake-store] preflightManifestSampleCap failed:", err);
  }

  // Slice 107: pull the compliance-critical fields so a "dirty" lot (no CCRS
  // identifier, no COA on record, or a FAILED lab result) can NEVER be flipped
  // to active/sellable. lab_results is joined for its pass/fail flag.
  const { data: lots } = await admin
    .from("inventory_lots")
    .select(
      "id, product_name, lot_code, received_qty, status, disposition, ccrs_inventory_external_id, lab_result_id, lab_results ( passed )",
    )
    .eq("manifest_id", manifestId);
  type LotRow = {
    id: string;
    product_name: string | null;
    lot_code: string | null;
    received_qty: number;
    status: string;
    disposition: string | null;
    ccrs_inventory_external_id: string | null;
    lab_result_id: string | null;
    lab_results: { passed: boolean | null } | { passed: boolean | null }[] | null;
  };
  const rows = (lots as LotRow[] | null) ?? [];

  // Evaluate every lot the reviewer is ACCEPTING against the activation gate.
  const gateByLotId = new Map<string, LotGateVerdict>();
  {
    const acceptedRows = rows.filter(
      (r) => (r.disposition === "rejected_at_dock" ? "rejected_at_dock" : "accepted") === "accepted",
    );
    const facts: LotGateFacts[] = acceptedRows.map((r) => {
      const lab = Array.isArray(r.lab_results) ? r.lab_results[0] : r.lab_results;
      return {
        id: r.id,
        label: r.product_name || r.lot_code || null,
        ccrsExternalId: r.ccrs_inventory_external_id,
        hasLabResult: r.lab_result_id != null,
        labPassed: lab ? lab.passed : null,
      };
    });
    for (const v of evaluateLotBatchActivation(facts).verdicts) gateByLotId.set(v.lotId, v);
  }
  const blocked: LotGateVerdict[] = [];
  let partialNote: string | null = null;
  // Fix Phase 3.2b (F-04-3): lines nobody pressed Accept or Reject on. They
  // are accepted (by design, R31); the count goes on the timeline.
  const undecidedAccepted = rows.filter((r) => r.disposition !== "rejected_at_dock" && r.disposition !== "accepted").length;

  // Fix Phase 3.1 (G-16): the lines counted short at the dock ("18 of 20").
  // received_qty already holds the COUNT (setLotDockCount); shipped_qty keeps
  // the manifest's. A failed read refuses the finalize before any lot is
  // touched: the partial-note rule and the timeline depend on it.
  const shortRead = await listLotShortCounts(manifestId);
  if (shortRead.kind === "error") {
    return { ok: false, error: `The dock counts could not be read, so nothing was finalized: ${shortRead.error}` };
  }
  const shortByLot = shortRead.kind === "loaded" ? shortRead.byLot : new Map<string, { shippedQty: number; reason: string | null }>();

  // Fix Phase 3.2b (F-04-11): lines from the vendor's manifest that did not
  // save at staging are not on the screen and can never become inventory.
  // Refused until the person confirms they go back with the driver; an
  // unreadable timeline refuses too (never read as "nothing missing").
  const failRead = await admin
    .from("manifest_events")
    .select("event_type, note")
    .eq("manifest_id", manifestId)
    .eq("event_type", LOT_INSERT_FAILED_EVENT);
  if (failRead.error) {
    return { ok: false, error: `The delivery's timeline could not be read, so nothing was finalized: ${failRead.error.message}` };
  }
  const missingLines = openStagingFailures((failRead.data as { event_type: string; note: string | null }[] | null) ?? []).lines;
  const missingGate = missingLinesGate(missingLines, opts?.missingLinesConfirmed === true);
  if (!missingGate.ok) return { ok: false, error: missingGate.error };

  const shortGoingIn: ShortLine[] = [];
  for (const r of rows) {
    const s = shortByLot.get(r.id);
    if (!s || r.disposition === "rejected_at_dock") continue;
    shortGoingIn.push({ label: r.product_name || r.lot_code || r.id, shipped: s.shippedQty, counted: Number(r.received_qty), reason: s.reason });
  }

  // SLICE 101 — PREDICT the outcome from the same facts the loop below uses,
  // BEFORE any lot is touched: a partial finalize (mixed accept/refuse, or any
  // dirty lot held) requires the mandatory why-partial note. Failing validation
  // here leaves every lot and the manifest completely untouched.
  {
    let willActivate = 0;
    let willReject = 0;
    let willBlock = 0;
    for (const lot of rows) {
      const decided = lot.disposition === "rejected_at_dock" ? "rejected_at_dock" : "accepted";
      if (decided === "accepted") {
        const gate = gateByLotId.get(lot.id);
        if (gate && !gate.canActivate) willBlock += 1;
        else willActivate += 1;
      } else {
        willReject += 1;
      }
    }
    // Fix Phase 3.2b: lines that went back because they did not save make
    // the delivery partial, exactly like a line counted short.
    const predictedStatus = statusWithShortLines(
      deriveManifestStatus(willActivate, willReject, willBlock),
      shortGoingIn.length + missingLines,
    );
    const noteCheck = normalizePartialNote(
      opts?.partialNote,
      predictedStatus === "partially_accepted",
    );
    if (!noteCheck.ok) return { ok: false, error: noteCheck.error };
    partialNote = noteCheck.note;
  }

  let activated = 0;
  let rejected = 0;
  // W6: lots flipped quarantine/pending → active IN THIS RUN. A lot leaves
  // quarantine exactly once, so auto-receiving only THESE ids keeps the linked
  // PO's received quantities idempotent across re-finalizes.
  const activatedLotIds: string[] = [];
  const rejectedLotIds: string[] = [];
  // R25 A: accepted lots HELD in quarantine in this run. They were physically
  // received and accepted (disposition "accepted"), so they get the received
  // date too; only their sellability is held.
  const heldLotIds: string[] = [];
  // SLICE 103 — the old loop awaited TWO round-trips PER LOT (update +
  // adjustment insert), so a 28-line manifest paid ~56 sequential database
  // trips before the follow-up chores even started (the owner: "the finalize
  // button takes a few minutes to process"). This pass only CLASSIFIES; the
  // identical-payload writes are batched below (one .in() update for the
  // activations, ONE bulk adjustments insert, one .in() update for the
  // rejections). Blocked lots keep per-lot updates because each carries its
  // own gate-reason note — and a blocked lot is the rare case.
  for (const lot of rows) {
    const decided = lot.disposition === "rejected_at_dock" ? "rejected_at_dock" : "accepted";
    if (decided === "accepted") {
      const gate = gateByLotId.get(lot.id);
      // HARD GATE (Slice 107): a dirty lot is held in quarantine, never activated.
      if (gate && !gate.canActivate) {
        blocked.push(gate);
        if (lot.status === "quarantine" || lot.status === "pending") {
          await admin
            .from("inventory_lots")
            .update({
              // Keep it OUT of sellable inventory. Record the accept intent but
              // do not change status to active.
              disposition: "accepted",
              updated_by: actorId,
              notes: `Held in quarantine — cannot go live: ${gate.reasons
                .map((r) => r.message)
                .join(" ")}`.slice(0, 2000),
            })
            .eq("id", lot.id);
          heldLotIds.push(lot.id);
        }
        continue;
      }
      // Only activate CLEAN lots that are still in quarantine (idempotent).
      if (lot.status === "quarantine" || lot.status === "pending") {
        activatedLotIds.push(lot.id);
      }
      activated += 1;
    } else {
      // Refused at dock: never received. Mark rejected; never destroy.
      if (lot.status !== "active" && lot.status !== "sold_out") {
        rejectedLotIds.push(lot.id);
      }
      rejected += 1;
    }
  }

  // SLICE 103 — batched writes: the payloads are identical per group, so one
  // .in() statement replaces N sequential .eq() statements, and the receive
  // adjustments land as a SINGLE bulk insert (per-lot qty preserved).
  if (activatedLotIds.length > 0) {
    const qtyByLot = new Map(rows.map((r) => [r.id, r.received_qty]));
    // Fix Phase 3.1: a short-counted lot's received_qty IS the dock count, so
    // the receive adjustment is the counted quantity; its note says so.
    const shortForLot = (lotId: string) => {
      const s = shortByLot.get(lotId);
      return s ? { shipped: s.shippedQty, counted: Number(qtyByLot.get(lotId) ?? 0) } : null;
    };
    await admin
      .from("inventory_lots")
      .update({ status: "active", disposition: "accepted", updated_by: actorId })
      .in("id", activatedLotIds);
    await admin.from("inventory_adjustments").insert(
      activatedLotIds.map((lotId) => ({
        lot_id: lotId,
        qty_delta: qtyByLot.get(lotId) ?? 0,
        reason: "receive",
        note: receiveAdjustmentNote(shortForLot(lotId)),
        actor_id: actorId,
      })),
    );
  }
  if (rejectedLotIds.length > 0) {
    await admin
      .from("inventory_lots")
      .update({ status: "rejected", dispositioned_at: nowIso, updated_by: actorId })
      .in("id", rejectedLotIds);
  }

  // R25 A: THE RECEIVED DATE. Owner: "The receive date should be the date the
  // manifest was accepted into the system via receiving." Before this, no
  // intake path ever wrote received_on (0214), so every intake lot read as
  // unknown and CCRS fell back to created_at (the STAGING instant). Planned by
  // the pure intake-lot-facts-core: the Pacific day of THIS accept instant
  // (nowIso, the same instant stamped as accepted_at below), source
  // "manifest". FILL-ONLY: `.is("received_on", null)` means a date a person
  // typed, or the POS export supplied, is never overwritten, and a
  // re-finalize never moves a date already set. Best-effort: the stock is
  // already active, so a failure is put on the manifest timeline (the owner's
  // received-date worklist still lists the lot) instead of failing the accept.
  const receivedStamp = planReceivedOnStamp({
    acceptedAtIso: nowIso,
    todayPacific: pacificToday(),
    lotIds: [...activatedLotIds, ...heldLotIds],
  });
  if (receivedStamp.write) {
    try {
      const { error: recErr } = await admin
        .from("inventory_lots")
        .update(receivedStamp.patch)
        .in("id", receivedStamp.lotIds)
        .is("received_on", null);
      if (recErr) {
        await logManifestEvent(
          manifestId,
          RECEIVED_DATE_STAMP_ERROR_EVENT,
          isMissingReceivedOnColumns(recErr)
            ? "The received date could not be saved on the accepted lots: the received-date columns are not in the database yet (migration 0214)."
            : `The received date could not be saved on the accepted lots: ${String(recErr.message ?? "").slice(0, 300)}`,
          actorId,
        );
      }
    } catch (err) {
      await logManifestEvent(
        manifestId,
        RECEIVED_DATE_STAMP_ERROR_EVENT,
        `The received date could not be saved on the accepted lots: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400),
        actorId,
      );
    }
  }

  // R34: EXPIRATION RULES. Lots that arrived with no document expiration date
  // (manifest / JSON / COA) get the owner's category / type rule date the
  // moment they are accepted. FILL-ONLY: only blank dates are written (the
  // per-row WHERE guard is `.is("expires_on", null)`), so a vendor date, a
  // typed date or any earlier rule date is never touched, and override is
  // never used here. Best-effort and silent before migration 0253: the stock
  // is already active, so a failure goes on the manifest timeline and the
  // owner can re-run it from Inventory -> Expiration rules.
  {
    const expiryLotIds = [...activatedLotIds, ...heldLotIds];
    if (expiryLotIds.length > 0) {
      try {
        const res = await applyExpiryRules(
          { overrideManual: false, fillOnly: true, lotIds: expiryLotIds },
          actorId,
        );
        const msg = intakeExpiryNote(
          res.ok
            ? { ok: true, written: res.written, changed: res.changed, failed: res.failed, considered: expiryLotIds.length }
            : { ok: false, migrated: res.migrated, error: res.error },
        );
        if (msg) await logManifestEvent(manifestId, msg.event, msg.note, actorId);
      } catch (err) {
        const msg = intakeExpiryNote({ ok: false, migrated: true, error: err instanceof Error ? err.message : String(err) });
        if (msg) await logManifestEvent(manifestId, msg.event, msg.note, actorId);
      }
    }
  }

  // derivedStatus reflects what actually happened. If lots were accepted but
  // HELD (blocked) while nothing cleanly activated or was refused, the manifest
  // is only "partially_accepted" (some product is stuck in quarantine awaiting a
  // fix) rather than being falsely stamped "rejected". SLICE 101: the shared
  // pure derivation (intake-disposition-core) — the SAME function the pre-flight
  // note check used above, so prediction and outcome can never disagree.
  const derivedStatus = statusWithShortLines(
    deriveManifestStatus(activated, rejected, blocked.length),
    shortGoingIn.length + missingLines,
  );

  const { error } = await admin
    .from("inbound_manifests")
    .update({
      status: derivedStatus,
      accepted_at: activated > 0 ? nowIso : null,
      rejected_at: rejected > 0 ? nowIso : null,
      accepted_lot_count: activated,
      rejected_lot_count: rejected,
      updated_by: actorId,
      // SLICE 101 — the why-partial note also lives on the manifest row itself
      // (existing notes column, no migration); only written when present so a
      // clean accept never touches whatever notes the row already carries.
      ...(partialNote ? { notes: `Partial acceptance: ${partialNote}`.slice(0, 2000) } : {}),
    })
    .eq("id", manifestId);
  if (error) return { ok: false, error: error.message };

  const blockedNote =
    blocked.length > 0
      ? ` ${blocked.length} accepted lot(s) HELD in quarantine (cannot go live): ${blocked
          .map((v) => `${v.label ?? v.lotId} [${v.reasons.map((r) => r.code).join(",")}]`)
          .join("; ")}.`
      : "";
  // SLICE 101 — the mandatory why-partial note lands on the permanent timeline
  // (audit trail), attributed to the reviewer.
  const whyPartial = partialNote ? ` Why partial: ${partialNote}` : "";
  await logManifestEvent(
    manifestId,
    derivedStatus,
    `Finalized: ${activated} activated, ${rejected} refused at dock.${finalizeShortSummary(shortGoingIn)}${missingGate.note}${undecidedFinalizeNote(undecidedAccepted)}${blockedNote}${whyPartial} Refused lots never entered inventory; no CCRS filing (vendor to Update/Delete their manifest).`,
    actorId,
  );

  // Seed drafts + archive COAs only when something was accepted. Best-effort.
  // Task AK: report VERIFIED draft writes (not attempts) and surface real
  // insert failures on the manifest timeline — the old code counted unmatched
  // lots as "drafts created" even while every insert silently failed.
  let draftsCreated = 0;
  if (activated > 0) {
    // SLICE 103 — these six follow-up chores are independent of each other
    // (they only depend on the lot activations above, which are already
    // committed): drafts, COA archive (network!), KB write-back, usual
    // transport, sample ledger, PO auto-receive. The old code awaited them
    // one after another, so the finalize's wall-clock time was the SUM of
    // all six — with the COA downloads alone able to take 20s per
    // certificate. Now they run CONCURRENTLY (Promise.allSettled): the
    // finalize takes as long as the slowest chore instead of all of them
    // stacked, and every chore keeps its own best-effort error isolation —
    // one failing never touches the others, exactly like before.
    const [draftsRes, coasRes, kbRes, transportRes, samplesRes, poRes] =
      await Promise.allSettled([
        seedDraftsForManifest(manifestId, actorId),
        // R28: archive the COA PDFs, THEN read every certificate (the read
        // uses the archived copy when there is one). Chained inside one
        // fan-out slot so it still overlaps the other chores. Never rejects:
        // an archive failure is kept and the read still runs on the links.
        (async () => {
          const archive = await archiveCoasForManifest(manifestId).then(
            () => null,
            (reason: unknown) => reason,
          );
          const extract = await extractCoasForManifest(manifestId, actorId, { budgetMs: COA_EXTRACT_FINALIZE_BUDGET_MS }).catch(
            (reason: unknown) => ({ thrown: reason }) as const,
          );
          return { archiveError: archive, extract };
        })(),
        promoteManifestToKb(manifestId, actorId),
        rememberVendorUsualTransport(manifestId, actorId),
        seedIncomingSampleEvents(manifestId, actorId),
        autoReceiveManifestPo(manifestId, activatedLotIds),
      ]);
    if (draftsRes.status === "fulfilled") {
      const match = draftsRes.value;
      draftsCreated = match.draftsCreated;
      if (match.draftsFailed > 0) {
        await logManifestEvent(
          manifestId,
          "draft_seed_error",
          `Onboarding draft creation FAILED for ${match.draftsFailed} product(s): ${
            match.firstError ?? "unknown error"
          }. These received products will NOT appear under Inventory → Product Onboarding until re-finalized successfully.`,
          actorId,
        );
      }
    } else {
      console.error("[intake-store] seedDraftsForManifest failed:", draftsRes.reason);
    }
    if (coasRes.status === "rejected") {
      console.error("[intake-store] COA archive/read chain failed:", coasRes.reason);
    } else {
      if (coasRes.value.archiveError) {
        console.error("[intake-store] archiveCoasForManifest failed:", coasRes.value.archiveError);
      }
      // R28: the certificate read lands on the manifest timeline (counts,
      // what was deferred, what failed) so the owner sees it without logs.
      const ex = coasRes.value.extract;
      if ("thrown" in ex) {
        console.error("[intake-store] extractCoasForManifest failed:", ex.thrown);
        await logManifestEvent(
          manifestId,
          COA_EXTRACT_EVENT,
          `Lab certificates could not be read: ${ex.thrown instanceof Error ? ex.thrown.message : String(ex.thrown)}. Press Re-read lab certificate on a lot to try again.`,
          actorId,
        );
      } else {
        const note = coaExtractRunNote(ex);
        if (note) await logManifestEvent(manifestId, COA_EXTRACT_EVENT, note, actorId);
      }
    }
    // Slice H11a: KB write-back (name/strain/category/vendor + COA potency)
    // as DRAFTS via the non-destructive merge. Best-effort.
    // S05 / F-077: a KB write-back failure was console-only; it now lands on
    // the manifest timeline so the owner can see it and re-run the promote.
    if (kbRes.status === "rejected") {
      console.error("[intake-store] promoteManifestToKb failed:", kbRes.reason);
      await logManifestEvent(manifestId, KB_WRITEBACK_ERROR_EVENT, kbWritebackErrorNote(kbRes.reason), actorId);
    } else if (!kbRes.value.ok) {
      await logManifestEvent(manifestId, KB_WRITEBACK_ERROR_EVENT, kbWritebackErrorNote(kbRes.value.error), actorId);
    }
    // S05: link lots + drafts to kb_products. Runs AFTER both the draft seed
    // and the KB write-back have settled (the write-back creates the rows we
    // link to), so it is deliberately OUTSIDE the concurrent fan-out. Never
    // throws; skipped when the stamp is switched off or seeding failed.
    if (draftsRes.status === "fulfilled" && draftsRes.value.lotIdentities) {
      await linkKbProductsToDrafts(manifestId, draftsRes.value.lotIdentities, actorId, {
        restockHints: draftsRes.value.restockHints ?? 0,
      });
    }
    // R30: the FIRST-PASS lab attach. The certificate read (coasRes) and the
    // draft seed (draftsRes) ran concurrently above, so this runs only after
    // BOTH settled: it marries every stored certificate fact (terpenes,
    // potency, cannabinoids, serving mg) to the manifest's onboarding rows and
    // teaches the strain library the flower terpenes (fill-only). Never
    // throws; the outcome lands on the manifest timeline.
    if (draftsRes.status === "fulfilled") {
      const labRun = await attachLabFactsToManifestDrafts(manifestId, actorId).catch((reason: unknown) => {
        console.error("[intake-store] attachLabFactsToManifestDrafts failed:", reason);
        return null;
      });
      const labNote = labRun ? labFactsAttachNote(labRun) : null;
      if (labNote) await logManifestEvent(manifestId, LAB_FACTS_ATTACH_EVENT, labNote, actorId);
    }
    // Slice H15e: remember this vendor's usual carrier/driver/vehicle.
    if (transportRes.status === "rejected") {
      console.error("[intake-store] rememberVendorUsualTransport failed:", transportRes.reason);
    }
    // H16b Samples Slice A: incoming trade-sample ledger (WAC 314-55-096).
    if (samplesRes.status === "rejected") {
      console.error("[intake-store] seedIncomingSampleEvents failed:", samplesRes.reason);
    }
    // W6: PO auto-receive for THIS run's activated lots (idempotent).
    if (poRes.status === "fulfilled") {
      if (poRes.value.attempted) {
        await logManifestEvent(manifestId, "po_auto_receive", poRes.value.note, actorId);
      }
    } else {
      console.error("[intake-store] autoReceiveManifestPo failed:", poRes.reason);
    }
    // Intake auto-carry + auto-publish (owner-approved Option 1): if this
    // manifest's products have already been APPROVED (priced) as onboarding
    // drafts, stage an intake-origin menu version (current live menu carried
    // forward + the new approved products) and publish it immediately — the
    // item-by-item human review already happened at draft approval. On a
    // publish hiccup (or a fact-review hold) the staged version waits in the
    // Publish command center (Admin → Publish Menu) as the manual fallback. No-op when there are no approved drafts yet (the usual case at
    // first finalize — the owner approves prices afterward and the approval
    // flow triggers this). Best-effort: a staging/publish hiccup must never
    // break intake finalization.
    try {
      const carry = await stageIntakeMenuVersionForManifest(manifestId, actorId);
      if (carry.staged) {
        const what = [
          carry.added > 0 ? `${carry.added} new product card(s)` : "",
          carry.merged > 0 ? `${carry.merged} restock/size option(s) merged into existing cards` : "",
        ]
          .filter(Boolean)
          .join(" and ");
        await logManifestEvent(
          manifestId,
          "menu_auto_carry",
          carry.published
            ? `Menu updated automatically: ${what} on top of ${carry.carried} live item(s) — live on the website + sellable at the register.`
            : carry.reason === CUTOVER_REASON
              ? `Staged a menu version but held it: ${what} on top of ${carry.carried} live item(s). ${CUTOVER_HOLD_COPY}`
            : carry.reason === "held-for-fact-review"
              ? `Staged a menu version but held it for a second look: ${what} on top of ${carry.carried} live item(s). ${FACT_HOLD_CARRY_COPY}`
              : `Staged a menu version for review: ${what} on top of ${carry.carried} live item(s). The automatic publish didn't finish — press Publish under Admin → Publish Menu to make them sellable on the website + POS.`,
          actorId,
        );
      }
    } catch (err) {
      console.error("[intake-store] stageIntakeMenuVersionForManifest failed:", err);
    }
  }

  return { ok: true, derivedStatus, activated, rejected, draftsCreated, blocked };
}

/**
 * H16b Samples Slice A — after a manifest is finalized, record every ACCEPTED
 * sample line as an INCOMING trade sample event (WAC 314-55-096). A sample line
 * is an inventory_lot with is_sample = true that is now `active` (accepted &
 * clean). Each becomes one trade_sample_events row:
 *   • direction     = 'incoming'
 *   • category      = 'trade' (a retailer's only sample category; IQC retired)
 *   • processor_name= the manifest's supplying vendor label
 *   • vendor_id     = the linked vendor (when known)
 *   • unit_count    = received_qty (the number of sample PACKAGES/units)
 *   • product_type  = mapped from the LCB inventory_type + name via the H16b-9
 *                     resolver (useable | concentrate | infused); lines that do
 *                     not map to a lawful cannabis sample product are skipped.
 *   • quarter_key   = the calendar quarter of the accept date
 *   • lot_id        = the source lot (also the IDEMPOTENCY key)
 *
 * DRAFTS-ONLY / SAFE: this writes to the sample LEDGER only; it does not touch
 * CCRS. It is idempotent — a lot that already has an incoming event is skipped —
 * so re-running finalize never double-counts. Slice A does NOT hard-block on the
 * 120/qtr cap; that enforcement is Slice B.
 */
export async function seedIncomingSampleEvents(
  manifestId: string,
  actorId: string | null,
): Promise<{ seeded: number; skipped: number }> {
  if (!isSupabaseServiceConfigured) return { seeded: 0, skipped: 0 };
  const admin = createSupabaseAdminClient();

  // Supplying processor (vendor) for the incoming rows.
  const { data: m } = await admin
    .from("inbound_manifests")
    .select("vendor_id, vendor_label, accepted_at")
    .eq("id", manifestId)
    .maybeSingle();
  const processorName: string | null = (m?.vendor_label as string | null) ?? null;
  const vendorId: string | null = (m?.vendor_id as string | null) ?? null;
  // Quarter is derived from the accept date (Pacific YMD slice of accepted_at),
  // falling back to today if the manifest has no accepted_at yet.
  const acceptedIso = (m?.accepted_at as string | null) ?? new Date().toISOString();
  const quarterKey = quarterKeyFromYmd(acceptedIso.slice(0, 10));

  // Only ACCEPTED (active) sample lots for this manifest.
  const { data: lots } = await admin
    .from("inventory_lots")
    .select("id, product_name, inventory_type, received_qty, is_sample, status")
    .eq("manifest_id", manifestId)
    .eq("is_sample", true)
    .eq("status", "active");
  type SampleLotRow = {
    id: string;
    product_name: string | null;
    inventory_type: string | null;
    received_qty: number | null;
    is_sample: boolean;
    status: string;
  };
  const rows = (lots as SampleLotRow[] | null) ?? [];
  if (rows.length === 0) return { seeded: 0, skipped: 0 };

  // Idempotency: which of these lots already have an incoming sample event?
  const lotIds = rows.map((r) => r.id);
  const { data: existing } = await admin
    .from("trade_sample_events")
    .select("lot_id")
    .eq("direction", "incoming")
    .in("lot_id", lotIds);
  const alreadySeeded = new Set(
    ((existing as { lot_id: string | null }[] | null) ?? [])
      .map((e) => e.lot_id)
      .filter((x): x is string => !!x),
  );

  let seeded = 0;
  let skipped = 0;
  for (const lot of rows) {
    if (alreadySeeded.has(lot.id)) {
      skipped += 1;
      continue;
    }
    const productType = sampleProductTypeForLine({
      productName: lot.product_name,
      inventoryType: lot.inventory_type,
    });
    // A line that isn't a lawful cannabis sample product (accessory/merch, or
    // an unmappable type) is not recorded to the sample ledger.
    if (!productType) {
      skipped += 1;
      continue;
    }
    const unitCount = Math.max(1, Math.trunc(Number(lot.received_qty) || 0));
    const { error } = await admin.from("trade_sample_events").insert({
      category: "trade",
      direction: "incoming",
      product_type: productType,
      unit_count: unitCount,
      quarter_key: quarterKey,
      processor_name: processorName,
      vendor_id: vendorId,
      lot_id: lot.id,
      from_sample_jar: false,
      note: "Auto-recorded from accepted vendor manifest sample line (H16b Slice A).",
      created_by: actorId,
    });
    if (error) {
      console.error("[intake-store] seedIncomingSampleEvents insert failed:", error.message);
      skipped += 1;
      continue;
    }
    seeded += 1;
  }
  return { seeded, skipped };
}

/**
 * Slice H15e — write an accepted manifest's carrier/driver/vehicle back to the
 * linked vendor as their "usual transport" (vendors.usual_transport, migration
 * 0100), merged so a field this manifest left blank keeps the previously-known
 * value. Per-shipment facts (departed/arrived/eta/route) are never remembered.
 * Best-effort by contract: callers wrap in try/catch; a missing column (0100
 * not applied yet) or a missing vendor link just logs a timeline note-free
 * no-op and must never break intake finalization.
 */
export async function rememberVendorUsualTransport(
  manifestId: string,
  actorId: string | null,
): Promise<{ remembered: boolean }> {
  if (!isSupabaseServiceConfigured) return { remembered: false };
  const admin = createSupabaseAdminClient();

  const { data: m } = await admin
    .from("inbound_manifests")
    .select(
      "vendor_id, vendor_label, transporter_name, transporter_license, driver_name, driver_license_number, vehicle_description, vehicle_plate, vehicle_vin",
    )
    .eq("id", manifestId)
    .maybeSingle();
  if (!m || !m.vendor_id) return { remembered: false };

  const incoming = usualTransportFromManifest(m);
  if (!incoming) return { remembered: false }; // nothing rememberable recorded

  const { data: v, error: vErr } = await admin
    .from("vendors")
    .select("usual_transport")
    .eq("id", m.vendor_id)
    .maybeSingle();
  // Column missing (migration 0100 not applied) or vendor gone: quiet no-op.
  if (vErr || !v) return { remembered: false };

  const merged = mergeUsualTransport(parseUsualTransport(v.usual_transport), incoming);
  const { error } = await admin
    .from("vendors")
    .update({
      usual_transport: merged,
      usual_transport_updated_at: new Date().toISOString(),
      updated_by: actorId,
    })
    .eq("id", m.vendor_id);
  if (error) return { remembered: false };

  await logManifestEvent(
    manifestId,
    "note",
    `Saved this delivery's carrier/driver/vehicle to ${m.vendor_label ?? "the vendor"}'s profile as their usual transport — it will be pre-suggested on their next manifest.`,
    actorId,
  );
  return { remembered: true };
}

/** Lots tied to a manifest, for the review screen. */
export async function listManifestLots(manifestId: string) {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("inventory_lots")
    .select(
      // SLICE 39: + unit_cost_minor_units for the intake review summary
      // (honest "confirm pricing" flags instead of a hardcoded null).
      // SLICE 18-0: + otherwise_taken so the review summary can tell "nobody
      // has classified this suppository yet" apart from "somebody already
      // answered". Without it the dock would nag about every lot forever,
      // which is how a compliance checklist becomes noise people scroll past.
      // S28: + ccrs_inventory_external_id so the manifest page's Issues tab
      // can say, per held lot, exactly what the activation gate is missing
      // (the same evaluateLotActivation the finalize uses — never a guess).
      "id, product_name, lot_code, received_qty, unit, pos_product_key, lab_result_id, status, expires_on, is_sample, strain_name, strain_type, category, inventory_type, disposition, reject_reason, reject_reason_code, unit_cost_minor_units, otherwise_taken, ccrs_inventory_external_id",
    )
    .eq("manifest_id", manifestId)
    .order("product_name", { ascending: true });
  return (
    (data as
      | {
          id: string;
          product_name: string | null;
          lot_code: string | null;
          received_qty: number;
          unit: string;
          pos_product_key: string | null;
          lab_result_id: string | null;
          status: string;
          expires_on: string | null;
          is_sample: boolean;
          strain_name: string | null;
          strain_type: string | null;
          // RAW LCB/CCRS classification as stored (untouched — for display/resolve only).
          category: string | null;
          inventory_type: string | null;
          disposition: string | null;
          reject_reason: string | null;
          reject_reason_code: string | null;
          unit_cost_minor_units: number | null;
          // SLICE 18-0: the human's answer to "is this taken otherwise into the
          // body?" — or null when nobody has been asked yet. The review summary
          // treats null as "still needs classifying" and a real boolean as
          // "answered, stop nagging". Keep it nullable: collapsing null into
          // false would silently mark every unasked lot as ordinary.
          otherwise_taken: boolean | null;
          /** S28: the CCRS InventoryExternalIdentifier (null until assigned). */
          ccrs_inventory_external_id: string | null;
        }[]
      | null) ?? []
  );
}

/**
 * SLICE 39: lab facts for the manifest review page's intake-review summary
 * (COA / failed-lab detection per staged lot). Only the columns the pure
 * adapter (intake-review-adapter.ts) needs. Read-only.
 */
export async function listLabFactsByIds(
  labIds: readonly string[],
): Promise<
  Map<
    string,
    {
      id: string;
      labtest_external_identifier: string | null;
      coa_url: string | null;
      thc_pct: number | null;
      total_thc_pct: number | null;
      cbd_pct: number | null;
      total_cbd_pct: number | null;
      potency_json: Record<string, number> | null;
      passed: boolean | null;
    }
  >
> {
  const out = new Map<
    string,
    {
      id: string;
      labtest_external_identifier: string | null;
      coa_url: string | null;
      thc_pct: number | null;
      total_thc_pct: number | null;
      cbd_pct: number | null;
      total_cbd_pct: number | null;
      potency_json: Record<string, number> | null;
      passed: boolean | null;
    }
  >();
  if (!isSupabaseServiceConfigured || labIds.length === 0) return out;
  const admin = createSupabaseAdminClient();
  const rows = await chunkedIn(labIds, async (chunk, from, to) => {
    const { data } = await admin
      .from("lab_results")
      .select(
        "id, labtest_external_identifier, coa_url, thc_pct, total_thc_pct, cbd_pct, total_cbd_pct, potency_json, passed",
      )
      .in("id", chunk as string[])
      .range(from, to);
    return (
      (data as
        | {
            id: string;
            labtest_external_identifier: string | null;
            coa_url: string | null;
            thc_pct: number | null;
            total_thc_pct: number | null;
            cbd_pct: number | null;
            total_cbd_pct: number | null;
            potency_json: Record<string, number> | null;
            passed: boolean | null;
          }[]
        | null) ?? []
    );
  });
  for (const r of rows) out.set(r.id, r);
  return out;
}

/**
 * Every lot line across ALL manifests, joined to its manifest number/vendor and
 * lab COA fields, for the intake Excel export (Slice 82 — "every field"). This
 * is a read-only reporting query; it is NOT paginated because the export is a
 * point-in-time snapshot the owner reconciles against CCRS.
 */
export type ManifestLotExportRow = {
  manifest_id: string | null;
  manifest_number: string | null;
  vendor_label: string | null;
  lot_id: string;
  product_name: string | null;
  strain_name: string | null;
  lot_code: string | null;
  category: string | null;
  inventory_type: string | null;
  pos_product_key: string | null;
  received_qty: number;
  on_hand_qty: number;
  unit: string;
  unit_weight: number | null;
  unit_weight_uom: string | null;
  unit_cost_minor_units: number | null;
  is_sample: boolean;
  is_medical: boolean;
  status: string;
  disposition: string | null;
  reject_reason_code: string | null;
  reject_reason: string | null;
  expires_on: string | null;
  lab_result_id: string | null;
  created_at: string;
};

export async function listAllManifestLotsForExport(
  limit = 5000,
): Promise<ManifestLotExportRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("inventory_lots")
    .select(
      "id, manifest_id, product_name, strain_name, lot_code, category, inventory_type, pos_product_key, received_qty, on_hand_qty, unit, unit_weight, unit_weight_uom, unit_cost_minor_units, is_sample, is_medical, status, disposition, reject_reason, reject_reason_code, expires_on, lab_result_id, created_at, inbound_manifests(manifest_number, vendor_label)",
    )
    .not("manifest_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows =
    (data as
      | (Record<string, unknown> & {
          inbound_manifests?: { manifest_number: string | null; vendor_label: string | null } | null;
        })[]
      | null) ?? [];
  return rows.map((r) => ({
    manifest_id: (r.manifest_id as string | null) ?? null,
    manifest_number: r.inbound_manifests?.manifest_number ?? null,
    vendor_label: r.inbound_manifests?.vendor_label ?? null,
    lot_id: r.id as string,
    product_name: (r.product_name as string | null) ?? null,
    strain_name: (r.strain_name as string | null) ?? null,
    lot_code: (r.lot_code as string | null) ?? null,
    category: (r.category as string | null) ?? null,
    inventory_type: (r.inventory_type as string | null) ?? null,
    pos_product_key: (r.pos_product_key as string | null) ?? null,
    received_qty: (r.received_qty as number) ?? 0,
    on_hand_qty: (r.on_hand_qty as number) ?? 0,
    unit: (r.unit as string) ?? "",
    unit_weight: (r.unit_weight as number | null) ?? null,
    unit_weight_uom: (r.unit_weight_uom as string | null) ?? null,
    unit_cost_minor_units: (r.unit_cost_minor_units as number | null) ?? null,
    is_sample: Boolean(r.is_sample),
    is_medical: Boolean(r.is_medical),
    status: (r.status as string) ?? "",
    disposition: (r.disposition as string | null) ?? null,
    reject_reason_code: (r.reject_reason_code as string | null) ?? null,
    reject_reason: (r.reject_reason as string | null) ?? null,
    expires_on: (r.expires_on as string | null) ?? null,
    lab_result_id: (r.lab_result_id as string | null) ?? null,
    created_at: (r.created_at as string) ?? "",
  }));
}

// ---------------------------------------------------------------------------
// Manifest lifecycle (Slice 18) — Cultivera-style status timeline.
//
// Vendors generate a manifest; the owner wants to watch it move:
//   pending → in_transit → received → accepted | rejected
// accept/reject keep their existing inventory side-effects (above); these
// helpers handle the interim states + a manifest_events timeline. Setting a
// status is idempotent-ish: it stamps the matching timestamp and logs an event.
// ---------------------------------------------------------------------------

export type ManifestLifecycleStatus =
  | "pending"
  | "in_transit"
  | "received"
  | "accepted"
  | "rejected";

const LIFECYCLE_TIMESTAMP: Partial<Record<ManifestLifecycleStatus, string>> = {
  in_transit: "in_transit_at",
  received: "received_at",
  accepted: "accepted_at",
  rejected: "rejected_at",
};

/** Record a manifest_events row (best-effort timeline). */
export async function logManifestEvent(
  manifestId: string,
  eventType: string,
  note: string | null,
  actorId: string | null,
): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("manifest_events").insert({
      manifest_id: manifestId,
      event_type: eventType,
      note,
      actor_id: actorId,
    });
  } catch (err) {
    console.error("[intake-store] logManifestEvent failed:", err);
  }
}

/**
 * Move a manifest to an interim lifecycle state (in_transit or received).
 * Does NOT touch inventory lots — that happens on accept/reject. Stamps the
 * matching timestamp and logs a timeline event.
 */
export async function setManifestLifecycle(
  manifestId: string,
  status: "in_transit" | "received",
  actorId: string | null,
  note?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const admin = createSupabaseAdminClient();
  const patch: Record<string, unknown> = { status, updated_by: actorId };
  const tsCol = LIFECYCLE_TIMESTAMP[status];
  if (tsCol) patch[tsCol] = new Date().toISOString();

  const { error } = await admin.from("inbound_manifests").update(patch).eq("id", manifestId);
  if (error) return { ok: false, error: error.message };
  await logManifestEvent(manifestId, status, note ?? null, actorId);
  return { ok: true };
}

/**
 * Save transport / chain-of-custody details (Slice 33). Only the editable
 * transport fields are touched; stamps who recorded them and logs a timeline
 * event so the chain of custody is auditable. Empty strings are normalised to
 * null so the form can clear a value.
 */
export async function updateManifestTransport(
  manifestId: string,
  input: ManifestTransportInput,
  actorId: string | null,
  noteOverride?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const clean = (v: string | null): string | null => {
    const t = (v ?? "").trim();
    return t.length === 0 ? null : t;
  };
  const cleanTs = (v: string | null): string | null => {
    const t = (v ?? "").trim();
    if (t.length === 0) return null;
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  const admin = createSupabaseAdminClient();
  const patch = {
    transporter_name: clean(input.transporter_name),
    transporter_license: clean(input.transporter_license),
    driver_name: clean(input.driver_name),
    driver_license_number: clean(input.driver_license_number),
    vehicle_description: clean(input.vehicle_description),
    vehicle_plate: clean(input.vehicle_plate),
    vehicle_vin: clean(input.vehicle_vin),
    departed_at: cleanTs(input.departed_at),
    arrived_at: cleanTs(input.arrived_at),
    route_notes: clean(input.route_notes),
    eta_date: normalizeEtaInput(input.eta_date),
    transport_recorded_by: actorId,
    transport_recorded_at: new Date().toISOString(),
    updated_by: actorId,
  };

  const { error } = await admin
    .from("inbound_manifests")
    .update(patch)
    .eq("id", manifestId);
  if (error) return { ok: false, error: error.message };

  const who = patch.driver_name ?? patch.transporter_name ?? "transport";
  await logManifestEvent(
    manifestId,
    "transport",
    noteOverride ?? `Transport details recorded (${who}).`,
    actorId,
  );
  return { ok: true };
}

/**
 * Set (or clear) the owner's Invoice/Order # correction for one manifest
 * (migration 0151). Additive-only: it writes ONLY the invoice_number_override
 * column and never touches classification, line items, or lifecycle. A blank
 * value clears the override so the intake UI reverts to the derived value.
 * Audited via manifest_events. Scoped to a single manifestId.
 */
export async function setManifestInvoiceOverride(
  manifestId: string,
  value: string | null,
  actorId: string | null,
): Promise<{ ok: true; cleared: boolean } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const trimmed = (value ?? "").trim();
  const next = trimmed.length === 0 ? null : trimmed;

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("inbound_manifests")
    .update({ invoice_number_override: next, updated_by: actorId })
    .eq("id", manifestId);
  if (error) return { ok: false, error: error.message };

  await logManifestEvent(
    manifestId,
    "invoice_number_override",
    next ? `Invoice # corrected to "${next}".` : "Invoice # correction cleared.",
    actorId,
  );
  return { ok: true, cleared: next === null };
}

/**
 * R26 — persist the invoice/order # FOUND in a manifest's documents
 * (invoice-number-core.selectInvoiceNumber) with its provenance (migration
 * 0245). Writes ONLY invoice_number_detected / invoice_number_source; never
 * touches the owner's override (which still wins on display) and never stores
 * the manifest number (that is the display fallback). Skips the write when
 * the stored value is already identical. No-op-safe before 0245 is applied
 * (42703 / PGRST204 -> "missing-column"). Never throws.
 */
export async function recordInvoiceNumberDetected(
  manifestId: string,
  pick: { value: string; source: string } | null,
  actorId: string | null,
): Promise<"saved" | "unchanged" | "none" | "missing-column" | "error"> {
  if (!isSupabaseServiceConfigured) return "error";
  const value = (pick?.value ?? "").trim();
  if (!value) return "none";
  try {
    const admin = createSupabaseAdminClient();
    const { data, error: readErr } = await admin
      .from("inbound_manifests")
      .select("invoice_number_detected")
      .eq("id", manifestId)
      .maybeSingle();
    if (readErr) {
      const code = (readErr as { code?: string }).code ?? "";
      return code === "42703" || code === "PGRST204" ? "missing-column" : "error";
    }
    if (!data) return "error";
    const current = ((data as { invoice_number_detected?: string | null }).invoice_number_detected ?? "").trim();
    if (current === value) return "unchanged";
    const { error } = await admin
      .from("inbound_manifests")
      .update({
        invoice_number_detected: value,
        invoice_number_source: pick?.source ?? null,
        updated_by: actorId,
      })
      .eq("id", manifestId);
    if (error) {
      const code = (error as { code?: string }).code ?? "";
      return code === "42703" || code === "PGRST204" ? "missing-column" : "error";
    }
    await logManifestEvent(
      manifestId,
      "invoice_number_detected",
      current
        ? `Invoice/Order # re-read from the documents: "${value}" (was "${current}"; source ${pick?.source ?? "?"}).`
        : `Invoice/Order # found in the documents: "${value}" (source ${pick?.source ?? "?"}).`,
      actorId,
    );
    return "saved";
  } catch (err) {
    console.error("[intake-store] invoice # record failed:", err);
    return "error";
  }
}

/**
 * H15a — seed transport / ETA drafts from the parsed document at staging time.
 * Best-effort: skips silently when the parser found nothing; never fails the
 * stage (staging already succeeded — transport is enrichment, not a gate).
 * Uses updateManifestTransport so the same normalisation + audit-trail path
 * applies whether a human or the parser recorded the details.
 */
export async function seedTransportFromParsed(
  manifestId: string,
  parsed: ParsedManifest,
  actorId: string | null,
): Promise<void> {
  const t = parsed.transport;
  if (!transportHasData(t)) return;
  try {
    await updateManifestTransport(
      manifestId,
      {
        transporter_name: t.transporter_name,
        transporter_license: t.transporter_license,
        driver_name: t.driver_name,
        driver_license_number: t.driver_license_number,
        vehicle_description: t.vehicle_description,
        vehicle_plate: t.vehicle_plate,
        vehicle_vin: t.vehicle_vin,
        departed_at: t.departed_at,
        arrived_at: t.arrived_at,
        route_notes: t.route_notes,
        eta_date: t.eta_date,
      },
      actorId,
      `Transport details auto-filled from the ${parsed.source_format} document (draft — verify during review).`,
    );
  } catch {
    // best-effort: a transport-seed failure must never break staging
  }
}

/**
 * H18 — TRANSPORT BACKFILL for an ALREADY-staged manifest (fill-only-empty).
 *
 * WHY: the H16b-7 dedupe rightly refuses to stage the same manifest twice, but
 * it used to discard the re-send entirely — so a manifest whose transport
 * seeded empty (the SPR case: the enricher didn't fetch the manifest PDF the
 * first time) could never be repaired by re-forwarding the vendor email. This
 * reads the existing row's transport columns, lets the PURE
 * planTransportBackfill decide which EMPTY fields the newly parsed document can
 * fill (existing values are never overwritten; arrived_at never doc-sourced),
 * and writes only when something would change. Logs a "transport" event naming
 * the filled fields so the review screen's audit trail shows the repair.
 * Best-effort: returns 0 on any failure, never throws.
 */
export async function backfillManifestTransport(
  manifestId: string,
  incoming: ParsedTransport | null | undefined,
  actorId: string | null,
  sourceLabel: string,
): Promise<number> {
  if (!isSupabaseServiceConfigured) return 0;
  if (!transportHasData(incoming)) return 0;
  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("inbound_manifests")
      .select(
        "transporter_name, transporter_license, driver_name, driver_license_number, vehicle_description, vehicle_plate, vehicle_vin, departed_at, arrived_at, route_notes, eta_date",
      )
      .eq("id", manifestId)
      .maybeSingle();
    if (!data) return 0;
    const existing = data as Partial<Record<keyof ParsedTransport, string | null>>;
    const plan = planTransportBackfill(existing, incoming);
    if (!plan) return 0;

    const merged: ManifestTransportInput = {
      transporter_name: existing.transporter_name ?? null,
      transporter_license: existing.transporter_license ?? null,
      driver_name: existing.driver_name ?? null,
      driver_license_number: existing.driver_license_number ?? null,
      vehicle_description: existing.vehicle_description ?? null,
      vehicle_plate: existing.vehicle_plate ?? null,
      vehicle_vin: existing.vehicle_vin ?? null,
      departed_at: existing.departed_at ?? null,
      arrived_at: existing.arrived_at ?? null,
      route_notes: existing.route_notes ?? null,
      eta_date: existing.eta_date ?? null,
      ...plan.patch,
    };
    const res = await updateManifestTransport(
      manifestId,
      merged,
      actorId,
      `Transport details backfilled from ${sourceLabel}: ${plan.filledFields.join(", ")} (existing values kept; verify during review).`,
    );
    return res.ok ? plan.filledFields.length : 0;
  } catch (err) {
    console.error("[intake-store] transport backfill failed:", err);
    return 0;
  }
}

/** The lifecycle timeline for a manifest, oldest first. */
export async function listManifestEvents(manifestId: string) {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("manifest_events")
    .select("id, event_type, note, created_at")
    .eq("manifest_id", manifestId)
    .order("created_at", { ascending: true });
  return (
    (data as { id: string; event_type: string; note: string | null; created_at: string }[] | null) ?? []
  );
}

/**
 * R36 #2 - DISMISS a duplicate manifest row (the same email delivered twice).
 *
 * Not a rejection: nothing was refused at the dock. One call into the
 * migration-0255 SQL function public.dismiss_duplicate_manifest, which in ONE
 * transaction (both rows locked) re-checks every guard, carries the invoice #,
 * documents and empty transport fields to the kept row, deletes the
 * duplicate's never-received lots (so nothing reaches Inventory), marks it
 * "dismissed" and writes the audit events. The pure checkDismiss() runs first
 * so the common refusals get a clear message without a round-trip; the SQL
 * function is still the authority (a pair can change between the two).
 */
export async function dismissDuplicateManifest(
  duplicateId: string,
  keepId: string,
  actorId: string | null,
  reason: string | null,
): Promise<{ ok: true; summary: string } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const admin = createSupabaseAdminClient();
  const { data: pair, error: readErr } = await admin
    .from("inbound_manifests")
    .select("id, manifest_number, vendor_label, status, created_at")
    .in("id", [duplicateId, keepId]);
  if (readErr) {
    return { ok: false, error: `Could not read the two manifests - nothing was changed (${readErr.message}).` };
  }
  const rows = (pair as DismissCheckRow[] | null) ?? [];
  // Fix 3.3: the same transfer staged under another number (a sibling) is a
  // duplicate too - same vendor + same invoice and a shared lot, or the
  // identical lots and quantities. The SQL function (0321) re-checks it.
  let sibling: string | null = null;
  let sameNumber = false;
  try {
    const cands = await readSiblingCandidates(admin, { ids: [duplicateId, keepId] });
    const a = cands?.find((c) => c.id === duplicateId);
    const b = cands?.find((c) => c.id === keepId);
    const ev = a && b ? siblingEvidence(a, b) : null;
    sibling = ev ? describeSiblingEvidence(ev) : null;
    sameNumber = ev?.kind === "number_vendor" || ev?.kind === "number_lots";
  } catch {
    sibling = null;
  }
  const check = checkDismiss(
    rows.find((r) => r.id === duplicateId) ?? null,
    rows.find((r) => r.id === keepId) ?? null,
    sibling,
  );
  if (!check.ok) return { ok: false, error: check.reason };

  // D215: the same manifest # whose vendor NAME was misread on the copy
  // ("Green Revolution Vehicle ID"). The database's own check (0321) compares
  // manifest # + vendor name, so the copy's name is first corrected to the
  // kept delivery's - the same correction a person would make - and the
  // timeline says so. Only the duplicate row is touched.
  if (sameNumber) {
    const dup = rows.find((r) => r.id === duplicateId);
    const keep = rows.find((r) => r.id === keepId);
    if (dup && keep && keep.vendor_label && (dup.vendor_label ?? "") !== keep.vendor_label) {
      const { error: lblErr } = await admin
        .from("inbound_manifests")
        .update({ vendor_label: keep.vendor_label, updated_by: actorId })
        .eq("id", duplicateId);
      if (lblErr) return { ok: false, error: `Could not correct the copy's vendor name - nothing was dismissed (${lblErr.message}).` };
      await logManifestEvent(
        duplicateId,
        "vendor_label_corrected",
        `Vendor name "${dup.vendor_label ?? "(none)"}" corrected to "${keep.vendor_label}" to match delivery ${keepId} (the same manifest # - the name had been misread).`,
        actorId,
      );
    }
  }

  const { data, error } = await admin.rpc("dismiss_duplicate_manifest", {
    p_dup: duplicateId,
    p_keep: keepId,
    p_actor: actorId,
    p_reason: (reason ?? "").trim().slice(0, 500) || null,
  });
  if (error) return { ok: false, error: dismissErrorMessage(error) };
  return { ok: true, summary: describeDismissResult((data ?? {}) as Record<string, never>) };
}

/**
 * Fix 3.3: sibling twins among the listed rows' vendors (every live delivery
 * of those vendors that shares a lot id with a listed row). Never throws;
 * an unreadable answer is "no sibling button".
 */
async function findSiblingTwinsFor(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  rows: readonly TwinRow[],
): Promise<Map<string, string>> {
  try {
    const live = rows.filter((r) => (r.status ?? "") !== "dismissed").map((r) => r.id);
    if (live.length === 0) return new Map();
    const listed = await readSiblingCandidates(admin, { ids: live });
    if (!listed || listed.length === 0) return new Map();
    const lotCodes = [...new Set(listed.flatMap((c) => c.lots.map((l) => (l.lot ?? "").trim()).filter(Boolean)))];
    const vendorIds = [...new Set(listed.map((c) => c.vendor_id).filter((v): v is string => Boolean(v)))];
    const numbers = [...new Set(listed.map((c) => (c.number ?? "").trim()).filter(Boolean))];
    const others = lotCodes.length > 0 && vendorIds.length > 0 ? ((await readSiblingCandidates(admin, { vendorIds, lotCodes })) ?? []) : [];
    // D215: the same manifest # under another vendor name (the label was read differently).
    const sameNumber = numbers.length > 0 ? ((await readSiblingCandidates(admin, { numbers })) ?? []) : [];
    const byId = new Map<string, SiblingCandidate>();
    for (const c of [...listed, ...others, ...sameNumber]) byId.set(c.id, c);
    return findSiblingTwins([...byId.values()]);
  } catch (err) {
    console.warn("[intake-store] sibling twin lookup skipped:", err);
    return new Map();
  }
}

/**
 * D215 (owner: "It's a duplicate, please remove it. Then build 1-3") - is this
 * delivery a suspected DUPLICATE of another live delivery? Returns the
 * delivery to keep and the plain-English reason, or null. Used by the
 * delivery page banner, the lot status change (Active is refused while the
 * lot's delivery is a suspected duplicate) and Finalize. Never throws; an
 * unreadable answer is null (the guards then behave exactly as before).
 */
export async function suspectedDuplicateOf(
  manifestId: string,
): Promise<{ keepId: string; why: string } | null> {
  if (!isSupabaseServiceConfigured || !manifestId) return null;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("inbound_manifests")
      .select("id, manifest_number, vendor_label, status, created_at")
      .eq("id", manifestId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as TwinRow;
    if ((row.status ?? "") === "dismissed") return null;
    const keepId = (await findDuplicateTwinsFor([row])).get(manifestId) ?? null;
    if (!keepId) return null;
    let why = "the same manifest # and vendor (the same email was delivered twice)";
    const cands = await readSiblingCandidates(admin, { ids: [manifestId, keepId] });
    const a = cands?.find((c) => c.id === manifestId);
    const b = cands?.find((c) => c.id === keepId);
    const ev = a && b ? siblingEvidence(a, b) : null;
    if (ev) why = describeSiblingEvidence(ev);
    return { keepId, why };
  } catch (err) {
    console.warn("[intake-store] suspected-duplicate check skipped:", err);
    return null;
  }
}

/**
 * R36 #2 - the live twin(s) of each listed manifest, for the Dismiss button.
 * Reads every row sharing a manifest number with the given rows (not just the
 * 200 the table shows), so a twin is found even when it is older than the
 * page. Never throws: an unreadable answer means "no button", never a wrong
 * one (the SQL function re-checks anyway).
 */
export async function findDuplicateTwinsFor(
  rows: readonly TwinRow[],
): Promise<Map<string, string>> {
  const numbers = Array.from(
    new Set(rows.map((r) => r.manifest_number).filter((n): n is string => Boolean(n && n.trim()))),
  );
  if (!isSupabaseServiceConfigured || numbers.length === 0) return new Map();
  try {
    const admin = createSupabaseAdminClient();
    const all: TwinRow[] = [];
    const PAGE = 500;
    for (let i = 0; i < numbers.length; i += 100) {
      // Ordered paging on the unique id - never a silently truncated read.
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await admin
          .from("inbound_manifests")
          .select("id, manifest_number, vendor_label, status, created_at")
          .in("manifest_number", numbers.slice(i, i + 100))
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) return new Map();
        const page = (data as TwinRow[] | null) ?? [];
        all.push(...page);
        if (page.length < PAGE) break;
      }
    }
    const wanted = new Set(rows.map((r) => r.id));
    const twins = findDuplicateTwins(all);
    // Fix 3.3: siblings - the same transfer under another number (the owner's
    // "603353555" / "GF41918900002835-1634964-1" pair). A number twin wins.
    for (const [id, keep] of await findSiblingTwinsFor(admin, rows)) {
      if (!twins.has(id)) twins.set(id, keep);
    }
    return new Map(Array.from(twins).filter(([id]) => wanted.has(id)));
  } catch (err) {
    console.error("[intake-store] twin lookup failed:", err);
    return new Map();
  }
}

/**
 * R6-2 (0285): the vendor's InventoryExternalIdentifier per lot of a delivery,
 * with where it was read. A SEPARATE read so the manifest page keeps working
 * before 0285 is applied (null = columns missing).
 */
export async function listLotVendorIds(
  manifestId: string,
): Promise<Map<string, { vendorId: string | null; source: string | null }> | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("inventory_lots")
    .select("id, vendor_inventory_external_id, vendor_inventory_external_id_source")
    .eq("manifest_id", manifestId);
  if (error) {
    if (!isMissingColumnError(error)) console.error("[intake-store] vendor id read failed:", error.message);
    return null;
  }
  const out = new Map<string, { vendorId: string | null; source: string | null }>();
  for (const r of (data ?? []) as { id: string; vendor_inventory_external_id: string | null; vendor_inventory_external_id_source: string | null }[]) {
    out.set(r.id, { vendorId: r.vendor_inventory_external_id, source: r.vendor_inventory_external_id_source });
  }
  return out;
}

/**
 * R6-2 (0285): a person types / confirms the vendor's inventory id for one
 * lot. Stamped `owner_entered` (trusted: InventoryTransfer will send it) and
 * audited with the before / after values.
 */
export async function setLotVendorInventoryId(
  manifestId: string,
  lotId: string,
  value: string,
  actorId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase service role not configured." };
  const admin = createSupabaseAdminClient();
  const { data: before, error: readErr } = await admin
    .from("inventory_lots")
    .select("id, vendor_inventory_external_id, vendor_inventory_external_id_source")
    .eq("id", lotId)
    .eq("manifest_id", manifestId)
    .maybeSingle();
  if (readErr) return { ok: false, error: isMissingColumnError(readErr) ? "Migration 0285 is not applied yet." : readErr.message };
  if (!before) return { ok: false, error: "That lot is not on this delivery." };
  const { error } = await admin
    .from("inventory_lots")
    .update({ vendor_inventory_external_id: value, vendor_inventory_external_id_source: "owner_entered", updated_by: actorId })
    .eq("id", lotId)
    .eq("manifest_id", manifestId);
  if (error) return { ok: false, error: error.message };
  await admin.from("audit_logs").insert({
    actor_id: actorId,
    action: "inventory_lot.vendor_inventory_external_id_set",
    entity_type: "inventory_lot",
    entity_id: lotId,
    before_json: before,
    after_json: { vendor_inventory_external_id: value, vendor_inventory_external_id_source: "owner_entered" },
  });
  return { ok: true };
}
