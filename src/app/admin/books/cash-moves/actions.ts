"use server";

/** BK12 (D-39 / D-40): till float from vault, ATM loaded from vault. Owner-only, audited, drafts only. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/atm/atm-core";
import { draftAtmLoad, draftTillOpen } from "@/lib/accounting/cash-moves-service";

const BASE = "/admin/books/cash-moves";

function back(ok: boolean, message: string): never {
  redirect(`${BASE}?${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function draftTillOpenAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("session_id") ?? "").trim();
  const r = await draftTillOpen(id);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.till_open.draft", entityType: "drawer_sessions", entityId: id || "(none)", after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}

export async function draftAtmLoadAction(fd: FormData) {
  const session = await requireBooksAccess();
  const input = {
    loadDate: String(fd.get("load_date") ?? "").trim(),
    amountCents: dollarsToCents(String(fd.get("amount") ?? "")) ?? -1,
    occurrence: Number(fd.get("occurrence") ?? 1) || 1,
  };
  const r = await draftAtmLoad(input);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.atm_load.draft", entityType: "gl_journals", entityId: `atm-load:${input.loadDate}`, after: { ok: r.ok, message: r.message, ...input } });
  revalidatePath(BASE);
  revalidatePath("/admin/books/drafts");
  back(r.ok, r.message);
}
