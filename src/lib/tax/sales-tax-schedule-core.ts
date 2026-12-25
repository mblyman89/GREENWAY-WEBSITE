/**
 * src/lib/tax/sales-tax-schedule-core.ts   (GW-067)
 *
 * The ONE place that answers "what sales tax rate applies to a sale made on
 * this day?". Every screen, receipt, book entry, return, report and export
 * asks here with the SALE'S OWN Pacific day, so the change from 9.3% to 9.4%
 * at midnight on 2027-01-01 happens by itself, on or off line, and an older
 * sale that is reprinted, refunded or reported keeps the rate it was sold at.
 *
 * The numbers are NOT here. They live, with their sources and the date they
 * were checked, in TAX_RATE_REGISTRY (accounting/tax-rate-verification-core.ts).
 * A future rate change is one new line in that registry.
 *
 * Law: RCW 82.14.055(1) (read 2026-12-25, as amended by 2025 c 245 s 1): a
 * local sales tax change may take effect "no sooner than 75 days after the
 * department is notified" and "only on the first day of January, April, or
 * July". RCW 69.50.535(1)(a): 37% cannabis excise.
 *
 * Which day counts: the day the sale is made, i.e. when the customer pays and
 * takes the goods. A website order placed on 12/31 and picked up on 1/1 is a
 * 1/1 sale. A register sale rung offline on 12/31 and synced on 1/1 is a
 * 12/31 sale.
 *
 * Pure: no database, no React. Safe in the register bundle.
 */

import { TAX_RATE_REGISTRY, expectedRate, type TaxRateKey } from "@/lib/accounting/tax-rate-verification-core";
import { pacificDayKey, pacificToday } from "@/lib/reports/timezone";

export type SalesTaxRates = {
  /** Pacific day these rates were looked up for. */
  day: string;
  stateBps: number;
  localBps: number;
  /** State + local, e.g. 940 = 9.4%. */
  combinedBps: number;
  exciseBps: number;
  /** What a tax-included cannabis price is divided by, in basis points (14640). */
  cannabisInclusiveBps: number;
  /** What a tax-included merchandise price is divided by, in basis points (10940). */
  nonCannabisInclusiveBps: number;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function bpsOn(key: TaxRateKey, day: string): number {
  const record = TAX_RATE_REGISTRY.find((r) => r.key === key);
  if (!record) throw new Error(`No ${key} rate in the tax rate registry.`);
  return expectedRate(record, day).value;
}

const cache = new Map<string, SalesTaxRates>();

/**
 * Rates for a sale made on `day` (Pacific YYYY-MM-DD). A malformed day throws:
 * a wrong date must never quietly become a wrong tax.
 */
export function salesTaxRatesOn(day: string): SalesTaxRates {
  const hit = cache.get(day);
  if (hit) return hit;
  if (!DAY.test(day)) throw new Error(`Sales tax lookup needs a YYYY-MM-DD day, got "${day}".`);
  const stateBps = bpsOn("state_sales", day);
  const localBps = bpsOn("local_sales", day);
  const exciseBps = bpsOn("excise", day);
  const combinedBps = stateBps + localBps;
  const rates: SalesTaxRates = Object.freeze({
    day,
    stateBps,
    localBps,
    combinedBps,
    exciseBps,
    cannabisInclusiveBps: 10_000 + exciseBps + combinedBps,
    nonCannabisInclusiveBps: 10_000 + combinedBps,
  });
  cache.set(day, rates);
  return rates;
}

/** Rates for a sale made at this instant (ISO timestamp or Date), by Pacific day. */
export function salesTaxRatesAt(instant: string | Date): SalesTaxRates {
  return salesTaxRatesOn(saleTaxDay(instant));
}

let nowMinute = -1;
let nowDay = "";
let pinnedDay: string | null = null;
/**
 * TESTS ONLY: hold "today" on one day, so a test about live prices gives the
 * same answer in 2027 as it did in 2026. null returns to the real clock.
 * (sales-tax-rate-by-day.test.ts proves no program code calls this.)
 */
export function __pinSaleDayForTests(day: string | null): void {
  pinnedDay = day;
  nowMinute = -1;
}
/**
 * Today's Pacific day, for live carts and price setting. Looked up once a
 * minute (midnight is always a minute boundary), so price loops stay fast.
 */
export function currentSaleDay(): string {
  if (pinnedDay) return pinnedDay;
  const minute = Math.floor(Date.now() / 60_000);
  if (minute !== nowMinute) {
    nowDay = pacificToday();
    nowMinute = minute;
  }
  return nowDay;
}

/** Rates for a sale made right now. Only for live carts and price setting. */
export function salesTaxRatesToday(): SalesTaxRates {
  return salesTaxRatesOn(currentSaleDay());
}

/** The first day of every rate step on file, oldest first. */
export function salesTaxStepDays(): string[] {
  const days = new Set<string>();
  for (const r of TAX_RATE_REGISTRY) {
    if (r.key === "state_sales" || r.key === "local_sales" || r.key === "excise") {
      for (const s of r.schedule) days.add(s.effectiveFrom);
    }
  }
  return [...days].sort();
}

/**
 * The Pacific day of a sale from a timestamp or an already-plain date column.
 * A plain date is used as it is (reading it as an instant would move it back a day).
 */
export function saleTaxDay(value: string | Date): string {
  if (typeof value === "string" && DAY.test(value)) return value;
  const ms = typeof value === "string" ? Date.parse(value) : value.getTime();
  if (!Number.isFinite(ms)) throw new Error(`Sales tax lookup got an unreadable date "${String(value)}".`);
  return pacificDayKey(new Date(ms));
}

/** Price ÷ this = pre-tax amount. */
export function inclusiveDivisorOn(day: string, isCannabis: boolean): number {
  const r = salesTaxRatesOn(day);
  return (isCannabis ? r.cannabisInclusiveBps : r.nonCannabisInclusiveBps) / 10_000;
}

/**
 * Every combined/state/local rate in force between two Pacific days (inclusive),
 * oldest first, with the day each one starts to matter. One entry for a normal
 * month; two when the range crosses a change.
 */
export function salesTaxRatesBetween(fromDay: string, toDay: string): SalesTaxRates[] {
  const list = [salesTaxRatesOn(fromDay)];
  for (const step of salesTaxStepDays()) {
    if (step <= fromDay || step > toDay) continue;
    const r = salesTaxRatesOn(step);
    const last = list[list.length - 1];
    if (r.stateBps !== last.stateBps || r.localBps !== last.localBps || r.exciseBps !== last.exciseBps) list.push(r);
  }
  return list;
}

const usDay = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}/${iso.slice(0, 4)}`;

/** "9.3%", or "9.3%, then 9.4% from 1/1/2027" when the range crosses a change. */
export function salesTaxRangeText(fromDay: string, toDay: string, pick: "combinedBps" | "stateBps" | "localBps"): string {
  const steps: { day: string; bps: number }[] = [];
  for (const r of salesTaxRatesBetween(fromDay, toDay)) {
    if (steps[steps.length - 1]?.bps !== r[pick]) steps.push({ day: r.day, bps: r[pick] });
  }
  return steps.map((s, i) => (i === 0 ? salesTaxPercentText(s.bps) : `then ${salesTaxPercentText(s.bps)} from ${usDay(s.day)}`)).join(", ");
}

/** "9.4%" */
export function salesTaxPercentText(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

export function __runSalesTaxScheduleCoreTests(): void {
  let pass = 0;
  const fails: string[] = [];
  const ok = (c: boolean, m: string) => {
    if (c) pass += 1;
    else fails.push(m);
  };
  const throws = (f: () => unknown) => {
    try {
      f();
      return false;
    } catch {
      return true;
    }
  };

  const old = salesTaxRatesOn("2026-12-31");
  ok(old.combinedBps === 930 && old.localBps === 280, "12/31/2026 is 9.3%");
  const now = salesTaxRatesOn("2027-01-01");
  ok(now.combinedBps === 940 && now.localBps === 290 && now.stateBps === 650, "1/1/2027 is 9.4%");
  ok(now.exciseBps === 3700 && now.cannabisInclusiveBps === 14_640, "excise unchanged, cannabis divisor 1.464");
  ok(inclusiveDivisorOn("2026-12-31", true) === 1.463, "old cannabis divisor 1.463");
  ok(inclusiveDivisorOn("2027-01-01", false) === 1.094, "new merchandise divisor 1.094");

  // Midnight in Port Orchard, not midnight UTC.
  ok(salesTaxRatesAt("2027-01-01T07:59:59Z").combinedBps === 930, "11:59:59 pm 12/31 is still 9.3%");
  ok(salesTaxRatesAt("2027-01-01T08:00:00Z").combinedBps === 940, "12:00 am 1/1 is 9.4%");
  ok(saleTaxDay("2027-01-01") === "2027-01-01", "a plain date is not shifted by timezone");
  ok(saleTaxDay("2027-01-01T03:00:00+00:00") === "2026-12-31", "a timestamp is read in Pacific time");

  ok(salesTaxRatesOn("2025-03-01").combinedBps === 930, "days before the first verified step use that step");
  ok(throws(() => salesTaxRatesOn("1/1/2027")), "a malformed day is refused");
  ok(throws(() => saleTaxDay("not a date")), "an unreadable timestamp is refused");
  ok(salesTaxPercentText(940) === "9.4%" && salesTaxPercentText(4640) === "46.4%", "percent text");

  ok(salesTaxRangeText("2026-12-01", "2026-12-31", "combinedBps") === "9.3%", "a normal month shows one rate");
  ok(salesTaxRangeText("2026-12-15", "2027-01-15", "combinedBps") === "9.3%, then 9.4% from 1/1/2027", "a range across the change shows both");
  ok(salesTaxRangeText("2026-12-15", "2027-01-15", "stateBps") === "6.5%", "an unchanged part shows once");
  ok(salesTaxRatesBetween("2027-01-01", "2027-03-31").length === 1, "starting on the change day is one rate");

  console.log(`sales-tax-schedule-core: ${pass} passed, ${fails.length} failed`);
  if (fails.length) throw new Error(`sales-tax-schedule-core failed: ${fails.join("; ")}`);
}
