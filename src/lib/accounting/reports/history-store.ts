/**
 * src/lib/accounting/reports/history-store.ts   (PR-8 — bible 16 §16.6)
 *
 * Reads for Purchase History, Vendor Ledger, Payment History and the Journal.
 * Ledger lines come from the same paged `gl_general_ledger` read every report
 * uses (posted + reversed, never drafts). Payment History also reads, for the
 * payments in the period only:
 *   - vendor_manifest_payments: how each vendor payment was made and its check
 *     / confirmation number (the vendor-pay:<id> ref names the row)
 *   - plaid_transactions: which journals the bank has already shown (matched)
 * Both are optional: if either read fails the report still shows, without
 * check numbers or cleared dates, and says so. Read-only.
 */
import "server-only";

import { getGeneralLedger } from "@/lib/accounting/ledger-store";
import type { GlRefusal } from "@/lib/accounting/gl-refusal-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { mustRead } from "@/lib/supabase/must-read";
import type { HistLine, PaymentFacts } from "./history-core";

export type HistSource = { ok: true; lines: HistLine[] } | { ok: false; refusal: GlRefusal };

/** Every posted line in the period (all accounts, or one). */
export async function loadHistoryLines(entityCode: string, from: string | null, to: string, accountCode?: string | null): Promise<HistSource> {
  const ledger = await getGeneralLedger(entityCode, accountCode ?? null, from, to);
  if (!ledger.ok) return { ok: false, refusal: ledger.refusal };
  return {
    ok: true,
    lines: ledger.data.map((r) => ({
      journal_date: String(r.journal_date).slice(0, 10),
      journal_no: Number(r.journal_no),
      journal_status: String(r.journal_status ?? "posted"),
      source_kind: r.source_kind,
      source_ref: r.source_ref,
      memo: r.memo,
      description: r.description,
      account_code: r.account_code,
      account_name: r.account_name,
      debit_cents: Number(r.debit_cents),
      credit_cents: Number(r.credit_cents),
    })),
  };
}

const CHUNK = 200;

/** Entry id -> entry number, for these numbers in this company. Throws when it cannot read. */
export async function journalIdsByNo(admin: ReturnType<typeof createSupabaseAdminClient>, entityCode: string, nos: readonly number[]): Promise<Map<string, number>> {
  const ent = mustRead("the company", await admin.from("gl_entities").select("id").eq("code", entityCode).maybeSingle());
  if (!ent) throw new Error(`There is no company called ${entityCode}.`);
  const out = new Map<string, number>();
  for (let i = 0; i < nos.length; i += CHUNK) {
    const rows = mustRead("the entry numbers", await admin.from("gl_journals").select("id, journal_no").eq("entity_id", ent.id).in("journal_no", nos.slice(i, i + CHUNK)));
    for (const j of rows ?? []) out.set(String(j.id), Number(j.journal_no));
  }
  return out;
}

/** Check numbers and cleared dates for the payments in these lines. null = could not be read. */
export async function loadPaymentFacts(entityCode: string, lines: readonly HistLine[]): Promise<PaymentFacts | null> {
  try {
    const admin = createSupabaseAdminClient();
    const payIds = [...new Set(lines.map((l) => l.source_ref ?? "").filter((r) => r.startsWith("vendor-pay:")).map((r) => r.slice("vendor-pay:".length)))];
    const refs: PaymentFacts["refs"] = {};
    for (let i = 0; i < payIds.length; i += CHUNK) {
      const { data, error } = await admin.from("vendor_manifest_payments").select("id, payment_method, reference").in("id", payIds.slice(i, i + CHUNK));
      if (error) return null;
      for (const r of data ?? []) refs[`vendor-pay:${r.id}`] = { method: String(r.payment_method ?? "ach"), reference: r.reference ? String(r.reference) : null };
    }

    // Which journals has the bank shown? plaid_transactions.gl_journal_id → gl_journals.journal_no
    const nos = [...new Set(lines.map((l) => l.journal_no))];
    const cleared: PaymentFacts["cleared"] = {};
    if (nos.length) {
      const idByNo = await journalIdsByNo(admin, entityCode, nos);
      const ids = [...idByNo.keys()];
      for (let i = 0; i < ids.length; i += CHUNK) {
        const { data, error } = await admin.from("plaid_transactions").select("gl_journal_id, date").in("gl_journal_id", ids.slice(i, i + CHUNK));
        if (error) return null;
        for (const t of data ?? []) {
          const no = idByNo.get(String(t.gl_journal_id));
          if (no !== undefined) cleared[no] = String(t.date).slice(0, 10);
        }
      }
    }
    return { refs, cleared };
  } catch {
    return null;
  }
}
