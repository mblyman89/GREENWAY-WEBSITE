/** TAX-1: past tax records. The rules check themselves; these guard the wiring and the privacy. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { TAX_FORMS, TAX_RECORDS_BUCKET, __runTaxRecordsTests, annualFormOf, booksAs1120s, fieldsFor } from "@/lib/accounting/tax-records-core";
import { buildPlColumns } from "@/lib/accounting/reports/pl-columns-core";
import { DOC_MIME_TYPES, MAX_DOC_BYTES } from "@/lib/payments/ach-document-intake-core";
import { boxFourteenEntries } from "@/lib/payroll/form-w2-store";

vi.mock("server-only", () => ({}));

const src = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const SQL = src("supabase/migrations/0399_tax_records.sql");
const ACTIONS = src("src/app/admin/books/tax-records/actions.ts");

describe("past tax records", () => {
  it("the rules check themselves", () => {
    const r = __runTaxRecordsTests();
    expect(r.failures).toEqual([]);
    expect(r.passed).toBeGreaterThanOrEqual(35);
  });

  it("the database and the screen allow the same forms and files", () => {
    for (const f of TAX_FORMS) expect(SQL).toContain(`'${f}'`);
    const typed = TAX_FORMS.filter((f) => fieldsFor(f).length > 0 && annualFormOf(f) === null).map((f) => `'${f}'`).join(", ");
    expect(SQL).toContain(`check (form in (${typed}))`);
    for (const m of DOC_MIME_TYPES) expect(SQL).toContain(`'${m}'`);
    expect(SQL).toContain(`size_bytes <= ${MAX_DOC_BYTES}`);
    expect(SQL).toContain(`'${TAX_RECORDS_BUCKET}', '${TAX_RECORDS_BUCKET}', false`);
  });

  it("only an owner can reach any part of it, and what arrived is checked first", () => {
    for (const fn of ACTIONS.split("export async function ").slice(1)) expect(fn).toContain("await requireBooksAccess()");
    expect(src("src/app/admin/books/tax-records/page.tsx")).toContain("await requireBooksAccess()");
    const finish = ACTIONS.slice(ACTIONS.indexOf("export async function finishTaxFileAction"));
    expect(finish.indexOf("checkStored(")).toBeLessThan(finish.indexOf("insertTaxFile("));
  });

  it("the staff-readable audit log never gets a file name or a figure", () => {
    const calls = ACTIONS.match(/recordAudit\(\{[^\n]*\}\)/g) ?? [];
    expect(calls).toHaveLength(3);
    for (const c of calls) expect(c).not.toMatch(/filename|figures:|typed|reason/);
  });

  it("our Profit and Loss reads as an 1120-S, and an empty year reads as nothing", () => {
    const span = { from: "2027-01-01", to: "2027-12-31" };
    const accounts = [["50010", "income"], ["60010", "cogs"], ["70010", "expense"], ["80010", "other_income"], ["90010", "other_expense"]].map(([code, type]) => ({ code, name: code, type, costClass: "none" }));
    const line = (account_code: string, debit_cents: number, credit_cents: number) => ({ journal_date: "2027-03-01", account_code, debit_cents, credit_cents });
    const build = (lines: ReturnType<typeof line>[]) => booksAs1120s(buildPlColumns({ lines, accounts, columns: [{ key: "y", label: "2027", ...span }], totalSpan: span }));
    expect(build([line("50010", 0, 10_000), line("60010", 6_000, 0), line("70010", 3_000, 0), line("80010", 0, 500), line("90010", 200, 0)])).toEqual({ receipts: 10_000, cogs: 6_000, gross: 4_000, total_income: 4_500, deductions: 3_200, ordinary: 1_300 });
    expect(build([])).toEqual({});
  });

  it("our own W-2 names the owner's health premium in box 14", () => {
    const none = { pfmlEmployeeCents: 0, caresEmployeeCents: 0, linesMissingWaDetail: 0, cashTipsCents: 0, oasdiTipsCents: 0, overtimePremiumCents: 0 };
    expect(boxFourteenEntries(none, 800_000)).toEqual([{ label: "S CORP HEALTH", amountCents: 800_000 }]);
    expect(boxFourteenEntries(none)).toEqual([]);
  });
});
