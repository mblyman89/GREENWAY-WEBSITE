import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { planLoanDraw, planLoanPayment } from "@/lib/accounting/loan-journal-core";

const read = (p: string) => readFileSync(p, "utf8");
const sum = (ls: { amountCents: number }[]) => ls.reduce((s, l) => s + l.amountCents, 0);
const pay = { id: "p1", paidDate: "2026-11-15", amountCents: 427616, principalCents: 300000, interestCents: 100000, escrowCents: 27616, feesCents: null };

describe("BK14 loan payment", () => {
  it("splits as stated: Dr 34000 / Dr 85010 / Dr 12200 / Cr 10200, balanced, ref by payment", () => {
    const r = planLoanPayment({ entityCode: "landholding", loanName: "Sound CU", payment: pay });
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.sourceKind).toBe("loan");
    expect(r.plan.sourceRef).toBe("loan-pay:p1");
    expect(r.plan.lines.map((l) => [l.accountCode, l.amountCents, l.costClass])).toEqual([
      ["34000", 300000, "none"],
      ["85010", 100000, "separate_business"],
      ["12200", 27616, "none"],
      ["10200", -427616, "none"],
    ]);
    expect(sum(r.plan.lines)).toBe(0);
  });
  it("never estimates: no split, a split that doesn't add up, or a pre-cutover payment is refused", () => {
    const base = { entityCode: "greenway" as const, loanName: "X" };
    const a = planLoanPayment({ ...base, payment: { ...pay, principalCents: null, interestCents: null } });
    expect(a.ok ? "" : a.code).toBe("NO_SPLIT");
    const b = planLoanPayment({ ...base, payment: { ...pay, interestCents: 1 } });
    expect(b.ok ? "" : b.code).toBe("SPLIT_MISMATCH");
    const c = planLoanPayment({ ...base, payment: { ...pay, paidDate: "2026-10-15" } });
    expect(c.ok ? "" : c.code).toBe("BEFORE_CUTOVER");
  });
  it("cannabis-entity interest is 280E nondeductible", () => {
    const r = planLoanPayment({ entityCode: "greenway", loanName: "X", payment: { ...pay, escrowCents: 0, amountCents: 400000 } });
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.lines.find((l) => l.accountCode === "85010")?.costClass).toBe("nondeductible_280e");
    expect(r.plan.lines.some((l) => l.accountCode === "12200")).toBe(false);
  });
});

describe("BK14 loan draw", () => {
  it("Dr 10200 / Cr 34000; pre-cutover refused", () => {
    const r = planLoanDraw({ entityCode: "greenway", loanId: "L1", loanName: "X", receivedOn: "2026-12-01", amountCents: 1000000 });
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.sourceRef).toBe("loan-draw:L1");
    expect(r.plan.lines.map((l) => [l.accountCode, l.amountCents])).toEqual([["10200", 1000000], ["34000", -1000000]]);
    expect(planLoanDraw({ entityCode: "greenway", loanId: "L1", loanName: "X", receivedOn: "2026-10-01", amountCents: 1 }).ok).toBe(false);
  });
});

describe("BK14 wiring", () => {
  it("is gated, audited, drafts only, in the nav", () => {
    const svc = read("src/lib/accounting/loan-posting-service.ts");
    expect(svc).toContain("submitCompanyPlan(");
    expect(svc).not.toMatch(/autoPost/);
    const act = read("src/app/admin/books/loans/actions.ts");
    expect(act.match(/requireBooksAccess\(\)/g)?.length).toBe(2);
    expect(act.match(/recordAudit\(/g)?.length).toBe(2);
    expect(read("src/components/admin/admin-nav-data.ts")).toContain('"/admin/books/loans"');
  });
});
