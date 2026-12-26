import "server-only";

/**
 * src/lib/accounting/bank-match-service.ts   (BK9, bible C-04)
 *
 * The "married" layer: ties a Plaid bank line to the posted journal that
 * explains it, through gl_post_bank_match (owner, security definer). That
 * function does every check -- pending/removed rows, cutover, one live match
 * per line and per journal, a cash line on the entry, and exact amount + sign
 * agreement. Nothing here can make a mismatch match.
 *
 *   matchBankLine    -> one manual match (transaction id + entity + journal #).
 *   autoMatchPosted  -> DETERMINISTIC only: journals our own bank doors wrote
 *                       carry the Plaid transaction id in source_ref
 *                       (`<txn>`, `card-payment:<txn>`, `deposit-clear:<txn>`,
 *                       `payroll-payment:<kind>:<target>:<txn>`).
 *                       BA-6: plus ATM settled days and ATM sweep halves,
 *                       paired by the exact rules in bank-auto-match-core
 *                       (exact amount + sign, terminal / destination named in
 *                       the bank text, short date window, one line each).
 *                       No fuzzy matching (rule 3: machine guesses stay drafts).
 *   unmatchBankLine  -> gl_unmatch_bank_row with a reason.
 */

import { mustRead, orRefuse } from "@/lib/supabase/must-read";
import { createBooksClient } from "@/lib/supabase/books-client";
import { BANK_PAIR_PAYER_LIKE, bankPairTransaction } from "@/lib/accounting/related-company-core";
import { checkRefTransaction } from "@/lib/accounting/vendor-check-core";
import { parsePaymentRef } from "@/lib/payroll/payroll-payee-core";
import { pairAtmSettlements, pairSweeps, type AtmSettleEntry, type AutoBankLine, type AutoPair, type ExplainedLine, type SweepEntry } from "@/lib/accounting/bank-auto-match-core";

type BooksDb = Awaited<ReturnType<typeof createBooksClient>>;

export type MatchResult = { ok: true; message: string } | { ok: false; message: string };

export const BANK_EVENT_KINDS = [
  "deposit_of_sales",
  "vendor_payment",
  "payroll_funding",
  "loan_payment",
  "own_transfer",
  "owner_draw",
  "owner_contribution",
  "bank_fee",
  "interest_income",
  "tax_payment",
  "atm_vault",
] as const;

function msg(e: { message?: string } | null | undefined): string {
  return (e?.message ?? "unknown error").replace(/^GL_[A-Z_]+:\s*/, "");
}

/** Which event a deterministic source ref represents. Pure; exported for tests. */
export function eventKindForSourceRef(ref: string): { txn: string; kind: (typeof BANK_EVENT_KINDS)[number] } | null {
  if (ref.startsWith("deposit-clear:")) return { txn: ref.slice(14), kind: "deposit_of_sales" };
  if (ref.startsWith("card-payment:")) return { txn: ref.slice(13), kind: "vendor_payment" };
  // Cash taken out of the bank into the store's own safe (owner Q3, BA-5):
  // money moving between two of the store's own cash homes, not a payment.
  if (ref.startsWith("cash-withdrawal:")) return { txn: ref.slice(16), kind: "own_transfer" };
  const check = checkRefTransaction(ref);
  if (check) return { txn: check, kind: "vendor_payment" };
  const paidFor = bankPairTransaction(ref);
  if (paidFor) return { txn: paidFor, kind: "vendor_payment" };
  const pay = parsePaymentRef(ref);
  if (pay) return { txn: pay.transactionId, kind: pay.kind === "net_pay" ? "payroll_funding" : pay.kind === "owner_tax" ? "owner_draw" : "tax_payment" };
  if (ref.includes(":") || ref.includes("#") || ref.trim() === "") return null;
  return { txn: ref, kind: "vendor_payment" };
}

export async function matchBankLine(
  transactionId: string,
  entityCode: string,
  journalNo: number,
  eventKind: string,
): Promise<MatchResult> {
  return orRefuse(() => matchOneLine(transactionId, entityCode, journalNo, eventKind));
}

async function matchOneLine(transactionId: string, entityCode: string, journalNo: number, eventKind: string): Promise<MatchResult> {
  if (!(BANK_EVENT_KINDS as readonly string[]).includes(eventKind)) {
    return { ok: false, message: "Pick what kind of bank event this is." };
  }
  const db = await createBooksClient();
  const ent = mustRead("the set of books", await db.from("gl_entities").select("id").eq("code", entityCode).maybeSingle());
  const entityId = (ent as { id: string } | null)?.id;
  if (!entityId) return { ok: false, message: `There is no set of books called ${entityCode}.` };
  const j = mustRead("the journals", await db
    .from("gl_journals")
    .select("id")
    .eq("entity_id", entityId)
    .eq("journal_no", journalNo)
    .maybeSingle());
  const journalId = (j as { id: string } | null)?.id;
  if (!journalId) return { ok: false, message: `No journal #${journalNo} in ${entityCode}.` };
  const { error } = await db.rpc("gl_post_bank_match", {
    p_transaction_id: transactionId.trim(),
    p_journal_id: journalId,
    p_event_kind: eventKind,
    p_confidence_milli_pct: 100000,
    p_match_method: "manual",
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: `Bank line matched to ${entityCode} #${journalNo}.` };
}

/** Match every posted bank-door journal whose source ref names its Plaid line. */
export async function autoMatchPosted(): Promise<MatchResult & { matched?: number; refused?: number; explained?: number }> {
  const db = await createBooksClient();
  const liveByJournal = new Map<string, string>();
  const liveTxns = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data: live, error: mErr } = await db
      .from("gl_bank_matches")
      .select("journal_id, transaction_id")
      .is("superseded_at", null)
      .order("id")
      .range(from, from + 999);
    if (mErr) return { ok: false, message: msg(mErr) };
    for (const r of (live ?? []) as Array<{ journal_id: string; transaction_id: string }>) {
      liveByJournal.set(r.journal_id, r.transaction_id);
      liveTxns.add(r.transaction_id);
    }
    if (!live || live.length < 1000) break;
  }
  const candidates: Array<{ id: string; source_ref: string }> = [];
  // GW-096: a bill the store paid for another company is an intercompany entry.
  for (const kind of ["bank", "intercompany"] as const) {
    for (let from = 0; ; from += 1000) {
      let q = db.from("gl_journals").select("id, source_ref").eq("source_kind", kind).eq("status", "posted");
      if (kind === "intercompany") q = q.like("source_ref", BANK_PAIR_PAYER_LIKE);
      const { data, error } = await q.order("id").range(from, from + 999);
      if (error) return { ok: false, message: msg(error) };
      candidates.push(...((data ?? []) as Array<{ id: string; source_ref: string }>));
      if (!data || data.length < 1000) break;
    }
  }
  let matched = 0;
  let refused = 0;
  const post = async (txn: string, journalId: string, kind: string) => {
    const { error } = await db.rpc("gl_post_bank_match", {
      p_transaction_id: txn,
      p_journal_id: journalId,
      p_event_kind: kind,
      p_confidence_milli_pct: 100000,
      p_match_method: "auto",
    });
    if (error) refused += 1;
    else {
      matched += 1;
      liveByJournal.set(journalId, txn);
      liveTxns.add(txn);
    }
  };
  // 1. Refs that carry the Plaid transaction id (our own bank doors).
  for (const c of candidates) {
    if (liveByJournal.has(c.id)) continue;
    const k = eventKindForSourceRef(c.source_ref ?? "");
    if (!k) continue;
    await post(k.txn, c.id, k.kind);
  }
  // 2. BA-6: ATM settled days and ATM sweep halves (exact-rule pairing),
  //    planned against the live state AFTER step 1.
  const plan = await planAtmPairing(db);
  if (!plan.ok) return { ok: false, message: plan.message };
  const explained = plan.explained.length;
  for (const p of plan.pairs) await post(p.transactionId, p.journalId, p.eventKind);
  return {
    ok: true,
    matched,
    refused,
    explained,
    message:
      `Matched ${matched} bank line(s) to their entries` +
      (refused ? `; ${refused} refused by the database (amount, sign, pending or already matched)` : "") +
      (explained ? `; ${explained} ATM dispensed-cash line(s) are explained by their settled day's entry` : "") +
      ".",
  };
}

/**
 * BA-6. Plan the ATM pairing from the live database: posted ATM settled days
 * and ATM sweep halves, their 10300 lines, the ATM + main bank lines, and the
 * live matches. Pure decisions live in bank-auto-match-core. Read-only; also
 * used by Books Health so a dispensed-cash line explained by its settled day
 * is not reported as missing.
 */
export async function planAtmPairing(
  db: BooksDb,
): Promise<{ ok: true; pairs: AutoPair[]; explained: ExplainedLine[] } | { ok: false; message: string }> {
  const liveByJournal = new Map<string, string>();
  const liveTxns = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("gl_bank_matches")
      .select("journal_id, transaction_id")
      .is("superseded_at", null)
      .order("id")
      .range(from, from + 999);
    if (error) return { ok: false, message: msg(error) };
    for (const r of (data ?? []) as Array<{ journal_id: string; transaction_id: string }>) {
      liveByJournal.set(r.journal_id, r.transaction_id);
      liveTxns.add(r.transaction_id);
    }
    if (!data || data.length < 1000) break;
  }
  const settle: Array<{ id: string; source_ref: string; journal_date: string }> = [];
  const sweeps: Array<{ id: string; source_ref: string; journal_date: string }> = [];
  for (const [prefix, into] of [["atm-settle:%", settle], ["atm-sweep:%", sweeps]] as const) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("gl_journals")
        .select("id, source_ref, journal_date")
        .eq("status", "posted")
        .like("source_ref", prefix)
        .order("id")
        .range(from, from + 999);
      if (error) return { ok: false, message: msg(error) };
      into.push(...((data ?? []) as Array<{ id: string; source_ref: string; journal_date: string }>));
      if (!data || data.length < 1000) break;
    }
  }
  if (settle.length + sweeps.length === 0) return { ok: true, pairs: [], explained: [] };
  const cash = new Map<string, number[]>();
  const ids = settle.map((c) => c.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("gl_journal_lines")
      .select("journal_id, amount_cents, gl_accounts!inner(code)")
      .in("journal_id", ids.slice(i, i + 200))
      .eq("gl_accounts.code", "10300");
    if (error) return { ok: false, message: msg(error) };
    for (const r of (data ?? []) as unknown as Array<{ journal_id: string; amount_cents: number | string }>) {
      const list = cash.get(r.journal_id) ?? [];
      list.push(Number(r.amount_cents));
      cash.set(r.journal_id, list);
    }
  }
  const { data: accts, error: aErr } = await db.from("plaid_accounts").select("account_id, role").in("role", ["atm", "main"]);
  if (aErr) return { ok: false, message: msg(aErr) };
  const roleOf = new Map(((accts ?? []) as Array<{ account_id: string; role: string }>).map((a) => [a.account_id, a.role]));
  const since = [...settle, ...sweeps].map((c) => c.journal_date).sort()[0] ?? "2026-01-01";
  const lines: AutoBankLine[] = [];
  const acctIds = [...roleOf.keys()];
  if (acctIds.length > 0) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("plaid_transactions")
        .select("transaction_id, account_id, date, amount_cents, name, gl_match_id")
        .in("account_id", acctIds)
        .eq("pending", false)
        .eq("removed", false)
        .gte("date", since)
        .order("transaction_id")
        .range(from, from + 999);
      if (error) return { ok: false, message: msg(error) };
      for (const t of (data ?? []) as Array<{ transaction_id: string; account_id: string; date: string; amount_cents: number | string; name: string | null; gl_match_id: string | null }>) {
        lines.push({
          transactionId: t.transaction_id,
          role: roleOf.get(t.account_id) ?? "",
          date: t.date,
          amountCents: Number(t.amount_cents),
          name: t.name ?? "",
          matched: t.gl_match_id !== null || liveTxns.has(t.transaction_id),
        });
      }
      if (!data || data.length < 1000) break;
    }
  }
  const settleEntries: AtmSettleEntry[] = settle.map((c) => {
    const legs = cash.get(c.id) ?? [];
    return {
      journalId: c.id,
      journalDate: c.journal_date,
      sourceRef: c.source_ref,
      netCashCents: legs.reduce((s, v) => s + v, 0),
      inLegsCents: legs.filter((v) => v > 0),
      matchedTransactionId: liveByJournal.get(c.id) ?? null,
    };
  });
  const sweepEntries: SweepEntry[] = sweeps.map((c) => ({
    journalId: c.id,
    journalDate: c.journal_date,
    sourceRef: c.source_ref,
    matchedTransactionId: liveByJournal.get(c.id) ?? null,
  }));
  const s = pairAtmSettlements(settleEntries, lines);
  const w = pairSweeps(sweepEntries, lines);
  return { ok: true, pairs: [...s.pairs, ...w], explained: s.explained };
}

export async function unmatchBankLine(transactionId: string, reason: string): Promise<MatchResult> {
  if (reason.trim().length < 3) return { ok: false, message: "Say why the match is being undone." };
  const db = await createBooksClient();
  const { error } = await db.rpc("gl_unmatch_bank_row", {
    p_transaction_id: transactionId.trim(),
    p_reason: reason.trim(),
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Match undone." };
}
