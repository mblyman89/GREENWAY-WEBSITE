/**
 * src/lib/accounting/reports/sales-store.ts   (PR-7 — bible 16 §16.6)
 *
 * Reads for the sales, tax and receivables reports. Ledger lines come from the
 * same paged `gl_general_ledger` read as every report (posted + reversed, never
 * drafts). The register's discount facts come from `orders` — only for orders
 * that are already booked, only the two discount columns. Read-only.
 */
import "server-only";

import { getGeneralLedger, getGeneralLedgerToDate } from "@/lib/accounting/ledger-store";
import type { GlRefusal } from "@/lib/accounting/gl-refusal-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { orderIdsIn, type OrderFact, type SalesLedgerLine, type TaxLine } from "./sales-core";

export type SalesSource = { ok: true; lines: SalesLedgerLine[]; orders: OrderFact[]; ordersRead: boolean } | { ok: false; refusal: GlRefusal };
export type BalanceSource = { ok: true; lines: TaxLine[] } | { ok: false; refusal: GlRefusal };

const ORDER_CHUNK = 200;
const ORDER_PARALLEL = 6;

async function readOrderFacts(ids: string[]): Promise<OrderFact[] | null> {
  if (ids.length === 0) return [];
  try {
    const admin = createSupabaseAdminClient();
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += ORDER_CHUNK) chunks.push(ids.slice(i, i + ORDER_CHUNK));
    const out: OrderFact[] = [];
    for (let i = 0; i < chunks.length; i += ORDER_PARALLEL) {
      const batch = await Promise.all(
        chunks.slice(i, i + ORDER_PARALLEL).map((c) => admin.from("orders").select("id, savings_minor_units, loyalty_discount_minor_units").in("id", c)),
      );
      for (const { data, error } of batch) {
        if (error) return null;
        for (const o of data ?? []) {
          out.push({ id: String(o.id), savingsCents: Number(o.savings_minor_units ?? 0), loyaltyCents: Number(o.loyalty_discount_minor_units ?? 0) });
        }
      }
    }
    return out;
  } catch {
    return null;
  }
}

/** Ledger lines in the period + the register's discount facts for the booked orders. */
export async function loadSalesSource(entityCode: string, from: string, to: string): Promise<SalesSource> {
  const ledger = await getGeneralLedger(entityCode, null, from, to);
  if (!ledger.ok) return { ok: false, refusal: ledger.refusal };
  const lines: SalesLedgerLine[] = ledger.data.map((r) => ({
    journal_date: String(r.journal_date).slice(0, 10),
    source_kind: r.source_kind,
    source_ref: r.source_ref,
    account_code: r.account_code,
    account_name: r.account_name,
    debit_cents: Number(r.debit_cents),
    credit_cents: Number(r.credit_cents),
  }));
  const facts = await readOrderFacts(orderIdsIn(lines));
  return { ok: true, lines, orders: facts ?? [], ordersRead: facts !== null };
}

/** Every posted line on the given accounts up to `to` (balances need the start of the books). */
export async function loadBalanceLines(entityCode: string, accounts: readonly string[], to: string): Promise<BalanceSource> {
  const reads = await Promise.all(accounts.map((a) => getGeneralLedgerToDate(entityCode, a, to)));
  const lines: TaxLine[] = [];
  for (const r of reads) {
    if (!r.ok) return { ok: false, refusal: r.refusal };
    for (const l of r.data) {
      lines.push({ journal_date: String(l.journal_date).slice(0, 10), account_code: l.account_code, debit_cents: Number(l.debit_cents), credit_cents: Number(l.credit_cents) });
    }
  }
  return { ok: true, lines };
}
