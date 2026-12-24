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
 *                       (`<txn>`, `card-payment:<txn>`, `deposit-clear:<txn>`).
 *                       No fuzzy matching (rule 3: machine guesses stay drafts).
 *   unmatchBankLine  -> gl_unmatch_bank_row with a reason.
 */

import { createBooksClient } from "@/lib/supabase/books-client";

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
  if (ref.includes(":") || ref.includes("#") || ref.trim() === "") return null;
  return { txn: ref, kind: "vendor_payment" };
}

export async function matchBankLine(
  transactionId: string,
  entityCode: string,
  journalNo: number,
  eventKind: string,
): Promise<MatchResult> {
  if (!(BANK_EVENT_KINDS as readonly string[]).includes(eventKind)) {
    return { ok: false, message: "Pick what kind of bank event this is." };
  }
  const db = await createBooksClient();
  const { data: ent } = await db.from("gl_entities").select("id").eq("code", entityCode).maybeSingle();
  const entityId = (ent as { id: string } | null)?.id;
  if (!entityId) return { ok: false, message: `There is no set of books called ${entityCode}.` };
  const { data: j } = await db
    .from("gl_journals")
    .select("id")
    .eq("entity_id", entityId)
    .eq("journal_no", journalNo)
    .maybeSingle();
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
export async function autoMatchPosted(): Promise<MatchResult & { matched?: number; refused?: number }> {
  const db = await createBooksClient();
  const already = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data: live, error: mErr } = await db
      .from("gl_bank_matches")
      .select("journal_id")
      .is("superseded_at", null)
      .order("id")
      .range(from, from + 999);
    if (mErr) return { ok: false, message: msg(mErr) };
    for (const r of (live ?? []) as Array<{ journal_id: string }>) already.add(r.journal_id);
    if (!live || live.length < 1000) break;
  }
  const candidates: Array<{ id: string; source_ref: string }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("gl_journals")
      .select("id, source_ref")
      .eq("source_kind", "bank")
      .eq("status", "posted")
      .order("id")
      .range(from, from + 999);
    if (error) return { ok: false, message: msg(error) };
    candidates.push(...((data ?? []) as Array<{ id: string; source_ref: string }>));
    if (!data || data.length < 1000) break;
  }
  let matched = 0;
  let refused = 0;
  for (const c of candidates) {
    if (already.has(c.id)) continue;
    const k = eventKindForSourceRef(c.source_ref ?? "");
    if (!k) continue;
    const { error } = await db.rpc("gl_post_bank_match", {
      p_transaction_id: k.txn,
      p_journal_id: c.id,
      p_event_kind: k.kind,
      p_confidence_milli_pct: 100000,
      p_match_method: "auto",
    });
    if (error) refused += 1;
    else matched += 1;
  }
  return {
    ok: true,
    matched,
    refused,
    message: `Matched ${matched} bank line(s) to their entries${refused ? `; ${refused} refused by the database (amount, sign, pending or already matched)` : ""}.`,
  };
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
