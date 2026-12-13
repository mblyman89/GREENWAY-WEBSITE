/**
 * PR-7 — Sales, tax and receivables reports: Sales Summary, Gross vs
 * Discounts & Loyalty, Sales by Category, Excise & Sales Tax Liability,
 * Receivables Aging. Pure folds over posted lines + register discount facts;
 * CSV; catalog and route wiring.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  buildReceivablesAging,
  buildSalesByCategory,
  buildSalesSummary,
  buildTaxLiability,
  defaultGroupBy,
  orderIdFromRef,
  orderIdsIn,
  receivablesToCsv,
  salesByCategoryToCsv,
  salesRowLabel,
  salesSummaryToCsv,
  taxLiabilityToCsv,
  type SalesLedgerLine,
  type TaxLine,
} from "@/lib/accounting/reports/sales-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";

const A = "acc2b9ed-ab33-4ee5-88c7-625b25ce1f66";
const B = "5aed3137-618c-44c4-9489-f83d539f90c8";

const ln = (d: string, ref: string | null, code: string, dr: number, cr: number, name = code, kind: string | null = "pos_sale"): SalesLedgerLine => ({
  journal_date: d,
  source_kind: kind,
  source_ref: ref,
  account_code: code,
  account_name: name,
  debit_cents: dr,
  credit_cents: cr,
});

/** One register sale the way the posting service writes it: till = sales + excise + sales tax. */
function sale(d: string, id: string, till: number, sales: number, excise: number, tax: number, cat = "010", cogs = 0): SalesLedgerLine[] {
  const ref = `order:${id}#revenue`;
  const out = [
    ln(d, ref, "10110", till, 0, "Cash on Hand — Tills"),
    ln(d, ref, `50${cat}`, 0, sales, "Sales — Flower"),
    ln(d, ref, "32000", 0, excise),
    ln(d, ref, "32100", 0, tax),
  ];
  if (cogs) {
    out.push(ln(d, `order:${id}#cogs`, `60${cat}`, cogs, 0, "COGS — Flower"), ln(d, `order:${id}#cogs`, `20${cat}`, 0, cogs));
  }
  return out;
}

describe("PR-7 order references", () => {
  it("reads the order id only from revenue journals", () => {
    expect(orderIdFromRef(`order:${A}#revenue`)).toBe(A);
    expect(orderIdFromRef(`order:${A}#cogs`)).toBeNull();
    expect(orderIdFromRef("refunds:2026-11-02")).toBeNull();
    expect(orderIdFromRef(null)).toBeNull();
  });
  it("collects each booked order once", () => {
    const lines = [...sale("2026-11-01", A, 1000, 683, 253, 64), ...sale("2026-11-01", B, 4200, 2871, 1062, 267)];
    expect(orderIdsIn(lines).sort()).toEqual([A, B].sort());
  });
});

describe("PR-7 Sales Summary", () => {
  const lines = [...sale("2026-11-01", A, 1000, 683, 253, 64), ...sale("2026-11-02", B, 4200, 2871, 1062, 267)];
  const orders = [
    { id: A, savingsCents: 0, loyaltyCents: 0 },
    { id: B, savingsCents: 1800, loyaltyCents: 600 },
  ];

  it("rebuilds the waterfall: shelf − discounts − loyalty = paid = sales + taxes", () => {
    const s = buildSalesSummary({ lines, orders, from: "2026-11-01", to: "2026-11-30", groupBy: "day" });
    expect(s.rows).toHaveLength(2);
    const b = s.rows[1];
    expect(b.paidCents).toBe(4200);
    expect(b.loyaltyCents).toBe(600);
    expect(b.discountCents).toBe(1200); // savings minus loyalty
    expect(b.shelfCents).toBe(6000);
    expect(b.netSalesCents + b.exciseCents + b.salesTaxCents).toBe(b.paidCents);
    expect(s.totals.ties).toBe(true);
    expect(s.totals.orders).toBe(2);
    expect(s.totals.loyaltyOrders).toBe(1);
    expect(s.totals.discountOrders).toBe(1);
    expect(s.avgOrderCents).toBe(2600);
    expect(s.discountShareTenths).toBe(Math.round((1800 * 1000) / 7000));
  });

  it("groups by month and clips month bounds to the period", () => {
    const s = buildSalesSummary({ lines: [...lines, ...sale("2026-12-05", "11db670a-3fcf-4efe-b033-e1def277e941", 100, 70, 20, 10)], orders, from: "2026-11-01", to: "2026-12-10", groupBy: "month" });
    expect(s.rows.map((r) => r.key)).toEqual(["2026-11", "2026-12"]);
    expect(s.rows[1].to).toBe("2026-12-10");
    expect(salesRowLabel(s.rows[0], "month")).toBe("November 2026");
  });

  it("ignores lines outside the period and non-register journals", () => {
    const extra = [ln("2026-10-31", `order:${A}#revenue`, "50010", 0, 999), ln("2026-11-03", "manifest:1", "30000", 0, 500, "AP", "purchase")];
    const s = buildSalesSummary({ lines: [...lines, ...extra], orders, from: "2026-11-01", to: "2026-11-30" });
    expect(s.totals.netSalesCents).toBe(683 + 2871);
  });

  it("flags a day that does not balance instead of hiding it", () => {
    const bad = [...lines, ln("2026-11-02", `order:${B}#revenue`, "50010", 0, 5)];
    const s = buildSalesSummary({ lines: bad, orders, from: "2026-11-01", to: "2026-11-30", groupBy: "day" });
    expect(s.rows[1].ties).toBe(false);
    expect(s.totals.ties).toBe(false);
    expect(s.problems.join(" ")).toMatch(/does not balance/);
  });

  it("counts booked sales with no register order, and keeps money totals right", () => {
    const s = buildSalesSummary({ lines, orders: [], from: "2026-11-01", to: "2026-11-30" });
    expect(s.missingOrders).toBe(2);
    expect(s.totals.paidCents).toBe(5200);
    expect(s.totals.shelfCents).toBe(5200);
    expect(s.problems.join(" ")).toMatch(/no register order/);
  });

  it("treats a till line with no order (a refund day) as a refund and still balances", () => {
    const refund = [ln("2026-11-02", "refunds:2026-11-02", "10110", 0, 420), ln("2026-11-02", "refunds:2026-11-02", "50010", 287, 0), ln("2026-11-02", "refunds:2026-11-02", "32000", 106, 0), ln("2026-11-02", "refunds:2026-11-02", "32100", 27, 0)];
    const s = buildSalesSummary({ lines: [...lines, ...refund], orders, from: "2026-11-01", to: "2026-11-30", groupBy: "day" });
    expect(s.rows[1].refundCents).toBe(-420);
    expect(s.rows[1].ties).toBe(true);
  });

  it("lists non-register sales-account entries (cash over/short) so the P&L total is explained", () => {
    const extra = [ln("2026-11-30", "bank:count", "50920", 0, 6007, "Cash Over / (Short)", "bank")];
    const s = buildSalesSummary({ lines: [...lines, ...extra], orders, from: "2026-11-01", to: "2026-11-30" });
    expect(s.totals.netSalesCents).toBe(683 + 2871);
    expect(s.otherSalesCents).toBe(6007);
    expect(s.otherSales).toEqual([{ code: "50920", name: "Cash Over / (Short)", cents: 6007 }]);
    expect(s.totals.ties).toBe(true);
  });

  it("uses days for short periods and months for long ones", () => {
    expect(defaultGroupBy("2026-11-01", "2026-11-30")).toBe("day");
    expect(defaultGroupBy("2026-01-01", "2026-12-31")).toBe("month");
  });

  it("exports CSV with discounts shown as negatives and a total row", () => {
    const csv = salesSummaryToCsv(buildSalesSummary({ lines, orders, from: "2026-11-01", to: "2026-11-30", groupBy: "day" }), "Nov 2026");
    expect(csv.split("\n")[1]).toMatch(/^Period,Orders,Shelf price,Discounts,Loyalty,Customers paid/);
    expect(csv).toMatch(/2026-11-02,1,60\.00,-12\.00,-6\.00,42\.00/);
    expect(csv).toMatch(/\nTotal,2,/);
  });
});

describe("PR-7 Sales by Category", () => {
  it("pairs each sales account with its COGS account and computes margin and share", () => {
    const lines = [...sale("2026-11-01", A, 1000, 600, 300, 100, "010", 240), ...sale("2026-11-01", B, 1000, 400, 400, 200, "120", 300)];
    const c = buildSalesByCategory(lines, "2026-11-01", "2026-11-30");
    expect(c.rows.map((r) => r.suffix)).toEqual(["010", "120"]);
    expect(c.rows[0].name).toBe("Flower");
    expect(c.rows[0].grossProfitCents).toBe(360);
    expect(c.rows[0].marginTenths).toBe(600);
    expect(c.rows[0].shareTenths).toBe(600);
    expect(c.totals.grossProfitCents).toBe(1000 - 540);
    const csv = salesByCategoryToCsv(c, "Nov 2026");
    expect(csv).toMatch(/\nFlower,6\.00,2\.40,3\.60,60\.0,60\.0/);
    expect(csv).toMatch(/\nTotal,10\.00,5\.40,4\.60,46\.0,100\.0/);
  });
  it("keeps 509xx adjustments (cash over/short) last, with no margin or share, but in the totals", () => {
    const lines = [...sale("2026-11-01", A, 1000, 600, 300, 100, "010", 240), ln("2026-11-30", "bank:count", "50920", 0, 50, "Cash Over / (Short)", "bank")];
    const c = buildSalesByCategory(lines, "2026-11-01", "2026-11-30");
    const adj = c.rows[c.rows.length - 1];
    expect(adj.suffix).toBe("920");
    expect(adj.isAdjustment).toBe(true);
    expect(adj.marginTenths).toBeNull();
    expect(adj.shareTenths).toBe(0);
    expect(c.totals.salesCents).toBe(650);
  });
});

describe("PR-7 Tax Liability", () => {
  const t = (d: string, code: string, dr: number, cr: number): TaxLine => ({ journal_date: d, account_code: code, debit_cents: dr, credit_cents: cr });
  const lines = [t("2026-10-20", "32000", 0, 1000), t("2026-11-05", "32000", 0, 500), t("2026-11-20", "32000", 1000, 0), t("2026-12-02", "32000", 0, 300), t("2026-11-07", "32100", 0, 200)];

  it("rolls start + collected − paid = end, per account and in total", () => {
    const r = buildTaxLiability(lines, "2026-11-01", "2026-12-31");
    const ex = r.accounts.find((a) => a.code === "32000")!;
    expect(ex.startCents).toBe(1000);
    expect(ex.collectedCents).toBe(800);
    expect(ex.paidCents).toBe(1000);
    expect(ex.endCents).toBe(800);
    expect(ex.months.map((m) => [m.key, m.endCents])).toEqual([
      ["2026-11", 500],
      ["2026-12", 800],
    ]);
    expect(r.totals.endCents).toBe(800 + 200);
    expect(r.accounts.find((a) => a.code === "32200")!.endCents).toBe(0);
  });

  it("ignores lines after the end date", () => {
    const r = buildTaxLiability([...lines, t("2027-01-02", "32100", 0, 9999)], "2026-11-01", "2026-12-31");
    expect(r.totals.collectedCents).toBe(1000);
  });

  it("exports CSV", () => {
    const csv = taxLiabilityToCsv(buildTaxLiability(lines, "2026-11-01", "2026-12-31"), "Nov – Dec 2026");
    expect(csv).toMatch(/\n32000,Cannabis excise tax \(37%\),10\.00,8\.00,10\.00,8\.00/);
  });
});

describe("PR-7 Receivables Aging", () => {
  const t = (d: string, code: string, dr: number, cr: number): TaxLine => ({ journal_date: d, account_code: code, debit_cents: dr, credit_cents: cr });

  it("ages what is owed to you first-in, first-out", () => {
    const lines = [t("2026-08-01", "12100", 500, 0), t("2026-11-20", "12100", 300, 0), t("2026-12-01", "12100", 0, 200)];
    const r = buildReceivablesAging(lines, "2026-12-12");
    const adv = r.rows.find((x) => x.code === "12100")!;
    expect(adv.balanceCents).toBe(600);
    expect(adv.buckets.over_90).toBe(300); // 500 − 200 repaid, oldest first
    expect(adv.buckets.current).toBe(300);
    expect(adv.oldestOpenDate).toBe("2026-08-01");
    expect(r.owedToYouCents).toBe(600);
  });

  it("does not age a balance you owe; reports it separately", () => {
    const r = buildReceivablesAging([t("2026-11-01", "36000", 0, 700)], "2026-12-12");
    const rel = r.rows.find((x) => x.code === "36000")!;
    expect(rel.balanceCents).toBe(-700);
    expect(Object.values(rel.buckets).every((v) => v === 0)).toBe(true);
    expect(r.youOweCents).toBe(700);
    expect(r.owedToYouCents).toBe(0);
  });

  it("shows all three accounts even when empty, and exports CSV", () => {
    const r = buildReceivablesAging([], "2026-12-12");
    expect(r.rows.map((x) => x.code)).toEqual(["12100", "12300", "36000"]);
    expect(receivablesToCsv(r, "As of Dec 12, 2026").trim().split("\n")).toHaveLength(5);
  });
});

describe("PR-7 wiring", () => {
  const pages = ["sales-summary", "discounts", "sales-by-category", "tax-liability", "receivables"];
  it("every page exists, checks books access and reads real data", () => {
    for (const p of pages) {
      const f = `src/app/admin/books/reports/${p}/page.tsx`;
      expect(existsSync(f), f).toBe(true);
      const src = readFileSync(f, "utf8");
      expect(src).toMatch(/await requireBooksAccess\(\)/);
      expect(src).toMatch(/RefusalNotice/);
    }
  });
  it("the catalog marks the five reports ready with the right links", () => {
    const all = REPORT_CATALOG.flatMap((g) => g.reports);
    const want: Record<string, string> = {
      sales_summary: "/admin/books/reports/sales-summary",
      gross_vs_disc: "/admin/books/reports/discounts",
      sales_by_cat: "/admin/books/reports/sales-by-category",
      tax_liability: "/admin/books/reports/tax-liability",
      ar_aging: "/admin/books/reports/receivables",
    };
    for (const [id, href] of Object.entries(want)) {
      const r = all.find((x) => x.id === id)!;
      expect(r.status, id).toBe("ready");
      expect(r.href, id).toBe(href);
    }
  });
  it("the CSV route serves each new report", () => {
    const src = readFileSync("src/app/admin/books/reports/csv/route.ts", "utf8");
    for (const k of ["sales_summary", "discounts", "sales_by_category", "tax_liability", "receivables"]) expect(src).toContain(`"${k}"`);
  });
  it("the store reads only booked orders' discount columns (read-only)", () => {
    const src = readFileSync("src/lib/accounting/reports/sales-store.ts", "utf8");
    expect(src).toContain('select("id, savings_minor_units, loyalty_discount_minor_units")');
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
});
