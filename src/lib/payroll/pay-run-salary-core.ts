/**
 * src/lib/payroll/pay-run-salary-core.ts   (GW-081)
 *
 * WHAT A SALARIED PERSON IS PAID ON ONE PAYDAY.
 *
 * What was wrong: the pay run took every person's gross from the time clock. A
 * salaried person has no punches, so their gross came out as $0.00 and the
 * screen showed a clean, ready, zero check. Nobody was told.
 *
 * The owner's own pay is the hard case (verbatim):
 *   "I pay myself once at the end of the year"
 * so his salary is due on ONE payday, the last one of the calendar year. Every
 * other payday shows $0.00 WITH a note saying why, never silently.
 *
 * The split of a yearly salary into checks is NOT done here. It already exists
 * and is tested: salaryGrossForPeriodCents (payroll-onboarding-core). This file
 * only decides which payday of the year this is.
 *
 * PURE. No database, no clock.
 */
import {
  salaryGrossForPeriodCents,
} from "@/lib/payroll/payroll-onboarding-core";
import { PAY_PERIODS_PER_YEAR, type PayFrequency } from "@/lib/payroll/payroll-w4-core";

export type SalaryPeriodResult =
  | { readonly ok: true; readonly grossCents: number; readonly note: string | null }
  | { readonly ok: false; readonly message: string; readonly whatToDo: string };

const usd = (c: number) =>
  `$${Math.trunc(c / 100).toLocaleString("en-US")}.${String(c % 100).padStart(2, "0")}`;

export function salaryForPayday(args: {
  readonly employeeName: string;
  readonly annualSalaryCents: number | null;
  /** How often this person is paid. */
  readonly payFrequency: PayFrequency;
  /** How often the company pays: the pay calendar's own setting. */
  readonly calendarFrequency: string;
  readonly payDateIso: string;
  /** Every pay date on the calendar for the year of this payday. */
  readonly payDatesInYear: readonly string[];
  /** Hire date, if known. */
  readonly hiredOn: string | null;
  readonly periodStart: string;
}): SalaryPeriodResult {
  const { employeeName, annualSalaryCents, payFrequency, calendarFrequency, payDateIso } = args;
  const setPay =
    "Open Staffing, this employee, Pay, and check the yearly salary and how often they are paid. " +
    "Then come back to this pay run.";

  if (annualSalaryCents === null || !Number.isInteger(annualSalaryCents) || annualSalaryCents <= 0) {
    return {
      ok: false,
      message: `${employeeName} is on a salary, but no yearly salary amount is on file, so there is nothing to divide into checks.`,
      whatToDo: setPay,
    };
  }

  const year = payDateIso.slice(0, 4);
  const dates = [...new Set(args.payDatesInYear)].filter((d) => d.startsWith(year)).sort();
  const index = dates.indexOf(payDateIso);
  if (index < 0) {
    return {
      ok: false,
      message: `The payday ${payDateIso} is not on the ${year} pay calendar, so the system cannot tell which salary check this is.`,
      whatToDo: "Open the pay calendar and check the paydays for the year.",
    };
  }

  const expected =
    Object.prototype.hasOwnProperty.call(PAY_PERIODS_PER_YEAR, calendarFrequency)
      ? PAY_PERIODS_PER_YEAR[calendarFrequency as PayFrequency]
      : null;

  if (payFrequency === "annually" && calendarFrequency !== "annually") {
    if (expected === null || dates.length < expected) {
      return {
        ok: false,
        message:
          `${employeeName} is paid once a year, on the last payday, but the ${year} pay calendar has ` +
          `only ${dates.length} payday${dates.length === 1 ? "" : "s"} on it, so the last one is not known.`,
        whatToDo: `Open the pay calendar and add the rest of the ${year} pay periods.`,
      };
    }
    const last = dates[dates.length - 1];
    if (payDateIso !== last) {
      return {
        ok: true,
        grossCents: 0,
        note:
          `${employeeName} is paid once a year. This check is $0.00 on purpose. The whole yearly ` +
          `salary of ${usd(annualSalaryCents)} is due on the last payday of the year, ${last}.`,
      };
    }
    return {
      ok: true,
      grossCents: salaryGrossForPeriodCents(annualSalaryCents, "annually", 0),
      note:
        `This is the one check ${employeeName} gets this year: the whole yearly salary of ` +
        `${usd(annualSalaryCents)}. Check the amount before you approve it.`,
    };
  }

  if (payFrequency !== calendarFrequency) {
    return {
      ok: false,
      message:
        `${employeeName}'s salary is set to be paid ${payFrequency}, but this pay calendar runs ` +
        `${calendarFrequency}. Paying it here would divide the year by the wrong number.`,
      whatToDo: setPay,
    };
  }

  if (index >= PAY_PERIODS_PER_YEAR[payFrequency]) {
    return {
      ok: false,
      message:
        `${year} has ${dates.length} paydays, more than the ${PAY_PERIODS_PER_YEAR[payFrequency]} the ` +
        `salary is divided into. This extra check would pay ${employeeName} more than the yearly salary.`,
      whatToDo: "Decide with your accountant how the extra payday is handled, then tell your developer.",
    };
  }

  return {
    ok: true,
    grossCents: salaryGrossForPeriodCents(annualSalaryCents, payFrequency, index),
    note:
      args.hiredOn !== null && args.hiredOn > args.periodStart
        ? `${employeeName} started on ${args.hiredOn}, part way through this pay period. This check ` +
          `shows a full period of salary. Check that is what you agreed.`
        : null,
  };
}

export function __runPayRunSalaryCoreTests(): { passed: number; failed: number } {
  let n = 0;
  const t = (ok: boolean, label: string) => {
    if (!ok) throw new Error(`pay-run-salary-core: ${label}`);
    n += 1;
  };
  const start = Date.UTC(2027, 0, 8);
  const dates = Array.from({ length: 26 }, (_, i) =>
    new Date(start + i * 14 * 86_400_000).toISOString().slice(0, 10),
  );
  const base = {
    employeeName: "Dana Reed",
    annualSalaryCents: 7_000_000,
    payFrequency: "biweekly" as PayFrequency,
    calendarFrequency: "biweekly",
    payDateIso: dates[0],
    payDatesInYear: dates,
    hiredOn: "2020-01-01",
    periodStart: "2026-12-20",
  };
  const run = (o: Partial<typeof base> & { annualSalaryCents?: number | null }) =>
    salaryForPayday({ ...base, ...o } as Parameters<typeof salaryForPayday>[0]);

  let sum = 0;
  for (const d of dates) {
    const r = run({ payDateIso: d });
    if (r.ok) sum += r.grossCents;
  }
  t(sum === 7_000_000, "26 checks add up to the yearly salary to the cent");
  const none = run({ annualSalaryCents: null as unknown as number });
  t(!none.ok && none.message.includes("Dana Reed"), "no salary amount stops the run by name");
  t(!run({ annualSalaryCents: 0 }).ok, "a zero salary stops the run");

  const annual = (d: string) => run({ payFrequency: "annually", payDateIso: d });
  const first = annual(dates[0]);
  t(first.ok && first.grossCents === 0 && first.note !== null, "yearly pay: $0 with a note on other paydays");
  const last = annual(dates[25]);
  t(last.ok && last.grossCents === 7_000_000 && last.note !== null, "yearly pay: all of it on the last payday");
  const short = run({ payFrequency: "annually", payDateIso: dates[9], payDatesInYear: dates.slice(0, 10) });
  t(!short.ok, "half a calendar never makes its last payday the year's last payday");
  t(!run({ payFrequency: "monthly" }).ok, "a frequency the calendar does not use stops the run");
  t(!run({ payDateIso: "2027-01-09" }).ok, "a payday not on the calendar stops the run");
  const extra = [...dates, "2027-12-31"];
  t(!run({ payDateIso: "2027-12-31", payDatesInYear: extra }).ok, "a 27th check is refused");
  const hired = run({ hiredOn: "2026-12-28" });
  t(hired.ok && hired.note !== null, "a mid-period start is pointed out");
  return { passed: n, failed: 0 };
}
