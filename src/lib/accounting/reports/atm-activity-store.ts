/**
 * src/lib/accounting/reports/atm-activity-store.ts   (ATM-R1)
 *
 * Reads for the ATM Activity report. Scoped by date range (rule 18), paged with
 * a unique order, every error read (rule 15). Read-only: this report never
 * files a day — filing stays on /admin/atm (a person approves each draft).
 *
 *   atm_settlements  settlement_date in range            (PAI, synced daily)
 *   atm_cash_loads   load_date in range                  (PAI, synced daily)
 *   gl_journals      entity atm, source_kind atm, range  (what was filed)
 *   gl_general_ledger via getGeneralLedger(atm, 51000)   (what the books show)
 *   gl_conversion_config.cutover_date                    (Sage era boundary)
 */
import "server-only";

import { getGeneralLedger } from "@/lib/accounting/ledger-store";
import type { GlRefusal } from "@/lib/accounting/gl-refusal-core";
import { ACCOUNT_ATM_SURCHARGE_INCOME } from "@/lib/atm/atm-posting-core";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AtmIncomeLine, AtmJournalFact, AtmLoadFact, AtmSettlementFact } from "./atm-activity-core";

export type AtmActivitySource =
  | {
      ok: true;
      settlements: AtmSettlementFact[];
      loads: AtmLoadFact[];
      journals: AtmJournalFact[];
      incomeLines: AtmIncomeLine[] | null;
      cutover: string | null;
      lastSyncAt: string | null;
    }
  | { ok: false; message: string; refusal?: GlRefusal };

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

function failed(table: string, e: { code?: string; message?: string }): never {
  const why =
    e.code === "42501"
      ? "the server is missing permission on it (a grant migration is needed)"
      : e.code === "42P01" || e.code === "PGRST205"
        ? "the table is missing"
        : e.message || "unknown error";
  throw new Error(`${table} could not be read: ${why}`);
}

export async function loadAtmActivity(from: string, to: string): Promise<AtmActivitySource> {
  try {
    const admin = createSupabaseAdminClient();

    const settlementsP = pagedAll<AtmSettlementFact>(async (a, b) => {
      const { data, error } = await admin
        .from("atm_settlements")
        .select("id, settlement_date, terminal_id, total_trx, withdrawal_trx, terminal_transaction_cents, surcharge_cents")
        .gte("settlement_date", from)
        .lte("settlement_date", to)
        .order("settlement_date", { ascending: true })
        .order("id", { ascending: true })
        .range(a, b);
      if (error) failed("ATM settlements", error);
      return (data ?? []).map((r) => ({
        settlementDate: String(r.settlement_date).slice(0, 10),
        terminalId: String(r.terminal_id ?? ""),
        totalTrx: num(r.total_trx),
        withdrawalTrx: num(r.withdrawal_trx),
        dispensedCents: num(r.terminal_transaction_cents),
        surchargeCents: num(r.surcharge_cents),
      }));
    });

    const loadsP = pagedAll<AtmLoadFact>(async (a, b) => {
      const { data, error } = await admin
        .from("atm_cash_loads")
        .select("id, load_date, cash_load_cents")
        .gte("load_date", from)
        .lte("load_date", to)
        .order("load_date", { ascending: true })
        .order("id", { ascending: true })
        .range(a, b);
      if (error) failed("ATM cash loads", error);
      return (data ?? []).map((r) => ({ loadDate: r.load_date ? String(r.load_date).slice(0, 10) : null, cashLoadCents: Number(r.cash_load_cents) }));
    });

    const entityP = admin.from("gl_entities").select("id").eq("code", "atm").maybeSingle();
    const cutoverP = admin.from("gl_conversion_config").select("cutover_date").eq("id", 1).maybeSingle();
    const connP = admin.from("atm_connection").select("last_sync_at").limit(1).maybeSingle();
    const incomeP = getGeneralLedger("atm", ACCOUNT_ATM_SURCHARGE_INCOME, from, to);

    const [settlements, loads, ent, cut, conn, income] = await Promise.all([settlementsP, loadsP, entityP, cutoverP, connP, incomeP]);
    if (ent.error) failed("Books entities", ent.error);
    if (cut.error) failed("Books cut-over setting", cut.error);
    if (conn.error) failed("ATM connection", conn.error);

    let journals: AtmJournalFact[] = [];
    if (ent.data) {
      const entityId = ent.data.id;
      journals = await pagedAll<AtmJournalFact>(async (a, b) => {
        const { data, error } = await admin
          .from("gl_journals")
          .select("id, source_ref, status, journal_no")
          .eq("entity_id", entityId)
          // ATM-AP: settled days post as 'bank' (ATM-SETTLE); any older drafts were 'atm'.
          .in("source_kind", ["atm", "bank"])
          .like("source_ref", "atm-settle:%")
          .neq("status", "reversed") // GW-109: a reversed day is not booked
          .gte("journal_date", from)
          .lte("journal_date", to)
          .order("id", { ascending: true })
          .range(a, b);
        if (error) failed("ATM journals", error);
        return (data ?? []).map((j) => ({ sourceRef: String(j.source_ref ?? ""), status: String(j.status), journalNo: num(j.journal_no) }));
      });
    }

    return {
      ok: true,
      settlements,
      loads,
      journals,
      incomeLines: income.ok
        ? income.data.map((l) => ({ journal_date: String(l.journal_date).slice(0, 10), debit_cents: Number(l.debit_cents), credit_cents: Number(l.credit_cents) }))
        : null,
      cutover: (cut.data as { cutover_date?: string } | null)?.cutover_date ?? null,
      lastSyncAt: (conn.data as { last_sync_at?: string } | null)?.last_sync_at ?? null,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
