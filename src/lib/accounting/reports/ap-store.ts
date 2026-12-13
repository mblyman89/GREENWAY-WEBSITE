/**
 * src/lib/accounting/reports/ap-store.ts   (PR-6 — bible 16 §16.6)
 *
 * ONE read: every posted line on Accounts Payable (30000) up to the as-of date,
 * through the same paged `gl_general_ledger` read every report uses (posted +
 * reversed, never drafts). Read-only.
 */
import "server-only";

import { getGeneralLedgerToDate } from "@/lib/accounting/ledger-store";
import type { GlRefusal } from "@/lib/accounting/gl-refusal-core";
import { AP_ACCOUNT, type ApLine } from "./ap-core";

export type ApSource = { ok: true; lines: ApLine[] } | { ok: false; refusal: GlRefusal };

export async function loadApLines(entityCode: string, asOf: string): Promise<ApSource> {
  const ledger = await getGeneralLedgerToDate(entityCode, AP_ACCOUNT, asOf);
  if (!ledger.ok) return { ok: false, refusal: ledger.refusal };
  return {
    ok: true,
    lines: ledger.data
      .filter((r) => r.account_code === AP_ACCOUNT)
      .map((r) => ({
        journal_date: String(r.journal_date).slice(0, 10),
        journal_no: Number(r.journal_no),
        source_ref: r.source_ref,
        memo: r.memo,
        description: r.description,
        debit_cents: Number(r.debit_cents),
        credit_cents: Number(r.credit_cents),
      })),
  };
}
