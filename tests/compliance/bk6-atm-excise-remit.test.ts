/**
 * BK6: ATM settlements file from the cut-over only; the LCB excise payment is
 * booked from the return + confirmation (F-03, Q-13); the bank analysis fee
 * classifies to Bank Fees.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planExciseRemit, exciseRemitSourceRef } from "@/lib/accounting/excise-remit-core";
import { classifyExpense } from "@/lib/accounting/expense-classification-core";

const PAID = {
  reportYear: 2026,
  reportMonth: 10,
  paymentStatus: "paid",
  paymentConfirmation: "7218",
  amountPaidMinor: 6209332,
  paidAt: "2026-11-20 00:00:00+00",
};

describe("BK6 excise remittance (F-03)", () => {
  it("books Dr 32000 / Cr 10200 for the amount paid, dated the payment day", () => {
    const p = planExciseRemit(PAID);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.sourceRef).toBe("excise-remit:2026-10");
    expect(p.journalDate).toBe("2026-11-20");
    expect(p.lines).toEqual([
      expect.objectContaining({ accountCode: "32000", amountCents: 6209332 }),
      expect.objectContaining({ accountCode: "10200", amountCents: -6209332 }),
    ]);
  });

  it("refuses without paid status, confirmation, amount or date (Q-13)", () => {
    expect(planExciseRemit({ ...PAID, paymentStatus: "unpaid" }).ok).toBe(false);
    expect(planExciseRemit({ ...PAID, paymentConfirmation: " " }).ok).toBe(false);
    expect(planExciseRemit({ ...PAID, amountPaidMinor: 0 }).ok).toBe(false);
    expect(planExciseRemit({ ...PAID, paidAt: null }).ok).toBe(false);
  });

  it("one ref per period", () => {
    expect(exciseRemitSourceRef(2026, 3)).toBe("excise-remit:2026-03");
  });

  it("the save action files it, as a draft (no autoPost)", () => {
    expect(readFileSync("src/app/admin/reports/excise/actions.ts", "utf8")).toContain("await fileExciseRemittance(");
    const svc = readFileSync("src/lib/accounting/excise-remit-service.ts", "utf8");
    expect(svc).toContain("await submitJournal(");
    expect(svc).not.toContain("autoPost");
  });
});

describe("BK6 ATM settlements start at the cut-over", () => {
  it("reads gl_conversion_config and passes it to the list", () => {
    const s = readFileSync("src/lib/atm/atm-settlement-service.ts", "utf8");
    expect(s).toContain('.from("gl_conversion_config")');
    expect(s).toContain("listAtmSettlements(limit, cutover)");
    expect(readFileSync("src/lib/atm/store.ts", "utf8")).toContain('q.gte("settlement_date", fromDate)');
  });
});

describe("BK6 bank analysis fee", () => {
  it("classifies to 76040 Bank Fees for greenway", () => {
    const c = classifyExpense({ merchant: "ACCOUNT ANALYSIS CHARGE" });
    expect(c.ok).toBe(true);
    if (c.ok) expect([c.account, c.entity]).toEqual(["76040", "greenway"]);
  });
});
