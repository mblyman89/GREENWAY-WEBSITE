/**
 * src/lib/accounting/excise-remit-core.ts   (BK6, bible F-03, Q-13)
 *
 * Paying the LCB the 37% excise held in trust. The tax was credited to 32000
 * at each sale (sale-journal-core). Paying it clears the liability against the
 * operating bank:
 *
 *     DEBIT  32000 Cannabis Excise Tax Payable - TRUST   (liability down)
 *     CREDIT 10200 Operating bank                        (cash down)
 *
 * No expense account is touched: trust tax is never revenue and never an
 * expense. Q-13: a tax payment is booked from the RETURN record plus its
 * confirmation, never inferred from a bank line alone. So this refuses unless
 * the LIQ-1295 draft is marked paid, has a confirmation, an amount and a date.
 *
 * Pure. The poster is excise-remit-service.ts.
 */

export const EXCISE_PAYABLE = "32000";
export const OPERATING_BANK = "10200";

export type ExciseRemitFacts = {
  readonly reportYear: number;
  readonly reportMonth: number;
  readonly paymentStatus: string | null;
  readonly paymentConfirmation: string | null;
  readonly amountPaidMinor: number | null;
  readonly paidAt: string | null;
};

export type ExciseRemitPlan =
  | {
      readonly ok: true;
      readonly sourceRef: string;
      readonly journalDate: string;
      readonly memo: string;
      readonly lines: readonly { accountCode: string; amountCents: number; description: string }[];
    }
  | { readonly ok: false; readonly code: string; readonly message: string };

/** One remittance per return period: `excise-remit:YYYY-MM`. */
export function exciseRemitSourceRef(year: number, month: number): string {
  return `excise-remit:${year}-${String(month).padStart(2, "0")}`;
}

export function planExciseRemit(f: ExciseRemitFacts): ExciseRemitPlan {
  if (f.paymentStatus !== "paid") {
    return { ok: false, code: "NOT_PAID", message: "The return is not marked paid, so there is no payment to book." };
  }
  const conf = (f.paymentConfirmation ?? "").trim();
  if (!conf) {
    return {
      ok: false,
      code: "NO_CONFIRMATION",
      message: "Add the payment confirmation number first. A tax payment is booked from its confirmation, never guessed.",
    };
  }
  const amt = f.amountPaidMinor;
  if (amt === null || !Number.isInteger(amt) || amt <= 0) {
    return { ok: false, code: "NO_AMOUNT", message: "Enter the amount paid (more than $0.00) first." };
  }
  const date = (f.paidAt ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, code: "NO_DATE", message: "Enter the date the payment was made first." };
  }
  const period = `${f.reportYear}-${String(f.reportMonth).padStart(2, "0")}`;
  return {
    ok: true,
    sourceRef: exciseRemitSourceRef(f.reportYear, f.reportMonth),
    journalDate: date,
    memo: `LCB excise paid for ${period} (confirmation ${conf})`,
    lines: [
      { accountCode: EXCISE_PAYABLE, amountCents: amt, description: `Excise held in trust for ${period}, paid to the LCB` },
      { accountCode: OPERATING_BANK, amountCents: -amt, description: `Excise payment, confirmation ${conf}` },
    ],
  };
}
