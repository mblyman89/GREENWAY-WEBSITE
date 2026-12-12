import "server-only";

/**
 * src/lib/accounting/intercompany-service.ts   (BK11, bible H-03 / D-41)
 *
 * The door for money moving between Michael's entities. The judgment already
 * lives in atm-sweep-core (books-69): a TRANSFER FROM X6228 TO X6048 is an
 * intercompany pair through 36000, a transfer to X3557 is an owner
 * distribution on the ATM books only, anything else is refused and shown.
 * This file only carries a chosen proposal into the ledger:
 *
 *   intercompany -> submitIntercompanyPair (both halves or neither), drafts.
 *   distribution -> submitJournal on the ATM books, sourceKind "atm", draft.
 *
 * Idempotent: the ref uuid and the source refs are derived from the
 * proposal's natural key (date, destination, amount, occurrence), so pressing
 * the button twice records the money once. Nothing here posts (rule 3).
 */

import { submitIntercompanyPair, submitJournal } from "@/lib/accounting/posting-service";
import { listAtmSweepProposals } from "@/lib/atm/store";
import type { SweepProposal } from "@/lib/atm/atm-sweep-core";

export type IcResult = { ok: boolean; message: string };

export async function listTransferProposals(): Promise<readonly SweepProposal[]> {
  return listAtmSweepProposals();
}

export function pickProposal(all: readonly SweepProposal[], naturalKey: string): SweepProposal | null {
  if (!naturalKey) return null;
  return all.find((p) => p.naturalKey === naturalKey && p.refusal === null) ?? null;
}

const toLines = (ls: SweepProposal["linesA"]) =>
  ls.map((l) => ({ accountCode: l.accountCode, amountCents: l.amountCents, description: l.description, costClass: "none" }));

export async function draftTransfer(naturalKey: string): Promise<IcResult> {
  const p = pickProposal(await listTransferProposals(), naturalKey);
  if (!p) return { ok: false, message: "That transfer is no longer in the bank feed or cannot be recorded." };

  if (p.kind === "intercompany" && p.entityB) {
    const r = await submitIntercompanyPair({
      ref: p.ref,
      journalDate: p.journalDate,
      memo: p.memo,
      entityA: p.entityA,
      linesA: toLines(p.linesA),
      sourceRefA: p.sourceRefA,
      entityB: p.entityB,
      linesB: toLines(p.linesB),
      sourceRefB: p.sourceRefB,
      assumptionNote: p.assumptionNote,
    });
    return { ok: r.ok, message: r.ok ? `${p.memo}: ${r.message}` : r.message };
  }

  if (p.kind === "distribution") {
    const r = await submitJournal({
      entityCode: p.entityA,
      journalDate: p.journalDate,
      sourceKind: "atm",
      sourceRef: p.sourceRefA,
      memo: p.memo,
      lines: toLines(p.linesA),
    });
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: `${p.memo}: ${r.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
  }

  return { ok: false, message: "That transfer is not one this door records." };
}
