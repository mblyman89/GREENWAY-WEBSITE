import "server-only";

/** Sends an entry through the right bank: one journal, or a linked pair (GW-096, GW-128). */

import { submitIntercompanyPair, submitJournal } from "@/lib/accounting/posting-service";
import type { EntityCode } from "@/lib/accounting/posting-core";
import { bankAccountFor, needsPayer, splitForPayer, type RelatedLine, type RelatedPair } from "@/lib/accounting/related-company-core";

type Client = Parameters<typeof submitJournal>[1];
type Half = { outcome?: string; status?: string; journal_id?: string } | null;

export async function submitRelatedPair(pair: RelatedPair, client?: Client) {
  const r = await submitIntercompanyPair(
    {
      ref: pair.ref,
      journalDate: pair.journalDate,
      memo: pair.memo,
      entityA: pair.payer.entity,
      linesA: [...pair.payer.lines],
      sourceRefA: pair.payer.sourceRef,
      entityB: pair.owner.entity,
      linesB: [...pair.owner.lines],
      sourceRefB: pair.owner.sourceRef,
      assumptionNote: pair.assumptionNote,
    },
    client,
  );
  if (!r.ok) return { ok: false as const, code: r.code, message: r.message };
  const half = ((r.data ?? {}) as { half_a?: Half }).half_a ?? null;
  return { ok: true as const, duplicate: half?.outcome === "duplicate", status: half?.status ?? "draft", journalId: half?.journal_id ?? null };
}

export type CompanyPlan = {
  readonly entityCode: EntityCode;
  readonly journalDate: string;
  readonly sourceKind: "purchase" | "depreciation" | "loan";
  readonly sourceRef: string;
  readonly memo: string;
  readonly lines: readonly RelatedLine[];
};

/** Loans and fixed assets: always a draft. */
export async function submitCompanyPlan(plan: CompanyPlan): Promise<{ ok: boolean; message: string }> {
  const bank = bankAccountFor(plan.entityCode);
  if (needsPayer(plan.entityCode) && plan.lines.some((l) => l.accountCode === bank)) {
    const split = splitForPayer({ key: plan.sourceRef, journalDate: plan.journalDate, memo: plan.memo, owner: plan.entityCode, lines: plan.lines, moneyAccount: bank });
    if (!split.ok) return split;
    const r = await submitRelatedPair(split.pair);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: `${plan.memo}: ${r.duplicate ? "already in the books" : "drafted in both companies, because the store's bank was used"}.` };
  }
  const r = await submitJournal({ ...plan, lines: plan.lines.map((l) => ({ ...l })) });
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: `${plan.memo}: ${r.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
}
