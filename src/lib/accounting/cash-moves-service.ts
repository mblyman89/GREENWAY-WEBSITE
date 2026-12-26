import "server-only";

/**
 * src/lib/accounting/cash-moves-service.ts   (BK12, bible D-39 / D-40)
 *
 *   draftTillOpen   -> a drawer session whose float came OUT of the vault:
 *                      buildTillOpenJournal (Dr 10110 / Cr 10100), sourceRef
 *                      till-open:<session id>. The owner says "from vault";
 *                      openDrawer never recorded it, so it is never guessed.
 *   draftAtmLoad    -> planAtmVaultLoad, submitted as an intercompany pair.
 *
 * Drafts only (rule 3). Re-pressing either button records the money once.
 */

import { submitIntercompanyPair, submitJournal } from "@/lib/accounting/posting-service";
import { buildTillOpenJournal } from "@/lib/accounting/register-cash-journal-core";
import { atmLoadsToDraft, planAtmVaultLoad, tillOpenSourceRef, type AtmLoadRow } from "@/lib/accounting/cash-moves-core";
import { booksStartDay } from "@/lib/accounting/books-start";
import { getRegister, getSession } from "@/lib/registers/store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";

export type CashMoveResult = { ok: boolean; message: string };

export async function draftTillOpen(sessionId: string): Promise<CashMoveResult> {
  const session = sessionId ? await getSession(sessionId) : null;
  if (!session) return { ok: false, message: "That drawer session could not be read; nothing was drafted." };
  if (session.opening_count_minor === null) return { ok: false, message: "That drawer has no opening count; nothing was drafted." };
  const register = await getRegister(session.register_id);
  const built = buildTillOpenJournal({
    journalDate: session.business_day,
    registerName: register?.name ?? "Register",
    floatMinor: session.opening_count_minor,
    fromVault: true,
    sourceRef: tillOpenSourceRef(session.id),
  });
  if (built.kind !== "journal") return { ok: built.kind === "no_entry", message: built.explanation };
  const j = built.journal;
  const r = await submitJournal({
    entityCode: j.entityCode,
    journalDate: j.journalDate,
    sourceKind: j.sourceKind,
    sourceRef: j.sourceRef ?? null,
    memo: j.memo,
    lines: j.lines.map((l) => ({ accountCode: l.accountCode, amountCents: l.amountCents, description: l.description ?? undefined, costClass: "none" })),
  });
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: `${j.memo}: ${r.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
}

export async function draftAtmLoad(input: { loadDate: string; amountCents: number; occurrence?: number }): Promise<CashMoveResult> {
  const planned = planAtmVaultLoad(input);
  if (!planned.ok) return { ok: false, message: planned.message };
  const p = planned.plan;
  const r = await submitIntercompanyPair({
    ref: p.ref,
    journalDate: p.journalDate,
    memo: p.memo,
    entityA: "greenway",
    linesA: p.greenway.lines.map((l) => ({ ...l, costClass: "none" })),
    sourceRefA: p.greenway.sourceRef,
    entityB: "atm",
    linesB: p.atm.lines.map((l) => ({ ...l, costClass: "none" })),
    sourceRefB: p.atm.sourceRef,
    assumptionNote: p.assumptionNote,
  });
  return { ok: r.ok, message: r.ok ? `${p.memo}: ${r.message}` : r.message };
}

export type AtmLoadsDrafted = { drafted: number; refused: number; note: string | null };

/**
 * Draft the store -> ATM entry for every load the machine reported since the
 * cut-over that the books do not have yet (GW-079). Drafts only: the owner
 * approves them on Waiting to Post. Runs after the morning ATM sync.
 */
export async function draftMissingAtmLoads(sinceDay?: string): Promise<AtmLoadsDrafted> {
  const db = createSupabaseAdminClient();
  const since = sinceDay ?? (await booksStartDay(db));
  const loads = await pagedAllChecked<AtmLoadRow>(async (from, to) => {
    const r = await db.from("atm_cash_loads").select("id, load_date, loaded_at, cash_load_cents").gte("load_date", since).order("id").range(from, to);
    return { rows: (r.data ?? []) as AtmLoadRow[], ok: !r.error };
  });
  const have = await pagedAllChecked<{ source_ref: string }>(async (from, to) => {
    const r = await db.from("gl_journals").select("source_ref").like("source_ref", "atm-load:%").order("id").range(from, to);
    return { rows: (r.data ?? []) as { source_ref: string }[], ok: !r.error };
  });
  if (!loads.verdict.complete || !have.verdict.complete) {
    return { drafted: 0, refused: 0, note: "The ATM loads or their entries could not be read, so none were drafted." };
  }
  const todo = atmLoadsToDraft(loads.rows, new Set(have.rows.map((r) => r.source_ref)));
  let drafted = 0;
  const refusals: string[] = [];
  for (const l of todo) {
    const r = await draftAtmLoad(l);
    if (r.ok) drafted++;
    else refusals.push(`${l.loadDate}: ${r.message}`);
  }
  return { drafted, refused: refusals.length, note: refusals[0] ?? null };
}
