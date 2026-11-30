/**
 * src/lib/inventory/cultivera-missing-lines-core.ts   (CV-ML, owner-requested fix)
 *
 * "Add the lines Cultivera's POS export never had" onto a rebuilt Cultivera manifest, from the
 * vendor's OWN WCIA transfer document.
 *
 * Michael, verbatim: "I need your help solving an error made by cultivera before we migrated from
 * them to my new system. I have an invoice, manifest and json ... that needs to be entered into the
 * system so we can sell them ... I will adjust the quantities after you get all missing lots into our
 * system. make sure this wont break ccrs upload, or wont cause problems from this."
 *
 * MEASURED (prod, read-only, 2026-11-30): Ceres ORD-44778 / manifest 00005187025265601 has 9 lines;
 * the rebuilt manifest 41162bde-... holds 2 lots (raw_payload.barcodes = 2, other_lines = 7). The 7
 * other barcodes are on NO lot anywhere, yet every one of them is in the prod CCRS ledger
 * (ccrs_filed_entities, state seed, source seed:2026-11-17-delivery) with a filed Product: Cultivera
 * filed them with the LCB. So the lots must be created with ccrs_inventory_external_id == the barcode
 * byte for byte, which makes the next Inventory.csv an UPDATE of what CCRS already holds (never an
 * Insert: the id "must be unique for each row" [G L0219-L0221]; CCRS answers a second Insert with
 * `Duplicate External Identifier`, Part 04 §H #3), under the filed product name
 * (resolveProductName), and never an InventoryTransfer row (the MIGRATION_MARKER note makes the lot
 * "via Cultivera", which the transfer builder skips: the transfer was Cultivera's).
 *
 * The lots mirror their migrated siblings on the same manifest exactly (status active, disposition
 * null, unit cost from the document, no "receive" adjustment: migrated stock is opening inventory
 * and drift = received + adjustments - sold + voided), plus what the vendor's document adds (lab
 * result, expiry, vendor inventory id, as delivery intake writes them).
 *
 * Lineage: the new barcodes go to raw_payload.added_barcodes, NEVER to raw_payload.barcodes (the
 * export's lineage): the re-home rollback moves only `barcodes` lots, and the re-home planner treats
 * an added lot as home (cultivera-rehome-core isAddedLineLot).
 *
 * Refuses (never guesses) when: the manifest is not a rebuilt Cultivera manifest; the document is
 * not a WCIA transfer to our license; its number is not this manifest's number; a barcode already
 * has a lot anywhere; CCRS does not hold the barcode (with a named product); a line is a sample, has
 * no positive quantity, no cost, or a FAILED lab result; a barcode is on two lines; the received date
 * is not knowable; the brand on the manifest is ambiguous.
 *
 * Pure: no I/O. Self-tests at the bottom (run-pure-selftests.ts).
 */
import { parseVendorJson, type ParsedLab, type ParsedLine, type ParsedManifest } from "@/lib/inventory/intake-parser";
import { MIGRATION_MARKER } from "@/lib/inventory/bulk-fill-core";
import { RECONSTRUCTED_MANIFEST_KIND } from "@/lib/inventory/cultivera-manifest-group-core";
import { pacificDayOfInstant } from "@/lib/inventory/cultivera-rehome-core";
import { intakeExpirySource } from "@/lib/inventory/expiry-rules-core";
import { vendorIdSourceFor } from "@/lib/compliance/ccrs-transfer-core";
import { OUR_LICENSE } from "@/lib/pos/pdf-gemini-read-core";

export const MISSING_LINES_RULE_VERSION = 1;
/** manifest_events.event_type written on Apply / Rollback. */
export const MISSING_LINES_EVENT = "cultivera_missing_lines_added";
export const MISSING_LINES_ROLLBACK_EVENT = "cultivera_missing_lines_rolled_back";
/** Where the vendor document is kept (private bucket, next to the import's other inputs). */
export const MISSING_LINES_BUCKET = "pos-raw";
export const MISSING_LINES_AUDIT = {
  applied: "cultivera_missing_lines.applied",
  refused: "cultivera_missing_lines.refused",
  rolledBack: "cultivera_missing_lines.rolled_back",
} as const;
/** Lab statuses CCRS / WA treat as sellable; an explicit fail is refused. */
const PRESENT_LEDGER_STATES: ReadonlySet<string> = new Set(["seed", "filed", "confirmed"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA_RE = /^[0-9a-f]{64}$/;

export function isSafeManifestId(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}
export function isSha256(v: unknown): v is string {
  return typeof v === "string" && SHA_RE.test(v);
}
/** `missing-lines/<manifest>/<sha256>.json`, or null when either part is not key-safe. */
export function missingLinesDocKey(manifestId: unknown, sha: unknown): string | null {
  if (!isSafeManifestId(manifestId) || !isSha256(sha)) return null;
  return `missing-lines/${manifestId.toLowerCase()}/${sha}.json`;
}

export function missingLinesHref(manifestId: string, q: { doc?: string; src?: string; done?: string; error?: string } = {}): string {
  const p = new URLSearchParams();
  if (manifestId) p.set("manifest", manifestId);
  if (q.doc) p.set("doc", q.doc);
  if (q.src && /^https:\/\//.test(q.src)) p.set("src", q.src.slice(0, 600));
  if (q.done) p.set("done", q.done.slice(0, 600));
  if (q.error) p.set("error", q.error.slice(0, 600));
  const s = p.toString();
  return `/admin/menu-imports/missing-lines${s ? `?${s}` : ""}`;
}

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/* ------------------------------------------------------------------ *
 * Inputs
 * ------------------------------------------------------------------ */

/** The rebuilt manifest (one row, full raw_payload). */
export type MissingLinesTarget = {
  id: string;
  manifest_number: string | null;
  vendor_id: string | null;
  vendor_label: string | null;
  status: string | null;
  accepted_at: string | null;
  updated_at: string | null;
  raw_payload: unknown;
};

/** A lot already on the target manifest. */
export type TargetLot = {
  id: string;
  lot_code: string | null;
  ccrs_inventory_external_id: string | null;
  brand_id: string | null;
  received_qty: number | string | null;
  status: string | null;
};

/** Any lot anywhere whose lot_code / CCRS id / vendor id equals a document barcode. */
export type BarcodeHolder = {
  id: string;
  manifest_id: string | null;
  lot_code: string | null;
  ccrs_inventory_external_id: string | null;
  vendor_inventory_external_id?: string | null;
};

/** What the prod CCRS ledger holds for one barcode (Inventory row + its filed Product). */
export type LedgerFact = {
  state: string;
  productExternalId: string | null;
  productState: string | null;
  productFiledName: string | null;
};

export type MissingLinesInput = {
  docText: string;
  target: MissingLinesTarget;
  targetLots: readonly TargetLot[];
  holders: readonly BarcodeHolder[];
  /** null = the ledger could not be read (refuse). */
  ledger: ReadonlyMap<string, LedgerFact> | null;
  /** lab test id -> existing lab_results id (pickExistingLabs). */
  existingLabs: ReadonlyMap<string, string>;
  pacificToday: string;
  actorId: string | null;
  /** Where the document came from (kept in the lineage log). */
  docSource: { kind: "url" | "paste"; url: string | null };
  docSha256: string;
};

/* ------------------------------------------------------------------ *
 * Outputs
 * ------------------------------------------------------------------ */

export type LineOutcome =
  | "add" // will be created
  | "on_manifest" // a lot with this barcode is already on this manifest
  | "elsewhere" // a lot with this barcode is on another manifest (refused)
  | "refused"; // the line itself cannot be added (reason in `why`)

export type PlannedLine = {
  barcode: string;
  product: string;
  strain: string;
  qty: number;
  unit: string;
  unitCostCents: number | null;
  expiresOn: string | null;
  labId: string | null;
  labPassed: boolean | null;
  outcome: LineOutcome;
  why: string;
  /** What CCRS holds (shown, never used to change quantities). */
  ccrs: { state: string; product: string | null; name: string | null } | null;
  /** For on_manifest lines: our received quantity (a difference is only shown). */
  oursReceived?: number | null;
};

/** A lab result the plan needs: reuse `existingId`, else insert `lab`. */
export type LabNeed = { externalId: string; existingId: string | null; lab: ParsedLab };

export type LotInsertRow = Record<string, unknown> & { lot_code: string; ccrs_inventory_external_id: string };

export type MissingLinesPlan = {
  ok: boolean;
  refusals: string[];
  warnings: string[];
  doc: { manifestNumber: string | null; vendorLabel: string | null; vendorLicense: string | null; toLicense: string | null; externalId: string | null; lines: number };
  lines: PlannedLine[];
  /** Rows for ONE atomic insert; `lab_result_id` is filled by the store from `labKeyByBarcode`. */
  inserts: LotInsertRow[];
  labKeyByBarcode: Record<string, string | null>;
  labNeeds: LabNeed[];
  receivedOn: string | null;
  brandId: string | null;
  /** The full new raw_payload (old + added_barcodes + log entry) and lot count, applied by CAS on updated_at. */
  lineage: { raw_payload: Record<string, unknown>; accepted_lot_count: number } | null;
  summary: { add: number; onManifest: number; elsewhere: number; refused: number; addUnits: number; addCostCents: number };
};

function num(v: number | string | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** The string array at raw_payload[key] (non-strings dropped), or [] when absent. */
export function payloadBarcodes(raw: unknown, key: "barcodes" | "added_barcodes"): string[] {
  const o = asObj(raw);
  const v = o?.[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : [];
}

/** The lot notes: the migration marker + the received date (both machine-read elsewhere) + provenance. */
export function missingLineNote(receivedOn: string, manifestNumber: string, orderRef: string | null, today: string): string {
  return (
    `${MIGRATION_MARKER} Received ${receivedOn}. ` +
    `Added ${today} from the vendor's WCIA transfer document for manifest ${manifestNumber}${orderRef ? ` (order ${orderRef})` : ""}: ` +
    `this line was on the Cultivera transfer but missing from Cultivera's POS export.`
  );
}

function rootOf(docText: string): Record<string, unknown> | null {
  try {
    return asObj(JSON.parse(docText));
  } catch {
    return null;
  }
}

const emptySummary = () => ({ add: 0, onManifest: 0, elsewhere: 0, refused: 0, addUnits: 0, addCostCents: 0 });

/**
 * Build the whole Apply from facts. PURE and deterministic. Re-running after Apply yields nothing
 * to add (every line is then "on_manifest"): idempotent.
 */
export function planMissingLines(input: MissingLinesInput): MissingLinesPlan {
  const refusals: string[] = [];
  const warnings: string[] = [];
  const t = input.target;
  const root = rootOf(input.docText);
  const parsed = parseVendorJson(input.docText);
  const docInfo = {
    manifestNumber: parsed.ok ? parsed.manifest.manifest_number : null,
    vendorLabel: parsed.ok ? parsed.manifest.vendor_label : null,
    vendorLicense: parsed.ok ? parsed.manifest.vendor_license : null,
    toLicense: root ? clean(String(root.to_license_number ?? "")) || null : null,
    externalId: root ? clean(String(root.external_id ?? "")) || null : null,
    lines: parsed.ok ? parsed.manifest.lines.length : 0,
  };
  const empty = (extra: string[]): MissingLinesPlan => ({
    ok: false,
    refusals: [...refusals, ...extra],
    warnings,
    doc: docInfo,
    lines: [],
    inserts: [],
    labKeyByBarcode: {},
    labNeeds: [],
    receivedOn: null,
    brandId: null,
    lineage: null,
    summary: emptySummary(),
  });

  // --- The manifest -----------------------------------------------------
  const payload = asObj(t.raw_payload);
  if (!isSafeManifestId(t.id)) return empty(["that manifest id is not valid"]);
  if (!payload || payload.kind !== RECONSTRUCTED_MANIFEST_KIND)
    return empty(["this is not a manifest rebuilt from the Cultivera export; a native delivery is received through Receiving, never here"]);
  if (t.status !== "accepted" && t.status !== "partially_accepted") refusals.push(`the manifest is "${t.status ?? "no status"}", not accepted`);
  if (!t.vendor_id) refusals.push("the manifest has no vendor, so the new lots would have none");

  // --- The document -----------------------------------------------------
  if (!parsed.ok) return empty([`the document could not be read: ${parsed.error}`]);
  const doc: ParsedManifest = parsed.manifest;
  if (doc.source_format !== "wcia") return empty(["the document is not a WCIA transfer (the vendor's JSON file); only that file carries the vendor's own inventory ids"]);
  if (docInfo.toLicense !== OUR_LICENSE) refusals.push(`the document is addressed to license ${docInfo.toLicense ?? "(none)"}, not ours (${OUR_LICENSE})`);
  const mnum = clean(t.manifest_number);
  if (!mnum || clean(doc.manifest_number) !== mnum)
    refusals.push(`the document is transfer ${doc.manifest_number ?? "(no number)"}, but this manifest is ${mnum || "(no number)"}`);
  const vl = clean(t.vendor_label).toUpperCase();
  if (vl && !clean(doc.vendor_label).toUpperCase().startsWith(vl)) warnings.push(`the document's vendor is "${doc.vendor_label ?? ""}", the manifest says "${t.vendor_label}"; check it is the same vendor`);

  // --- Received date: the Pacific day the manifest was accepted (same rule as its siblings) ----
  let receivedOn: string | null = null;
  const acc = clean(t.accepted_at);
  if (!acc || !Number.isFinite(Date.parse(acc))) refusals.push("the manifest has no acceptance time, so the received date is not known");
  else {
    receivedOn = pacificDayOfInstant(new Date(Date.parse(acc)).toISOString());
    if (receivedOn > input.pacificToday) {
      refusals.push(`the manifest was accepted on ${receivedOn}, after today`);
      receivedOn = null;
    }
  }

  // --- Brand: the single brand already on this manifest -----------------
  const brands = [...new Set(input.targetLots.map((l) => clean(l.brand_id)).filter(Boolean))].sort();
  let brandId: string | null = null;
  if (brands.length === 1) brandId = brands[0];
  else if (brands.length > 1) refusals.push(`the lots on this manifest carry ${brands.length} different brands, so the new lots' brand is not known`);
  else warnings.push("no lot on this manifest has a brand; the new lots will have none (set it in Product Onboarding)");

  if (input.ledger === null) refusals.push("the CCRS ledger could not be read, so it is not proven that CCRS already holds these lots");

  // --- Lines ----------------------------------------------------------------
  const onManifest = new Map<string, TargetLot>();
  for (const l of input.targetLots) {
    for (const b of [clean(l.lot_code), clean(l.ccrs_inventory_external_id)]) if (b && !onManifest.has(b)) onManifest.set(b, l);
  }
  const holdersBy = new Map<string, BarcodeHolder[]>();
  for (const h of input.holders) {
    for (const b of new Set([clean(h.lot_code), clean(h.ccrs_inventory_external_id), clean(h.vendor_inventory_external_id)].filter(Boolean))) {
      holdersBy.set(b, [...(holdersBy.get(b) ?? []), h]);
    }
  }
  const counts = new Map<string, number>();
  for (const l of doc.lines) {
    const b = clean(l.lot_code);
    if (b) counts.set(b, (counts.get(b) ?? 0) + 1);
  }

  const lines: PlannedLine[] = [];
  const toAdd: { line: ParsedLine; barcode: string }[] = [];
  const summary = emptySummary();
  for (const l of doc.lines) {
    const barcode = clean(l.lot_code);
    const ledger = barcode && input.ledger ? input.ledger.get(barcode) ?? null : null;
    const pl: PlannedLine = {
      barcode: barcode || "(no barcode)",
      product: clean(l.product_name),
      strain: clean(l.strain_name),
      qty: l.received_qty,
      unit: l.unit,
      unitCostCents: l.unit_cost_minor_units,
      expiresOn: l.expires_on,
      labId: l.lab?.labtest_external_identifier ?? null,
      labPassed: l.lab?.passed ?? null,
      outcome: "add",
      why: "",
      ccrs: ledger ? { state: ledger.state, product: ledger.productExternalId, name: ledger.productFiledName } : null,
    };
    const refuse = (why: string) => {
      pl.outcome = "refused";
      pl.why = why;
    };
    const here = barcode ? onManifest.get(barcode) : undefined;
    const away = barcode ? (holdersBy.get(barcode) ?? []).filter((h) => h.manifest_id !== t.id) : [];
    if (!barcode) refuse("the line has no barcode (inventory id)");
    else if (barcode.length > 100) refuse("the barcode is longer than 100 characters");
    else if ((counts.get(barcode) ?? 0) > 1) refuse("this barcode is on more than one line of the document");
    else if (here) {
      pl.outcome = "on_manifest";
      pl.oursReceived = num(here.received_qty);
      pl.why = pl.oursReceived != null && pl.oursReceived !== l.received_qty ? `already here; our received ${pl.oursReceived}, the document says ${l.received_qty} (not changed)` : "already here";
    } else if (away.length > 0) {
      pl.outcome = "elsewhere";
      pl.why = `a lot with this barcode already exists on ${away[0].manifest_id ?? "no manifest"}`;
    } else if (l.is_sample) refuse("a sample line: samples are received through Receiving (trade-sample rules), never here");
    else if (!(Number.isFinite(l.received_qty) && l.received_qty > 0)) refuse("the line has no positive quantity");
    else if (l.unit_cost_minor_units == null || !Number.isInteger(l.unit_cost_minor_units) || l.unit_cost_minor_units < 0) refuse("the line has no unit cost");
    else if (l.lab && l.lab.passed === false) refuse("the lab result FAILED; this product cannot be sold");
    else if (input.ledger && !ledger) refuse("CCRS does not hold this inventory id, so it is not a lot Cultivera already reported; receive it through Receiving instead");
    else if (ledger && !PRESENT_LEDGER_STATES.has(ledger.state)) refuse(`CCRS holds this id in state "${ledger.state}"; reconcile it on the CCRS page first`);
    else if (ledger && (!ledger.productExternalId || !ledger.productState || !PRESENT_LEDGER_STATES.has(ledger.productState) || !clean(ledger.productFiledName)))
      refuse("CCRS holds this lot but not a named product for it, so its Inventory row would be withheld; reconcile it on the CCRS page first");
    if (pl.outcome === "add") {
      if (!l.lab) warnings.push(`${barcode}: the document has no lab result; attach the COA in Product Onboarding`);
      if (l.unit_cost_minor_units === 0) warnings.push(`${barcode}: the document's unit cost is $0.00`);
      if (!l.expires_on) warnings.push(`${barcode}: the document has no expiration date`);
      toAdd.push({ line: l, barcode });
    }
    lines.push(pl);
  }
  for (const pl of lines) {
    if (pl.outcome === "add") {
      summary.add += 1;
      summary.addUnits += pl.qty;
      summary.addCostCents += Math.round(pl.qty * (pl.unitCostCents ?? 0));
    } else if (pl.outcome === "on_manifest") summary.onManifest += 1;
    else if (pl.outcome === "elsewhere") summary.elsewhere += 1;
    else summary.refused += 1;
  }
  if (summary.elsewhere > 0) refusals.push(`${summary.elsewhere} barcode(s) already have a lot on another manifest; nothing is added twice`);
  if (summary.refused > 0) refusals.push(`${summary.refused} line(s) cannot be added (see the table)`);
  for (const pl of lines) if (pl.outcome === "on_manifest" && pl.why.startsWith("already here; our")) warnings.push(`${pl.barcode}: ${pl.why}`);

  // --- Labs -------------------------------------------------------------
  const labNeeds = new Map<string, LabNeed>();
  const labKeyByBarcode: Record<string, string | null> = {};
  for (const { line, barcode } of toAdd) {
    const ext = clean(line.lab?.labtest_external_identifier);
    if (!line.lab || !ext) {
      labKeyByBarcode[barcode] = null;
      continue;
    }
    labKeyByBarcode[barcode] = ext;
    if (!labNeeds.has(ext)) labNeeds.set(ext, { externalId: ext, existingId: input.existingLabs.get(ext) ?? null, lab: line.lab });
  }

  // --- Lot rows (delivery-intake shape, migrated-sibling status) --------------------
  const today = input.pacificToday;
  const note = receivedOn ? missingLineNote(receivedOn, mnum, docInfo.externalId, today) : "";
  const setAt = acc && Number.isFinite(Date.parse(acc)) ? new Date(Date.parse(acc)).toISOString() : null;
  const inserts: LotInsertRow[] = toAdd.map(({ line, barcode }) => ({
    lot_code: barcode,
    vendor_id: t.vendor_id,
    brand_id: brandId,
    manifest_id: t.id,
    pos_product_key: clean(line.pos_product_key) || barcode,
    // The vendor's id byte for byte: CCRS already holds it (Update, never a new id).
    ccrs_inventory_external_id: barcode,
    vendor_inventory_external_id: barcode,
    vendor_inventory_external_id_source: vendorIdSourceFor(doc.source_format),
    product_name: line.product_name,
    strain_name: line.strain_name,
    strain_type: line.strain_type,
    category: line.category,
    inventory_type: line.inventory_type,
    unit_weight: line.unit_weight,
    unit_weight_uom: line.unit_weight_uom,
    is_sample: false,
    is_medical: line.is_medical,
    received_qty: line.received_qty,
    on_hand_qty: line.received_qty,
    unit: line.unit,
    unit_cost_minor_units: line.unit_cost_minor_units,
    expires_on: line.expires_on,
    expires_on_source: intakeExpirySource(line.expires_on),
    low_thc_liquid: line.low_thc_liquid,
    unit_thc_mg: line.unit_thc_mg,
    otherwise_taken: line.otherwise_taken,
    units_per_package: line.units_per_package,
    // Same as the migrated siblings on this manifest: sellable now, no dock disposition.
    status: "active",
    received_on: receivedOn,
    received_on_source: "manifest",
    received_on_set_at: setAt,
    notes: note,
    created_by: input.actorId,
    updated_by: input.actorId,
  }));

  // --- Lineage (applied by compare-and-set on updated_at) ---------------------
  const oldAdded = payloadBarcodes(payload, "added_barcodes");
  const newBarcodes = toAdd.map((x) => x.barcode);
  const log = Array.isArray(payload.added_lines) ? [...(payload.added_lines as unknown[])] : [];
  const lineage =
    newBarcodes.length > 0
      ? {
          raw_payload: {
            ...payload,
            added_barcodes: [...new Set([...oldAdded, ...newBarcodes])].sort(),
            added_lines: [
              ...log,
              {
                rule: "cultivera-missing-lines",
                rule_version: MISSING_LINES_RULE_VERSION,
                on: today,
                by: input.actorId,
                doc_sha256: input.docSha256,
                doc_source: input.docSource.kind,
                doc_url: input.docSource.url,
                doc_external_id: docInfo.externalId,
                barcodes: [...newBarcodes].sort(),
              },
            ],
          },
          accepted_lot_count: input.targetLots.length + newBarcodes.length,
        }
      : null;

  if (newBarcodes.length === 0 && refusals.length === 0) warnings.push("every line of the document already has a lot here; nothing to add");

  return {
    ok: refusals.length === 0,
    refusals,
    warnings,
    doc: docInfo,
    lines,
    inserts,
    labKeyByBarcode,
    labNeeds: [...labNeeds.values()].sort((a, b) => (a.externalId < b.externalId ? -1 : 1)),
    receivedOn,
    brandId,
    lineage,
    summary,
  };
}

/**
 * The exact bytes Apply would write (hashed by the store). Preview and Apply must agree, else Apply
 * refuses and asks for a new preview. The manifest's updated_at is included: any change to it
 * (including another tool) invalidates the preview.
 */
export function missingLinesDigestBody(plan: MissingLinesPlan, target: Pick<MissingLinesTarget, "id" | "updated_at">): string {
  return JSON.stringify([
    MISSING_LINES_RULE_VERSION,
    target.id,
    target.updated_at,
    plan.ok,
    plan.inserts.map((r) => Object.keys(r).sort().map((k) => [k, k === "created_by" || k === "updated_by" ? null : r[k]])),
    plan.labNeeds.map((n) => [n.externalId, n.existingId]),
    plan.labKeyByBarcode,
    plan.lineage ? [payloadBarcodes(plan.lineage.raw_payload, "added_barcodes"), plan.lineage.accepted_lot_count] : null,
  ]);
}

/* ------------------------------------------------------------------ *
 * Rollback
 * ------------------------------------------------------------------ */

export type RollbackLot = {
  id: string;
  ccrs_inventory_external_id: string | null;
  manifest_id: string | null;
  received_qty: number | string | null;
  on_hand_qty: number | string | null;
  held_qty?: number | string | null;
  status: string | null;
};

export type RollbackPlan = {
  /** Lots that can be deleted (added here, untouched since). */
  remove: { id: string; barcode: string; qty: number }[];
  kept: { barcode: string; why: string }[];
  /** added_barcodes after the rollback (removed ones dropped). */
  remainingAdded: string[];
};

/**
 * Only an ADDED lot (in added_barcodes, on this manifest) that nothing has touched may be removed:
 * on hand = received, nothing held, still active, and no row anywhere refers to it (`activity`:
 * lot id or barcode -> what refers to it). Anything else is kept and named (never guessed).
 */
export function planMissingLinesRollback(input: {
  manifestId: string;
  addedBarcodes: readonly string[];
  lots: readonly RollbackLot[];
  activity: ReadonlyMap<string, readonly string[]>;
}): RollbackPlan {
  const added = new Set(input.addedBarcodes.map((b) => b.trim()).filter(Boolean));
  const remove: RollbackPlan["remove"] = [];
  const kept: RollbackPlan["kept"] = [];
  const byBarcode = new Map<string, RollbackLot[]>();
  for (const l of input.lots) {
    const b = clean(l.ccrs_inventory_external_id);
    if (!b || !added.has(b) || l.manifest_id !== input.manifestId) continue;
    byBarcode.set(b, [...(byBarcode.get(b) ?? []), l]);
  }
  for (const b of [...added].sort()) {
    const ls = byBarcode.get(b) ?? [];
    if (ls.length === 0) {
      kept.push({ barcode: b, why: "no lot with this barcode is on the manifest (nothing to remove)" });
      continue;
    }
    if (ls.length > 1) {
      kept.push({ barcode: b, why: `${ls.length} lots carry this barcode; check by hand` });
      continue;
    }
    const l = ls[0];
    const rec = num(l.received_qty);
    const oh = num(l.on_hand_qty);
    const held = num(l.held_qty ?? 0) ?? 0;
    const refs = [...(input.activity.get(l.id) ?? []), ...(input.activity.get(b) ?? [])];
    if (l.status !== "active") kept.push({ barcode: b, why: `the lot is ${l.status ?? "without a status"} now` });
    else if (rec == null || oh == null || rec !== oh) kept.push({ barcode: b, why: `on hand ${oh ?? "?"} is not the received ${rec ?? "?"} (it was sold or adjusted)` });
    else if (held !== 0) kept.push({ barcode: b, why: "part of it is held" });
    else if (refs.length > 0) kept.push({ barcode: b, why: `it is already used by: ${[...new Set(refs)].sort().join(", ")}` });
    else remove.push({ id: l.id, barcode: b, qty: rec });
  }
  const gone = new Set(remove.map((r) => r.barcode));
  return { remove, kept, remainingAdded: [...added].filter((b) => !gone.has(b)).sort() };
}

/** raw_payload after a rollback: added_barcodes shrunk, a log entry appended (the add log is kept). */
export function rolledBackPayload(raw: unknown, plan: RollbackPlan, on: string, by: string | null): Record<string, unknown> {
  const o = { ...(asObj(raw) ?? {}) };
  const log = Array.isArray(o.added_lines) ? [...(o.added_lines as unknown[])] : [];
  o.added_barcodes = plan.remainingAdded;
  o.added_lines = [...log, { rule: "cultivera-missing-lines", rolled_back: plan.remove.map((r) => r.barcode).sort(), on, by }];
  return o;
}

/* ------------------------------------------------------------------ *
 * Self-tests
 * ------------------------------------------------------------------ */

export function __runCultiveraMissingLinesCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (cond: unknown, msg: string) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`  FAIL cultivera-missing-lines-core: ${msg}`);
    }
  };

  const MID = "41162bde-cfae-4020-8489-c22814e4132c";
  const lab = (id: string, passedLab: boolean | null = true) => ({
    lab_result_id: id,
    lab_result_status: passedLab === false ? "failed" : "passed",
    coa: "https://files.example.com/coa.pdf",
    potency: [{ type: "thc", value: 75.5, unit: "pct" }],
    lab_result_list: [{ lab_result_id: id, lab_result_status: passedLab === false ? "failed" : "passed", coa_expire_date: "2027-05-10" }],
  });
  const item = (inv: string, o: Record<string, unknown> = {}) => ({
    product_name: `P_${inv}`,
    inventory_id: inv,
    qty: "15",
    uom: "Unit",
    line_price: "135.00",
    unit_weight: "1",
    unit_weight_uom: "Unit",
    is_sample: false,
    is_medical: true,
    inventory_category: "EndProduct",
    inventory_type: "Concentrate for Inhalation",
    strain_name: "Chocolope",
    lab_result_passed: "passed",
    lab_result_data: lab(`WA-${inv}`),
    ...o,
  });
  const docOf = (items: unknown[], o: Record<string, unknown> = {}) =>
    JSON.stringify({
      document_name: "WCIA Transfer Schema",
      document_schema_version: "2.1.0",
      from_license_number: "435011",
      from_license_name: "CERES - 435011",
      to_license_number: "413541",
      transfer_id: "00005187025265601",
      external_id: "0000045179",
      transferred_at: "2026-10-09T07:00:00+00:00",
      inventory_transfer_items: items,
      ...o,
    });
  const DOC = docOf([item("B1"), item("B2"), item("NEW1"), item("NEW2", { qty: "8", line_price: "72.00", lab_result_data: lab("WA-SHARED") }), item("NEW3", { lab_result_data: lab("WA-SHARED") })]);
  const target = (o: Partial<MissingLinesTarget> = {}): MissingLinesTarget => ({
    id: MID,
    manifest_number: "00005187025265601",
    vendor_id: "ven-1",
    vendor_label: "CERES",
    status: "accepted",
    accepted_at: "2026-10-12T21:36:16.653Z",
    updated_at: "2026-11-01T00:00:00Z",
    raw_payload: { kind: RECONSTRUCTED_MANIFEST_KIND, import_id: "imp", barcodes: ["B1", "B2"], other_lines: 3 },
    ...o,
  });
  const fact = (o: Partial<LedgerFact> = {}): LedgerFact => ({ state: "seed", productExternalId: "C1-1", productState: "seed", productFiledName: "P", ...o });
  const ledgerAll = new Map<string, LedgerFact>(["B1", "B2", "NEW1", "NEW2", "NEW3"].map((b) => [b, fact()]));
  const base = (o: Partial<MissingLinesInput> = {}): MissingLinesInput => ({
    docText: DOC,
    target: target(),
    targetLots: [
      { id: "l1", lot_code: "B1", ccrs_inventory_external_id: "B1", brand_id: "br-1", received_qty: 15, status: "active" },
      { id: "l2", lot_code: "B2", ccrs_inventory_external_id: "B2", brand_id: "br-1", received_qty: 23, status: "active" },
    ],
    holders: [
      { id: "l1", manifest_id: MID, lot_code: "B1", ccrs_inventory_external_id: "B1" },
      { id: "l2", manifest_id: MID, lot_code: "B2", ccrs_inventory_external_id: "B2" },
    ],
    ledger: ledgerAll,
    existingLabs: new Map([["WA-SHARED", "lab-existing"]]),
    pacificToday: "2026-11-30",
    actorId: "staff-1",
    docSource: { kind: "url", url: "https://files.cultivera.com/x.json" },
    docSha256: "a".repeat(64),
    ...o,
  });

  const p = planMissingLines(base());
  ok(p.ok && p.refusals.length === 0, "clean plan ok");
  ok(p.summary.add === 3 && p.summary.onManifest === 2 && p.inserts.length === 3, "3 to add, 2 already here");
  ok(p.summary.addUnits === 38 && p.summary.addCostCents === 15 * 900 + 8 * 900 + 15 * 900, "units + cost (cents) of the added lines");
  const r = p.inserts[0];
  ok(r.lot_code === "NEW1" && r.ccrs_inventory_external_id === "NEW1" && r.vendor_inventory_external_id === "NEW1", "CCRS id = vendor id = barcode, byte for byte");
  ok(r.vendor_inventory_external_id_source === "wcia_json", "vendor id stamped as read from the WCIA JSON");
  ok(r.status === "active" && !("disposition" in r), "active like its migrated siblings, no dock disposition");
  ok(r.received_qty === 15 && r.on_hand_qty === 15 && r.unit_cost_minor_units === 900, "received = on hand = document qty; cost in cents");
  ok(r.received_on === "2026-10-12" && r.received_on_source === "manifest", "received on = Pacific day of the manifest's acceptance");
  ok(r.received_on_set_at === "2026-10-12T21:36:16.653Z", "received date stamped at the accept instant");
  ok(typeof r.notes === "string" && r.notes.startsWith(MIGRATION_MARKER) && /Received 2026-10-12\./.test(r.notes), "notes carry the migration marker + machine-read received date");
  ok(String(r.notes).includes("00005187025265601") && String(r.notes).includes("0000045179"), "notes carry the provenance");
  ok(r.vendor_id === "ven-1" && r.brand_id === "br-1" && r.manifest_id === MID, "vendor, brand, manifest");
  ok(r.expires_on === "2027-05-10" && r.expires_on_source === "manifest", "expiry from the document");
  ok(r.is_sample === false && r.created_by === "staff-1", "not a sample; actor stamped");
  ok(p.inserts.every((x) => !("lab_result_id" in x)), "lab ids are filled by the store");
  ok(p.labKeyByBarcode.NEW1 === "WA-NEW1" && p.labKeyByBarcode.NEW2 === "WA-SHARED" && p.labKeyByBarcode.NEW3 === "WA-SHARED", "lab key per barcode");
  ok(p.labNeeds.length === 2 && p.labNeeds.find((n) => n.externalId === "WA-SHARED")?.existingId === "lab-existing", "shared lab reused once");
  ok(p.labNeeds.find((n) => n.externalId === "WA-NEW1")?.existingId === null, "unknown lab will be inserted");
  ok(p.lineage !== null && payloadBarcodes(p.lineage.raw_payload, "added_barcodes").join() === "NEW1,NEW2,NEW3", "lineage: added_barcodes");
  ok(p.lineage !== null && payloadBarcodes(p.lineage.raw_payload, "barcodes").join() === "B1,B2", "lineage: the export's barcodes untouched");
  ok(p.lineage?.accepted_lot_count === 5, "accepted lot count recounted");
  ok(p.lineage !== null && (p.lineage.raw_payload.added_lines as { doc_sha256: string }[])[0].doc_sha256 === "a".repeat(64), "log carries the document hash");
  ok(p.warnings.some((w) => w.includes("B2") && w.includes("our received 23")), "a quantity difference on an existing lot is shown, never changed");

  // Idempotent: after Apply every line is here.
  const after = planMissingLines(
    base({
      target: target({ raw_payload: p.lineage!.raw_payload }),
      targetLots: [...base().targetLots, ...["NEW1", "NEW2", "NEW3"].map((b) => ({ id: b, lot_code: b, ccrs_inventory_external_id: b, brand_id: "br-1", received_qty: 15, status: "active" }))],
      holders: [...base().holders, ...["NEW1", "NEW2", "NEW3"].map((b) => ({ id: b, manifest_id: MID, lot_code: b, ccrs_inventory_external_id: b }))],
    }),
  );
  ok(after.ok && after.inserts.length === 0 && after.lineage === null && after.summary.onManifest === 5, "re-run adds nothing");

  // Refusals.
  ok(!planMissingLines(base({ target: target({ raw_payload: { kind: "wcia" } }) })).ok, "native manifest refused");
  ok(!planMissingLines(base({ target: target({ raw_payload: null }) })).ok, "no payload refused");
  ok(!planMissingLines(base({ target: target({ id: "nope" }) })).ok, "bad id refused");
  ok(!planMissingLines(base({ target: target({ status: "received" }) })).ok, "not-accepted manifest refused");
  ok(!planMissingLines(base({ target: target({ vendor_id: null }) })).ok, "vendorless manifest refused");
  ok(!planMissingLines(base({ target: target({ manifest_number: "0000999" }) })).ok, "other transfer number refused");
  ok(!planMissingLines(base({ target: target({ accepted_at: null }) })).ok, "no accept time refused");
  ok(!planMissingLines(base({ target: target({ accepted_at: "2026-12-05T20:00:00Z" }) })).ok, "accept after today refused");
  ok(!planMissingLines(base({ docText: docOf([item("NEW1")], { to_license_number: "999999" }) })).ok, "document to another license refused");
  ok(!planMissingLines(base({ docText: "{bad" })).ok, "unreadable document refused");
  ok(!planMissingLines(base({ docText: JSON.stringify({ items: [{ sku: 1 }] }) })).ok, "non-WCIA document refused");
  ok(!planMissingLines(base({ ledger: null })).ok, "unread ledger refused");
  const notHeld = planMissingLines(base({ ledger: new Map([...ledgerAll].filter(([k]) => k !== "NEW1")) }));
  ok(!notHeld.ok && notHeld.lines.find((l) => l.barcode === "NEW1")?.outcome === "refused", "a barcode CCRS does not hold is refused");
  ok(!planMissingLines(base({ ledger: new Map([...ledgerAll, ["NEW1", fact({ state: "deleted" })]]) })).ok, "deleted ledger state refused");
  ok(!planMissingLines(base({ ledger: new Map([...ledgerAll, ["NEW1", fact({ productFiledName: null })]]) })).ok, "unnamed filed product refused");
  ok(!planMissingLines(base({ ledger: new Map([...ledgerAll, ["NEW1", fact({ productState: "deleted" })]]) })).ok, "deleted filed product refused");
  ok(!planMissingLines(base({ ledger: new Map([...ledgerAll, ["NEW1", fact({ productExternalId: null })]]) })).ok, "no filed product refused");
  const away = planMissingLines(base({ holders: [...base().holders, { id: "x", manifest_id: "other", lot_code: null, ccrs_inventory_external_id: null, vendor_inventory_external_id: "NEW2" }] }));
  ok(!away.ok && away.summary.elsewhere === 1, "a barcode on a lot elsewhere (even only as vendor id) refuses");
  ok(!planMissingLines(base({ docText: docOf([item("NEW1"), item("NEW1")]) })).ok, "duplicate barcode lines refused");
  ok(!planMissingLines(base({ docText: docOf([item("NEW1", { is_sample: true })]) })).ok, "sample line refused");
  ok(!planMissingLines(base({ docText: docOf([item("NEW1", { qty: "0" })]) })).ok, "zero qty refused");
  ok(!planMissingLines(base({ docText: docOf([item("NEW1", { line_price: undefined })]) })).ok, "no cost refused");
  ok(!planMissingLines(base({ docText: docOf([item("NEW1", { lab_result_passed: "failed", lab_result_data: lab("WA-F", false) })]) })).ok, "failed lab refused");
  ok(!planMissingLines(base({ docText: docOf([item("", {})]) })).ok, "blank barcode refused");
  ok(!planMissingLines(base({ docText: docOf([item("X".repeat(101))]), ledger: new Map([["X".repeat(101), fact()]]) })).ok, "over-long barcode refused");
  ok(!planMissingLines(base({ targetLots: [...base().targetLots, { id: "l3", lot_code: "B9", ccrs_inventory_external_id: "B9", brand_id: "br-2", received_qty: 1, status: "active" }] })).ok, "two brands on the manifest refused");
  const noBrand = planMissingLines(base({ targetLots: base().targetLots.map((l) => ({ ...l, brand_id: null })) }));
  ok(noBrand.ok && noBrand.brandId === null && noBrand.warnings.some((w) => w.includes("brand")), "no brand: warned, null");
  const vend = planMissingLines(base({ target: target({ vendor_label: "PHAT PANDA" }) }));
  ok(vend.ok && vend.warnings.some((w) => w.includes("same vendor")), "vendor label mismatch is a warning");
  const nolab = planMissingLines(base({ docText: docOf([item("NEW1", { lab_result_data: undefined, lab_result_passed: undefined, lab_result_link: undefined })]) }));
  ok(nolab.ok && nolab.labKeyByBarcode.NEW1 === null && nolab.labNeeds.length === 0, "no lab: added without one");

  // Digest
  const d1 = missingLinesDigestBody(p, target());
  ok(d1 === missingLinesDigestBody(planMissingLines(base()), target()), "digest stable");
  ok(d1 === missingLinesDigestBody(planMissingLines(base({ actorId: "other" })), target()), "digest ignores who previews");
  ok(d1 !== missingLinesDigestBody(p, target({ updated_at: "2026-11-02T00:00:00Z" })), "digest changes with the manifest");
  ok(d1 !== missingLinesDigestBody(planMissingLines(base({ existingLabs: new Map() })), target()), "digest changes with lab reuse");

  // Keys / hrefs
  ok(missingLinesDocKey(MID, "a".repeat(64)) === `missing-lines/${MID}/${"a".repeat(64)}.json`, "doc key");
  ok(missingLinesDocKey("../x", "a".repeat(64)) === null && missingLinesDocKey(MID, "zz") === null, "unsafe doc key refused");
  ok(missingLinesHref(MID, { doc: "abc" }) === `/admin/menu-imports/missing-lines?manifest=${MID}&doc=abc`, "href");
  ok(missingLinesHref(MID, { doc: "abc", src: "https://x.test/a.json" }).endsWith("&src=https%3A%2F%2Fx.test%2Fa.json"), "href keeps an https source");
  ok(!missingLinesHref(MID, { doc: "abc", src: "javascript:alert(1)" }).includes("src="), "href drops a non-https source");
  ok(payloadBarcodes({ added_barcodes: ["a", 3, " b ", ""] }, "added_barcodes").join() === "a,b" && payloadBarcodes(null, "barcodes").length === 0, "payloadBarcodes");

  // Rollback
  const rl = (id: string, b: string, o: Partial<RollbackLot> = {}): RollbackLot => ({ id, ccrs_inventory_external_id: b, manifest_id: MID, received_qty: 15, on_hand_qty: 15, held_qty: 0, status: "active", ...o });
  const rb = planMissingLinesRollback({
    manifestId: MID,
    addedBarcodes: ["N1", "N2", "N3", "N4", "N5", "N6", "N7"],
    lots: [rl("a", "N1"), rl("b", "N2", { on_hand_qty: 14 }), rl("c", "N3"), rl("d", "N4", { status: "quarantine" }), rl("e", "N5", { held_qty: 1 }), rl("f", "N6", { manifest_id: "other" }), rl("g", "B1")],
    activity: new Map([["c", ["inventory_adjustments"]]]),
  });
  ok(rb.remove.length === 1 && rb.remove[0].id === "a", "only the untouched added lot is removed");
  ok(rb.kept.length === 6 && rb.kept.some((k) => k.barcode === "N2" && k.why.includes("sold or adjusted")), "sold/adjusted kept");
  ok(rb.kept.some((k) => k.barcode === "N3" && k.why.includes("inventory_adjustments")), "referenced lot kept");
  ok(rb.kept.some((k) => k.barcode === "N6" && k.why.includes("no lot")) && rb.kept.some((k) => k.barcode === "N7"), "lot elsewhere / gone is never touched");
  ok(!rb.remove.some((x) => x.barcode === "B1"), "an export lot is never removed");
  ok(rb.remainingAdded.join() === "N2,N3,N4,N5,N6,N7", "added list shrinks by the removed only");
  const rbSale = planMissingLinesRollback({ manifestId: MID, addedBarcodes: ["N1"], lots: [rl("a", "N1")], activity: new Map([["N1", ["order_lines"]]]) });
  ok(rbSale.remove.length === 0 && rbSale.kept[0].why.includes("order_lines"), "a sold barcode is kept");
  const rbDup = planMissingLinesRollback({ manifestId: MID, addedBarcodes: ["N1"], lots: [rl("a", "N1"), rl("b", "N1")], activity: new Map() });
  ok(rbDup.remove.length === 0 && rbDup.kept[0].why.includes("2 lots"), "two lots on one barcode: kept");
  const rp = rolledBackPayload({ kind: RECONSTRUCTED_MANIFEST_KIND, barcodes: ["B1"], added_barcodes: ["N1", "N2"], added_lines: [{ x: 1 }] }, rb, "2026-12-01", "s");
  ok((rp.barcodes as string[]).join() === "B1" && (rp.added_barcodes as string[]).join() === rb.remainingAdded.join() && (rp.added_lines as unknown[]).length === 2, "rolled-back payload keeps the export lineage and the log");
  return { passed, failed };
}
