import "server-only";

/**
 * src/lib/accounting/period-service.ts   (BK7, bible G-01 / G-02)
 *
 * The two undo/lock doors the database has had since 0172 and nothing called:
 *
 *   reverseJournal -> gl_reverse_journal: a mirror-image DRAFT of a posted
 *     entry, written reason required. The draft is then posted from Waiting to
 *     Post like any other (a reversal never needs approval, 0174).
 *   closePeriod / reopenPeriod -> gl_close_period / gl_reopen_period: closing
 *     refuses while drafts remain in the month; reopening needs a reason.
 *
 * Owner-only (requireBooksAccess at the action) and through the SESSION client
 * so RLS and the functions' own checks apply. Errors are returned as sentences.
 */

import { createBooksClient } from "@/lib/supabase/books-client";

export type PeriodRow = {
  id: string;
  entityCode: string;
  fiscalYear: number;
  periodNo: number;
  startDate: string;
  endDate: string;
  status: string;
  closeNote: string | null;
  drafts: number;
};

export type DoorResult = { ok: true; message: string; id?: string | null } | { ok: false; message: string };

function msg(e: { message?: string } | null | undefined): string {
  const raw = e?.message ?? "unknown error";
  // Strip the GL_CODE: prefix for the owner; keep the sentence.
  return raw.replace(/^GL_[A-Z_]+:\s*/, "");
}

/** Periods for one fiscal year across all entities, with draft counts. */
export async function listPeriods(fiscalYear: number): Promise<{ ok: true; rows: PeriodRow[] } | { ok: false; message: string }> {
  const db = await createBooksClient();
  const { data, error } = await db
    .from("gl_periods")
    .select("id, fiscal_year, period_no, start_date, end_date, status, close_note, entity_id")
    .eq("fiscal_year", fiscalYear)
    .order("period_no");
  if (error) return { ok: false, message: msg(error) };
  // Paged (1000/page) so the PostgREST row cap can never undercount drafts.
  const drafts: Array<{ entity_id: string; journal_date: string }> = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error: dErr } = await db
      .from("gl_journals")
      .select("entity_id, journal_date")
      .eq("status", "draft")
      .gte("journal_date", `${fiscalYear}-01-01`)
      .lte("journal_date", `${fiscalYear}-12-31`)
      .order("id")
      .range(from, from + 999);
    if (dErr) return { ok: false, message: msg(dErr) };
    drafts.push(...((page ?? []) as Array<{ entity_id: string; journal_date: string }>));
    if (!page || page.length < 1000) break;
  }
  const { data: ents, error: eErr } = await db.from("gl_entities").select("id, code");
  if (eErr) return { ok: false, message: msg(eErr) };
  const codeOf = new Map(((ents ?? []) as Array<{ id: string; code: string }>).map((x) => [x.id, x.code]));
  const rows = ((data ?? []) as Array<{
    id: string; fiscal_year: number; period_no: number; start_date: string; end_date: string;
    status: string; close_note: string | null; entity_id: string;
  }>).map((p) => ({
    id: p.id,
    entityCode: codeOf.get(p.entity_id) ?? "?",
    fiscalYear: p.fiscal_year,
    periodNo: p.period_no,
    startDate: p.start_date,
    endDate: p.end_date,
    status: p.status,
    closeNote: p.close_note,
    drafts: drafts.filter(
      (d) => d.entity_id === p.entity_id && d.journal_date >= p.start_date && d.journal_date <= p.end_date,
    ).length,
  }));
  return { ok: true, rows };
}

export async function closePeriod(periodId: string, note: string | null): Promise<DoorResult> {
  const db = await createBooksClient();
  const { error } = await db.rpc("gl_close_period", { p_period_id: periodId, p_note: note });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Period closed. Nothing can be posted into it until it is reopened." };
}

export async function reopenPeriod(periodId: string, reason: string): Promise<DoorResult> {
  if (reason.trim().length < 3) return { ok: false, message: "A written reason is required to reopen a closed period." };
  const db = await createBooksClient();
  const { error } = await db.rpc("gl_reopen_period", { p_period_id: periodId, p_reason: reason.trim() });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Period reopened. The reason is kept with the period." };
}

/** Lock a closed month after its tax return is filed. There is no way back (GW-119). */
export async function lockPeriod(periodId: string, filed: string, confirm: string): Promise<DoorResult> {
  if (confirm.trim().toUpperCase() !== "LOCK") return { ok: false, message: "Type LOCK to confirm. A locked month can never be reopened." };
  if (filed.trim().length < 3) return { ok: false, message: "Say which return was filed on this month." };
  const db = await createBooksClient();
  const { error } = await db.rpc("gl_lock_period", { p_period_id: periodId, p_note: filed.trim() });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Month locked for good. Corrections now go in the current month." };
}

/** Reverse a POSTED journal by its number. Creates a draft mirror. */
export async function reverseJournal(entityCode: string, journalNo: number, reason: string, date: string | null): Promise<DoorResult> {
  if (!Number.isInteger(journalNo) || journalNo <= 0) return { ok: false, message: "Enter the journal number to reverse." };
  if (reason.trim().length < 3) return { ok: false, message: "A written reason is required to reverse a posted entry." };
  const db = await createBooksClient();
  // Journal numbers are gapless PER set of books (unique entity_id, journal_no).
  const { data: e, error: eErr } = await db.from("gl_entities").select("id").eq("code", entityCode).maybeSingle();
  if (eErr) return { ok: false, message: msg(eErr) };
  if (!e) return { ok: false, message: "Choose which set of books the journal is in." };
  const { data: j, error: jErr } = await db
    .from("gl_journals")
    .select("id")
    .eq("entity_id", (e as { id: string }).id)
    .eq("journal_no", journalNo)
    .maybeSingle();
  if (jErr) return { ok: false, message: msg(jErr) };
  if (!j) return { ok: false, message: `There is no posted journal #${journalNo} in those books.` };
  const { data, error } = await db.rpc("gl_reverse_journal", {
    p_journal_id: (j as { id: string }).id,
    p_reason: reason.trim(),
    p_date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
  });
  if (error) return { ok: false, message: msg(error) };
  return {
    ok: true,
    id: (data as string | null) ?? null,
    message: `A reversing draft for journal #${journalNo} was created. Post it from Waiting to Post to complete the undo.`,
  };
}
