/**
 * src/lib/payroll/pay-run-store.ts   (books-39 phase E)
 *
 * THE JOIN. This is the file that makes a real paycheque computable.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT WAS ACTUALLY WRONG BEFORE THIS FILE
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Every part of a paycheque already existed, was tested, and was correct:
 *
 *   computeTimesheetForPeriod   hours and gross, from real punches
 *   computePaycheckTaxes        federal, FICA, SUTA, PFML, WA Cares, L&I
 *   computeNetPay               garnishments, voluntary deductions, the floor
 *   loadYtdBeforePayDate        the wage bases the ceilings depend on
 *   toWageOrder                 court orders, in the shape the engine wants
 *   payRunRatesOn               the eleven evidenced rates
 *
 * And `computeNetPay` was called in exactly ONE place in the entire codebase -
 * net-pay-ui-core.ts, inside `buildNetPayWorkedExample`. An ILLUSTRATION. A
 * teaching aid built from a hand-made scenario. No real employee ever went
 * through it.
 *
 * What actually produced Michael's numbers was this, in the payroll action:
 *
 *     dollarsToCents(String(formData.get(`net_${id}`) ?? ""))
 *
 * A net figure TYPED IN BY HAND. Everything downstream - the journal entry, the
 * 941 worksheet, the W-2 accumulators - was arithmetic performed on a number
 * somebody keyed. The engines were a very well-tested ornament.
 *
 * This file is the join. It reads the five sources, hands them to the pure
 * `computePayRun`, and returns what it says. It performs NO arithmetic of its
 * own - not a percentage, not a cap, not a rounding. Every figure Michael sees
 * came out of a module that has been mutation-tested against the statute it
 * encodes. If this file did its own sums they would eventually disagree with
 * the engine's, silently, on somebody's paycheque.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY IT REFUSES THE WHOLE RUN FOR SOME THINGS AND ONE LINE FOR OTHERS
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * A missing SUTA rate is not one employee's problem - it is wrong for everyone,
 * so the run stops. A missing W-4 IS one employee's problem, and the CFR says
 * exactly what to do about it, so that line computes and gets flagged. Merging
 * those two would either block a payday over one person's paperwork or bury a
 * firm-wide rate gap inside a list of per-employee notes.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS FILE DELIBERATELY DOES NOT DO
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * It does not WRITE. Nothing here inserts a payroll run, posts a journal entry,
 * or touches the YTD accumulators: that is postPayrollRun, after he decides. Computing and committing are separate acts
 * and they are separated here on purpose: Michael must be able to look at a
 * whole run, employee by employee, and decide - before anything is recorded.
 */

import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

import {
  computePayRun,
  yearOfDayKey,
  type PayRunContext,
  type PayRunEmployeeInput,
  type PayRunRefusal,
  type PayRunResult,
} from "@/lib/payroll/pay-run-core";
import {
  loadCurrentW4s,
  loadPayFrequencies,
} from "@/lib/payroll/payroll-onboarding-store";
import { toWageOrder, type WageOrderRow } from "@/lib/payroll/garnishment-store";
import { payRunRatesOn, type MissingRate } from "@/lib/payroll/net-pay-ui-core";
import { loadRateRegistry } from "@/lib/payroll/rate-notice-store";
import {
  WA_CARES_EXEMPTION_DOC_KEY,
  decideWaCares,
  type WaCaresLetter,
} from "@/lib/payroll/wa-cares-exemption-core";
import { priceSickLeave, sickStatement, usageOwed, type SickPayForPerson, type SickStatement } from "@/lib/payroll/pay-run-sick-core";
import { loadSickFacts } from "@/lib/payroll/pay-run-sick-store";
import { pickTabs, tabDeductions, tabNotes, type PayTab } from "@/lib/payroll/pay-run-tabs-core";
import { loadTabFacts } from "@/lib/payroll/pay-run-tabs-store";
import { rateOnDay } from "./pay-rate-core";
import { belowMinimumWage, orderOnPayday } from "./pay-run-checks-core";
import { priceExtraPay, type ExtraLine, type ExtraPay } from "./pay-run-extra-core";
import { loadExtraPay } from "./pay-run-extra-store";
import { loadRunTips } from "./tip-switch-store";
import type { SickLeavePolicy } from "@/lib/payroll/sick-leave-core";
import { salaryForPayday } from "@/lib/payroll/pay-run-salary-core";
import { computeTimesheetForPeriod, loadPayPeriod, loadPayPeriods } from "@/lib/payroll/timesheet-store";
import { loadYtdBeforePayDate } from "@/lib/payroll/ytd-store";
import { emptyAccumulator } from "@/lib/payroll/ytd-core";
import { leftOutOfUnemployment } from "@/lib/payroll/officer-coverage-core";
import { loadOfficerCoverage } from "@/lib/payroll/officer-coverage-store";
import type { WageOrder } from "@/lib/payroll/garnishment-core";

/* ═══════════════════════════════════════════════════════════════════════════
 * WHAT COMES BACK
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Why the whole run could not be computed.
 *
 * Every code here is a FIRM-WIDE condition. A problem with one employee never
 * produces one of these - it becomes a blocked line inside the result, with
 * that person's name on it.
 */
export type PayRunStoreFailureCode =
  /** No database connection configured on this server. */
  | "NOT_CONFIGURED"
  /** A read failed. Never confused with "the read returned nothing". */
  | "READ_FAILED"
  /** The pay period id does not exist. */
  | "NO_SUCH_PERIOD"
  /** One or more rates have no evidenced row covering the pay date. */
  | "RATES_NOT_ON_FILE";

export type PayRunStoreFailure = {
  readonly ok: false;
  readonly code: PayRunStoreFailureCode;
  /** Plain English. Shown to Michael verbatim. */
  readonly message: string;
  /** The next physical action. Never "contact support". */
  readonly whatToDo: string;
  /** Populated for RATES_NOT_ON_FILE, so the screen can name each gap. */
  readonly missingRates: readonly MissingRate[];
};

export type PayRunLoaded = {
  readonly ok: true;
  readonly periodLabel: string;
  readonly periodStartDate: string;
  readonly periodEndDate: string;
  readonly payDateIso: string;
  readonly periodStatus: "planned" | "approved" | "locked";
  readonly result: PayRunResult;
  /**
   * Employees whose stored W-4 row exists but could not be read, BY NAME.
   *
   * Kept separate from "has no W-4". Those two look identical on a screen and
   * are opposite problems: one is a new hire who needs to fill in a form, the
   * other is a corrupted row that needs a database look. Folding them together
   * would send a corrupted record quietly down the statutory-default path.
   */
  readonly unreadableW4EmployeeIds: readonly string[];
  /** GW-071. Paid sick leave on this payday, already inside each person's gross. */
  readonly sick: {
    readonly paidByEmployeeId: ReadonlyMap<string, SickPayForPerson>;
    /** Earned, used and available, for the pay statement. */
    readonly statementByEmployeeId: ReadonlyMap<string, SickStatement>;
    /** Hours worked, which is what earns sick leave. */
    readonly workedHundredthHoursByEmployeeId: ReadonlyMap<string, number>;
    readonly policy: SickLeavePolicy;
  };
  /** GW-102. Bonuses and holiday pay on this payday, already inside each gross. */
  readonly extra: {
    readonly paidByEmployeeId: ReadonlyMap<string, ExtraPay>;
    readonly linesByEmployeeId: ReadonlyMap<string, readonly ExtraLine[]>;
    readonly migrationApplied: boolean;
  };
  /** GW-091. Staff tabs coming out of this payday, already inside each net pay. */
  readonly tabs: { readonly takenByEmployeeId: ReadonlyMap<string, readonly PayTab[]> };
  /** GW-154. Whether cash tips are taxed on this payday. */
  readonly tipsTaxed: boolean;
};

export type PayRunLoadResult = PayRunLoaded | PayRunStoreFailure;

const fail = (
  code: PayRunStoreFailureCode,
  message: string,
  whatToDo: string,
  missingRates: readonly MissingRate[] = [],
): PayRunStoreFailure => ({ ok: false, code, message, whatToDo, missingRates });

/* ═══════════════════════════════════════════════════════════════════════════
 * HELPERS
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * How many workweeks the pay period covers.
 *
 * NOT a constant, and not `days / 7`. Garnishment ceilings are measured PER
 * WORKWEEK - 15 U.S.C. 1673(a) caps the take at 25% of disposable earnings for
 * a workweek, and the protected floor is a multiple of the weekly minimum wage.
 * Feed the engine the wrong number of workweeks and the ceiling for a biweekly
 * cheque is computed as though it covered one week, which under-protects the
 * employee by half.
 *
 * The timesheet engine already split the period into workweek buckets using
 * Greenway's configured workweek anchor, so the count is READ FROM THOSE
 * BUCKETS rather than derived from the calendar. That way it stays correct when
 * a period boundary cuts a workweek in half, which the buckets flag and a
 * division would not notice.
 *
 * Returns null when there are no buckets to count. The caller refuses; it does
 * not substitute 2 (standing rule 62d).
 */
export function workweeksFromBuckets(bucketCount: number): number | null {
  return bucketCount > 0 ? bucketCount : null;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * THE READ
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Compute an entire pay run for a period, from the real database.
 *
 * Reads nothing it does not need and writes nothing at all.
 */
export async function loadPayRun(periodId: string): Promise<PayRunLoadResult> {
  if (!isSupabaseServiceConfigured) {
    return fail(
      "NOT_CONFIGURED",
      "The database connection is not configured on this server, so no pay run can be read.",
      "This is a server setup problem rather than anything to do with payroll. " +
        "Nothing has been calculated and nothing has been saved.",
    );
  }

  // ── 1. the period ────────────────────────────────────────────────────────
  const periodRes = await loadPayPeriod(periodId);
  if (!periodRes.ok) {
    return fail(
      periodRes.code === "NOT_FOUND" ? "NO_SUCH_PERIOD" : "READ_FAILED",
      periodRes.message,
      "Pick a pay period from the payroll calendar and try again. Nothing was calculated.",
    );
  }
  const period = periodRes.period;
  const payDateIso = period.pay_date;

  /*
   * ── 2. the rates ───────────────────────────────────────────────────────
   *
   * BEFORE the employees, and that ordering is deliberate. If a rate is not on
   * file, no cheque dated this day can be computed for ANYBODY, so reading
   * thirty employees first would be work thrown away - and, worse, it would
   * tempt a future maintainer to show the roster with the rate gap as a footnote
   * underneath it. A firm-wide gap is a stop, not a footnote.
   */
  const rateLoad = await loadRateRegistry();
  if (!rateLoad.ok) {
    return fail(
      "READ_FAILED",
      `The payroll rates could not be read, so no pay can be calculated: ${rateLoad.message}`,
      "This is a database problem rather than a payroll one. Nothing has been " +
        "calculated and nothing has been saved.",
    );
  }
  const { context, missingRates } = payRunRatesOn(payDateIso, rateLoad.registry);
  if (missingRates.length > 0) {
    return fail(
      "RATES_NOT_ON_FILE",
      `${missingRates.length} rate${missingRates.length === 1 ? "" : "s"} needed for a ` +
        `${payDateIso} paycheque ${missingRates.length === 1 ? "is" : "are"} not on file: ` +
        `${missingRates.map((r) => r.label).join(", ")}. No pay can be calculated for this ` +
        `date until each one is entered with the notice it came from. The system refuses ` +
        `rather than reusing last year's figure, because a stale rate produces a paycheque ` +
        `that looks perfectly normal and is wrong.`,
      "Open Payroll Rates and type in the ESD and L&I notices for that year. Anything else on " +
        "the list is a published rate your developer adds. Then come back to this pay period. Nothing has been calculated or saved.",
      missingRates,
    );
  }

  // ── 3. the timesheet: hours and gross, per employee ──────────────────────
  const timesheet = await computeTimesheetForPeriod(periodId);
  if (!timesheet.ok) {
    return fail(
      "READ_FAILED",
      `The hours for this period could not be computed, so no pay can be: ${timesheet.message}`,
      "Fix the problem above on the timesheet screen, then return here. " +
        "Nothing has been calculated or saved.",
    );
  }

  const employeeIds = timesheet.sheets.map((s) => s.employee.employeeId);

  // ── 4. W-4s, pay frequencies, and court orders ───────────────────────────
  const [w4s, frequencies, orders, waCares, sickLoad, tabLoad, extraLoad, tipLoad, officers] = await Promise.all([
    loadCurrentW4s(employeeIds),
    loadPayFrequencies(employeeIds),
    loadActiveOrdersByEmployee(timesheet.sheets.map((s) => ({ id: s.employee.employeeId, name: s.employee.fullName })), period),
    loadWaCaresFacts(employeeIds),
    loadSickFacts(employeeIds, period),
    loadTabFacts(employeeIds, payDateIso),
    loadExtraPay(periodId),
    loadRunTips(period, employeeIds),
    loadOfficerCoverage(payDateIso),
  ]);

  /*
   * A FAILED READ IS NOT AN EMPTY RESULT.
   *
   * This is the single most dangerous confusion available in this file. If a
   * broken W-4 read were treated as "nobody has a W-4", every employee would
   * take the statutory-default path - which is a legal, arithmetically valid
   * calculation - and the run would produce a complete set of confident, wrong
   * paycheques with no error shown anywhere. Standing rule 46.
   */
  for (const [what, why] of [
    ["W-4 records", w4s.readFailed],
    ["pay records", frequencies.readFailed],
    ["wage orders", orders.readFailed],
    ["WA Cares exemption letters", waCares.readFailed],
    ["sick leave records", sickLoad.readFailed],
    ["staff tabs", tabLoad.readFailed],
    ["bonuses and holiday pay", extraLoad.readFailed],
    ["cash tips", tipLoad.readFailed],
    ["ESD answer about the officers", officers.readFailed],
  ] as const) {
    if (why !== null) {
      return fail(
        "READ_FAILED",
        `The ${what} could not be read, so no pay can be calculated: ${why}`,
        "This is a database problem rather than a payroll one. Nothing has been " +
          "calculated and nothing has been saved.",
      );
    }
  }

  const runTips = tipLoad.value!;
  if (!runTips.tips.ok) return fail("READ_FAILED", runTips.tips.message, runTips.tips.whatToDo);
  const tipsByEmployeeId = runTips.tips.byEmployeeId;

  const sickFacts = sickLoad.facts!;
  const paidByEmployeeId = new Map<string, SickPayForPerson>();
  const extraByEmployeeId = new Map<string, ExtraPay>();
  const statementByEmployeeId = new Map<string, SickStatement>();
  const workedHundredthHoursByEmployeeId = new Map<string, number>();

  // ── 5. year-to-date, per employee ────────────────────────────────────────
  /*
   * Built from the saved pay lines of EARLIER paydays, so opening a payroll
   * that is already posted does not count its own wages a second time.
   *
   * For the CALENDAR YEAR OF THE PAY DATE - not the period end.
   * Every ceiling in this domain (the Social Security wage base, the SUTA wage
   * base, the additional-Medicare threshold) is defined on the year wages are
   * PAID. A period that ends 31 December and pays 8 January belongs to the new
   * year, and using the period's year would restart the wage bases a fortnight
   * early and under-withhold every high earner.
   */
  const taxYear = yearOfDayKey(payDateIso);

  // GW-081. Only a salaried person needs the year's calendar.
  let payDatesInYear: readonly string[] = [];
  if (timesheet.sheets.some((s) => s.employee.basis === "salary")) {
    const cal = await loadPayPeriods(taxYear);
    if (!cal.ok) {
      return fail(
        "READ_FAILED",
        `The ${taxYear} pay calendar could not be read, so no salary can be worked out: ${cal.message}`,
        "This is a database problem rather than a payroll one. Nothing has been calculated or saved.",
      );
    }
    payDatesInYear = cal.periods.map((p) => p.pay_date);
  }
  const ytdRes = await loadYtdBeforePayDate(employeeIds, payDateIso);
  if (!ytdRes.ok) {
    return fail(
      "READ_FAILED",
      `The ${taxYear} year-to-date totals could not be read, so no pay can be ` +
        `calculated: ${ytdRes.message}`,
      "Year-to-date totals decide when the Social Security wage base stops applying. " +
        "Calculating without them would over-withhold anyone who has already crossed it. " +
        "Nothing has been calculated or saved.",
    );
  }
  const ytdByEmployee = ytdRes.value;

  // ── 6. assemble, and let the pure engine decide ──────────────────────────
  const unreadableW4EmployeeIds = [...w4s.unreadable];

  const inputs: PayRunEmployeeInput[] = timesheet.sheets.map((sheet) => {
    const id = sheet.employee.employeeId;
    const hours = sheet.hours;
    const ytd = ytdByEmployee.get(id) ?? emptyAccumulator(id, taxYear);

    /*
     * The workweek count comes from THIS EMPLOYEE'S buckets. It is not shared
     * across the run, because an employee hired mid-period has fewer buckets
     * than one who worked throughout, and their garnishment ceiling is measured
     * over the weeks they actually worked.
     */
    const workweeks = hours === null ? null : workweeksFromBuckets(hours.weeks.length);
    const payFrequency = frequencies.byEmployeeId.get(id) ?? null;
    const inputRefusals: PayRunRefusal[] = [];
    const inputNotes: string[] = [...(orders.notesByEmployeeId.get(id) ?? [])];
    for (const stop of orders.stopsByEmployeeId.get(id) ?? []) inputRefusals.push({ code: "ENGINE_REFUSED", ...stop });
    // GW-137. A damaged W-4 is not a missing one, so it may not be paid as one.
    if (w4s.unreadable.includes(id)) {
      inputRefusals.push({
        code: "ENGINE_REFUSED",
        message: `The W-4 on file for ${sheet.employee.fullName} could not be read, so the right federal tax is not known.`,
        whatToDo: "Open Payroll setup and enter the W-4 again from the signed paper copy, then open this pay run again.",
      });
    }
    const dated = sheet.employee.rates;
    const rateOn = dated ? (day: string) => rateOnDay(dated, day) : undefined;
    // GW-138.
    const under = belowMinimumWage({
      employeeName: sheet.employee.fullName,
      basis: sheet.employee.basis,
      hourlyRateMilliCents: sheet.employee.hourlyRateMilliCents,
      rateOn,
      workDays: sheet.workDays,
      minimumWageOn: (day) => rateLoad.registry.lookupValue("wa_minimum_wage", day, "milli_cents_per_hour"),
    });
    if (under !== null) inputRefusals.push({ code: "ENGINE_REFUSED", ...under });

    /*
     * GW-081. A salaried person's gross comes from their yearly salary, never
     * from the clock. With no frequency on file the engine's own
     * NO_PAY_FREQUENCY refusal speaks, so nothing is worked out here.
     */
    let grossWagesCents = hours?.grossCents ?? null;
    if (sheet.employee.basis === "salary" && hours !== null && payFrequency !== null) {
      const salary = salaryForPayday({
        employeeName: sheet.employee.fullName,
        annualSalaryCents: frequencies.salariesByEmployeeId.get(id) ?? null,
        payFrequency,
        calendarFrequency: period.pay_frequency,
        payDateIso,
        payDatesInYear,
        hiredOn: waCares.hiredOnByEmployeeId.get(id) ?? null,
        periodStart: period.start_date,
      });
      if (salary.ok) {
        grossWagesCents = salary.grossCents;
        if (salary.note !== null) inputNotes.push(salary.note);
        if (salary.grossCents > 0) {
          // GW-131. WAC 296-17-31021(2): salaried hours are reported as actual
          // hours or an assumed 160 a month. Neither is chosen yet.
          inputNotes.push(
            `No hours are recorded for ${sheet.employee.fullName}'s salary, so no L&I premium is ` +
              `worked out on this check. If they are covered by L&I, their hours still have to be ` +
              `reported (WAC 296-17-31021).`,
          );
        }
      } else {
        grossWagesCents = null;
        inputRefusals.push({ code: "NO_GROSS", message: salary.message, whatToDo: salary.whatToDo });
      }
    }

    /*
     * GW-071. Approved sick leave is paid on this check. It joins gross here,
     * once, so every tax, the books and the W-2 see it. Hours worked stay as
     * they are: sick hours are not hours worked, so they never make overtime
     * and L&I premiums are not owed on them.
     */
    const sick = priceSickLeave({
      rows: usageOwed(
        sickFacts.usage.filter((u) => u.employeeId === id),
        { id: periodId, endDate: period.end_date, alreadyPosted: sickFacts.alreadyPosted },
        sickFacts.firstDayPaidHere,
      ),
      basis: sheet.employee.basis,
      hourlyRateMilliCents: sheet.employee.hourlyRateMilliCents,
      rateOn,
      minimumWageOn: (day) => rateLoad.registry.lookupValue("wa_minimum_wage", day, "milli_cents_per_hour"),
      periodStart: period.start_date,
    });
    if (sick.ok) {
      if (sick.value.rows.length > 0) paidByEmployeeId.set(id, sick.value);
      if (sick.value.cents > 0 && grossWagesCents !== null) {
        grossWagesCents += sick.value.cents;
        inputNotes.push(
          `Includes ${(sick.value.minutes / 60).toFixed(2)} hours of paid sick leave.` +
            (sick.value.caughtUpMinutes > 0
              ? ` ${(sick.value.caughtUpMinutes / 60).toFixed(2)} of them are from before this pay period and had not been paid.`
              : ""),
        );
      }
    } else {
      for (const r of sick.refusals) inputRefusals.push({ code: "ENGINE_REFUSED", message: r.message, whatToDo: r.fix });
    }
    /*
     * GW-102. A bonus or holiday pay is wages, so it joins gross here, once.
     * Hours do not change, and somebody whose own pay could not be worked out
     * is still refused rather than paid the bonus alone.
     */
    let overtimePremiumCents = hours?.overtimePremiumCents ?? 0;
    const extraLines = extraLoad.linesByEmployee.get(id) ?? [];
    if (extraLines.length > 0) {
      const extra = priceExtraPay({
        employeeName: sheet.employee.fullName,
        basis: sheet.employee.basis,
        lines: extraLines,
        totalHundredthHours: hours?.totalHundredthHours ?? null,
        overtimeHundredthHours: hours?.overtimeHundredthHours ?? null,
      });
      if (!extra.ok) {
        inputRefusals.push({ code: "ENGINE_REFUSED", message: extra.message, whatToDo: extra.whatToDo });
      } else if (grossWagesCents !== null) {
        grossWagesCents += extra.value.cents;
        inputNotes.push(...extra.value.notes);
        overtimePremiumCents += extra.value.overtimeCents;
        extraByEmployeeId.set(id, extra.value);
      }
    }

    // GW-154. Never in gross: the person already has the cash.
    const cashTipsCents = tipsByEmployeeId.get(id) ?? 0;
    if (cashTipsCents > 0) {
      inputNotes.push(`Taxes include $${(cashTipsCents / 100).toFixed(2)} of cash tips already taken home, so take-home pay is lower than on wages alone.`);
    }

    statementByEmployeeId.set(
      id,
      sickStatement(sickFacts.entriesByEmployee.get(id) ?? [], { start: period.start_date, end: period.end_date }),
    );
    // Somebody on salary has no recorded hours; what they earn is on GW-131.
    if (sheet.employee.basis === "hourly" && hours !== null) {
      workedHundredthHoursByEmployeeId.set(id, hours.totalHundredthHours);
    }

    // GW-100. The letter on file decides the WA Cares premium.
    const cares = decideWaCares({
      employeeName: sheet.employee.fullName,
      onDay: payDateIso,
      letter: waCares.lettersByEmployeeId.get(id) ?? null,
      flagOnRecord: waCares.flaggedEmployeeIds.has(id),
    });
    if (cares.kind === "refuse") {
      inputRefusals.push({
        code: "ENGINE_REFUSED",
        message: cares.message,
        whatToDo: cares.whatToDo,
      });
    }

    return {
      employeeId: id,
      employeeName: sheet.employee.fullName,
      grossWagesCents,
      cashTipsCents,
      overtimePremiumCents: sheet.employee.basis === "hourly" ? overtimePremiumCents : 0,
      hundredthHours: hours?.totalHundredthHours ?? null,
      // Carried through verbatim. The timesheet engine already explained itself
      // in Michael's language; rewording it here would produce two different
      // sentences for one problem.
      timesheetRefusals: sheet.refusals.map((r) => r.message),
      w4OnFile: w4s.byEmployeeId.get(id) ?? null,
      /*
       * NULL, NEVER "biweekly".
       *
       * The first version of this file wrote `?? "biweekly"` here, directly
       * underneath a comment insisting it did not default. tsc was perfectly
       * happy, because `payFrequency` was typed as non-nullable, so the `??`
       * was REQUIRED to compile - the type was quietly demanding the invention.
       *
       * It matters at Greenway specifically: the staff are biweekly (26) and
       * Michael is paid annually (1). An owner cheque computed on 26 periods
       * annualises his salary twenty-six times over, lands in the top bracket,
       * and withholds an enormous, entirely plausible-looking figure.
       *
       * The fix was to make the ENGINE's field nullable and add the
       * NO_PAY_FREQUENCY refusal, so the type system now forbids the shortcut
       * rather than requiring it.
       */
      payFrequency,
      ytd: ytd.wages,
      orders: orders.byEmployeeId.get(id) ?? [],
      // GW-091. Staff tabs join below, once take-home pay is known.
      voluntaryDeductions: [],
      // Refused below by the engine when null, via the NO_HOURS path.
      workweeksInPeriod: workweeks ?? 0,
      inputRefusals,
      inputNotes,
      waCaresExemptionDocumentId: cares.kind === "exempt" ? cares.documentId : null,
      officerNotCovered: leftOutOfUnemployment(officers.value, id),
    };
  });

  /*
   * GW-091. A tab may never take more than the check, so take-home pay is
   * worked out first without tabs, then once more with the ones that fit.
   */
  const beforeTabs = computePayRun({ context, employees: inputs });
  const netBeforeTabs = new Map(beforeTabs.lines.map((l) => [l.employeeId, l.netPayCents]));
  const tabFacts = tabLoad.facts!;
  const takenByEmployeeId = new Map<string, readonly PayTab[]>();
  const withTabs = inputs.map((input) => {
    const tabs = tabFacts.tabsByEmployee.get(input.employeeId);
    if (!tabs) return input;
    const picked = pickTabs({
      tabs,
      periodId,
      payDateIso,
      deductDays: tabFacts.deductDays,
      alreadyPosted: sickFacts.alreadyPosted,
      netCents: netBeforeTabs.get(input.employeeId) ?? null,
    });
    if (picked.taken.length > 0) takenByEmployeeId.set(input.employeeId, picked.taken);
    return {
      ...input,
      voluntaryDeductions: tabDeductions(picked.taken),
      inputNotes: [...(input.inputNotes ?? []), ...tabNotes(input.employeeName, picked)],
    };
  });
  const result = withTabs.some((e, i) => e !== inputs[i]) ? computePayRun({ context, employees: withTabs }) : beforeTabs;

  // GW-102. A bonus for somebody not in this run would be lost without a word.
  const stray = [...extraLoad.linesByEmployee.keys()].filter((id) => !employeeIds.includes(id));
  if (stray.length > 0) {
    return fail(
      "READ_FAILED",
      `A bonus or holiday pay line on this payday belongs to somebody who is not in this pay run (${stray.length}), so it would not be paid.`,
      "Make that person active again on the Employees screen, then open this pay run and take the line back if it was a mistake.",
    );
  }

  return {
    ok: true,
    periodLabel: period.label,
    periodStartDate: period.start_date,
    periodEndDate: period.end_date,
    payDateIso,
    periodStatus: period.status,
    result,
    unreadableW4EmployeeIds,
    sick: { paidByEmployeeId, statementByEmployeeId, workedHundredthHoursByEmployeeId, policy: sickFacts.policy },
    extra: { paidByEmployeeId: extraByEmployeeId, linesByEmployeeId: extraLoad.linesByEmployee, migrationApplied: extraLoad.migrationApplied },
    tabs: { takenByEmployeeId },
    tipsTaxed: runTips.decision.on,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * COURT ORDERS
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Active wage orders for these employees, grouped by employee.
 *
 * Uses `toWageOrder` from garnishment-store - the SAME converter the
 * garnishments screen uses. A second converter here would be a second answer to
 * "how much comes out of this cheque", and the two would surface as the
 * garnishments board and the paycheque disagreeing about somebody's child
 * support. Standing rule 25.
 *
 * SUSPENDED AND TERMINATED ORDERS ARE EXCLUDED, deliberately and for an
 * asymmetric reason: withholding on a released order is a conversion of the
 * employee's wages, and the money has already gone to somebody not entitled to
 * it. That is a worse error than failing to withhold, which is recoverable.
 */
async function loadActiveOrdersByEmployee(
  people: readonly { readonly id: string; readonly name: string }[],
  period: { readonly end_date: string; readonly pay_date: string },
): Promise<{
  readonly byEmployeeId: ReadonlyMap<string, readonly WageOrder[]>;
  /** GW-139. Orders outside their own dates, said out loud on the check. */
  readonly notesByEmployeeId: ReadonlyMap<string, readonly string[]>;
  /** GW-139. Orders the engine cannot price. They stop the check. */
  readonly stopsByEmployeeId: ReadonlyMap<string, readonly { readonly message: string; readonly whatToDo: string }[]>;
  readonly readFailed: string | null;
}> {
  const notesByEmployeeId = new Map<string, string[]>();
  const stopsByEmployeeId = new Map<string, { readonly message: string; readonly whatToDo: string }[]>();
  const empty = { byEmployeeId: new Map<string, readonly WageOrder[]>(), notesByEmployeeId, stopsByEmployeeId, readFailed: null };
  if (people.length === 0) return empty;
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("wage_orders")
    .select(
      "id, employee_id, order_kind, case_number, issuing_authority, order_date, payee_name, " +
        "payee_address, remittance_instructions, amount_cents_per_period, " +
        "percent_of_disposable_basis_points, arrears_cents, arrears_over_twelve_weeks, " +
        "supports_second_family, priority, effective_from, effective_to, status, notes",
    )
    .in("employee_id", [...nameOf.keys()])
    .eq("status", "active")
    // Priority order matters: 15 U.S.C. 1673(b)(2) pays support before other
    // orders, and the engine applies the ceiling in the order it receives them.
    .order("priority", { ascending: true });

  if (error) {
    return { ...empty, readFailed: `Could not read the wage orders: ${error.message}` };
  }

  const byEmployeeId = new Map<string, WageOrder[]>();
  for (const row of (data ?? []) as unknown as WageOrderRow[]) {
    const order = toWageOrder(row);
    const use = orderOnPayday({
      order: { kind: row.order_kind, caseNumber: row.case_number, effectiveFrom: row.effective_from, effectiveTo: row.effective_to },
      canPrice: order !== null,
      employeeName: nameOf.get(row.employee_id) ?? "This person",
      periodEnd: period.end_date,
      payDate: period.pay_date,
    });
    if (use.use === "skip") notesByEmployeeId.set(row.employee_id, [...(notesByEmployeeId.get(row.employee_id) ?? []), use.note]);
    if (use.use === "stop") stopsByEmployeeId.set(row.employee_id, [...(stopsByEmployeeId.get(row.employee_id) ?? []), use.stop]);
    if (use.use !== "withhold" || order === null) continue;
    const list = byEmployeeId.get(row.employee_id);
    if (list === undefined) byEmployeeId.set(row.employee_id, [order]);
    else list.push(order);
  }
  return { byEmployeeId, notesByEmployeeId, stopsByEmployeeId, readFailed: null };
}

export type { PayRunContext, PayRunResult };

/**
 * GW-100. WA Cares approval letters, the old exempt mark, and hire dates.
 *
 * Shared with the ESD wage file so the check and the filing cannot disagree
 * about who is exempt.
 */
export async function loadWaCaresFacts(employeeIds: readonly string[]): Promise<{
  readonly lettersByEmployeeId: ReadonlyMap<string, WaCaresLetter>;
  readonly flaggedEmployeeIds: ReadonlySet<string>;
  readonly hiredOnByEmployeeId: ReadonlyMap<string, string>;
  readonly readFailed: string | null;
}> {
  const lettersByEmployeeId = new Map<string, WaCaresLetter>();
  const flaggedEmployeeIds = new Set<string>();
  const hiredOnByEmployeeId = new Map<string, string>();
  const out = { lettersByEmployeeId, flaggedEmployeeIds, hiredOnByEmployeeId, readFailed: null };
  if (employeeIds.length === 0) return out;

  const admin = createSupabaseAdminClient();
  const [docs, people] = await Promise.all([
    admin
      .from("employee_documents")
      .select("id, employee_id, status, received_on")
      .in("employee_id", employeeIds)
      .eq("doc_key", WA_CARES_EXEMPTION_DOC_KEY),
    admin.from("employees").select("id, wa_cares_exempt, hire_date").in("id", employeeIds),
  ]);
  const error = docs.error ?? people.error;
  if (error) return { ...out, readFailed: error.message };

  for (const d of (docs.data ?? []) as {
    id: string;
    employee_id: string;
    status: string;
    received_on: string | null;
  }[]) {
    lettersByEmployeeId.set(d.employee_id, {
      documentId: d.id,
      status: d.status,
      startsOn: d.received_on,
    });
  }
  for (const p of (people.data ?? []) as {
    id: string;
    wa_cares_exempt: boolean | null;
    hire_date: string | null;
  }[]) {
    if (p.wa_cares_exempt === true) flaggedEmployeeIds.add(p.id);
    if (p.hire_date) hiredOnByEmployeeId.set(p.id, p.hire_date);
  }
  return out;
}
