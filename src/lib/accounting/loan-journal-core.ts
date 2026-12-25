/**
 * src/lib/accounting/loan-journal-core.ts   (BK14, bible D-44)
 *
 * Journals for loans recorded in the manual_loans subledger (/admin/loans).
 * Pure. sourceKind "loan", which is what lets an entry move 34000 (a CONTROL
 * account the loan subledger drives; a "manual" journal is refused there).
 *
 *   planLoanPayment -> one recorded payment, split as the servicer split it:
 *                        Dr 34000 principal
 *                        Dr 85010 interest (+ fees)   280E class by entity
 *                        Dr 12200 escrow (prepaid tax/insurance held by lender)
 *                        Cr 10200 the total that left the bank
 *                      The split must add up to the amount; it is never
 *                      estimated (rule: zero is an answer, missing is a question).
 *                      Ref loan-pay:<payment id>.
 *   planLoanDraw    -> new borrowing received after cutover: Dr 10200 / Cr 34000.
 *                      Ref loan-draw:<loan id>. Loans that existed before
 *                      2026-11-01 come in through the opening balance instead,
 *                      so a draw dated earlier is refused (it would double it).
 *
 * The related-party ATM "loan" is NOT this path: it has no term and lives in
 * 36000 (books-76, loanControlAccountFor) and is booked by the intercompany doors.
 */

import { bankAccountFor } from "@/lib/accounting/related-company-core";
import type { EntityCode } from "@/lib/accounting/posting-core";
import { costClassForEntity } from "@/lib/accounting/fixed-asset-journal-core";

export const NOTES_PAYABLE = "34000";
export const INTEREST_EXPENSE = "85010";
export const PREPAID = "12200";
export const BOOKS_CUTOVER = "2026-11-01";

type Line = { accountCode: string; amountCents: number; description: string; costClass: string };
export type LoanPlan = { entityCode: EntityCode; journalDate: string; sourceKind: "loan"; sourceRef: string; memo: string; lines: Line[] };
export type LoanPlanResult = { ok: true; plan: LoanPlan } | { ok: false; code: string; message: string };

const ENTITIES: readonly EntityCode[] = ["greenway", "atm", "landholding"];
const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;
const nn = (v: number | null | undefined) => (v == null ? 0 : v);

export function planLoanPayment(input: {
  entityCode: EntityCode;
  loanName: string;
  payment: { id: string; paidDate: string; amountCents: number; principalCents: number | null; interestCents: number | null; escrowCents: number | null; feesCents: number | null };
}): LoanPlanResult {
  const p = input.payment;
  if (!ENTITIES.includes(input.entityCode)) return { ok: false, code: "BAD_ENTITY", message: "Pick the business that owes the loan." };
  if (!p.id) return { ok: false, code: "NO_PAYMENT", message: "That payment could not be read." };
  if (p.paidDate < BOOKS_CUTOVER) return { ok: false, code: "BEFORE_CUTOVER", message: `Payments before ${BOOKS_CUTOVER} are already inside the opening balance.` };
  if (p.principalCents == null && p.interestCents == null) {
    return { ok: false, code: "NO_SPLIT", message: "Enter the principal / interest split on the payment (from the lender's statement) first. The system will not estimate it." };
  }
  const parts = [p.principalCents, p.interestCents, p.escrowCents, p.feesCents];
  if (parts.some((v) => v != null && (!Number.isSafeInteger(v) || v < 0))) return { ok: false, code: "BAD_AMOUNT", message: "The split amounts must be zero or more." };
  const total = parts.reduce<number>((s, v) => s + nn(v), 0);
  if (total !== p.amountCents) {
    return { ok: false, code: "SPLIT_MISMATCH", message: `The split adds up to ${fmt(total)} but the payment was ${fmt(p.amountCents)}. Fix the split on the loan page first.` };
  }
  const cc = costClassForEntity(input.entityCode);
  const lines: Line[] = [];
  if (nn(p.principalCents) > 0) lines.push({ accountCode: NOTES_PAYABLE, amountCents: nn(p.principalCents), description: `Principal on ${input.loanName}.`, costClass: "none" });
  const interest = nn(p.interestCents) + nn(p.feesCents);
  if (interest > 0) lines.push({ accountCode: INTEREST_EXPENSE, amountCents: interest, description: `Interest${nn(p.feesCents) ? " and fees" : ""} on ${input.loanName}.`, costClass: cc });
  if (nn(p.escrowCents) > 0) lines.push({ accountCode: PREPAID, amountCents: nn(p.escrowCents), description: `Escrow held by the lender for ${input.loanName} (taxes / insurance).`, costClass: "none" });
  lines.push({ accountCode: bankAccountFor(input.entityCode), amountCents: -p.amountCents, description: `Loan payment to ${input.loanName}.`, costClass: "none" });
  return {
    ok: true,
    plan: { entityCode: input.entityCode, journalDate: p.paidDate, sourceKind: "loan", sourceRef: `loan-pay:${p.id}`, memo: `Loan payment — ${input.loanName} ${p.paidDate}`, lines },
  };
}

export function planLoanDraw(input: { entityCode: EntityCode; loanId: string; loanName: string; receivedOn: string; amountCents: number }): LoanPlanResult {
  if (!ENTITIES.includes(input.entityCode)) return { ok: false, code: "BAD_ENTITY", message: "Pick the business that borrowed." };
  if (!input.loanId) return { ok: false, code: "NO_LOAN", message: "That loan could not be read." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn)) return { ok: false, code: "NO_DATE", message: "Enter the date the loan money arrived." };
  if (input.receivedOn < BOOKS_CUTOVER) return { ok: false, code: "BEFORE_CUTOVER", message: `A loan received before ${BOOKS_CUTOVER} belongs in the opening balance, not here.` };
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) return { ok: false, code: "BAD_AMOUNT", message: "The amount received must be more than zero." };
  return {
    ok: true,
    plan: {
      entityCode: input.entityCode,
      journalDate: input.receivedOn,
      sourceKind: "loan",
      sourceRef: `loan-draw:${input.loanId}`,
      memo: `Loan received — ${input.loanName}`,
      lines: [
        { accountCode: bankAccountFor(input.entityCode), amountCents: input.amountCents, description: `Loan proceeds from ${input.loanName}.`, costClass: "none" },
        { accountCode: NOTES_PAYABLE, amountCents: -input.amountCents, description: `Owed on ${input.loanName}.`, costClass: "none" },
      ],
    },
  };
}
