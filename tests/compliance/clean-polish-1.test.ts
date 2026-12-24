/**
 * CLEAN-POLISH-1: the clean-up before the audit.
 *
 * Owner, verbatim (2026-12-24): "It's beyond imperative that we get this right,
 * so we need to go through everything. Taxes are scary for me, so let's go slow
 * and read everything, check everything, verify and validate everything."
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { adminNav } from "@/components/admin/admin-nav-data";
import { ROUTINES, __runBooksHomeCoreTests } from "@/lib/accounting/books-home-core";
import { lcbDueDateForSalesMonth } from "@/lib/accounting/tax-penalty-core";
import { WORKSPACES } from "@/lib/admin/workspaces";
import { dueDateForPeriod } from "@/lib/compliance/ccrs-deadline-core";
import {
  CALENDAR_TASKS, formatPlainDate, pendingPeriodFor, planReturnReminders, quarterlyReturnPeriod, upcomingDeadlines, yearlyReturnPeriod, type PlainDate,
} from "@/lib/compliance/compliance-calendar-core";
import { liqDueDate } from "@/lib/compliance/taxes-owed-core";
import { ReadFailed, mustRead, orRefuse } from "@/lib/supabase/must-read";

const ROOT = process.cwd();
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const d = (s: string): PlainDate => ({ y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10) });

describe("a failed read is never treated as an empty one", () => {
  it("mustRead throws and names what could not be read", () => {
    expect(mustRead("the rows", { data: [1], error: null })).toEqual([1]);
    expect(() => mustRead("the rows", { data: null, error: { message: "boom" } })).toThrow(ReadFailed);
    expect(() => mustRead("the rows", { data: null, error: { message: "boom" } })).toThrow(/the rows/);
  });
  it("orRefuse turns that into a refusal, and lets any other bug through", async () => {
    const r = await orRefuse(async () => mustRead("the rows", { data: null as unknown, error: { message: "boom" } }));
    expect(r).toMatchObject({ ok: false });
    await expect(orRefuse(async () => { throw new TypeError("a bug"); })).rejects.toThrow("a bug");
  });
  it("a calendar sign-off is only ever written on top of a read that worked", () => {
    const s = src("src/lib/compliance/compliance-calendar-store.ts");
    for (const fn of ["export async function setManyPeriodsDone", "export async function setPeriodDone"]) {
      const body = s.slice(s.indexOf(fn), s.indexOf("upsert(", s.indexOf(fn)));
      expect(body).toContain("await readDoneMap()");
      expect(body).not.toContain("getDoneMap()");
    }
  });
});

describe("the LIQ-1295 has one due date everywhere", () => {
  it("calendar, Taxes Owed, penalty and catch-up agree for every month from Nov 2026 to Dec 2028", () => {
    for (let i = 0; i < 26; i += 1) {
      const y = 2026 + Math.floor((10 + i) / 12);
      const m = ((10 + i) % 12) + 1;
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const rule = dueDateForPeriod({ year: y, month: m });
      expect(liqDueDate(key), key).toBe(rule);
      expect(lcbDueDateForSalesMonth(`${key}-01`).effective, key).toBe(rule);
      const nextMonth = m === 12 ? { y: y + 1, m: 1, d: 5 } : { y, m: m + 1, d: 5 };
      expect(formatPlainDate(pendingPeriodFor("liq1295", nextMonth).dueDate), key).toBe(rule);
    }
  });
  it("November 2026 is due Monday, December 21 (the 20th is a Sunday)", () => {
    expect(liqDueDate("2026-11")).toBe("2026-12-21");
  });
  it("only a sign-off makes it filed, never a CCRS export", () => {
    const s = src("src/lib/compliance/ccrs-filing-status.ts");
    expect(s).toContain("getDoneMap");
    expect(s).not.toContain('.from("ccrs_export_batches")');
  });
});

describe("payroll and year-end returns are on the calendar", () => {
  it("the winter 2027 dates (January 31 is a Sunday)", () => {
    expect(formatPlainDate(quarterlyReturnPeriod("form_941", { year: 2026, quarter: 4 }).dueDate)).toBe("2027-02-01");
    expect(formatPlainDate(quarterlyReturnPeriod("wa_quarterly", { year: 2026, quarter: 4 }).dueDate)).toBe("2027-02-01");
    for (const id of ["form_940", "form_w2", "form_1099"] as const) {
      expect(formatPlainDate(yearlyReturnPeriod(id, 2026).dueDate), id).toBe("2027-02-01");
    }
    expect(formatPlainDate(yearlyReturnPeriod("form_1120s", 2026).dueDate)).toBe("2027-03-15");
    expect(formatPlainDate(quarterlyReturnPeriod("form_941", { year: 2027, quarter: 1 }).dueDate)).toBe("2027-04-30");
  });
  it("they show in December, before their period ends", () => {
    const keys = upcomingDeadlines(d("2026-12-26"), {}, 45).map((u) => `${u.task.id}:${u.period.periodKey}`);
    for (const k of ["form_941:2026-Q4", "wa_quarterly:2026-Q4", "form_940:2026", "form_w2:2026", "form_1099:2026"]) expect(keys).toContain(k);
  });
  it("reminders start 14 days out, repeat daily once late, and stop on sign-off", () => {
    const on = (day: string, done = {}) => planReturnReminders(d(day), done).filter((r) => r.dedupeKey.includes("form_941"));
    expect(on("2027-01-17")).toHaveLength(0);
    expect(on("2027-01-18")).toHaveLength(1);
    expect(on("2027-02-02")[0].urgency).toBe("critical");
    expect(on("2027-02-02")[0].dedupeKey).not.toBe(on("2027-02-03")[0].dedupeKey);
    expect(on("2027-02-02", { form_941: { "2026-Q4": { doneAt: "2027-01-20", byEmail: null } } })).toHaveLength(0);
  });
  it("every task opens a page that exists", () => {
    for (const t of CALENDAR_TASKS) expect(existsSync(join(ROOT, "src/app", t.href, "page.tsx")), t.href).toBe(true);
  });
});

describe("Accounting home", () => {
  it("its core passes", () => expect(__runBooksHomeCoreTests()).toEqual({ passed: 9, failed: 0 }));
  it("is owner-only, read-only, first in the menu and on the dashboard tour", () => {
    const page = src("src/app/admin/books/page.tsx");
    expect(page).toContain("await requireBooksAccess();");
    expect(page).not.toMatch(/"use server"|<form/);
    expect(src("src/lib/accounting/books-home.ts")).not.toMatch(/\.(insert|update|upsert|delete)\(|\.rpc\(/);
    const home = adminNav.find((i) => i.href === "/admin/books")!;
    expect(home).toMatchObject({ permission: "books.view", group: "Accounting", subgroup: "Daily work" });
    expect(WORKSPACES.find((w) => w.group === "Accounting")).toMatchObject({ href: "/admin/books", permission: "books.view" });
  });
  it("every routine step opens a page that exists, named as the menu names it", () => {
    const names = new Map(adminNav.map((i) => [i.href, i.label]));
    for (const r of ROUTINES) for (const s of r.steps) {
      expect(existsSync(join(ROOT, "src/app", s.href.split("?")[0], "page.tsx")), s.href).toBe(true);
      if (names.has(s.href)) expect(s.label, s.href).toBe(names.get(s.href));
    }
  });
  it("a read that fails is shown, not hidden", () => {
    expect(src("src/app/admin/books/page.tsx")).toContain("home.unread.length > 0");
  });
});

describe("Pacific dates on the payroll and Sage screens", () => {
  it("none of them takes today from UTC", () => {
    for (const p of ["form-w2", "wa-quarterly", "payroll-setup", "timesheets", "pay-run", "periods"]) {
      const s = src(`src/app/admin/books/${p}/page.tsx`);
      expect(s, p).toContain("pacificToday()");
      expect(s, p).not.toMatch(/(now|new Date\(\))\.toISOString\(\)\.slice\(0, 10\)|new Date\(\)\.get(UTC)?FullYear/);
    }
  });
  it("the net pay screen asks about a real payday from the saved schedule", () => {
    const s = src("src/app/admin/books/net-pay/page.tsx");
    expect(s).toContain("readNextPaydays(pacificToday(), 1)");
    expect(s).not.toContain("FIRST_PAYROLL_DATE");
  });
});
