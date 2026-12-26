/**
 * GW-148: a read that failed is never shown as "nothing here", and somebody who
 * left during the period has a time card. REAL stores, REAL postgrest-js client.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest, type FakeRequest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return { createSupabaseAdminClient: () => new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch }) };
});

const staffing = await import("@/lib/staffing/store");
const { loadTimeCards } = await import("@/lib/payroll/time-card-store");
const { computeTimesheetForPeriod, loadTimesheetProgress } = await import("@/lib/payroll/timesheet-store");
const { listPayrollRuns } = await import("@/lib/payroll/payroll-store");
const { findLiveFile } = await import("@/lib/payments/ach-file-ledger-store");

const down = (table: string, when: (r: FakeRequest) => boolean = () => true) => {
  st.db.before = (req) => (req.url.pathname.endsWith(`/${table}`) && when(req) ? { status: 500, body: { message: "down" } } : undefined);
};
const punch = (id: string, employee_id: string) => ({
  id, employee_id, punch_kind: "work", clock_in_at: "2027-01-05T17:00:00Z", clock_out_at: "2027-01-05T21:00:00Z", minutes: 240, source: "register", notes: null, break_reason: null,
});

beforeEach(() => {
  st.db = new FakePostgrest();
  st.db.tables.set("employees", [
    { id: "here", full_name: "Ann", flsa_status: "non_exempt", flsa_exempt_reason: null, active: true },
    { id: "left", full_name: "Bob", flsa_status: "non_exempt", flsa_exempt_reason: null, active: false },
    { id: "gone", full_name: "Cal", flsa_status: "non_exempt", flsa_exempt_reason: null, active: false },
  ]);
  st.db.tables.set("employee_pay", [{ employee_id: "left", basis: "hourly", hourly_rate_milli_cents: 2000000, is_current: true }]);
  st.db.tables.set("company_profile", [{ id: true, workweek_starts_on: 1 }]);
  st.db.tables.set("pay_periods", [{ id: "p", tax_year: 2027, start_date: "2027-01-04", end_date: "2027-01-17", pay_date: "2027-01-22", pay_frequency: "biweekly", status: "planned", label: "P" }]);
  st.db.tables.set("time_punches", [punch("t1", "left")]);
  st.db.tables.set("sick_leave_ledger", []);
});

describe("GW-148", () => {
  it("somebody who left mid-period has a time card; somebody long gone does not", async () => {
    const v = await loadTimeCards("p");
    expect(v.cards.map((c) => c.fullName).sort()).toEqual(["Ann", "Bob"]);
  });

  it("the timesheet panel says why the punches could not be checked", async () => {
    down("time_punches");
    const r = await loadTimesheetProgress(2027, "p");
    if (!r.ok) throw new Error(r.message);
    expect(r.facts.punchProblemCount).toBeNull();
    expect(r.facts.punchCheckFailure).toMatch(/down/);
  });

  it("an unread break reason stops the calculation instead of warning wrongly", async () => {
    down("time_punches", (r) => r.url.searchParams.get("punch_kind") === "eq.break");
    const r = await computeTimesheetForPeriod("p");
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/break reasons/) });
  });

  it("the clock never opens a second shift because a read failed", async () => {
    down("time_punches", (r) => r.method === "GET");
    const r = await staffing.toggleClock("here", "web");
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/nothing was changed/) });
    expect(st.db.rows("time_punches")).toHaveLength(1);
  });

  it("a punch, the pay runs, and a bank file each say when they could not be read", async () => {
    down("time_punches");
    expect(await staffing.getPunch("t1")).toMatchObject({ ok: false, error: expect.stringMatching(/could not be read/) });
    down("payroll_runs");
    await expect(listPayrollRuns()).rejects.toThrow(/could not be read/);
    down("ach_files");
    await expect(findLiveFile("prenote", "x")).rejects.toThrow();
  });
});
