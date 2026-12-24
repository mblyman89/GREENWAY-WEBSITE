/**
 * tests/compliance/ba7-cutover-checklist.test.ts  (BA-7)
 * Owner: "Make sure it is easy for me to add any and all cutover data needed
 * from sage and where/ how to get it and where to add to our system ... so I
 * don't miss anything or drift in any way."
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildCutoverChecklist, checklistProgress, type ChecklistFacts } from "@/lib/accounting/cutover-checklist-core";

const base: ChecklistFacts = { openingDate: "2026-12-31", entity: "greenway", rowsByEvidence: {}, accountCodes: [], latestUploadAt: {}, loanCount: 0, payrollYtdRows: 0 };

describe("BA-7 cut-over checklist", () => {
  it("an empty store worksheet lists every item to do, each with a Sage path and a link", () => {
    const c = buildCutoverChecklist(base);
    expect(c.map((i) => i.id)).toEqual(["tb", "tb-rows", "bank", "ap", "inventory", "loans", "fixed-assets", "taxes", "payroll-ytd", "equity"]);
    for (const i of c) {
      expect(i.sagePath.length).toBeGreaterThan(5);
      expect(i.href.startsWith("/admin/")).toBe(true);
    }
    expect(c.find((i) => i.id === "tb")?.sagePath).toBe("Reports & Forms → General Ledger → General Ledger Trial Balance");
    expect(c.find((i) => i.id === "ap")?.sagePath).toBe("Reports & Forms → Accounts Payable → Aged Payables");
    expect(c.find((i) => i.id === "payroll-ytd")?.status).toBe("not_needed"); // 1 January cut-over
    expect(checklistProgress(c)).toEqual({ done: 0, needed: 8 });
  });
  it("a rehearsal upload made before the opening date does not count", () => {
    const c = buildCutoverChecklist({ ...base, latestUploadAt: { trial_balance: "2026-12-11T07:20:32Z" } });
    expect(c.find((i) => i.id === "tb")?.status).toBe("todo");
    const d = buildCutoverChecklist({ ...base, latestUploadAt: { trial_balance: "2027-01-03T10:00:00Z" } });
    expect(d.find((i) => i.id === "tb")?.status).toBe("done");
  });
  it("items turn green only from real worksheet evidence", () => {
    const c = buildCutoverChecklist({
      ...base,
      rowsByEvidence: { sage_trial_balance: 12, bank_statement: 1, ap_aging: 1, inventory_count: 18, fixed_asset_schedule: 2, tax_notice: 3 },
      accountCodes: ["10200", "30000", "40300"],
      latestUploadAt: { trial_balance: "2027-01-03T10:00:00Z" },
    });
    expect(checklistProgress(c)).toEqual({ done: 8, needed: 8 });
  });
  it("a bank statement on a non-bank row does not satisfy the bank item", () => {
    const c = buildCutoverChecklist({ ...base, rowsByEvidence: { bank_statement: 1 }, accountCodes: ["12200"] });
    expect(c.find((i) => i.id === "bank")?.status).toBe("todo");
  });
  it("recorded loans without a lender-statement row stay to do", () => {
    const c = buildCutoverChecklist({ ...base, loanCount: 2 });
    expect(c.find((i) => i.id === "loans")?.status).toBe("todo");
  });
  it("store-only items are not needed for the ATM business", () => {
    const c = buildCutoverChecklist({ ...base, entity: "atm" });
    for (const id of ["ap", "inventory", "payroll-ytd", "taxes"]) expect(c.find((i) => i.id === id)?.status).toBe("not_needed");
  });
  it("is on the conversion page", () => {
    const page = readFileSync(path.resolve(__dirname, "../..", "src/app/admin/books/conversion/page.tsx"), "utf8");
    expect(page).toMatch(/buildCutoverChecklist\(/);
    expect(page).toMatch(/id="sage-checklist"/);
    expect(page).toMatch(/id="worksheet"/);
    expect(page).toMatch(/id="bless"/);
  });
});
