/**
 * src/lib/orders/order-pricing-core.ts
 *
 * PURE order money math — single source of truth for the tax model and the
 * statutory cannabis price floor (GAP H-3 / RCW 69.50.357: a licensee may not
 * give away cannabis product). No React, no DB, no server-only, so the cart
 * (client), the checkout API (server), and the completion gate (server action)
 * all compute money IDENTICALLY.
 *
 * Tax model (verified against the live cart):
 *   Card prices are tax-INCLUSIVE out-the-door prices.
 *   - Cannabis goods include the 37% WSLCB excise (RCW 69.50.535) + the retail
 *     sales tax of the sale's day (divisor 1.463 through 2026, 1.464 from 2027).
 *   - Non-cannabis goods (merch/accessories/paraphernalia) include only the
 *     retail sales tax of the sale's day (1.093 through 2026, 1.094 from 2027).
 *   total     = Σ (discounted unit price × qty)
 *   subtotal  = round( Σ lineTotal / divisor(category) )   (single rounding)
 *   tax       = total − subtotal                            (exact by construction)
 */

import { inclusiveDivisorOn, salesTaxStepDays } from "@/lib/tax/sales-tax-schedule-core";

// ── TAX RATES (GW-067) ──────────────────────────────────────────────────────
// Sales tax changes over time (9.3% through 2026-12-31, 9.4% from 2027-01-01),
// so there is no "the rate" constant here any more. Ask
// lib/tax/sales-tax-schedule-core.ts with the sale's own Pacific day.
// The 37% excise is set by statute and has no scheduled change.
export const CANNABIS_EXCISE_TAX_BPS = 3700; // WSLCB excise (RCW 69.50.535)
export const CANNABIS_EXCISE_TAX_RATE = CANNABIS_EXCISE_TAX_BPS / 10000; // 0.37

/** Categories NOT subject to the WSLCB cannabis excise tax (and NOT cannabis product). */
export const NON_CANNABIS_TAX_CATEGORIES: ReadonlySet<string> = new Set([
  "merch",
  "accessories",
  "accessory",
  "paraphernalia",
]);

export function isNonCannabisCategory(category: string | null | undefined): boolean {
  return NON_CANNABIS_TAX_CATEGORIES.has((category ?? "").trim().toLowerCase());
}

/** Tax-included price ÷ this = pre-tax amount, for a sale made on `saleDay`. */
export function taxInclusiveDivisor(category: string | null | undefined, saleDay: string): number {
  return inclusiveDivisorOn(saleDay, !isNonCannabisCategory(category));
}

// ---------------------------------------------------------------------------
// GLOBAL CANNABIS PRICE FLOOR (GAP H-3, RCW 69.50.357 / WAC 314-55-155)
// ---------------------------------------------------------------------------
// A cannabis line may NEVER sell for $0 — no BOGO-100%, no "free" basket unit,
// no loyalty redemption that zeroes a cannabis item. The floor is a positive
// minor-unit price. True freebies are restricted to merch/accessories.
//
// NOTE: WAC 314-55-155 additionally prohibits selling below acquisition cost;
// lot-cost linkage is a later slice (the helper accepts a configurable floor
// so the acquisition cost can be passed where it is known).

/** Absolute minimum sellable unit price for cannabis product, in minor units. */
export const MIN_CANNABIS_UNIT_PRICE_MINOR = 1;

export type SellableLine = {
  category: string | null | undefined;
  /** Final (post-discount) per-unit price in minor units. */
  unitPriceMinorUnits: number;
};

export type SellableCheck = { ok: true } | { ok: false; reason: string };

/**
 * The ONE shared floor check (S-3). Cannabis lines must carry a positive unit
 * price (>= floorMinor, default 1 minor unit). Non-cannabis lines are exempt.
 */
export function assertCannabisLineSellable(
  line: SellableLine,
  floorMinor: number = MIN_CANNABIS_UNIT_PRICE_MINOR,
): SellableCheck {
  if (isNonCannabisCategory(line.category)) return { ok: true };
  if (!Number.isFinite(line.unitPriceMinorUnits) || line.unitPriceMinorUnits < floorMinor) {
    return {
      ok: false,
      reason: `Cannabis items cannot be sold for less than $${(floorMinor / 100).toFixed(2)} (RCW 69.50.357 — no free cannabis).`,
    };
  }
  return { ok: true };
}

/**
 * Clamp a discounted cannabis unit price to the floor. Used by the discount
 * engines so no promotion mechanic can produce a $0 cannabis unit.
 */
export function clampCannabisUnitPrice(
  category: string | null | undefined,
  unitPriceMinorUnits: number,
  regularPriceMinorUnits: number,
  floorMinor: number = MIN_CANNABIS_UNIT_PRICE_MINOR,
): number {
  if (isNonCannabisCategory(category)) return Math.max(0, unitPriceMinorUnits);
  // A cannabis item whose REGULAR price is already zero is unsellable data —
  // leave it and let assertCannabisLineSellable refuse the sale.
  if (regularPriceMinorUnits <= 0) return unitPriceMinorUnits;
  return Math.max(floorMinor, unitPriceMinorUnits);
}

// ---------------------------------------------------------------------------
// Totals (identical math to the cart provider)
// ---------------------------------------------------------------------------

export type TotalsLine = {
  category: string | null | undefined;
  quantity: number;
  /** Final (post-discount) per-unit price in minor units (tax-inclusive). */
  unitPriceMinorUnits: number;
  /** Pre-discount per-unit price in minor units (tax-inclusive). */
  regularPriceMinorUnits: number;
};

export type OrderTotals = {
  totalMinorUnits: number;
  subtotalMinorUnits: number;
  estimatedTaxMinorUnits: number;
  savingsMinorUnits: number;
};

/**
 * Compute the authoritative order totals from priced lines. Mirrors the cart:
 * total is the straight sum of tax-inclusive line totals; the pre-tax subtotal
 * is backed out per line with the category-correct divisor and rounded ONCE.
 *
 * `saleDay` is the Pacific day (YYYY-MM-DD) the sale is made. It is required on
 * purpose: a caller that does not know the day does not know the tax.
 */
export function computeOrderTotals(lines: readonly TotalsLine[], saleDay: string): OrderTotals {
  let total = 0;
  let regularTotal = 0;
  let subtotalFloat = 0;
  for (const line of lines) {
    const qty = Math.max(0, Math.round(line.quantity));
    const lineTotal = line.unitPriceMinorUnits * qty;
    total += lineTotal;
    regularTotal += line.regularPriceMinorUnits * qty;
    const divisor = taxInclusiveDivisor(line.category, saleDay);
    subtotalFloat += lineTotal / divisor;
  }
  const subtotal = Math.round(subtotalFloat);
  return {
    totalMinorUnits: total,
    subtotalMinorUnits: subtotal,
    estimatedTaxMinorUnits: total - subtotal,
    savingsMinorUnits: Math.max(0, regularTotal - total),
  };
}

/**
 * Are two money amounts equal within a small rounding tolerance? The client
 * and server run the SAME pure math, so drift should be zero; the tolerance
 * only absorbs legacy floating-point edge cases, never tampering.
 */
export function moneyMatches(a: number, b: number, toleranceMinor = 2): boolean {
  return Math.abs(a - b) <= toleranceMinor;
}

/**
 * GW-067: a stored header whose TOTAL is right but whose pre-tax / tax split
 * was made at a different rate from our own schedule. Happens when an order is
 * placed on one side of a rate change and sold on the other. The price does
 * not change (it already includes tax); only the split must follow the day of
 * the sale. Returns the right split, or null when the header already agrees or
 * matches no rate on file (that is still refused as tampering).
 */
export function restateForSaleDay(
  header: { subtotal_minor_units: number; estimated_tax_minor_units: number; total_minor_units: number },
  lines: readonly TotalsLine[],
  atSaleDay: OrderTotals,
): { subtotalMinorUnits: number; estimatedTaxMinorUnits: number } | null {
  const same = (t: OrderTotals) =>
    moneyMatches(header.subtotal_minor_units, t.subtotalMinorUnits) &&
    moneyMatches(header.estimated_tax_minor_units, t.estimatedTaxMinorUnits);
  if (!moneyMatches(header.total_minor_units, atSaleDay.totalMinorUnits)) return null;
  const right = {
    subtotalMinorUnits: atSaleDay.subtotalMinorUnits,
    estimatedTaxMinorUnits: header.total_minor_units - atSaleDay.subtotalMinorUnits,
  };
  for (const day of salesTaxStepDays()) {
    const t = computeOrderTotals(lines, day);
    if (t.subtotalMinorUnits === atSaleDay.subtotalMinorUnits) continue; // the sale day's own rate
    // Exact match first: on small orders two rates differ by less than the 2 cent tolerance.
    if (header.subtotal_minor_units === t.subtotalMinorUnits) return right;
    if (!same(atSaleDay) && same(t)) return right;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Self-tests (pure; run via a tsx scratch file or the compliance harness)
// ---------------------------------------------------------------------------
export function __runOrderPricingTests(): void {
  let pass = 0;
  let fail = 0;
  const ok = (cond: boolean, msg: string) => {
    if (cond) pass += 1;
    else {
      fail += 1;
      console.log("FAIL:", msg);
    }
  };

  const D = "2026-12-31"; // 9.3%
  const D27 = "2027-01-01"; // 9.4%

  // Floor: cannabis at $0 refused; merch at $0 allowed.
  ok(!assertCannabisLineSellable({ category: "flower", unitPriceMinorUnits: 0 }).ok, "flower $0 refused");
  ok(!assertCannabisLineSellable({ category: "preroll", unitPriceMinorUnits: -5 }).ok, "negative refused");
  ok(assertCannabisLineSellable({ category: "flower", unitPriceMinorUnits: 1 }).ok, "flower 1c ok");
  ok(assertCannabisLineSellable({ category: "merch", unitPriceMinorUnits: 0 }).ok, "merch $0 ok");
  ok(assertCannabisLineSellable({ category: "accessories", unitPriceMinorUnits: 0 }).ok, "accessories $0 ok");

  // Clamp: BOGO-100% cannabis unit clamps to the floor; merch may be free.
  ok(clampCannabisUnitPrice("flower", 0, 1000) === MIN_CANNABIS_UNIT_PRICE_MINOR, "clamp flower 0 -> floor");
  ok(clampCannabisUnitPrice("merch", 0, 1000) === 0, "merch not clamped");
  ok(clampCannabisUnitPrice("flower", 500, 1000) === 500, "no clamp above floor");

  // Totals: cannabis divisor 1.463, merch divisor 1.093, tax = total - subtotal.
  {
    const t = computeOrderTotals([
      { category: "flower", quantity: 2, unitPriceMinorUnits: 1463, regularPriceMinorUnits: 1463 },
    ], D);
    ok(t.totalMinorUnits === 2926, "total straight sum");
    ok(t.subtotalMinorUnits === 2000, "cannabis back-out 1.463");
    ok(t.estimatedTaxMinorUnits === 926, "tax = total - subtotal");
    ok(t.savingsMinorUnits === 0, "no savings");
  }
  {
    const t = computeOrderTotals([
      { category: "merch", quantity: 1, unitPriceMinorUnits: 1093, regularPriceMinorUnits: 1200 },
    ], D);
    ok(t.subtotalMinorUnits === 1000, "merch back-out 1.093");
    ok(t.savingsMinorUnits === 107, "savings = regular - discounted");
  }
  {
    // Mixed cart matches the cart provider's single-rounding behaviour.
    const t = computeOrderTotals([
      { category: "flower", quantity: 1, unitPriceMinorUnits: 999, regularPriceMinorUnits: 999 },
      { category: "merch", quantity: 1, unitPriceMinorUnits: 555, regularPriceMinorUnits: 555 },
    ], D);
    const expected = Math.round(999 / 1.463 + 555 / 1.093);
    ok(t.subtotalMinorUnits === expected, "mixed single rounding");
    ok(t.totalMinorUnits === 1554, "mixed total");
    ok(t.estimatedTaxMinorUnits === 1554 - expected, "mixed tax");
  }

  {
    // GW-067: the same $100.00 basket on each side of midnight 2027-01-01.
    const line = [{ category: "flower", quantity: 1, unitPriceMinorUnits: 10_000, regularPriceMinorUnits: 10_000 }];
    const before = computeOrderTotals(line, D);
    const after = computeOrderTotals(line, D27);
    ok(before.subtotalMinorUnits === 6835 && before.estimatedTaxMinorUnits === 3165, "12/31: 68.35 + 31.65");
    ok(after.subtotalMinorUnits === 6831 && after.estimatedTaxMinorUnits === 3169, "1/1: 68.31 + 31.69");
    ok(before.totalMinorUnits === after.totalMinorUnits, "the customer pays the same shelf price");
    const header = (t: OrderTotals) => ({
      subtotal_minor_units: t.subtotalMinorUnits,
      estimated_tax_minor_units: t.estimatedTaxMinorUnits,
      total_minor_units: t.totalMinorUnits,
    });
    // Placed 12/31, picked up 1/1: allowed, and the split moves to 9.4%.
    const moved = restateForSaleDay(header(before), line, after);
    ok(moved?.subtotalMinorUnits === 6831 && moved.estimatedTaxMinorUnits === 3169, "12/31 order sold 1/1 restates to 9.4%");
    // Rung offline 12/31, synced 1/1: judged at 12/31, nothing to change.
    ok(restateForSaleDay(header(before), line, before) === null, "an offline 12/31 sale keeps 9.3%");
    ok(restateForSaleDay({ ...header(before), subtotal_minor_units: 7000, estimated_tax_minor_units: 3000 }, line, after) === null, "a split that matches no rate is not excused");
    ok(restateForSaleDay({ ...header(before), total_minor_units: 9000 }, line, after) === null, "a wrong total is never excused");
    // A $20 order: 1367 vs 1366. Within tolerance, still restated exactly.
    const small = [{ category: "flower", quantity: 1, unitPriceMinorUnits: 2000, regularPriceMinorUnits: 2000 }];
    ok(restateForSaleDay(header(computeOrderTotals(small, D)), small, computeOrderTotals(small, D27))?.subtotalMinorUnits === 1366, "a one cent difference is still corrected");
  }

  ok(moneyMatches(100, 101), "tolerance 1");
  ok(!moneyMatches(100, 105), "beyond tolerance");

  console.log(`order-pricing-core: ${pass} passed, ${fail} failed`);
  if (fail > 0) throw new Error(`${fail} order-pricing-core tests failed`);
}
