/**
 * src/lib/tax/return-deductions-core.ts   (GW-107)
 *
 * What one period's customer returns take off the tax returns. One rule for
 * the DOR sales tax, the B&O and the excise shown beside the LIQ-1295.
 *
 * - Counted on the day the cash went back, never the day of the sale, so a
 *   filed month is not reopened (same basis as LIQ-1295 Box 1 and the refund
 *   entry in the books).
 * - Taken out at the rates of the ORIGINAL sale's day, with the same divisor
 *   the sale used, so a full return removes exactly what the sale put in.
 * - WAC 458-20-278: a refund is deductible when the full selling price was
 *   refunded, and the sales tax only when it was refunded to the buyer. A
 *   refund smaller than the item's price is counted and shown for review; it
 *   is NOT deducted.
 *
 * Pure. Money in cents.
 */
import { applyBps } from "@/lib/medical/tax";
import { backOutInclusiveMinor } from "@/lib/reports/tax-base-core";
import { salesTaxRatesOn } from "@/lib/tax/sales-tax-schedule-core";

export type CustomerReturnTaxRow = {
  /** Cash handed back, tax included. */
  refundMinor: number;
  /** Price of the returned units as sold, tax included. Null when the sale line is gone. */
  soldForMinor: number | null;
  /** Tax on the original line. Null on old rows. */
  salesTaxMinor: number | null;
  exciseMinor: number | null;
  saleType: string | null;
  /** Pacific day of the original sale. */
  saleDay: string;
  /** Pacific month (YYYY-MM) the cash went back. */
  returnMonth: string;
};

export type ReturnDeductions = {
  count: number;
  baseMinor: number;
  cannabisBaseMinor: number;
  nonCannabisBaseMinor: number;
  stateSalesTaxMinor: number;
  localSalesTaxMinor: number;
  salesTaxMinor: number;
  exciseTaxMinor: number;
  /** Refunds for less than the full price: shown, not deducted. */
  partialCount: number;
  partialRefundMinor: number;
};

export const NO_RETURNS: ReturnDeductions = Object.freeze({
  count: 0, baseMinor: 0, cannabisBaseMinor: 0, nonCannabisBaseMinor: 0, stateSalesTaxMinor: 0, localSalesTaxMinor: 0,
  salesTaxMinor: 0, exciseTaxMinor: 0, partialCount: 0, partialRefundMinor: 0,
});

/** Full price back? One cent of rounding per refund is allowed. */
export function isFullRefund(r: Pick<CustomerReturnTaxRow, "refundMinor" | "soldForMinor">): boolean {
  return r.soldForMinor !== null && r.refundMinor >= r.soldForMinor - 1;
}

export function sumReturnDeductions(rows: readonly CustomerReturnTaxRow[]): ReturnDeductions {
  const out = { ...NO_RETURNS };
  for (const r of rows) {
    const refund = Math.max(0, Math.round(r.refundMinor));
    if (refund === 0) continue; // an exchange hands back no cash
    if (!isFullRefund(r)) {
      out.partialCount += 1;
      out.partialRefundMinor += refund;
      continue;
    }
    const rates = salesTaxRatesOn(r.saleDay);
    const exciseCharged = (r.exciseMinor ?? 0) > 0;
    const salesTaxCharged = r.salesTaxMinor === null || r.salesTaxMinor > 0;
    const base = backOutInclusiveMinor(refund, (salesTaxCharged ? rates.combinedBps : 0) + (exciseCharged ? rates.exciseBps : 0));
    const state = salesTaxCharged ? applyBps(base, rates.stateBps) : 0;
    const local = salesTaxCharged ? applyBps(base, rates.localBps) : 0;
    out.count += 1;
    out.baseMinor += base;
    if (exciseCharged || r.saleType === "RecreationalMedical") out.cannabisBaseMinor += base;
    else out.nonCannabisBaseMinor += base;
    out.stateSalesTaxMinor += state;
    out.localSalesTaxMinor += local;
    out.salesTaxMinor += state + local;
    out.exciseTaxMinor += exciseCharged ? applyBps(base, rates.exciseBps) : 0;
  }
  return out;
}

export function returnDeductionsByMonth(rows: readonly CustomerReturnTaxRow[]): Map<string, ReturnDeductions> {
  const by = new Map<string, CustomerReturnTaxRow[]>();
  for (const r of rows) by.set(r.returnMonth, [...(by.get(r.returnMonth) ?? []), r]);
  return new Map([...by].map(([m, list]) => [m, sumReturnDeductions(list)]));
}

/** One plain sentence for a page or an export, or null when there is nothing to check. */
export function partialRefundNote(d: ReturnDeductions): string | null {
  if (d.partialCount === 0) return null;
  const one = d.partialCount === 1;
  return `${d.partialCount} refund${one ? " was" : "s were"} for less than the full price ($${(d.partialRefundMinor / 100).toFixed(2)}). ${one ? "It is" : "They are"} not taken off here, because the state only allows a deduction when the full price is refunded (WAC 458-20-278). Ask your CPA before deducting.`;
}

export function __runReturnDeductionTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`FAIL return-deductions: ${m}`);
    }
  };
  const row: CustomerReturnTaxRow = { refundMinor: 1200, soldForMinor: 1200, salesTaxMinor: 76, exciseMinor: 303, saleType: "RecreationalRetail", saleDay: "2026-12-10", returnMonth: "2026-12" };
  const a = sumReturnDeductions([row]);
  ok(a.count === 1 && a.baseMinor === 820, "$12.00 cannabis at 46.3% is $8.20 before tax (live row)");
  ok(a.cannabisBaseMinor === 820 && a.nonCannabisBaseMinor === 0, "cannabis base");
  ok(a.exciseTaxMinor === 303 && Math.abs(a.salesTaxMinor - 76) <= 1, "takes off the taxes the line carried");
  ok(a.salesTaxMinor === a.stateSalesTaxMinor + a.localSalesTaxMinor, "state and local add up");
  const p = sumReturnDeductions([{ ...row, refundMinor: 600 }]);
  ok(p.count === 0 && p.baseMinor === 0 && p.partialCount === 1 && p.partialRefundMinor === 600, "a partial refund is flagged, not deducted");
  ok(partialRefundNote(p)?.includes("WAC 458-20-278") === true && partialRefundNote(a) === null, "partial note");
  ok(sumReturnDeductions([{ ...row, soldForMinor: null }]).partialCount === 1, "no sale line: cannot prove it is full, so flagged");
  ok(sumReturnDeductions([{ ...row, refundMinor: 0 }]).partialCount === 0, "an exchange is neither");
  const merch = sumReturnDeductions([{ ...row, refundMinor: 1093, soldForMinor: 1093, exciseMinor: 0, salesTaxMinor: 93 }]);
  ok(merch.nonCannabisBaseMinor === 1000 && merch.salesTaxMinor === 93 && merch.exciseTaxMinor === 0, "an accessory carries sales tax only");
  const jan = sumReturnDeductions([{ ...row, returnMonth: "2027-01" }]);
  ok(jan.baseMinor === 820, "a January refund of a December sale uses December's rate");
  const m = returnDeductionsByMonth([row, { ...row, returnMonth: "2027-01" }]);
  ok(m.size === 2 && m.get("2026-12")?.count === 1, "grouped by the month the cash went back");
  ok(sumReturnDeductions([]).count === 0, "nothing to take off");
  return { passed, failed };
}
