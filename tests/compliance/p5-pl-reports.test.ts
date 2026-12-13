/**
 * P5 — P&L by Month, P&L Comparison, 280E Summary (bible 16 §16.6/§16.9).
 * Pure core: columns, prior periods, signs, tie-out to the cent, unknown
 * accounts surfaced, 280E buckets, CSV. Plus wiring: catalog → real pages,
 * pages read-only, CSV route gated.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  monthColumns,
  minusOneYear,
  priorPeriod,
  comparisonColumns,
  buildPlColumns,
  monthsTieToTotal,
  changeTenthsPct,
  build280eSummary,
  centsToCsv,
  plColumnsToCsv,
  s280eToCsv,
  type PlAccountFact,
  type PlLedgerLine,
} from "@/lib/accounting/reports/pl-columns-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";

const accounts: PlAccountFact[] = [
  { code: "10100", name: "Checking", type: "asset", costClass: "none" },
  { code: "40100", name: "Cannabis sales", type: "income", costClass: "none" },
  { code: "50100", name: "Cost of product sold", type: "cogs", costClass: "cogs_direct" },
  { code: "50200", name: "Inbound freight", type: "cogs", costClass: "cogs_allocable" },
  { code: "60100", name: "Rent", type: "expense", costClass: "nondeductible_280e" },
  { code: "60900", name: "Owner meals", type: "expense", costClass: "personal" },
  { code: "61000", name: "Misc", type: "expense", costClass: null },
  { code: "70100", name: "Interest income", type: "other_income", costClass: "none" },
];
const L = (d: string, a: string, dr: number, cr: number): PlLedgerLine => ({ journal_date: d, account_code: a, debit_cents: dr, credit_cents: cr });

// November-like fixture: sales 16,632,439; COGS 9,651,445 (the real Nov ties).
const lines: PlLedgerLine[] = [
  L("2026-11-03", "10100", 16_632_439, 0),
  L("2026-11-03", "40100", 0, 16_632_439),
  L("2026-11-20", "50100", 9_600_000, 0),
  L("2026-11-20", "50200", 51_445, 0),
  L("2026-11-01", "60100", 500_000, 0),
  L("2026-12-02", "40100", 0, 1_000_000),
  L("2026-12-02", "50100", 400_000, 0),
  L("2026-12-05", "60900", 2_500, 0),
  L("2026-12-31", "70100", 0, 1_234),
];

describe("periods", () => {
  it("month columns clip at both ends and cap at 24", () => {
    const c = monthColumns("2026-11-15", "2027-01-10");
    expect(c.map((x) => x.label)).toEqual(["Nov 2026", "Dec 2026", "Jan 2027"]);
    expect(c[0].from).toBe("2026-11-15");
    expect(c[1]).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(c[2].to).toBe("2027-01-10");
    expect(monthColumns("2020-01-01", "2026-12-31")).toHaveLength(24);
    expect(monthColumns("2028-02-01", "2028-02-29")[0].to).toBe("2028-02-29");
  });
  it("minusOneYear handles leap day", () => {
    expect(minusOneYear("2028-02-29")).toBe("2027-02-28");
    expect(minusOneYear("2026-12-31")).toBe("2025-12-31");
  });
  it("prior period: whole months stay whole months; other spans keep their length", () => {
    expect(priorPeriod("2026-12-01", "2026-12-31")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(priorPeriod("2027-03-01", "2027-03-31")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(priorPeriod("2027-01-01", "2027-03-31")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(priorPeriod("2026-12-11", "2026-12-20")).toEqual({ from: "2026-12-01", to: "2026-12-10" });
  });
  it("comparison columns", () => {
    const y = comparisonColumns("2026-12-01", "2026-12-31", "prior_year", "This period");
    expect(y[1]).toMatchObject({ from: "2025-12-01", to: "2025-12-31", label: "Same period last year" });
    expect(comparisonColumns("2026-12-01", "2026-12-31", "prior_period", "x")[1].label).toBe("Previous period");
  });
});

describe("P&L with columns", () => {
  const cols = monthColumns("2026-11-01", "2026-12-31");
  const r = buildPlColumns({ lines, accounts, columns: cols, totalSpan: { from: "2026-11-01", to: "2026-12-31" } });
  const sec = (k: string) => r.sections.find((s) => s.key === k)!;

  it("signs: sales and costs show positive; balance-sheet lines are ignored", () => {
    expect(sec("sales").total.cents).toEqual([16_632_439, 1_000_000]);
    expect(sec("cogs").total.cents).toEqual([9_651_445, 400_000]);
    expect(r.sections.flatMap((s) => s.rows).some((x) => x.accountCode === "10100")).toBe(false);
  });
  it("November gross profit ties to the cent ($69,809.94)", () => {
    expect(r.grossProfit.cents[0]).toBe(16_632_439 - 9_651_445);
    expect(r.grossProfit.cents[0]).toBe(6_980_994);
  });
  it("net income = gross profit + other income − expenses − other expenses", () => {
    expect(r.netIncome.totalCents).toBe(17_632_439 - 10_051_445 - 500_000 - 2_500 + 1_234);
  });
  it("months add up to the total on every row", () => {
    expect(monthsTieToTotal(r)).toBe(true);
    expect(r.problems).toEqual([]);
  });
  it("a ledger account missing from the chart is reported, never silently dropped", () => {
    const bad = buildPlColumns({ lines: [...lines, L("2026-11-05", "99999", 100, 0)], accounts, columns: cols, totalSpan: { from: "2026-11-01", to: "2026-12-31" } });
    expect(bad.problems.join(" ")).toMatch(/99999/);
  });
  it("comparison: total is the current column only", () => {
    const c = comparisonColumns("2026-12-01", "2026-12-31", "prior_period", "This period");
    const cr = buildPlColumns({ lines, accounts, columns: c, totalSpan: { from: c[0].from, to: c[0].to } });
    const s = cr.sections.find((x) => x.key === "sales")!.total;
    expect(s.cents).toEqual([1_000_000, 16_632_439]);
    expect(s.totalCents).toBe(1_000_000);
  });
  it("% change in tenths, null when the base is zero", () => {
    expect(changeTenthsPct(1125, 1000)).toBe(125);
    expect(changeTenthsPct(500, -1000)).toBe(1500);
    expect(changeTenthsPct(5, 0)).toBeNull();
  });
});

describe("280E summary", () => {
  const cols = [{ key: "p", label: "Period", from: "2026-11-01", to: "2026-12-31" }];
  const pl = buildPlColumns({ lines: [...lines, L("2026-12-09", "61000", 700, 0)], accounts, columns: cols, totalSpan: { from: "2026-11-01", to: "2026-12-31" } });
  const s = build280eSummary(pl, accounts);
  const b = (k: string) => s.buckets.find((x) => x.key === k)!;
  it("buckets by the chart's cost class", () => {
    expect(b("allowed_cogs").cents).toBe(10_051_445);
    expect(b("not_deductible").cents).toBe(500_000);
    expect(b("personal").cents).toBe(2_500);
    expect(b("unclassified").cents).toBe(700);
  });
  it("tax starting point = sales + other income − allowed COGS", () => {
    expect(s.taxStartingPointCents).toBe(17_632_439 + 1_234 - 10_051_445);
    expect(s.bookNetIncomeCents).toBe(pl.netIncome.totalCents);
  });
  it("unclassified costs raise a problem", () => {
    expect(s.problems.join(" ")).toMatch(/cost class/);
  });
});

describe("CSV", () => {
  it("cents format", () => {
    expect(centsToCsv(123456)).toBe("1234.56");
    expect(centsToCsv(-5)).toBe("-0.05");
    expect(centsToCsv(0)).toBe("0.00");
  });
  it("P&L CSV has the header, sections, gross profit and net income, quoting commas", () => {
    const cols = monthColumns("2026-11-01", "2026-12-31");
    const r = buildPlColumns({ lines, accounts, columns: cols, totalSpan: { from: "2026-11-01", to: "2026-12-31" } });
    const csv = plColumnsToCsv(r, { title: "Profit & Loss by Month", periodLabel: "Nov 1 – Dec 31, 2026", showTotal: true });
    expect(csv).toContain("Account,Nov 2026,Dec 2026,Total");
    expect(csv).toContain("Gross profit,69809.94,6000.00,75809.94");
    expect(csv).toMatch(/Net income,/);
    expect(csv).toContain('"Nov 1 – Dec 31, 2026"'.replace(/"/g, "")); // no comma → not quoted
  });
  it("280E CSV", () => {
    const pl = buildPlColumns({ lines, accounts, columns: [{ key: "p", label: "P", from: "2026-11-01", to: "2026-12-31" }], totalSpan: { from: "2026-11-01", to: "2026-12-31" } });
    const csv = s280eToCsv(build280eSummary(pl, accounts), "Nov 1 – Dec 31, 2026");
    expect(csv).toContain("Sales,,176324.39");
    expect(csv).toContain("Federal tax starts from about,,");
  });
});

describe("wiring", () => {
  const pages = {
    pl_by_month: "src/app/admin/books/reports/pl-by-month/page.tsx",
    pl_compare: "src/app/admin/books/reports/pl-compare/page.tsx",
    s280e: "src/app/admin/books/reports/280e-summary/page.tsx",
  };
  it("catalog marks the three reports ready and links to real pages", () => {
    const all = REPORT_CATALOG.flatMap((g) => g.reports);
    for (const [id, file] of Object.entries(pages)) {
      const r = all.find((x) => x.id === id)!;
      expect(r.status, id).toBe("ready");
      expect(existsSync(file), file).toBe(true);
      expect(r.href!.replace(/^\//, "src/app/") + "/page.tsx").toBe(file);
    }
  });
  it("pages and CSV route are gated and read-only", () => {
    for (const f of [...Object.values(pages), "src/app/admin/books/reports/csv/route.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).toMatch(/requireBooksAccess\(\)/);
      expect(src, f).not.toMatch(/\.(insert|update|upsert|delete)\(/);
      expect(src, f).not.toMatch(/payroll|crypto/i);
    }
  });
});
