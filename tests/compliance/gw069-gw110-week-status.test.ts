/**
 * GW-069 and GW-110: the CCRS week tells the truth.
 *   - on time is the day the files went up, not the day the button was pressed
 *   - a week with rows still held is never shown as clean
 *   - the owner is nudged Saturday night and Sunday noon
 *   - Books Health turns red while a sale is not on the state's record
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { __runCcrsWeekStatusTests, heldByWeek, weekLabel, weekOnTime, weekUpload } from "@/lib/compliance/ccrs-week-status-core";
import { planWeeklyReminders } from "@/lib/compliance/ccrs-week-core";
import { buildBooksHealth, type BooksHealthFacts } from "@/lib/accounting/books-health-core";
import { pacificDayKey } from "@/lib/reports/timezone";

const src = (p: string) => readFileSync(p, "utf8");

describe("GW-110 on time", () => {
  it("self-tests", () => expect(__runCcrsWeekStatusTests()).toEqual({ passed: 12, failed: 0 }));

  it("Uploaded Sunday 23:37 and recorded Monday 00:06 counts as on time.", () => {
    // Live: week 11/29, files up 2026-12-06 23:37:32 Pacific, recorded 12/07 00:06.
    const u = weekUpload([{ emittedAt: "2026-12-07T07:22:40Z", files: [{ type: "Sale", fileName: "s.csv", recordCount: 2100, state: "succeeded", uploadedAt: "2026-12-07T07:37:32Z" }] }], pacificDayKey);
    expect(u.uploadedDay).toBe("2026-12-06");
    expect(weekOnTime("2026-12-06", u.uploadedDay, "2026-12-07")).toBe(true);
  });

  it("the store uses the upload day and refuses to guess when the read fails", () => {
    const s = src("src/lib/compliance/ccrs-week-store.ts");
    expect(s).toContain("on_time: weekOnTime(week.due, uploaded, today)");
    expect(s).toMatch(/throw new Error\(`audit_logs:/);
    expect(s).toMatch(/throw new Error\(`ccrs_files:/);
  });

  it("nudges Saturday night and Sunday noon, once each, only while the week is owed", () => {
    const stages = (day: string, hour: number, done = false) =>
      planWeeklyReminders(day, done ? { "W-2026-12-06": "submitted" } : {}, { lookbackWeeks: 1, hour }).map((r) => r.stage);
    expect(stages("2026-12-12", 8)).not.toContain("saturday_night");
    expect(stages("2026-12-12", 19)).toContain("saturday_night");
    expect(stages("2026-12-13", 11)).not.toContain("sunday_noon");
    expect(stages("2026-12-13", 12)).toContain("sunday_noon");
    expect(stages("2026-12-13", 12, true)).not.toContain("sunday_noon");
    // The cron must really run at those hours, winter (UTC-8) and summer (UTC-7).
    const runs = (JSON.parse(src("vercel.json")).crons as { path: string; schedule: string }[]).filter((c) => c.path === "/api/cron/compliance-reminders").map((c) => c.schedule);
    expect(runs).toEqual(["0 16 * * *", "0 3-4/1 * * 0", "0 19-20/1 * * 0"]);
    for (const off of [8, 7]) {
      expect([3, 4].some((h) => (h - off + 24) % 24 >= 19)).toBe(true);
      expect([19, 20].some((h) => h - off >= 12)).toBe(true);
    }
  });
});

describe("GW-069 a held week is not clean", () => {
  it("A week with one held sale is never shown as clean.", () => {
    const held = heldByWeek([{ week_start: "2026-12-13", record_type: "Sale" }]);
    expect(weekLabel("submitted", "clean", held.get("2026-12-13")!)).toEqual({ text: "Submitted, 1 sale line held", clean: false });
    expect(src("src/app/admin/compliance/ccrs/page.tsx")).toContain("weekLabel(r.resolution, r.error_status, held)");
  });

  it("the evidence is the files that were sent, not a rebuild", () => {
    const a = src("src/app/admin/compliance/ccrs/actions.ts").split("export async function resolveWeekAction")[1].split("export async function")[0];
    expect(a.indexOf("readWeekUpload(env, week.start)")).toBeGreaterThan(0);
    expect(a.indexOf("readWeekUpload(env, week.start)")).toBeLessThan(a.indexOf("buildCcrsBatch("));
  });

  it("Books Health is red while a sale is unreported, and unknown when it cannot be read", () => {
    const facts = (ccrs: BooksHealthFacts["ccrs"]) =>
      ({
        todayIso: "2027-01-05", trialBalance: [], chartFlags: [], drafts: [], unmatchedBank: [], unreconciled: [], reversedOpen: { error: "x" },
        refusedSales: { error: "x" }, unbilledManifests: { error: "x" }, intercompanyOpen: { error: "x" }, staffTabs: { error: "x" },
        shelf: { error: "x" }, taxRates: { error: "x" }, cutover: { error: "x" }, drawers: { error: "x" }, payeesToSetUp: { error: "x" },
        payrollSetup: { error: "x" }, payrollRates: { error: "x" }, payRuns: { error: "x" }, payrollPayments: { error: "x" }, salesTaxPayments: { error: "x" }, openMonths: { error: "x" }, refundDaysMissing: { error: "x" }, correctionDaysMissing: { error: "x" }, accessoryGaps: { error: "x" }, cashOnHand: { error: "x" }, ccrs,
      }) as BooksHealthFacts;
    const check = (c: BooksHealthFacts["ccrs"]) => buildBooksHealth(facts(c)).checks.find((x) => x.key === "ccrs_reported")!;
    expect(check({ heldLines: 0, heldCents: 0, heldWeeks: 0, overdueWeeks: [] }).level).toBe("ok");
    const red = check({ heldLines: 895, heldCents: 1234567, heldWeeks: 7, overdueWeeks: ["2026-12-20 to 2026-12-26"] });
    expect(red.level).toBe("critical");
    expect(red.summary).toContain("895 sale line(s) worth $12,345.67 from 7 week(s)");
    expect(check({ error: "boom" }).level).toBe("unknown");
  });
});
