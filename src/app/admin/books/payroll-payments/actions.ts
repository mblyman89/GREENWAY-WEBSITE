"use server";

/** BA-14: record what one bank line paid. Books access, re-checked on the server, audited. Files a draft. */
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { recordPayrollPayment, type RecordResult } from "@/lib/payroll/payroll-payment-store";

export async function recordPayrollPaymentAction(raw: {
  transactionId: string;
  choice: string;
  confirmation: string;
  extraIsPenalty: boolean;
}): Promise<RecordResult> {
  const session = await requireBooksAccess();
  const input = {
    transactionId: String(raw?.transactionId ?? ""),
    choice: String(raw?.choice ?? ""),
    confirmation: String(raw?.confirmation ?? ""),
    extraIsPenalty: raw?.extraIsPenalty === true,
  };
  const result = await recordPayrollPayment(input);
  if (!result.ok) return result;
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.payment.record",
    entityType: "gl_journal",
    entityId: result.sourceRef ?? input.transactionId,
    after: input,
  }).catch(() => {});
  for (const p of [
    "/admin/books/payroll-payments",
    "/admin/books/form-941",
    "/admin/books/form-941/sheet",
    "/admin/books/form-940",
    "/admin/books/form-940/sheet",
    "/admin/books/bank",
    "/admin/books/drafts",
    "/admin/books/health",
  ]) {
    revalidatePath(p);
  }
  return result;
}
