/** GW-154: taxing cash tips, and leaving every form alone while the switch is off. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildForm941, lineOf, type Form941Request } from "@/lib/payroll/form-941-core";
import { boxOf, buildW2, buildW3 } from "@/lib/payroll/form-w2-core";
import { boxTwelveEntries } from "@/lib/payroll/form-w2-store";
import { computePaycheckTaxes } from "@/lib/payroll/payroll-withholding-core";
import { __runTipSwitchCoreTests, tipSwitchOn } from "@/lib/payroll/tip-switch-core";

const W4: Parameters<typeof computePaycheckTaxes>[0]["w4"] = {
  employeeId: "e1", formYear: 2026, filingStatus: "single_or_married_filing_separately", step2MultipleJobs: false,
  step3AnnualCreditCents: 0, step4aOtherIncomeAnnualCents: 0, step4bDeductionsAnnualCents: 0, step4cExtraPerPeriodCents: 0,
  legacyAllowances: null, exemptFromFederalIncomeTax: false, signedAt: "2026-01-02",
};
const YTD = { oasdiWagesCents: 0, medicareWagesCents: 0, futaWagesCents: 0, waSutaWagesCents: 0, waPfmlWagesCents: 0, waCaresWagesCents: 0, lniHundredthHours: 0 };
const check = (cashTipsCents?: number, ytd = YTD) =>
  computePaycheckTaxes({
    w4: W4, payFrequency: "biweekly", grossWagesCents: 200_000, cashTipsCents, ytd, hundredthHours: 8_000,
    stateUnemploymentRateMilliPct: 1_500, sutaRateNoticeDocumentId: "n", stateContributionsPaidTimely: true, creditReductionMilliPct: 0,
    pfmlTotalRateMilliPct: 1_130, pfmlEmployerSharePctMilliPct: 28_570, employerHasFewerThan50WaEmployees: true,
    waCaresRateMilliPct: 580, waCaresExemptionApprovalDocumentId: null, employeeClaimsWaCaresExemption: false,
    lniEmployeeRateMilliCentsPerHour: 16_445, lniEmployerRateMilliCentsPerHour: 39_485, lniRiskClassCode: "6403-00", lniRateNoticeDocumentId: "n",
  });

describe("GW-154: tips on a paycheck", () => {
  it("runs its own checks and starts off", () => {
    expect(__runTipSwitchCoreTests().failed).toBe(0);
    expect(tipSwitchOn([], "2027-01-08").on).toBe(false);
  });

  it("no tips, or tips left out, is the same check", () => {
    expect(check(0)).toEqual(check());
  });

  it("$100 of tips: $7.65 of Social Security and Medicare, and no change to gross, Paid Leave or WA Cares", () => {
    const off = check();
    const on = check(10_000);
    expect(on.grossWagesCents).toBe(200_000);
    expect(on.fica.totalEmployeeFicaCents - off.fica.totalEmployeeFicaCents).toBe(765);
    expect(on.federalIncomeTax.line4b_withholdingCents).toBeGreaterThan(off.federalIncomeTax.line4b_withholdingCents);
    expect(on.pfml).toEqual(off.pfml);
    expect(on.waCares).toEqual(off.waCares);
    expect(on.oasdiTipsCents).toBe(10_000);
  });

  it("wages fill the Social Security ceiling first; tips take what is left", () => {
    // $184,500 ceiling, $2,050 left: $2,000 of wages, then $50 of the $100 in tips.
    const r = check(10_000, { ...YTD, oasdiWagesCents: 18_245_000, medicareWagesCents: 18_245_000 });
    expect(r.oasdiTipsCents).toBe(5_000);
  });
});

describe("GW-154: tips on the forms", () => {
  const req = (tips?: number): Form941Request => ({
    quarter: { year: 2026, quarter: 2 },
    subjects: [{
      subjectId: "e1", displayName: "One", wagesCents: 1_010_000, oasdiTaxableWagesCents: 1_010_000, medicareTaxableWagesCents: 1_010_000,
      oasdiTipsCents: tips, federalIncomeTaxWithheldCents: 100_000, actualEmployeeFicaWithheldCents: 77_265, onPayrollForTwelfthPayPeriod: true,
    }],
  } as unknown as Form941Request);
  const run = (tips?: number) => {
    const r = buildForm941(req(tips));
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r;
  };

  it("941: tips move from line 5a to 5b and the total tax does not move", () => {
    const off = run();
    const on = run(10_000);
    expect(lineOf(off, "5b")).toBeUndefined();
    expect(on.oasdiTaxableWagesCents).toBe(1_000_000);
    expect(lineOf(on, "5b")?.amountCents).toBe(1_240);
    expect(lineOf(on, "12")?.amountCents).toBe(lineOf(off, "12")?.amountCents);
  });

  it("941: more tips than Social Security pay is refused", () => {
    expect(buildForm941(req(1_010_001)).ok).toBe(false);
  });

  const w2 = (tips: number) => {
    const r = buildW2({
      taxYear: 2026,
      employee: {
        employeeId: "e1", firstNameAndInitial: "A", lastName: "B", suffix: null, ssn: "123456789", isTwoPercentShareholder: false, scorpHealthPremiumCents: 0,
        box12: boxTwelveEntries({ pfmlEmployeeCents: 0, caresEmployeeCents: 0, linesMissingWaDetail: 0, cashTipsCents: tips, oasdiTipsCents: tips, overtimePremiumCents: 10_000 }),
        socialSecurityTipsCents: tips, box14: [], retirementPlan: false, statutoryEmployee: false, thirdPartySickPay: false, isVoid: false,
      },
      ytd: {
        employeeId: "e1", taxYear: 2026, wages: { ...YTD, oasdiWagesCents: 1_010_000, medicareWagesCents: 1_010_000 },
        oasdiEmployeeCents: 62_620, medicareEmployeeCents: 14_645, addlMedicareEmployeeCents: 0, federalIncomeTaxCents: 100_000, lastRunId: "r",
      },
      state: { stateCode: "WA", employerStateIdNumber: null, stateWagesCents: 0, stateIncomeTaxCents: 0 },
    });
    if (!r.ok) throw new Error(JSON.stringify(r.refusals));
    return r;
  };

  it("W-2: tips leave box 3 for box 7, and stay in boxes 1 and 5", () => {
    const f = w2(10_000);
    expect(["1", "3", "5", "7"].map((b) => boxOf(f, b)?.amountCents)).toEqual([1_010_000, 1_000_000, 1_010_000, 10_000]);
    expect(boxOf(w2(0), "7")?.amountCents ?? 0).toBe(0);
    expect(buildW3([f], 2026)).toMatchObject({ box3Cents: 1_000_000, box7Cents: 10_000, box12aCents: 0 });
  });

  it("W-2: code TT is only the extra half, and TP is every reported tip (GW-151)", () => {
    expect(boxTwelveEntries({ pfmlEmployeeCents: 0, caresEmployeeCents: 0, linesMissingWaDetail: 0, cashTipsCents: 5_000, oasdiTipsCents: 0, overtimePremiumCents: 10_000 }))
      .toEqual([{ code: "TP", amountCents: 5_000 }, { code: "TT", amountCents: 10_000 }]);
  });
});

describe("GW-154: nothing is guessed", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  it("a pay run with unknown tips stops instead of using zero", () => {
    expect(src("src/lib/payroll/pay-run-store.ts")).toMatch(/if \(!runTips\.tips\.ok\) return fail\(/);
  });
  it("the forms read the saved tip columns", () => {
    for (const f of ["form-941-store", "form-940-store", "wa-quarterly-store", "esd-upload-store", "form-w2-store"]) {
      expect(src(`src/lib/payroll/${f}.ts`), f).toContain("cash_tips_cents");
    }
  });
  it("only somebody who may write the books can turn it on, and it is logged", () => {
    const a = src("src/app/admin/books/pay-run/actions.ts");
    expect(a.slice(a.indexOf("function setTipSwitchAction"))).toMatch(/requireBooksAccess[\s\S]*payroll\.tip_switch\.set/);
  });
  it("the tip report leaves the Social Security number and address blank", () => {
    const page = src("src/app/admin/staffing/tips/statement/page.tsx");
    for (const label of ["Social Security number", "Home address"]) {
      expect(page).toMatch(new RegExp(`${label}</dt><dd className="[^"]*border-black" />`));
    }
  });
});
