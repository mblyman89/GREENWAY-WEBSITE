import "server-only";
/**
 * src/lib/accounting/bank-reconcile-service.ts   (GW-039)
 *
 * The door to gl_bank_reconcile, gl_bank_rec_items and
 * gl_sign_off_bank_reconciliation. It uses the signed-in owner's own client, so
 * the database checks for the owner again. Every failed read is an error on
 * screen, never an empty list.
 */
import { createBooksClient } from "@/lib/supabase/books-client";
import { mustRead } from "@/lib/supabase/must-read";
import { pacificToday } from "@/lib/reports/timezone";
import {
  closingCents, periodStartFor, statementAccounts, statementDateProblem,
  type RecItem, type RecRow, type RecWhy, type StatementAccount,
} from "./bank-reconcile-core";

type Db = Awaited<ReturnType<typeof createBooksClient>>;
export type Did = { ok: boolean; message: string };

const say = (e: { message?: string }) => (e.message ?? "unknown error").replace(/^GL_[A-Z_]+:\s*/, "");

type RawRec = {
  id: string; plaid_account_id: string; period_end: string; statement_closing_cents: number | string; ledger_balance_cents: number | string;
  in_bank_not_books_cents: number | string; in_books_not_bank_cents: number | string; difference_cents: number | string;
  unrecorded_item_count: number; signed_off_at: string | null;
};
const REC_COLUMNS = "id, plaid_account_id, period_end, statement_closing_cents, ledger_balance_cents, in_bank_not_books_cents, in_books_not_bank_cents, difference_cents, unrecorded_item_count, signed_off_at";
const toRow = (r: RawRec): RecRow => ({
  id: r.id, accountId: r.plaid_account_id, periodEnd: r.period_end, closingCents: Number(r.statement_closing_cents), ledgerCents: Number(r.ledger_balance_cents),
  inBankCents: Number(r.in_bank_not_books_cents), inBooksCents: Number(r.in_books_not_bank_cents), differenceCents: Number(r.difference_cents),
  unrecorded: r.unrecorded_item_count, signedOffAt: r.signed_off_at,
});

async function readBase(db: Db): Promise<{ accounts: StatementAccount[]; cutover: string }> {
  const accts = mustRead("the bank accounts", await db.from("plaid_accounts").select("account_id, name, custom_name, mask, role, books_entity, active")) as
    { account_id: string; name: string | null; custom_name: string | null; mask: string | null; role: string | null; books_entity: string | null; active: boolean }[] | null;
  const conf = mustRead("the opening date", await db.from("gl_conversion_config").select("cutover_date").eq("id", 1).maybeSingle()) as { cutover_date: string } | null;
  if (!conf) throw new Error("The conversion settings row is missing.");
  return {
    cutover: conf.cutover_date,
    accounts: statementAccounts((accts ?? []).map((a) => ({ accountId: a.account_id, name: a.custom_name ?? a.name ?? "Account", mask: a.mask, role: a.role, booksEntity: a.books_entity, active: a.active }))),
  };
}

export type ReconcileScreen = {
  accounts: StatementAccount[]; cutover: string; history: RecRow[];
  picked: { account: StatementAccount; day: string; problem: string | null; items: RecItem[]; openingPosted: boolean; saved: RecRow | null } | null;
};

export async function loadReconcile(accountId: string | undefined, day: string | undefined): Promise<ReconcileScreen> {
  const db = await createBooksClient();
  const { accounts, cutover } = await readBase(db);
  const history = ((mustRead("the past reconciliations", await db.from("gl_bank_reconciliations").select(REC_COLUMNS).order("period_end", { ascending: false }).order("id").limit(200)) ?? []) as RawRec[]).map(toRow);
  const account = accounts.find((a) => a.accountId === accountId);
  if (!account || !day) return { accounts, cutover, history, picked: null };
  const problem = statementDateProblem(day, cutover, pacificToday());
  if (problem) return { accounts, cutover, history, picked: { account, day, problem, items: [], openingPosted: true, saved: null } };

  const items: RecItem[] = [];
  for (let from = 0; ; from += 1000) {
    const got = (mustRead("the lines that differ", await db.rpc("gl_bank_rec_items", { p_entity_code: account.books, p_plaid_account_id: account.accountId, p_gl_account_code: account.code, p_period_end: day }).range(from, from + 999)) ?? []) as
      { item_id: string; item_date: string; label: string; source_ref: string | null; amount_cents: number | string; why: RecWhy }[];
    items.push(...got.map((r) => ({ itemId: r.item_id, date: r.item_date, label: r.label, sourceRef: r.source_ref, cents: Number(r.amount_cents), why: r.why })));
    if (got.length < 1000) break;
  }
  const ent = mustRead("the set of books", await db.from("gl_entities").select("id").eq("code", account.books).maybeSingle()) as { id: string } | null;
  const { count, error } = await db.from("gl_opening_balances").select("id", { count: "exact", head: true }).eq("entity_id", ent?.id ?? "").eq("status", "posted");
  if (error) throw new Error(`The opening balances could not be read: ${error.message}`);
  const saved = history.find((h) => h.accountId === account.accountId && h.periodEnd === day) ?? null;
  return { accounts, cutover, history, picked: { account, day, problem: null, items, openingPosted: (count ?? 0) > 0, saved } };
}

export async function runReconcile(accountId: string, day: string, typed: string): Promise<Did> {
  const db = await createBooksClient();
  const { accounts, cutover } = await readBase(db);
  const account = accounts.find((a) => a.accountId === accountId);
  if (!account) return { ok: false, message: "Pick one of the business accounts." };
  const problem = statementDateProblem(day, cutover, pacificToday());
  if (problem) return { ok: false, message: problem };
  const cents = closingCents(typed);
  if (cents === null) return { ok: false, message: "Type the closing balance from the statement, like 12,345.67." };
  const { error } = await db.rpc("gl_bank_reconcile", {
    p_entity_code: account.books, p_plaid_account_id: account.accountId, p_gl_account_code: account.code,
    p_period_start: periodStartFor(day, cutover), p_period_end: day, p_statement_closing_cents: cents,
  });
  if (error) return { ok: false, message: say(error) };
  return { ok: true, message: "Compared. The result is below." };
}

export async function signOffReconcile(id: string, notes: string): Promise<Did> {
  const db = await createBooksClient();
  const { error } = await db.rpc("gl_sign_off_bank_reconciliation", { p_reconciliation_id: id, p_notes: notes.trim() || null });
  if (error) return { ok: false, message: say(error) };
  return { ok: true, message: "Signed off." };
}
