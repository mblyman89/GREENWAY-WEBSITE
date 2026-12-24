"use server";

/** Repeating entries (GAPS-1). Saves templates; makes DRAFTS through the same door as a hand-typed entry. */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/auth/audit";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { changeBooksSetting, readBooksSetting } from "@/lib/accounting/books-settings-store";
import { submitManualJournal } from "@/lib/accounting/journal-entry-service";
import { pacificToday } from "@/lib/reports/timezone";
import { dateIn, dueRepeats, parseRepeatingEntries, readRepeatForm, repeatRef, type RepeatingEntry } from "@/lib/accounting/repeating-entries-core";

const BASE = "/admin/books/journal";
const WHAT = "your repeating entries";

function back(m: Record<string, string>): never {
  redirect(`${BASE}?${new URLSearchParams({ tab: "repeat", ...m }).toString()}`);
}

function save(byId: string, change: (list: RepeatingEntry[]) => RepeatingEntry[]) {
  return changeBooksSetting({ key: "books_repeating_entries", label: "Repeating journal entries", what: WHAT, byId, parse: parseRepeatingEntries }, change);
}

export async function addRepeatAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const t = (k: string) => String(formData.get(k) ?? "");
  const all = (k: string) => formData.getAll(k).map(String);
  const accounts = all("account"), debits = all("debit"), credits = all("credit"), notes = all("description");
  const read = readRepeatForm(
    { name: t("name"), entityCode: t("entity"), memo: t("memo"), day: t("day"), every: t("every"), start: t("start"), end: t("end"), rows: accounts.map((accountCode, i) => ({ accountCode, debit: debits[i] ?? "", credit: credits[i] ?? "", description: notes[i] ?? "" })) },
    randomUUID().slice(0, 8),
  );
  if (!read.ok) back({ err: read.error });
  const saved = await save(session.userId, (list) => [...list, read.entry]);
  if (!saved.ok) back({ err: saved.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.repeat.add", entityType: "site_settings", entityId: read.entry.id, after: read.entry });
  revalidatePath(BASE);
  back({ ok: `Saved. ${read.entry.name} will wait here when its day comes.` });
}

/** Make this month's draft. The ledger refuses a second one for the same month. */
export async function makeRepeatAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const id = String(formData.get("id") ?? "");
  const month = String(formData.get("month") ?? "");
  const list = await readBooksSetting("books_repeating_entries", WHAT, parseRepeatingEntries);
  if (!list.ok) back({ err: list.error });
  const e = list.value.find((x) => x.id === id);
  if (!e || !dueRepeats([e], pacificToday()).some((d) => d.month === month)) back({ err: "That one is not waiting any more. The list below is up to date." });
  let made: Awaited<ReturnType<typeof submitManualJournal>>;
  try {
    made = await submitManualJournal({ entityCode: e.entityCode, journalDate: dateIn(month, e.day), memo: e.memo, lines: e.lines, acknowledgedCodes: formData.getAll("ack").map(String), sourceRef: repeatRef(id, month) });
  } catch (err) {
    back({ err: `The draft was not made: ${err instanceof Error ? err.message : String(err)}` });
  }
  if (made.code === "ADV_NEEDS_ACK") back({ check: id, month });
  if (!made.ok) back({ err: made.message });
  // The draft exists now. If this mark fails the month stays in the list, and pressing again finds the same draft.
  const saved = await save(session.userId, (l) => l.map((x) => (x.id === id ? { ...x, handled: { ...x.handled, [month]: "made" as const } } : x)));
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.repeat.make", entityType: "gl_journals", entityId: made.journalId, after: { id, month, code: made.code, marked: saved.ok } });
  for (const p of [BASE, "/admin/books/drafts", "/admin/books/ledger", "/admin/books/trial-balance"]) revalidatePath(p);
  back({ ok: `Draft made for ${e.name}. Approve it on Waiting to Post.` });
}

export async function changeRepeatAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const id = String(formData.get("id") ?? "");
  const month = String(formData.get("month") ?? "");
  const what = String(formData.get("what") ?? "");
  const change: ((x: RepeatingEntry) => RepeatingEntry | null) | null =
    what === "skip" && /^\d{4}-\d{2}$/.test(month) ? (x) => ({ ...x, handled: { ...x.handled, [month]: "skipped" } })
    : what === "stop" ? (x) => ({ ...x, active: false })
    : what === "start" ? (x) => ({ ...x, active: true })
    : what === "remove" ? () => null
    : null;
  if (!change) back({ err: "Nothing was changed." });
  const saved = await save(session.userId, (l) => l.flatMap((x) => { const n = x.id === id ? change(x) : x; return n ? [n] : []; }));
  if (!saved.ok) back({ err: saved.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: `books.repeat.${what}`, entityType: "site_settings", entityId: id, after: { month: month || null } });
  revalidatePath(BASE);
  back({ ok: "Done." });
}
