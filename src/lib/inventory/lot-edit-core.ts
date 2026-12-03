/**
 * SLICE 77 — lot detail editing, the LEGAL way.
 *
 * WA I-502 traceability rule of thumb: numbers that CCRS reporting is built on
 * (quantities, lot codes, unit costs, LCB category/inventory type, COA/lab
 * data, dates) are NEVER hand-edited here — they come from manifests, imports
 * and audited adjustments. What IS safe to correct by hand is the descriptive
 * linkage a human got wrong at intake:
 *
 *   - vendor_id     (which licensed vendor supplied the lot)
 *   - brand_id      (which brand the product belongs to)
 *   - strain_name   (free-text strain, e.g. "Blue Dream")
 *   - strain_type   (indica / sativa / hybrid family)
 *
 * This PURE module is the single gatekeeper: it parses a raw form submission
 * into a whitelisted patch, refuses everything else, and builds the
 * plain-English audit summary. The server action validates ids against the
 * real vendors/brands tables on top of this.
 */
import { strainTypeValues } from "@/lib/menu/strain-taxonomy";

/** The ONLY lot columns hand-editing may touch. */
export const EDITABLE_LOT_FIELDS = [
  "vendor_id",
  "brand_id",
  "strain_name",
  "strain_type",
] as const;

export type EditableLotField = (typeof EDITABLE_LOT_FIELDS)[number];

/** Locked columns, documented so the UI can explain WHY they're not editable. */
export const LOCKED_LOT_FIELDS = [
  "lot_code",
  "on_hand_qty",
  "received_qty",
  "unit",
  "unit_cost_minor_units",
  "category",
  "inventory_type",
  "expires_on",
  "lab_result_id",
  "manifest_id",
  "pos_product_key",
] as const;

/**
 * Strain-type values the back-office lot-edit dropdown renders.
 *
 * DERIVED from the single source of truth `strainTypeValues`
 * (src/lib/menu/strain-taxonomy.ts) so the two lists can never drift apart.
 * We exclude "unknown" on purpose: the lot-edit dropdown is where a human
 * PICKS a concrete strain type, so "Unknown" is not an offered choice (an
 * unset value simply clears the field to NULL). `__runLotEditCoreTests` has a
 * drift assertion that fails the build if this ever diverges from the source.
 *
 * This is strain-type PRESENTATION only. It is completely separate from CCRS:
 * the CCRS batch normalizer collapses strain types to the CCRS-valid set on
 * export and is untouched here.
 */
export const STRAIN_TYPE_OPTIONS: readonly string[] = strainTypeValues.filter(
  (v) => v !== "unknown",
);

export type LotEditPatch = {
  vendor_id: string | null;
  brand_id: string | null;
  strain_name: string | null;
  strain_type: string | null;
};

export type LotEditParse =
  | { ok: true; patch: LotEditPatch }
  | { ok: false; error: string };

const MAX_STRAIN_NAME = 120;

/** Loose UUID shape check (Supabase ids) — full validation happens in the DB. */
function looksLikeId(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/**
 * Parse a raw form submission into a safe patch.
 * Empty strings mean "clear the field" (NULL). Unknown strain types and
 * malformed ids are refused with plain-English errors.
 */
export function parseLotEditInput(raw: {
  vendor_id?: string | null;
  brand_id?: string | null;
  strain_name?: string | null;
  strain_type?: string | null;
}): LotEditParse {
  const vendor = String(raw.vendor_id ?? "").trim();
  const brand = String(raw.brand_id ?? "").trim();
  const strainName = String(raw.strain_name ?? "").trim();
  const strainType = String(raw.strain_type ?? "").trim().toLowerCase();

  if (vendor && !looksLikeId(vendor)) {
    return { ok: false, error: "Pick a vendor from the list — that vendor id isn't valid." };
  }
  if (brand && !looksLikeId(brand)) {
    return { ok: false, error: "Pick a brand from the list — that brand id isn't valid." };
  }
  if (strainName.length > MAX_STRAIN_NAME) {
    return { ok: false, error: `Strain name is too long (max ${MAX_STRAIN_NAME} characters).` };
  }
  if (strainType && !(STRAIN_TYPE_OPTIONS as readonly string[]).includes(strainType)) {
    return {
      ok: false,
      error: "Strain type must be indica, sativa, hybrid, indica-hybrid, sativa-hybrid, or CBD.",
    };
  }

  return {
    ok: true,
    patch: {
      vendor_id: vendor || null,
      brand_id: brand || null,
      strain_name: strainName || null,
      strain_type: strainType || null,
    },
  };
}

/**
 * Is the brand's HOME vendor the lot's vendor? (brands.vendor_id = the vendor
 * whose page the brand lives on.)
 *
 * VB S1: this is INFORMATION ONLY now, never a refusal. It used to block the
 * save ("That brand belongs to a different vendor"), which is the reason the
 * owner reported "the inventory detail page, a lot of times, will not let me
 * change the brand of the product". Production has lots legitimately carrying
 * another vendor's brand (Greenrush/Cassidy Cannabis supplied by GREEN
 * NETWORK; The People's/HOMETOWN HERBS supplied by SOUTH BAY MASTER GROWERS):
 * the brand owner and the supplier are different facts (GS1 Brand Owner vs
 * Data Provider; Dutchie: "Vendor ... is not a reliable substitute for Brand").
 * See docs/VENDOR-BRAND-CONNECTIVITY.md section 3 and 4.4.
 */
export function brandMatchesVendor(
  brand: { vendor_id: string | null } | null,
  vendorId: string | null,
): boolean {
  if (!brand || !brand.vendor_id) return true;
  if (!vendorId) return true; // brand keeps its own vendor linkage; lot vendor cleared
  return brand.vendor_id === vendorId;
}

/**
 * VB S1: the plain-English note shown after saving a brand whose home vendor
 * is not the lot's vendor. null when they agree (nothing to say).
 */
export function crossVendorBrandNote(
  brandName: string | null,
  brand: { vendor_id: string | null } | null,
  lotVendorId: string | null,
  homeVendorName: string | null,
): string | null {
  if (brandMatchesVendor(brand, lotVendorId)) return null;
  const b = (brandName ?? "").trim() || "This brand";
  const home = (homeVendorName ?? "").trim() || "another vendor";
  return `${b} lives on ${home}'s vendor page; this lot came from a different vendor. That is allowed (a brand can be carried by more than one supplier).`;
}

export type VendorChangeDecision =
  | { ok: true; changed: boolean }
  | { ok: false; error: string };

/** The refusal a non-owner sees when a save would change the vendor. */
export const VENDOR_CHANGE_OWNER_ONLY =
  "Only the owner can change which vendor a product came from. The vendor was not changed; ask the owner if it is wrong.";

/** VB S1: the label shown on a locked move/merge control for non-owners. */
export const VENDOR_REASSIGN_LOCKED =
  "Owner only: moving products to another vendor or combining vendor cards changes which vendor they came from.";

/**
 * VB S1 (owner, verbatim): "Changing vendors should be hard blocked by all but
 * the owner." A save that would change the lot's existing vendor_id needs the
 * owner-only `vendors.reassign` permission, checked on the SERVER.
 *
 * Filling a vendor on a lot that has NONE is also a vendor change and also
 * owner-only: the only legal source of a vendor is the manifest, and intake's
 * own accept-time repair (intake-store) fills those from the document.
 */
export function decideVendorChange(
  beforeVendorId: string | null,
  afterVendorId: string | null,
  canReassign: boolean,
): VendorChangeDecision {
  const changed = (beforeVendorId ?? null) !== (afterVendorId ?? null);
  if (!changed) return { ok: true, changed: false };
  if (!canReassign) return { ok: false, error: VENDOR_CHANGE_OWNER_ONLY };
  return { ok: true, changed: true };
}

/**
 * Plain-English audit summary: which of the four fields actually changed,
 * "old → new" per line. Names (not raw ids) are passed in by the action so
 * the audit trail reads like a sentence.
 */
export function buildLotEditSummary(
  before: { vendor: string | null; brand: string | null; strain_name: string | null; strain_type: string | null },
  after: { vendor: string | null; brand: string | null; strain_name: string | null; strain_type: string | null },
): string[] {
  const lines: string[] = [];
  const row = (label: string, a: string | null, b: string | null) => {
    const from = (a ?? "").trim() || "(empty)";
    const to = (b ?? "").trim() || "(empty)";
    if (from !== to) lines.push(`${label}: ${from} \u2192 ${to}`);
  };
  row("Vendor", before.vendor, after.vendor);
  row("Brand", before.brand, after.brand);
  row("Strain", before.strain_name, after.strain_name);
  row("Strain type", before.strain_type, after.strain_type);
  return lines;
}

// ---------------------------------------------------------------------------
// self-tests (pure, deterministic) — registered in the pure runner
// ---------------------------------------------------------------------------

export function __runLotEditCoreTests(): { passed: number } {
  let passed = 0;
  const ok = (cond: boolean, msg: string) => {
    if (!cond) throw new Error("FAIL lot-edit-core: " + msg);
    passed += 1;
  };

  const ID_A = "11111111-2222-3333-4444-555555555555";
  const ID_B = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  // Whitelist is EXACTLY the four legal fields — no quantities, ever.
  ok(EDITABLE_LOT_FIELDS.length === 4, "exactly 4 editable fields");
  ok(!EDITABLE_LOT_FIELDS.includes("on_hand_qty" as EditableLotField), "on_hand_qty NOT editable");
  ok(!EDITABLE_LOT_FIELDS.includes("lot_code" as EditableLotField), "lot_code NOT editable");
  ok((LOCKED_LOT_FIELDS as readonly string[]).includes("on_hand_qty"), "on_hand_qty documented locked");
  ok((LOCKED_LOT_FIELDS as readonly string[]).includes("lot_code"), "lot_code documented locked");
  // No overlap between the two lists.
  ok(
    EDITABLE_LOT_FIELDS.every((f) => !(LOCKED_LOT_FIELDS as readonly string[]).includes(f)),
    "editable and locked lists don't overlap",
  );

  // Happy path — everything provided.
  const full = parseLotEditInput({
    vendor_id: ID_A,
    brand_id: ID_B,
    strain_name: "  Blue Dream  ",
    strain_type: "Hybrid",
  });
  ok(full.ok, "full input parses");
  if (full.ok) {
    ok(full.patch.vendor_id === ID_A, "vendor id kept");
    ok(full.patch.brand_id === ID_B, "brand id kept");
    ok(full.patch.strain_name === "Blue Dream", "strain trimmed");
    ok(full.patch.strain_type === "hybrid", "strain type lower-cased");
  }

  // Empty strings clear to NULL.
  const empty = parseLotEditInput({ vendor_id: "", brand_id: "", strain_name: "", strain_type: "" });
  ok(empty.ok, "empty input parses");
  if (empty.ok) {
    ok(empty.patch.vendor_id === null, "empty vendor -> null");
    ok(empty.patch.brand_id === null, "empty brand -> null");
    ok(empty.patch.strain_name === null, "empty strain -> null");
    ok(empty.patch.strain_type === null, "empty strain type -> null");
  }

  // Refusals — bad id, junk strain type, too-long strain.
  ok(!parseLotEditInput({ vendor_id: "not-an-id" }).ok, "junk vendor id refused");
  ok(!parseLotEditInput({ brand_id: "DROP TABLE" }).ok, "junk brand id refused");
  ok(!parseLotEditInput({ strain_type: "energetic" }).ok, "unknown strain type refused");
  ok(!parseLotEditInput({ strain_name: "x".repeat(121) }).ok, "over-long strain refused");
  ok(parseLotEditInput({ strain_name: "x".repeat(120) }).ok, "120-char strain allowed");
  // All six display strain types accepted.
  for (const t of STRAIN_TYPE_OPTIONS) {
    ok(parseLotEditInput({ strain_type: t }).ok, `strain type ${t} allowed`);
  }

  // DRIFT GUARD — STRAIN_TYPE_OPTIONS is DERIVED from the shared source of
  // truth `strainTypeValues`. It must equal that list minus "unknown", in the
  // same order, so the dropdown can never silently diverge from the taxonomy.
  const expectedOptions = strainTypeValues.filter((v) => v !== "unknown");
  ok(
    STRAIN_TYPE_OPTIONS.length === expectedOptions.length &&
      STRAIN_TYPE_OPTIONS.every((v, i) => v === expectedOptions[i]),
    "STRAIN_TYPE_OPTIONS matches strainTypeValues minus 'unknown' (no drift)",
  );
  ok(!STRAIN_TYPE_OPTIONS.includes("unknown"), "'unknown' is not an offered edit option");
  ok(
    STRAIN_TYPE_OPTIONS.every((v) => (strainTypeValues as readonly string[]).includes(v)),
    "every edit option is a member of the shared strain taxonomy",
  );

  // Vendor⇄brand consistency.
  ok(brandMatchesVendor(null, ID_A), "no brand always matches");
  ok(brandMatchesVendor({ vendor_id: null }, ID_A), "unlinked brand matches any vendor");
  ok(brandMatchesVendor({ vendor_id: ID_A }, ID_A), "linked brand matches its vendor");
  ok(!brandMatchesVendor({ vendor_id: ID_A }, ID_B), "linked brand: home vendor differs (info only)");
  ok(brandMatchesVendor({ vendor_id: ID_A }, null), "linked brand ok when lot vendor cleared");

  // VB S1: cross-vendor brand is a note, never a refusal.
  ok(crossVendorBrandNote("Rove", { vendor_id: ID_A }, ID_A, "Clarity Farms") === null, "same home vendor: no note");
  const note = crossVendorBrandNote("Greenrush", { vendor_id: ID_A }, ID_B, "Cassidy Cannabis");
  ok(note !== null && note.includes("Greenrush") && note.includes("Cassidy Cannabis") && note.includes("allowed"), "cross vendor: plain note");
  ok(crossVendorBrandNote(null, null, ID_B, null) === null, "no brand: no note");

  // VB S1: vendor change is owner-only; unchanged vendor is always fine.
  const same = decideVendorChange(ID_A, ID_A, false);
  ok(same.ok && !same.changed, "unchanged vendor passes for anyone");
  ok(decideVendorChange(null, null, false).ok, "both empty passes");
  const blocked = decideVendorChange(ID_A, ID_B, false);
  ok(!blocked.ok && blocked.error === VENDOR_CHANGE_OWNER_ONLY, "non-owner change refused");
  ok(!decideVendorChange(ID_A, null, false).ok, "non-owner clear refused");
  ok(!decideVendorChange(null, ID_A, false).ok, "non-owner fill refused");
  const owner = decideVendorChange(ID_A, ID_B, true);
  ok(owner.ok && owner.changed, "owner change allowed");

  // Audit summary — only changed rows, plain English, (empty) placeholder.
  const summary = buildLotEditSummary(
    { vendor: "Old Farm", brand: null, strain_name: "GDP", strain_type: "indica" },
    { vendor: "New Farm", brand: "House Brand", strain_name: "GDP", strain_type: "indica" },
  );
  ok(summary.length === 2, "two changed rows summarized");
  ok(summary[0] === "Vendor: Old Farm \u2192 New Farm", "vendor line reads plainly");
  ok(summary[1] === "Brand: (empty) \u2192 House Brand", "brand line shows (empty) for null");
  ok(
    buildLotEditSummary(
      { vendor: "A", brand: "B", strain_name: "C", strain_type: "hybrid" },
      { vendor: "A", brand: "B", strain_name: "C", strain_type: "hybrid" },
    ).length === 0,
    "no-op edit produces empty summary",
  );

  return { passed };
}
