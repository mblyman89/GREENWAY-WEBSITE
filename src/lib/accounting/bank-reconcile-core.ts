/**
 * src/lib/accounting/bank-reconcile-core.ts   (GW-039)
 *
 * PURE rules for Bank & Reconcile, tab Reconcile: which accounts have a
 * statement, which date is allowed, what the leftover lines mean, and what to
 * do next. The arithmetic is in the database (gl_bank_reconcile, 0405); nothing
 * here works out a balance a second time.
 */

import { dollarsToCents } from "./ledger-core";
import { ROLE_TO_CASH_ACCOUNT } from "./bank-expense-core";
import { formatCents } from "./bank-match-core";

/** The day the real books start. Months before it are practice and are cleared by the year-end step. */
export const REAL_BOOKS_START = "2027-01-01";
/** Lines shown per group before the screen says how many more there are. */
export const SHOWN_PER_GROUP = 100;

export type StatementAccount = { accountId: string; label: string; code: string; books: string; isCard: boolean; isAtm: boolean };
export type AccountIn = { accountId: string; name: string; mask: string | null; role: string | null; booksEntity: string | null; active: boolean };

const BUSINESS_BOOKS: readonly string[] = ["greenway", "atm", "landholding"];

/** Business accounts only. A personal card or account proves nothing about these books. */
export function statementAccounts(all: readonly AccountIn[]): StatementAccount[] {
  return all.flatMap((a) => {
    const role = a.role?.trim().toLowerCase() ?? "";
    const code = Object.prototype.hasOwnProperty.call(ROLE_TO_CASH_ACCOUNT, role) ? ROLE_TO_CASH_ACCOUNT[role] : undefined;
    if (!a.active || !code || !a.booksEntity || !BUSINESS_BOOKS.includes(a.booksEntity)) return [];
    return [{ accountId: a.accountId, label: `${a.name}${a.mask ? ` ••${a.mask}` : ""}`, code, books: a.booksEntity, isCard: code === "33000", isAtm: code === "10300" }];
  }).sort((x, y) => x.code.localeCompare(y.code) || x.label.localeCompare(y.label));
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
function asDay(day: string): Date | null {
  if (!ISO.test(day)) return null;
  const d = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || iso(d) !== day ? null : d;
}
export function dayBefore(day: string): string {
  const d = asDay(day);
  if (!d) return day;
  d.setUTCDate(d.getUTCDate() - 1);
  return iso(d);
}
/** The last day of the month before `today`. */
export const lastMonthEnd = (today: string): string => dayBefore(`${today.slice(0, 7)}-01`);

/** Why this date can't be reconciled, in words. Null when it can. */
export function statementDateProblem(day: string, cutover: string, today: string): string | null {
  if (!asDay(day)) return "Pick the closing date printed on the statement.";
  const opening = dayBefore(cutover);
  if (day < opening) return `These books begin on ${cutover}. The earliest statement that can be reconciled is the one that closed on ${opening}.`;
  if (day >= today) return "That statement has not closed yet. Pick a day before today.";
  return null;
}

/**
 * The first day the statement covers. It only labels the period (the balance
 * counts everything up to the closing date), and it is worked out from the
 * closing date so running the same statement twice lands on the same record.
 */
export function periodStartFor(end: string, cutover: string): string {
  if (end < cutover) return end;
  const next = asDay(end)!;
  next.setUTCDate(next.getUTCDate() + 1);
  let start: string;
  if (next.getUTCDate() === 1) start = `${end.slice(0, 7)}-01`;
  else {
    // A card statement that closed on the 17th began on the 18th of the month before.
    const lastOfPrev = Number(lastMonthEnd(end).slice(8));
    const day = Number(end.slice(8)) + 1;
    start = day > lastOfPrev ? `${end.slice(0, 7)}-01` : `${lastMonthEnd(end).slice(0, 7)}-${String(day).padStart(2, "0")}`;
  }
  return start < cutover ? cutover : start;
}

/** What was typed, in cents. For a card this is the amount owed; a credit balance is typed with a minus. */
export function closingCents(text: string): number | null {
  return text.trim() === "" ? null : dollarsToCents(text);
}

// ------------------------------------------------------ the leftover lines ----

export type RecWhy = "no_entry" | "entry_dated_later" | "not_at_bank" | "machine_cash" | "cancelled";
export type RecItem = { itemId: string; date: string; label: string; sourceRef: string | null; cents: number; why: RecWhy };
export type RecGroup = { why: RecWhy; title: string; help: string; mustFix: boolean; count: number; cents: number; items: RecItem[] };

const GROUPS: readonly { why: RecWhy; title: string; help: string; mustFix: boolean }[] = [
  { why: "no_entry", mustFix: true, title: "At the bank, with no entry in the books", help: "Each one needs an entry. File or match it, then run this again. Sign-off waits for all of these." },
  { why: "not_at_bank", mustFix: false, title: "In the books, not at the bank yet", help: "Checks nobody has cashed and deposits still on the way. A few days is normal. One that is weeks old is worth a look: it may be entered twice, or never sent." },
  { why: "entry_dated_later", mustFix: false, title: "At the bank, but the entry is dated after this statement", help: "The entry exists, in the next period. Nothing to do unless the date is wrong." },
  { why: "machine_cash", mustFix: false, title: "Cash inside the ATM", help: "The ATM account in the books includes the bills in the machine. The bank does not have those." },
  { why: "cancelled", mustFix: false, title: "Entries that were reversed", help: "Each one and its reversal add up to zero." },
];

export function groupItems(items: readonly RecItem[]): RecGroup[] {
  return GROUPS.flatMap((g) => {
    const mine = items.filter((i) => i.why === g.why);
    return mine.length === 0 ? [] : [{ ...g, count: mine.length, cents: mine.reduce((s, i) => s + i.cents, 0), items: mine.slice(0, SHOWN_PER_GROUP) }];
  });
}

// ---------------------------------------------------------------- the result ----

export type RecRow = {
  id: string; accountId: string; periodEnd: string; closingCents: number; ledgerCents: number;
  inBankCents: number; inBooksCents: number; differenceCents: number; unrecorded: number; signedOffAt: string | null;
};
export type RecView = { tone: "done" | "ready" | "work"; headline: string; next: string; lines: { label: string; cents: number }[]; canSign: boolean };

export function recView(r: RecRow, isCard: boolean, openingPosted: boolean): RecView {
  // A card balance is a credit in the books. On screen it is what you owe, as the statement prints it.
  const show = (c: number) => (isCard ? 0 - c : c);
  const lines = [
    { label: isCard ? "Owed, in the books" : "Balance in the books", cents: show(r.ledgerCents) },
    { label: "At the bank, not in the books", cents: show(r.inBankCents) },
    { label: "In the books, not at the bank", cents: show(-r.inBooksCents) },
    { label: "What the statement should say", cents: show(r.ledgerCents + r.inBankCents - r.inBooksCents) },
    { label: "What the statement says", cents: show(r.closingCents) },
    { label: "Difference", cents: show(r.differenceCents) },
  ];
  const n = `${r.unrecorded} bank line${r.unrecorded === 1 ? "" : "s"}`;
  if (r.signedOffAt) return { tone: "done", canSign: false, lines, headline: "Signed off.", next: "Nothing to do. Running it again removes the sign-off, because it was for these numbers." };
  if (r.differenceCents !== 0) {
    const nine = r.differenceCents % 9 === 0 ? " The amount divides by 9, which often means two digits were swapped." : "";
    const next = openingPosted
      ? `Check the date and the number you typed first. Then look for a statement line that is missing from the lists below, or an opening balance that is off.${nine} Never enter an adjustment to make it fit.`
      : "The opening balance for these books is not posted yet, so this cannot agree. Post it on Books, Conversion, then run this again.";
    return { tone: "work", canSign: false, lines, headline: `Off by ${formatCents(Math.abs(r.differenceCents))}.`, next };
  }
  if (r.unrecorded > 0) return { tone: "work", canSign: false, lines, headline: `The numbers agree, but ${n} ${r.unrecorded === 1 ? "has" : "have"} no entry.`, next: "The statement already includes those lines, so they do not show up as a difference. Give each one an entry, match it, then run this again." };
  return { tone: "ready", canSign: true, lines, headline: "It agrees to the penny.", next: "Look over what is not at the bank yet. If each one makes sense, sign off." };
}

// ------------------------------------------------------ what is still to do ----

export type UnreconciledAccount = { label: string; months: string[] };

/**
 * Months with no signed-off statement, per account. A statement counts
 * everything before it, so a later sign-off also covers the earlier months. A
 * card that closes mid-month covers the month its statement closed in. The
 * opening day (the day before the cut-over) is the first statement.
 */
export function unreconciledMonths(input: {
  accounts: readonly StatementAccount[]; signed: readonly { accountId: string; periodEnd: string }[];
  cutover: string; today: string; graceDays: number;
}): UnreconciledAccount[] {
  if (input.cutover < REAL_BOOKS_START) return [];
  const from = asDay(input.today)!;
  from.setUTCDate(from.getUTCDate() - input.graceDays);
  // The newest month that ended more than the grace days ago.
  const last = lastMonthEnd(iso(from)).slice(0, 7);
  return input.accounts.flatMap((a) => {
    const newest = input.signed.filter((s) => s.accountId === a.accountId).map((s) => s.periodEnd.slice(0, 7)).sort().pop() ?? "";
    const months: string[] = [];
    let m = dayBefore(input.cutover).slice(0, 7);
    while (m <= last) {
      if (m > newest) months.push(m);
      const [y, mm] = m.split("-").map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
    }
    return months.length ? [{ label: a.label, months }] : [];
  });
}

export function __runBankReconcileTests(): void {
  const ok = (what: string, cond: boolean) => { if (!cond) throw new Error(`bank-reconcile-core: ${what}`); };
  const acct = (over: Partial<AccountIn>): AccountIn => ({ accountId: "a", name: "Main", mask: "1", role: "main", booksEntity: "greenway", active: true, ...over });
  const list = statementAccounts([acct({ role: "credit", accountId: "c" }), acct({}), acct({ role: "credit", booksEntity: "personal" }), acct({ role: "loan" }), acct({ active: false }), acct({ role: "constructor" })]);
  ok("business accounts only", list.map((a) => a.code).join() === "10200,33000" && list[1].isCard);

  ok("month", periodStartFor("2027-01-31", "2027-01-01") === "2027-01-01" && periodStartFor("2027-02-28", "2027-01-01") === "2027-02-01");
  ok("card month", periodStartFor("2027-03-17", "2027-01-01") === "2027-02-18");
  ok("30 February", periodStartFor("2027-03-30", "2027-01-01") === "2027-03-01");
  ok("never before the books", periodStartFor("2027-01-17", "2027-01-01") === "2027-01-01");
  ok("opening day", periodStartFor("2026-12-31", "2027-01-01") === "2026-12-31");
  ok("dates", statementDateProblem("2026-12-30", "2027-01-01", "2027-02-01") !== null && statementDateProblem("2026-12-31", "2027-01-01", "2027-02-01") === null
    && statementDateProblem("2027-02-30", "2027-01-01", "2027-04-01") !== null && statementDateProblem("2027-02-01", "2027-01-01", "2027-02-01") !== null);
  ok("typed", closingCents("1,234.50") === 123450 && closingCents("") === null && closingCents("abc") === null && closingCents("-5") === -500);

  const row: RecRow = { id: "r", accountId: "a", periodEnd: "2027-01-31", closingCents: 90000, ledgerCents: 100000, inBankCents: -1500, inBooksCents: 8500, differenceCents: 0, unrecorded: 0, signedOffAt: null };
  ok("ready", recView(row, false, true).canSign);
  ok("sides line up", recView(row, false, true).lines[3].cents === 90000);
  ok("balanced is not finished", !recView({ ...row, unrecorded: 1 }, false, true).canSign && recView({ ...row, unrecorded: 1 }, false, true).headline.includes("1 bank line has"));
  ok("off", recView({ ...row, differenceCents: -270 }, false, true).next.includes("divides by 9") && recView({ ...row, differenceCents: 100 }, false, false).next.includes("opening balance"));
  ok("signed", recView({ ...row, signedOffAt: "x" }, false, true).tone === "done");
  const card = recView({ ...row, closingCents: -50000, ledgerCents: -50000, inBankCents: 0, inBooksCents: 0 }, true, true);
  ok("card reads as owed", card.lines[0].cents === 50000 && card.lines[4].cents === 50000 && Object.is(card.lines[5].cents, 0));

  const g = groupItems([{ itemId: "1", date: "2027-01-02", label: "x", sourceRef: null, cents: -5, why: "not_at_bank" }, { itemId: "2", date: "2027-01-02", label: "y", sourceRef: null, cents: -7, why: "no_entry" }]);
  ok("must-fix first", g.length === 2 && g[0].why === "no_entry" && g[0].mustFix && g[1].cents === -5);

  const due = (over: object) => unreconciledMonths({ accounts: list.slice(0, 1), signed: [], cutover: "2027-01-01", today: "2027-03-05", graceDays: 10, ...over });
  ok("practice asks for nothing", due({ cutover: "2026-11-01" }).length === 0);
  ok("opening day, then each month once 10 days have passed", due({})[0].months.join() === "2026-12,2027-01" && due({ today: "2027-03-11" })[0].months.length === 3);
  ok("a later one covers the earlier", due({ signed: [{ accountId: "a", periodEnd: "2027-01-17" }] }).length === 0);
  ok("another account's sign-off is not this one's", due({ signed: [{ accountId: "zz", periodEnd: "2027-01-31" }] }).length === 1);
}
