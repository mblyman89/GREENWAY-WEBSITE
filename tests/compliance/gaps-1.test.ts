/**
 * GAPS-1: the pieces still missing beside QuickBooks and Sage, finished before
 * the audit.
 *
 * Owner, verbatim (2026-12-24): "I want the order to be finish the remaining
 * pieces, the eight places you outlined. I would like to add the screen to show
 * the cost of goods sold both ways, our way and the conservative way. then do
 * the audit."
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildTrialBalance, foldBalanceForward, natureMapFrom, periodActivityOnly, rollPriorYearProfit, type LedgerLineLike,
} from "@/lib/accounting/books-ledger-guidance-core";
import { ATTACHMENT_BUCKET, __runEntryAttachmentsTests } from "@/lib/accounting/entry-attachments-core";
import { __runFilingCenterTests } from "@/lib/accounting/filing-center-core";
import { buildFsScreen, fsLedgerHref } from "@/lib/accounting/financial-statements-ui-core";
import { __runRepeatingEntriesTests } from "@/lib/accounting/repeating-entries-core";
import { __runBudgetTests } from "@/lib/accounting/reports/budget-core";
import { __runCogsBothWaysTests } from "@/lib/accounting/reports/cogs-both-ways-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";
import { __runVendor1099Tests } from "@/lib/accounting/reports/vendor-1099-core";
import { DOC_MIME_TYPES, MAX_DOC_BYTES } from "@/lib/payments/ach-document-intake-core";
import { __runCheckPrintTests } from "@/lib/payments/check-print-core";
import { __runPayrollReportsTests } from "@/lib/payroll/payroll-reports-core";

import { GREENWAY_FACTS } from "./greenway-chart-fixture";

const ROOT = process.cwd();
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("the new arithmetic checks itself", () => {
  it.each([
    ["filing center", __runFilingCenterTests, 12],
    ["repeating entries", __runRepeatingEntriesTests, 20],
    ["budget", __runBudgetTests, 17],
    ["cost of goods sold both ways", __runCogsBothWaysTests, 12],
    ["1099 totals", __runVendor1099Tests, 17],
    ["check printing", __runCheckPrintTests, 22],
    ["payroll reports", __runPayrollReportsTests, 17],
  ] as const)("%s", (_name, run, least) => {
    const r = run();
    expect(r.failed).toBe(0);
    expect(r.passed).toBeGreaterThanOrEqual(least);
  });
});

// Opening cash 5,000.00; Nov sale 1,000.00; Dec sale 300.00; Jan 2027 sale 70.00.
const row = (date: string, no: number, code: string, signed: number): LedgerLineLike => ({
  journal_date: date, journal_no: no, journal_status: "posted", account_code: code,
  account_name: GREENWAY_FACTS.find((f) => f.code === code)?.name ?? code, memo: null, description: null, source_kind: null, source_ref: null,
  debit_cents: Math.max(signed, 0), credit_cents: Math.max(-signed, 0),
}) as LedgerLineLike;
const pair = (date: string, no: number, dr: string, cr: string, cents: number) => [row(date, no, dr, cents), row(date, no, cr, -cents)];
const BOOKS = [
  ...pair("2026-11-01", 1, "10100", "40400", 500000),
  ...pair("2026-11-15", 2, "10100", "50010", 100000),
  ...pair("2026-12-15", 3, "10100", "50010", 30000),
  ...pair("2027-01-05", 4, "10100", "50010", 7000),
];
const natures = natureMapFrom(GREENWAY_FACTS);
const fold = (rows: LedgerLineLike[], from: string) => foldBalanceForward(rows, from, natures);
const upTo = (to: string, rows = BOOKS) => rows.filter((r) => r.journal_date <= to);
const bal = (tb: ReturnType<typeof buildTrialBalance>, code: string) => tb.lines.find((l) => l.accountCode === code)?.balanceCents ?? 0;

describe("the first day of 2027 does not break the books", () => {
  it("without the carry, the trial balance is out by exactly the 2026 profit", () => {
    expect(buildTrialBalance(fold(BOOKS, "2027-01-01"), GREENWAY_FACTS).foots).toBe(false);
  });
  it("with it, last year's profit sits in Retained Earnings and the books balance", () => {
    const tb = buildTrialBalance(rollPriorYearProfit(fold(BOOKS, "2027-01-01")), GREENWAY_FACTS);
    expect(tb.foots).toBe(true);
    expect(bal(tb, "40300")).toBe(-130000);
    expect(bal(tb, "50010")).toBe(-7000);
  });
  it("a posted closing entry is not carried a second time", () => {
    const closed = [...BOOKS, ...pair("2026-12-31", 5, "50010", "40300", 130000)];
    const tb = buildTrialBalance(rollPriorYearProfit(fold(closed, "2027-01-01")), GREENWAY_FACTS);
    expect(tb.foots).toBe(true);
    expect(bal(tb, "40300")).toBe(-130000);
  });
});

describe("a one-month income statement is one month", () => {
  const screen = (from: string, to: string) => {
    const rows = upTo(to);
    return buildFsScreen({
      view: buildTrialBalance(periodActivityOnly(fold(rows, from)), GREENWAY_FACTS),
      balanceView: buildTrialBalance(rollPriorYearProfit(fold(rows, `${to.slice(0, 4)}-01-01`)), GREENWAY_FACTS),
      facts: GREENWAY_FACTS, entityCode: "greenway", fromDate: from, toDate: to, nonCurrentAccountCodes: [], 
      factsOnFile: { nonCurrentClassificationSupplied: false, cashFlowActivitySplitSupplied: false, hasAccumulatedEandP: null, beginningAaaSupplied: false, beginningBasisSupplied: false },
    });
  };
  it("December shows December's sales, and the balance sheet still ties", () => {
    const s = screen("2026-12-01", "2026-12-31");
    if (!s.income?.ok || !s.balance?.ok) throw new Error(`refused: ${JSON.stringify(s.blockers)}`);
    expect(s.income.statement.netIncomeCents).toBe(30000);
    expect(s.yearToDateProfitCents).toBe(130000);
    expect(s.balance.statement.totalAssetsCents).toBe(630000);
    expect(s.balance.statement.totalLiabilitiesAndEquityCents).toBe(630000);
  });
  it("January 2027 starts its own year and still ties", () => {
    const s = screen("2027-01-01", "2027-01-31");
    if (!s.income?.ok || !s.balance?.ok) throw new Error(`refused: ${JSON.stringify(s.blockers)}`);
    expect(s.income.statement.netIncomeCents).toBe(7000);
    expect(s.yearToDateProfitCents).toBe(7000);
    expect(s.balance.statement.totalLiabilitiesAndEquityCents).toBe(637000);
  });
  it("the screens use these, and none is stuck in 2026", () => {
    const store = src("src/lib/accounting/financial-statements-store.ts");
    expect(store).toContain("buildTrialBalance(periodActivityOnly(");
    expect(store).toContain("rollPriorYearProfit(foldBalanceForward(rows, fiscalYearStartOf(toDate)");
    const tb = src("src/app/admin/books/trial-balance/page.tsx");
    expect(tb).toContain("rollPriorYearProfit(");
    expect(tb).not.toMatch(/sp\.to \|\| "2026/);
  });
});

describe("every new screen has a door", () => {
  const all = REPORT_CATALOG.flatMap((g) => g.reports);
  it.each(["budget", "cogs_both_ways", "vendor_1099", "payroll_summary", "payroll_tax_liab", "employer_cost"])("%s is in the report list and its page exists", (id) => {
    const r = all.find((x) => x.id === id);
    expect(r?.status).toBe("ready");
    expect(existsSync(join(ROOT, `src/app${r?.href}/page.tsx`))).toBe(true);
  });
  it("a statement line opens its own account and dates", () => {
    expect(fsLedgerHref("greenway", "60010", "2026-12-01", "2026-12-31")).toBe("/admin/books/ledger?entity=greenway&account=60010&from=2026-12-01&to=2026-12-31");
    expect(src("src/app/admin/books/financial-statements/page.tsx")).toContain("fsLedgerHref(");
  });
  it("the check screens are linked from where the work happens", () => {
    expect(src("src/app/admin/payroll/[id]/page.tsx")).toContain("/checks");
    expect(src("src/app/admin/vendor-payments/page.tsx")).toContain("/admin/vendor-payments/checks");
  });
});

describe("printing a check gives nothing away", () => {
  const files = ["src/components/admin/checks/CheckSheets.tsx", "src/app/admin/payroll/[id]/checks/page.tsx", "src/app/admin/vendor-payments/checks/page.tsx"];
  it.each(files)("%s never touches a bank or social security number", (f) => {
    expect(src(f)).not.toMatch(/bank_routing|bank_account|routingNumber|accountNumber|\bssn\b/);
  });
  it("the loader only asks whether a bank account is on file, never passes it on", () => {
    const s = src("src/lib/payments/check-print-store.ts");
    expect(s.match(/bank_routing|bank_account_number/g)).toHaveLength(2);
    expect(s).toContain("lineHasBank: Boolean(l.bank_routing && l.bank_account_number)");
  });
  it("the saved record is the line and the number, never pay", () => {
    const a = src("src/app/admin/payroll/[id]/checks/actions.ts");
    expect(a).toContain("after: { checks }");
    expect(a).toContain("return { lineId, checkNo:");
    expect(a).not.toMatch(/net_cents|netCents|amountCents/);
  });
  it("a tax ID typed into the 1099 answers is refused before saving, because staff can read that table", () => {
    const a = src("src/app/admin/books/reports/vendor-1099/actions.ts");
    expect(a.indexOf("if (looksLikeTaxId(")).toBeGreaterThan(0);
    expect(a.indexOf("if (looksLikeTaxId(")).toBeLessThan(a.indexOf("await changeBooksSetting"));
  });
});

describe("receipts kept with the entry", () => {
  it("the file rules check themselves", () => {
    const r = __runEntryAttachmentsTests();
    expect(r.failures).toEqual([]);
    expect(r.passed).toBeGreaterThanOrEqual(16);
  });
  it("the database and the screen allow the same files", () => {
    const sql = src("supabase/migrations/0393_entry_attachments.sql");
    for (const m of DOC_MIME_TYPES) expect(sql).toContain(`'${m}'`);
    expect(sql).toContain(`size_bytes <= ${MAX_DOC_BYTES}`);
    expect(sql).toContain(`'${ATTACHMENT_BUCKET}', '${ATTACHMENT_BUCKET}', false`);
  });
  it("a file is recorded only after what arrived was checked", () => {
    const a = src("src/app/admin/books/attachments/actions.ts");
    const finish = a.slice(a.indexOf("export async function finishAttachmentAction"));
    expect(finish.indexOf("checkStored(")).toBeGreaterThan(0);
    expect(finish.indexOf("checkStored(")).toBeLessThan(finish.indexOf("insertAttachment("));
    for (const fn of a.split("export async function ").slice(1)) expect(fn).toContain("await requireBooksAccess()");
  });
  it("it opens from a draft and from the Journal", () => {
    expect(src("src/app/admin/books/drafts/DraftQueue.tsx")).toContain("/admin/books/attachments?entry=");
    expect(src("src/app/admin/books/reports/journal/page.tsx")).toContain("/admin/books/attachments?entry=");
  });
});
