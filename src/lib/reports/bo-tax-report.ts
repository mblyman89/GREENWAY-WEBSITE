/**
 * src/lib/reports/bo-tax-report.ts  (server)
 *
 * Owner, verbatim: "I also need the atm revenue to be shown in the reports and
 * to be included in the sales tax calculation. it is an additional b&o tax on
 * other revenue".
 *
 * Reuses, does not rebuild: the B&O math is bo-tax-core.ts boLine() (rates in
 * millionths, DOR rounding, refusal codes, tied to the filed July 2026
 * return); rates come from Settings -> Tax (getBoRates, migration 0381); the
 * retail base is the WA tax report's pre-tax base; ATM income is the
 * surcharge on atm_settlements (sumAtmSurchargeForRange). Always read live
 * (rule 18: never cache the money).
 *
 * B&O is Greenway's OWN tax (expense), unlike sales tax and excise (trust
 * money), so it is shown as its own block and never mixed into "tax
 * collected".
 */
import "server-only";
import { boLine, type BoLine } from "@/lib/accounting/bo-tax-core";
import { getBoRates } from "@/lib/reports/tax";
import { sumAtmSurchargeForRange } from "@/lib/atm/store";
import { rateForPeriod } from "@/lib/accounting/tax-rate-verification-core";

export type BoTaxReport = {
  lines: BoLine[];
  boTaxCents: number;
  atmSurchargeCents: number;
  atmSettlements: number;
  /** settlements in range with no surcharge figure (never counted as $0) */
  atmMissingSurcharge: number;
  ratesFromDefaults: boolean;
  /** plain-English problems for the page (a failed read is never $0) */
  problems: string[];
};

export async function getBoTaxReport(args: {
  retailBaseCents: number;
  fromDate: string;
  toDate: string;
}): Promise<BoTaxReport> {
  const problems: string[] = [];
  const [bo, atm] = await Promise.all([
    getBoRates(),
    sumAtmSurchargeForRange(args.fromDate, args.toDate).catch((e: unknown) => {
      problems.push(`ATM surcharge income could not be read, so the B&O Service line is missing: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }),
  ]);
  if (bo.error) problems.push(`B&O rates could not be read (${bo.error}); the filed default rates were used.`);
  // BA-9: a month accrued after a scheduled rate change uses the rate in law for that month.
  const retail = rateForPeriod("bo_retailing", bo.rates.retailing, args.toDate);
  const service = rateForPeriod("bo_service", bo.rates.service_and_other, args.toDate);
  const rates = { retailing: retail.value, service_and_other: service.value };
  for (const a of [retail, service]) if (a.note) problems.push(a.note);
  const lines: BoLine[] = [
    boLine({ classification: "retailing", grossCents: Math.max(0, Math.round(args.retailBaseCents)), rates }),
  ];
  if (atm && atm.surchargeCents > 0) {
    lines.push(boLine({ classification: "service_and_other", grossCents: atm.surchargeCents, rates }));
  }
  if (atm && atm.missingSurcharge > 0) {
    problems.push(`${atm.missingSurcharge} ATM settlement(s) in this range have no surcharge amount yet; they are not counted. Check Accounting \u2192 ATM before filing.`);
  }
  return {
    lines,
    boTaxCents: lines.reduce((s, l) => s + l.taxCents, 0),
    atmSurchargeCents: atm?.surchargeCents ?? 0,
    atmSettlements: atm?.settlements ?? 0,
    atmMissingSurcharge: atm?.missingSurcharge ?? 0,
    ratesFromDefaults: bo.fromDefaults,
    problems,
  };
}
