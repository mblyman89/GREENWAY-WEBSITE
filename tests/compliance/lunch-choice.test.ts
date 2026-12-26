/** GW-155: working through lunch. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dayBreakFlags, type BreakPunch } from "@/lib/staffing/break-clock-core";
import { __runLunchChoiceCoreTests, LUNCH_REQUEST_LINES, withoutAgreedLunches, type LunchChoiceRow } from "@/lib/staffing/lunch-choice-core";

const src = (p: string) => readFileSync(p, "utf8");
const row = (savedSeq: number, employeeId: string | null): LunchChoiceRow => ({ savedSeq, employeeId, skipsLunch: true, fromDay: "2027-01-04", signedOn: null, note: "asked", setByName: "Owner" });
const shift = (day: string): BreakPunch => ({ employeeId: "a", kind: "work", reason: null, clockInIso: `${day}T17:00:00Z`, clockOutIso: `${day}T23:59:00Z` });

describe("GW-155: working through lunch", () => {
  it("runs its own checks", () => {
    expect(__runLunchChoiceCoreTests().failed).toBe(0);
  });
  it("a 7-hour shift is flagged until the store and the person both agree", () => {
    const flags = dayBreakFlags([shift("2027-01-03"), shift("2027-01-05")]);
    expect(flags).toHaveLength(2);
    expect(withoutAgreedLunches(flags, [])).toHaveLength(2);
    expect(withoutAgreedLunches(flags, [row(1, null)])).toHaveLength(2);
    expect(withoutAgreedLunches(flags, [row(1, null), row(2, "a")]).map((f) => f.day)).toEqual(["2027-01-03"]);
  });
  it("every screen that shows meal warnings uses the choices", () => {
    for (const f of ["src/app/admin/staffing/hours/page.tsx", "src/lib/reports/operations.ts", "src/lib/payroll/time-card-store.ts", "src/lib/payroll/timesheet-store.ts", "src/lib/payroll/payroll-stats-store.ts", "src/lib/staffing/hours-nav-store.ts"]) {
      expect(src(f), f).toMatch(/await dropAgreedLunches\(\s*dayBreakFlags\(/);
    }
  });
  it("nothing that works out hours or pay reads the choices", () => {
    for (const f of ["src/lib/payroll/timesheet-core.ts", "src/lib/payroll/pay-run-store.ts", "src/lib/payroll/pay-run-core.ts"]) expect(src(f), f).not.toMatch(/lunch-choice/);
    // GW-105: the time clock uses them only to decide whether to ask the meal question.
    const clock = src("src/lib/staffing/store.ts");
    expect(clock.match(/^import .*lunch-choice.*$/gm)).toEqual(['import { readMealWatch } from "@/lib/staffing/lunch-choice-store";']);
    expect(clock).toMatch(/\{ clock_out_at: nowISO, minutes, \.\.\.\(ask \? \{ meal_answer: meal \} : \{\}\) \}/);
    expect(clock).not.toMatch(/minutes\s*=[^;]*(watch|ask|meal)/);
  });
  it("the form says the rest breaks stay and the person can change their mind", () => {
    const text = LUNCH_REQUEST_LINES.join(" ");
    expect(text).toMatch(/10-minute rest breaks/);
    expect(text).toMatch(/change my mind at any time/);
  });
  it("saving is checked for the owner on the server and logged", () => {
    expect(src("src/app/admin/staffing/lunch/actions.ts")).toMatch(/requirePermission\("staffing\.manage"\)[\s\S]*isOwnerRole\(session\.profile\.role\)[\s\S]*staffing\.lunch_choice\.set/);
  });
});
