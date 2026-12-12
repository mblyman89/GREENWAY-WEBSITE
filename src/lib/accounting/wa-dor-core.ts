/**
 * src/lib/accounting/wa-dor-core.ts   (BK10, bible F-02 / F-05)
 *
 * Pure planners for the Washington DOR combined excise return as it touches
 * the books. No I/O. Two events:
 *
 *   1. B&O ACCRUAL (month end). B&O is Greenway's OWN tax, so it is an expense:
 *      Dr 75040 / Cr 32200, one entry per entity (retailing -> greenway,
 *      service_and_other -> atm, BO_CLASSIFICATION_ENTITY). Built with
 *      bo-tax-core#boAccrualEntry so the memo and refusals stay in one place.
 *
 *   2. DOR PAYMENT (the ACH to WA DEPT REVENUE). Greenway files one return and
 *      pays it from 10200. It clears 32100 (sales tax held in trust) and 32200
 *      (B&O owed). Greenway's own B&O uses bo-tax-core#boPaymentEntry. When the
 *      return also carries the ATM entity's B&O, Greenway pays that on the ATM's
 *      behalf: Greenway Dr 36000 (due from related entity), and the ATM books
 *      Dr 32200 / Cr 36000 -- an intercompany pair (both halves or neither).
 *
 * Amounts are integer cents, as filed on the return; nothing here estimates
 * what was paid. Source refs make every door idempotent:
 *   bo-accrual:YYYY-MM:<entity>   dor-remit:YYYY-MM[:greenway|:atm]
 */

import { boAccrualEntry, boPaymentEntry, type JournalLine } from "./bo-tax-core";

export const ACCOUNT_OPERATING_BANK = "10200";
export const ACCOUNT_DUE_TO_FROM_RELATED = "36000";
export const ACCOUNT_SALES_TAX_PAYABLE = "32100";
export const ACCOUNT_BO_PAYABLE = "32200";

export type SignedLine = { accountCode: string; amountCents: number; description: string };

export type PlanRefusal = { ok: false; code: string; message: string };

const ym = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** Last calendar day of a month, YYYY-MM-DD. */
export function monthEnd(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${ym(year, month)}-${String(d).padStart(2, "0")}`;
}

function validMonth(year: number, month: number): boolean {
  return Number.isInteger(year) && year >= 2026 && Number.isInteger(month) && month >= 1 && month <= 12;
}

/** Debit/credit lines from bo-tax-core -> the ledger's signed form (+ debit). */
export function toSigned(lines: readonly JournalLine[]): SignedLine[] {
  return lines.map((l) => ({
    accountCode: l.accountCode,
    amountCents: l.debitCents - l.creditCents,
    description: l.memo.slice(0, 200),
  }));
}

export function sumsToZero(lines: readonly SignedLine[]): boolean {
  return lines.reduce((s, l) => s + l.amountCents, 0) === 0;
}

// ---------------------------------------------------------------------------
// 1. B&O accrual
// ---------------------------------------------------------------------------

export type BoAccrualPlan = {
  entityCode: "greenway" | "atm";
  journalDate: string;
  sourceRef: string;
  memo: string;
  taxCents: number;
  lines: SignedLine[];
};

/**
 * One accrual per entity with tax > 0. A zero line is skipped (not booked as
 * an empty entry), and the caller is told which were skipped.
 */
export function planBoAccruals(input: {
  year: number;
  month: number;
  retailingTaxCents: number;
  serviceTaxCents: number;
}): { ok: true; plans: BoAccrualPlan[]; skipped: string[] } | PlanRefusal {
  const { year, month } = input;
  if (!validMonth(year, month)) return { ok: false, code: "BAD_MONTH", message: "Pick a month in 2026 or later." };
  for (const v of [input.retailingTaxCents, input.serviceTaxCents]) {
    if (!Number.isInteger(v) || v < 0) {
      return { ok: false, code: "BAD_AMOUNT", message: "B&O amounts must be whole cents and not negative." };
    }
  }
  const label = ym(year, month);
  const plans: BoAccrualPlan[] = [];
  const skipped: string[] = [];
  const parts: Array<["greenway" | "atm", number, string]> = [
    ["greenway", input.retailingTaxCents, "Retailing"],
    ["atm", input.serviceTaxCents, "Service & other (ATM surcharge)"],
  ];
  for (const [entityCode, taxCents, what] of parts) {
    if (taxCents === 0) {
      skipped.push(`${what}: no B&O for ${label}`);
      continue;
    }
    plans.push({
      entityCode,
      journalDate: monthEnd(year, month),
      sourceRef: `bo-accrual:${label}:${entityCode}`,
      memo: `B&O accrual ${label} - ${what}`,
      taxCents,
      lines: toSigned(boAccrualEntry({ boTaxCents: taxCents, periodLabel: label })),
    });
  }
  return { ok: true, plans, skipped };
}

// ---------------------------------------------------------------------------
// 2. DOR payment
// ---------------------------------------------------------------------------

export type DorPaymentPlan = {
  journalDate: string;
  memo: string;
  totalCents: number;
  /** Greenway's half (always present). */
  greenway: { sourceRef: string; lines: SignedLine[] };
  /** The ATM's half, only when the return carried ATM B&O. */
  atm: { sourceRef: string; lines: SignedLine[] } | null;
};

export function planDorPayment(input: {
  year: number;
  month: number;
  salesTaxCents: number;
  boGreenwayCents: number;
  boAtmCents: number;
  paidAt: string | null;
  confirmation: string | null;
}): { ok: true; plan: DorPaymentPlan } | PlanRefusal {
  const { year, month } = input;
  if (!validMonth(year, month)) return { ok: false, code: "BAD_MONTH", message: "Pick the return month (2026 or later)." };
  const amounts = [input.salesTaxCents, input.boGreenwayCents, input.boAtmCents];
  if (amounts.some((v) => !Number.isInteger(v) || v < 0)) {
    return { ok: false, code: "BAD_AMOUNT", message: "Amounts must be whole cents and not negative." };
  }
  const total = amounts.reduce((s, v) => s + v, 0);
  if (total === 0) return { ok: false, code: "NO_AMOUNT", message: "Enter what the return paid; all three amounts are zero." };
  if (!input.paidAt || !/^\d{4}-\d{2}-\d{2}$/.test(input.paidAt)) {
    return { ok: false, code: "NO_DATE", message: "Enter the date DOR took the payment." };
  }
  if (!input.confirmation || input.confirmation.trim().length < 3) {
    return { ok: false, code: "NO_CONFIRMATION", message: "Enter the DOR confirmation number (3+ characters)." };
  }
  const label = ym(year, month);
  const conf = input.confirmation.trim();

  const g: SignedLine[] = [];
  if (input.salesTaxCents > 0) {
    g.push({
      accountCode: ACCOUNT_SALES_TAX_PAYABLE,
      amountCents: input.salesTaxCents,
      description: `Retail sales tax for ${label} remitted to WA DOR (trust money, conf ${conf}).`,
    });
  }
  if (input.boGreenwayCents > 0) {
    // boPaymentEntry: Dr 32200 / Cr bank. Keep its 32200 line; the bank credit
    // is written once below for the whole payment, as the bank shows it.
    const bo = toSigned(boPaymentEntry({ boTaxCents: input.boGreenwayCents, periodLabel: label, bankAccountCode: ACCOUNT_OPERATING_BANK }));
    g.push(...bo.filter((l) => l.accountCode === ACCOUNT_BO_PAYABLE));
  }
  if (input.boAtmCents > 0) {
    g.push({
      accountCode: ACCOUNT_DUE_TO_FROM_RELATED,
      amountCents: input.boAtmCents,
      description: `ATM entity's B&O for ${label}, paid by Greenway on its behalf (due from ATM).`,
    });
  }
  g.push({
    accountCode: ACCOUNT_OPERATING_BANK,
    amountCents: -total,
    description: `ACH to WA DEPT REVENUE for the ${label} return, conf ${conf}.`,
  });

  const atm =
    input.boAtmCents > 0
      ? {
          sourceRef: `dor-remit:${label}:atm`,
          lines: [
            { accountCode: ACCOUNT_BO_PAYABLE, amountCents: input.boAtmCents, description: `B&O for ${label} paid by Greenway on the ATM's behalf.` },
            { accountCode: ACCOUNT_DUE_TO_FROM_RELATED, amountCents: -input.boAtmCents, description: `Owed to Greenway for the ${label} B&O it paid.` },
          ],
        }
      : null;

  return {
    ok: true,
    plan: {
      journalDate: input.paidAt,
      memo: `WA DOR combined excise return ${label} paid (conf ${conf})`,
      totalCents: total,
      greenway: { sourceRef: atm ? `dor-remit:${label}:greenway` : `dor-remit:${label}`, lines: g },
      atm,
    },
  };
}
