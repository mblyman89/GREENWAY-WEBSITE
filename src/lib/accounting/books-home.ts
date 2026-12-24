import "server-only";

/**
 * src/lib/accounting/books-home.ts   (CLEAN-POLISH-1)
 *
 * What the Accounting home page shows, read from the stores that already own
 * each fact. Read-only. Each read fails on its own: one that cannot be read is
 * named on the page and never shown as "nothing due".
 */
import { loadPaySchedule } from "@/lib/payroll/pay-schedule-store";
import { planPeriods } from "@/lib/payroll/pay-schedule-core";
import { KIND_SPEC, PAYROLL_STARTS, openObligations } from "@/lib/payroll/payroll-payment-core";
import { loadPayrollOwing } from "@/lib/payroll/payroll-payment-store";
import { getMissedCalendarPeriods, getUpcomingDeadlines } from "@/lib/compliance/compliance-calendar-store";
import { taxesOwed } from "@/lib/compliance/ccrs-completeness-store";
import { pacificToday } from "@/lib/reports/timezone";

import { getBooksHealth } from "./books-health";
import { buildWalkthrough, type Walkthrough } from "./books-health-core";
import { HOME_HORIZON_DAYS, buildDueList, otherLateCount, type DueItem, type MonthTaxes, type PayrollDue } from "./books-home-core";

export type NextPayday = { readonly payDate: string; readonly startDate: string; readonly endDate: string };

export type BooksHome = {
  readonly today: string;
  /** Null when the health checks could not run. */
  readonly walk: Walkthrough | null;
  readonly due: readonly DueItem[];
  readonly otherLate: number;
  readonly paydays: readonly NextPayday[];
  /** What could not be read, in plain words. */
  readonly unread: readonly string[];
};

async function attempt<T>(what: string, unread: string[], read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    unread.push(`${what} (${e instanceof Error ? e.message : "unknown error"})`);
    return null;
  }
}

async function readMonthTaxes(): Promise<MonthTaxes[]> {
  const { cards, errors } = await taxesOwed(3);
  if (errors.length > 0) throw new Error(errors.join("; "));
  return cards.map((c) => ({ month: c.month, exciseCents: c.input.exciseTaxMinor, salesTaxCents: c.input.salesTaxMinor }));
}

async function readPayrollDue(today: string): Promise<PayrollDue[]> {
  const read = await loadPayrollOwing(today);
  if (!read.ok) throw new Error(read.error);
  const open = openObligations(read.value.obligations);
  return [...open.late, ...open.due].map((o) => ({
    id: o.id, label: KIND_SPEC[o.kind].label, forWhat: o.forWhat, dueDate: o.dueDate, remainingCents: o.remainingCents, how: KIND_SPEC[o.kind].how,
  }));
}

/** The next paydays this system runs, from the saved pay schedule. Empty when no schedule is saved. */
export async function readNextPaydays(today: string, count: number): Promise<NextPayday[]> {
  const schedule = await loadPaySchedule();
  if (!schedule) return [];
  const from = today > PAYROLL_STARTS ? today : PAYROLL_STARTS;
  const to = new Date(Date.parse(`${from}T00:00:00Z`) + (count + 1) * 14 * 86_400_000).toISOString().slice(0, 10);
  return planPeriods(schedule, from, to)
    .filter((p) => p.payDate >= from)
    .slice(0, count)
    .map((p) => ({ payDate: p.payDate, startDate: p.startDate, endDate: p.endDate }));
}

export async function getBooksHome(): Promise<BooksHome> {
  const today = pacificToday();
  const unread: string[] = [];
  const [walk, upcoming, missed, taxes, payroll, paydays] = await Promise.all([
    attempt("the health checks", unread, async () => buildWalkthrough(await getBooksHealth(), today)),
    attempt("the compliance calendar", unread, () => getUpcomingDeadlines(HOME_HORIZON_DAYS)),
    attempt("returns missed earlier", unread, () => getMissedCalendarPeriods()),
    attempt("this month's tax amounts", unread, readMonthTaxes),
    attempt("payroll taxes owed", unread, () => readPayrollDue(today)),
    attempt("the pay schedule", unread, () => readNextPaydays(today, 3)),
  ]);
  return {
    today,
    walk,
    due: buildDueList({ today, upcoming: upcoming ?? [], missed: missed?.missed ?? [], taxes, payroll: payroll ?? [] }),
    otherLate: otherLateCount(upcoming ?? [], missed?.missed ?? []),
    paydays: paydays ?? [],
    unread,
  };
}
