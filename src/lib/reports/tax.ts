/**
 * src/lib/reports/tax.ts
 *
 * The Washington / Port Orchard tax engine for Greenway.
 *
 * Rules (confirmed by owner + WSLCB Cannabis Tax Reporting Guide + CCRS guide):
 *   - Cannabis EXCISE tax = 37% on CANNABIS products only (not accessories/merch).
 *     CCRS calls this "OtherTax" / CannabisExciseTax and requires it to equal 37%
 *     of the unit price (× quantity) for retail, except medical which is exempt.
 *   - Combined SALES tax = state 6.5% + local (Port Orchard). The rate follows the
 *     SALE'S OWN day (GW-067): 9.3% through 2026-12-31, 9.4% from 2027-01-01, from
 *     src/lib/tax/sales-tax-schedule-core.ts. Applies to BOTH cannabis and non-cannabis goods. CCRS calls this "SalesTax".
 *   - The sales-tax BASE is the pre-tax price (it does NOT include the excise tax).
 *   - MEDICAL sales (valid card + med endorsement + medically-compliant product)
 *     are EXEMPT from BOTH taxes. The exemption is NOT a discount.
 *
 * All money is in MINOR UNITS (cents). Rates are in basis points (3700 = 37%).
 * The compute functions here are PURE so they are fully unit-testable; the DB
 * loader is a thin wrapper. NOTE: this module is server-only.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveEndorsement, type RawEndorsementRow } from "@/lib/medical/endorsement-switch-core";
import { pacificToday } from "@/lib/reports/timezone";
import { salesTaxRatesOn, salesTaxRatesToday } from "@/lib/tax/sales-tax-schedule-core";
import { DEFAULT_BO_RATES, type BoRates } from "@/lib/accounting/bo-tax-core";

/**
 * How the stored line price relates to tax.
 *
 *  • "tax_inclusive"  — stored price already INCLUDES sales (and, for cannabis,
 *                       excise) tax. THIS IS TODAY'S BEHAVIOR: card prices are
 *                       tax-inclusive out-the-door prices (see
 *                       src/lib/orders/order-pricing-core.ts and migration
 *                       0007_slice7_orders.sql — "Authoritative
 *                       engine-discounted unit price (tax-inclusive)"). We must
 *                       BACK OUT the tax to recover the pre-tax base.
 *  • "pre_tax"        — stored price is the pre-tax, post-discount base. Tax is
 *                       ADDED on top. NOT how this POS stores prices; kept only
 *                       so the setting can describe a hypothetical future
 *                       pricing change.
 *  • "auto"           — detect per-order from the stored header figures.
 *                       CAUTION (GW-010): the header subtotal is ALREADY the
 *                       backed-out pre-tax figure, so header-fit detection
 *                       answers "pre-tax" even though LINE prices are
 *                       inclusive. Compliance/accounting consumers therefore
 *                       derive the per-line base from the schema contract via
 *                       src/lib/reports/tax-base-core.ts instead of this mode.
 */
export type TaxBaseMode = "pre_tax" | "tax_inclusive" | "auto";

export type TaxSettings = {
  exciseRateBps: number; // 3700 = 37%
  stateSalesRateBps: number; // 650 = 6.5%
  localSalesRateBps: number; // 290 = 2.9%
  medicalEndorsement: boolean;
  /** How stored line prices relate to tax. Default "pre_tax". */
  taxBaseMode: TaxBaseMode;
};

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
  // S-19/S-20 + GW-067: single source of truth. These are TODAY'S rates from the
  // dated schedule the register uses, read fresh each time (getters) so a server
  // that stays up over midnight on 12/31 does not keep the old rate.
  get exciseRateBps() {
    return salesTaxRatesToday().exciseBps;
  },
  get stateSalesRateBps() {
    return salesTaxRatesToday().stateBps;
  },
  get localSalesRateBps() {
    return salesTaxRatesToday().localBps;
  },
  medicalEndorsement: false,
  // GW-010: line prices ARE tax-inclusive (schema contract, migration 0007) —
  // the old "pre_tax" default made reports tax the inclusive price when the
  // tax_settings row/column was absent.
  taxBaseMode: "tax_inclusive",
};

/**
 * The same settings with the rates of ONE sale's own Pacific day (GW-067).
 * Every report, return and export must use this per sale: a report run in
 * January still shows December's sales at December's rate.
 */
export function taxSettingsForDay(settings: TaxSettings, saleDay: string): TaxSettings {
  const r = salesTaxRatesOn(saleDay);
  return {
    exciseRateBps: r.exciseBps,
    stateSalesRateBps: r.stateBps,
    localSalesRateBps: r.localBps,
    medicalEndorsement: settings.medicalEndorsement,
    taxBaseMode: settings.taxBaseMode,
  };
}

/** Combined sales-tax rate in basis points (state + local). */
export function combinedSalesRateBps(s: TaxSettings): number {
  return s.stateSalesRateBps + s.localSalesRateBps;
}

/** Apply a basis-point rate to a minor-unit amount, rounded to the nearest cent. */
export function applyBps(amountMinor: number, bps: number): number {
  return Math.round((amountMinor * bps) / 10000);
}

/**
 * The effective "all-in" tax rate (bps) that would have been applied on top of a
 * pre-tax base for a given line type. Sales tax always applies; excise adds for
 * cannabis. Medical-exempt lines have a 0 effective rate.
 */
export function effectiveTaxRateBps(
  settings: TaxSettings,
  opts: { isCannabis: boolean; medical?: boolean },
): number {
  if (opts.medical && settings.medicalEndorsement) return 0;
  const sales = combinedSalesRateBps(settings);
  const excise = opts.isCannabis ? settings.exciseRateBps : 0;
  return sales + excise;
}

/**
 * Back out the pre-tax base from a TAX-INCLUSIVE gross amount.
 *
 *   gross = base + base * (rate/10000)  =>  base = gross * 10000 / (10000 + rate)
 *
 * Returns the integer minor-unit base (rounded). If rate is 0 (e.g. medical
 * exempt), the gross IS the base.
 */
export function backOutTaxInclusive(grossMinor: number, effectiveRateBps: number): number {
  if (effectiveRateBps <= 0) return Math.max(0, Math.round(grossMinor));
  return Math.max(0, Math.round((grossMinor * 10000) / (10000 + effectiveRateBps)));
}

/**
 * Normalize a stored line price into the correct PRE-TAX taxable base, honoring
 * the configured tax-base mode. This is the single choke point every tax/COGS
 * report should call so the system is robust if pricing semantics change.
 *
 *  • "pre_tax"       — return storedBaseMinor unchanged.
 *  • "tax_inclusive" — back the tax out using the line's effective rate.
 *  • "auto"          — use the provided `resolvedInclusive` hint (computed once
 *                       per order by detectTaxInclusive); if undefined, treat as
 *                       pre-tax.
 */
export function normalizeTaxableBase(
  storedBaseMinor: number,
  settings: TaxSettings,
  opts: { isCannabis: boolean; medical?: boolean; resolvedInclusive?: boolean },
): number {
  const base = Math.max(0, Math.round(storedBaseMinor));
  const inclusive =
    settings.taxBaseMode === "tax_inclusive" ||
    (settings.taxBaseMode === "auto" && !!opts.resolvedInclusive);
  if (!inclusive) return base;
  return backOutTaxInclusive(base, effectiveTaxRateBps(settings, opts));
}

/**
 * Heuristic for "auto" mode: decide whether an order's stored line prices were
 * tax-inclusive by reconciling the header figures we already persist.
 *
 * We have, per order: subtotal_minor_units (sum of line prices × qty),
 * estimated_tax_minor_units, and total_minor_units. In a PRE-TAX world,
 * total ≈ subtotal + tax. In a TAX-INCLUSIVE world, total ≈ subtotal (tax is
 * already inside the subtotal). We compare the two interpretations and pick the
 * closer fit, with a tolerance to absorb rounding.
 *
 * Returns null when there isn't enough signal (then callers default to pre-tax).
 */
export function detectTaxInclusive(header: {
  subtotalMinor: number | null | undefined;
  estimatedTaxMinor: number | null | undefined;
  totalMinor: number | null | undefined;
}): boolean | null {
  const sub = header.subtotalMinor ?? null;
  const tax = header.estimatedTaxMinor ?? null;
  const total = header.totalMinor ?? null;
  if (sub == null || total == null) return null;

  const tol = 2; // cents of rounding slack
  // Pre-tax fit: total should equal subtotal + tax.
  const preTaxResidual = Math.abs(total - (sub + (tax ?? 0)));
  // Inclusive fit: total should equal subtotal (tax already inside).
  const inclusiveResidual = Math.abs(total - sub);

  // If tax was charged but total == subtotal, prices were inclusive.
  if ((tax ?? 0) > 0 && inclusiveResidual <= tol && preTaxResidual > tol) return true;
  // If total == subtotal + tax, prices were pre-tax.
  if (preTaxResidual <= tol && inclusiveResidual > tol) return false;
  // Ambiguous (e.g. zero tax) — no strong signal.
  return null;
}

export type LineTaxInput = {
  /** Pre-tax, post-discount taxable base for the whole line, in minor units. */
  taxableBaseMinor: number;
  /** Is this a cannabis product (subject to excise)? */
  isCannabis: boolean;
  /** Is this a tax-exempt medical sale (valid card + endorsement + compliant)? */
  medical?: boolean;
};

export type LineTax = {
  salesTaxMinor: number;
  exciseTaxMinor: number;
  totalTaxMinor: number;
};

/**
 * Compute the sales + excise tax for a single line.
 *
 * - Non-cannabis: sales tax only, no excise.
 * - Cannabis recreational: sales tax + 37% excise (excise on the same pre-tax base).
 * - Cannabis medical (with endorsement): both taxes $0.00 (exempt).
 */
export function computeLineTax(input: LineTaxInput, settings: TaxSettings): LineTax {
  const base = Math.max(0, Math.round(input.taxableBaseMinor));

  // Medical exemption only applies if the store holds the endorsement.
  const isExemptMedical = !!input.medical && settings.medicalEndorsement;
  if (isExemptMedical) {
    return { salesTaxMinor: 0, exciseTaxMinor: 0, totalTaxMinor: 0 };
  }

  const salesTaxMinor = applyBps(base, combinedSalesRateBps(settings));
  const exciseTaxMinor = input.isCannabis ? applyBps(base, settings.exciseRateBps) : 0;
  return {
    salesTaxMinor,
    exciseTaxMinor,
    totalTaxMinor: salesTaxMinor + exciseTaxMinor,
  };
}

export type CartTaxLine = LineTaxInput & { lineId?: string };

export type CartTaxTotals = {
  taxableBaseMinor: number;
  salesTaxMinor: number;
  exciseTaxMinor: number;
  totalTaxMinor: number;
  grandTotalMinor: number; // base + taxes
};

/** Sum tax across a cart of lines. */
export function computeCartTax(lines: CartTaxLine[], settings: TaxSettings): CartTaxTotals {
  let taxableBaseMinor = 0;
  let salesTaxMinor = 0;
  let exciseTaxMinor = 0;
  for (const line of lines) {
    const t = computeLineTax(line, settings);
    taxableBaseMinor += Math.max(0, Math.round(line.taxableBaseMinor));
    salesTaxMinor += t.salesTaxMinor;
    exciseTaxMinor += t.exciseTaxMinor;
  }
  const totalTaxMinor = salesTaxMinor + exciseTaxMinor;
  return {
    taxableBaseMinor,
    salesTaxMinor,
    exciseTaxMinor,
    totalTaxMinor,
    grandTotalMinor: taxableBaseMinor + totalTaxMinor,
  };
}

// ---------------------------------------------------------------------------
// DB loaders (thin wrappers).
// ---------------------------------------------------------------------------

/**
 * Load the tax settings (falls back to defaults). The three rates are TODAY'S,
 * from the dated schedule, never from the stored row: a number typed on the
 * settings screen used to be able to disagree with what the register charged,
 * and had to be changed by hand at midnight (GW-067). For a past sale use
 * taxSettingsForDay(). The row still decides the endorsement mirror and the
 * price base mode.
 */
export async function getTaxSettings(): Promise<TaxSettings> {
  try {
    const admin = createSupabaseAdminClient();
    // Select * so we tolerate the tax_base_mode column being absent until the
    // owner runs migration 0033 (keeps this non-breaking / idempotent-friendly).
    const { data } = await admin.from("tax_settings").select("*").eq("id", true).maybeSingle();
    if (!data) return DEFAULT_TAX_SETTINGS;
    const rawMode = (data as Record<string, unknown>).tax_base_mode;
    const mode: TaxBaseMode =
      rawMode === "tax_inclusive" || rawMode === "auto" || rawMode === "pre_tax"
        ? (rawMode as TaxBaseMode)
        : DEFAULT_TAX_SETTINGS.taxBaseMode;
    // Slice A-06 (OD-40): tax_settings.medical_endorsement is only a MIRROR of
    // the owner switch on /admin/medical. The exemption follows the RESOLVED
    // endorsement (switch on + number + effective date ≤ today Pacific), so a
    // future-dated endorsement or a stale mirror can never exempt early. Both
    // must agree; any read failure ⇒ not endorsed (fail closed).
    let resolvedEndorsed = false;
    try {
      const { data: cfg } = await admin
        .from("medical_endorsement_config")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      resolvedEndorsed = resolveEndorsement(cfg as RawEndorsementRow, pacificToday()).isMedicallyEndorsed;
    } catch {
      resolvedEndorsed = false;
    }
    return {
      exciseRateBps: DEFAULT_TAX_SETTINGS.exciseRateBps,
      stateSalesRateBps: DEFAULT_TAX_SETTINGS.stateSalesRateBps,
      localSalesRateBps: DEFAULT_TAX_SETTINGS.localSalesRateBps,
      medicalEndorsement: !!data.medical_endorsement && resolvedEndorsed,
      taxBaseMode: mode,
    };
  } catch {
    return DEFAULT_TAX_SETTINGS;
  }
}

/**
 * The two WA B&O rates (millionths of the base; bo-tax-core.ts), from the
 * tax_settings singleton (migration 0381, edited on Settings -> Tax). Before
 * 0381 is applied, or on a missing/invalid value, the filed defaults are used
 * and `fromDefaults` says so, so the page can tell the owner.
 */
export async function getBoRates(): Promise<{ rates: BoRates; fromDefaults: boolean; error: string | null }> {
  const fallback = { rates: DEFAULT_BO_RATES, fromDefaults: true };
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("tax_settings").select("*").eq("id", true).maybeSingle();
    if (error) return { ...fallback, error: error.message };
    const row = (data ?? {}) as Record<string, unknown>;
    const r = Number(row.bo_retailing_rate_millionths);
    const sv = Number(row.bo_service_rate_millionths);
    const valid = (v: number) => Number.isSafeInteger(v) && v >= 0 && v <= 100_000;
    if (!valid(r) || !valid(sv)) return { ...fallback, error: null };
    return { rates: { retailing: r, service_and_other: sv }, fromDefaults: false, error: null };
  } catch (e) {
    return { ...fallback, error: e instanceof Error ? e.message : String(e) };
  }
}

/** The same list for a tax form: a failed read throws, so no form is built on the built-in list by accident (GW-106). */
export async function readCannabisCategorySet(): Promise<Set<string> | null> {
  const { data, error } = await createSupabaseAdminClient()
    .from("tax_category_rules")
    .select("category, is_cannabis");
  if (error) throw new Error(`the cannabis category list: ${error.message}`);
  if (!data || data.length === 0) return null;
  const set = new Set<string>();
  for (const row of data) {
    if (row.is_cannabis) set.add(String(row.category));
  }
  return set;
}

/**
 * Load the set of category values that are cannabis (excise-eligible). Returns a
 * Set of category strings; if the table is empty/unavailable, returns null so
 * callers can fall back to a heuristic.
 */
export async function getCannabisCategorySet(): Promise<Set<string> | null> {
  try {
    return await readCannabisCategorySet();
  } catch {
    return null;
  }
}

/** Heuristic fallback: non-cannabis categories when the rules table is empty. */
const NON_CANNABIS_FALLBACK = new Set(["paraphernalia", "accessories", "merch"]);

/** Decide if a category is cannabis (excise-eligible), using DB rules or fallback. */
export function isCannabisCategory(category: string | null | undefined, rules: Set<string> | null): boolean {
  const c = (category ?? "").trim().toLowerCase();
  if (!c) return true; // unknown → treat as cannabis to be safe (excise charged)
  if (rules) return rules.has(c);
  return !NON_CANNABIS_FALLBACK.has(c);
}
