"use server";

/** BK14 (D-44): loan payments and new loans to the books. Owner-only, audited, drafts only. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/atm/atm-core";
import { draftLoanDraw, draftLoanPayment } from "@/lib/accounting/loan-posting-service";
import type { EntityCode } from "@/lib/accounting/posting-core";

const BASE = "/admin/books/loans";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function back(ok: boolean, message: string): never {
  redirect(`${BASE}?${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function draftLoanPaymentAction(fd: FormData) {
  const session = await requireBooksAccess();
  const loanId = str(fd, "loan_id");
  const paymentId = str(fd, "payment_id");
  const entity = str(fd, "entity") as EntityCode;
  const r = await draftLoanPayment(loanId, paymentId, entity);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.loan.payment", entityType: "gl_journals", entityId: `loan-pay:${paymentId}`, after: { ok: r.ok, message: r.message, loanId, entity } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}

export async function draftLoanDrawAction(fd: FormData) {
  const session = await requireBooksAccess();
  const loanId = str(fd, "loan_id");
  const entity = str(fd, "entity") as EntityCode;
  const receivedOn = str(fd, "received_on");
  const amountCents = dollarsToCents(str(fd, "amount")) ?? -1;
  const r = await draftLoanDraw(loanId, entity, receivedOn, amountCents);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.loan.draw", entityType: "gl_journals", entityId: `loan-draw:${loanId}`, after: { ok: r.ok, message: r.message, entity, receivedOn, amountCents } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}
