/**
 * src/lib/payroll/form-940-facts-core.ts   (GW-152) - pure.
 *
 * Fills in Form 940 from the books, and checks the two facts that have to be typed.
 *
 * Sources, read 12/26/2026 (Pacific):
 *  - IRS Instructions for Form 940, "Worksheet - Line 10": on time means paid by the
 *    due date for filing Form 940; state unemployment taxes do not include "special
 *    administrative taxes" or surcharges. Washington's EAF is one (RCW 50.24.014), so
 *    only the unemployment part of each ESD payment earns federal credit.
 *  - DOL, FUTA Credit Reductions (oui.doleta.gov/unemploy/futa_credit.asp): a state is
 *    reduced "if all advances are not repaid before November 10 of the taxable year".
 */
import type { StateUnemploymentPayments } from "@/lib/payroll/form-940-core";

export type EsdQuarter = {
  readonly owedCents: number;
  readonly payments: readonly { readonly date: string; readonly cents: number }[];
};

/** partA = unemployment, partB = EAF, in thousandths of a percent. */
export type EsdRateSplit = { readonly partA: number; readonly partB: number };

/** What was paid on time, late and not at all, with Washington's EAF taken out. */
export function splitStatePayments(
  quarters: readonly EsdQuarter[],
  form940Due: string,
  rate: EsdRateSplit,
): Pick<StateUnemploymentPayments, "paidOnTimeCents" | "paidLateCents" | "notPaidCents"> {
  let onTime = 0;
  let paid = 0;
  let owed = 0;
  for (const q of quarters) {
    const all = q.payments.reduce((a, p) => a + p.cents, 0);
    const early = q.payments.filter((p) => p.date <= form940Due).reduce((a, p) => a + p.cents, 0);
    owed += q.owedCents;
    paid += Math.min(q.owedCents, all);
    onTime += Math.min(q.owedCents, early);
  }
  const whole = rate.partA + rate.partB;
  const ui = (cents: number) => (whole === 0 ? 0 : Math.round((cents * rate.partA) / whole));
  // Taken from the running totals, so the three parts add up to the tax owed exactly.
  return { paidOnTimeCents: ui(onTime), paidLateCents: ui(paid) - ui(onTime), notPaidCents: ui(owed) - ui(paid) };
}

/**
 * True for an officer ESD does not cover (GW-101). Covered when state wages were
 * counted for them. Null = the books cannot say.
 */
export function excludedFromState(stateWagesCents: number | null, officerLeftOut = false): boolean | null {
  if (officerLeftOut && stateWagesCents === 0) return true;
  return stateWagesCents !== null && stateWagesCents > 0 ? false : null;
}

/* ------------------------------------------------------------- the typed facts --- */

export type Form940Facts = {
  /** Thousandths of a percent. 0 = Washington is not on the list. */
  readonly creditReductionMilliPct: number;
  /** Deposits, or last year's overpayment, that are not in Payroll Payments. */
  readonly otherDepositsCents: number;
};

/** The Department of Labor cannot settle a year's list before this day. */
export const creditListSettledOn = (year: number): string => `${year}-11-10`;

export type FactsCheck = { readonly ok: true; readonly facts: Form940Facts } | { readonly ok: false; readonly errors: readonly string[] };

export function checkFacts(raw: { year: number; creditReduction: string; otherDeposits: string; checkedList: boolean }, today: string): FactsCheck {
  const errors: string[] = [];
  if (!Number.isInteger(raw.year) || raw.year < 2027 || raw.year > 2100) errors.push("Pick a year from 2027 on. Earlier years were filed from Sage.");
  else if (today < creditListSettledOn(raw.year)) errors.push(`The Department of Labor settles the ${raw.year} list on or after November 10, ${raw.year}. Come back then.`);
  const pct = raw.creditReduction.trim().replace(/%$/, "").trim();
  const usd = raw.otherDeposits.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d(\.\d{1,3})?$/.test(pct) || Number(pct) > 5.4) errors.push("Type the credit reduction as a percent from 0 to 5.4. Type 0 when Washington is not on the list.");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(usd)) errors.push("Type the other deposits as dollars and cents. Type 0 when there were none.");
  if (!raw.checkedList) errors.push("Tick the box to say you looked at the Department of Labor list for this year.");
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, facts: { creditReductionMilliPct: Math.round(Number(pct) * 1000), otherDepositsCents: Math.round(Number(usd) * 100) } };
}

/** Line 13. Null while nothing is recorded and nobody has said there was nothing else. */
export function totalDeposits(recorded: number | null, facts: Form940Facts | null): number | null {
  if (recorded === null && facts === null) return null;
  return (recorded ?? 0) + (facts?.otherDepositsCents ?? 0);
}

export function __runForm940FactsCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  const ok = (c: boolean, m: string) => {
    if (!c) throw new Error(`form-940-facts-core: ${m}`);
    passed += 1;
  };
  const rate = { partA: 370, partB: 30 };
  const due = "2028-01-31";
  const q = (owedCents: number, ...payments: { date: string; cents: number }[]) => ({ owedCents, payments });
  const full = splitStatePayments([q(40_000, { date: "2027-04-20", cents: 40_000 }), q(40_000, { date: "2028-01-31", cents: 40_000 })], due, rate);
  ok(full.paidOnTimeCents === 74_000 && full.paidLateCents === 0 && full.notPaidCents === 0, "all on time, EAF taken out");
  const late = splitStatePayments([q(40_000, { date: "2028-02-01", cents: 40_000 })], due, rate);
  ok(late.paidOnTimeCents === 0 && late.paidLateCents === 37_000, "a day after the due date is late");
  const washLate = splitStatePayments([q(40_000, { date: "2027-12-01", cents: 40_000 })], due, rate);
  ok(washLate.paidLateCents === 0, "late to ESD but before the 940 is due is on time here");
  const short = splitStatePayments([q(40_000, { date: "2027-04-20", cents: 10_000 })], due, rate);
  ok(short.paidOnTimeCents === 9_250 && short.notPaidCents === 27_750, "the rest is not paid");
  const over = splitStatePayments([q(100, { date: "2027-04-20", cents: 5_000 })], due, rate);
  ok(over.paidOnTimeCents === 93 && over.notPaidCents === 0, "an overpayment earns nothing extra");
  const odd = splitStatePayments([q(333, { date: "2027-04-20", cents: 101 }, { date: "2028-03-01", cents: 101 })], due, rate);
  ok(odd.paidOnTimeCents! + odd.paidLateCents! + odd.notPaidCents! === Math.round((333 * 370) / 400), "the parts add up to the tax");
  ok(excludedFromState(1) === false && excludedFromState(0) === null && excludedFromState(null) === null, "no state wages is a question, not an answer");
  ok(excludedFromState(0, true) === true && excludedFromState(9, true) === false && excludedFromState(null, true) === null, "an officer left out all year is excluded");
  const good = { year: 2027, creditReduction: "0", otherDeposits: "0", checkedList: true };
  const c = checkFacts(good, "2028-01-05");
  ok(c.ok && c.facts.creditReductionMilliPct === 0 && c.facts.otherDepositsCents === 0, "zero typed is zero");
  const p = checkFacts({ ...good, creditReduction: "0.3%", otherDeposits: "$1,250.55" }, "2028-01-05");
  ok(p.ok && p.facts.creditReductionMilliPct === 300 && p.facts.otherDepositsCents === 125_055, "percent and dollars");
  ok(!checkFacts({ ...good, creditReduction: "" }, "2028-01-05").ok && !checkFacts({ ...good, otherDeposits: " " }, "2028-01-05").ok, "a blank is not zero");
  ok(!checkFacts({ ...good, creditReduction: "6" }, "2028-01-05").ok, "more than the credit itself");
  ok(!checkFacts({ ...good, checkedList: false }, "2028-01-05").ok, "the list must be looked at");
  ok(!checkFacts(good, "2027-11-09").ok && checkFacts(good, "2027-11-10").ok, "not before November 10");
  ok(!checkFacts({ ...good, year: 2026 }, "2028-01-05").ok, "Sage years are not typed here");
  ok(totalDeposits(null, null) === null && totalDeposits(5, null) === 5 && totalDeposits(null, { creditReductionMilliPct: 0, otherDepositsCents: 0 }) === 0 && totalDeposits(5, { creditReductionMilliPct: 0, otherDepositsCents: 7 }) === 12, "deposits");
  return { passed, failed: 0 };
}
