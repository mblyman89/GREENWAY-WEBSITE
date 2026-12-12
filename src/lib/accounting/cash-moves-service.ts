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
import { planAtmVaultLoad, tillOpenSourceRef } from "@/lib/accounting/cash-moves-core";
import { getRegister, getSession } from "@/lib/registers/store";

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
