/**
 * GW-140: every hour is paid at the rate of the day it was worked.
 * The REAL engine, timesheet store, raise store and pay statement.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest, rpc: [] as { fn: string; args: Record<string, unknown> }[], rpcError: null as { code: string; message: string } | null }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/accounting/books-access", () => ({ requireBooksAccess: vi.fn(async () => ({ profile: { id: "o1" } })) }));
vi.mock("@/lib/auth/audit", () => ({ recordAudit: vi.fn(async () => {}) }));
vi.mock("@/lib/reports/timezone", async (orig) => ({ ...((await orig()) as object), pacificToday: () => "2026-12-26" }));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
      return {
        from: (t: string) => pg.from(t),
        rpc: async (fn: string, args: Record<string, unknown>) => {
          st.rpc.push({ fn, args });
          return st.rpcError ? { data: null, error: st.rpcError } : { data: { pay_id: "new", reopened: 1 }, error: null };
        },
      };
    },
  };
});

const { computePeriodHours } = await import("@/lib/payroll/timesheet-core");
const { computeTimesheetForPeriod } = await import("@/lib/payroll/timesheet-store");
const { __runPayRateTests } = await import("@/lib/payroll/pay-rate-core");
const { loadPayRates } = await import("@/lib/payroll/pay-rate-store");
const { saveRaisesAction } = await import("@/app/admin/books/payroll-setup/rate-actions");
const { buildPreviewRow } = await import("@/lib/payroll/pay-preview-core");
const { buildStatement } = await import("@/lib/payments/check-print-core");
const { priceSickLeave } = await import("@/lib/payroll/pay-run-sick-core");
const { recordAudit } = await import("@/lib/auth/audit");

const RATES = [
  { startsOn: "2025-03-01", endsOn: "2026-12-31", milliCents: 1_713_000 },
  { startsOn: "2027-01-01", endsOn: null, milliCents: 1_773_000 },
];
const PERIOD = { startDate: "2026-12-21", endDate: "2027-01-03" };
/** A shift on a Pacific winter day. Hours past 24 run into the next day. */
const shift = (day: string, from: number, to: number, n = 0) => {
  const at = (h: number) => new Date(Date.parse(`${day}T00:00:00-08:00`) + h * 3_600_000).toISOString();
  return { id: `${day}-${n}`, punchKind: "work" as const, clockInAt: at(from), clockOutAt: at(to), minutes: null };
};
const pay = (punches: ReturnType<typeof shift>[], rates: typeof RATES | undefined = RATES, hourly = 1_773_000) => {
  const r = computePeriodHours({
    employee: { employeeId: "e1", fullName: "Dana Reed", flsaStatus: "non_exempt", basis: "hourly", hourlyRateMilliCents: hourly, rates },
    period: PERIOD,
    punches: punches as unknown as Parameters<typeof computePeriodHours>[0]["punches"],
    settings: { workweekStartsOn: 1, overtimeThresholdHundredthHours: 4_000, overtimeMultiplierBasisPoints: 15_000 },
  });
  if (!r.ok) throw new Error(JSON.stringify(r.refusals));
  return r.value;
};

describe("the engine", () => {
  it("pure rules hold", () => expect(__runPayRateTests().failed).toBe(0));

  it("December days at the old rate, January days at the new one", () => {
    const v = pay([shift("2026-12-31", 9, 17), shift("2027-01-02", 9, 17)]);
    // 8 x $17.13 = $137.04 and 8 x $17.73 = $141.84.
    expect(v.rateLines).toEqual([
      { rateMilliCents: 1_713_000, hundredthHours: 800, cents: 13_704 },
      { rateMilliCents: 1_773_000, hundredthHours: 800, cents: 14_184 },
    ]);
    expect(v.grossCents).toBe(27_888);
  });

  it("44 hours at two rates: overtime on the weighted average (29 CFR 778.115)", () => {
    const v = pay([shift("2026-12-28", 8, 18), shift("2026-12-29", 8, 18), shift("2026-12-30", 8, 18), shift("2027-01-02", 8, 22)]);
    // 30 x 17.13 = 513.90; 14 x 17.73 = 248.22; average 762.12/44 = 17.32090909; half 8.66045; x 4 = 34.64
    expect(v.straightTimeCents).toBe(51_390 + 24_822);
    expect(v.overtimeLines).toEqual([{ weekStart: "2026-12-28", hundredthHours: 400, halfRateMilliCents: 866_045, cents: 3_464 }]);
    expect(v.grossCents).toBe(79_676);
  });

  it("a shift over midnight on New Year's Eve is cut at midnight", () => {
    const v = pay([shift("2026-12-31", 20, 26)]);
    expect(v.rateLines).toEqual([
      { rateMilliCents: 1_713_000, hundredthHours: 400, cents: 6_852 },
      { rateMilliCents: 1_773_000, hundredthHours: 200, cents: 3_546 },
    ]);
  });

  it("odd minutes: the hours at each rate add up to the week exactly", () => {
    const v = pay([shift("2026-12-31", 9, 9 + 7 / 60), shift("2027-01-01", 9, 9 + 7 / 60), shift("2027-01-02", 9, 9 + 7 / 60)]);
    expect(v.rateLines!.reduce((s, l) => s + l.hundredthHours, 0)).toBe(v.totalHundredthHours);
  });

  it("a raise after the last shift changes nothing, and one rate is paid as before", () => {
    const dec = [shift("2026-12-28", 8, 18), shift("2026-12-29", 8, 18), shift("2026-12-30", 8, 18), shift("2026-12-31", 8, 22)];
    const old = pay(dec, [], 1_713_000);
    const now = pay(dec);
    expect([now.straightTimeCents, now.overtimePremiumCents, now.grossCents]).toEqual([old.straightTimeCents, old.overtimePremiumCents, old.grossCents]);
    expect(old.rateLines).toBeUndefined();
  });
});

describe("the statement and sick leave", () => {
  it("prints hours and pay at each rate, adding to gross", () => {
    const v = pay([shift("2026-12-28", 8, 18), shift("2026-12-29", 8, 18), shift("2026-12-30", 8, 18), shift("2027-01-02", 8, 22)]);
    const amounts = { regularPay: v.grossCents - 10_000, overtimePay: 10_000, regularHours: 4_000, overtimeHours: 400, garnishments: 0, voluntary: 0 };
    const zero = new Proxy({}, { get: () => 0 });
    const row = { name: "Dana", grossCents: v.grossCents, hundredthHours: 4_400, employeeTaxes: zero, deductionsCents: 0, netCents: v.grossCents } as unknown as Parameters<typeof buildStatement>[0]["now"];
    const s = buildStatement({
      now: row,
      ytd: row,
      preview: { amounts, hourlyRateMilliCents: 1_773_000, rateLines: v.rateLines, overtimeLines: v.overtimeLines, sickHundredthHours: 0, sickPayCents: 0, sickRateMilliCents: null, sickStatement: null, extraPay: [] } as unknown as Parameters<typeof buildStatement>[0]["preview"],
      payDate: "2027-01-08",
      period: { start: "2026-12-21", end: "2027-01-03" },
    });
    expect(s.basis.map((b) => [b.label, b.rateText, b.cents])).toEqual([
      ["Hours at $17.13", "$17.13", 51_390],
      ["Hours at $17.73", "$17.73", 24_822],
      ["Overtime extra half, week of 2026-12-28", "$8.6605", 3_464],
    ]);
    expect(s.basis.reduce((t, b) => t + (b.cents ?? 0), 0)).toBe(v.grossCents);
    expect(buildPreviewRow).toBeTypeOf("function");
  });

  it("a sick day uses the rate of its own day", () => {
    const at = (usedOn: string) => {
      const r = priceSickLeave({
        rows: [{ id: "s", employeeId: "e1", usedOn, minutes: 60, payPeriodId: null }],
        basis: "hourly", hourlyRateMilliCents: 2_100_000, rateOn: (d) => (d < "2027-01-01" ? 2_000_000 : 2_100_000),
        minimumWageOn: () => ({ ok: true, value: 1_773_000 }) as never, periodStart: PERIOD.startDate,
      });
      return r.ok ? r.value.cents : null;
    };
    expect([at("2026-12-30"), at("2027-01-02")]).toEqual([2_000, 2_100]);
  });
});

const payRow = (o: Record<string, unknown>) => ({ id: "p1", employee_id: "e1", basis: "hourly", hourly_rate_milli_cents: 1_713_000, effective_from: "2025-03-01", effective_to: null, is_current: true, ...o });
beforeEach(() => {
  st.db = new FakePostgrest();
  st.rpc = [];
  st.rpcError = null;
  st.db.tables.set("employees", [{ id: "e1", full_name: "Dana Reed", flsa_status: "non_exempt", active: true, employment_status: "active" }, { id: "e2", full_name: "Pat Salary", flsa_status: "exempt", active: true, employment_status: "active" }]);
  st.db.tables.set("employee_pay", [payRow({}), payRow({ id: "p2", employee_id: "e2", basis: "salary", hourly_rate_milli_cents: null })]);
  st.db.tables.set("pay_periods", [{ id: "per", label: "Jan 8", start_date: PERIOD.startDate, end_date: PERIOD.endDate, pay_date: "2027-01-08", pay_frequency: "biweekly", status: "planned", quarter: 1, tax_year: 2027 }]);
  st.db.tables.set("payroll_runs", []);
  st.db.tables.set("gl_journals", [{ id: "j1", status: "posted" }]);
  st.db.tables.set("payroll_rate_notices", []);
  vi.mocked(recordAudit).mockClear();
});

describe("the raises card", () => {
  const save = (rate: string, startsOn = "2027-01-01", id = "e1") => saveRaisesAction({ rows: [{ id, rate }], startsOn, note: "" });

  it("names who falls under the minimum on January 1, and leaves salaried people off", async () => {
    const b = await loadPayRates();
    if (!b.ok) throw new Error(b.message);
    expect(b.value.people.map((p) => p.id)).toEqual(["e1"]);
    expect(b.value.people[0].under).toEqual({ day: "2027-01-01", minimumMilliCents: 1_773_000 });
  });

  it("saves a raise in one database step with an audit row", async () => {
    const r = await save("17.73");
    expect(r.ok).toBe(true);
    expect(r.lines.join(" ")).toContain("approval again");
    expect(st.rpc).toEqual([{ fn: "employee_pay_set_rate", args: { p_employee_id: "e1", p_expected_pay_id: "p1", p_hourly_rate_milli_cents: 1_773_000, p_starts_on: "2027-01-01", p_minimum_wage_milli_cents: 1_773_000, p_note: "" } }]);
    expect(recordAudit).toHaveBeenCalledTimes(1);
  });

  it("refuses under the minimum, a payday already in the books, a salary and a bad rate, writing nothing", async () => {
    expect((await save("17.50")).lines[0]).toContain("$17.73");
    expect((await save("abc")).ok).toBe(false);
    expect((await save("20", "2027-01-01", "e2")).ok).toBe(false);
    st.db.tables.set("payroll_runs", [{ id: "r1", pay_date: "2027-01-08", status: "exported", label: "Jan 8", entry_count: 1, gl_journal_id: "j1" }]);
    expect((await save("17.73")).lines[0]).toContain("2027-01-04");
    expect(st.rpc).toEqual([]);
  });

  it("says so when 0398 has not been run, and when a read fails", async () => {
    st.rpcError = { code: "PGRST202", message: "no function" };
    expect((await save("17.73")).lines[0]).toContain("0398");
    st.db.missing.add("pay_periods");
    st.rpc = [];
    expect((await save("17.73")).ok).toBe(false);
    expect(st.rpc).toEqual([]);
  });
});

it("the timesheet reads the closed rate for the days before a raise and ignores a replaced one", async () => {
  st.db.tables.set("employee_pay", [payRow({ id: "x", hourly_rate_milli_cents: 9_900_000, is_current: false }), payRow({ is_current: false, effective_to: "2026-12-31" }), payRow({ id: "p3", hourly_rate_milli_cents: 1_773_000, effective_from: "2027-01-01" })]);
  st.db.tables.set("company_profile", [{ id: true, workweek_starts_on: 1 }]);
  st.db.tables.set("time_punches", [shift("2026-12-31", 9, 17), shift("2027-01-02", 9, 17)].map((p) => ({ id: p.id, employee_id: "e1", punch_kind: "work", clock_in_at: p.clockInAt, clock_out_at: p.clockOutAt, minutes: 480, break_reason: null })));
  const t = await computeTimesheetForPeriod("per");
  if (!t.ok) throw new Error(t.message);
  const dana = t.sheets.find((s) => s.employee.employeeId === "e1")!;
  expect(dana.refusals).toEqual([]);
  expect(dana.hours!.grossCents).toBe(27_888);
});

it("the page shows the card", () => {
  expect(readFileSync("src/app/admin/books/payroll-setup/page.tsx", "utf8")).toContain("<PayRatesCard board={pay.value} />");
});
