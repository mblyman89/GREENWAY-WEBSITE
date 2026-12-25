/**
 * src/lib/compliance/ccrs-preflight-core.ts — CCRS bible slice S-02
 * (docs/ccrs-bible/09-slice-plan.md § S-02; closes Part 04 gaps E7–E13)
 *
 * PURE. No I/O, no Supabase, no Date.now(). Every function here takes plain
 * data and returns plain data so the whole pre-flight surface is unit-testable
 * and can run in the browser (the hub) and on the server (the zip route)
 * without divergence.
 *
 * WHY THIS FILE EXISTS
 * The LCB rejects an upload FILE-WIDE on a single bad row, and it reports the
 * rejection only by email to whoever uploaded it [FAQ L0102]. A row that will
 * be rejected is therefore worse than a missing row with a blocking error in
 * front of it — we must catch these BEFORE the zip is built.
 *
 * GROUND (verbatim, verified against lcb/guide.txt + lcb/faq.txt at the md5s
 * recorded in docs/ccrs-bible/13-sources.md):
 *   E7  [G L0614]  "TotalCost cannot equal 0"
 *       [FAQ L0035] "CCRS requires a value above $0.00 to be entered on the
 *                   Total Cost field for an inventory ID to be reported. While
 *                   the provided Trade Samples do not have a value, a value of
 *                   $0.01 needs to be entered into the Total Cost field for
 *                   Trade Samples. Please ensure you are including in the name
 *                   and Description: Trade Sample."
 *   E8  [G L0597]  "QuanityOnHand is greater than InitialQuantity"  (sic — the
 *                  guide misspells "Quantity"; quoted exactly as printed)
 *   E9  [G L0434]  "If Useable Cannabis is selected, Unit Weight Gram cannot be 0"
 *       [G L0489-L0490] "Note: required when InventoryType = Useable cannabis,
 *                  or Cannabis Mix Packaged All other product types weight can
 *                  be reported as 0"
 *   E10 [G L0482-L0483] "Note: required when inventorytype = Useable cannabis,
 *                  or Cannabis Mix Packaged"   ← the Description field
 *       [G L0480]  "Data Field Type (character limit): text (250)"
 *   E11 [G L0358]  "Strain name is invalid, cannot be Unknown, THC, or Other."
 *   E12 [G L1377]  "CannabisExciseTax does not equal 37% of UnitPrice"
 *       [FAQ L0155-L0160] worked example: QTY 3, Unit Price $5.00,
 *                  Discount $3.00, Sales Tax (10%) $1.20, Other Tax (37%) $4.44
 *   E13 [G L1111]  "Inventory AdjustmentDetail missing"
 *
 * SPELLING NOTE: the guide writes "Useable cannabis"; CCRS Table 2 (the
 * enum-of-record, see ccrs-batch-core.ts L204-L209) spells it "Usable
 * Cannabis". We match on the CANONICAL Table 2 value that our own builder
 * emits, and tolerate the guide's spelling on input. Never re-spell an enum
 * from memory of the prose.
 */

/* ------------------------------------------------------------------ *
 * Issue codes — the stable contract consumed by the hub (Part 08 §C).
 * ------------------------------------------------------------------ */

export const CCRS_ISSUE_CODES = [
  "E3_EXTERNAL_ID_UNASSIGNED",
  "E7_TOTALCOST_ZERO",
  "E7_SAMPLE_DESCRIPTION",
  "E8_ONHAND_GT_INITIAL",
  "E9_UNITWEIGHT_ZERO_USABLE",
  "E10_DESCRIPTION_REQUIRED",
  "E10_DESCRIPTION_TOO_LONG",
  "E11_STRAIN_NAME_RESERVED",
  "E12_EXCISE_NOT_37PCT",
  "E13_ADJUSTMENT_DETAIL_MISSING",
  "E38_FIELD_HAS_LINE_BREAK",
  "E39_STRAIN_CASE_VARIANT",
  "E40_PRODUCT_NAME_FROM_LEDGER",
  "E41_LEDGER_WITHHELD",
  "E42_FIELD_HAS_COMMA",
  "E43_FIELD_HAS_DOUBLE_QUOTE",
  "E44_FREE_TEXT_REWRITTEN",
  "E45_HELD_LOT_NOT_AN_AREA",
  "E46_AREA_LEDGER",
  "E47_LOT_PRODUCT_NOT_IN_MENU",
  "E48_SALE_CORRECTION_WITHHELD",
  "E49_SALE_LINE_ALREADY_HELD",
  "E50_ZERO_EXCISE_NOT_MEDICAL",
  "E14_TRANSFER_FIELD_MISSING",
  "E14_TRANSFER_VENDOR_ID_UNKNOWN",
  "E14_TRANSFER_SAME_LICENSE",
  "E14_TRANSFER_QUANTITY",
  "E14_TRANSFER_LEDGER_WITHHELD",
  "E14_TRANSFER_LOT_NOT_REPORTED",
  "E51_INVENTORY_UNCHANGED_NOT_SENT",
  "E52_CULTIVERA_LOT_NOT_ON_RECORD",
  "E53_PROD_LEDGER_NOT_LOADED",
  "E54_CULTIVERA_ID_NOT_BARCODE",
  "E55_INTAKE_LOT_ON_CULTIVERA_RECORD",
  "E56_EVENT_ROW_LOT_HELD",
  "E57_PRODUCT_TYPE_UNKNOWN",
  "E58_PRODUCT_ON_CLEANUP_LIST",
  "E59_LEDGER_DUPLICATE_HELD",
  "E60_ROW_REFUSED_HELD",
  "E61_IN_FLIGHT_HELD",
  "E62_ADJUSTMENT_LEDGER",
  "E63_TRANSFER_CORRECTION_PENDING",
  "E64_INVENTORY_NO_STRAIN",
  "E65_INVENTORY_STRAIN_FROM_CCRS",
  "E66_SALE_LINE_LEFT_OUT",
] as const;

export type CcrsIssueCode = (typeof CCRS_ISSUE_CODES)[number];

/** One offending row, surfaced to the operator so it is fixable. Never capped. */
export type CcrsIssueRow = {
  /** Stable internal id (lot id, order id, product key) for the fix-link. */
  id: string;
  /** Human label an employee will recognise (lot code, order number, name). */
  label: string;
  /** What exactly is wrong, with the numbers. */
  detail?: string;
};

export type CcrsPreflightIssue = {
  code: CcrsIssueCode;
  severity: "error" | "warning";
  /** The LCB pin this check is grounded in — shown in the hub tooltip. */
  specPin: string;
  message: string;
  rows: CcrsIssueRow[];
};

/**
 * The two InventoryTypes for which the guide makes Description and
 * UnitWeightGrams mandatory [G L0482-L0483], [G L0489-L0490].
 * Compared case-insensitively and whitespace-collapsed so both the guide's
 * "Useable cannabis" and Table 2's "Usable Cannabis" resolve.
 */
const WEIGHT_AND_DESCRIPTION_REQUIRED_TYPES = ["usable cannabis", "cannabis mix packaged"];

/** Normalize an InventoryType for comparison. Tolerates Useable/Usable. */
export function normalizeInventoryTypeKey(type: string | null | undefined): string {
  return (type ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^useable /, "usable ");
}

export function requiresWeightAndDescription(type: string | null | undefined): boolean {
  return WEIGHT_AND_DESCRIPTION_REQUIRED_TYPES.includes(normalizeInventoryTypeKey(type));
}

/* ------------------------------------------------------------------ *
 * E11 — reserved strain names  [G L0358]
 * ------------------------------------------------------------------ */

/**
 * "Strain name is invalid, cannot be Unknown, THC, or Other." [G L0358]
 *
 * EXACT-match only (case-insensitive, trimmed). "Other Kush" is a legitimate
 * strain name and MUST pass — a substring test would reject real inventory,
 * which is why this compares the whole normalized string.
 */
export const RESERVED_STRAIN_NAMES = ["unknown", "thc", "other"] as const;

export function isReservedStrainName(name: string | null | undefined): boolean {
  const n = (name ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return (RESERVED_STRAIN_NAMES as readonly string[]).includes(n);
}

/* ------------------------------------------------------------------ *
 * E7 — TotalCost  [G L0614] + trade samples [FAQ L0035]
 * ------------------------------------------------------------------ */

/** The exact value the FAQ requires for a trade sample: one cent. [FAQ L0035] */
export const TRADE_SAMPLE_TOTAL_COST = "0.01";

/** The token the FAQ requires in the Name and Description. [FAQ L0035] */
export const TRADE_SAMPLE_TOKEN = "Trade Sample";

export type LotCostInput = {
  id: string;
  label: string;
  /** unit_cost_minor_units × received_qty, in cents. Null/0 means unknown. */
  totalCostMinorUnits: number | null;
  isSample?: boolean;
};

/**
 * Decide the TotalCost string for one inventory row.
 *
 * A trade sample has no value, but CCRS still requires a positive number, and
 * the FAQ dictates exactly $0.01 [FAQ L0035]. Anything else that is <= 0 is an
 * E7 error and the row must NOT be emitted: the LCB rejects that row (CCRS
 * accepts row-by-row, U-17 CLOSED FALSE) and everything referencing it then
 * fails, so a missing row with a blocking error in front of it is strictly
 * safer than a row we know will be rejected.
 */
export function totalCostForLot(lot: LotCostInput): { value: string | null; ok: boolean } {
  if (lot.isSample) return { value: TRADE_SAMPLE_TOTAL_COST, ok: true };
  const minor = lot.totalCostMinorUnits;
  if (minor == null || !Number.isFinite(minor) || minor <= 0) return { value: null, ok: false };
  return { value: (minor / 100).toFixed(2), ok: true };
}

/* ------------------------------------------------------------------ *
 * E12 — excise must equal 37% of the taxable base  [G L1377]
 * ------------------------------------------------------------------ */

/** 37% expressed in basis points, per [G L1377] / [FAQ L0160]. */
export const CCRS_EXCISE_BPS = 3700;

/**
 * Half-up rounding on minor units — identical to `applyBps` in
 * src/lib/reports/tax.ts L80-L81 and src/lib/medical/tax.ts L43-L44
 * (`Math.round((amountMinor * bps) / 10000)`). Duplicated here ONLY so this
 * core stays dependency-free; the test asserts the two agree, so they cannot
 * drift apart silently.
 */
export function exciseFromBaseMinor(baseMinorUnits: number, bps: number = CCRS_EXCISE_BPS): number {
  return Math.round((baseMinorUnits * bps) / 10000);
}

/**
 * The taxable base the LCB's own example uses [FAQ L0155-L0160]:
 *   QTY 3 × Unit Price $5.00 − Discount $3.00 = $12.00
 *   Other Tax (37%) = $4.44   Sales Tax (10%) = $1.20
 * All inputs are MINOR units (cents) to avoid float drift.
 */
export function taxableBaseMinor(
  quantity: number,
  unitPriceMinorUnits: number,
  discountMinorUnits: number,
): number {
  return Math.max(0, quantity * unitPriceMinorUnits - discountMinorUnits);
}

export type ExciseCheckInput = {
  id: string;
  label: string;
  quantity: number;
  unitPriceMinorUnits: number;
  discountMinorUnits: number;
  /** What the POS actually stored / what we are about to report, in cents. */
  storedExciseMinorUnits: number;
  /**
   * A medical-exempt line legitimately reports 0 tax, but ONLY when the sale is
   * RecreationalMedical [G L1378]. Part 10 governs when that can occur; today
   * IsMedical is always FALSE, so this defaults to false and the check applies.
   */
  isMedicalExempt?: boolean;
};

/**
 * Tolerance of one cent. The LCB compares a rounded currency value, and our
 * own half-up rounding can legitimately differ from a POS that rounded a
 * fraction the other way. Anything beyond a cent is a real mismatch.
 */
export const EXCISE_TOLERANCE_MINOR_UNITS = 1;

export function checkExciseRow(input: ExciseCheckInput): CcrsIssueRow | null {
  if (input.isMedicalExempt) return null; // [G L1378] "Only Medical … 0"
  const base = taxableBaseMinor(
    input.quantity,
    input.unitPriceMinorUnits,
    input.discountMinorUnits,
  );
  const expected = exciseFromBaseMinor(base);
  const delta = Math.abs(expected - input.storedExciseMinorUnits);
  if (delta <= EXCISE_TOLERANCE_MINOR_UNITS) return null;
  return {
    id: input.id,
    label: input.label,
    detail: `stored ${(input.storedExciseMinorUnits / 100).toFixed(2)} expected ${(
      expected / 100
    ).toFixed(2)} (37% of ${(base / 100).toFixed(2)})`,
  };
}

/* ------------------------------------------------------------------ *
 * E13 — InventoryAdjustment detail  [G L1111]
 * ------------------------------------------------------------------ */

/**
 * Reasons for which CCRS requires a free-text AdjustmentDetail. "Other" and
 * "Theft" carry no self-evident explanation, so the LCB errors with
 * "Inventory AdjustmentDetail missing" [G L1111] when the field is blank.
 */
export const DETAIL_REQUIRED_REASONS = ["Other", "Theft"] as const;

export function adjustmentDetailRequired(ccrsReason: string): boolean {
  return (DETAIL_REQUIRED_REASONS as readonly string[]).includes((ccrsReason ?? "").trim());
}

/** Stable prefix so the I/O wrapper maps a skip to the CODED issue, not W16. */
export const E13_SKIP_PREFIX = "E13:";

/* ------------------------------------------------------------------ *
 * Row-level decisions used by the REAL builders.
 *
 * `ccrs-batch.ts` is `server-only` and its per-file builders are private, so
 * they cannot be imported by a unit test. Rather than export them (which would
 * drag `server-only` into the test runner) or mock Supabase, the actual
 * decision for each row lives HERE and the builder calls it. The test then
 * exercises the same code path production does — not a copy of it.
 * ------------------------------------------------------------------ */

export type InventoryRowFacts = {
  id: string;
  label: string;
  initialQty: number;
  onHandQty: number;
  totalCostMinorUnits: number | null;
  isSample?: boolean;
};

export type InventoryRowVerdict =
  | { emit: true; totalCost: string }
  | { emit: false; code: CcrsIssueCode; row: CcrsIssueRow };

/**
 * Decide whether one Inventory row may be emitted.
 *
 * ORDER MATTERS: E8 is evaluated before E7. A lot with a bad count AND no cost
 * is reported as the count problem first, because fixing the count is what the
 * operator must do to the physical lot; the cost is a data-entry fix.
 */
export function inventoryRowVerdict(f: InventoryRowFacts): InventoryRowVerdict {
  if (f.onHandQty > f.initialQty) {
    return {
      emit: false,
      code: "E8_ONHAND_GT_INITIAL",
      row: {
        id: f.id,
        label: f.label,
        detail: `on_hand ${f.onHandQty} > received ${f.initialQty}`,
      },
    };
  }
  const cost = totalCostForLot({
    id: f.id,
    label: f.label,
    totalCostMinorUnits: f.totalCostMinorUnits,
    isSample: f.isSample,
  });
  if (!cost.ok || cost.value == null) {
    return {
      emit: false,
      code: "E7_TOTALCOST_ZERO",
      row: {
        id: f.id,
        label: f.label,
        detail:
          f.totalCostMinorUnits == null
            ? "no unit cost recorded"
            : `unit cost × qty = ${f.totalCostMinorUnits}`,
      },
    };
  }
  return { emit: true, totalCost: cost.value };
}

export type ProductRowFacts = {
  id: string;
  label: string;
  /** The CANONICAL Table 2 InventoryType resolved by the builder. */
  inventoryType: string;
  unitWeightGrams: string;
  description: string;
};

/** E9 + E10 for one Product row. Returns every code that fired (never just the first). */
export function productRowIssues(f: ProductRowFacts): Array<{
  code: CcrsIssueCode;
  row: CcrsIssueRow;
}> {
  const out: Array<{ code: CcrsIssueCode; row: CcrsIssueRow }> = [];
  if (!requiresWeightAndDescription(f.inventoryType)) return out;

  const grams = Number(f.unitWeightGrams);
  if (!f.unitWeightGrams.trim() || !Number.isFinite(grams) || grams <= 0) {
    out.push({
      code: "E9_UNITWEIGHT_ZERO_USABLE",
      row: {
        id: f.id,
        label: f.label,
        detail: `InventoryType "${f.inventoryType}" requires a unit weight; none recorded`,
      },
    });
  }
  if (!f.description.trim()) {
    out.push({
      code: "E10_DESCRIPTION_REQUIRED",
      row: {
        id: f.id,
        label: f.label,
        detail: `InventoryType "${f.inventoryType}" requires a Description`,
      },
    });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Aggregation helpers
 * ------------------------------------------------------------------ */

const PINS: Record<CcrsIssueCode, string> = {
  E3_EXTERNAL_ID_UNASSIGNED: "[G L0224-L0225]",
  E7_TOTALCOST_ZERO: "[G L0614]",
  E7_SAMPLE_DESCRIPTION: "[FAQ L0035]",
  E8_ONHAND_GT_INITIAL: "[G L0597]",
  E9_UNITWEIGHT_ZERO_USABLE: "[G L0434]",
  E10_DESCRIPTION_REQUIRED: "[G L0482-L0483]",
  E10_DESCRIPTION_TOO_LONG: "[G L0480]",
  E11_STRAIN_NAME_RESERVED: "[G L0358]",
  E12_EXCISE_NOT_37PCT: "[G L1377]",
  E13_ADJUSTMENT_DETAIL_MISSING: "[G L1111]",
  // S-09: "Only load .CSV files … Do not add/remove columns." A raw line break
  // inside a value splits one record across two lines (a row with too few
  // columns, then one with too many). Whether CCRS's reader honours a quoted
  // line break is unknown (U-25), so such a row is withheld.
  E38_FIELD_HAS_LINE_BREAK: "[G L0167-L0169]",
  // S-11: "Duplicate Strain. The Strain must be unique for the LicenseNumber."
  // plus Brian A16 (never a capitalization variant). Advisory: the builder has
  // already written one spelling everywhere.
  E39_STRAIN_CASE_VARIANT: "[G L0359]",
  // S-11: Inventory.Product must match the product name "in the same format and
  // spelling as previously submitted". Advisory: the filed name was used.
  E40_PRODUCT_NAME_FROM_LEDGER: "[G L0580-L0583]",
  // S-11: Insert/Update/Delete definitions — an Update needs an existing record.
  // Blocking: the row's CCRS state is unproven, so it is withheld.
  E41_LEDGER_WITHHELD: "[G L0246-L0248]",
  // S-09b: "Do not add/remove columns." CCRS splits each row on EVERY comma
  // and ignores CSV quoting (observed PREprod P20261005A: a quoted comma
  // shifted the row and it was rejected "Operation is invalid"), so a comma
  // in any value adds a column. Blocking: the row is withheld.
  E42_FIELD_HAS_COMMA: "[G L0167-L0169]",
  // RETIRED (S-09c): a `"` in a value is accepted and re-referenceable
  // (PREprod P20261006A, 28/28 Success; U-44 CLOSED), so nothing emits E43 any
  // more. The code stays registered so issues stored before S-09c still render.
  E43_FIELD_HAS_DOUBLE_QUOTE: "[G L0167-L0169]",
  // S-09b: Product.Description / AdjustmentDetail are free text that nothing
  // joins on, so `,`→`;` instead of withholding (a `"` is kept, S-09c). Advisory.
  E44_FREE_TEXT_REWRITTEN: "[G L0167-L0169]",
  // S-13 (plan name W-quarantine-status-not-an-area): a quarantine/recalled lot
  // is reported in the Sales Floor, because "IsQuarantine True only applies to
  // imported CBD … must have an entry as False." Advisory.
  E45_HELD_LOT_NOT_AN_AREA: "[G L0298-L0299]",
  // S-13: an Area id the D-03 plan Updates/Deletes is not provably held by
  // CCRS (Update/Delete need an existing record). Blocking when an error.
  E46_AREA_LEDGER: "[G L0246-L0248]",
  // S-17b (U-60): a lot names a product key that is not a visible item of the
  // published menu, so Product.csv cannot carry it. Inventory.Product must be a
  // product "already submitted … on the product.CSV" ("Invalid Product").
  // With a ledger: advisory, the lots are already withheld (E41). Legacy mode
  // (no ledger): blocking, the lot is written with a blank Product, which CCRS
  // rejects ("Product is required" [G L0578]).
  E47_LOT_PRODUCT_NOT_IN_MENU: "[G L0579-L0583]",
  E48_SALE_CORRECTION_WITHHELD: "[G L1413-L1414]",
  E49_SALE_LINE_ALREADY_HELD: "[G L1412]",
  E50_ZERO_EXCISE_NOT_MEDICAL: "[G L1378]",
  // R6-2: InventoryTransfer rows from received intake lots (ccrs-transfer-core.ts).
  E14_TRANSFER_FIELD_MISSING: "[G L1182-L1246]",
  E14_TRANSFER_VENDOR_ID_UNKNOWN: "[G L1191]",
  E14_TRANSFER_SAME_LICENSE: "[G L1205]",
  E14_TRANSFER_QUANTITY: "[G L1238]",
  E14_TRANSFER_LEDGER_WITHHELD: "[G L1190]",
  E14_TRANSFER_LOT_NOT_REPORTED: "[G L1207-L1209]",
  // R6-3: an Update row equal to what CCRS last accepted is not re-sent:
  // "No report is needed if there are no changes." Advisory (nothing to fix).
  E51_INVENTORY_UNCHANGED_NOT_SENT: "[G L0525-L0527]",
  // R74 S25 (ccrs-identity-guard-core): a Cultivera lot whose id is not on the
  // CCRS record would be an Insert, "create a new record with a unique external
  // identifier", instead of updating Cultivera's filing (examiner: "continue to
  // use the IDs already submitted and use the update path" [EXAM L0096]).
  // Blocking: the lot is held (production only).
  E52_CULTIVERA_LOT_NOT_ON_RECORD: "[G L0246-L0248]",
  // R74 S25: a production batch without the ledger routes every row Insert
  // under our ids. Blocking: the export is refused.
  E53_PROD_LEDGER_NOT_LOADED: "[G L0246-L0248]",
  // R74 S25: the ExternalIdentifier "assigned by the licensee (or integrator)"
  // differs from the barcode the Cultivera lot was imported with. Advisory.
  E54_CULTIVERA_ID_NOT_BARCODE: "[G L0219-L0225]",
  // R74 S25: an intake lot whose id CCRS already holds under a Cultivera-filed
  // product is an Update named by that filed product. Advisory.
  E55_INTAKE_LOT_ON_CULTIVERA_RECORD: "[G L0580-L0583]",
  // R74 S39: a Sale/Adjustment row naming a lot this batch holds back is held
  // with it (re-sent once the lot is on file) instead of failing the upload.
  E56_EVENT_ROW_LOT_HELD: "[G L1302-L1304]",
  // R74 S42 (owner, Round 22: "nothing blocks me"). Each is HELD BACK: the
  // rows are left out of the files, the rest uploads (U-17 CLOSED FALSE).
  // E57: a product whose InventoryType resolves to no CCRS type.
  E57_PRODUCT_TYPE_UNKNOWN: "[G L0415-L0417]",
  // E58: a product the owner put on the CCRS clean-up list (relic data).
  E58_PRODUCT_ON_CLEANUP_LIST: "[G L0579]",
  // E59: our ledger copy holds an id twice; only those records wait.
  E59_LEDGER_DUPLICATE_HELD: "[G L0246-L0248]",
  // E60: a row the offline check or the ledger self-check refuses.
  E60_ROW_REFUSED_HELD: "[G L0246-L0248]",
  // W-3 (ccrs-inflight-hold-core): a row an earlier file still waiting for
  // its CCRS answer already carries is not sent twice; the ExternalIdentifier
  // "must be unique for each row". Advisory: it was sent, it is not owed.
  E61_IN_FLIGHT_HELD: "[G L0219-L0221]",
  // W-3: InventoryAdjustment ADJ- ids routed against the ledger. Already held
  // -> advisory (not re-sent); unproven or unreadable -> held back (owed).
  E62_ADJUSTMENT_LEDGER: "[G L0219-L0221]",
  // C1 (ccrs-transfer-core rule 7): a transfer CCRS holds whose facts changed
  // since CCRS accepted it waits for the owner's approval, then goes as an
  // Update with the same id: "the update path is the correct way to make
  // corrections" (examiner). Held back (owed) until approved.
  // C1: the LCB FAQ Q/A "how will they correct this? ... They would perform an
  // \"Update\" operation" (the issue-code contract takes G/FAQ pins only); the
  // examiner confirmed it for transfers [EXAM2 L0058].
  E63_TRANSFER_CORRECTION_PENDING: "[FAQ L0058-L0059]",
  // P-F (ccrs-strain-fill-core): an Inventory row never goes with a blank
  // Strain ("Required on which operations: Insert, Update and Delete ...
  // Strain is required"). Filled from what CCRS accepted for the lot, else
  // held back (owed) until the product has a strain.
  E64_INVENTORY_NO_STRAIN: "[G L0551-L0554]",
  // P-F: advisory. The lot was sent with the strain CCRS last accepted for it
  // (examiner Brian 4d, [EXAM2 L0034-L0035]); the rule it satisfies is the
  // guide's "Strain is required".
  E65_INVENTORY_STRAIN_FROM_CCRS: "[G L0551-L0554]",
  // GW-118: a completed sale line with no quantity or price. "UnitPrice is
  // required", so it is held (owed) instead of silently skipped.
  E66_SALE_LINE_LEFT_OUT: "[G L1351]",
};

export function specPinFor(code: CcrsIssueCode): string {
  return PINS[code];
}

/** Build a coded issue with its pin already attached. Rows are never capped. */
export function makeIssue(
  code: CcrsIssueCode,
  message: string,
  rows: CcrsIssueRow[],
  severity: "error" | "warning" = "error",
): CcrsPreflightIssue {
  return { code, severity, specPin: specPinFor(code), message, rows };
}

/* ------------------------------------------------------------------ *
 * Embedded pure self-tests (registered in pure-selftests.test.ts).
 * ------------------------------------------------------------------ */

export function __runCcrsPreflightCoreTests(): string {
  let passed = 0;
  const fail: string[] = [];
  const ok = (cond: boolean, what: string) => {
    if (cond) passed += 1;
    else fail.push(what);
  };

  // E11 — exact match only.
  ok(isReservedStrainName("Unknown"), "Unknown reserved");
  ok(isReservedStrainName(" thc "), "thc trimmed reserved");
  ok(isReservedStrainName("OTHER"), "OTHER reserved");
  ok(!isReservedStrainName("Other Kush"), "Other Kush allowed");
  ok(!isReservedStrainName("Blue Dream"), "Blue Dream allowed");

  // E7 — trade sample vs zero cost.
  ok(totalCostForLot({ id: "1", label: "L1", totalCostMinorUnits: 50000 }).value === "500.00",
    "cost 500.00");
  ok(totalCostForLot({ id: "1", label: "L1", totalCostMinorUnits: null }).ok === false,
    "null cost is E7");
  ok(totalCostForLot({ id: "1", label: "L1", totalCostMinorUnits: 0 }).ok === false,
    "zero cost is E7");
  ok(
    totalCostForLot({ id: "1", label: "L1", totalCostMinorUnits: null, isSample: true }).value ===
      "0.01",
    "sample is 0.01",
  );

  // E12 — the LCB's own worked example [FAQ L0155-L0160].
  const base = taxableBaseMinor(3, 500, 300);
  ok(base === 1200, "FAQ base is 12.00");
  ok(exciseFromBaseMinor(base) === 444, "FAQ excise is 4.44");
  ok(exciseFromBaseMinor(base, 1000) === 120, "FAQ sales tax is 1.20");
  ok(
    checkExciseRow({
      id: "o1",
      label: "#1",
      quantity: 3,
      unitPriceMinorUnits: 500,
      discountMinorUnits: 300,
      storedExciseMinorUnits: 444,
    }) === null,
    "matching excise passes",
  );
  ok(
    checkExciseRow({
      id: "o1",
      label: "#1",
      quantity: 3,
      unitPriceMinorUnits: 500,
      discountMinorUnits: 300,
      storedExciseMinorUnits: 120,
    }) !== null,
    "mismatched excise fails",
  );

  // E9/E10 type gate.
  ok(requiresWeightAndDescription("Usable Cannabis"), "Usable Cannabis gated");
  ok(requiresWeightAndDescription("Useable cannabis"), "guide spelling gated");
  ok(requiresWeightAndDescription("Cannabis Mix Packaged"), "Mix Packaged gated");
  ok(!requiresWeightAndDescription("Concentrate"), "Concentrate not gated");

  // E13.
  ok(adjustmentDetailRequired("Other"), "Other needs detail");
  ok(adjustmentDetailRequired("Theft"), "Theft needs detail");
  ok(!adjustmentDetailRequired("Destruction"), "Destruction does not");

  if (fail.length) throw new Error(`FAIL: ${fail.join("; ")}`);
  return `ccrs-preflight-core: ${passed} passed, 0 failed`;
}
