/**
 * src/lib/accounting/reports/budget-core.ts   (pure: no database, no React)   GAPS-1
 *
 * Michael, 2026-12-24: "I want the order to be finish the remaining pieces, the
 * eight places you outlined."
 * This is the sixth: a budget per account per month, compared with the books.
 *
 * The "actual" side is never worked out here. It is the Profit & Loss by Month
 * report's own figures (buildPlColumns), so a budget can never disagree with
 * the P&L. A budget is a plan: it is never posted and changes nothing else.
 */
import { buildPlColumns, centsToCsv, csvLines, monthColumns, type PlAccountFact, type PlLedgerLine, type PlSection } from "./pl-columns-core";
import { dollarsToCents } from "../ledger-core";

/** Account code to twelve monthly amounts in cents, January first. */
export type BudgetYear = Record<string, number[]>;

const LIMIT = 10_000_000_000; // $100 million in one month is a typing mistake

export function parseBudgetYear(raw: unknown): BudgetYear {
  const out: BudgetYear = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [code, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4,6}$/.test(code) || !Array.isArray(v) || v.length !== 12) continue;
    if (v.every((c) => Number.isSafeInteger(c) && Math.abs(c as number) <= LIMIT)) out[code] = v as number[];
  }
  return out;
}

/** Twelve typed boxes. All empty means "no budget for this account" (null). */
export function readBudgetRow(boxes: readonly string[]): { ok: true; months: number[] | null } | { ok: false; error: string } {
  if (boxes.length !== 12) return { ok: false, error: "Twelve months are needed." };
  if (boxes.every((b) => !b.trim())) return { ok: true, months: null };
  const months: number[] = [];
  for (const b of boxes) {
    const c = b.trim() ? dollarsToCents(b) : 0;
    if (c === null || Math.abs(c) > LIMIT) return { ok: false, error: `“${b.trim().slice(0, 20)}” could not be read as an amount. Type it like 1250 or 1250.00.` };
    months.push(c);
  }
  return { ok: true, months };
}

/** Split a yearly amount into twelve whole-cent months that add back exactly. */
export function spreadYear(totalCents: number): number[] {
  const base = Math.trunc(totalCents / 12);
  const left = totalCents - base * 12;
  return Array.from({ length: 12 }, (_, i) => base + (i < Math.abs(left) ? Math.sign(left) : 0));
}

export type BudgetRow = {
  code: string;
  name: string;
  budgetCents: number;
  actualCents: number;
  /** Actual less budget. */
  differenceCents: number;
  /** Good for the store: more income or less cost than planned. null when equal. */
  good: boolean | null;
};
export type BudgetSection = { key: PlSection["key"]; title: string; rows: BudgetRow[]; total: BudgetRow };
export type BudgetReport = { sections: BudgetSection[]; net: BudgetRow; problems: string[]; notes: string[]; budgetedAccounts: number };

const TYPE_TO_SECTION: Readonly<Record<string, PlSection["key"]>> = { income: "sales", cogs: "cogs", expense: "expenses", other_income: "other_income", other_expense: "other_expense" };
const IS_INCOME: Readonly<Record<PlSection["key"], boolean>> = { sales: true, cogs: false, expenses: false, other_income: true, other_expense: false };

export function isBudgetAccount(a: { type: string }): boolean {
  return a.type in TYPE_TO_SECTION;
}

function row(code: string, name: string, budgetCents: number, actualCents: number, income: boolean): BudgetRow {
  const differenceCents = actualCents - budgetCents;
  return { code, name, budgetCents, actualCents, differenceCents, good: differenceCents === 0 ? null : income === differenceCents > 0 };
}

export function buildBudgetReport(input: { lines: readonly PlLedgerLine[]; accounts: readonly PlAccountFact[]; budget: BudgetYear; from: string; to: string }): BudgetReport {
  const { from, to, budget, accounts } = input;
  const pl = buildPlColumns({ lines: input.lines, accounts, columns: [{ key: "p", label: "Period", from, to }], totalSpan: { from, to } });
  const problems = [...pl.problems];
  const notes: string[] = [];
  if (from.slice(0, 4) !== to.slice(0, 4)) problems.push("A budget covers one calendar year. Pick dates inside a single year.");

  const year = from.slice(0, 4);
  const months = monthColumns(from, to).filter((c) => c.key.startsWith(year)).map((c) => Number(c.key.slice(5)) - 1);
  const wholeStart = from.slice(8) === "01";
  const wholeEnd = monthColumns(`${to.slice(0, 7)}-01`, "9999-12-31")[0]?.to === to;
  if (!wholeStart || !wholeEnd) notes.push("These dates cut a month short, but the budget counts whole months. Pick whole months to compare fairly.");
  const planned = (code: string) => (budget[code] ? months.reduce((s, m) => s + budget[code][m], 0) : 0);

  const facts = new Map(accounts.map((a) => [a.code, a]));
  const gone = Object.keys(budget).filter((c) => !facts.has(c) || !isBudgetAccount(facts.get(c)!));
  if (gone.length) problems.push(`A budget is saved for ${gone.join(", ")}, which ${gone.length === 1 ? "is" : "are"} not an income or cost account any more. ${gone.length === 1 ? "It is" : "They are"} left out.`);

  const sections: BudgetSection[] = pl.sections.map((s) => {
    const income = IS_INCOME[s.key];
    const actual = new Map(s.rows.map((r) => [r.accountCode as string, r.totalCents]));
    const codes = new Set([...actual.keys(), ...Object.keys(budget).filter((c) => TYPE_TO_SECTION[facts.get(c)?.type ?? ""] === s.key && (planned(c) !== 0 || actual.has(c)))]);
    const rows = [...codes].sort().map((c) => row(c, facts.get(c)?.name ?? c, planned(c), actual.get(c) ?? 0, income));
    return { key: s.key, title: s.title, rows, total: row("", s.total.label, rows.reduce((t, r) => t + r.budgetCents, 0), s.total.totalCents, income) };
  });
  const sum = (k: "budgetCents" | "actualCents") => sections.reduce((t, s) => t + (IS_INCOME[s.key] ? s.total[k] : -s.total[k]), 0);
  if (sum("actualCents") !== pl.netIncome.totalCents) problems.push("The actual column does not match Profit & Loss. Do not rely on this report until this is fixed.");
  return { sections, net: row("", "Net income", sum("budgetCents"), pl.netIncome.totalCents, true), problems, notes, budgetedAccounts: Object.keys(budget).length - gone.length };
}

export function budgetToCsv(r: BudgetReport, label: string): string {
  const out: (string | number)[][] = [["Budget vs Actual", label], ["Account", "Name", "Budget", "Actual", "Difference"]];
  const put = (x: BudgetRow) => out.push([x.code, x.name, centsToCsv(x.budgetCents), centsToCsv(x.actualCents), centsToCsv(x.differenceCents)]);
  for (const s of r.sections) {
    if (s.rows.length === 0) continue;
    out.push([s.title]);
    s.rows.forEach(put);
    put(s.total);
  }
  put(r.net);
  return csvLines(out);
}

export function __runBudgetTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  const ok = (n: string, c: boolean) => (c ? (passed += 1) : failures.push(n));
  const accounts: PlAccountFact[] = [
    { code: "50010", name: "Sales", type: "income", costClass: null },
    { code: "60010", name: "Product", type: "cogs", costClass: null },
    { code: "70010", name: "Rent", type: "expense", costClass: null },
    { code: "70020", name: "Power", type: "expense", costClass: null },
    { code: "10200", name: "Bank", type: "asset", costClass: null },
  ];
  const l = (journal_date: string, account_code: string, d: number, c: number): PlLedgerLine => ({ journal_date, account_code, debit_cents: d, credit_cents: c });
  const lines = [l("2027-01-10", "50010", 0, 1000), l("2027-01-10", "60010", 400, 0), l("2027-02-01", "70010", 250, 0), l("2027-02-02", "70020", 30, 0), l("2027-01-10", "10200", 320, 0)];
  const flat = (n: number) => new Array(12).fill(n) as number[];
  const budget: BudgetYear = { "50010": flat(450), "70010": flat(150), "10200": flat(9) };
  const r = buildBudgetReport({ lines, accounts, budget, from: "2027-01-01", to: "2027-02-28" });
  const sales = r.sections.find((s) => s.key === "sales")!;
  const cost = r.sections.find((s) => s.key === "expenses")!;
  ok("budget adds the months in the period", sales.rows[0].budgetCents === 900 && cost.rows[0].budgetCents === 300);
  ok("more income than planned is good", sales.rows[0].differenceCents === 100 && sales.rows[0].good === true);
  ok("less cost than planned is good", cost.rows[0].differenceCents === -50 && cost.rows[0].good === true);
  ok("a cost with no budget still shows", cost.rows.some((x) => x.code === "70020" && x.budgetCents === 0 && x.good === false));
  ok("section totals add up", cost.total.budgetCents === 300 && cost.total.actualCents === 280);
  ok("net income matches the P&L", r.net.actualCents === 320 && r.net.budgetCents === 600);
  ok("a balance sheet account is named and left out", r.problems.some((p) => p.includes("10200")) && r.budgetedAccounts === 2);
  ok("whole months carry no note", r.notes.length === 0);
  ok("part month is noted", buildBudgetReport({ lines, accounts, budget: {}, from: "2027-01-01", to: "2027-02-15" }).notes.length === 1);
  ok("two years refused", buildBudgetReport({ lines, accounts, budget: {}, from: "2026-12-01", to: "2027-01-31" }).problems.length === 1);
  ok("a year spreads exactly", spreadYear(100_000).reduce((a, b) => a + b, 0) === 100_000 && spreadYear(-100_001).reduce((a, b) => a + b, 0) === -100_001);
  ok("spread months differ by a cent at most", Math.max(...spreadYear(100_000)) - Math.min(...spreadYear(100_000)) === 1);
  const typed = readBudgetRow(["1,250.50", ...new Array(11).fill("")]);
  ok("typed row reads", typed.ok && typed.months?.[0] === 125_050 && typed.months[11] === 0);
  const none = readBudgetRow(new Array(12).fill(" "));
  ok("empty row clears the budget", none.ok && none.months === null);
  ok("bad text refused", !readBudgetRow(["abc", ...new Array(11).fill("")]).ok);
  ok("saved junk is dropped", Object.keys(parseBudgetYear({ "70010": [1, 2], x: flat(1), "70020": flat(1.5), "50010": flat(5) })).join() === "50010");
  ok("CSV ends on net income", budgetToCsv(r, "x").trim().split("\n").pop()!.includes("Net income"));
  return { passed, failed: failures.length, failures };
}
