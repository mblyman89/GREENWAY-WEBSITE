/**
 * PR-6 — "What you owe": A/P Aging Summary, Unpaid Bills, Vendor Balance.
 * Open bills rebuilt from posted 30000 lines; payments applied to the bill
 * they name; tie-out to the ledger; aging buckets; CSV; wiring.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  agingByVendor,
  agingToCsv,
  bucketFor,
  buildOpenBills,
  classifyApLine,
  daysBetween,
  unpaidBillsToCsv,
  vendorBalances,
  vendorBalanceToCsv,
  type ApLine,
} from "@/lib/accounting/reports/ap-core";
import { resolveAsOf } from "@/lib/accounting/reports/report-period-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";

let n = 0;
const bill = (d: string, vendor: string, inv: string, cents: number): ApLine => ({
  journal_date: d,
  journal_no: ++n,
  source_ref: `manifest:${inv}`,
  memo: `Bill — ${vendor} — invoice ${inv}`,
  description: `Accounts payable — ${vendor} invoice ${inv}`,
  debit_cents: 0,
  credit_cents: cents,
});
const pay = (d: string, vendor: string, inv: string, cents: number, id = `p${n}`): ApLine => ({
  journal_date: d,
  journal_no: ++n,
  source_ref: `vendor-pay:${id}`,
  memo: `Vendor payment (ach) — ${vendor} manifest ${inv}`,
  description: `Pay down the bill for ${vendor} manifest ${inv}.`,
  debit_cents: cents,
  credit_cents: 0,
});
const freight = (d: string, carrier: string, inv: string, cents: number): ApLine => ({
  journal_date: d,
  journal_no: ++n,
  source_ref: `freight:${inv}:${carrier.toLowerCase()}`,
  memo: `Freight-in — ${inv}`,
  description: `Owed to ${carrier}.`,
  debit_cents: 0,
  credit_cents: cents,
});

const lines: ApLine[] = [
  bill("2026-08-01", "NCMX, LLC", "A1", 100_000), // 133 days at 12-12 → 90+
  bill("2026-10-20", "NCMX, LLC", "A2", 50_000), // 53 → 31–60
  bill("2026-11-03", "Perma", "B1", 200_000), // 39 → 31–60
  bill("2026-12-01", "Perma", "B2", 30_000), // 11 → current
  pay("2026-12-05", "Perma", "B1", 200_000, "pay-1"), // B1 fully paid
  pay("2026-12-06", "NCMX, LLC", "A2", 20_000, "pay-2"), // A2 part paid
  freight("2026-12-10", "Acme Freight", "B2", 4_500),
  bill("2026-12-20", "Late Co", "Z9", 9_999), // after as-of → ignored
];
const ASOF = "2026-12-12";
const r = buildOpenBills(lines, ASOF);

describe("classifying 30000 lines", () => {
  it("bills, payments (applied to the bill they name), freight, other", () => {
    expect(classifyApLine(lines[0])).toMatchObject({ key: "manifest:A1", kind: "bill", vendor: "NCMX, LLC", ref: "A1" });
    expect(classifyApLine(lines[4])).toMatchObject({ key: "manifest:B1", kind: "payment", vendor: "Perma" });
    expect(classifyApLine(lines[6])).toMatchObject({ kind: "freight", vendor: "Acme Freight", ref: "B2" });
    expect(classifyApLine({ ...lines[0], source_ref: "manual:x", memo: "adj" })).toMatchObject({ kind: "other", key: "manual:x" });
    expect(classifyApLine({ ...lines[4], memo: "odd memo" })).toMatchObject({ key: "vendor-pay:pay-1", kind: "payment" });
  });
});

describe("open bills", () => {
  it("fully-paid bills drop off; part-paid show what is left; later bills ignored", () => {
    expect(r.docs.map((d) => [d.key, d.openCents])).toEqual([
      ["manifest:A1", 100_000],
      ["manifest:A2", 30_000],
      ["manifest:B2", 30_000],
      ["freight:B2:acme freight", 4_500],
    ]);
    const a2 = r.docs.find((d) => d.key === "manifest:A2")!;
    expect(a2).toMatchObject({ billedCents: 50_000, paidCents: 20_000, lastPaymentDate: "2026-12-06", vendor: "NCMX, LLC" });
  });
  it("TIE-OUT: open bills = Accounts Payable on the books, to the cent", () => {
    expect(r.ledgerBalanceCents).toBe(100_000 + 50_000 + 200_000 + 30_000 - 200_000 - 20_000 + 4_500);
    expect(r.openTotalCents).toBe(r.ledgerBalanceCents);
    expect(r.ties).toBe(true);
    expect(r.problems).toEqual([]);
  });
  it("an unmatched payment shows as a vendor credit and is flagged, and the total still ties", () => {
    const x = buildOpenBills([...lines, { ...pay("2026-12-07", "Perma", "B1", 5_000, "pay-3") }], ASOF);
    expect(x.ties).toBe(true);
    expect(x.docs.find((d) => d.key === "manifest:B1")?.openCents).toBe(-5_000);
    expect(x.problems.join(" ")).toMatch(/more than the bill/);
  });
});

describe("aging", () => {
  it("buckets and day counts", () => {
    expect(daysBetween("2026-11-03", "2026-12-12")).toBe(39);
    expect([0, 30, 31, 60, 61, 90, 91].map(bucketFor)).toEqual(["current", "current", "d31_60", "d31_60", "d61_90", "d61_90", "over_90"]);
  });
  it("summary by vendor, biggest first, totals tie", () => {
    const a = agingByVendor(r);
    expect(a.rows.map((x) => x.vendor)).toEqual(["NCMX, LLC", "Perma", "Acme Freight"]);
    expect(a.rows[0].buckets).toEqual({ current: 0, d31_60: 30_000, d61_90: 0, over_90: 100_000 });
    expect(a.totals).toEqual({ current: 34_500, d31_60: 30_000, d61_90: 0, over_90: 100_000 });
    expect(a.totalCents).toBe(r.ledgerBalanceCents);
  });
});

describe("vendor balance", () => {
  it("billed and paid in the period, owed at the end, ties to the books", () => {
    const v = vendorBalances(lines, "2026-12-01", ASOF);
    const perma = v.rows.find((x) => x.vendor === "Perma")!;
    expect(perma).toMatchObject({ billedInPeriodCents: 30_000, paidInPeriodCents: 200_000, owedCents: 30_000, openBills: 1 });
    const ncmx = v.rows.find((x) => x.vendor === "NCMX, LLC")!;
    expect(ncmx).toMatchObject({ billedInPeriodCents: 0, paidInPeriodCents: 20_000, owedCents: 130_000, openBills: 2 });
    expect(v.ties).toBe(true);
    expect(v.rows.some((x) => x.vendor === "Late Co")).toBe(false);
  });
});

describe("as-of date", () => {
  it("uses ?to when it is a real date, otherwise today", () => {
    expect(resolveAsOf("2026-12-12", { to: "2026-11-30" })).toMatchObject({ from: "2026-11-30", to: "2026-11-30" });
    expect(resolveAsOf("2026-12-12", { to: "2026-02-30" }).to).toBe("2026-12-12");
    expect(resolveAsOf("2026-12-12", {}).to).toBe("2026-12-12");
  });
});

describe("CSV", () => {
  it("aging, unpaid bills and vendor balance; vendor names with commas are quoted", () => {
    const a = agingToCsv(r, "As of Dec 12, 2026");
    expect(a).toContain("Vendor,0 – 30 days,31 – 60 days,61 – 90 days,Over 90 days,Total");
    expect(a).toContain('"NCMX, LLC",0.00,300.00,0.00,1000.00,1300.00');
    expect(a).toContain("TOTAL,345.00,300.00,0.00,1000.00,1645.00");
    expect(unpaidBillsToCsv(r, "x")).toContain('"NCMX, LLC",A2,2026-10-20,53,500.00,200.00,300.00');
    expect(vendorBalanceToCsv(vendorBalances(lines, "2026-12-01", ASOF), "x")).toContain("Perma,300.00,2000.00,300.00,1");
  });
});

describe("wiring", () => {
  const pages: Record<string, string> = {
    ap_aging: "src/app/admin/books/reports/ap-aging/page.tsx",
    unpaid_bills: "src/app/admin/books/reports/unpaid-bills/page.tsx",
    vendor_balance: "src/app/admin/books/reports/vendor-balance/page.tsx",
  };
  it("catalog marks the three reports ready and links to real pages", () => {
    const all = REPORT_CATALOG.flatMap((g) => g.reports);
    for (const [id, file] of Object.entries(pages)) {
      const c = all.find((x) => x.id === id)!;
      expect(c.status, id).toBe("ready");
      expect(c.href!.replace(/^\//, "src/app/") + "/page.tsx").toBe(file);
      expect(existsSync(file)).toBe(true);
    }
  });
  it("pages are gated, read-only, and never touch payroll or crypto", () => {
    for (const f of [...Object.values(pages), "src/lib/accounting/reports/ap-store.ts"]) {
      const src = readFileSync(f, "utf8");
      if (f.endsWith("page.tsx")) expect(src, f).toMatch(/requireBooksAccess\(\)/);
      expect(src, f).not.toMatch(/\.(insert|update|upsert|delete)\(/);
      expect(src, f).not.toMatch(/payroll|crypto/i);
    }
    const route = readFileSync("src/app/admin/books/reports/csv/route.ts", "utf8");
    for (const id of ["ap_aging", "unpaid_bills", "vendor_balance"]) expect(route).toContain(`"${id}"`);
  });
});
