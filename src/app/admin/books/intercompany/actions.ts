"use server";

/** BK11 (H-03): record an ATM-account transfer as drafts. Owner-only, audited, never posts. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { draftTransfer } from "@/lib/accounting/intercompany-service";

const BASE = "/admin/books/intercompany";

export async function draftTransferAction(fd: FormData) {
  const session = await requireBooksAccess();
  const key = String(fd.get("natural_key") ?? "").trim();
  const r = await draftTransfer(key);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.intercompany.draft", entityType: "gl_journals", entityId: key || "(none)", after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  revalidatePath("/admin/books/drafts");
  redirect(`${BASE}?${r.ok ? "ok" : "error"}=${encodeURIComponent(r.message)}`);
}
