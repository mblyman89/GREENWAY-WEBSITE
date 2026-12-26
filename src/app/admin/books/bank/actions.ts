"use server";

/**
 * src/app/admin/books/bank/actions.ts
 *
 * THE DOOR THAT WAS MISSING (D-70).
 *
 * books-88. Michael, verbatim: "I did refresh the atm connection to bring in
 * new atm fees, but those didn't land in the pending page."
 *
 * He was right. `bank-expense-service.ts` was finished in books-84 - it reads a
 * connected account's settled charges, classifies each merchant, builds a
 * balanced two-line entry and files it as a draft - and NOTHING called it. Two
 * independent greps came back empty; the only mentions of it anywhere in `src/`
 * were inside the census document that claimed it was live.
 *
 * WHY THIS ONE GOT FORGOTTEN, WHICH IS THE USEFUL PART
 *
 * The other three posting services all hang off an in-system event. A sale
 * posts when an order transitions. A vendor bill posts when a manifest is
 * received. An inventory audit posts when the session closes. Each one had an
 * obvious place to put the call, so the call got put there.
 *
 * A bank feed has no such event. Money left the account days ago and the feed
 * is just a record of it arriving. There is no natural moment to hang the
 * posting off, so somebody has to ASK - and the asking is the thing nobody
 * built. The absence of a trigger is exactly why this was the one that was
 * missed, and it is why this file is a deliberate, owner-pressed button rather
 * than something automatic.
 *
 * WHAT IS AUTOMATIC AND WHAT IS NOT (BA-12)
 *
 * Pressing the button files every charge it can and shows the outcome of every
 * single row - recorded, duplicate, or refused with the reason. What it files is
 * a DRAFT on /admin/books/drafts, with one exception: a vendor rule the owner has
 * approved for automatic posting posts by itself, inside the limits he set. The
 * database checks that approval, not this file. The daily bank watch files those
 * approved payees and nothing else, so it never leaves refusals nobody reads.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { autoMatchPosted, matchBankLine, unmatchBankLine } from "@/lib/accounting/bank-match-service";

import { codeOneBankLine, recordBankExpenses } from "@/lib/accounting/bank-expense-service";
import type { BankExpenseRunResult } from "@/lib/accounting/bank-expense-service";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { clearBankDepositLine } from "@/lib/accounting/bank-deposit-door-service";
import {
  describeDepositOutcome,
  type DepositClearOutcome,
} from "@/lib/accounting/deposit-clearing-service";
import { runReconcile, signOffReconcile, type Did } from "@/lib/accounting/bank-reconcile-service";
import { orRefuse } from "@/lib/supabase/must-read";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/accounting/ledger-core";
import { asRuleEntity } from "@/lib/accounting/vendor-rule-core";
import { approveAutoPost, saveVendorRule, setVendorRuleActive, stopAutoPost, type Wrote } from "@/lib/accounting/vendor-rule-store";

/**
 * Read one connected account's settled charges and file each as a draft.
 *
 * Returns the run result verbatim from the service, refusals included. The
 * screen prints all of it: a row the system could not classify is more
 * important to show than the ones it could.
 */
export async function recordBankExpensesAction(input: {
  plaidAccountId: string;
}): Promise<BankExpenseRunResult> {
  // The books are owner-only, and this writes to them. The gate comes before
  // anything is read, not after.
  const session = await requireBooksAccess();

  const accountId = input.plaidAccountId?.trim() ?? "";
  if (accountId === "") {
    return {
      ok: false,
      scanned: 0,
      recorded: 0,
      duplicates: 0,
      refused: 0,
      outcomes: [],
      error: "No account was chosen, so nothing was read and nothing was written.",
    };
  }

  const result = await recordBankExpenses(accountId);

  // Audited whether or not it wrote anything. A run that recorded nothing is
  // still a fact worth having later - it is the difference between "the feed
  // was empty" and "nobody ever pressed the button".
  await recordAudit({
    actorId: session.userId,
    actorEmail: null,
    action: "books.bank_expenses.recorded",
    entityType: "plaid_account",
    entityId: accountId,
    after: {
      scanned: result.scanned,
      recorded: result.recorded,
      duplicates: result.duplicates,
      refused: result.refused,
      ok: result.ok,
    },
  });

  if (result.recorded > 0) {
    // The drafts screen is where these now appear, so it must not serve a
    // cached copy that predates them.
    revalidatePath("/admin/books/drafts");
    revalidatePath("/admin/books/bank");
  }

  return result;
}

/**
 * Fix Phase 2.5 (G-14, F-03-3). THE SECOND DOOR ON THIS PAGE.
 *
 * `clearDepositForBankRow` was finished in books-95 and nothing in `src/`
 * called it. This is its caller: the owner presses "Clear against bags" on one
 * money-in line of the Main operating account, and the counted cash waiting in
 * 10400 Undeposited Funds is moved to 10200 Bank - Operating, oldest business
 * day first.
 *
 * Owner, verbatim (D25): "anyone can seal the bag, I am the only one to take
 * cash to the bank". So the gate is the books gate, which admits the owner
 * only, and it runs BEFORE anything is read.
 *
 * Only the transaction id comes from the browser. The amount, date, account
 * and role are all read again on the server by bank-deposit-door-service.ts.
 */
export async function clearBankDepositAction(input: {
  transactionId: string;
}): Promise<{ readonly outcome: DepositClearOutcome; readonly sentence: string }> {
  const session = await requireBooksAccess();

  const transactionId = input.transactionId?.trim() ?? "";
  const outcome = await clearBankDepositLine(transactionId);
  const sentence = describeDepositOutcome(outcome);

  // Audited whatever happened. A refusal is as much a fact as a posting: it is
  // the difference between "the bank line did not match" and "nobody tried".
  await recordAudit({
    actorId: session.userId,
    actorEmail: null,
    action: "books.bank_deposit.cleared",
    entityType: "plaid_transaction",
    entityId: transactionId === "" ? null : transactionId,
    after: {
      kind: outcome.kind,
      code: outcome.code,
      sourceRef: outcome.kind === "refused" ? null : outcome.sourceRef,
      journalNo: outcome.kind === "posted" ? outcome.journalNo : null,
      clearedDays: outcome.kind === "posted" ? outcome.clearedDays : [],
    },
  });

  if (outcome.kind === "posted") {
    revalidatePath("/admin/books/bank");
    revalidatePath("/admin/registers/eod");
  }

  return { outcome, sentence };
}

// ---------------------------------------------------------------------------
// BK9 (C-04): bank match doors. Owner-only, audited; gl_post_bank_match and
// gl_unmatch_bank_row do every check. Form actions that redirect back.
// ---------------------------------------------------------------------------
function backToBank(ok: boolean, message: string): never {
  redirect(`/admin/books/bank?${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function autoMatchBankAction() {
  const session = await requireBooksAccess();
  const r = await autoMatchPosted();
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.bank_match.auto", entityType: "gl_bank_matches", entityId: null, after: { ok: r.ok, message: r.message } });
  revalidatePath("/admin/books/bank");
  backToBank(r.ok, r.message);
}

export async function matchBankLineAction(fd: FormData) {
  const session = await requireBooksAccess();
  const txn = String(fd.get("transaction_id") ?? "");
  const r = await matchBankLine(txn, String(fd.get("entity") ?? "greenway"), Number(fd.get("journal_no")), String(fd.get("event_kind") ?? ""));
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.bank_match.manual", entityType: "plaid_transaction", entityId: txn || null, after: { ok: r.ok, message: r.message } });
  revalidatePath("/admin/books/bank");
  backToBank(r.ok, r.message);
}

export async function unmatchBankLineAction(fd: FormData) {
  const session = await requireBooksAccess();
  const txn = String(fd.get("transaction_id") ?? "");
  const reason = String(fd.get("reason") ?? "");
  const r = await unmatchBankLine(txn, reason);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.bank_match.undo", entityType: "plaid_transaction", entityId: txn || null, after: { ok: r.ok, reason } });
  revalidatePath("/admin/books/bank");
  backToBank(r.ok, r.message);
}

// ---------------------------------------------------------------------------
// BA-12: vendor rules, and coding one line by hand. Owner-only and audited;
// vendor-rule-store and bank-expense-service do every check again on the server.
// ---------------------------------------------------------------------------

/** One line the system could not place. The owner picked the account. */
export async function codeBankLineAction(input: { transactionId: string; account: string; company?: string }): Promise<Wrote> {
  const session = await requireBooksAccess();
  const txn = input.transactionId?.trim() ?? "";
  const account = input.account?.trim() ?? "";
  if (txn === "" || account === "") return { ok: false, message: "Choose an account first. Nothing was filed." };
  const r = await codeOneBankLine(txn, account, input.company);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.bank_line.coded", entityType: "plaid_transaction", entityId: txn, after: { account, company: input.company ?? null, ok: r.ok, message: r.message } });
  if (r.ok) {
    revalidatePath("/admin/books/drafts");
    revalidatePath("/admin/books/bank");
  }
  return r;
}

async function finishRule(session: { userId: string | null }, action: string, entityId: string | null, after: Record<string, unknown>, r: Wrote): Promise<never> {
  await recordAudit({ actorId: session.userId, actorEmail: null, action, entityType: "gl_account_rules", entityId, after: { ...after, ok: r.ok, message: r.message } });
  revalidatePath("/admin/books/bank");
  redirect(`/admin/books/bank?tab=rules&${r.ok ? "ok" : "error"}=${encodeURIComponent(r.message)}`);
}

export async function saveVendorRuleAction(fd: FormData) {
  const session = await requireBooksAccess();
  const payee = String(fd.get("payee") ?? "");
  const account = String(fd.get("account") ?? "");
  const entity = asRuleEntity(String(fd.get("entity") ?? ""));
  const matchKind = fd.get("kind") === "contains" ? ("merchant_contains" as const) : ("merchant_exact" as const);
  const r = entity
    ? await saveVendorRule({ payee, account, entity, matchKind }, session.userId)
    : { ok: false, message: "Choose which business pays this vendor." };
  await finishRule(session, "books.vendor_rule.saved", null, { payee, account, entity, matchKind }, r);
}

export async function setVendorRuleActiveAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("rule_id") ?? "");
  const active = fd.get("active") === "yes";
  await finishRule(session, active ? "books.vendor_rule.on" : "books.vendor_rule.off", id, { active }, await setVendorRuleActive(id, active));
}

export async function approveAutoPostAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("rule_id") ?? "");
  const percentText = String(fd.get("percent") ?? "").trim();
  const percent = percentText === "" ? NaN : Number(percentText);
  const maxCents = dollarsToCents(String(fd.get("max") ?? ""));
  const r = session.userId
    ? await approveAutoPost(id, percent, maxCents, session.userId)
    : { ok: false, message: "Sign in again, so the approval can carry your name." };
  await finishRule(session, "books.vendor_rule.autopost_approved", id, { percent, maxCents }, r);
}

export async function stopAutoPostAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("rule_id") ?? "");
  await finishRule(session, "books.vendor_rule.autopost_stopped", id, {}, await stopAutoPost(id));
}

// ---------------------------------------------------------------------------
// GW-039: one statement compared with the books, and the sign-off.
// ---------------------------------------------------------------------------

async function finishReconcile(session: { userId: string | null }, action: string, fd: FormData, after: Record<string, unknown>, run: () => Promise<Did>): Promise<never> {
  const accountId = String(fd.get("bank_account") ?? "");
  const day = String(fd.get("day") ?? "");
  const r = await orRefuse(run);
  await recordAudit({ actorId: session.userId, actorEmail: null, action, entityType: "gl_bank_reconciliations", entityId: null, after: { accountId, day, ...after, ok: r.ok, message: r.message } });
  revalidatePath("/admin/books/bank");
  revalidatePath("/admin/books/health");
  redirect(`/admin/books/bank?tab=reconcile&bank_account=${encodeURIComponent(accountId)}&day=${encodeURIComponent(day)}&${r.ok ? "ok" : "error"}=${encodeURIComponent(r.message)}`);
}

export async function runReconcileAction(fd: FormData) {
  const session = await requireBooksAccess();
  const closing = String(fd.get("closing") ?? "");
  await finishReconcile(session, "books.bank_reconcile.run", fd, { closing }, () => runReconcile(String(fd.get("bank_account") ?? ""), String(fd.get("day") ?? ""), closing));
}

export async function signOffReconcileAction(fd: FormData) {
  const session = await requireBooksAccess();
  const id = String(fd.get("id") ?? "");
  const notes = String(fd.get("notes") ?? "").slice(0, 500);
  await finishReconcile(session, "books.bank_reconcile.sign_off", fd, { reconciliationId: id, notes }, () => signOffReconcile(id, notes));
}
