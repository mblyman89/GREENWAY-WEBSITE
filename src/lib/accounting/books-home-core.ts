/**
 * src/lib/accounting/books-home-core.ts   (CLEAN-POLISH-1)
 *
 * PURE. The Accounting home page: one list of what must be paid or filed and by
 * when, the next paydays, and the order the work is done in.
 *
 * Owner, verbatim (2026-12-24): "Ease of use is big important. I need a user
 * friendly and well organized process and work flow. It should all work and
 * flow naturally, so I can work through all tasks."
 *
 * It decides nothing of its own. Due dates come from the compliance calendar
 * and the payroll payment engine, amounts from Taxes Owed and the posted pay
 * runs. This file only joins them, drops repeats and sorts.
 */
import type { CalendarTaskId, MissedLike, UpcomingLike } from "./books-home-types";

export type { MissedLike, UpcomingLike } from "./books-home-types";

/** How far ahead the home page looks. Long enough to see the January returns in December. */
export const HOME_HORIZON_DAYS = 45;

/** The calendar tasks that are tax returns. The rest (CCRS weeks, cameras, scales, badges) are counted, not listed. */
export const TAX_TASK_IDS: ReadonlySet<CalendarTaskId> = new Set<CalendarTaskId>([
  "liq1295", "dor_excise", "form_941", "wa_quarterly", "form_940", "form_w2", "form_1099", "form_1120s",
]);

export type DueItem = {
  readonly key: string;
  readonly title: string;
  readonly forWhat: string;
  readonly dueDate: string;
  /** Negative when late. */
  readonly daysUntilDue: number;
  /** Null when this system has no figure for it. Never shown as zero. */
  readonly amountCents: number | null;
  readonly amountNote: string | null;
  readonly how: string;
  readonly href: string;
  readonly hrefLabel: string;
  /** True for a return the owner ticks off on the calendar himself. */
  readonly signOff: boolean;
};

export type PayrollDue = {
  readonly id: string;
  readonly label: string;
  readonly forWhat: string;
  readonly dueDate: string;
  readonly remainingCents: number;
  readonly how: string;
};

/** Amounts from Taxes Owed, by month ("2026-11"). */
export type MonthTaxes = { readonly month: string; readonly exciseCents: number; readonly salesTaxCents: number };

const iso = (d: { y: number; m: number; d: number }) =>
  `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;

const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000;

function amountFor(id: CalendarTaskId, periodKey: string, taxes: readonly MonthTaxes[] | null): { cents: number | null; note: string | null } {
  if (id !== "liq1295" && id !== "dor_excise") return { cents: null, note: null };
  const m = taxes?.find((t) => t.month === periodKey);
  if (!m) return { cents: null, note: "The amount is on the Taxes Owed screen." };
  return id === "liq1295"
    ? { cents: m.exciseCents, note: "Cannabis excise the register collected." }
    : { cents: m.salesTaxCents, note: "Sales tax only. The return adds B&O tax on top." };
}

/** Everything to pay or file, late first, each thing once. */
export function buildDueList(input: {
  today: string;
  upcoming: readonly UpcomingLike[];
  missed: readonly MissedLike[];
  taxes: readonly MonthTaxes[] | null;
  payroll: readonly PayrollDue[];
}): DueItem[] {
  const out = new Map<string, DueItem>();
  for (const e of [...input.upcoming, ...input.missed]) {
    if (!TAX_TASK_IDS.has(e.task.id)) continue;
    const key = `${e.task.id}:${e.period.periodKey}`;
    if (out.has(key)) continue;
    const dueDate = iso(e.period.dueDate);
    const a = amountFor(e.task.id, e.period.periodKey, input.taxes);
    out.set(key, {
      key, title: e.task.label, forWhat: e.period.periodLabel, dueDate,
      daysUntilDue: dayNumber(dueDate) - dayNumber(input.today),
      amountCents: a.cents, amountNote: a.note, how: e.task.description, href: e.task.href, hrefLabel: e.task.hrefLabel, signOff: true,
    });
  }
  for (const p of input.payroll) {
    const daysUntilDue = dayNumber(p.dueDate) - dayNumber(input.today);
    if (daysUntilDue > HOME_HORIZON_DAYS) continue;
    out.set(`pay:${p.id}`, {
      key: `pay:${p.id}`, title: p.label, forWhat: p.forWhat, dueDate: p.dueDate, daysUntilDue,
      amountCents: p.remainingCents, amountNote: null, how: p.how,
      href: "/admin/books/payroll-payments", hrefLabel: "Open Payroll Payments", signOff: false,
    });
  }
  return [...out.values()].sort((a, b) => a.daysUntilDue - b.daysUntilDue || (a.key < b.key ? -1 : 1));
}

/** The other calendar jobs that are late, as one number with a link. */
export function otherLateCount(upcoming: readonly UpcomingLike[], missed: readonly MissedLike[]): number {
  const keys = new Set<string>();
  for (const e of upcoming) if (e.overdue && !TAX_TASK_IDS.has(e.task.id)) keys.add(`${e.task.id}:${e.period.periodKey}`);
  for (const e of missed) if (!TAX_TASK_IDS.has(e.task.id)) keys.add(`${e.task.id}:${e.period.periodKey}`);
  return keys.size;
}

export function dueWords(days: number): string {
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} late`;
  if (days === 0) return "due today";
  return days === 1 ? "due tomorrow" : `in ${days} days`;
}

export type RoutineStep = { readonly do: string; readonly why: string; readonly href: string; readonly label: string };
export type Routine = { readonly id: string; readonly when: string; readonly intro: string; readonly steps: readonly RoutineStep[] };

/**
 * The order of the work. Every step that writes a draft comes before the step
 * that approves drafts, matching comes after approving, and closing is last,
 * the same dependency order as the Books Health walk-through.
 */
export const ROUTINES: readonly Routine[] = [
  {
    id: "day", when: "Every day or two", intro: "Sales, till closes and deliveries write their own drafts. You check and approve them.",
    steps: [
      { do: "Reconcile yesterday's drawers", why: "A drawer that is not reconciled sends no cash to the books.", href: "/admin/registers/history", label: "Till history" },
      { do: "Clear anything the books refused", why: "A refused sale is missing from income and from the tax figures in the books.", href: "/admin/books/unbooked-sales", label: "Sales Not in the Books" },
      { do: "Approve the drafts", why: "A draft counts in no report until you approve it.", href: "/admin/books/drafts", label: "Waiting to Post" },
      { do: "Match the bank", why: "A bank line can only match an approved entry, so this comes after approving.", href: "/admin/books/bank", label: "Bank & Reconcile" },
    ],
  },
  {
    id: "payday", when: "Each payday (from January 8, 2027)", intro: "In January, February and March, run the same payday in Sage too and compare.",
    steps: [
      { do: "Check the hours and overtime", why: "The pay run uses these hours.", href: "/admin/books/timesheets", label: "Timesheets & Overtime" },
      { do: "Decide sick leave requests", why: "Approved leave is paid on this run.", href: "/admin/books/leave", label: "Sick Leave Approvals" },
      { do: "Work out the pay run, check it, then post it", why: "It refuses, and says why, if a rate or a W-4 is missing.", href: "/admin/books/pay-run", label: "Pay Run" },
      { do: "Approve the payroll drafts", why: "The taxes you owe come from the approved run.", href: "/admin/books/drafts", label: "Waiting to Post" },
      { do: "Pay your staff and the IRS deposit, then record each bank line", why: "For a Friday payday the IRS deposit is due the next Wednesday. Late costs 2% after one day.", href: "/admin/books/payroll-payments", label: "Payroll Payments" },
    ],
  },
  {
    id: "month", when: "Each month", intro: "Taxes for the month before, then close it. Closing is last because a closed month refuses new entries.",
    steps: [
      { do: "Pay the LCB excise and send the LIQ-1295", why: "Due the 20th. Late costs 2% a month.", href: "/admin/compliance/taxes-owed", label: "Taxes Owed" },
      { do: "Work out B&O tax, then file and pay the state return", why: "Due the 25th. Late costs at least 9%.", href: "/admin/books/wa-taxes", label: "WA Taxes (DOR)" },
      { do: "Mark both returns done", why: "The reminders repeat every day until you do.", href: "/admin/compliance/calendar", label: "Compliance Calendar" },
      { do: "Make this month's repeating entries", why: "Rent, insurance and anything else you set to repeat waits here for one press.", href: "/admin/books/journal?tab=repeat", label: "General Journal, Repeating" },
      { do: "Record loan payments", why: "Only the interest is a cost. The rest pays down the loan.", href: "/admin/books/loans", label: "Loans \u2192 Books" },
      { do: "Record depreciation", why: "It spreads the cost of equipment over its life.", href: "/admin/books/fixed-assets", label: "Fixed Assets" },
      { do: "Reconcile the bank to the statement", why: "It proves the books and the bank agree.", href: "/admin/books/bank", label: "Bank & Reconcile" },
      { do: "Read the statements", why: "Look for a number that makes no sense before you lock the month.", href: "/admin/books/financial-statements", label: "Financial Statements" },
      { do: "Close the month", why: "Nobody can change it by accident afterwards.", href: "/admin/books/periods", label: "Periods & Reversals" },
    ],
  },
  {
    id: "quarter", when: "Each quarter", intro: "Due the last day of April, July, October and January. The screens prepare the figures. You file them on the agency's own website.",
    steps: [
      { do: "File Form 941", why: "It totals every payday in the quarter and the deposits you made.", href: "/admin/books/form-941", label: "Form 941 (Quarterly)" },
      { do: "File the three Washington payroll reports", why: "Unemployment, Paid Leave with WA Cares, and L&I are three separate filings.", href: "/admin/books/wa-quarterly", label: "WA Quarterly Returns" },
      { do: "Pay the state amounts and record each bank line", why: "Paying unemployment late also costs part of the federal credit.", href: "/admin/books/payroll-payments", label: "Payroll Payments" },
    ],
  },
  {
    id: "year", when: "Each year", intro: "Mostly January. Sage makes the 2026 forms, because Sage ran 2026 payroll. This system makes them from 2027 on.",
    steps: [
      { do: "Count all the inventory at year end", why: "The count sets cost of goods sold, your one big deduction under 280E.", href: "/admin/inventory/audits", label: "Inventory Auditing" },
      { do: "Enter the new payroll rates", why: "ESD and L&I mail new rates each December. Payroll refuses to run without them.", href: "/admin/books/payroll-rates", label: "Payroll Rates" },
      { do: "Give staff their W-2s and send them to Social Security", why: "Due January 31, or the next business day.", href: "/admin/books/form-w2", label: "Form W-2 & W-3 (Annual)" },
      { do: "File Form 940", why: "Due the same day as the W-2s.", href: "/admin/books/form-940", label: "Form 940 (Annual FUTA)" },
      { do: "Send 1099s to contractors, attorneys and your landlord", why: "Due January 31, or the next business day. This report adds up what each one was paid. For 2026 use Sage's 1099 report.", href: "/admin/books/reports/vendor-1099", label: "1099 Vendor Totals" },
      { do: "Send the year's books to your CPA for the 1120-S", why: "Due March 15, or the next business day.", href: "/admin/books/financial-statements", label: "Financial Statements" },
    ],
  },
];

export function __runBooksHomeCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else { failed += 1; console.error(`books-home-core FAILED: ${name}`); }
  };
  const task = (id: CalendarTaskId) => ({ id, label: id, description: "do it", href: "/x", hrefLabel: "Open" });
  const per = (periodKey: string, y: number, m: number, d: number) => ({ periodKey, periodLabel: periodKey, dueDate: { y, m, d } });
  const nov = { task: task("liq1295"), period: per("2026-11", 2026, 12, 21) };
  const dor = { task: task("dor_excise"), period: per("2026-11", 2026, 12, 28) };
  const cctv = { task: task("cctv_retention"), period: per("2026-12", 2026, 12, 31) };
  const list = buildDueList({
    today: "2026-12-26",
    upcoming: [{ ...dor, overdue: false }, { ...nov, overdue: true }, { ...cctv, overdue: true }],
    missed: [nov, cctv],
    taxes: [{ month: "2026-11", exciseCents: 100, salesTaxCents: 200 }],
    payroll: [
      { id: "a", label: "941", forWhat: "x", dueDate: "2027-01-13", remainingCents: 5, how: "" },
      { id: "far", label: "941", forWhat: "x", dueDate: "2027-04-30", remainingCents: 5, how: "" },
    ],
  });
  ok("late first, then soonest", list.map((i) => i.key).join() === "liq1295:2026-11,dor_excise:2026-11,pay:a");
  ok("a late return in both lists appears once", list.filter((i) => i.key === "liq1295:2026-11").length === 1);
  ok("days late", list[0].daysUntilDue === -5 && dueWords(-5) === "5 days late" && dueWords(-1) === "1 day late");
  ok("excise for the LIQ, sales tax for the DOR", list[0].amountCents === 100 && list[1].amountCents === 200);
  ok("other late jobs are counted once each", otherLateCount([{ ...cctv, overdue: true }], [cctv]) === 1);
  const noTax = buildDueList({ today: "2026-12-26", upcoming: [{ ...nov, overdue: true }], missed: [], taxes: null, payroll: [] });
  ok("an unread amount is null, never zero", noTax[0].amountCents === null && noTax[0].amountNote !== null);
  const at = (id: string, label: string) => ROUTINES.find((r) => r.id === id)!.steps.findIndex((s) => s.label === label);
  ok("approve before matching", at("day", "Waiting to Post") < at("day", "Bank & Reconcile"));
  ok("closing the month is last", at("month", "Periods & Reversals") === ROUTINES.find((r) => r.id === "month")!.steps.length - 1);
  ok("the pay run is approved before the taxes are paid", at("payday", "Waiting to Post") < at("payday", "Payroll Payments"));
  return { passed, failed };
}
