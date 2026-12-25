import "server-only";

/**
 * src/lib/accounting/loan-posting-service.ts   (BK14, bible D-44)
 * Reads a loan / payment from the manual_loans subledger and submits the
 * loan-journal-core plan as a DRAFT (rule 3). Idempotent by sourceRef.
 */

import { submitCompanyPlan } from "@/lib/accounting/related-company-service";
import { planLoanDraw, planLoanPayment, type LoanPlanResult } from "@/lib/accounting/loan-journal-core";
import { getLoan, listLoanPayments } from "@/lib/loans/loan-store";
import type { EntityCode } from "@/lib/accounting/posting-core";

export type LoanPostResult = { ok: boolean; message: string };

async function submit(planned: LoanPlanResult): Promise<LoanPostResult> {
  if (!planned.ok) return { ok: false, message: planned.message };
  return submitCompanyPlan(planned.plan);
}

export async function draftLoanPayment(loanId: string, paymentId: string, entityCode: EntityCode): Promise<LoanPostResult> {
  const loan = loanId ? await getLoan(loanId) : null;
  if (!loan) return { ok: false, message: "That loan could not be read." };
  const payment = (await listLoanPayments(loanId)).find((p) => p.id === paymentId);
  if (!payment) return { ok: false, message: "That payment could not be read." };
  return submit(planLoanPayment({ entityCode, loanName: loan.name, payment }));
}

export async function draftLoanDraw(loanId: string, entityCode: EntityCode, receivedOn: string, amountCents: number): Promise<LoanPostResult> {
  const loan = loanId ? await getLoan(loanId) : null;
  if (!loan) return { ok: false, message: "That loan could not be read." };
  return submit(planLoanDraw({ entityCode, loanId, loanName: loan.name, receivedOn, amountCents }));
}
