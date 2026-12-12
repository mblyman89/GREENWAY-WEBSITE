"use server";

/** BK15 (D-36): a recorded vendor payment to the books. Owner-only, audited, drafts only. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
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
