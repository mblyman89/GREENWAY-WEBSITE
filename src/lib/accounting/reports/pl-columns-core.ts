/**
 * src/lib/accounting/reports/pl-columns-core.ts   (P5 — bible 16 §16.6, PR-4 remainder)
 *
 * PROFIT & LOSS IN COLUMNS — by month, and this period vs a comparison period —
 * plus the 280E SUMMARY. The QuickBooks "Profit and Loss by Month" /
 * "Profit and Loss Comparison" shapes, for a novice reader:
 *
 *   • rows are the same plain sections every time (Sales → Cost of goods sold →
 *     Gross profit → Operating expenses → Other → Net income), each section
 *     with its accounts underneath;
 *   • columns are months (or This period / Comparison / $ change / % change);
 *   • every figure is shown POSITIVE on the side it belongs to (sales up,
 *     expenses up) — never debits and credits.
 *
 * PURE. No I/O. Integer cents only. Input is posted ledger lines (the same
 * `gl_general_ledger` rows every books screen reads: posted + reversed, never
 * drafts). Activity in a column = the lines DATED inside that column. Only
 * profit-and-loss accounts are used, so no balance-forward fold is needed.
 *
 * TIE-OUT (anti-drift 16.9): the columns must add to the TOTAL column, and the
 * report must name any posted P&L line on an account the chart cannot explain.
 * When either fails the result carries `problems` and the page says so.
 */

export type PlAccountType = "income" | "cogs" | "expense" | "other_income" | "other_expense";
const PL_TYPES: readonly string[] = ["income", "cogs", "expense", "other_income", "other_expense"];

export type PlAccountFact = {
  code: string;
  name: string;
  /** gl_accounts.type */
  type: string;
  /** gl_accounts.default_cost_class — cogs_direct / cogs_allocable / nondeductible_280e / personal / none */
  costClass: string | null;
};

export type PlLedgerLine = {
  journal_date: string; // YYYY-MM-DD
  account_code: string;
  debit_cents: number;
  credit_cents: number;
  /** The cost class stored on the posted line itself (gl_journal_lines.cost_class). */
  cost_class?: string | null;
};

export type PlColumn = { key: string; label: string; from: string; to: string };

export type PlRowKind = "account" | "section_total" | "computed";

export type PlRow = {
  key: string;
  label: string;
  kind: PlRowKind;
  /** Account code for account rows (drill-down), else null. */
  accountCode: string | null;
  /** One figure per column, presented positive on the row's natural side. */
  cents: number[];
  totalCents: number;
};

export type PlSection = {
  key: "sales" | "cogs" | "expenses" | "other_income" | "other_expense";
  title: string;
  rows: PlRow[]; // account rows
  total: PlRow;
};

export type PlColumnsReport = {
  columns: PlColumn[];
  sections: PlSection[];
  grossProfit: PlRow;
  netIncome: PlRow;
  /** Plain-English problems that stop the report looking finished. */
  problems: string[];
  /** Number of ledger lines counted (proof the report read something). */
  lineCount: number;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Calendar-month columns covering [from, to], clipped at both ends. Max 24. */
export function monthColumns(from: string, to: string): PlColumn[] {
  const out: PlColumn[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const ty = Number(to.slice(0, 4));
  const tm = Number(to.slice(5, 7));
  while ((y < ty || (y === ty && m <= tm)) && out.length < 24) {
    const start = `${y}-${pad(m)}-01`;
    const end = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
    out.push({
      key: `${y}-${pad(m)}`,
      label: `${MONTHS[m - 1]} ${y}`,
      from: start < from ? from : start,
      to: end > to ? to : end,
    });
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Shift a YYYY-MM-DD back one year (Feb 29 → Feb 28). */
export function minusOneYear(d: string): string {
  const y = Number(d.slice(0, 4)) - 1;
  const m = Number(d.slice(5, 7));
  const day = Math.min(Number(d.slice(8, 10)), lastDay(y, m));
  return `${y}-${pad(m)}-${pad(day)}`;
}

function dayNumber(d: string): number {
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000;
}
function fromDay(n: number): string {
  const dt = new Date(n * 86_400_000);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** The period of the same length immediately before [from, to]. Whole months stay whole months. */
export function priorPeriod(from: string, to: string): { from: string; to: string } {
  const fy = Number(from.slice(0, 4));
  const fm = Number(from.slice(5, 7));
  const isMonthStart = from.slice(8) === "01";
  const ty = Number(to.slice(0, 4));
  const tm = Number(to.slice(5, 7));
  const isMonthEnd = Number(to.slice(8)) === lastDay(ty, tm);
  if (isMonthStart && isMonthEnd) {
    const months = (ty - fy) * 12 + (tm - fm) + 1;
    let py = fy;
    let pm = fm - months;
    while (pm < 1) {
      pm += 12;
      py -= 1;
    }
    let ey = fy;
    let em = fm - 1;
    if (em < 1) {
      em = 12;
      ey -= 1;
    }
    return { from: `${py}-${pad(pm)}-01`, to: `${ey}-${pad(em)}-${pad(lastDay(ey, em))}` };
  }
  const len = dayNumber(to) - dayNumber(from) + 1;
  return { from: fromDay(dayNumber(from) - len), to: fromDay(dayNumber(from) - 1) };
}

export type CompareMode = "prior_period" | "prior_year";

export function comparisonColumns(from: string, to: string, mode: CompareMode, label: string): PlColumn[] {
  const other = mode === "prior_year" ? { from: minusOneYear(from), to: minusOneYear(to) } : priorPeriod(from, to);
  return [
    { key: "current", label, from, to },
    { key: "compare", label: mode === "prior_year" ? "Same period last year" : "Previous period", from: other.from, to: other.to },
  ];
}

const SECTION_META: Record<PlSection["key"], { title: string; type: PlAccountType; sign: 1 | -1 }> = {
  // sign converts signed cents (debit positive) to "positive on its natural side".
  sales: { title: "Sales (income)", type: "income", sign: -1 },
  cogs: { title: "Cost of goods sold", type: "cogs", sign: 1 },
  expenses: { title: "Operating expenses", type: "expense", sign: 1 },
  other_income: { title: "Other income", type: "other_income", sign: -1 },
  other_expense: { title: "Other expenses", type: "other_expense", sign: 1 },
};
const SECTION_ORDER: PlSection["key"][] = ["sales", "cogs", "expenses", "other_income", "other_expense"];

function sumRow(key: string, label: string, kind: PlRowKind, rows: PlRow[], n: number): PlRow {
  const cents = Array.from({ length: n }, (_, i) => rows.reduce((s, r) => s + r.cents[i], 0));
  return { key, label, kind, accountCode: null, cents, totalCents: rows.reduce((s, r) => s + r.totalCents, 0) };
}
function combine(key: string, label: string, plus: PlRow[], minus: PlRow[], n: number): PlRow {
  const cents = Array.from(
    { length: n },
    (_, i) => plus.reduce((s, r) => s + r.cents[i], 0) - minus.reduce((s, r) => s + r.cents[i], 0),
  );
  const totalCents = plus.reduce((s, r) => s + r.totalCents, 0) - minus.reduce((s, r) => s + r.totalCents, 0);
  return { key, label, kind: "computed", accountCode: null, cents, totalCents };
}

/**
 * Build a P&L with one figure per column. `totalSpan` is the window for the
 * TOTAL column; for by-month it is the whole period (and must equal the sum of
 * the months), for a comparison it is the CURRENT column only.
 */
export function buildPlColumns(input: {
  lines: readonly PlLedgerLine[];
  accounts: readonly PlAccountFact[];
  columns: PlColumn[];
  totalSpan: { from: string; to: string };
}): PlColumnsReport {
  const n = input.columns.length;
  const facts = new Map(input.accounts.map((a) => [a.code, a]));
  const problems: string[] = [];
  const perAccount = new Map<string, { cents: number[]; total: number }>();
  const unknown = new Set<string>();
  let lineCount = 0;

  for (const l of input.lines) {
    const f = facts.get(l.account_code);
    if (!f) {
      unknown.add(l.account_code);
      continue;
    }
    if (!PL_TYPES.includes(f.type)) continue;
    const signed = Math.trunc(l.debit_cents) - Math.trunc(l.credit_cents);
    let touched = false;
    let acc = perAccount.get(f.code);
    for (let i = 0; i < n; i++) {
      const c = input.columns[i];
      if (l.journal_date >= c.from && l.journal_date <= c.to) {
        if (!acc) {
          acc = { cents: new Array(n).fill(0), total: 0 };
          perAccount.set(f.code, acc);
        }
        acc.cents[i] += signed;
        touched = true;
      }
    }
    if (l.journal_date >= input.totalSpan.from && l.journal_date <= input.totalSpan.to) {
      if (!acc) {
        acc = { cents: new Array(n).fill(0), total: 0 };
        perAccount.set(f.code, acc);
      }
      acc.total += signed;
      touched = true;
    }
    if (touched) lineCount += 1;
  }

  if (unknown.size > 0) {
    problems.push(
      `${unknown.size} account${unknown.size === 1 ? "" : "s"} in the ledger ${unknown.size === 1 ? "is" : "are"} missing from the chart of accounts (${[...unknown].sort().join(", ")}), so ${unknown.size === 1 ? "it was" : "they were"} left out.`,
    );
  }

  const sections: PlSection[] = SECTION_ORDER.map((key) => {
    const meta = SECTION_META[key];
    const rows: PlRow[] = input.accounts
      .filter((a) => a.type === meta.type && perAccount.has(a.code))
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((a) => {
        const v = perAccount.get(a.code) as { cents: number[]; total: number };
        return {
          key: `acct_${a.code}`,
          label: a.name,
          kind: "account" as const,
          accountCode: a.code,
          cents: v.cents.map((c) => c * meta.sign),
          totalCents: v.total * meta.sign,
        };
      })
      .filter((r) => r.totalCents !== 0 || r.cents.some((c) => c !== 0));
    return { key, title: meta.title, rows, total: sumRow(`total_${key}`, `Total ${meta.title.toLowerCase()}`, "section_total", rows, n) };
  });

  const s = Object.fromEntries(sections.map((x) => [x.key, x.total])) as Record<PlSection["key"], PlRow>;
  const grossProfit = combine("gross_profit", "Gross profit", [s.sales], [s.cogs], n);
  const netIncome = combine("net_income", "Net income", [grossProfit, s.other_income], [s.expenses, s.other_expense], n);

  return { columns: input.columns, sections, grossProfit, netIncome, problems, lineCount };
}

/** By-month tie-out: every row's months must add to its total. */
export function monthsTieToTotal(r: PlColumnsReport): boolean {
  const rows = [...r.sections.flatMap((s) => [...s.rows, s.total]), r.grossProfit, r.netIncome];
  return rows.every((row) => row.cents.reduce((a, b) => a + b, 0) === row.totalCents);
}

/** Integer percent change in tenths (e.g. 125 = 12.5%), or null when the base is zero. */
export function changeTenthsPct(current: number, base: number): number | null {
  if (base === 0) return null;
  return Math.round(((current - base) * 1000) / Math.abs(base));
}

// ---------------------------------------------------------------------------
// 280E SUMMARY
// ---------------------------------------------------------------------------

export type S280eBucket = {
  key: "allowed_cogs" | "not_deductible" | "personal" | "unclassified";
  title: string;
  plain: string;
  cents: number;
  accounts: { code: string; name: string; cents: number }[];
};

export type S280eSummary = {
  salesCents: number;
  buckets: S280eBucket[];
  /** Sales less allowed COGS — roughly what federal tax starts from under §280E. */
  taxStartingPointCents: number;
  /** Book net income (sales − every cost), for the side-by-side. */
  bookNetIncomeCents: number;
  problems: string[];
};

/**
 * Split the period's costs by what §280E lets you deduct. Uses the account's
 * cost class from the chart (gl_accounts.default_cost_class): cogs_direct and
 * cogs_allocable are allowed (cost of goods sold); nondeductible_280e is not;
 * personal is not a business cost at all. Anything else is shown as
 * "unclassified" so it is never silently put in a bucket.
 */
export function build280eSummary(report: PlColumnsReport, accounts: readonly PlAccountFact[]): S280eSummary {
  const facts = new Map(accounts.map((a) => [a.code, a]));
  const buckets: Record<S280eBucket["key"], S280eBucket> = {
    allowed_cogs: {
      key: "allowed_cogs",
      title: "Allowed: cost of goods sold",
      plain: "What you paid for the product you sold (and costs that belong to it). The one cost §280E still lets you subtract.",
      cents: 0,
      accounts: [],
    },
    not_deductible: {
      key: "not_deductible",
      title: "Not deductible under §280E",
      plain: "Real business costs — rent, wages, utilities, card fees — that federal tax law does not let a cannabis seller subtract.",
      cents: 0,
      accounts: [],
    },
    personal: {
      key: "personal",
      title: "Personal (not a business cost)",
      plain: "Spending recorded as personal. Never deductible.",
      cents: 0,
      accounts: [],
    },
    unclassified: {
      key: "unclassified",
      title: "Needs a cost class",
      plain: "Costs on accounts with no cost class. Ask your accountant which bucket they belong in.",
      cents: 0,
      accounts: [],
    },
  };
  for (const sec of report.sections) {
    if (sec.key === "sales" || sec.key === "other_income") continue;
    for (const row of sec.rows) {
      const f = row.accountCode ? facts.get(row.accountCode) : undefined;
      const cc = f?.costClass ?? "none";
      const key: S280eBucket["key"] =
        cc === "cogs_direct" || cc === "cogs_allocable"
          ? "allowed_cogs"
          : cc === "nondeductible_280e"
            ? "not_deductible"
            : cc === "personal"
              ? "personal"
              : "unclassified";
      buckets[key].cents += row.totalCents;
      buckets[key].accounts.push({ code: row.accountCode ?? "", name: row.label, cents: row.totalCents });
    }
  }
  const salesSec = report.sections.find((s) => s.key === "sales");
  const otherInc = report.sections.find((s) => s.key === "other_income");
  const salesCents = salesSec ? salesSec.total.totalCents : 0;
  const problems = [...report.problems];
  if (buckets.unclassified.cents !== 0) {
    problems.push("Some costs have no cost class, so the 280E split is incomplete. They are listed under “Needs a cost class”.");
  }
  return {
    salesCents,
    buckets: [buckets.allowed_cogs, buckets.not_deductible, buckets.personal, buckets.unclassified],
    taxStartingPointCents: salesCents + (otherInc ? otherInc.total.totalCents : 0) - buckets.allowed_cogs.cents,
    bookNetIncomeCents: report.netIncome.totalCents,
    problems,
  };
}

// ---------------------------------------------------------------------------
// CSV (the same figures as the screen, dollars with 2 decimals, no symbols)
// ---------------------------------------------------------------------------

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function centsToCsv(c: number): string {
  const neg = c < 0;
  const a = Math.abs(c);
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

export function csvLines(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/**
 * P&L with columns → CSV. Row order matches the screen: each section's
 * accounts then its total, Gross profit after cost of goods sold, Net income last.
 * `extra` adds computed columns (e.g. $ change / % change on the comparison).
 */
export function plColumnsToCsv(
  report: PlColumnsReport,
  opts: { title: string; periodLabel: string; showTotal: boolean; totalLabel?: string; extra?: { label: string; value: (r: PlRow) => string }[] },
): string {
  const extra = opts.extra ?? [];
  const head = ["Account", ...report.columns.map((c) => c.label), ...(opts.showTotal ? [opts.totalLabel ?? "Total"] : []), ...extra.map((e) => e.label)];
  const line = (r: PlRow, label: string) => [
    label,
    ...r.cents.map(centsToCsv),
    ...(opts.showTotal ? [centsToCsv(r.totalCents)] : []),
    ...extra.map((e) => e.value(r)),
  ];
  const out: (string | number)[][] = [["Greenway Marijuana"], [opts.title], [opts.periodLabel], [], head];
  for (const s of report.sections) {
    if (s.rows.length === 0 && (s.key === "other_income" || s.key === "other_expense")) continue;
    out.push([s.title]);
    for (const r of s.rows) out.push(line(r, r.accountCode ? `${r.accountCode} ${r.label}` : r.label));
    out.push(line(s.total, s.total.label));
    if (s.key === "cogs") out.push(line(report.grossProfit, report.grossProfit.label));
  }
  out.push(line(report.netIncome, report.netIncome.label));
  return csvLines(out);
}

export function s280eToCsv(s: S280eSummary, periodLabel: string): string {
  const out: (string | number)[][] = [["Greenway Marijuana"], ["280E Summary"], [periodLabel], [], ["Group", "Account", "Amount"]];
  out.push(["Sales", "", centsToCsv(s.salesCents)]);
  for (const b of s.buckets) {
    for (const a of b.accounts) out.push([b.title, `${a.code} ${a.name}`, centsToCsv(a.cents)]);
    out.push([b.title, "Total", centsToCsv(b.cents)]);
  }
  out.push(["Federal tax starts from about", "", centsToCsv(s.taxStartingPointCents)]);
  out.push(["Profit on your books", "", centsToCsv(s.bookNetIncomeCents)]);
  return csvLines(out);
}
