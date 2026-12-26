/**
 * GW-105: a long shift with no lunch cannot be clocked out without an answer,
 * and the answer is kept. REAL store, REAL postgrest-js client.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/registers/drawer-pop-store", () => ({ openDrawersWorkedBy: async () => [] }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return { createSupabaseAdminClient: () => new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch }) };
});

const { toggleClock } = await import("@/lib/staffing/store");
const { dropAgreedLunches, mealWarnTimes } = await import("@/lib/staffing/lunch-choice-store");

// 10:00 AM to 4:00 PM Pacific.
const IN = "2027-01-05T18:00:00.000Z";
const NOW = "2027-01-06T00:00:00.000Z";
const open = { id: "p1", employee_id: "e1", shift_id: "s1", punch_kind: "work", clock_in_at: IN, clock_out_at: null as string | null, minutes: null, source: "register", notes: null, break_reason: null as string | null, meal_answer: null };
const choice = (saved_seq: number, employee_id: string | null) => ({ saved_seq, employee_id, skips_lunch: true, from_day: "2027-01-01", signed_on: null, note: "asked", set_by_name: "Owner" });
const row = () => st.db.rows("time_punches").find((r) => r.id === "p1")!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  st.db = new FakePostgrest();
  st.db.tables.set("employees", [{ id: "e1", full_name: "Ann", active: true }]);
  st.db.tables.set("lunch_choices", []);
  st.db.tables.set("time_punches", [{ ...open }]);
  return () => vi.useRealTimers();
});

describe("GW-105", () => {
  it("A 6-hour shift with no break cannot be clocked out without an answer", async () => {
    expect(await toggleClock("e1", "register")).toMatchObject({ ok: false, needMeal: true });
    expect(row().clock_out_at).toBeNull();
    expect(await toggleClock("e1", "register", "no")).toMatchObject({ ok: true, action: "out" });
    expect(row()).toMatchObject({ clock_out_at: NOW, meal_answer: "no", minutes: 360 });
  });
  it("a 30-minute lunch, or an agreed lunch waiver, is not asked and nothing is stored", async () => {
    st.db.tables.set("time_punches", [
      { ...open, id: "p0", clock_out_at: "2027-01-05T20:00:00.000Z" },
      { ...open, id: "b1", punch_kind: "break", break_reason: "lunch", clock_in_at: "2027-01-05T20:00:00.000Z", clock_out_at: "2027-01-05T20:30:00.000Z" },
      { ...open, clock_in_at: "2027-01-05T20:30:00.000Z" },
    ]);
    expect(await toggleClock("e1", "web")).toMatchObject({ ok: true });
    expect(row().meal_answer).toBeNull();
    st.db.tables.set("time_punches", [{ ...open }]);
    st.db.tables.set("lunch_choices", [choice(1, null), choice(2, "e1")]);
    expect(await toggleClock("e1", "web")).toMatchObject({ ok: true });
    expect(row().meal_answer).toBeNull();
  });
  it("punches that can't be read change nothing; choices that can't be read still ask", async () => {
    st.db.before = (r) => (r.url.pathname.endsWith("/time_punches") && r.url.searchParams.has("or") ? { status: 500, body: { message: "down" } } : undefined);
    expect(await toggleClock("e1", "web", "yes")).toMatchObject({ ok: false, error: expect.stringMatching(/Nothing was changed/) });
    st.db.before = (r) => (r.url.pathname.endsWith("/lunch_choices") ? { status: 500, body: { message: "down" } } : undefined);
    expect(await toggleClock("e1", "web")).toMatchObject({ ok: false, needMeal: true });
    expect(row().clock_out_at).toBeNull();
  });
  it("the answer reaches the meal warnings and the lunch note", async () => {
    const flag = { employeeId: "e1", day: "2027-01-05", code: "NO_MEAL_AFTER_5H" as const, detail: "6h 0m worked in a row with no lunch" };
    await toggleClock("e1", "register", "no");
    expect((await dropAgreedLunches([flag]))[0]!.detail).toContain("30 more minutes of pay may be owed");
    row().meal_answer = "yes";
    expect(await dropAgreedLunches([flag])).toEqual([]);
    st.db.tables.set("time_punches", [{ ...open }]);
    expect((await mealWarnTimes(["e1"], NOW)).get("e1")).toBe("2027-01-05T22:30:00.000Z");
  });
});
