/**
 * src/lib/accounting/reports/pl-columns-store.ts   (P5 — bible 16 §16.6)
 *
 * ONE read for the column P&L reports: posted ledger lines in a date window
 * (the same `gl_general_ledger` read — posted + reversed, never drafts — now
 * paged past the 1,000-row cap) plus the chart's type and cost class.
 * Read-only. Never writes.
 */
import "server-only";

import { getGeneralLedger, listAccounts } from "@/lib/accounting/ledger-store";
import type { GlRefusal } from "@/lib/accounting/gl-refusal-core";
import type { PlAccountFact, PlLedgerLine } from "./pl-columns-core";

export type PlSource =
  | { ok: true; lines: PlLedgerLine[]; accounts: PlAccountFact[] }
  | { ok: false; refusal: GlRefusal };

export async function loadPlSource(entityCode: string, from: string, to: string): Promise<PlSource> {
  const [ledger, accounts] = await Promise.all([
    getGeneralLedger(entityCode, null, from, to),
    listAccounts(entityCode, true),
  ]);
  if (!ledger.ok) return { ok: false, refusal: ledger.refusal };
  if (!accounts.ok) return { ok: false, refusal: accounts.refusal };
  return {
    ok: true,
    lines: ledger.data.map((r) => ({
      journal_date: String(r.journal_date).slice(0, 10),
      account_code: r.account_code,
      debit_cents: Number(r.debit_cents),
      credit_cents: Number(r.credit_cents),
      cost_class: r.cost_class ?? null,
    })),
    accounts: accounts.data.map((a) => ({
      code: a.code,
      name: a.name,
      type: a.account_type,
      costClass: a.cost_class,
    })),
  };
}
