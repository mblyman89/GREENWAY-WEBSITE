import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { planBoAccruals, planDorPayment, sumsToZero, monthEnd } from "@/lib/accounting/wa-dor-core";

const svc = readFileSync("src/lib/accounting/wa-dor-service.ts", "utf8");
const act = readFileSync("src/app/admin/books/wa-taxes/actions.ts", "utf8");

describe("BK10 B&O accrual planner", () => {
  it("books Dr 75040 / Cr 32200 per entity at month end, idempotent ref", () => {
    const r = planBoAccruals({ year: 2026, month: 11, retailingTaxCents: 12345, serviceTaxCents: 8441 });
    if (!r.ok) throw new Error(r.message);
    expect(r.plans.map((p) => p.entityCode)).toEqual(["greenway", "atm"]);
    const g = r.plans[0];
    expect(g.journalDate).toBe("2026-11-30");
    expect(g.sourceRef).toBe("bo-accrual:2026-11:greenway");
    expect(g.lines.find((l) => l.accountCode === "75040")?.amountCents).toBe(12345);
    expect(g.lines.find((l) => l.accountCode === "32200")?.amountCents).toBe(-12345);
    for (const p of r.plans) expect(sumsToZero(p.lines)).toBe(true);
  });
  it("skips a zero entity instead of booking an empty entry", () => {
    const r = planBoAccruals({ year: 2026, month: 12, retailingTaxCents: 500, serviceTaxCents: 0 });
    if (!r.ok) throw new Error(r.message);
    expect(r.plans).toHaveLength(1);
    expect(r.skipped).toHaveLength(1);
  });
  it("refuses bad months and non-integer amounts", () => {
    expect(planBoAccruals({ year: 2025, month: 12, retailingTaxCents: 1, serviceTaxCents: 0 }).ok).toBe(false);
    expect(planBoAccruals({ year: 2026, month: 13, retailingTaxCents: 1, serviceTaxCents: 0 }).ok).toBe(false);
    expect(planBoAccruals({ year: 2026, month: 1, retailingTaxCents: 1.5, serviceTaxCents: 0 }).ok).toBe(false);
  });
  it("monthEnd handles February and leap years", () => {
    expect(monthEnd(2027, 2)).toBe("2027-02-28");
    expect(monthEnd(2028, 2)).toBe("2028-02-29");
  });
});

describe("BK10 DOR payment planner", () => {
  const base = { year: 2026, month: 10, salesTaxCents: 1500000, boGreenwayCents: 160000, boAtmCents: 0, paidAt: "2026-11-27", confirmation: "ABC123" };
  it("Greenway-only: clears 32100 and 32200, one bank credit for the total", () => {
    const r = planDorPayment(base);
    if (!r.ok) throw new Error(r.message);
    const l = r.plan.greenway.lines;
    expect(l.find((x) => x.accountCode === "32100")?.amountCents).toBe(1500000);
    expect(l.find((x) => x.accountCode === "32200")?.amountCents).toBe(160000);
    expect(l.filter((x) => x.accountCode === "10200").map((x) => x.amountCents)).toEqual([-1660000]);
    expect(sumsToZero(l)).toBe(true);
    expect(r.plan.atm).toBeNull();
    expect(r.plan.greenway.sourceRef).toBe("dor-remit:2026-10");
    expect(r.plan.journalDate).toBe("2026-11-27");
  });
  it("with ATM B&O: Greenway Dr 36000, ATM Dr 32200 / Cr 36000, both balance", () => {
    const r = planDorPayment({ ...base, boAtmCents: 8441 });
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.greenway.lines.find((x) => x.accountCode === "36000")?.amountCents).toBe(8441);
    expect(r.plan.greenway.lines.find((x) => x.accountCode === "10200")?.amountCents).toBe(-1668441);
    expect(r.plan.atm?.lines.map((x) => [x.accountCode, x.amountCents])).toEqual([["32200", 8441], ["36000", -8441]]);
    expect(sumsToZero(r.plan.greenway.lines)).toBe(true);
    expect(sumsToZero(r.plan.atm!.lines)).toBe(true);
    expect(r.plan.greenway.sourceRef).toBe("dor-remit:2026-10:greenway");
    expect(r.plan.atm?.sourceRef).toBe("dor-remit:2026-10:atm");
  });
  it("refuses without date, confirmation or any amount", () => {
    expect(planDorPayment({ ...base, paidAt: null }).ok).toBe(false);
    expect(planDorPayment({ ...base, confirmation: "x" }).ok).toBe(false);
    expect(planDorPayment({ ...base, salesTaxCents: 0, boGreenwayCents: 0 }).ok).toBe(false);
    expect(planDorPayment({ ...base, salesTaxCents: -1 }).ok).toBe(false);
  });
});

describe("BK10 wiring", () => {
  it("never auto-posts; uses the pair door when the ATM is involved", () => {
    expect(svc).not.toContain("autoPost");
    expect(svc).toContain('sourceKind: "accrual"');
    expect(svc).toContain("submitIntercompanyPair(");
  });
  it("actions gate before they audit", () => {
    for (const n of ["accrueBoAction", "fileDorPaymentAction"]) {
      const body = act.slice(act.indexOf(`export async function ${n}`));
      expect(body.indexOf("requireBooksAccess()")).toBeGreaterThan(0);
      expect(body.indexOf("requireBooksAccess()")).toBeLessThan(body.indexOf("recordAudit("));
    }
  });
});
