/**
 * src/lib/payroll/pay-run-checks-core.ts   (GW-136, 138, 139)   PURE
 *
 * The checks between "the hours add up" and "this may be paid".
 *
 *  - Pay may not go under the Washington minimum wage on any day worked
 *    (RCW 49.46.020; the shortfall is owed under RCW 49.46.090). The rate is
 *    tested against the wage in force on THAT day, because a pay period can
 *    straddle 1 January.
 *  - A court order is taken only between its own dates, and an order the engine
 *    cannot price stops the check. It is never skipped quietly.
 *  - A pay period is approved only after it is over.
 *  - Hours on a payroll that is in the books cannot be edited. Hours on an
 *    approved period can, and the approval comes off.
 */
import { addPacificDays } from "@/lib/reports/timezone";

export type CheckStop = { readonly message: string; readonly whatToDo: string };

type WageOnDay =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly refusal: { readonly message: string; readonly whatToDo: string } };

const money = (milliCents: number): string => `$${(milliCents / 100_000).toFixed(2)}`;

/** Null when every day worked is at or above the wage in force that day. */
export function belowMinimumWage(args: {
  readonly employeeName: string;
  readonly basis: "hourly" | "salary";
  readonly hourlyRateMilliCents: number | null;
  /** GW-140. The rate on each day, when a person has had more than one. */
  readonly rateOn?: (day: string) => number | null;
  readonly workDays: readonly string[];
  readonly minimumWageOn: (day: string) => WageOnDay;
}): CheckStop | null {
  if (args.basis !== "hourly" || args.hourlyRateMilliCents === null) return null;
  for (const day of [...args.workDays].sort()) {
    const wage = args.minimumWageOn(day);
    if (!wage.ok) {
      return {
        message: `${args.employeeName} worked on ${day}, and the Washington minimum wage for that day is not on file. ${wage.refusal.message}`,
        whatToDo: wage.refusal.whatToDo,
      };
    }
    const rate = args.rateOn?.(day) ?? args.hourlyRateMilliCents;
    if (rate < wage.value) {
      return {
        message:
          `${args.employeeName} is paid ${money(rate)} an hour and worked on ${day}, ` +
          `when the Washington minimum wage was ${money(wage.value)}.`,
        whatToDo: `Open Payroll setup, find ${args.employeeName} under Raises, and save a rate of at least ${money(wage.value)} starting on ${day} or earlier. Then open this pay run again.`,
      };
    }
  }
  return null;
}

export type OrderDates = {
  readonly kind: string;
  readonly caseNumber: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
};

export type OrderUse =
  | { readonly use: "withhold" }
  | { readonly use: "skip"; readonly note: string }
  | { readonly use: "stop"; readonly stop: CheckStop };

/**
 * An order starts with the first payday on or after its start date. It ends
 * after the last pay period that finished on or before its end date, which is
 * how a Washington continuing writ runs out (RCW 6.27.350(1)).
 */
export function orderOnPayday(args: {
  readonly order: OrderDates;
  readonly canPrice: boolean;
  readonly employeeName: string;
  readonly periodEnd: string;
  readonly payDate: string;
}): OrderUse {
  const { order, periodEnd, payDate } = args;
  if (order.effectiveFrom > payDate) {
    return { use: "skip", note: `Order ${order.caseNumber} starts on ${order.effectiveFrom}, so nothing is taken for it on this check.` };
  }
  if (order.effectiveTo !== null && order.effectiveTo < periodEnd) {
    return { use: "skip", note: `Order ${order.caseNumber} ended on ${order.effectiveTo}, so nothing is taken for it on this check. If it was renewed, enter the new dates.` };
  }
  if (!args.canPrice) {
    return {
      use: "stop",
      stop: {
        message: `${args.employeeName} has an active wage order (${order.caseNumber}, ${order.kind.replace(/_/g, " ")}) that this system cannot work out, so the check is stopped instead of leaving the order out.`,
        whatToDo: "Work out this order by hand with your CPA or the issuing court. Pause the order on the Garnishments screen only if they tell you nothing is due on this payday.",
      },
    };
  }
  return { use: "withhold" };
}

/** Why hours cannot be approved yet, or null. `today` is the Pacific day. */
export function tooEarlyToApprove(period: { readonly label: string; readonly endDate: string }, today: string): string | null {
  if (today > period.endDate) return null;
  return `${period.label} is not over yet. It ends on ${period.endDate}, so people can still clock in. Approve it on ${addPacificDays(period.endDate, 1)} or later. Nothing was changed.`;
}

export type PeriodForEdit = {
  readonly id: string;
  readonly label: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly payDate: string;
  readonly status: "planned" | "approved" | "locked";
};

/** Whether hours on these days may change, and whose approval comes off. */
export function planHoursEdit(args: {
  readonly days: readonly string[];
  readonly periods: readonly PeriodForEdit[];
  /** Pay dates with a payroll standing in the books (not void, not reversed). */
  readonly postedPayDates: ReadonlySet<string>;
}): { readonly ok: true; readonly reopenIds: readonly string[] } | { readonly ok: false; readonly error: string } {
  const touched = args.periods.filter((p) => args.days.some((d) => d >= p.startDate && d <= p.endDate));
  const closed = touched.find((p) => p.status === "locked" || args.postedPayDates.has(p.payDate));
  if (closed) {
    return {
      ok: false,
      error:
        `${closed.label} is already paid and in the books, so its hours cannot be changed. ` +
        "Reverse that payroll entry first, or put the difference on the next payday. Nothing was changed.",
    };
  }
  return { ok: true, reopenIds: touched.filter((p) => p.status === "approved").map((p) => p.id) };
}

export function __runPayRunChecksTests(): number {
  let n = 0;
  const ok = (what: string, cond: boolean) => {
    n += 1;
    if (!cond) throw new Error(`pay-run-checks-core: ${what}`);
  };
  const wage = (day: string): WageOnDay =>
    day < "2026-01-01" ? { ok: false, refusal: { message: "none", whatToDo: "add it" } } : { ok: true, value: day < "2027-01-01" ? 1_713_000 : 1_773_000 };
  const mw = (rate: number | null, days: string[], basis: "hourly" | "salary" = "hourly") =>
    belowMinimumWage({ employeeName: "Dana", basis, hourlyRateMilliCents: rate, workDays: days, minimumWageOn: wage });
  ok("2026 rate is fine on 2026 days", mw(1_713_000, ["2026-12-21", "2026-12-31"]) === null);
  const low = mw(1_713_000, ["2027-01-02", "2026-12-31"]);
  ok("the same rate stops once a 2027 day is worked", low !== null && low.message.includes("2027-01-02") && low.message.includes("$17.73"));
  ok("exactly the minimum passes", mw(1_773_000, ["2027-01-02"]) === null);
  ok("one tenth of a cent under does not", mw(1_772_900, ["2027-01-02"]) !== null);
  ok("no day worked, nothing to test", mw(1_000_000, []) === null);
  ok("salary is not an hourly rate", mw(null, ["2027-01-02"], "salary") === null);
  const dated = (days: string[]) => belowMinimumWage({ employeeName: "Dana", basis: "hourly", hourlyRateMilliCents: 1_773_000, rateOn: (d) => (d < "2027-01-01" ? 1_713_000 : 1_773_000), workDays: days, minimumWageOn: wage });
  ok("each day is tested at its own rate", dated(["2026-12-31", "2027-01-02"]) === null);
  ok("a day with no wage on file stops", mw(9_000_000, ["2025-12-31"]) !== null);

  const o = (effectiveFrom: string, effectiveTo: string | null, canPrice = true) =>
    orderOnPayday({ order: { kind: "student_loan", caseNumber: "C1", effectiveFrom, effectiveTo }, canPrice, employeeName: "Dana", periodEnd: "2027-01-03", payDate: "2027-01-08" }).use;
  ok("order in force", o("2026-12-01", null) === "withhold");
  ok("starts on the payday", o("2027-01-08", null) === "withhold");
  ok("starts after the payday", o("2027-01-09", null) === "skip");
  ok("ends on the last day of the period", o("2026-12-01", "2027-01-03") === "withhold");
  ok("ended before the period did", o("2026-12-01", "2027-01-02") === "skip");
  ok("a kind it cannot price stops the check", o("2026-12-01", null, false) === "stop");
  ok("but not once it is over", o("2026-01-01", "2026-06-01", false) === "skip");

  const p = { label: "P1", endDate: "2027-01-03" };
  ok("last day is too early", tooEarlyToApprove(p, "2027-01-03")?.includes("2027-01-04") === true);
  ok("the day after is fine", tooEarlyToApprove(p, "2027-01-04") === null);

  const per = (id: string, startDate: string, endDate: string, payDate: string, status: PeriodForEdit["status"]): PeriodForEdit => ({ id, label: id, startDate, endDate, payDate, status });
  const periods = [per("a", "2026-12-07", "2026-12-20", "2026-12-24", "approved"), per("b", "2026-12-21", "2027-01-03", "2027-01-08", "planned")];
  const edit = (days: string[], posted: string[] = [], list = periods) => planHoursEdit({ days, periods: list, postedPayDates: new Set(posted) });
  const a = edit(["2026-12-10"]);
  ok("an approved period loses its approval", a.ok && a.reopenIds.join() === "a");
  const b = edit(["2026-12-22"]);
  ok("a planned period just saves", b.ok && b.reopenIds.length === 0);
  ok("a posted payroll refuses", !edit(["2026-12-10"], ["2026-12-24"]).ok);
  ok("moving a punch INTO a posted period refuses", !edit(["2026-12-22", "2026-12-20"], ["2026-12-24"]).ok);
  ok("a locked period refuses", !edit(["2026-12-07"], [], [{ ...periods[0], status: "locked" }]).ok);
  ok("a day on no calendar is free", edit(["2030-01-01"]).ok);
  return n;
}
