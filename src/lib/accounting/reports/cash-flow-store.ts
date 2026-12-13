/**
 * src/lib/accounting/reports/cash-flow-store.ts   (PR-5 — bible 16 §16.6)
 *
 * ONE read: every posted ledger line up to the end date (cash needs the
 * opening balance, so the read starts at the beginning of the books), plus the
 * chart's account types. Same paged `gl_general_ledger` read as every other
 * report — posted + reversed, never drafts. Read-only.
 */
import "server-only";

import { getGeneralLedgerToDate, listAccounts } from "@/lib/accounting/ledger-store";
import type { GlRefusal } from "@/lib/accounting/gl-refusal-core";
import type { CfAccountFact, CfLine } from "./cash-flow-core";

export type CfSource = { ok: true; lines: CfLine[]; accounts: CfAccountFact[] } | { ok: false; refusal: GlRefusal };

export async function loadCashFlowSource(entityCode: string, to: string): Promise<CfSource> {
  const [ledger, accounts] = await Promise.all([getGeneralLedgerToDate(entityCode, null, to), listAccounts(entityCode, true)]);
  if (!ledger.ok) return { ok: false, refusal: ledger.refusal };
  if (!accounts.ok) return { ok: false, refusal: accounts.refusal };
  return {
    ok: true,
    lines: ledger.data.map((r) => ({
      journal_date: String(r.journal_date).slice(0, 10),
      account_code: r.account_code,
      debit_cents: Number(r.debit_cents),
      credit_cents: Number(r.credit_cents),
    })),
    accounts: accounts.data.map((a) => ({ code: a.code, name: a.name, type: a.account_type })),
  };
}
