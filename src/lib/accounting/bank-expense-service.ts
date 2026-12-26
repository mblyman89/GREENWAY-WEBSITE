/**
 * src/lib/accounting/bank-expense-service.ts
 *
 * THE WIRE for expenses from the bank feed (D-56 / D-37).
 *
 * Before this file, `src/lib/plaid/` was 16 files with ZERO calls to
 * submitJournal: the feed could be read, displayed and matched, but nothing in
 * it ever reached the ledger. `classifyExpense` -- 60 measured vendors, 50
 * tests, 18/18 mutants killed -- had no caller in `src/app` at all. Both halves
 * were finished and neither was connected. This joins them.
 *
 * WHAT IT DOES
 * ------------
 * Reads settled rows for one Plaid account, asks `classifyExpense` which
 * expense account each merchant is, asks `bank-expense-core` to turn that plus
 * the owner-set account role into a balanced two-line entry, and submits each
 * one. Every judgement lives in the pure core; this file reads, writes, and
 * reports.
 *
 * WHY IT GOES THROUGH submitJournal AND NOT gl_post_bank_match
 * ------------------------------------------------------------
 * Migration 0189 supplies a complete SQL reconciliation suite --
 * gl_post_bank_match, gl_unmatch_bank_row, gl_bank_reconcile,
 * gl_sign_off_bank_reconciliation -- with no caller anywhere in the codebase.
 * It is tempting to use it. It is the wrong door for THIS event, because
 * matching means "this bank row and this EXISTING journal are the same money".
 * The census is explicit that this family has no in-system counterpart: the
 * bank feed is the only source, so there is nothing to match TO. The entry has
 * to be created first. Once these entries exist, 0189 becomes the right tool
 * for reconciling them -- so it is redundant here, not missing. Recorded so the
 * next person does not "fix" this by rerouting it.
 *
 * IDEMPOTENCY IS FREE, AND THAT IS NOT AN ACCIDENT
 * ------------------------------------------------
 * `submitJournal` is idempotent on (entityCode, sourceKind, sourceRef) and the
 * sourceRef here is the Plaid `transaction_id` -- unique in the table and
 * stable for the life of a settled transaction. Re-running over the same window
 * produces `outcome: "duplicate"`, never a second entry. The census called this
 * out as the natural key that nothing was using; now something does.
 *
 * A DRAFT UNLESS THE OWNER SAID OTHERWISE (BA-12)
 * -----------------------------------------------
 * A merchant name is a guess about intent, so an entry waits as a draft. The one
 * exception is a vendor rule the owner approved for automatic posting. Then the
 * entry is submitted against that rule's own `gl_posting_templates` row, and the
 * DATABASE decides: over the ceiling, too far from the usual amount, or no longer
 * approved, and the same entry is saved as a draft instead (`submitTemplated`).
 * Card payments and lines coded by hand never post themselves.
 *
 * A LINE ALREADY EXPLAINED IS LEFT ALONE (BA-12)
 * ----------------------------------------------
 * A bank line that already has an entry, or is matched to one (a check matched to
 * a vendor payment, say), is counted as already recorded. Filing it again under a
 * different account would count the same money twice.
 */

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { submitJournal } from "@/lib/accounting/posting-service";
import { submitRelatedPair } from "@/lib/accounting/related-company-service";
import { bankPairPayerRef, bankPairTransaction, COMPANY_NAME, type RelatedPair } from "@/lib/accounting/related-company-core";
import { submitTemplated } from "@/lib/accounting/posting-core";
import { formatCents } from "@/lib/accounting/bank-match-core";
import { PAYMENT_REF_PREFIX, parsePaymentRef } from "@/lib/payroll/payroll-payee-core";
import { checkRef } from "@/lib/accounting/vendor-check-core";
import { chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import {
  asRuleEntity,
  classificationFromOwner,
  classifyWithVendorRules,
  decideAutoPost,
  notAnExpense,
  type PastCharge,
  type VendorRule,
} from "@/lib/accounting/vendor-rule-core";
import { countRuleUses, loadPastCharges, loadVendorRules } from "@/lib/accounting/vendor-rule-store";
import {
  planBankExpense,
  merchantTextFor,
  isCardRefund,
  resolveCashAccount,
  BANK_SOURCE_KIND,
  type BankExpenseRefusalCode,
  type BankFeedLine,
  type FundingAccount,
} from "@/lib/accounting/bank-expense-core";
import {
  CARD_MIRROR_DAYS,
  CARD_PAYMENT_CATEGORY,
  isCardPaymentCategory,
  OWNER_DRAW_ACCOUNT,
  planCardPayment,
  whoseCardWasPaid,
  type CardBooks,
  type CardMirror,
  type CardPaymentDeclineCode,
} from "@/lib/accounting/card-payment-core";

/** One row's outcome, for a screen to render. Refusals are never swallowed. */
export type BankExpenseOutcome =
  | {
      readonly kind: "recorded";
      readonly transactionId: string;
      readonly merchant: string;
      readonly amountCents: number;
      readonly account: string;
      readonly journalId: string | null;
      readonly status: string | null;
      /** 'duplicate' when this row was already recorded. */
      readonly outcome: string | null;
      /** The owner's vendor rule that chose the account, when one did. */
      readonly rulePayee: string | null;
      /** Why it stayed a draft although its rule is allowed to post. */
      readonly note: string | null;
    }
  | {
      readonly kind: "refused";
      readonly transactionId: string;
      readonly merchant: string;
      readonly amountCents: number;
      readonly code: BankExpenseRefusalCode | CardPaymentDeclineCode | "GL_REFUSED";
      readonly underlyingCode: string | null;
      readonly message: string;
      /** Where to go instead, when another screen handles this kind of line. */
      readonly fix: { readonly href: string; readonly linkLabel: string } | null;
      /** "none", "personal" (own card only), or "any" account the owner picks. */
      readonly byHand: "none" | "personal" | "any";
      /** True when a vendor rule would file this and every later one like it. */
      readonly canRemember: boolean;
    };

/** What the caller already knows. Everything is optional; absent means "none". */
export type BankExpenseContext = {
  readonly rules?: readonly VendorRule[];
  readonly history?: readonly PastCharge[];
  /** Whose card each card payment went to (`whoseCardWasPaid`). */
  readonly cardBooks?: ReadonlyMap<string, CardBooks>;
  /** Bank lines that already have an entry or a match. */
  readonly explained?: ReadonlySet<string>;
  /** The daily run: touch only payees the owner approved for automatic posting. */
  readonly approvedOnly?: boolean;
};

export type BankExpenseRunResult = {
  readonly ok: boolean;
  readonly scanned: number;
  readonly recorded: number;
  readonly duplicates: number;
  readonly refused: number;
  readonly outcomes: readonly BankExpenseOutcome[];
  readonly error: string | null;
};

function emptyRun(error: string | null): BankExpenseRunResult {
  return {
    ok: error === null,
    scanned: 0,
    recorded: 0,
    duplicates: 0,
    refused: 0,
    outcomes: [],
    error,
  };
}

/**
 * Record every settled expense in `lines` against `account`.
 *
 * Pure in its inputs so the whole decision path is testable without a database:
 * the caller supplies the rows and the funding account. `recordBankExpenses`
 * below is the door that does the reading.
 */
export async function recordBankExpenseLines(
  lines: readonly BankFeedLine[],
  account: FundingAccount,
  client?: Parameters<typeof submitJournal>[1],
  context: BankExpenseContext = {},
): Promise<BankExpenseRunResult> {
  const rules = context.rules ?? [];
  const history = context.history ?? [];
  const uses = new Map<string, number>();
  const outcomes: BankExpenseOutcome[] = [];
  let recorded = 0;
  let duplicates = 0;
  let refused = 0;

  for (const line of lines) {
    const merchant = merchantTextFor(line);
    const ruled = classifyWithVendorRules(merchant, rules, account.booksEntity);
    if (context.approvedOnly && (ruled.rule?.autoPost?.active !== true || context.explained?.has(line.transactionId))) continue;

    if (context.explained?.has(line.transactionId)) {
      duplicates += 1;
      outcomes.push({
        kind: "recorded",
        transactionId: line.transactionId,
        merchant: merchant ?? "(no merchant)",
        amountCents: line.amountCents,
        account: "",
        journalId: null,
        status: null,
        outcome: "duplicate",
        rulePayee: null,
        note: null,
      });
      continue;
    }

    // THE CARD BILL (D-78). `planBankExpense` refuses this row, and refusing is
    // only half an answer: if nothing posted the transfer, 33000 would still
    // never come down and the refusal would look like a bug to whoever read the
    // screen. So the same row is offered to `planCardPayment` FIRST, and the
    // expense path is only reached when that says the row is something else.
    //
    // The two are mutually exclusive by construction: both ask the same
    // question of the same field, so a row can be a transfer or an expense but
    // never both, and never neither.
    //
    // Only on the store's own books: this entry is written to them, so a card
    // paid from a personal account must never reach it (BA-12).
    const card = planCardPayment({
      transactionId: line.transactionId,
      amountCents: line.amountCents,
      date: line.date,
      categoryDetailed: asRuleEntity(account.booksEntity) === "greenway" ? line.categoryDetailed ?? null : null,
      role: account.role,
      cardBooks: context.cardBooks?.get(line.transactionId),
    });

    if (card.kind === "declined") {
      // The mirror row on the card's own feed. Recognised, and deliberately not
      // recorded, because the checking side already booked it (rule 136).
      refused += 1;
      outcomes.push({
        kind: "refused",
        transactionId: line.transactionId,
        merchant: merchant ?? "(no merchant)",
        amountCents: line.amountCents,
        code: card.code,
        underlyingCode: null,
        message: card.explanation,
        fix: null,
        byHand: card.code === "CARD_NOT_IDENTIFIED" ? "personal" : "none",
        canRemember: false,
      });
      continue;
    }

    if (card.kind === "transfer") {
      const moved = await submitJournal(
        // JournalDraft and SubmitJournalInput differ in two nullable spots:
        // sourceRef may be absent, and a line description may be null. Both are
        // normalised here rather than loosened at either type, because the
        // draft type is shared and the posting type is the stricter one.
        // planCardPayment always sets both, so nothing is invented.
        {
          ...card.journal,
          sourceRef: card.journal.sourceRef ?? null,
          lines: card.journal.lines.map((l) => ({
            accountCode: l.accountCode,
            amountCents: l.amountCents,
            costClass: l.costClass,
            description: l.description ?? undefined,
          })),
        },
        client,
      );
      if (!moved.ok) {
        refused += 1;
        outcomes.push({
          kind: "refused",
          transactionId: line.transactionId,
          merchant: merchant ?? "(no merchant)",
          amountCents: line.amountCents,
          code: "GL_REFUSED",
          underlyingCode: moved.code,
          message: moved.message,
          fix: null,
          byHand: "none",
          canRemember: false,
        });
        continue;
      }
      if (moved.outcome === "duplicate") duplicates += 1;
      else recorded += 1;
      outcomes.push({
        kind: "recorded",
        transactionId: line.transactionId,
        merchant: merchant ?? "(no merchant)",
        amountCents: line.amountCents,
        account: card.journal.lines[0].accountCode,
        journalId: moved.journalId,
        status: moved.status,
        outcome: moved.outcome,
        rulePayee: null,
        note: card.journal.lines[0].accountCode === OWNER_DRAW_ACCOUNT ? "Your own card, so recorded as money you took out." : null,
      });
      continue;
    }

    const plan = planBankExpense(line, account, ruled.classification);

    if (!plan.ok) {
      refused += 1;
      outcomes.push({
        kind: "refused",
        transactionId: line.transactionId,
        merchant: merchant ?? "(no merchant)",
        amountCents: line.amountCents,
        code: plan.code,
        underlyingCode: plan.underlyingCode,
        message: plan.message,
        fix: plan.code === "NOT_CLASSIFIED" && ruled.hold ? { href: ruled.hold.href, linkLabel: ruled.hold.linkLabel } : null,
        byHand: CODABLE.has(plan.code) && !ruled.hold?.blocksOneOff ? "any" : "none",
        canRemember: CODABLE.has(plan.code) && !ruled.hold && plan.underlyingCode !== "MERCHANT_AMBIGUOUS" && merchant !== null,
      });
      continue;
    }

    // GW-096: always two drafts, approved together.
    if (plan.pair) {
      const two = await submitRelatedPair(plan.pair, client);
      if (!two.ok) {
        refused += 1;
        outcomes.push({
          kind: "refused", transactionId: line.transactionId, merchant: merchant ?? "(no merchant)", amountCents: line.amountCents,
          code: "GL_REFUSED", underlyingCode: two.code, message: two.message, fix: null, byHand: "none", canRemember: false,
        });
        continue;
      }
      if (two.duplicate) duplicates += 1;
      else {
        recorded += 1;
        if (ruled.rule) uses.set(ruled.rule.id, (uses.get(ruled.rule.id) ?? 0) + 1);
      }
      outcomes.push({
        kind: "recorded", transactionId: line.transactionId, merchant: merchant ?? "(no merchant)", amountCents: line.amountCents,
        account: plan.lines[0].accountCode, journalId: two.journalId, status: two.status as "draft",
        outcome: two.duplicate ? "duplicate" : "created", rulePayee: ruled.rule?.matchValue ?? null, note: two.duplicate ? null : pairNote(plan.pair),
      });
      continue;
    }

    // GW-098: a refund always waits for the owner. The usual-amount check compares
    // charges, and only he knows if the purchase went to a different account.
    const refund = isCardRefund(line, account);
    const decision = refund ? { auto: false as const, why: REFUND_NOTE } : decideAutoPost(ruled.rule, history, line.date);
    const result = await submitTemplated(
      submitJournal,
      {
        entityCode: plan.entityCode,
        journalDate: plan.journalDate,
        sourceKind: BANK_SOURCE_KIND,
        sourceRef: plan.sourceRef,
        memo: plan.memo,
        lines: plan.lines.map((l) => ({
          accountCode: l.accountCode,
          amountCents: l.amountCents,
          costClass: l.costClass,
          description: l.description,
        })),
        // A request, never a permission: the database checks the approval itself.
        autoPost: decision.auto,
      },
      decision.auto ? decision.templateCode : "",
      client,
      decision.auto ? decision.expectedCents : null,
    );

    if (!result.ok) {
      refused += 1;
      outcomes.push({
        kind: "refused",
        transactionId: line.transactionId,
        merchant: merchant ?? "(no merchant)",
        amountCents: line.amountCents,
        code: "GL_REFUSED",
        underlyingCode: result.code,
        message: result.message,
        fix: null,
        byHand: "none",
        canRemember: false,
      });
      continue;
    }

    if (result.outcome === "duplicate") duplicates += 1;
    else {
      recorded += 1;
      if (ruled.rule) uses.set(ruled.rule.id, (uses.get(ruled.rule.id) ?? 0) + 1);
    }

    outcomes.push({
      kind: "recorded",
      transactionId: line.transactionId,
      merchant: merchant ?? "(no merchant)",
      amountCents: line.amountCents,
      account: plan.lines[0].accountCode,
      journalId: result.journalId,
      status: result.status,
      outcome: result.outcome,
      rulePayee: ruled.rule?.matchValue ?? null,
      note:
        result.outcome !== "created" || result.status !== "draft"
          ? null
          : decision.auto
            ? `Waiting for you: over your limit, older than your approval, or too far from the usual ${formatCents(decision.expectedCents)}.`
            : decision.why,
    });
  }

  return {
    ok: true,
    scanned: lines.length,
    recorded,
    duplicates,
    refused,
    outcomes,
    error: client && uses.size > 0 ? await countRuleUses(uses, rules, client) : null,
  };
}

const REFUND_NOTE = "A refund on the card, so it lowers this expense. Check that the purchase was filed to the same account.";

const pairNote = (p: RelatedPair) =>
  `Two linked drafts: ${COMPANY_NAME[p.payer.entity]} paid, and ${COMPANY_NAME[p.owner.entity]} has the cost and owes it back. Approve them together.`;

/** Refusals the owner can settle by choosing the account. */
const CODABLE: ReadonlySet<string> = new Set(["NOT_CLASSIFIED", "ACCOUNT_BOOKS_MISMATCH"]);

type Admin = ReturnType<typeof createSupabaseAdminClient>;
export type Loaded<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

/** Which of these bank lines already have an entry, or are matched to one. */
export async function alreadyExplained(db: Admin, transactionIds: readonly string[]): Promise<Loaded<Set<string>>> {
  try {
    const refs = transactionIds.flatMap((id) => [id, `card-payment:${id}`, `cash-withdrawal:${id}`, checkRef(id)]);
    const filed = await chunkedIn<string, { source_ref: string }>(refs, async (chunk, from, to) => {
      const { data, error } = await db
        .from("gl_journals")
        .select("source_ref")
        .eq("source_kind", BANK_SOURCE_KIND)
        .in("source_ref", chunk)
        // GW-109: a reversed entry explains nothing, so its line can be coded again.
        .neq("status", "reversed")
        .order("id")
        .range(from, to);
      if (error) throw new Error(`the entries already filed: ${error.message}`);
      return (data ?? []) as { source_ref: string }[];
    });
    const matched = await chunkedIn<string, { transaction_id: string }>(transactionIds, async (chunk, from, to) => {
      const { data, error } = await db
        .from("gl_bank_matches")
        .select("transaction_id")
        .is("superseded_at", null)
        .in("transaction_id", chunk)
        .order("id")
        .range(from, to);
      if (error) throw new Error(`the bank matches: ${error.message}`);
      return (data ?? []) as { transaction_id: string }[];
    });
    // GW-096: the store's half of a bill paid for another company.
    const pairs = await chunkedIn<string, { source_ref: string }>(transactionIds.map(bankPairPayerRef), async (chunk, from, to) => {
      const { data, error } = await db.from("gl_journals").select("source_ref").eq("source_kind", "intercompany").in("source_ref", chunk).neq("status", "reversed").order("id").range(from, to);
      if (error) throw new Error(`the bills paid for another company: ${error.message}`);
      return (data ?? []) as { source_ref: string }[];
    });
    // BA-14: a payroll payment also names what it paid, so it is read by prefix.
    // A reversed one frees its bank line, so a wrong pick can be put right.
    const payroll = await pagedAll<{ source_ref: string }>(async (from, to) => {
      const { data, error } = await db
        .from("gl_journals")
        .select("source_ref")
        .eq("source_kind", BANK_SOURCE_KIND)
        .like("source_ref", `${PAYMENT_REF_PREFIX}%`)
        .neq("status", "reversed")
        .order("id")
        .range(from, to);
      if (error) throw new Error(`the payroll payments: ${error.message}`);
      return (data ?? []) as { source_ref: string }[];
    });
    const paid = payroll.flatMap((r) => parsePaymentRef(r.source_ref)?.transactionId ?? []);
    return {
      ok: true,
      value: new Set([...paid, ...pairs.flatMap((p) => bankPairTransaction(p.source_ref) ?? []), ...filed.map((f) => f.source_ref.replace(/^(card-payment|cash-withdrawal|check-paid):/, "")), ...matched.map((m) => m.transaction_id)]),
    };
  } catch (e) {
    return { ok: false, error: `Could not read ${e instanceof Error ? e.message : "what is already filed"}` };
  }
}

/** The card feeds' own records of payments arriving, to tell whose card was paid. */
async function cardMirrors(db: Admin, lines: readonly BankFeedLine[]): Promise<Loaded<CardMirror[]>> {
  const payments = lines.filter((l) => isCardPaymentCategory(l.categoryDetailed) && l.amountCents > 0);
  if (payments.length === 0) return { ok: true, value: [] };
  const { data: cards, error } = await db.from("plaid_accounts").select("account_id,books_entity").eq("role", "credit");
  if (error) return { ok: false, error: `Could not read the connected cards: ${error.message}` };
  const booksOf = new Map(((cards ?? []) as { account_id: string; books_entity: string | null }[]).map((c) => [c.account_id, c.books_entity]));
  if (booksOf.size === 0) return { ok: true, value: [] };
  const first = payments.reduce((d, l) => (l.date < d ? l.date : d), payments[0].date);
  const since = new Date(Date.parse(`${first}T00:00:00Z`) - CARD_MIRROR_DAYS * 86_400_000).toISOString().slice(0, 10);
  try {
    const rows = await chunkedIn<string, { transaction_id: string; account_id: string; amount_cents: number | string; date: string }>(
      [...booksOf.keys()],
      async (chunk, from, to) => {
        const { data, error: e } = await db
          .from("plaid_transactions")
          .select("transaction_id,account_id,amount_cents,date")
          .in("account_id", chunk)
          .eq("removed", false)
          .eq("personal_finance_category_detailed", CARD_PAYMENT_CATEGORY)
          .gte("date", since)
          .order("transaction_id")
          .range(from, to);
        if (e) throw new Error(e.message);
        return (data ?? []) as { transaction_id: string; account_id: string; amount_cents: number | string; date: string }[];
      },
    );
    return {
      ok: true,
      value: rows.map((r) => ({ transactionId: r.transaction_id, amountCents: Number(r.amount_cents), date: r.date, booksEntity: booksOf.get(r.account_id) ?? null })),
    };
  } catch (e) {
    return { ok: false, error: `Could not read the card feeds: ${e instanceof Error ? e.message : "read failed"}` };
  }
}

type OpenedAccount = { readonly account: FundingAccount & { readonly accountId: string }; readonly cutover: string };

/** One connected account's role and books, and the first day these books own. */
export async function openAccount(admin: Admin, plaidAccountId: string): Promise<Loaded<OpenedAccount>> {
  const { data: acct, error: acctError } = await admin
    .from("plaid_accounts")
    // books_entity is what makes the entity come from the ACCOUNT instead of
    // the merchant rule (D-80). Drop it from this select and every account
    // reads as unclassified, so the door refuses everything -- loudly, which is
    // the safe way for this particular wire to break.
    .select("account_id,role,books_entity,active")
    .eq("account_id", plaidAccountId)
    .maybeSingle();
  if (acctError) return { ok: false, error: `Could not read the bank account: ${acctError.message}.` };
  if (!acct) return { ok: false, error: "That bank account is not connected." };

  const { data: conv, error: convError } = await admin
    .from("gl_conversion_config")
    .select("cutover_date")
    .eq("id", 1)
    .maybeSingle();
  const cutover = typeof conv?.cutover_date === "string" ? conv.cutover_date : null;
  if (convError || !cutover) return { ok: false, error: "Could not read the books cut-over date, so nothing was read." };

  const role = typeof acct.role === "string" && acct.role.trim() !== "" ? acct.role : null;
  // Read, never inferred. A caller passing the books from memory is exactly how
  // a personal charge would end up on a business return -- the same reasoning
  // that made this function read the role rather than accept it.
  const booksEntity =
    typeof acct.books_entity === "string" && acct.books_entity.trim() !== ""
      ? acct.books_entity
      : null;
  return { ok: true, value: { account: { accountId: plaidAccountId, role, booksEntity }, cutover } };
}

export type FeedRow = {
  transaction_id: string;
  amount_cents: number | string;
  date: string;
  merchant_name: string | null;
  name: string | null;
  pending: boolean | null;
  personal_finance_category_detailed: string | null;
};

export function asFeedLine(row: FeedRow): BankFeedLine {
  return {
    transactionId: row.transaction_id,
    amountCents:
      typeof row.amount_cents === "string" ? Number(row.amount_cents) : row.amount_cents,
    date: row.date,
    merchantName: row.merchant_name,
    name: row.name,
    pending: !!row.pending,
    categoryDetailed: row.personal_finance_category_detailed,
  };
}

const PAGE = 1000;

/**
 * The shipped door: read one account's feed and record what it can.
 *
 * Reads the account's role from `plaid_accounts` rather than accepting it from
 * a caller. A caller passing the role from memory is how the wrong bank account
 * ends up funding an entry, and unlike a wrong amount it would never look
 * wrong -- the entry still balances.
 */
export async function recordBankExpenses(
  plaidAccountId: string,
  limit = 20_000,
  known: Pick<BankExpenseContext, "rules" | "history" | "approvedOnly"> = {},
): Promise<BankExpenseRunResult> {
  if (!isSupabaseServiceConfigured) {
    return emptyRun("Database not connected. Nothing was written.");
  }
  const admin = createSupabaseAdminClient();

  const opened = await openAccount(admin, plaidAccountId);
  if (!opened.ok) return emptyRun(`${opened.error} Nothing was written.`);
  const { account, cutover } = opened.value;

  const lines: BankFeedLine[] = [];
  // BA-12: paged. The database answers at most 1,000 rows per request, so one
  // big limit silently dropped the oldest charges.
  for (let from = 0; from < limit; from += PAGE) {
    const { data: rows, error: txnError } = await admin
      .from("plaid_transactions")
      .select(
        // personal_finance_category_detailed is what lets a card-bill payment
        // identify itself before it can be mistaken for an expense (D-78).
        // Without it in this select the guard in planBankExpense sees `undefined`
        // and every row falls through to the merchant-text path, which is
        // precisely the bug. The column has been stored since books-88.
        // NOTE: one unbroken string literal on purpose. supabase-js infers the
        // row type FROM this text, so splitting it across a `+` concatenation
        // collapses the inference to GenericStringError and the mapping
        // stops being type-checked at all.
        "transaction_id,amount_cents,date,merchant_name,name,pending,personal_finance_category_detailed",
      )
      .eq("account_id", plaidAccountId)
      .eq("removed", false)
      // BK5: everything since the books cut-over (gl_conversion_config), not just
      // the newest 100 - and never a line from before it (Sage owns those).
      .gte("date", cutover)
      .order("date", { ascending: false })
      .order("transaction_id")
      .range(from, Math.min(from + PAGE, limit) - 1);
    if (txnError) {
      return emptyRun(`Could not read the bank feed: ${txnError.message}. Nothing was written.`);
    }
    const page = (rows ?? []) as FeedRow[];
    lines.push(...page.map(asFeedLine));
    if (page.length < PAGE) break;
  }
  if (lines.length === 0) return emptyRun(null);

  const rules = known.rules ? { ok: true as const, value: known.rules } : await loadVendorRules(admin);
  if (!rules.ok) return emptyRun(`${rules.error} Nothing was written.`);
  // Earlier charges only matter when some payee may post by itself.
  const needsHistory = rules.value.some((r) => r.autoPost?.active === true);
  const history = known.history
    ? { ok: true as const, value: known.history }
    : needsHistory
      ? await loadPastCharges(admin)
      : { ok: true as const, value: [] as PastCharge[] };
  if (!history.ok) return emptyRun(`${history.error} Nothing was written.`);

  const explained = await alreadyExplained(admin, lines.map((l) => l.transactionId));
  if (!explained.ok) return emptyRun(`${explained.error}. Nothing was written.`);
  const mirrors = known.approvedOnly ? { ok: true as const, value: [] as CardMirror[] } : await cardMirrors(admin, lines);
  if (!mirrors.ok) return emptyRun(`${mirrors.error}. Nothing was written.`);

  return recordBankExpenseLines(lines, account, admin, {
    rules: rules.value,
    history: history.value,
    explained: explained.value,
    cardBooks: whoseCardWasPaid(
      lines.filter((l) => isCardPaymentCategory(l.categoryDetailed) && l.amountCents > 0),
      mirrors.value,
    ),
    approvedOnly: known.approvedOnly,
  });
}

/**
 * The daily run: only payees the owner approved for automatic posting, on every
 * active business account. Nothing else is touched, so nothing unexpected appears.
 * A charge outside its limits is filed as a draft and waits.
 */
export async function recordApprovedPayees(): Promise<{ readonly ok: boolean; readonly filed: number; readonly drafts: number; readonly errors: readonly string[] }> {
  const failed = (error: string) => ({ ok: false, filed: 0, drafts: 0, errors: [error] });
  if (!isSupabaseServiceConfigured) return failed("Database not connected.");
  const admin = createSupabaseAdminClient();
  const rules = await loadVendorRules(admin);
  if (!rules.ok) return failed(rules.error);
  const approved = new Set(rules.value.filter((r) => r.active && r.autoPost?.active).map((r) => r.entity));
  if (approved.size === 0) return { ok: true, filed: 0, drafts: 0, errors: [] };
  const history = await loadPastCharges(admin);
  if (!history.ok) return failed(history.error);
  const { data, error } = await admin.from("plaid_accounts").select("account_id,role,books_entity").eq("active", true);
  if (error) return failed(`Could not read the bank accounts: ${error.message}.`);
  let filedCount = 0;
  let drafts = 0;
  const errors: string[] = [];
  for (const a of (data ?? []) as { account_id: string; role: string | null; books_entity: string | null }[]) {
    const entity = asRuleEntity(a.books_entity);
    if (!entity || !approved.has(entity) || !resolveCashAccount({ accountId: a.account_id, role: a.role, booksEntity: entity }).ok) continue;
    const run = await recordBankExpenses(a.account_id, undefined, { rules: rules.value, history: history.value, approvedOnly: true });
    filedCount += run.recorded;
    if (run.error) errors.push(run.error);
    for (const o of run.outcomes) {
      if (o.kind === "refused") errors.push(`${o.merchant} on the bank feed was not filed: ${o.message}`);
      else if (o.outcome === "created" && o.status === "draft") drafts += 1;
    }
  }
  return { ok: errors.length === 0, filed: filedCount, drafts, errors };
}

/** File ONE bank line to the account the owner picked. Always a draft. */
export async function codeOneBankLine(transactionId: string, accountCode: string, forCompany?: string): Promise<{ readonly ok: boolean; readonly message: string }> {
  const no = (message: string) => ({ ok: false, message: `${message} Nothing was filed.` });
  if (!isSupabaseServiceConfigured) return no("Database not connected.");
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("plaid_transactions")
    .select("transaction_id,account_id,removed,amount_cents,date,merchant_name,name,pending,personal_finance_category_detailed")
    .eq("transaction_id", transactionId)
    .maybeSingle();
  if (error) return no(`Could not read that bank line: ${error.message}.`);
  if (!data) return no("That bank line could not be found. Refresh the page.");
  const row = data as FeedRow & { account_id: string; removed: boolean };
  if (row.removed) return no("The bank has withdrawn that line.");
  const opened = await openAccount(admin, row.account_id);
  if (!opened.ok) return no(opened.error);
  const { account, cutover } = opened.value;
  if (row.date < cutover) return no(`That line is from before ${cutover}, when these books start, so it belongs to Sage.`);
  const entity = asRuleEntity(account.booksEntity);
  if (!entity) return no("That bank account is not marked as one of your businesses.");
  const explained = await alreadyExplained(admin, [transactionId]);
  if (!explained.ok) return no(`${explained.error}.`);
  if (explained.value.has(transactionId)) return no("That line already has an entry. Look in Drafts or the journal.");

  const line = asFeedLine(row);
  const merchant = merchantTextFor(line);

  // A card bill can only be answered one way by hand: it was the owner's own card.
  if (isCardPaymentCategory(line.categoryDetailed)) {
    if (accountCode !== OWNER_DRAW_ACCOUNT || entity !== "greenway" || line.pending) {
      return no("A card payment is not an expense. By hand it can only be recorded as your own card, once it has settled.");
    }
    const card = planCardPayment({ ...line, categoryDetailed: line.categoryDetailed ?? null, role: account.role, cardBooks: "personal" });
    if (card.kind !== "transfer") return no(card.kind === "declined" ? card.explanation : "That is not a card payment leaving the bank.");
    return filed(await submitJournal(
      {
        ...card.journal,
        sourceRef: card.journal.sourceRef ?? null,
        lines: card.journal.lines.map((l) => ({ ...l, description: l.description ?? undefined })),
      },
      admin,
    ), accountCode);
  }

  const hold = notAnExpense(merchant);
  if (hold?.blocksOneOff) return no(hold.why);
  const cost = forCompany ? asRuleEntity(forCompany) : entity;
  if (!cost) return no("Pick which of your businesses this bill belongs to.");
  if (cost !== entity && accountCode === OWNER_DRAW_ACCOUNT) return no("Money you took out belongs to the business whose account it left.");
  const plan = planBankExpense(line, account, classificationFromOwner(merchant, accountCode, cost));
  if (!plan.ok) return no(plan.message);
  if (plan.pair) {
    const two = await submitRelatedPair(plan.pair, admin);
    return two.ok ? { ok: true, message: `Filed to ${accountCode}. ${pairNote(plan.pair)}` } : no(two.message);
  }
  return filed(await submitJournal(
    {
      entityCode: plan.entityCode,
      journalDate: plan.journalDate,
      sourceKind: BANK_SOURCE_KIND,
      sourceRef: plan.sourceRef,
      memo: plan.memo,
      lines: plan.lines.map((l) => ({ ...l })),
    },
    admin,
  ), accountCode);
}

function filed(r: Awaited<ReturnType<typeof submitJournal>>, accountCode: string): { readonly ok: boolean; readonly message: string } {
  return r.ok
    ? { ok: true, message: `Filed as a draft to ${accountCode}. Approve it in Drafts.` }
    : { ok: false, message: `${r.message} Nothing was filed.` };
}
