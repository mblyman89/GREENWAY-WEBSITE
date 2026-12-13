/**
 * src/lib/accounting/reports/sales-core.ts   (PR-7 — bible 16 §16.6 / §16.8)
 *
 * Pure folds for the "Sales & customers", "Who owes you" and "Sales tax"
 * reports. Every number comes from POSTED ledger lines (posted + reversed),
 * plus — for the shelf-price / discount story only — the register's own
 * order totals (`orders.savings_minor_units`, `loyalty_discount_minor_units`).
 *
 * THE SALES WATERFALL (register prices include tax in Washington retail):
 *
 *   shelf price  −  discounts  −  loyalty  =  customers paid (till)
 *   customers paid  =  your sales (500xx)  +  excise (32000)  +  sales tax (32100)
 *
 * Both lines are proven per row; a row that does not tie is reported, never
 * hidden.
 */
import { centsToCsv } from "./pl-columns-core";
import { AGING_BUCKETS, bucketFor, daysBetween, type AgingBucket } from "./ap-core";

// ---------------------------------------------------------------------------
// SHARED INPUT
// ---------------------------------------------------------------------------

export type SalesLedgerLine = {
  journal_date: string;
  source_kind: string | null;
  source_ref: string | null;
  account_code: string;
  account_name: string;
  debit_cents: number;
  credit_cents: number;
};

/** What the register recorded for one order (cents). */
export type OrderFact = { id: string; savingsCents: number; loyaltyCents: number };

export const EXCISE_ACCOUNT = "32000";
export const SALES_TAX_ACCOUNT = "32100";
export const BO_TAX_ACCOUNT = "32200";

const isSales = (c: string) => /^50\d{3}$/.test(c);
const isCogs = (c: string) => /^60\d{3}$/.test(c);
const isCash = (c: string) => /^10\d{3}$/.test(c);
const signed = (l: { debit_cents: number; credit_cents: number }) => Number(l.debit_cents) - Number(l.credit_cents);

const ORDER_REF = /^order:([0-9a-f-]{36})#revenue$/i;
export function orderIdFromRef(ref: string | null | undefined): string | null {
  const m = ORDER_REF.exec(ref ?? "");
  return m ? m[1].toLowerCase() : null;
}

/** Every register order id behind the revenue journals in the lines. */
export function orderIdsIn(lines: readonly SalesLedgerLine[]): string[] {
  const s = new Set<string>();
  for (const l of lines) {
    const id = l.source_kind === "pos_sale" ? orderIdFromRef(l.source_ref) : null;
    if (id) s.add(id);
  }
  return [...s];
}

// ---------------------------------------------------------------------------
// SALES SUMMARY (by day or month)
// ---------------------------------------------------------------------------

export type SalesGroupBy = "day" | "month";

export type SalesRow = {
  key: string; // YYYY-MM-DD or YYYY-MM
  from: string;
  to: string;
  orders: number;
  discountOrders: number; // orders with any non-loyalty discount
  loyaltyOrders: number; // orders that used a loyalty reward
  shelfCents: number;
  discountCents: number;
  loyaltyCents: number;
  paidCents: number;
  refundCents: number; // cash paid back to customers (negative or 0)
  netSalesCents: number;
  exciseCents: number;
  salesTaxCents: number;
  ties: boolean;
};

export type SalesSummary = {
  groupBy: SalesGroupBy;
  rows: SalesRow[];
  totals: Omit<SalesRow, "key" | "from" | "to">;
  missingOrders: number;
  /** Sales-account (500xx) entries that did not come from the register — e.g. Cash Over / (Short) from till counts. */
  otherSales: { code: string; name: string; cents: number }[];
  otherSalesCents: number;
  avgOrderCents: number;
  discountShareTenths: number; // (discount + loyalty) / shelf, in tenths of a percent
  problems: string[];
};

/** Day columns for up to 62 days; months beyond that. */
export function defaultGroupBy(from: string, to: string): SalesGroupBy {
  return daysBetween(from, to) > 62 ? "month" : "day";
}

function lastDayOfMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

const emptyTotals = () => ({
  orders: 0,
  discountOrders: 0,
  loyaltyOrders: 0,
  shelfCents: 0,
  discountCents: 0,
  loyaltyCents: 0,
  paidCents: 0,
  refundCents: 0,
  netSalesCents: 0,
  exciseCents: 0,
  salesTaxCents: 0,
  ties: true,
});

export function buildSalesSummary(input: {
  lines: readonly SalesLedgerLine[];
  orders: readonly OrderFact[];
  from: string;
  to: string;
  groupBy?: SalesGroupBy;
}): SalesSummary {
  const groupBy = input.groupBy ?? defaultGroupBy(input.from, input.to);
  const facts = new Map(input.orders.map((o) => [o.id.toLowerCase(), o]));
  const rows = new Map<string, SalesRow>();
  const seenOrders = new Set<string>();
  let missingOrders = 0;

  const rowFor = (date: string): SalesRow => {
    const key = groupBy === "day" ? date : date.slice(0, 7);
    let r = rows.get(key);
    if (!r) {
      const from = groupBy === "day" ? key : `${key}-01` < input.from ? input.from : `${key}-01`;
      const end = groupBy === "day" ? key : lastDayOfMonth(key);
      r = { key, from, to: end > input.to ? input.to : end, ...emptyTotals() };
      rows.set(key, r);
    }
    return r;
  };

  const other = new Map<string, { code: string; name: string; cents: number }>();
  for (const l of input.lines) {
    const d = String(l.journal_date).slice(0, 10);
    if (d < input.from || d > input.to) continue;
    if (l.source_kind !== "pos_sale") {
      if (isSales(l.account_code)) {
        const o = other.get(l.account_code) ?? { code: l.account_code, name: l.account_name, cents: 0 };
        o.cents -= signed(l);
        other.set(l.account_code, o);
      }
      continue;
    }
    const r = rowFor(d);
    const s = signed(l);
    const orderId = orderIdFromRef(l.source_ref);
    if (isSales(l.account_code)) r.netSalesCents -= s;
    else if (l.account_code === EXCISE_ACCOUNT) r.exciseCents -= s;
    else if (l.account_code === SALES_TAX_ACCOUNT) r.salesTaxCents -= s;
    else if (isCash(l.account_code)) {
      if (orderId) r.paidCents += s;
      else r.refundCents += s;
    }
    if (orderId && !seenOrders.has(orderId)) {
      seenOrders.add(orderId);
      r.orders += 1;
      const f = facts.get(orderId);
      if (f) {
        const disc = Math.max(0, f.savingsCents - f.loyaltyCents);
        r.loyaltyCents += f.loyaltyCents;
        r.discountCents += disc;
        if (f.loyaltyCents > 0) r.loyaltyOrders += 1;
        if (disc > 0) r.discountOrders += 1;
      } else missingOrders += 1;
    }
  }

  const out = [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
  const totals = emptyTotals();
  for (const r of out) {
    r.shelfCents = r.paidCents + r.discountCents + r.loyaltyCents;
    r.ties = r.paidCents + r.refundCents === r.netSalesCents + r.exciseCents + r.salesTaxCents;
    for (const k of ["orders", "discountOrders", "loyaltyOrders", "shelfCents", "discountCents", "loyaltyCents", "paidCents", "refundCents", "netSalesCents", "exciseCents", "salesTaxCents"] as const) {
      totals[k] += r[k];
    }
    totals.ties = totals.ties && r.ties;
  }

  const problems: string[] = [];
  const bad = out.filter((r) => !r.ties);
  if (bad.length) {
    problems.push(
      `${bad.length} ${bad.length === 1 ? "day does" : "days do"} not balance: what customers paid is not equal to sales plus taxes (${bad
        .slice(0, 3)
        .map((r) => r.key)
        .join(", ")}). Open the General Ledger for those dates.`,
    );
  }
  if (missingOrders) {
    problems.push(
      `${missingOrders} booked ${missingOrders === 1 ? "sale has" : "sales have"} no register order on file, so the shelf price and discounts for ${missingOrders === 1 ? "it" : "them"} are counted as zero. The money totals are still right.`,
    );
  }

  return {
    groupBy,
    rows: out,
    totals,
    missingOrders,
    otherSales: [...other.values()].filter((o) => o.cents !== 0).sort((a, b) => a.code.localeCompare(b.code)),
    otherSalesCents: [...other.values()].reduce((x, o) => x + o.cents, 0),
    avgOrderCents: totals.orders ? Math.round(totals.paidCents / totals.orders) : 0,
    discountShareTenths: totals.shelfCents ? Math.round(((totals.discountCents + totals.loyaltyCents) * 1000) / totals.shelfCents) : 0,
    problems,
  };
}

export function salesRowLabel(r: SalesRow, groupBy: SalesGroupBy): string {
  if (groupBy === "month") {
    const [y, m] = r.key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  const [y, m, d] = r.key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

function csvCell(s: string): string {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function salesSummaryToCsv(s: SalesSummary, periodLabel: string): string {
  const head = ["Period", "Orders", "Shelf price", "Discounts", "Loyalty", "Customers paid", "Refunds", "Excise tax", "Sales tax", "Your sales"];
  const out = [`Sales Summary,${csvCell(periodLabel)}`, head.join(",")];
  const line = (label: string, r: Omit<SalesRow, "key" | "from" | "to">) =>
    [
      csvCell(label),
      String(r.orders),
      centsToCsv(r.shelfCents),
      centsToCsv(-r.discountCents),
      centsToCsv(-r.loyaltyCents),
      centsToCsv(r.paidCents),
      centsToCsv(r.refundCents),
      centsToCsv(r.exciseCents),
      centsToCsv(r.salesTaxCents),
      centsToCsv(r.netSalesCents),
    ].join(",");
  for (const r of s.rows) out.push(line(r.key, r));
  out.push(line("Total", s.totals));
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// SALES BY CATEGORY (sales account ↔ matching COGS account)
// ---------------------------------------------------------------------------

export type CategoryRow = {
  suffix: string; // "010" for 50010 / 60010
  name: string;
  salesCode: string | null;
  cogsCode: string | null;
  salesCents: number;
  cogsCents: number;
  grossProfitCents: number;
  marginTenths: number | null;
  shareTenths: number;
  /** 509xx — Discounts & Comps, Returns & Refunds, Cash Over / (Short): not a product, so no margin. */
  isAdjustment: boolean;
};

export type SalesByCategory = {
  rows: CategoryRow[];
  totals: { salesCents: number; cogsCents: number; grossProfitCents: number; marginTenths: number | null };
};

function cleanName(name: string): string {
  return name.replace(/^(Sales|COGS|Cost of Goods Sold)\s*[—–-]\s*/i, "").trim() || name;
}

export function buildSalesByCategory(lines: readonly SalesLedgerLine[], from: string, to: string): SalesByCategory {
  const m = new Map<string, CategoryRow>();
  for (const l of lines) {
    const d = String(l.journal_date).slice(0, 10);
    if (d < from || d > to) continue;
    const sale = isSales(l.account_code);
    if (!sale && !isCogs(l.account_code)) continue;
    const suffix = l.account_code.slice(2);
    let r = m.get(suffix);
    if (!r) {
      r = { suffix, name: cleanName(l.account_name), salesCode: null, cogsCode: null, salesCents: 0, cogsCents: 0, grossProfitCents: 0, marginTenths: null, shareTenths: 0, isAdjustment: suffix.startsWith("9") };
      m.set(suffix, r);
    }
    if (sale) {
      r.salesCode = l.account_code;
      r.name = cleanName(l.account_name);
      r.salesCents -= signed(l);
    } else {
      r.cogsCode = l.account_code;
      r.cogsCents += signed(l);
    }
  }
  const rows = [...m.values()].filter((r) => r.salesCents !== 0 || r.cogsCents !== 0);
  const totalSales = rows.reduce((s, r) => s + r.salesCents, 0);
  const totalCogs = rows.reduce((s, r) => s + r.cogsCents, 0);
  for (const r of rows) {
    r.grossProfitCents = r.salesCents - r.cogsCents;
    r.marginTenths = r.salesCents > 0 && !r.isAdjustment ? Math.round((r.grossProfitCents * 1000) / r.salesCents) : null;
    r.shareTenths = totalSales > 0 && !r.isAdjustment ? Math.round((r.salesCents * 1000) / totalSales) : 0;
  }
  rows.sort((a, b) => Number(a.isAdjustment) - Number(b.isAdjustment) || b.salesCents - a.salesCents || a.suffix.localeCompare(b.suffix));
  return {
    rows,
    totals: {
      salesCents: totalSales,
      cogsCents: totalCogs,
      grossProfitCents: totalSales - totalCogs,
      marginTenths: totalSales > 0 ? Math.round(((totalSales - totalCogs) * 1000) / totalSales) : null,
    },
  };
}

export function salesByCategoryToCsv(c: SalesByCategory, periodLabel: string): string {
  const out = [`Sales by Category,${csvCell(periodLabel)}`, "Category,Sales,Cost of goods sold,Gross profit,Margin %,Share of sales %"];
  const pct = (t: number | null) => (t === null ? "" : (t / 10).toFixed(1));
  for (const r of c.rows) {
    out.push([csvCell(r.name), centsToCsv(r.salesCents), centsToCsv(r.cogsCents), centsToCsv(r.grossProfitCents), pct(r.marginTenths), pct(r.shareTenths)].join(","));
  }
  out.push(["Total", centsToCsv(c.totals.salesCents), centsToCsv(c.totals.cogsCents), centsToCsv(c.totals.grossProfitCents), pct(c.totals.marginTenths), "100.0"].join(","));
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// TAX LIABILITY (32000 excise, 32100 sales tax, 32200 B&O)
// ---------------------------------------------------------------------------

export type TaxLine = { journal_date: string; account_code: string; debit_cents: number; credit_cents: number };

export const TAX_ACCOUNTS: readonly { code: string; name: string; plain: string; due: string }[] = [
  {
    code: EXCISE_ACCOUNT,
    name: "Cannabis excise tax (37%)",
    plain: "Collected from customers at the register. It is the state's money — you hold it in trust.",
    due: "Paid to the WSLCB each month (return due by the 20th of the next month).",
  },
  {
    code: SALES_TAX_ACCOUNT,
    name: "Retail sales tax",
    plain: "Collected from customers at the register for the state and city. Also trust money.",
    due: "Paid to the WA Department of Revenue on your excise tax return (monthly filers: by the 25th of the next month).",
  },
  {
    code: BO_TAX_ACCOUNT,
    name: "B&O tax",
    plain: "Washington's business & occupation tax on your gross receipts. This one is your own cost, not collected from customers.",
    due: "Paid to the WA Department of Revenue on the same return as sales tax.",
  },
];

export type TaxMonth = { key: string; from: string; to: string; collectedCents: number; paidCents: number; endCents: number };
export type TaxAccountReport = {
  code: string;
  name: string;
  plain: string;
  due: string;
  startCents: number;
  collectedCents: number;
  paidCents: number;
  endCents: number;
  months: TaxMonth[];
};
export type TaxLiability = {
  accounts: TaxAccountReport[];
  totals: { startCents: number; collectedCents: number; paidCents: number; endCents: number };
};

/**
 * Liabilities are credit-normal: a credit (tax collected) raises what is owed,
 * a debit (a payment to the state) lowers it. Balances are shown positive =
 * owed.
 */
export function buildTaxLiability(lines: readonly TaxLine[], from: string, to: string): TaxLiability {
  const accounts = TAX_ACCOUNTS.map((a) => {
    const mine = lines.filter((l) => l.account_code === a.code && String(l.journal_date).slice(0, 10) <= to);
    let start = 0;
    let collected = 0;
    let paid = 0;
    const months = new Map<string, TaxMonth>();
    for (const l of mine) {
      const d = String(l.journal_date).slice(0, 10);
      const owedChange = Number(l.credit_cents) - Number(l.debit_cents);
      if (d < from) {
        start += owedChange;
        continue;
      }
      collected += Number(l.credit_cents);
      paid += Number(l.debit_cents);
      const key = d.slice(0, 7);
      let m = months.get(key);
      if (!m) {
        const mFrom = `${key}-01` < from ? from : `${key}-01`;
        const mTo = lastDayOfMonth(key) > to ? to : lastDayOfMonth(key);
        m = { key, from: mFrom, to: mTo, collectedCents: 0, paidCents: 0, endCents: 0 };
        months.set(key, m);
      }
      m.collectedCents += Number(l.credit_cents);
      m.paidCents += Number(l.debit_cents);
    }
    let running = start;
    const ms = [...months.values()].sort((x, y) => x.key.localeCompare(y.key));
    for (const m of ms) {
      running += m.collectedCents - m.paidCents;
      m.endCents = running;
    }
    return { ...a, startCents: start, collectedCents: collected, paidCents: paid, endCents: start + collected - paid, months: ms };
  });
  const sum = (k: "startCents" | "collectedCents" | "paidCents" | "endCents") => accounts.reduce((s, a) => s + a[k], 0);
  return { accounts, totals: { startCents: sum("startCents"), collectedCents: sum("collectedCents"), paidCents: sum("paidCents"), endCents: sum("endCents") } };
}

export function taxLiabilityToCsv(t: TaxLiability, periodLabel: string): string {
  const out = [`Excise & Sales Tax Liability,${csvCell(periodLabel)}`, "Account,Tax,Owed at start,Collected,Paid,Owed at end"];
  for (const a of t.accounts) {
    out.push([a.code, csvCell(a.name), centsToCsv(a.startCents), centsToCsv(a.collectedCents), centsToCsv(a.paidCents), centsToCsv(a.endCents)].join(","));
  }
  out.push(["", "Total", centsToCsv(t.totals.startCents), centsToCsv(t.totals.collectedCents), centsToCsv(t.totals.paidCents), centsToCsv(t.totals.endCents)].join(","));
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// RECEIVABLES AGING (12100, 12300, 36000) — first-in, first-out
// ---------------------------------------------------------------------------

export const RECEIVABLE_ACCOUNTS: readonly { code: string; name: string; plain: string }[] = [
  { code: "12100", name: "Employee advances", plain: "Money advanced to staff that they will pay back." },
  { code: "12300", name: "Excise tax receivable / overpayment", plain: "Excise tax you overpaid that the state owes back (a refund or credit)." },
  { code: "36000", name: "Related company (due to / from)", plain: "What your related company owes you — or, if negative, what you owe it." },
];

export type ReceivableRow = {
  code: string;
  name: string;
  plain: string;
  balanceCents: number; // + = owed TO Greenway; − = Greenway owes
  buckets: Record<AgingBucket, number>;
  oldestOpenDate: string | null;
  lastActivity: string | null;
};
export type ReceivablesAging = {
  asOf: string;
  rows: ReceivableRow[];
  owedToYouCents: number;
  youOweCents: number;
  totals: Record<AgingBucket, number>;
};

export function buildReceivablesAging(lines: readonly TaxLine[], asOf: string): ReceivablesAging {
  const totals = Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, 0])) as Record<AgingBucket, number>;
  const rows = RECEIVABLE_ACCOUNTS.map((a) => {
    const mine = lines
      .filter((l) => l.account_code === a.code && String(l.journal_date).slice(0, 10) <= asOf)
      .sort((x, y) => String(x.journal_date).localeCompare(String(y.journal_date)));
    let balance = 0;
    for (const l of mine) balance += signed(l);
    // FIFO: the side that matches the balance creates open items; the other side settles the oldest first.
    const dir = balance >= 0 ? 1 : -1;
    const open: { date: string; cents: number }[] = [];
    for (const l of mine) {
      const amt = signed(l) * dir;
      if (amt > 0) open.push({ date: String(l.journal_date).slice(0, 10), cents: amt });
      else {
        let left = -amt;
        while (left > 0 && open.length) {
          const take = Math.min(left, open[0].cents);
          open[0].cents -= take;
          left -= take;
          if (open[0].cents === 0) open.shift();
        }
      }
    }
    const buckets = Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, 0])) as Record<AgingBucket, number>;
    if (balance > 0) {
      for (const o of open) {
        const b = bucketFor(daysBetween(o.date, asOf));
        buckets[b] += o.cents;
        totals[b] += o.cents;
      }
    }
    return {
      ...a,
      balanceCents: balance,
      buckets,
      oldestOpenDate: balance !== 0 && open.length ? open[0].date : null,
      lastActivity: mine.length ? String(mine[mine.length - 1].journal_date).slice(0, 10) : null,
    };
  });
  return {
    asOf,
    rows,
    owedToYouCents: rows.reduce((s, r) => s + Math.max(0, r.balanceCents), 0),
    youOweCents: rows.reduce((s, r) => s + Math.max(0, -r.balanceCents), 0),
    totals,
  };
}

export function receivablesToCsv(r: ReceivablesAging, asOfLabel: string): string {
  const out = [`Receivables Aging,${csvCell(asOfLabel)}`, ["Account", "Name", ...AGING_BUCKETS.map((b) => b.label), "Balance (+ owed to you)"].join(",")];
  for (const row of r.rows) {
    out.push([row.code, csvCell(row.name), ...AGING_BUCKETS.map((b) => centsToCsv(row.buckets[b.key])), centsToCsv(row.balanceCents)].join(","));
  }
  return out.join("\n") + "\n";
}
