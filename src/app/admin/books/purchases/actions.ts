"use server";

/** BK16 (D-34 / D-49): freight-in and retrying a refused manifest bill. Owner-only, audited. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/atm/atm-core";
import { draftFreightBill, retryManifestBill } from "@/lib/accounting/purchase-books-service";

const BASE = "/admin/books/purchases";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
function back(ok: boolean, message: string): never {
  redirect(`${BASE}?${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function draftFreightAction(fd: FormData) {
  const session = await requireBooksAccess();
  const input = {
    reference: str(fd, "reference"),
    carrier: str(fd, "carrier"),
    billDate: str(fd, "bill_date"),
    amountCents: dollarsToCents(str(fd, "amount")) ?? -1,
    paidFrom: str(fd, "paid_from") === "bank" ? ("bank" as const) : ("ap" as const),
  };
  const r = await draftFreightBill(input);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.freight.draft", entityType: "gl_journals", entityId: `freight:${input.reference}`, after: { ok: r.ok, message: r.message, ...input } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}

export async function retryBillAction(fd: FormData) {
  const session = await requireBooksAccess();
  const manifestId = str(fd, "manifest_id");
  const r = await retryManifestBill(manifestId);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.bill.retry", entityType: "inbound_manifests", entityId: manifestId, after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}
