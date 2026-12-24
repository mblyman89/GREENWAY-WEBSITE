/**
 * src/lib/compliance/compliance-calendar-core.ts
 *
 * PURE compliance-calendar logic (GAP LOW / Roadmap S-18). No DB, no
 * `server-only` — computes, for each recurring licensing obligation, the
 * CURRENT pending period, its due date, and its status (done / due / overdue)
 * from a plain Pacific calendar date + a "done" map.
 *
 * Recurring obligations tracked (per the roadmap):
 *  - LIQ-1295 monthly tax report — due by the 20th for the PRIOR month.
 *  - Weekly CCRS submission — Sun–Sat reporting week; submit within the week
 *    after it ends.
 *  - CCTV 45-day retention spot-check — monthly (WAC 314-55-105 requires 45
 *    days of retained footage; a monthly check catches a dead recorder well
 *    inside the window).
 *  - Scale calibration / WSDA weighing-device registration — annual.
 *  - Employee badge & visitor-log check — monthly.
 *  - R-3: DOR Combined Excise Tax Return — monthly, due the 25th of the
 *    following month, rolled to the next business day over a weekend or WA
 *    legal holiday (RCW 82.32.045(1); DOR 2026 due-date table).
 *  - The payroll and year-end returns: Form 941 and Washington's quarterly
 *    payroll reports, then Form 940, W-2 / W-3, 1099s and Form 1120-S once a
 *    year. Every due date comes from the engine that prepares the form; none is
 *    typed here. Owner (2026-12-24): "it is what will protect me from the
 *    government. It's beyond imperative that we get this right."
 *
 * All date math is plain calendar arithmetic (no timezone parsing); callers
 * feed the STORE's Pacific wall-clock date via lib/reports/timezone.
 */

import {
  EMPTY_CONTEXT,
  monthBeforeStartAndPastDue,
  waiverKey,
  weekBeforeStart,
  type ObligationContext,
  type Waiver,
} from "./obligation-waiver-core";
// R-3: ONE WA legal-holiday table for the whole system (pure; imports a type only).
import { dueDateForPeriod } from "./ccrs-deadline-core";
import { isWaLegalHoliday, waQuarterDueDate } from "@/lib/payroll/wa-quarterly-core";
import { form941DueDates } from "@/lib/payroll/form-941-core";
import { formatQuarter, holidaySet, onOrAfterBusinessDay, type QuarterRef } from "@/lib/payroll/payroll-deposit-schedule-core";

// ---------------------------------------------------------------------------
// Plain calendar dates
// ---------------------------------------------------------------------------
export type PlainDate = { y: number; m: number; d: number }; // m = 1..12

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday, for a plain calendar date. */
export function weekdayOf(date: PlainDate): number {
  return new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay();
}

export function addDays(date: PlainDate, days: number): PlainDate {
  const t = new Date(Date.UTC(date.y, date.m - 1, date.d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** Compare calendar dates: negative when a < b, 0 equal, positive when a > b. */
export function compareDates(a: PlainDate, b: PlainDate): number {
  return (a.y * 10000 + a.m * 100 + a.d) - (b.y * 10000 + b.m * 100 + b.d);
}

export function formatPlainDate(date: PlainDate): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.y}-${pad(date.m)}-${pad(date.d)}`;
}

// ---------------------------------------------------------------------------
// Task definitions
// ---------------------------------------------------------------------------
export type CalendarTaskId =
  | "liq1295"
  | "ccrs_weekly"
  | "cctv_retention"
  | "scale_calibration"
  | "badge_visitor_log"
  | "dor_excise"
  | PayrollReturnTaskId;

/** Returns filed once a quarter. */
export type QuarterlyReturnId = "form_941" | "wa_quarterly";
/** Returns filed once a year, for the calendar year that ended. */
export type YearlyReturnId = "form_940" | "form_w2" | "form_1099" | "form_1120s";
export type PayrollReturnTaskId = QuarterlyReturnId | YearlyReturnId;

export type CalendarTaskDef = {
  id: CalendarTaskId;
  label: string;
  description: string;
  authority: string;
  cadence: "monthly" | "weekly" | "quarterly" | "annual";
  /** The screen where the work is done. */
  href: string;
  hrefLabel: string;
};

export const CALENDAR_TASKS: readonly CalendarTaskDef[] = [
  {
    id: "liq1295",
    label: "LIQ-1295 monthly tax report",
    description:
      "File the LCB monthly tax report and remit the 37% excise for LAST month. Due the 20th; when the 20th is a weekend or legal holiday, the next business day.",
    authority: "RCW 69.50.535 / LCB reporting",
    cadence: "monthly",
    href: "/admin/compliance/taxes-owed",
    hrefLabel: "See the amount on Taxes Owed",
  },
  {
    id: "ccrs_weekly",
    label: "Weekly CCRS submission",
    description:
      "Upload the CCRS CSVs covering the most recent Sunday–Saturday reporting week.",
    authority: "WAC 314-55-083(4) traceability reporting",
    cadence: "weekly",
    href: "/admin/compliance/ccrs",
    hrefLabel: "Open the CCRS Command Center",
  },
  {
    id: "cctv_retention",
    label: "CCTV 45-day retention spot-check",
    description:
      "Pull up footage from 45 days ago on a few cameras to prove the recorder is keeping the full statutory window.",
    authority: "WAC 314-55-105 (surveillance retention)",
    cadence: "monthly",
    href: "/admin/registers/my-day",
    hrefLabel: "Open My Day",
  },
  {
    id: "scale_calibration",
    label: "Scale calibration / WSDA registration",
    description:
      "Have deli/inventory scales serviced-calibrated and the WSDA weighing-device registration renewed for the year.",
    authority: "RCW 19.94 (weights & measures)",
    cadence: "annual",
    href: "/admin/equipment",
    hrefLabel: "Open Equipment",
  },
  {
    id: "badge_visitor_log",
    label: "Employee badge & visitor-log check",
    description:
      "Verify every worker's LCB-compliant badge is current and the visitor log is complete for the month.",
    authority: "WAC 314-55-083(1)-(2)",
    cadence: "monthly",
    href: "/admin/staffing/employees",
    hrefLabel: "Open Employees",
  },
  {
    // R-3. Greenway files MONTHLY ("Filing Frequency: Monthly", DOR return
    // July 2026). Due the 25th of the next month; DOR moves a weekend/holiday
    // due date to the next business day. 9% penalty from the day after
    // (RCW 82.32.090(1)).
    id: "dor_excise",
    label: "DOR Combined Excise Tax Return",
    description:
      "File the Department of Revenue excise return (sales tax, B&O) for LAST month and pay it. Due the 25th; when the 25th is a weekend or legal holiday, the next business day.",
    authority: "RCW 82.32.045(1) / RCW 82.32.090(1) (9% late penalty)",
    cadence: "monthly",
    href: "/admin/books/wa-taxes",
    hrefLabel: "Open WA Taxes (DOR)",
  },
  {
    id: "form_941",
    label: "IRS Form 941 (quarterly payroll return)",
    description:
      "File the federal payroll return for LAST quarter and confirm every deposit for it was made. Due the last day of the month after the quarter; a weekend or holiday moves it to the next business day. If Sage or your accountant filed it, check the figures and mark it done.",
    authority: "26 CFR 31.6071(a)-1(a)(1) / IRC 6651 (late filing)",
    cadence: "quarterly",
    href: "/admin/books/form-941",
    hrefLabel: "Open Form 941",
  },
  {
    id: "wa_quarterly",
    label: "Washington quarterly payroll reports (3 filings)",
    description:
      "Three separate filings for LAST quarter: unemployment to ESD, Paid Leave and WA Cares to ESD, and workers' compensation to L&I. File and pay all three, then mark this done. If Sage filed them, check the figures and mark it done.",
    authority: "WAC 192-310-010 (ESD) / RCW 51.16.060 (L&I)",
    cadence: "quarterly",
    href: "/admin/books/wa-quarterly",
    hrefLabel: "Open WA Quarterly Returns",
  },
  {
    id: "form_940",
    label: "IRS Form 940 (yearly federal unemployment)",
    description:
      "File the federal unemployment return for LAST year. Pay Washington's fourth-quarter unemployment tax by this date too: paying it late costs part of the credit that cuts the federal rate from 6.0% to 0.6%.",
    authority: "26 CFR 31.6071(a)-1(c) / IRC 3302",
    cadence: "annual",
    href: "/admin/books/form-940",
    hrefLabel: "Open Form 940",
  },
  {
    id: "form_w2",
    label: "W-2s to staff, and W-2 / W-3 to Social Security",
    description:
      "Give every person paid LAST year their W-2, and file the W-2s with the W-3. Both are due the same day. An extension to file does not extend the date staff must have their copies.",
    authority: "IRC 6051(a) / IRC 6071(c)",
    cadence: "annual",
    href: "/admin/books/form-w2",
    hrefLabel: "Open Form W-2 & W-3",
  },
  {
    id: "form_1099",
    label: "1099s to contractors, attorneys and landlords",
    description:
      "Send a 1099-NEC to each contractor, accountant or attorney, and a 1099-MISC to a landlord, paid $2,000 or more LAST year by cash, check or bank transfer. Corporations are generally left out, except attorneys. Card payments are left out. The 1099-NEC goes to the IRS by this date as well. For 2026, take the totals from Sage's 1099 report.",
    authority: "IRC 6041 / 6041A / 6071(c); IRS Instructions for Forms 1099-MISC and 1099-NEC",
    cadence: "annual",
    href: "/admin/books/reports/vendor-1099",
    hrefLabel: "Open 1099 Vendor Totals",
  },
  {
    id: "form_1120s",
    label: "IRS Form 1120-S (S corporation return)",
    description:
      "Your accountant files the company's income tax return for LAST year and gives each owner a Schedule K-1. If it will not be ready, Form 7004 must be filed by this same date for a six-month extension.",
    authority: "IRC 6072(b) / IRC 6699 (late filing, per owner per month)",
    cadence: "annual",
    href: "/admin/books/financial-statements",
    hrefLabel: "Open Financial Statements",
  },
] as const;

// ---------------------------------------------------------------------------
// Current pending period per task
// ---------------------------------------------------------------------------
export type PendingPeriod = {
  /** Stable key marking the period done, e.g. "2026-01", "2026-W-2026-01-10", "2026". */
  periodKey: string;
  /** Human label, e.g. "January 2026", "Week of Jan 4–10". */
  periodLabel: string;
  dueDate: PlainDate;
};

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthKey(y: number, m: number): string {
  return `${y}-${String(m).padStart(2, "0")}`;
}

/**
 * The pending period + due date for a task as of `today` (Pacific calendar
 * date). Each task has exactly ONE pending period at a time — the most recent
 * one whose work can already be performed.
 */
export function pendingPeriodFor(id: CalendarTaskId, today: PlainDate): PendingPeriod {
  switch (id) {
    case "liq1295": {
      // Report for the PRIOR month, due the 20th of the current month (rolled).
      const py = today.m === 1 ? today.y - 1 : today.y;
      const pm = today.m === 1 ? 12 : today.m - 1;
      return {
        periodKey: monthKey(py, pm),
        periodLabel: `${MONTH_NAMES[pm - 1]} ${py}`,
        dueDate: parseIso(dueDateForPeriod({ year: py, month: pm })),
      };
    }
    case "ccrs_weekly": {
      // Most recently COMPLETED Sun–Sat week. VERIFIED (LCB CCRS FAQ, Task W):
      // weekly reporting is expected "no later than Sunday for the previous
      // week" — the day AFTER the week ends, NOT the end of the following week.
      const wd = weekdayOf(today); // 0 = Sunday
      const lastSaturday = addDays(today, -(wd + 1));
      const weekStart = addDays(lastSaturday, -6);
      return {
        periodKey: `W-${formatPlainDate(weekStart)}`,
        periodLabel: `Week ${formatPlainDate(weekStart)} – ${formatPlainDate(lastSaturday)}`,
        dueDate: addDays(lastSaturday, 1),
      };
    }
    case "cctv_retention":
    case "badge_visitor_log": {
      // Current month, due by month-end.
      return {
        periodKey: monthKey(today.y, today.m),
        periodLabel: `${MONTH_NAMES[today.m - 1]} ${today.y}`,
        dueDate: { y: today.y, m: today.m, d: daysInMonth(today.y, today.m) },
      };
    }
    case "dor_excise": {
      // Return for the PRIOR month, due the 25th of this month (rolled).
      const py = today.m === 1 ? today.y - 1 : today.y;
      const pm = today.m === 1 ? 12 : today.m - 1;
      return dorPeriod(py, pm);
    }
    case "scale_calibration": {
      // Current calendar year, due by Dec 31.
      return {
        periodKey: String(today.y),
        periodLabel: `Calendar year ${today.y}`,
        dueDate: { y: today.y, m: 12, d: 31 },
      };
    }
    case "form_941":
    case "wa_quarterly":
      return quarterlyReturnPeriod(id, lastEndedQuarter(today));
    case "form_940":
    case "form_w2":
    case "form_1099":
    case "form_1120s":
      return yearlyReturnPeriod(id, today.y - 1);
  }
}

// ---------------------------------------------------------------------------
// Payroll and year-end returns
// ---------------------------------------------------------------------------
const QUARTERLY_RETURNS: readonly CalendarTaskId[] = ["form_941", "wa_quarterly"];
const YEARLY_RETURNS: readonly CalendarTaskId[] = ["form_940", "form_w2", "form_1099", "form_1120s"];

export function isQuarterlyReturn(id: CalendarTaskId): id is QuarterlyReturnId {
  return QUARTERLY_RETURNS.includes(id);
}
export function isYearlyReturn(id: CalendarTaskId): id is YearlyReturnId {
  return YEARLY_RETURNS.includes(id);
}

function lastEndedQuarter(today: PlainDate): QuarterRef {
  const q = Math.ceil(today.m / 3);
  return q === 1 ? { year: today.y - 1, quarter: 4 } : { year: today.y, quarter: (q - 1) as QuarterRef["quarter"] };
}

/** One quarter of a quarterly return. The due date is the form engine's own. */
export function quarterlyReturnPeriod(id: QuarterlyReturnId, q: QuarterRef): PendingPeriod {
  return {
    periodKey: `${q.year}-Q${q.quarter}`,
    periodLabel: formatQuarter(q),
    dueDate: parseIso(id === "form_941" ? form941DueDates(q).ordinary : waQuarterDueDate(q).dueDate),
  };
}

/**
 * One year of a yearly return. January 31 for the 940, W-2 and 1099-NEC, and
 * March 15 for the 1120-S; IRC 7503 moves either off a weekend or holiday.
 */
export function yearlyReturnPeriod(id: YearlyReturnId, year: number): PendingPeriod {
  const named = id === "form_1120s" ? `${year + 1}-03-15` : `${year + 1}-01-31`;
  return {
    periodKey: String(year),
    periodLabel: `Tax year ${year}`,
    dueDate: parseIso(onOrAfterBusinessDay(named, holidaySet(year + 1))),
  };
}

/** The last calendar day a quarterly or yearly return covers. */
function returnPeriodEnd(id: PayrollReturnTaskId, period: PendingPeriod): string {
  const y = period.periodKey.slice(0, 4);
  if (isYearlyReturn(id)) return `${y}-12-31`;
  const m = Number(period.periodKey.slice(6)) * 3;
  return formatPlainDate({ y: Number(y), m, d: daysInMonth(Number(y), m) });
}

/** The first day the task's NEXT period can be worked on (when pendingPeriodFor rolls over). */
export function nextRollover(id: CalendarTaskId, today: PlainDate): PlainDate {
  if (id === "ccrs_weekly") return addDays(today, 7 - weekdayOf(today));
  if (id === "scale_calibration" || isYearlyReturn(id)) return { y: today.y + 1, m: 1, d: 1 };
  const step = isQuarterlyReturn(id) ? Math.ceil(today.m / 3) * 3 + 1 : today.m + 1;
  return step > 12 ? { y: today.y + 1, m: 1, d: 1 } : { y: today.y, m: step, d: 1 };
}

// ---------------------------------------------------------------------------
// R-3: DOR Combined Excise Tax Return due date
// ---------------------------------------------------------------------------
export type DorExciseDue = {
  /** The 25th of the month after the return month (YYYY-MM-DD). */
  namedDate: string;
  /** The last day to file without penalty: the named date, rolled forward
   *  over Saturdays, Sundays and WA legal holidays. */
  dueDate: string;
  /** Why the date moved (the FIRST reason it could not stay put). */
  shiftedBy: "none" | "weekend" | "holiday";
};

/**
 * The due date of the DOR return for `month` of `year` (month = the month the
 * sales happened, 1..12). RCW 82.32.045(1): due "within 25 days after the end
 * of the month"; DOR: "If the due date falls on a weekend or legal holiday,
 * the due date is extended to the next business day." Pinned against DOR's
 * published 2026 table for every month (tests/compliance/r3-...).
 */
export function dorExciseDueDate(year: number, month: number): DorExciseDue {
  if (!Number.isInteger(year) || year < 2000 || year > 2200) {
    throw new Error(`DOR return year must be a whole year, got ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`DOR return month must be 1-12, got ${month}`);
  }
  const named: PlainDate = month === 12 ? { y: year + 1, m: 1, d: 25 } : { y: year, m: month + 1, d: 25 };
  let due = named;
  let shiftedBy: DorExciseDue["shiftedBy"] = "none";
  for (let i = 0; i < 10; i++) {
    const wd = weekdayOf(due);
    const weekend = wd === 0 || wd === 6;
    const holiday = !weekend && isWaLegalHoliday(formatPlainDate(due));
    if (!weekend && !holiday) break;
    if (shiftedBy === "none") shiftedBy = weekend ? "weekend" : "holiday";
    due = addDays(due, 1);
  }
  return { namedDate: formatPlainDate(named), dueDate: formatPlainDate(due), shiftedBy };
}

function parseIso(iso: string): PlainDate {
  return { y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)) };
}

function dorPeriod(y: number, m: number): PendingPeriod {
  return {
    periodKey: monthKey(y, m),
    periodLabel: `${MONTH_NAMES[m - 1]} ${y}`,
    dueDate: parseIso(dorExciseDueDate(y, m).dueDate),
  };
}

// ---------------------------------------------------------------------------
// Status evaluation
// ---------------------------------------------------------------------------
export type DoneRecord = { doneAt: string; byEmail: string | null };
/** taskId -> periodKey -> record. */
export type DoneMap = Partial<Record<CalendarTaskId, Record<string, DoneRecord>>>;

/**
 * S-12d adds two quiet statuses for the two State-reporting tasks
 * (liq1295, ccrs_weekly), from the shared ObligationContext. The payroll and
 * year-end returns use before_start only; they can never be dismissed:
 *  - before_start: the period is before the first day of sales (weekly: the
 *    week ended before it; monthly: the month ended before it AND its due
 *    date has passed, so a real upcoming deadline is still shown as due);
 *  - dismissed: checked off on the CCRS page with a written reason.
 * Neither counts as overdue. Precedence: done > before_start > dismissed.
 */
export type CalendarEntryStatus = "done" | "due" | "overdue" | "before_start" | "dismissed";

export type CalendarEntry = {
  task: CalendarTaskDef;
  period: PendingPeriod;
  status: CalendarEntryStatus;
  /** Days until the due date (negative when overdue). */
  daysUntilDue: number;
  done: DoneRecord | null;
  /** S-12d: the written reason when status is "dismissed". */
  waiver?: Waiver | null;
};

function daysBetween(a: PlainDate, b: PlainDate): number {
  const ms =
    Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d);
  return Math.round(ms / 86_400_000);
}

/** Evaluate every task's current pending period against the done map. */
export function evaluateCalendar(
  today: PlainDate,
  doneMap: DoneMap,
  ctx: ObligationContext = EMPTY_CONTEXT,
): CalendarEntry[] {
  return CALENDAR_TASKS.map((task) => {
    const period = pendingPeriodFor(task.id, today);
    const done = doneMap[task.id]?.[period.periodKey] ?? null;
    const daysUntilDue = daysBetween(today, period.dueDate);
    let status: CalendarEntryStatus = done ? "done" : daysUntilDue < 0 ? "overdue" : "due";
    let waiver: Waiver | null = null;
    if (!done && (task.id === "liq1295" || task.id === "ccrs_weekly")) {
      const todayIso = formatPlainDate(today);
      const dueIso = formatPlainDate(period.dueDate);
      let beforeStart = false;
      if (task.id === "ccrs_weekly") {
        // the pending week always ended yesterday-or-earlier (its Saturday)
        beforeStart = weekBeforeStart(formatPlainDate(addDays(period.dueDate, -1)), ctx.startDate);
      } else {
        const [y, m] = period.periodKey.split("-").map(Number);
        beforeStart = monthBeforeStartAndPastDue(y, m, dueIso, todayIso, ctx.startDate);
      }
      // the pending period has always ended (prior month / last full week)
      const w = ctx.waivers.get(waiverKey(task.id, period.periodKey)) ?? null;
      if (beforeStart) status = "before_start";
      else if (w) {
        status = "dismissed";
        waiver = w;
      }
    } else if (status === "overdue" && (isQuarterlyReturn(task.id) || isYearlyReturn(task.id))) {
      // A return for a quarter or year that ended before this system went live
      // was filed from the old books; it is not work waiting here.
      if (ctx.startDate !== null && returnPeriodEnd(task.id, period) < ctx.startDate) status = "before_start";
    }
    return { task, period, status, daysUntilDue, done, waiver };
  });
}

/** Count of overdue entries — the dashboard nag number. */
export function overdueCount(entries: CalendarEntry[]): number {
  return entries.filter((e) => e.status === "overdue").length;
}

/** Normalize an unknown JSON payload into a DoneMap (drops junk safely). */
export function normalizeDoneMap(raw: unknown): DoneMap {
  const out: DoneMap = {};
  if (!raw || typeof raw !== "object") return out;
  const ids = new Set<string>(CALENDAR_TASKS.map((t) => t.id));
  for (const [taskId, periods] of Object.entries(raw as Record<string, unknown>)) {
    if (!ids.has(taskId) || !periods || typeof periods !== "object") continue;
    const clean: Record<string, DoneRecord> = {};
    for (const [key, rec] of Object.entries(periods as Record<string, unknown>)) {
      if (!rec || typeof rec !== "object") continue;
      const r = rec as Record<string, unknown>;
      if (typeof r.doneAt !== "string") continue;
      clean[key] = {
        doneAt: r.doneAt,
        byEmail: typeof r.byEmail === "string" ? r.byEmail : null,
      };
    }
    if (Object.keys(clean).length > 0) out[taskId as CalendarTaskId] = clean;
  }
  return out;
}

// ---------------------------------------------------------------------------
// R-3: DOR excise reminders (pure; the reminder engine sends and dedupes)
// ---------------------------------------------------------------------------
export type DorExciseReminder = {
  stage: "dor_due_soon" | "dor_due_today" | "dor_overdue_daily";
  dedupeKey: string;
  subject: string;
  body: string;
  urgency: "warning" | "critical";
  linkPath: string;
};

/** Days before the due day the "due soon" note may go out (one per period). */
export const DOR_DUE_SOON_DAYS = 5;

/**
 * Reminders for the DOR return. Looks at the pending period (last month) and
 * the month before it, so a return that was never marked filed keeps nagging
 * after the month turns. Nothing for a period marked done on the calendar.
 * Oldest first.
 */
export function planDorExciseReminders(today: PlainDate, done: DoneMap): DorExciseReminder[] {
  const out: DorExciseReminder[] = [];
  const todayIso = formatPlainDate(today);
  const py = today.m === 1 ? today.y - 1 : today.y;
  const pm = today.m === 1 ? 12 : today.m - 1;
  const ppy = pm === 1 ? py - 1 : py;
  const ppm = pm === 1 ? 12 : pm - 1;
  for (const [y, m] of [[ppy, ppm], [py, pm]] as const) {
    const period = dorPeriod(y, m);
    if (done.dor_excise?.[period.periodKey]) continue;
    const dueIso = formatPlainDate(period.dueDate);
    const days = daysBetween(today, period.dueDate);
    const label = period.periodLabel;
    const linkPath = "/admin/compliance/calendar";
    if (days > DOR_DUE_SOON_DAYS) continue;
    if (days >= 1) {
      out.push({
        stage: "dor_due_soon",
        dedupeKey: `dor_due_soon:${period.periodKey}`,
        subject: `DOR excise return for ${label} is due ${dueIso}`,
        body: `The Department of Revenue Combined Excise Tax Return for ${label} is due ${dueIso} (${days} day${days === 1 ? "" : "s"} from today). File and pay it in My DOR, then mark it done on the compliance calendar. A late return costs a 9% penalty (RCW 82.32.090(1)).`,
        urgency: "warning",
        linkPath,
      });
    } else if (days === 0) {
      out.push({
        stage: "dor_due_today",
        dedupeKey: `dor_due_today:${period.periodKey}`,
        subject: `DOR excise return for ${label} is due TODAY (${dueIso})`,
        body: `Today is the last day to file and pay the DOR Combined Excise Tax Return for ${label} without a penalty. Starting tomorrow DOR adds 9% of the tax (RCW 82.32.090(1)). After filing, mark it done on the compliance calendar.`,
        urgency: "critical",
        linkPath,
      });
    } else {
      out.push({
        stage: "dor_overdue_daily",
        dedupeKey: `dor_overdue_daily:${period.periodKey}:${todayIso}`,
        subject: `OVERDUE: DOR excise return for ${label} (was due ${dueIso})`,
        body: `The DOR Combined Excise Tax Return for ${label} was due ${dueIso} and is not marked filed. DOR's late penalty is 9% of the tax, rising to 19% if still unpaid after the last day of the following month and 29% after the second month (RCW 82.32.090(1)). File and pay it in My DOR now, then mark it done on the compliance calendar. If it was already filed, just mark it done.`,
        urgency: "critical",
        linkPath,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Payroll and year-end return reminders (pure; the reminder engine sends them)
// ---------------------------------------------------------------------------
export type ReturnReminder = Omit<DorExciseReminder, "stage"> & {
  stage: "return_due_soon" | "return_last_days" | "return_due_today" | "return_overdue_daily";
};

/** First note this many days ahead; a return takes longer to prepare than a payment. */
export const RETURN_DUE_SOON_DAYS = 14;
/** Second note, close enough that it has to be done now. */
export const RETURN_LAST_DAYS = 3;

/**
 * Reminders for Form 941, the Washington quarterly reports, 940, W-2, 1099 and
 * 1120-S. Looks at the pending period only: the period before it is a quarter or
 * a year old and stays on the calendar's missed list. Nothing for a period that
 * is marked done or that ended before the system went live.
 */
export function planReturnReminders(today: PlainDate, done: DoneMap, ctx: ObligationContext = EMPTY_CONTEXT): ReturnReminder[] {
  const out: ReturnReminder[] = [];
  for (const e of evaluateCalendar(today, done, ctx)) {
    if (!isQuarterlyReturn(e.task.id) && !isYearlyReturn(e.task.id)) continue;
    if (e.status !== "due" && e.status !== "overdue") continue;
    const days = e.daysUntilDue;
    if (days > RETURN_DUE_SOON_DAYS) continue;
    const due = formatPlainDate(e.period.dueDate);
    const key = `${e.task.id}:${e.period.periodKey}`;
    const name = `${e.task.label}, ${e.period.periodLabel}`;
    const tail = `${e.task.description} Then mark it done on the compliance calendar.`;
    const base = { linkPath: "/admin/compliance/calendar" };
    if (days < 0) {
      out.push({ ...base, stage: "return_overdue_daily", dedupeKey: `return_overdue_daily:${key}:${formatPlainDate(today)}`, urgency: "critical",
        subject: `OVERDUE: ${name} (was due ${due})`,
        body: `This was due ${due} and is not marked done. If it was already filed, just mark it done. Otherwise file it now: penalties grow with time. ${tail}` });
    } else if (days === 0) {
      out.push({ ...base, stage: "return_due_today", dedupeKey: `return_due_today:${key}`, urgency: "critical",
        subject: `DUE TODAY: ${name}`, body: `Today (${due}) is the last day to file this on time. ${tail}` });
    } else {
      const last = days <= RETURN_LAST_DAYS;
      out.push({ ...base, stage: last ? "return_last_days" : "return_due_soon", dedupeKey: `${last ? "return_last_days" : "return_due_soon"}:${key}`, urgency: "warning",
        subject: `${name} is due ${due}`, body: `Due ${due}, ${days} day${days === 1 ? "" : "s"} from today. ${tail}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// What is coming up (the Accounting home page)
// ---------------------------------------------------------------------------
export type UpcomingDeadline = { task: CalendarTaskDef; period: PendingPeriod; daysUntilDue: number; overdue: boolean };

/**
 * Every unfinished deadline due within `horizonDays`, soonest first, including
 * the next period of each task before its work can start, so a January return
 * is visible in December.
 */
export function upcomingDeadlines(today: PlainDate, done: DoneMap, horizonDays: number, ctx: ObligationContext = EMPTY_CONTEXT): UpcomingDeadline[] {
  const out: UpcomingDeadline[] = [];
  for (const e of evaluateCalendar(today, done, ctx)) {
    if (e.status === "due" || e.status === "overdue") {
      if (e.daysUntilDue <= horizonDays) out.push({ task: e.task, period: e.period, daysUntilDue: e.daysUntilDue, overdue: e.status === "overdue" });
    }
    const next = pendingPeriodFor(e.task.id, nextRollover(e.task.id, today));
    const days = daysBetween(today, next.dueDate);
    if (days <= horizonDays && !done[e.task.id]?.[next.periodKey]) out.push({ task: e.task, period: next, daysUntilDue: days, overdue: false });
  }
  return out.sort((a, b) => a.daysUntilDue - b.daysUntilDue || (a.task.id < b.task.id ? -1 : 1));
}
