"use server";

/** BK15 (D-36): a recorded vendor payment to the books. Owner-only, audited, drafts only. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { fileSuggestedChecks, fileVendorCheck } from "@/lib/accounting/vendor-check-service";
import { draftVendorPayment } from "@/lib/accounting/vendor-payment-service";

const BASE = "/admin/books/vendor-payments";

export async function draftVendorPaymentAction(fd: FormData) {
  const session = await requireBooksAccess();
  const paymentId = String(fd.get("payment_id") ?? "").trim();
  const r = await draftVendorPayment(paymentId);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.vendor.payment", entityType: "gl_journals", entityId: `vendor-pay:${paymentId}`, after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  redirect(`${BASE}?${r.ok ? "ok" : "error"}=${encodeURIComponent(r.message)}`);
}

/** GW-099: one paper check and the bills the owner says it paid. */
export async function fileVendorCheckAction(fd: FormData) {
  const session = await requireBooksAccess();
  const txn = String(fd.get("transaction_id") ?? "").trim();
  const bills = fd.getAll("bill").map(String);
  const r = await fileVendorCheck(txn, bills);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.vendor.check", entityType: "gl_journals", entityId: `check-paid:${txn}`, after: { ok: r.ok, message: r.message, bills } });
  revalidatePath(BASE);
  redirect(r.ok ? `${BASE}?ok=${encodeURIComponent(r.message)}` : `${BASE}?check=${encodeURIComponent(txn)}&error=${encodeURIComponent(r.message)}`);
}

/** GW-099: every check whose amount fits its bills exactly one way. Drafts only. */
export async function fileSuggestedChecksAction() {
  const session = await requireBooksAccess();
  const r = await fileSuggestedChecks();
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.vendor.checks.suggested", entityType: "gl_journals", entityId: "check-paid", after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  redirect(`${BASE}?${r.ok ? "ok" : "error"}=${encodeURIComponent(r.message)}`);
}
