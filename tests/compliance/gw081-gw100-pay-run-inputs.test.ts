/**
 * GW-081 (salaried pay) and GW-100 (WA Cares exemption): the pay run is
 * computed by the real engine from inputs shaped as the store builds them.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computePayRunLine, type PayRunEmployeeInput } from "@/lib/payroll/pay-run-core";
import { __runPayRunSalaryCoreTests } from "@/lib/payroll/pay-run-salary-core";
import {
  WA_CARES_EXEMPTION_DOC_KEY,
  __runWaCaresExemptionCoreTests,
} from "@/lib/payroll/wa-cares-exemption-core";
import { foldSalaryRows } from "@/lib/payroll/payroll-onboarding-store";
import { DOCUMENT_KEYS } from "@/lib/staffing/employee-lifecycle-core";
import { emptyAccumulator } from "@/lib/payroll/ytd-core";
import { payRunRatesOn } from "@/lib/payroll/net-pay-ui-core";
import { vi } from "vitest";
vi.mock("server-only", () => ({}));

const context = (() => {
  const r = payRunRatesOn("2026-12-24");
  return {
    ...r.context,
    stateUnemploymentRateMilliPct: 1_000,
    sutaRateNoticeDocumentId: "n1",
    lniEmployeeRateMilliCentsPerHour: 100_00,
    lniEmployerRateMilliCentsPerHour: 100_00,
    lniRiskClassCode: "6411",
    lniRateNoticeDocumentId: "n2",
  };
})();

const input = (o: Partial<PayRunEmployeeInput> = {}): PayRunEmployeeInput => ({
  employeeId: "e1",
  employeeName: "Dana Reed",
  grossWagesCents: 200_000,
  hundredthHours: 8_000,
  timesheetRefusals: [],
  w4OnFile: null,
  payFrequency: "biweekly",
  ytd: emptyAccumulator("e1", 2026).wages,
  orders: [],
  voluntaryDeductions: [],
  workweeksInPeriod: 2,
  ...o,
});

describe("GW-100 WA Cares exemption", () => {
  it("an exempt person has no WA Cares premium taken; everyone else does", () => {
    const charged = computePayRunLine({ input: input(), context });
    const exempt = computePayRunLine({ input: input({ waCaresExemptionDocumentId: "doc-1" }), context });
    expect(charged.taxes?.waCares.employeeCents).toBe(1_160);
    expect(exempt.taxes?.waCares.employeeCents).toBe(0);
    expect((exempt.netPayCents ?? 0) - (charged.netPayCents ?? 0)).toBe(1_160);
  });
  it("the documents page offers the letter under the key the pay run reads", () => {
    expect(DOCUMENT_KEYS).toContain(WA_CARES_EXEMPTION_DOC_KEY);
    __runWaCaresExemptionCoreTests();
  });
  it("the pay run and the ESD file ask the same question", () => {
    for (const f of ["pay-run-store", "esd-upload-store"]) {
      expect(readFileSync(`src/lib/payroll/${f}.ts`, "utf8")).toContain("decideWaCares(");
    }
  });
});

describe("GW-081 salaried pay", () => {
  it("splits, skips and refuses as designed", () => {
    __runPayRunSalaryCoreTests();
  });
  it("a store refusal blocks the check instead of paying $0", () => {
    const l = computePayRunLine({
      input: input({
        grossWagesCents: null,
        hundredthHours: 0,
        inputRefusals: [{ code: "NO_GROSS", message: "no yearly salary", whatToDo: "set it" }],
      }),
      context,
    });
    expect(l.status).toBe("blocked");
    expect(l.refusals.map((r) => r.message)).toEqual(["no yearly salary"]);
  });
  it("a $0 check carries its reason and asks for attention", () => {
    const l = computePayRunLine({
      input: input({ grossWagesCents: 0, hundredthHours: 0, inputNotes: ["paid once a year"] }),
      context,
    });
    expect(l.status).toBe("attention");
    expect(l.attentionNotes).toContain("paid once a year");
    expect(l.netPayCents).toBe(0);
  });
  it("keeps a salaried person whose amount is missing, as null", () => {
    const m = foldSalaryRows([
      { employee_id: "a", pay_frequency: "annually", basis: "salary", annual_salary_cents: "5500000" },
      { employee_id: "b", pay_frequency: "annually", basis: "salary", annual_salary_cents: null },
      { employee_id: "c", pay_frequency: "biweekly", basis: "hourly", annual_salary_cents: null },
    ]);
    expect([...m]).toEqual([["a", 5_500_000], ["b", null]]);
  });
});
