/**
 * PR-5 — Statement of Cash Flows (indirect, ASC 230). Bible 16 §16.6 / R-5.
 * Proof against the cash accounts to the cent; account-range buckets; signs;
 * grouping; unknown accounts surfaced; a broken journal refuses; wiring.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { buildCashFlow, cashFlowBucket, cashFlowStory, cashFlowToCsv, type CfAccountFact, type CfLine } from "@/lib/accounting/reports/cash-flow-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";
import { statementCards, CASH_FLOW_REPORT_HREF, blockersFor } from "@/lib/accounting/financial-statements-ui-core";

const accounts: CfAccountFact[] = [
  { code: "10100", name: "Cash on Hand — Vault", type: "asset" },
  { code: "10110", name: "Cash on Hand — Tills", type: "asset" },
  { code: "20010", name: "Inventory — Flower", type: "asset" },
  { code: "20120", name: "Inventory — Cartridge", type: "asset" },
  { code: "21600", name: "Furniture, Fixtures & Equipment", type: "asset" },
  { code: "21900", name: "Accumulated Depreciation", type: "asset" },
  { code: "30000", name: "Accounts Payable", type: "liability" },
  { code: "32000", name: "Cannabis Excise Tax Payable", type: "liability" },
  { code: "34000", name: "Notes & Loans Payable", type: "liability" },
  { code: "41000", name: "Shareholder Distributions", type: "equity" },
  { code: "50010", name: "Sales — Flower", type: "income" },
  { code: "60010", name: "COGS — Flower", type: "cogs" },
  { code: "70500", name: "Depreciation Expense", type: "expense" },
];
const L = (d: string, a: string, dr: number, cr: number): CfLine => ({ journal_date: d, account_code: a, debit_cents: dr, credit_cents: cr });

// Balanced journals only.
const lines: CfLine[] = [
  // before the period: opening cash 1,000.00 from a loan
  L("2026-10-31", "10100", 100_000, 0), L("2026-10-31", "34000", 0, 100_000),
  // sale 500.00 + excise 185.00 collected into tills
  L("2026-11-05", "10110", 68_500, 0), L("2026-11-05", "50010", 0, 50_000), L("2026-11-05", "32000", 0, 18_500),
  // cost of that sale 300.00 out of inventory
  L("2026-11-05", "60010", 30_000, 0), L("2026-11-05", "20010", 0, 30_000),
  // bought inventory on credit 800.00 (flower 500, carts 300)
  L("2026-11-10", "20010", 50_000, 0), L("2026-11-10", "20120", 30_000, 0), L("2026-11-10", "30000", 0, 80_000),
  // paid 200.00 of the bill from the vault
  L("2026-11-20", "30000", 20_000, 0), L("2026-11-20", "10100", 0, 20_000),
  // bought a display case 150.00 cash
  L("2026-11-22", "21600", 15_000, 0), L("2026-11-22", "10100", 0, 15_000),
  // depreciation 10.00
  L("2026-11-30", "70500", 1_000, 0), L("2026-11-30", "21900", 0, 1_000),
  // owner distribution 50.00, loan repayment 100.00
  L("2026-11-30", "41000", 5_000, 0), L("2026-11-30", "10100", 0, 5_000),
  L("2026-11-30", "34000", 10_000, 0), L("2026-11-30", "10100", 0, 10_000),
  // after the period: ignored
  L("2026-12-02", "10110", 99_999, 0), L("2026-12-02", "50010", 0, 99_999),
];

const r = buildCashFlow({ lines, accounts, from: "2026-11-01", to: "2026-11-30" });
const sec = (k: string) => r.sections.find((s) => s.key === k)!;
const row = (k: string, key: string) => sec(k).rows.find((x) => x.key === key);

describe("buckets by account number (bible 03c ranges)", () => {
  it("cash, depreciation, investing, financing, operating", () => {
    expect(cashFlowBucket("10110")).toBe("cash");
    expect(cashFlowBucket("10900")).toBe("cash");
    expect(cashFlowBucket("21900")).toBe("depreciation");
    expect(cashFlowBucket("21600")).toBe("investing");
    expect(cashFlowBucket("34000")).toBe("financing");
    expect(cashFlowBucket("36000")).toBe("financing");
    expect(cashFlowBucket("41000")).toBe("financing");
    expect(cashFlowBucket("20010")).toBe("operating");
    expect(cashFlowBucket("30000")).toBe("operating");
    expect(cashFlowBucket("32100")).toBe("operating");
  });
});

describe("the statement", () => {
  it("net income = sales − costs in the period only", () => {
    expect(r.netIncomeCents).toBe(50_000 - 30_000 - 1_000);
    expect(sec("operating").rows[0]).toMatchObject({ key: "net_income", cents: 19_000 });
  });
  it("depreciation is added back; inventory up uses cash; payables and excise up keep cash", () => {
    expect(row("operating", "depreciation")?.cents).toBe(1_000);
    expect(row("operating", "inventory")?.cents).toBe(-(50_000 + 30_000 - 30_000));
    expect(row("operating", "inventory")?.parts.map((p) => p.code)).toEqual(["20010", "20120"]);
    expect(row("operating", "ap")?.cents).toBe(80_000 - 20_000);
    expect(row("operating", "excise")?.cents).toBe(18_500);
  });
  it("operating rows come in a fixed, readable order", () => {
    expect(sec("operating").rows.map((x) => x.key)).toEqual(["net_income", "depreciation", "inventory", "ap", "excise"]);
  });
  it("investing and financing", () => {
    expect(sec("investing").totalCents).toBe(-15_000);
    expect(sec("financing").rows.map((x) => [x.accountCodes[0], x.cents])).toEqual([
      ["34000", -10_000],
      ["41000", -5_000],
    ]);
  });
  it("PROOF: the sections add to the change in cash, to the cent", () => {
    expect(r.beginningCashCents).toBe(100_000);
    expect(r.endingCashCents).toBe(100_000 + 68_500 - 20_000 - 15_000 - 5_000 - 10_000);
    expect(r.netChangeCents).toBe(r.cashChangeCents);
    expect(r.ties).toBe(true);
    expect(r.differenceCents).toBe(0);
    expect(r.problems).toEqual([]);
  });
  it("hints point the right way for a novice", () => {
    expect(row("operating", "inventory")?.hint).toMatch(/bought more stock/);
    expect(row("operating", "ap")?.hint).toMatch(/Unpaid bills grew/);
    expect(row("operating", "excise")?.hint).toMatch(/holding excise/);
    expect(row("operating", "depreciation")?.hint).toMatch(/added back/);
    expect(sec("investing").rows[0].hint).toMatch(/Bought/);
    expect(sec("financing").rows.map((x) => x.hint)).toEqual(["Repaid: cash went out.", "Owners took money out."]);
  });
  it("cash accounts listed for the proof box", () => {
    expect(r.cashAccounts.map((c) => c.code)).toEqual(["10100", "10110"]);
  });
});

describe("the one-sentence story", () => {
  it("names profit, the cash change, and the two biggest reasons", () => {
    const s = cashFlowStory(r);
    expect(s).toMatch(/^You made \$190\.00 profit, and your cash went up by \$185\.00\./);
    expect(s).toContain("bills not yet paid (+$600.00)");
    expect(s).toContain("buying more inventory (−$500.00)");
  });
});

describe("refusals", () => {
  it("a journal that does not balance makes the statement refuse to look finished", () => {
    const bad = buildCashFlow({ lines: [...lines, L("2026-11-15", "10110", 123, 0)], accounts, from: "2026-11-01", to: "2026-11-30" });
    expect(bad.ties).toBe(false);
    expect(bad.differenceCents).toBe(-123);
    expect(bad.problems.join(" ")).toMatch(/does not prove/);
  });
  it("an account missing from the chart is named", () => {
    const bad = buildCashFlow({ lines: [...lines, L("2026-11-15", "99999", 5, 0)], accounts, from: "2026-11-01", to: "2026-11-30" });
    expect(bad.problems.join(" ")).toMatch(/99999/);
  });
});

describe("CSV", () => {
  it("has the sections, the change and the difference line", () => {
    const csv = cashFlowToCsv(r, "Nov 1 – Nov 30, 2026");
    expect(csv).toContain("Net income (profit on your books),190.00");
    expect(csv).toContain("Net change in cash,185.00");
    expect(csv).toContain("Difference (should be 0.00),0.00");
    expect(csv).toContain('"Cash from loans and owners (financing)"'.replace(/"/g, ""));
  });
});

describe("financial statements page: the cash-flow card", () => {
  const base = { nonCurrentClassificationSupplied: false, hasAccumulatedEandP: null, beginningAaaSupplied: false, beginningBasisSupplied: false };
  it("is ready and opens the report once the split is computed", () => {
    const c = statementCards(null, null, blockersFor({ ...base, cashFlowActivitySplitSupplied: true })).find((x) => x.id === "cash_flow");
    expect(c?.readiness).toBe("ready");
    expect(c?.href).toBe(CASH_FLOW_REPORT_HREF);
  });
  it("stays blocked, with no link, if the split were ever not computed", () => {
    const c = statementCards(null, null, blockersFor({ ...base, cashFlowActivitySplitSupplied: false })).find((x) => x.id === "cash_flow");
    expect(c?.readiness).toBe("blocked");
    expect(c?.href).toBeUndefined();
  });
});

describe("wiring", () => {
  it("catalog marks cash flow ready and the page exists, gated and read-only", () => {
    const c = REPORT_CATALOG.flatMap((g) => g.reports).find((x) => x.id === "cash_flow")!;
    expect(c.status).toBe("ready");
    const file = "src/app/admin/books/reports/cash-flow/page.tsx";
    expect(c.href!.replace(/^\//, "src/app/") + "/page.tsx").toBe(file);
    expect(existsSync(file)).toBe(true);
    const src = readFileSync(file, "utf8");
    expect(src).toMatch(/requireBooksAccess\(\)/);
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\(/);
    expect(src).not.toMatch(/payroll|crypto/i);
    expect(readFileSync("src/app/admin/books/reports/csv/route.ts", "utf8")).toMatch(/report === "cash_flow"/);
  });
});
