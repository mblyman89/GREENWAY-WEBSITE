import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { achEditRefusal } from "@/lib/payroll/pay-run-persist-core";
import { buildWaQuarter } from "@/lib/payroll/wa-quarterly-core";

const saved = [{ employee_id: "e1", net_pay_cents: 75_000, gross_pay_cents: 100_000, taxes_cents: 20_000, deductions_cents: 5_000 }];
const edit = (netPayCents: number, row = saved) => achEditRefusal([{ employeeId: "e1", employeeName: "Dana", netPayCents }], row);

describe("GW-144: the bank file screen cannot change what a calculated check comes to", () => {
  it("accepts the same net and refuses any other", () => {
    expect(edit(75_000)).toBeNull();
    expect(edit(80_000)).toContain("net pay was $750.00");
    expect(edit(74_999)).toContain("Nothing was saved");
  });
  it("lets a net that was already wrong be put right", () => {
    const wrong = [{ ...saved[0]!, net_pay_cents: 75_003 }];
    expect(edit(75_000, wrong)).toBeNull();
    expect(edit(75_004, wrong)).not.toBeNull();
  });
});

describe("GW-145: the WA Cares total leaves out people the state has exempted", () => {
  const person = (id: string, cares?: number) => ({
    subjectId: id, displayName: id, wagesCents: 1_000_000, esdTaxableWagesCents: 1_000_000, pfmlTaxableWagesCents: 1_000_000, hours: 400,
    ...(cares === undefined ? {} : { waCaresTaxableWagesCents: cares }),
  });
  const build = (subjects: ReturnType<typeof person>[]) => buildWaQuarter({
    quarter: { year: 2027, quarter: 1 }, subjects,
    rates: { sutaUiMilliPct: 370, sutaEafMilliPct: 30, pfmlTotalMilliPct: 1_200, pfmlEmployeeShareMilliPct: 71_430, waCaresMilliPct: 580, lniEmployeeMilliCentsPerHour: 16_445, lniEmployerMilliCentsPerHour: 39_485 },
    pfml: { employerOwesEmployerShare: false, determinedAverageHeadcount: 10 },
  });
  const cares = (subjects: ReturnType<typeof person>[]) => {
    const r = build(subjects);
    return r.ok ? r.value.lines.find((l) => l.id === "wa-cares") : undefined;
  };
  it("charges 0.58% on the wages that were charged, not on everybody's", () => {
    expect(cares([person("a", 1_000_000), person("b", 0)])?.amountCents).toBe(5_800);
    expect(cares([person("a", 1_000_000), person("b", 0)])?.shownAs).toContain("ESD exemption");
    expect(cares([person("a"), person("b")])?.amountCents).toBe(11_600);
  });
  it("refuses more WA Cares wages than wages", () => {
    expect(build([person("a", 1_000_001)]).ok).toBe(false);
  });
});

describe("GW-146: the Paid Leave file reports all wages, not the capped figure", () => {
  it("never puts the Social Security-capped wages in the GrossWages column", () => {
    const store = readFileSync("src/lib/payroll/esd-upload-store.ts", "utf8");
    expect(store.match(/grossWagesCents: b\.grossCents/g)).toHaveLength(2);
    expect(store).not.toContain("pfmlCents");
  });
});
