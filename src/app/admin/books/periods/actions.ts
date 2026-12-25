"use server";

/**
 * BK7 (G-01 / G-02): close, reopen and reverse. Owner-only, audited. The
 * database functions do the real checks; these are thin wires.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { closePeriod, lockPeriod, reopenPeriod, reverseJournal } from "@/lib/accounting/period-service";

const BASE = "/admin/books/periods";

function back(year: string, ok: boolean, message: string): never {
  redirect(`${BASE}?year=${encodeURIComponent(year)}&${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function closePeriodAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("period_id") ?? "");
  const year = String(fd.get("year") ?? "");
  const note = String(fd.get("note") ?? "").trim() || null;
  const r = await closePeriod(id, note);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.period.close", entityType: "gl_periods", entityId: id, after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  back(year, r.ok, r.message);
}

export async function reopenPeriodAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("period_id") ?? "");
  const year = String(fd.get("year") ?? "");
  const reason = String(fd.get("reason") ?? "");
  const r = await reopenPeriod(id, reason);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.period.reopen", entityType: "gl_periods", entityId: id, after: { ok: r.ok, reason } });
  revalidatePath(BASE);
  back(year, r.ok, r.message);
}

export async function lockPeriodAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("period_id") ?? "");
  const year = String(fd.get("year") ?? "");
  const filed = String(fd.get("filed") ?? "");
  const r = await lockPeriod(id, filed, String(fd.get("confirm") ?? ""));
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.period.lock", entityType: "gl_periods", entityId: id, after: { ok: r.ok, filed } });
  revalidatePath(BASE);
  back(year, r.ok, r.message);
}

export async function reverseJournalAction(fd: FormData) {
  const session = await requireBooksAccess();
  const year = String(fd.get("year") ?? "");
  const entity = String(fd.get("entity") ?? "");
  const no = Number(fd.get("journal_no"));
  const reason = String(fd.get("reason") ?? "");
  const date = String(fd.get("date") ?? "").trim() || null;
  const r = await reverseJournal(entity, no, reason, date);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.journal.reverse", entityType: "gl_journals", entityId: `${entity}#${no}`, after: { ok: r.ok, reason, date } });
  revalidatePath(BASE);
  revalidatePath("/admin/books/drafts");
  back(year, r.ok, r.message);
}
