/**
 * src/lib/accounting/register-cash-journal-core.ts
 *
 * books-93 / D-39 — the accounting half of the cash drawer.
 *
 * Michael asked four questions, in his words:
 *
 *   "Do we post to the ledger opening a till? Do we have a journal entry for
 *    the closing of the till? Is there a journal entry for exchanging large
 *    bills for small bills from the master till? Does every sale get its own
 *    journal entry, or is there just one at the end of the shift?"
 *
 * Two of those four answers are NO, and the NOs matter as much as the YESes.
 * A system that silently does nothing looks identical to a system that is
 * broken (rule 134), so each "no entry" case here returns an explicit reason
 * that the screen can show, instead of returning nothing at all.
 *
 * ── THE FOUR ANSWERS ──────────────────────────────────────────────────────
 *
 * 1. OPENING a till: an entry, but NOT new money. Cash moves from the vault
 *    (10100) to a till (10110). Total cash on hand does not change by a cent.
 *    If the float simply lives in the drawers and never goes back to the
 *    vault overnight, this is booked ONCE at cutover, not every morning.
 *
 * 2. CLOSING a till: YES, and this is the one that actually matters. The
 *    counted cash leaves the drawer for the safe/deposit (10400 Undeposited
 *    Funds), the float either stays or returns to the vault, and any
 *    difference between what the drawer SHOULD hold and what it DOES hold
 *    lands in 50920 Cash Over / (Short). Without this entry 10110 is debited
 *    by every cash sale forever and never credited by anything, so the books
 *    would claim the tills hold more money every single day.
 *
 * 3. SWAPPING large bills for small from the master till: NO ENTRY, ever.
 *    Five twenties for a hundred is the same account, the same drawer, and
 *    the same hundred dollars. Denominations are an operational fact, not an
 *    economic one. Booking it would create two meaningless entries a day.
 *
 * 4. EVERY SALE: already its own entry, and that is not new work.
 *    `sale-journal-core.ts` debits TILL_ACCOUNT = "10110" per sale
 *    ("Cash to till, tax-inclusive, as paid"). The shift-end entry is the
 *    CLOSE, not a summary of the sales. Both would be double-counting.
 *
 * ── WHY OVER/SHORT IS A REAL ACCOUNT AND NOT A ROUNDING PLUG ──────────────
 * 50920 is the earliest signal of both honest error and theft, and in a
 * cash-heavy regulated business the till-to-bank trail is the first thing an
 * examiner asks for. A close that "balances" by forcing the numbers to agree
 * destroys exactly the evidence the account exists to preserve.
 *
 * ── DELIBERATE LIMIT (rule 133f) ─────────────────────────────────────────
 * This module BUILDS the entries and the EOD screen SHOWS them, but nothing
 * calls `submitJournal` with them yet: closing a shift still does not post.
 * That is D-39, it is not fixed here, and saying so out loud is the point —
 * an unstated gap is indistinguishable from a bug. What this slice settles is
 * WHICH entry each event produces, and which events produce none at all, so
 * the poster that follows has nothing left to invent.
 *
 * PURE: no I/O, no database, no clock, no `server-only` import. Money is
 * always integer CENTS. Positive amountCents = debit, negative = credit.
 */
import type { JournalDraft, JournalLineDraft } from "./ledger-core";
import { denomTotalMinor, type DenomCounts } from "@/lib/registers/cash";
// The bag id and amount rules live in ONE place (rule 25). This module books
// the journal; safe-bag-core decides what a valid bag is.
import { normaliseBagNo, validateBagAmount } from "./safe-bag-core";

/* ═══════════════════════════════════════════════════════════════════════════
 * 1) ACCOUNTS
 * ═══════════════════════════════════════════════════════════════════════════ */

/** Cash on Hand — Vault. The safe / master till. */
export const VAULT_ACCOUNT = "10100";
/** Cash on Hand — Tills. Debited by every cash sale in sale-journal-core. */
export const TILLS_ACCOUNT = "10110";
/** Undeposited Funds. Counted cash on its way to the bank. */
export const UNDEPOSITED_ACCOUNT = "10400";
/** Cash Over / (Short). Income-type: over = credit, short = debit. */
export const OVER_SHORT_ACCOUNT = "50920";

/* ═══════════════════════════════════════════════════════════════════════════
 * 2) RESULT SHAPE — an entry, or a REASON there is none
 * ═══════════════════════════════════════════════════════════════════════════ */

export type RegisterCashResult =
  | { readonly kind: "journal"; readonly journal: JournalDraft; readonly explanation: string }
  /**
   * A deliberate dead end (rule 133f). The operation is legitimate and
   * complete; it simply has no accounting consequence. The screen MUST show
   * `explanation` so that "nothing happened" never looks like a failure.
   */
  | { readonly kind: "no_entry"; readonly code: string; readonly explanation: string }
  /** The operation could not be trusted. Nothing was recorded. */
  | { readonly kind: "refused"; readonly code: string; readonly explanation: string };

/* ═══════════════════════════════════════════════════════════════════════════
 * 3) DENOMINATIONS MUST AGREE WITH THE DOLLARS
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * A counted drawer states a total twice: once as a pile of denominations and
 * once as a dollar figure. If those two disagree, one of them is wrong and we
 * do not know which — so we refuse rather than pick a winner.
 *
 * This exists because of the very first thing that happened in this slice:
 * Michael's stated master-till mix (32 tens, 64 fives, 318 ones, 95 quarters,
 * 120 dimes, 90 nickels, 125 pennies) totalled $999.50, not the $1,000.00 he
 * intended. He corrected it to 100 nickels. Arithmetic caught what eyes did
 * not, which is precisely the job.
 */
export function reconcileDenominations(
  counts: Partial<DenomCounts>,
  statedTotalMinor: number,
): { readonly agrees: boolean; readonly countedMinor: number; readonly differenceMinor: number } {
  const countedMinor = denomTotalMinor(counts);
  const differenceMinor = countedMinor - Math.round(statedTotalMinor);
  return { agrees: differenceMinor === 0, countedMinor, differenceMinor };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4) Q1 — OPENING A TILL
 * ═══════════════════════════════════════════════════════════════════════════ */

export type OpenTillInput = {
  readonly journalDate: string;
  readonly registerName: string;
  /** The float placed in the drawer, in cents. */
  readonly floatMinor: number;
  /** Optional denomination breakdown; when given it MUST match floatMinor. */
  readonly counts?: Partial<DenomCounts>;
  /**
   * TRUE when this float came out of the vault today. FALSE when the drawer
   * simply keeps its float overnight — in which case the money never moved
   * and there is nothing to book.
   */
  readonly fromVault: boolean;
  readonly sourceRef?: string | null;
};

export function buildTillOpenJournal(input: OpenTillInput): RegisterCashResult {
  if (!Number.isInteger(input.floatMinor) || input.floatMinor < 0) {
    return {
      kind: "refused",
      code: "TILL_OPEN_BAD_FLOAT",
      explanation:
        "The opening float must be a whole number of cents and cannot be negative. " +
        "Nothing was recorded.",
    };
  }

  if (input.counts) {
    const rec = reconcileDenominations(input.counts, input.floatMinor);
    if (!rec.agrees) {
      return {
        kind: "refused",
        code: "TILL_OPEN_DENOM_MISMATCH",
        explanation:
          `The bills and coins counted come to ${fmt(rec.countedMinor)}, but the ` +
          `float was entered as ${fmt(input.floatMinor)} — a difference of ` +
          `${fmt(Math.abs(rec.differenceMinor))}. One of the two is wrong and the ` +
          `system will not guess which. Recount, then open the till again.`,
      };
    }
  }

  if (input.floatMinor === 0) {
    return {
      kind: "no_entry",
      code: "TILL_OPEN_NO_FLOAT",
      explanation:
        "The drawer opened with nothing in it, so no money moved and there is " +
        "nothing to record.",
    };
  }

  if (!input.fromVault) {
    return {
      kind: "no_entry",
      code: "TILL_OPEN_FLOAT_STAYS",
      explanation:
        `The ${input.registerName} drawer kept its own float of ` +
        `${fmt(input.floatMinor)} overnight, so no cash moved between the vault ` +
        `and the till and there is nothing to book. The float was recorded on ` +
        `the ledger once, when it was first placed in the drawer.`,
    };
  }

  return {
    kind: "journal",
    explanation:
      `${fmt(input.floatMinor)} moved from the vault into ${input.registerName}. ` +
      `This is a transfer, not income — total cash on hand is exactly the same ` +
      `before and after.`,
    journal: {
      entityCode: "greenway",
      journalDate: input.journalDate,
      sourceKind: "bank",
      sourceRef: input.sourceRef ?? null,
      memo: `Open ${input.registerName} — float from vault`,
      lines: [
        line(1, TILLS_ACCOUNT, input.floatMinor, `Float into ${input.registerName}`),
        line(2, VAULT_ACCOUNT, -input.floatMinor, "Float out of vault"),
      ],
    },
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 5) Q2 — CLOSING A TILL (the one that matters)
 * ═══════════════════════════════════════════════════════════════════════════ */

export type CloseTillInput = {
  readonly journalDate: string;
  readonly registerName: string;
  /** What the drawer started with. */
  readonly openingFloatMinor: number;
  /**
   * Cash sales rung on this drawer during the shift. These have ALREADY been
   * debited to 10110 one entry per sale by sale-journal-core, which is why
   * this close does not re-book them: it only moves what is physically there.
   */
  readonly cashSalesMinor: number;
  /**
   * Mid-shift drops to the safe, already removed from the drawer. Fix Phase
   * 2.4 (G-12 / F-02-1): they are booked HERE, on the close entry. Every cash
   * sale debited 10110 as it was rung, so the dropped dollars sit in 10110
   * until something credits them; this entry moves them to 10100 (the safe)
   * together with the takings, under the same till-close:<sessionId> ref.
   */
  readonly dropsMinor: number;
  /** What was actually counted at close, in cents. */
  readonly countedMinor: number;
  /** Optional denomination breakdown; when given it MUST match countedMinor. */
  readonly counts?: Partial<DenomCounts>;
  /**
   * TRUE when the float is left in the drawer for tomorrow (only the takings
   * are removed). FALSE when the entire drawer goes to the safe.
   */
  readonly floatStaysInDrawer: boolean;
  readonly sourceRef?: string | null;
};

export function buildTillCloseJournal(input: CloseTillInput): RegisterCashResult {
  for (const [label, v] of [
    ["opening float", input.openingFloatMinor],
    ["cash sales", input.cashSalesMinor],
    ["drops", input.dropsMinor],
    ["counted cash", input.countedMinor],
  ] as const) {
    if (!Number.isInteger(v) || v < 0) {
      return {
        kind: "refused",
        code: "TILL_CLOSE_BAD_AMOUNT",
        explanation:
          `The ${label} must be a whole number of cents and cannot be negative. ` +
          "Nothing was recorded.",
      };
    }
  }

  if (input.counts) {
    const rec = reconcileDenominations(input.counts, input.countedMinor);
    if (!rec.agrees) {
      return {
        kind: "refused",
        code: "TILL_CLOSE_DENOM_MISMATCH",
        explanation:
          `The bills and coins counted come to ${fmt(rec.countedMinor)}, but the ` +
          `count was entered as ${fmt(input.countedMinor)} — a difference of ` +
          `${fmt(Math.abs(rec.differenceMinor))}. Recount before closing: a close ` +
          `that guesses which number is right destroys the over/short evidence.`,
      };
    }
  }

  // What the drawer SHOULD hold: what it started with, plus what was rung,
  // less what was already dropped to the safe.
  const expectedMinor = input.openingFloatMinor + input.cashSalesMinor - input.dropsMinor;
  // Positive = OVER (more cash than expected), negative = SHORT.
  const overShortMinor = input.countedMinor - expectedMinor;

  // GW-090: a count of exactly $0.00 in a drawer that opened with a float is
  // far more likely an untyped count than an empty drawer. Booking it would
  // write the whole shift off as a shortage, so it is asked about instead.
  if (input.floatStaysInDrawer && input.countedMinor === 0 && input.openingFloatMinor > 0) {
    return {
      kind: "refused",
      code: "TILL_CLOSE_COUNT_ZERO",
      explanation:
        `The drawer opened with ${fmt(input.openingFloatMinor)} and its count is $0.00, ` +
        `which usually means the count was never typed in. Correct the count on this ` +
        `drawer's page, then press Send to the books. Nothing was recorded.`,
    };
  }

  // How much physically leaves the drawer for the safe / deposit. GW-090: a
  // drawer counted BELOW its float gives nothing to the safe at close. It is
  // still booked: what is left stays in the drawer, 10110 ends at the counted
  // cash, and over/short is counted minus expected like any other close. (A
  // low drawer is not always a short one: too much dropped to the safe leaves
  // it low while every dollar is accounted for.)
  const removedMinor = input.floatStaysInDrawer
    ? Math.max(0, input.countedMinor - input.openingFloatMinor)
    : input.countedMinor;
  const floatLowByMinor = input.floatStaysInDrawer
    ? Math.max(0, input.openingFloatMinor - input.countedMinor)
    : 0;

  // Fix Phase 2.4 (G-12 / F-02-1). Until now only `removedMinor` (what was in
  // the drawer at close) reached the safe in the books, so every dollar
  // dropped mid-shift stayed in 10110 for good and 10100 was short by it. The
  // drops are physically in the safe already; book them there now.
  const toSafeMinor = removedMinor + input.dropsMinor;

  const lines: JournalLineDraft[] = [];
  let n = 1;

  if (toSafeMinor > 0) {
    // THE SAFE, NOT THE DEPOSIT (D-77). Until books-98 this line debited
    // 10400 Undeposited Funds while its own description said "to safe" - the
    // text and the account disagreed, and the account was the wrong one. Cash
    // pulled from a drawer at close is in the STORE SAFE; it is not on its way
    // to the bank until it has been counted into a sealed bag. 10400 now means
    // exactly one thing: money in a sealed bag, committed to a deposit.
    lines.push(
      line(
        n++,
        VAULT_ACCOUNT,
        toSafeMinor,
        input.dropsMinor > 0
          ? `Cash from ${input.registerName} to safe (incl. ${fmt(input.dropsMinor)} dropped during the shift)`
          : `Cash from ${input.registerName} to safe`,
      ),
    );
  }

  // The till is relieved of everything that left it: the takings that went to
  // the safe at close, the drops that went to the safe during the shift, AND
  // the shortage that never existed in the first place. Over a shift this is
  // exactly the cash sales, so 10110 ends where it started (the float) - or,
  // when the drawer closed below its float, at the cash actually left in it.
  const tillCredit = toSafeMinor - overShortMinor;
  if (tillCredit !== 0) {
    lines.push(line(n++, TILLS_ACCOUNT, -tillCredit, `Relieve ${input.registerName}`));
  }

  if (overShortMinor !== 0) {
    // 50920 is an income account. A drawer that is OVER is a credit (a small
    // gain); a drawer that is SHORT is a debit (a small loss).
    lines.push(
      line(
        n++,
        OVER_SHORT_ACCOUNT,
        -overShortMinor,
        overShortMinor > 0
          ? `${input.registerName} over by ${fmt(overShortMinor)}`
          : `${input.registerName} short by ${fmt(Math.abs(overShortMinor))}`,
      ),
    );
  }

  if (lines.length === 0) {
    return {
      kind: "no_entry",
      code: "TILL_CLOSE_NOTHING_MOVED",
      explanation:
        `${input.registerName} took no cash and counted exactly its float, so no ` +
        `money moved and there is nothing to record. The shift still closed.`,
    };
  }

  const overShortText =
    overShortMinor === 0
      ? "the drawer counted exactly right"
      : overShortMinor > 0
        ? `the drawer was OVER by ${fmt(overShortMinor)}`
        : `the drawer was SHORT by ${fmt(Math.abs(overShortMinor))}`;

  return {
    kind: "journal",
    explanation:
      `${fmt(toSafeMinor)} went from ${input.registerName} to the safe` +
      (input.dropsMinor > 0
        ? ` (${fmt(removedMinor)} at close and ${fmt(input.dropsMinor)} in drops during the shift)`
        : "") +
      `, and ` +
      `${overShortText}. The cash sales themselves were already recorded one ` +
      `entry per sale as they were rung; this entry only moves the money that ` +
      `is physically in the drawer.` +
      (floatLowByMinor > 0
        ? ` The drawer was left with ${fmt(input.countedMinor)}, which is ` +
          `${fmt(floatLowByMinor)} below its ${fmt(input.openingFloatMinor)} float. If it was ` +
          `topped back up from the safe, that ${fmt(floatLowByMinor)} still needs its own entry ` +
          `(Tills up, Vault down).`
        : ""),
    journal: {
      entityCode: "greenway",
      journalDate: input.journalDate,
      sourceKind: "bank",
      sourceRef: input.sourceRef ?? null,
      memo: `Close ${input.registerName} — ${overShortText}`,
      lines,
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * 5b) SEALING THE DEPOSIT BAG — the safe layer's second leg (books-98)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Michael: "The end of the day, the safe money goes into the deposit bag with
 * an id."
 *
 * This is the entry that was missing entirely before books-98. Closing a till
 * now leaves cash in 10100 Vault (the safe). It does not become "undeposited
 * funds" until somebody counts it into a numbered bag and seals it. THAT is
 * what this books:
 *
 *     DEBIT  10400 Undeposited Funds   (money committed to a deposit)
 *     CREDIT 10100 Vault               (money that left the safe)
 *
 * WHY THE TWO LEGS ARE SEPARATE ENTRIES. Three tills close at three different
 * times, by three different people. One bag is sealed once, at the end of the
 * day, by one person. Collapsing both legs into the close entry would force
 * the books to claim a deposit was committed at 4pm when the bag was not
 * sealed until 9pm, and would make it impossible to say which drawers a bag
 * contains. The safe is the join point — exactly as Oracle Xstore does it,
 * where "Deposits from the reconciled till are made to the store safe" and the
 * bank deposit is prepared FROM THE SAFE, not from any one till.
 *
 * ── DELIBERATE LIMIT (rule 133f) ─────────────────────────────────────────────
 * This does NOT verify the bag total against the day's till closes. A bag can
 * legitimately hold less than the safe holds — Michael keeps a float in the
 * safe, and a bag sealed on Tuesday may carry Monday's cash too. Bag-to-day
 * attribution is FIFO's job (deposit-fifo-core), keyed on the bag id. What
 * this function refuses is only what it can actually see: a bag with no id,
 * and an amount that is not real money.
 */

export type SealBagInput = {
  readonly journalDate: string;
  /** The bag's printed id. Required: a bag with no id cannot be traced. */
  readonly bagNo: string | null | undefined;
  /** What was counted into the bag, in cents. */
  readonly amountMinor: number;
  readonly sourceRef?: string | null;
};

export function buildSealBagJournal(input: SealBagInput): RegisterCashResult {
  const bagNo = normaliseBagNo(input.bagNo);
  if (bagNo === null) {
    return {
      kind: "refused",
      code: "BAG_NO_ID",
      explanation:
        "This bag has no id. The id is the only thing that ties a sealed bag " +
        "to the deposit the bank confirms days later, so a bag without one " +
        "cannot be matched and nothing was recorded. Write the bag number " +
        "down, then seal it again.",
    };
  }

  const bad = validateBagAmount(input.amountMinor);
  if (bad !== null) {
    return { kind: "refused", code: bad.code, explanation: bad.message };
  }

  return {
    kind: "journal",
    explanation:
      `${fmt(input.amountMinor)} was counted out of the safe and sealed into ` +
      `bag ${bagNo}. The money has not reached the bank yet — this entry only ` +
      `says it is committed to a deposit and is no longer available to spend ` +
      `from the safe.`,
    journal: {
      entityCode: "greenway",
      journalDate: input.journalDate,
      sourceKind: "bank",
      sourceRef: input.sourceRef ?? null,
      memo: `Seal deposit bag ${bagNo}`,
      lines: [
        line(1, UNDEPOSITED_ACCOUNT, input.amountMinor, `Sealed into bag ${bagNo}`),
        line(2, VAULT_ACCOUNT, -input.amountMinor, `Cash out of safe into bag ${bagNo}`),
      ],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * 5c) THE SUPPLY RUN — cash out of the master till against a receipt
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Michael: "Sometimes my employees need to run to the store and buy some
 * supplies, so they take cash from the master, and replace it with a receipt.
 * How do we account for this and replace the receipt with cash again?"
 *
 * There are TWO events here, not one, and the whole answer turns on that.
 *
 * EVENT 1 — cash leaves, nothing has been bought yet. The employee is holding
 * the company's money. That is not an expense: nobody knows yet what was
 * bought, or whether anything was. It is a receivable from a named person.
 *
 *     DEBIT  12100 Employee Advances Receivable
 *     CREDIT 10100 Vault
 *
 * EVENT 2 — the employee comes back with a receipt and the change. NOW the
 * expense is known, because the receipt says what it was.
 *
 *     DEBIT  <the expense account the receipt maps to>
 *     DEBIT  10100 Vault                         (the change handed back)
 *     CREDIT 12100 Employee Advances Receivable  (the advance is settled)
 *
 * WHY NOT JUST EXPENSE IT AT STEP 1. Because between step 1 and step 2 the
 * books would be wrong in a way nothing could detect: an expense recorded for
 * a purchase that had not happened, against an account nobody chose, for an
 * amount that is about to change when the employee brings back $6.13 in
 * change. If the employee never comes back with a receipt, 12100 is the
 * account that still says so — out loud, with a name on it. An expense booked
 * at step 1 says nothing and is never followed up.
 *
 * THE RECEIPT IS NOT MONEY. A receipt sitting in the till is evidence, not
 * cash. That is why the drawer still counts SHORT until step 2 is booked, and
 * why 12100 exists: it is the ledger's way of saying "this money is out with a
 * named person", which is precisely the question an auditor asks.
 *
 * ── DELIBERATE LIMIT (rule 133f) ─────────────────────────────────────────────
 * This builder does the CASH legs only. It does not choose the expense account
 * at step 2 — receipt-category-core already classifies a receipt, and picking
 * the account in two places would let the two drift (rule 25). The caller
 * passes the account it decided on.
 */

/** Employee Advances Receivable. Cash that is out with a named person. */
export const EMPLOYEE_ADVANCE_ACCOUNT = "12100";

export type SupplyAdvanceInput = {
  readonly journalDate: string;
  /** Who took the cash. Named, because the balance is a claim on a person. */
  readonly employeeName: string;
  readonly amountMinor: number;
  readonly sourceRef?: string | null;
};

/** EVENT 1: cash leaves the master till with an employee. */
export function buildSupplyAdvanceJournal(
  input: SupplyAdvanceInput,
): RegisterCashResult {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    return {
      kind: "refused",
      code: "ADVANCE_BAD_AMOUNT",
      explanation:
        "The cash taken must be a whole number of cents and more than zero. " +
        "Nothing was recorded.",
    };
  }

  const who = input.employeeName.trim();
  if (who === "") {
    return {
      kind: "refused",
      code: "ADVANCE_NO_EMPLOYEE",
      explanation:
        "This advance has no name on it. The whole point of the entry is to " +
        "record WHO is holding the money, so an unnamed advance cannot be " +
        "recorded. Enter the employee, then take the cash.",
    };
  }

  return {
    kind: "journal",
    explanation:
      `${fmt(input.amountMinor)} left the master till with ${who}. This is NOT ` +
      `an expense yet — it is money owed back to the business until a receipt ` +
      `and the change come back. The drawer will count short by this amount ` +
      `until then, and that is correct.`,
    journal: {
      entityCode: "greenway",
      journalDate: input.journalDate,
      sourceKind: "bank",
      sourceRef: input.sourceRef ?? null,
      memo: `Cash advance to ${who} — supply run`,
      lines: [
        line(1, EMPLOYEE_ADVANCE_ACCOUNT, input.amountMinor, `Advance to ${who}`),
        line(2, VAULT_ACCOUNT, -input.amountMinor, "Cash out of safe"),
      ],
    },
  };
}

export type SupplySettleInput = {
  readonly journalDate: string;
  readonly employeeName: string;
  /** What was advanced at event 1. */
  readonly advancedMinor: number;
  /** What the receipt totals. */
  readonly receiptMinor: number;
  /** The expense account the receipt maps to. Chosen by the caller. */
  readonly expenseAccount: string;
  readonly sourceRef?: string | null;
};

/** EVENT 2: the receipt and the change come back; the advance is settled. */
export function buildSupplySettleJournal(
  input: SupplySettleInput,
): RegisterCashResult {
  for (const [label, v] of [
    ["advance", input.advancedMinor],
    ["receipt total", input.receiptMinor],
  ] as const) {
    if (!Number.isInteger(v) || v < 0) {
      return {
        kind: "refused",
        code: "SETTLE_BAD_AMOUNT",
        explanation:
          `The ${label} must be a whole number of cents and cannot be ` +
          "negative. Nothing was recorded.",
      };
    }
  }

  const changeMinor = input.advancedMinor - input.receiptMinor;

  // The receipt is bigger than the advance: the employee spent their own
  // money. That is a real thing that happens, but it is a REIMBURSEMENT, not a
  // settlement, and it is owed OUT rather than back IN. Refusing here is
  // deliberate: silently flipping the sign would book a negative change line
  // and hide the fact that the business now owes the employee money.
  if (changeMinor < 0) {
    return {
      kind: "refused",
      code: "SETTLE_RECEIPT_EXCEEDS_ADVANCE",
      explanation:
        `The receipt is ${fmt(input.receiptMinor)} but only ` +
        `${fmt(input.advancedMinor)} was taken from the till, so ` +
        `${fmt(Math.abs(changeMinor))} came out of ` +
        `${input.employeeName.trim()}'s own pocket. That is a reimbursement ` +
        `owed TO the employee, not change owed back to the till, and it is ` +
        `recorded as a bill to be paid rather than here. Nothing was recorded.`,
    };
  }

  const lines: JournalLineDraft[] = [];
  let n = 1;

  if (input.receiptMinor > 0) {
    lines.push(
      line(n++, input.expenseAccount, input.receiptMinor, "Supplies purchased"),
    );
  }
  if (changeMinor > 0) {
    lines.push(line(n++, VAULT_ACCOUNT, changeMinor, "Change returned to safe"));
  }
  if (input.advancedMinor > 0) {
    lines.push(
      line(
        n++,
        EMPLOYEE_ADVANCE_ACCOUNT,
        -input.advancedMinor,
        `Advance to ${input.employeeName.trim()} settled`,
      ),
    );
  }

  if (lines.length === 0) {
    return {
      kind: "no_entry",
      code: "SETTLE_NOTHING_TO_SETTLE",
      explanation:
        "There was no advance and no receipt, so there is nothing to settle.",
    };
  }

  return {
    kind: "journal",
    explanation:
      `${input.employeeName.trim()} spent ${fmt(input.receiptMinor)} and ` +
      `returned ${fmt(changeMinor)} in change. The advance is now settled and ` +
      `12100 is back to zero for this trip — the expense is on the books at ` +
      `the amount the receipt actually says.`,
    journal: {
      entityCode: "greenway",
      journalDate: input.journalDate,
      sourceKind: "bank",
      sourceRef: input.sourceRef ?? null,
      memo: `Settle supply run — ${input.employeeName.trim()}`,
      lines,
    },
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 6) Q3 — SWAPPING BILLS AT THE MASTER TILL
 * ═══════════════════════════════════════════════════════════════════════════ */

export type BillSwapInput = {
  readonly amountMinor: number;
  /** Denominations handed TO the master till. */
  readonly given?: Partial<DenomCounts>;
  /** Denominations taken FROM the master till. */
  readonly received?: Partial<DenomCounts>;
};

/**
 * Michael: "Is there a journal entry for exchanging large bills for small
 * bills from the master till?"
 *
 * No — and this function exists to SAY no, loudly and in one place, rather
 * than leave a silence somebody later mistakes for a missing feature.
 */
export function buildBillSwapJournal(input: BillSwapInput): RegisterCashResult {
  if (input.given && input.received) {
    const g = denomTotalMinor(input.given);
    const r = denomTotalMinor(input.received);
    if (g !== r) {
      return {
        kind: "refused",
        code: "SWAP_NOT_EQUAL",
        explanation:
          `That is not a swap. ${fmt(g)} went in and ${fmt(r)} came out, a ` +
          `difference of ${fmt(Math.abs(g - r))}. A change exchange must be equal ` +
          `on both sides; if cash genuinely moved, record it as a drop or a ` +
          `payout instead.`,
      };
    }
  }

  return {
    kind: "no_entry",
    code: "SWAP_NO_ACCOUNTING_EFFECT",
    explanation:
      `No journal entry, and none is needed. Trading ${fmt(input.amountMinor)} of ` +
      `large bills for the same ${fmt(input.amountMinor)} in small bills and coin ` +
      `does not change how much cash the business has, which account it sits in, ` +
      `or what it is worth. Denominations are an operational detail, not an ` +
      `economic event. The swap is still worth logging for drawer accountability ` +
      `— it just never reaches the ledger.`,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 7) Q4 — DOES EVERY SALE GET AN ENTRY?
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Answered in code, not in prose: `sale-journal-core.ts` sets
 * TILL_ACCOUNT = "10110" and debits it once per sale. This constant re-states
 * that fact next to the till accounting so the two cannot drift apart, and a
 * test asserts the two files still agree.
 */
export const SALES_POST_PER_SALE = true;

export const SALES_POSTING_EXPLANATION =
  "Every sale posts its own journal entry the moment it is rung, debiting " +
  "10110 Cash on Hand — Tills for the cash taken. There is no second entry at " +
  "the end of the shift that repeats the sales — that would count the same " +
  "money twice. The shift-end entry is the CLOSE: it moves the physical cash " +
  "out of the drawer and records any over or short.";

/* ═══════════════════════════════════════════════════════════════════════════
 * 8) small helpers
 * ═══════════════════════════════════════════════════════════════════════════ */

function line(
  lineNo: number,
  accountCode: string,
  amountCents: number,
  description: string,
): JournalLineDraft {
  return { lineNo, accountCode, entityCode: "greenway", amountCents, costClass: "none", description };
}

/** $#,##0.00 from integer cents. Local so this module stays dependency-light. */
function fmt(minor: number): string {
  const neg = minor < 0;
  const s = (Math.abs(minor) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${neg ? "-" : ""}$${s}`;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 9) SELF-TEST (rule 26)
 * ═══════════════════════════════════════════════════════════════════════════ */

export function __runRegisterCashJournalTests(): void {
  const ok = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`register-cash-journal-core: ${msg}`);
  };
  const sum = (j: JournalDraft) => j.lines.reduce((s, l) => s + l.amountCents, 0);

  /* Michael's real till: 5 tens, 10 fives, 50 ones, one roll each of
     quarters/dimes/nickels/pennies = $167.50. */
  const till: Partial<DenomCounts> = {
    tens: 5, fives: 10, ones: 50, quarters: 40, dimes: 50, nickels: 40, pennies: 50,
  };
  ok(denomTotalMinor(till) === 16_750, "Michael's stated till mix is $167.50");

  /* His master till, as corrected to 100 nickels. */
  const master: Partial<DenomCounts> = {
    tens: 32, fives: 64, ones: 318, quarters: 95, dimes: 120, nickels: 100, pennies: 125,
  };
  ok(denomTotalMinor(master) === 100_000, "the corrected master mix is exactly $1,000.00");

  /* The ORIGINAL master mix (90 nickels) was 50 cents short. The reconciler
     must catch that, because it did. */
  const bad = { ...master, nickels: 90 };
  const rec = reconcileDenominations(bad, 100_000);
  ok(!rec.agrees && rec.differenceMinor === -50, "90 nickels is caught as 50 cents short");

  /* Q1 — open from the vault. */
  const open = buildTillOpenJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    floatMinor: 16_750, counts: till, fromVault: true,
  });
  ok(open.kind === "journal", "opening from the vault posts a transfer");
  if (open.kind === "journal") {
    ok(sum(open.journal) === 0, "the open entry balances");
    ok(open.journal.lines.length === 2, "vault to till is two lines");
    const till10110 = open.journal.lines.find((l) => l.accountCode === TILLS_ACCOUNT);
    ok(!!till10110 && till10110.amountCents === 16_750, "10110 is DEBITED the float");
    const vault = open.journal.lines.find((l) => l.accountCode === VAULT_ACCOUNT);
    ok(!!vault && vault.amountCents === -16_750, "10100 is CREDITED the float");
  }

  /* Q1 — float that never moved books nothing, and says so. */
  const stays = buildTillOpenJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    floatMinor: 16_750, fromVault: false,
  });
  ok(stays.kind === "no_entry", "a float that stayed in the drawer posts nothing");
  ok(stays.explanation.length > 40, "and it explains why, rather than going quiet");

  /* Q1 — denominations that disagree are refused, not averaged. */
  const mism = buildTillOpenJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    floatMinor: 16_750, counts: { ...till, nickels: 0 }, fromVault: true,
  });
  ok(mism.kind === "refused", "a denomination mismatch refuses the open");

  /* Q2 — a clean close: $167.50 float, $500 cash sales, no drops, counts right. */
  const clean = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 50_000, dropsMinor: 0,
    countedMinor: 66_750, floatStaysInDrawer: true,
  });
  ok(clean.kind === "journal", "a clean close posts");
  if (clean.kind === "journal") {
    ok(sum(clean.journal) === 0, "the close entry balances");
    // books-98 / D-77: the takings go to the SAFE (10100), not straight to
    // 10400. They only reach Undeposited Funds when a bag is sealed.
    const vault = clean.journal.lines.find((l) => l.accountCode === VAULT_ACCOUNT);
    ok(!!vault && vault.amountCents === 50_000, "exactly the takings go to the safe");
    ok(
      !clean.journal.lines.some((l) => l.accountCode === UNDEPOSITED_ACCOUNT),
      "a till close never touches 10400 - only sealing a bag does",
    );
    const tl = clean.journal.lines.find((l) => l.accountCode === TILLS_ACCOUNT);
    ok(!!tl && tl.amountCents === -50_000, "10110 is relieved of the takings");
    ok(
      !clean.journal.lines.some((l) => l.accountCode === OVER_SHORT_ACCOUNT),
      "a drawer that counts right never touches 50920",
    );
  }

  /* Q2 — SHORT by $5. 50920 must be DEBITED (a loss). */
  const short = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 50_000, dropsMinor: 0,
    countedMinor: 66_250, floatStaysInDrawer: true,
  });
  ok(short.kind === "journal", "a short close still posts");
  if (short.kind === "journal") {
    ok(sum(short.journal) === 0, "the short close balances");
    const os = short.journal.lines.find((l) => l.accountCode === OVER_SHORT_ACCOUNT);
    ok(!!os && os.amountCents === 500, "a $5 shortage DEBITS 50920");
  }

  /* Q2 — OVER by $5. 50920 must be CREDITED (a gain). */
  const over = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 50_000, dropsMinor: 0,
    countedMinor: 67_250, floatStaysInDrawer: true,
  });
  if (over.kind === "journal") {
    const os = over.journal.lines.find((l) => l.accountCode === OVER_SHORT_ACCOUNT);
    ok(!!os && os.amountCents === -500, "a $5 overage CREDITS 50920");
    ok(sum(over.journal) === 0, "the over close balances");
  }

  /* Q2 — whole drawer to the safe: the float goes too. */
  const whole = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 50_000, dropsMinor: 0,
    countedMinor: 66_750, floatStaysInDrawer: false,
  });
  if (whole.kind === "journal") {
    const und = whole.journal.lines.find((l) => l.accountCode === VAULT_ACCOUNT);
    ok(!!und && und.amountCents === 66_750, "the whole drawer, float included, goes to the safe");
    ok(sum(whole.journal) === 0, "it still balances");
  }

  /* Q2 — drops already removed are not taken out twice. */
  const dropped = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 50_000, dropsMinor: 20_000,
    countedMinor: 46_750, floatStaysInDrawer: true,
  });
  ok(dropped.kind === "journal", "a dropped shift still posts");
  if (dropped.kind === "journal") {
    ok(
      !dropped.journal.lines.some((l) => l.accountCode === OVER_SHORT_ACCOUNT),
      "a drawer that dropped $200 mid-shift and counts right is not short",
    );
    ok(sum(dropped.journal) === 0, "the dropped-shift close balances");
    // Fix Phase 2.4 (G-12 / F-02-1): the missing assertion. The sales debited
    // 10110 by $500.00; the close must credit it by the same $500.00 (takings
    // $300.00 + drops $200.00), so the till's net for the shift is zero, and
    // the safe receives all $500.00.
    const tl = dropped.journal.lines.find((l) => l.accountCode === TILLS_ACCOUNT);
    ok(!!tl && tl.amountCents === -50_000, "10110 is relieved of the cash sales, drops included");
    ok(50_000 + (tl?.amountCents ?? 0) === 0, "net 10110 for a dropped shift (sales + close) is zero");
    const v = dropped.journal.lines.find((l) => l.accountCode === VAULT_ACCOUNT);
    ok(!!v && v.amountCents === 50_000, "10100 receives the takings AND the drops");
  }

  /* Fix Phase 2.4 - a dropped shift that is SHORT: the shortage goes to 50920,
     the till is still relieved of exactly the cash sales. */
  const droppedShort = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 50_000, dropsMinor: 20_000,
    countedMinor: 46_150, floatStaysInDrawer: true,
  });
  ok(droppedShort.kind === "journal", "a short dropped shift posts");
  if (droppedShort.kind === "journal") {
    const tl = droppedShort.journal.lines.find((l) => l.accountCode === TILLS_ACCOUNT);
    const v = droppedShort.journal.lines.find((l) => l.accountCode === VAULT_ACCOUNT);
    const os = droppedShort.journal.lines.find((l) => l.accountCode === OVER_SHORT_ACCOUNT);
    ok(!!tl && tl.amountCents === -50_000, "short dropped shift: 10110 relieved of the cash sales");
    ok(!!v && v.amountCents === 49_400, "short dropped shift: 10100 gets takings + drops less the shortage");
    ok(!!os && os.amountCents === 600, "short dropped shift: $6.00 short DEBITS 50920");
    ok(sum(droppedShort.journal) === 0, "short dropped shift balances");
  }

  /* Fix Phase 2.4 - everything dropped, drawer counted exactly its float:
     the drops alone still reach the safe (no silent no_entry). */
  const allDropped = buildTillCloseJournal({
    journalDate: "2026-11-02", registerName: "Register 1",
    openingFloatMinor: 16_750, cashSalesMinor: 30_000, dropsMinor: 30_000,
    countedMinor: 16_750, floatStaysInDrawer: true,
  });
  ok(allDropped.kind === "journal", "a shift whose takings were all dropped still posts the drops");
  if (allDropped.kind === "journal") {
    const v = allDropped.journal.lines.find((l) => l.accountCode === VAULT_ACCOUNT);
    ok(!!v && v.amountCents === 30_000, "all-dropped shift: 10100 gets the drops");
    ok(allDropped.explanation.includes("$300.00 in drops"), "all-dropped shift: the explanation names the drops");
  }

  /* Q3 — a swap posts nothing, and explains itself. */
  const swap = buildBillSwapJournal({
    amountMinor: 10_000,
    given: { hundreds: 1 },
    received: { twenties: 2, tens: 4, fives: 2, ones: 10 },
  });
  ok(swap.kind === "no_entry", "an equal swap posts nothing");
  ok(swap.explanation.includes("$100.00"), "and it states the amount it did not book");

  /* Q3 — an UNEQUAL swap is not a swap at all. */
  const badSwap = buildBillSwapJournal({
    amountMinor: 10_000, given: { hundreds: 1 }, received: { twenties: 2 },
  });
  ok(badSwap.kind === "refused", "an unequal exchange is refused, not booked as a swap");

  /* Guard rails. */
  ok(
    buildTillOpenJournal({
      journalDate: "2026-11-02", registerName: "R1", floatMinor: -1, fromVault: true,
    }).kind === "refused",
    "a negative float is refused",
  );
  /* GW-090 - below the float is booked; a $0.00 count is asked about. */
  const low = (cashSalesMinor: number, dropsMinor: number, countedMinor: number) =>
    buildTillCloseJournal({
      journalDate: "2026-11-02", registerName: "R1", openingFloatMinor: 16_750,
      cashSalesMinor, dropsMinor, countedMinor, floatStaysInDrawer: true,
    });
  for (const [sales, drops, counted, overShort] of [
    [0, 0, 1_965, -14_785],
    [50_000, 20_000, 10_000, -36_750],
    [294_680, 311_000, 14_785, 14_355],
    [30_000, 40_000, 6_750, 0],
  ] as const) {
    const r = low(sales, drops, counted);
    ok(r.kind === "journal", "a drawer below its float is booked");
    if (r.kind !== "journal") continue;
    const at = (code: string) =>
      r.journal.lines.filter((l) => l.accountCode === code).reduce((t, l) => t + l.amountCents, 0);
    ok(sum(r.journal) === 0, "the below-float close balances");
    ok(at(VAULT_ACCOUNT) === drops, "only the drops reach the safe");
    ok(at(OVER_SHORT_ACCOUNT) === -overShort, "over/short is counted minus expected");
    ok(16_750 + sales + at(TILLS_ACCOUNT) === counted, "10110 ends at the cash in the drawer");
    ok(r.explanation.includes("below its $167.50 float"), "the low float is said out loud");
  }
  const zero = low(50_000, 0, 0);
  ok(zero.kind === "refused" && zero.code === "TILL_CLOSE_COUNT_ZERO", "a $0.00 count is asked about");
}

/**
 * BK3 / C-02: the figure handed to gl_submit_journal as p_expected_cents for a till
 * close. The ledger compares it with the entry's size (half the sum of |lines|), so
 * this is that size minus the over/short line: the gap the ledger sees is exactly the
 * drawer's over/short, and TILL-CLOSE's $5.00 tolerance decides post vs draft.
 */
export function tillCloseExpectedCents(
  lines: ReadonlyArray<{ accountCode: string; amountCents: number }>,
): number {
  const size = lines.reduce((t, l) => t + Math.abs(l.amountCents), 0) / 2;
  const overShort = lines.find((l) => l.accountCode === OVER_SHORT_ACCOUNT)?.amountCents ?? 0;
  return size - Math.abs(overShort);
}
