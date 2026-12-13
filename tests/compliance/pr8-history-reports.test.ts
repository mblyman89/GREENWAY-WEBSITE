/**
 * PR-8 — the last four reports before payroll: Purchase History, Vendor
 * Ledger, Payment History, Journal. Pure folds over posted ledger lines; CSV;
 * catalog and route wiring.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  buildJournalReport,
  buildPaymentHistory,
  buildPurchaseHistory,
  buildVendorLedger,
  groupJournals,
  journalReportToCsv,
  paymentHistoryToCsv,
  paymentLinesOnly,
  purchaseHistoryToCsv,
  vendorLedgerToCsv,
  type HistLine,
} from "@/lib/accounting/reports/history-core";
import type { ApLine } from "@/lib/accounting/reports/ap-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";

const ln = (no: number, d: string, kind: string, ref: string, memo: string, code: string, name: string, dr: number, cr: number): HistLine => ({
  journal_date: d,
  journal_no: no,
  journal_status: "posted",
  source_kind: kind,
  source_ref: ref,
  memo,
  description: null,
  account_code: code,
  account_name: name,
  debit_cents: dr,
  credit_cents: cr,
});

const LINES: HistLine[] = [
  // A bill from before the period (opening balance only).
  ln(90, "2026-02-15", "purchase", "manifest:100", "Bill — Acme — invoice X1", "20800", "Inventory In Transit", 3000, 0),
  ln(90, "2026-02-15", "purchase", "manifest:100", "Bill — Acme — invoice X1", "30000", "Accounts Payable", 0, 3000),
  // A bill in the period, with a 1.00 discount.
  ln(101, "2026-03-02", "purchase", "manifest:111", "Bill — Goodgood — invoice INV1", "20800", "Inventory In Transit", 10000, 0),
  ln(101, "2026-03-02", "purchase", "manifest:111", "Bill — Goodgood — invoice INV1", "60900", "Purchase Discounts", 0, 100),
  ln(101, "2026-03-02", "purchase", "manifest:111", "Bill — Goodgood — invoice INV1", "30000", "Accounts Payable", 0, 9900),
  // Its receipt: which inventory the goods went into.
  ln(102, "2026-03-03", "purchase", "111#receipt", "Receipt", "20010", "Inventory — Flower", 9900, 0),
  ln(102, "2026-03-03", "purchase", "111#receipt", "Receipt", "20800", "Inventory In Transit", 0, 9900),
  // A check to Goodgood.
  ln(103, "2026-03-10", "manual", "vendor-pay:p1", "Vendor payment (check) — Goodgood manifest 111", "30000", "Accounts Payable", 5000, 0),
  ln(103, "2026-03-10", "manual", "vendor-pay:p1", "Vendor payment (check) — Goodgood manifest 111", "10200", "Bank Operating", 0, 5000),
  // Till close: a move between our own accounts, not a payment.
  ln(104, "2026-03-11", "bank", "till-close:7", "Till close", "10100", "Vault", 2000, 0),
  ln(104, "2026-03-11", "bank", "till-close:7", "Till close", "10110", "Tills", 0, 2000),
  // An approved bank-feed expense.
  ln(105, "2026-03-12", "bank", "plaid:abc", "Bank feed: Comcast", "61000", "Internet", 1500, 0),
  ln(105, "2026-03-12", "bank", "plaid:abc", "Bank feed: Comcast", "10200", "Bank Operating", 0, 1500),
  // A register sale.
  ln(106, "2026-03-12", "pos_sale", "pos:1", "Sale", "10110", "Tills", 1000, 0),
  ln(106, "2026-03-12", "pos_sale", "pos:1", "Sale", "40000", "Sales", 0, 1000),
];
const FROM = "2026-03-01";
const TO = "2026-03-31";
const AP_LINES: ApLine[] = LINES.filter((l) => l.account_code === "30000").map((l) => ({
  journal_date: l.journal_date,
  journal_no: l.journal_no,
  source_ref: l.source_ref,
  memo: l.memo,
  description: l.description,
  debit_cents: l.debit_cents,
  credit_cents: l.credit_cents,
}));

describe("groupJournals", () => {
  it("groups by number, debits first, and sums both sides", () => {
    const j = groupJournals(LINES).find((x) => x.no === 101)!;
    expect(j.lines[0].account_code).toBe("20800");
    expect(j.debitCents).toBe(10000);
    expect(j.creditCents).toBe(10000);
  });
});

describe("Purchase History", () => {
  const p = buildPurchaseHistory(LINES, FROM, TO);
  it("lists the bill (with discount and what-for) and the bank-feed purchase", () => {
    expect(p.rows.map((r) => [r.kind, r.vendor, r.amountCents])).toEqual([
      ["bill", "Goodgood", 9900],
      ["direct", "Comcast", 1500],
    ]);
    const bill = p.rows[0];
    expect(bill.discountCents).toBe(100);
    expect(bill.what).toEqual(["Flower"]);
    expect(p.rows[1].paidFrom).toBe("Bank Operating");
  });
  it("ties bills to new Accounts Payable charges; a payment is not a charge", () => {
    expect(p.totals.billedCents).toBe(9900);
    expect(p.apCreditsCents).toBe(9900);
    expect(p.ties).toBe(true);
    expect(p.totals.amountCents).toBe(11400);
  });
  it("leaves out bills from before the period", () => {
    expect(p.rows.some((r) => r.vendor === "Acme")).toBe(false);
  });
  it("CSV has a header and a total", () => {
    const csv = purchaseHistoryToCsv(p, "March 2026");
    expect(csv.split("\n")[0]).toContain("Purchase");
    expect(csv).toContain("Goodgood");
  });
});

describe("Vendor Ledger", () => {
  const v = buildVendorLedger(AP_LINES, FROM, TO);
  it("carries the opening balance and runs the balance through bills and payments", () => {
    const acme = v.blocks.find((b) => b.vendor === "Acme")!;
    expect(acme.openingCents).toBe(3000);
    expect(acme.entries).toHaveLength(0);
    expect(acme.closingCents).toBe(3000);
    const gg = v.blocks.find((b) => b.vendor === "Goodgood")!;
    expect(gg.entries.map((e) => [e.type, e.chargeCents, e.paymentCents, e.balanceCents])).toEqual([
      ["Bill", 9900, 0, 9900],
      ["Payment", 0, 5000, 4900],
    ]);
  });
  it("ties to Accounts Payable at the end date", () => {
    expect(v.totals.closingCents).toBe(7900);
    expect(v.apBalanceCents).toBe(7900);
    expect(v.ties).toBe(true);
  });
  it("CSV lists start, entries and end per vendor", () => {
    const csv = vendorLedgerToCsv(v, "March 2026");
    expect(csv).toContain("Balance at start");
    expect(csv).toContain("Balance at end");
  });
});

describe("Payment History", () => {
  const facts = { refs: { "vendor-pay:p1": { method: "check", reference: "1234" } }, cleared: {} as Record<number, string> };
  it("keeps only journals that paid someone (no register sales, no till moves)", () => {
    const nos = [...new Set(paymentLinesOnly(LINES).map((l) => l.journal_no))];
    expect(nos).toEqual([103, 104, 105]);
    const p = buildPaymentHistory(paymentLinesOnly(LINES), FROM, TO, facts);
    expect(p.rows.map((r) => r.journalNo)).toEqual([103, 105]);
  });
  it("shows the check number and that it is waiting for the bank", () => {
    const p = buildPaymentHistory(LINES, FROM, TO, facts);
    const chk = p.rows.find((r) => r.journalNo === 103)!;
    expect(chk.payee).toBe("Goodgood");
    expect(chk.method).toBe("Check #1234");
    expect(chk.status).toBe("waiting");
    expect(p.totals.waitingCount).toBe(1);
    expect(p.totals.checksWaiting).toBe(1);
    expect(p.rows.find((r) => r.journalNo === 105)!.status).toBe("bank_feed");
    expect(p.totals.amountCents).toBe(6500);
  });
  it("turns cleared once the bank has shown it", () => {
    const p = buildPaymentHistory(LINES, FROM, TO, { ...facts, cleared: { 103: "2026-03-14" } });
    const chk = p.rows.find((r) => r.journalNo === 103)!;
    expect(chk.status).toBe("cleared");
    expect(chk.clearedOn).toBe("2026-03-14");
    expect(p.totals.waitingCount).toBe(0);
  });
  it("still works without facts (says so)", () => {
    const p = buildPaymentHistory(LINES, FROM, TO, null);
    expect(p.factsRead).toBe(false);
    expect(p.rows.find((r) => r.journalNo === 103)!.method).toBe("Check");
  });
  it("CSV", () => {
    expect(paymentHistoryToCsv(buildPaymentHistory(LINES, FROM, TO, facts), "March 2026")).toContain("Check #1234");
  });
});

describe("Journal", () => {
  it("lists every entry in the period, counts by type, and is balanced", () => {
    const r = buildJournalReport(LINES, { from: FROM, to: TO });
    expect(r.matched).toBe(6);
    expect(r.unbalanced).toEqual([]);
    expect(r.totals.debitCents).toBe(r.totals.creditCents);
    expect(r.kinds.find((k) => k.kind === "pos_sale")!.count).toBe(1);
  });
  it("filters by type and searches (a number is an exact entry)", () => {
    expect(buildJournalReport(LINES, { from: FROM, to: TO, kind: "pos_sale" }).journals.map((j) => j.no)).toEqual([106]);
    expect(buildJournalReport(LINES, { from: FROM, to: TO, kind: "!pos_sale" }).journals.map((j) => j.no)).toEqual([101, 102, 103, 104, 105]);
    expect(buildJournalReport(LINES, { from: FROM, to: TO, q: "103" }).journals.map((j) => j.no)).toEqual([103]);
    expect(buildJournalReport(LINES, { from: FROM, to: TO, q: "#103" }).journals.map((j) => j.no)).toEqual([103]);
    expect(buildJournalReport(LINES, { from: FROM, to: TO, q: "comcast" }).journals.map((j) => j.no)).toEqual([105]);
    expect(buildJournalReport(LINES, { from: FROM, to: TO, q: "30000" }).journals.map((j) => j.no)).toEqual([101, 103]);
  });
  it("pages", () => {
    const r = buildJournalReport(LINES, { from: FROM, to: TO, page: 3, pageSize: 2 });
    expect(r.pages).toBe(3);
    expect(r.journals.map((j) => j.no)).toEqual([105, 106]);
    expect(buildJournalReport(LINES, { from: FROM, to: TO, page: 99, pageSize: 2 }).page).toBe(3);
  });
  it("flags an entry that does not balance", () => {
    const bad = [...LINES, ln(107, "2026-03-20", "manual", "", "Oops", "61000", "Internet", 500, 0)];
    expect(buildJournalReport(bad, { from: FROM, to: TO }).unbalanced).toEqual([107]);
  });
  it("CSV exports every match, not just one page", () => {
    const csv = journalReportToCsv(LINES, { from: FROM, to: TO }, "March 2026");
    expect(csv.split("\n").length).toBe(2 + LINES.filter((l) => l.journal_date >= FROM).length + 1);
  });
});

describe("PR-8 wiring", () => {
  const want: Record<string, string> = {
    purchase_journal: "/admin/books/reports/purchase-journal",
    vendor_ledger: "/admin/books/reports/vendor-ledger",
    payment_history: "/admin/books/reports/payment-history",
    journal_report: "/admin/books/reports/journal",
  };
  it("catalog marks the four reports ready with their pages", () => {
    const all = REPORT_CATALOG.flatMap((g) => g.reports);
    for (const [id, href] of Object.entries(want)) {
      const r = all.find((x) => x.id === id)!;
      expect(r.status).toBe("ready");
      expect(r.href).toBe(href);
      expect(existsSync(`src/app${href}/page.tsx`)).toBe(true);
    }
  });
  it("CSV route serves all four", () => {
    const route = readFileSync("src/app/admin/books/reports/csv/route.ts", "utf8");
    for (const k of ["purchase_journal", "vendor_ledger", "payment_history", '"journal"']) expect(route).toContain(k);
  });
  it("pages are read-only (no server actions, no writes)", () => {
    for (const href of Object.values(want)) {
      const src = readFileSync(`src/app${href}/page.tsx`, "utf8");
      expect(src).not.toMatch(/"use server"|\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
      expect(src).toContain("requireBooksAccess");
    }
  });
});
