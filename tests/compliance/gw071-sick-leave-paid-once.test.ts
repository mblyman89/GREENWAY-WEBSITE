/**
 * GW-071 (sick leave paid and earned) and GW-132 (hours on the state filings).
 *
 * The owner's words: "I use the legally required minimum, it's easier that way,
 * I give extra on demand".
 *
 * The REAL stores over the REAL postgrest-js client against FakePostgrest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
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

const { loadPaidSickMinutes, loadSickFacts, markSickLeavePaid, saveSickLeaveEarned } = await import("@/lib/payroll/pay-run-sick-store");
const { __runPayRunSickCoreTests, esdHours, priceSickLeave, usageOwed } = await import("@/lib/payroll/pay-run-sick-core");
const { addSickEntry } = await import("@/lib/payroll/sick-leave-admin-store");
const { wholeHours } = await import("@/lib/payroll/wa-quarterly-core");

const DANA = "bbbbbbbb-0000-4000-8000-000000000001";
const P1 = { id: "aaaaaaaa-0000-4000-8000-000000000001", start_date: "2026-12-21", end_date: "2027-01-03", pay_date: "2027-01-08" };
const P2 = { id: "aaaaaaaa-0000-4000-8000-000000000002", start_date: "2027-01-04", end_date: "2027-01-17", pay_date: "2027-01-22" };
const POLICY = {
  id: 1,
  accrual_hundredth_minutes_per_hour: 150,
  carryover_cap_minutes: 2400,
  usable_after_days: 90,
  usage_increment_minutes: 15,
  verification_after_days: null,
  verification_required: false,
};
const usage = (id: string, day: string, minutes = -480) => ({
  id, employee_id: DANA, entry_kind: "usage", minutes, drawn_from: "statutory", entry_date: day, pay_period_id: null, paid_amount_cents: null,
});

/** What a payday owes, exactly as the pay run asks it. */
async function owed(p: typeof P1) {
  const { facts, readFailed } = await loadSickFacts([DANA], p);
  expect(readFailed).toBeNull();
  const rows = usageOwed(facts!.usage, { id: p.id, endDate: p.end_date, alreadyPosted: facts!.alreadyPosted }, facts!.firstDayPaidHere);
  const priced = priceSickLeave({
    rows,
    basis: "hourly",
    hourlyRateMilliCents: 2_000_000,
    minimumWageOn: () => ({ ok: true, value: 1_773_000 }),
    periodStart: p.start_date,
  });
  if (!priced.ok) throw new Error(priced.refusals[0].message);
  return priced.value;
}
const earn = (p: typeof P1, hours: number) =>
  saveSickLeaveEarned({
    periodId: p.id,
    periodLabel: "2027 period 1",
    periodEnd: p.end_date,
    policy: {
      accrualHundredthMinutesPerHour: 150,
      carryoverCapMinutes: 2400,
      usableAfterDays: 90,
      usageIncrementMinutes: 15,
      verificationAfterDays: null,
      verificationRequired: false,
    },
    workedHundredthHours: new Map([[DANA, hours]]),
    actorId: "cccccccc-0000-4000-8000-000000000001",
  });

beforeEach(() => {
  st.db = new FakePostgrest();
  st.db.tables.set("pay_periods", [{ ...P1 }, { ...P2 }]);
  st.db.tables.set("sick_leave_policy", [POLICY]);
});

describe("GW-071 earning", () => {
  it("80 hours worked gives 120 minutes accrued, once, even if finalized twice", async () => {
    expect(await earn(P1, 8_000)).toEqual({ ok: true });
    expect(await earn(P1, 8_000)).toEqual({ ok: true });
    const rows = st.db.rows("sick_leave_ledger");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ minutes: 120, entry_kind: "accrual", entry_date: P1.end_date, pay_period_id: P1.id });
  });
  it("the next payday earns its own row", async () => {
    await earn(P1, 8_000);
    await earn(P2, 4_000);
    expect(st.db.rows("sick_leave_ledger").map((r) => r.minutes)).toEqual([120, 60]);
  });
  it("a failed save is reported, never swallowed", async () => {
    st.db.before = (r) => (r.method === "POST" ? { status: 500, body: { message: "database down" } } : undefined);
    expect(await earn(P1, 8_000)).toMatchObject({ ok: false, message: "database down" });
  });
});

describe("GW-071 paying", () => {
  it("approved 8 hours appears on the next paycheck and never on a second one", async () => {
    st.db.tables.set("sick_leave_ledger", [usage("u1", "2026-12-28")]);
    const first = await owed(P1);
    expect(first).toMatchObject({ minutes: 480, cents: 16_000 });
    expect(await markSickLeavePaid(P1.id, new Map([[DANA, first]]))).toEqual({ ok: true });
    expect((await owed(P2)).rows).toEqual([]);
    // Posting the same payday again finds the same day, so a retry pays the same check.
    expect((await owed(P1)).cents).toBe(16_000);
    // A different payday cannot take it.
    expect((await markSickLeavePaid(P2.id, new Map([[DANA, first]]))).ok).toBe(false);
    expect(st.db.rows("sick_leave_ledger")[0]).toMatchObject({ pay_period_id: P1.id, paid_amount_cents: 16_000 });
  });
  it("leave Sage paid is not paid again, and late approved leave is caught up", async () => {
    st.db.tables.set("sick_leave_ledger", [usage("old", "2026-12-02"), usage("late", "2026-12-30", -240)]);
    st.db.tables.set("payroll_runs", [{ id: "r1", pay_date: P1.pay_date, status: "approved", gl_journal_id: "j1" }]);
    st.db.tables.set("gl_journals", [{ id: "j1", status: "posted" }]);
    expect((await owed(P1)).rows).toEqual([]);
    expect(await owed(P2)).toMatchObject({ minutes: 240, cents: 8_000, caughtUpMinutes: 240 });
    // GW-109: once that payday's entry is reversed, the payday is open again.
    st.db.tables.set("gl_journals", [{ id: "j1", status: "reversed" }]);
    expect((await owed(P1)).rows).not.toEqual([]);
  });
  it("a read that fails stops the pay run", async () => {
    st.db.before = (r) => (r.table === "sick_leave_ledger" ? { status: 500, body: { message: "database down" } } : undefined);
    expect((await loadSickFacts([DANA], P1)).facts).toBeNull();
  });
});

describe("GW-132 state filing hours", () => {
  it("ESD hours include paid sick leave; L&I hours do not", async () => {
    st.db.tables.set("sick_leave_ledger", [
      { ...usage("u1", "2026-12-28"), pay_period_id: P1.id, paid_amount_cents: 16_000 },
      { ...usage("u2", "2027-04-10"), pay_period_id: null },
    ]);
    // It counts once its payday is in the books (GW-143).
    st.db.tables.set("gl_journals", [{ id: "j1", status: "posted" }]);
    st.db.tables.set("payroll_runs", [{ id: P1.id, pay_date: P1.pay_date, status: "approved", label: null, entry_count: 1, gl_journal_id: "j1" }]);
    const q1 = await loadPaidSickMinutes({ start: "2027-01-01", end: "2027-03-31" });
    expect(q1).toMatchObject({ ok: true });
    const minutes = q1.ok ? (q1.minutesByEmployee.get(DANA) ?? 0) : 0;
    expect(minutes).toBe(480);
    expect(wholeHours(esdHours(7_200, minutes))).toBe(80);
    expect(wholeHours(72)).toBe(72);
  });
  it("a part hour goes up to the next whole hour, once", () => {
    expect(wholeHours(480.25)).toBe(481);
    expect(wholeHours(480)).toBe(480);
  });
});

describe("GW-071 what the owner types in", () => {
  const add = (hours: string, kind = "carry_in") =>
    addSickEntry({ employeeId: DANA, kind, hours, reason: kind === "carry_in" ? "" : "extra day given", actorId: "cccccccc-0000-4000-8000-000000000001" });
  it("takes one opening balance per person, dated the day before we start paying", async () => {
    // The primary key, which the fake does not enforce by itself.
    st.db.before = (r) =>
      r.method === "POST" && st.db.rows(r.table).some((x) => x.id === (r.body as { id?: string }).id)
        ? { status: 409, body: { code: "23505", message: "duplicate key" } }
        : undefined;
    expect(await add("12.5")).toMatchObject({ ok: true, minutes: 750 });
    const again = await add("12.5");
    expect(again.ok).toBe(false);
    expect(again.ok ? "" : again.problems[0]).toContain("already has an opening balance");
    expect(st.db.rows("sick_leave_ledger")).toHaveLength(1);
    expect(st.db.rows("sick_leave_ledger")[0]).toMatchObject({ entry_date: "2026-12-20", entry_kind: "carry_in" });
  });
  it("lets extra hours be given more than once", async () => {
    await add("8", "award");
    await add("8", "award");
    expect(st.db.rows("sick_leave_ledger")).toHaveLength(2);
  });
  it("runs the pure self-tests", () => {
    expect(__runPayRunSickCoreTests().failed).toBe(0);
  });
});

describe("GW-133 somebody who left during the period", () => {
  it("is on the timesheet with the hours worked; somebody who left earlier is not", async () => {
    st.db.tables.set("company_profile", [{ id: true, workweek_starts_on: 1, workweek_starts_at_hour: 0, workweek_effective_date: "2026-01-01" }]);
    st.db.tables.set("employees", [
      { id: DANA, full_name: "Dana", flsa_status: "non_exempt", active: false },
      { id: "e2", full_name: "Gone in June", flsa_status: "non_exempt", active: false },
      { id: "e3", full_name: "Here, day off", flsa_status: "non_exempt", active: true },
    ]);
    st.db.tables.set("employee_pay", [{ employee_id: DANA, basis: "hourly", hourly_rate_milli_cents: 2_000_000, is_current: true }]);
    st.db.tables.set("time_punches", [
      { id: "p1", employee_id: DANA, punch_kind: "work", clock_in_at: "2026-12-22T17:00:00Z", clock_out_at: "2026-12-23T01:00:00Z", minutes: 480 },
    ]);
    const { computeTimesheetForPeriod } = await import("@/lib/payroll/timesheet-store");
    const t = await computeTimesheetForPeriod(P1.id);
    if (!t.ok) throw new Error(t.message);
    expect(t.sheets.map((x) => x.employee.employeeId)).toEqual([DANA, "e3"]);
    expect(t.sheets[0].refusals).toEqual([]);
    expect(t.sheets[0].hours?.grossCents).toBe(16_000);
  });
});
