/**
 * GW-102: bonuses and holiday pay on a paycheck.
 *
 * The audit's own test: "A $100 bonus is taxed and appears in W-2 box 1, 3 and 5."
 * The REAL loader and stores over the REAL postgrest-js client against FakePostgrest.
 * Only the punch clock is stood in for.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest, sheets: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
      return { from: (t: string) => pg.from(t), rpc: (fn: string, args: Record<string, unknown>) => pg.rpc(fn, args) };
    },
  };
});
vi.mock("@/lib/payroll/timesheet-store", async (orig) => ({
  ...((await orig()) as object),
  computeTimesheetForPeriod: async () => ({ ok: true, sheets: st.sheets }),
}));

const { loadPayRun } = await import("@/lib/payroll/pay-run-store");
const { addExtraPay, loadExtraPay, takeBackExtraPay } = await import("@/lib/payroll/pay-run-extra-store");
const { __runPayRunExtraTests } = await import("@/lib/payroll/pay-run-extra-core");
const { loadPaidSickMinutes } = await import("@/lib/payroll/pay-run-sick-store");
const { saveComputedPayRun } = await import("@/lib/payroll/pay-run-persist-store");
const { rebuildYtdFromLines } = await import("@/lib/payroll/ytd-store");
const { toAccumulator } = await import("@/lib/payroll/form-w2-store");
const { boxOf, buildW2 } = await import("@/lib/payroll/form-w2-core");

const P1 = "aaaaaaaa-0000-4000-8000-000000000001";
const DANA = "bbbbbbbb-0000-4000-8000-000000000001";
const OWNER = "cccccccc-0000-4000-8000-000000000001";
const PERIOD = { id: P1, label: "Jan 8", start_date: "2026-12-20", end_date: "2027-01-02", pay_date: "2027-01-08", pay_frequency: "biweekly", status: "planned", tax_year: 2027 };

const add = (kind: "gift_bonus" | "earned_bonus" | "holiday_pay", amountCents: number, employeeId = DANA) =>
  addExtraPay({ periodId: P1, employeeId, kind, amountCents, minutes: kind === "holiday_pay" ? 480 : null, note: "December", actorId: OWNER });

async function dana() {
  const run = await loadPayRun(P1);
  if (!run.ok) throw new Error(`${run.message} ${JSON.stringify(run.missingRates)}`);
  const line = run.result.lines.find((l) => l.employeeId === DANA)!;
  if (!line.taxes) throw new Error(JSON.stringify(line.refusals));
  return { run, line, taxes: line.taxes };
}

beforeEach(() => {
  st.db = new FakePostgrest();
  st.db.tables.set("pay_periods", [{ ...PERIOD }]);
  st.db.tables.set("pay_extra_lines", []);
  st.db.tables.set("payroll_runs", []);
  st.db.tables.set("gl_journals", [{ id: "j1", status: "posted" }]);
  st.db.tables.set("employees", [{ id: DANA, wa_cares_exempt: false, hire_date: "2025-01-01" }]);
  st.db.tables.set("employee_pay", [{ id: "pr", employee_id: DANA, pay_frequency: "biweekly", annual_salary_minor: null, effective_from: "2026-01-01", effective_to: null, is_current: true }]);
  st.db.tables.set("payroll_rate_notices", [
    { agency: "esd", rate_year: 2027, revision: 1, total_rate: 440, part_a: 410, part_b: 30, notice_date: "2026-12-10", correction_reason: null, entered_at: "2026-12-11T00:00:00Z" },
    { agency: "lni", rate_year: 2027, revision: 1, total_rate: 55930, part_a: 16445, part_b: 39485, notice_date: "2026-12-10", correction_reason: null, entered_at: "2026-12-11T00:00:00Z" },
  ]);
  st.db.defaults.set("pay_extra_lines", () => ({ id: `eeeeeeee-0000-4000-8000-00000000000${st.db.rows("pay_extra_lines").length}`, voided_at: null }));
  // 88 hours, 8 of them overtime, at $20.00.
  st.sheets = [
    {
      employee: { employeeId: DANA, fullName: "Dana Reed", basis: "hourly", hourlyRateMilliCents: 2_000_000 },
      hours: { totalHundredthHours: 8_800, regularHundredthHours: 8_000, overtimeHundredthHours: 800, straightTimeCents: 176_000, overtimePremiumCents: 8_000, grossCents: 184_000, weeks: [{}, {}] },
      refusals: [],
      workDays: ["2026-12-28"],
    },
  ];
});

describe("GW-102", () => {
  it("the rules in the pure core hold", () => {
    expect(__runPayRunExtraTests().failed).toBe(0);
  });

  it("GW-138: $17.13 pays December days and stops once a January day is worked", async () => {
    const at = async (rate: number, workDays: string[]) => {
      const sheet = st.sheets[0] as { employee: { hourlyRateMilliCents: number }; workDays: string[] };
      sheet.employee.hourlyRateMilliCents = rate;
      sheet.workDays = workDays;
      const run = await loadPayRun(P1);
      if (!run.ok) throw new Error(run.message);
      return run.result.lines[0];
    };
    expect((await at(1_713_000, ["2026-12-28", "2026-12-31"])).status).not.toBe("blocked");
    const low = await at(1_713_000, ["2026-12-31", "2027-01-02"]);
    expect(low.status).toBe("blocked");
    expect(low.refusals[0].message).toContain("$17.73");
    expect((await at(1_773_000, ["2026-12-31", "2027-01-02"])).status).not.toBe("blocked");
  });

  it("a $100 bonus is taxed and lands in W-2 boxes 1, 3 and 5", async () => {
    const before = await dana();
    expect(await add("gift_bonus", 10_000)).toEqual({ ok: true });
    const after = await dana();
    expect(after.taxes.grossWagesCents - before.taxes.grossWagesCents).toBe(10_000);
    // 6.2% of $100 is $6.20 and 1.45% is $1.45.
    expect(after.taxes.fica.employeeOasdiCents - before.taxes.fica.employeeOasdiCents).toBe(620);
    expect(after.taxes.fica.employeeMedicareCents - before.taxes.fica.employeeMedicareCents).toBe(145);
    expect(after.taxes.federalIncomeTax.line4b_withholdingCents).toBeGreaterThan(before.taxes.federalIncomeTax.line4b_withholdingCents);
    expect(after.line.netPayCents!).toBeGreaterThan(before.line.netPayCents!);
    // L&I goes by hours worked, and those did not change.
    expect(after.taxes.lni).toEqual(before.taxes.lni);

    const boxes = async (lines: typeof after.run.result.lines) => {
      st.db.tables.set("payroll_run_lines", []);
      st.db.tables.set("payroll_ytd_accumulators", []);
      st.db.tables.set("payroll_runs", []);
      st.db.tables.set("ach_files", []);
      const saved = await saveComputedPayRun({ periodId: P1, periodLabel: "Jan 8", payDateIso: "2027-01-08", fingerprint: "f", lines, actorId: OWNER });
      expect(saved).toMatchObject({ ok: true });
      // The year counts what is in the books, so give it its entry (GW-143).
      st.db.rows("payroll_runs")[0].gl_journal_id = "j1";
      expect(await rebuildYtdFromLines([DANA], 2027)).toMatchObject({ ok: true });
      const w2 = buildW2({
        taxYear: 2027,
        employee: { employeeId: DANA, firstNameAndInitial: "Dana", lastName: "Reed", suffix: null, ssn: "123456789", isTwoPercentShareholder: false, scorpHealthPremiumCents: 0, box12: [], box14: [], retirementPlan: false, statutoryEmployee: false, thirdPartySickPay: false, isVoid: false },
        ytd: toAccumulator(st.db.rows("payroll_ytd_accumulators")[0] as Parameters<typeof toAccumulator>[0]),
        state: { stateCode: "WA", employerStateIdNumber: null, stateWagesCents: 0, stateIncomeTaxCents: 0 },
      });
      if (!w2.ok) throw new Error(JSON.stringify(w2.refusals));
      return ["1", "3", "5"].map((b) => boxOf(w2, b)!.amountCents);
    };
    expect(await boxes(before.run.result.lines)).toEqual([184_000, 184_000, 184_000]);
    expect(await boxes(after.run.result.lines)).toEqual([194_000, 194_000, 194_000]);
  });

  it("an earned bonus pays the extra overtime half; $88 over 88 hours adds $4", async () => {
    await add("earned_bonus", 8_800);
    const { run, taxes } = await dana();
    expect(taxes.grossWagesCents).toBe(184_000 + 8_800 + 400);
    expect(run.extra.paidByEmployeeId.get(DANA)?.parts.map((p) => p.cents)).toEqual([8_800, 400]);
  });

  it("a line taken back is not paid, and is kept", async () => {
    await add("gift_bonus", 10_000);
    const id = st.db.rows("pay_extra_lines")[0]!.id as string;
    expect(await takeBackExtraPay({ periodId: P1, lineId: id, reason: "typed twice", actorId: OWNER })).toEqual({ ok: true });
    expect((await dana()).taxes.grossWagesCents).toBe(184_000);
    expect(st.db.rows("pay_extra_lines")).toHaveLength(1);
    expect((await takeBackExtraPay({ periodId: P1, lineId: id, reason: "again", actorId: OWNER })).ok).toBe(false);
  });

  it("a payday in the books can't gain or lose a line", async () => {
    st.db.tables.set("payroll_runs", [{ id: P1, pay_date: PERIOD.pay_date, status: "approved", gl_journal_id: "j1" }]);
    expect(await add("gift_bonus", 10_000)).toMatchObject({ ok: false });
    expect(st.db.rows("pay_extra_lines")).toHaveLength(0);
  });

  it("before 0397 is run the pay run works as before, but a broken read stops it", async () => {
    st.db.before = (r) => (r.table === "pay_extra_lines" ? { status: 404, body: { code: "PGRST205", message: "not found" } } : undefined);
    expect((await dana()).run.extra.migrationApplied).toBe(false);
    expect(await add("gift_bonus", 10_000)).toMatchObject({ ok: false, message: expect.stringContaining("0397") });
    st.db.before = (r) => (r.table === "pay_extra_lines" ? { status: 500, body: { message: "database down" } } : undefined);
    expect((await loadExtraPay(P1)).readFailed).toBe("database down");
    expect((await loadPayRun(P1)).ok).toBe(false);
  });

  it("a bonus for somebody not in the run stops it instead of vanishing", async () => {
    await add("gift_bonus", 10_000, "bbbbbbbb-0000-4000-8000-000000000009");
    const run = await loadPayRun(P1);
    expect(run).toMatchObject({ ok: false, message: expect.stringContaining("not in this pay run") });
  });

  it("ESD hours count a paid holiday once the payday is in the books", async () => {
    await add("holiday_pay", 16_000);
    const q1 = { start: "2027-01-01", end: "2027-03-31" };
    const minutes = async () => {
      const r = await loadPaidSickMinutes(q1);
      return r.ok ? (r.minutesByEmployee.get(DANA) ?? 0) : -1;
    };
    expect(await minutes()).toBe(0);
    st.db.tables.set("payroll_runs", [{ id: P1, pay_date: PERIOD.pay_date, status: "approved", gl_journal_id: "j1" }]);
    expect(await minutes()).toBe(480);
  });

  it("only the owner's books access can add or take back a line", () => {
    const src = readFileSync("src/app/admin/books/pay-run/actions.ts", "utf8");
    for (const fn of ["addExtraPayAction", "takeBackExtraPayAction"]) {
      const body = src.slice(src.indexOf(`function ${fn}`));
      expect(body.indexOf("requireBooksAccess()")).toBeGreaterThan(0);
      expect(body.indexOf("requireBooksAccess()")).toBeLessThan(400);
    }
  });
});
