/**
 * src/lib/payroll/pay-run-sick-core.ts   (GW-071)   -   PURE
 *
 * Approved sick leave goes on the paycheck, once. Hours worked earn sick leave,
 * once. This file decides both; the store reads and writes.
 *
 * The owner's words: "I use the legally required minimum, it's easier that way,
 * I give extra on demand, I don't want to try and figure out a complex formula
 * to accumulate sick time."
 *
 * WHICH PAYDAY OWES A DAY OF LEAVE
 *   - Sage paid everything before the first pay period this system pays.
 *   - A payroll that is already posted keeps exactly the rows it was posted with.
 *   - Otherwise a payday owes every approved row not yet paid, dated on or before
 *     its last day. Leave approved late is caught up on the next payday.
 *
 * RATES: the greater of the person's normal rate or the state minimum wage on
 * the day used (WAC 296-128-670). Priced by sick-leave-core, not here.
 *
 * EARNING: worked hours only, any part of a minute rounded UP, so nobody ever
 * earns less than one hour for every forty (WAC 296-128-620).
 */
import {
  accrueForPeriod,
  computeBalance,
  sickLeavePayCents,
  sickLeaveRateOfPay,
  STATUTORY_USABLE_AFTER_DAYS,
  validatePolicy,
  type SickLeaveLedgerEntry,
  type SickLeavePolicy,
  type SickLeaveResult,
} from "./sick-leave-core";

export type UsageRow = {
  readonly id: string;
  readonly employeeId: string;
  readonly usedOn: string;
  /** Whole minutes taken, positive. */
  readonly minutes: number;
  /** The pay period that paid it. Null when nobody has. */
  readonly payPeriodId: string | null;
};

/** The approved leave this payday has to pay. */
export function usageOwed(
  rows: readonly UsageRow[],
  period: { readonly id: string; readonly endDate: string; readonly alreadyPosted: boolean },
  firstDayPaidHere: string,
): UsageRow[] {
  return rows
    .filter((r) => {
      if (r.payPeriodId !== null) return r.payPeriodId === period.id;
      if (period.alreadyPosted) return false;
      return r.usedOn >= firstDayPaidHere && r.usedOn <= period.endDate;
    })
    .sort((a, b) => a.usedOn.localeCompare(b.usedOn) || a.id.localeCompare(b.id));
}

export type PaidSickRow = {
  readonly id: string;
  readonly minutes: number;
  /** Null when the person is on salary: the day is already in the salary. */
  readonly rateMilliCentsPerHour: number | null;
  readonly cents: number;
};

export type SickPayForPerson = {
  readonly rows: readonly PaidSickRow[];
  readonly minutes: number;
  readonly cents: number;
  /** The one rate used. Null when more than one, or on salary. */
  readonly rateMilliCentsPerHour: number | null;
  /** Leave dated before this pay period began. */
  readonly caughtUpMinutes: number;
};

export type MinimumWageAnswer = Parameters<typeof sickLeaveRateOfPay>[0]["minimumWage"];

export function priceSickLeave(args: {
  readonly rows: readonly UsageRow[];
  readonly basis: "hourly" | "salary";
  readonly hourlyRateMilliCents: number | null;
  /** GW-140. The rate on each day, when a person has had more than one. */
  readonly rateOn?: (day: string) => number | null;
  readonly minimumWageOn: (day: string) => MinimumWageAnswer;
  readonly periodStart: string;
}): SickLeaveResult<SickPayForPerson> {
  const priced: PaidSickRow[] = [];
  for (const r of args.rows) {
    if (args.basis === "salary") {
      priced.push({ id: r.id, minutes: r.minutes, rateMilliCentsPerHour: null, cents: 0 });
      continue;
    }
    const rate = sickLeaveRateOfPay({
      normalHourlyMilliCents: args.rateOn?.(r.usedOn) ?? args.hourlyRateMilliCents,
      minimumWage: args.minimumWageOn(r.usedOn),
      usedOn: r.usedOn,
    });
    if (!rate.ok) return rate;
    const perHour = rate.value.rateMilliCentsPerHour;
    priced.push({ id: r.id, minutes: r.minutes, rateMilliCentsPerHour: perHour, cents: sickLeavePayCents(r.minutes, perHour) });
  }
  const rates = new Set(priced.map((p) => p.rateMilliCentsPerHour));
  return {
    ok: true,
    value: {
      rows: priced,
      minutes: priced.reduce((s, p) => s + p.minutes, 0),
      cents: priced.reduce((s, p) => s + p.cents, 0),
      rateMilliCentsPerHour: rates.size === 1 ? [...rates][0] : null,
      caughtUpMinutes: args.rows.filter((r) => r.usedOn < args.periodStart).reduce((s, r) => s + r.minutes, 0),
    },
  };
}

/**
 * Minutes earned on this payday from its worked hours, any part of a minute
 * rounded UP. Each payday is then at or above one in forty by itself.
 */
export function minutesEarned(hundredthHours: number, policy: SickLeavePolicy): SickLeaveResult<number> {
  const a = accrueForPeriod(hundredthHours, policy);
  if (!a.ok) return a;
  return { ok: true, value: Math.ceil((Math.max(0, hundredthHours) * (policy.accrualHundredthMinutesPerHour ?? 0)) / 10_000) };
}

/** What a pay statement says about sick leave. WAC 296-128-755: earned, used, available. */
export type SickStatement = { readonly earnedMinutes: number; readonly usedMinutes: number; readonly availableMinutes: number };

export function sickStatement(
  entries: readonly SickLeaveLedgerEntry[],
  period: { readonly start: string; readonly end: string },
): SickStatement {
  const upTo = entries.filter((e) => e.effectiveDate <= period.end);
  const inPeriod = upTo.filter((e) => e.effectiveDate >= period.start);
  return {
    // Everything added: earned, given, brought over, and corrections up or down.
    earnedMinutes: inPeriod.filter((e) => e.entryKind !== "usage" && (e.minutes > 0 || e.entryKind === "correction")).reduce((s, e) => s + e.minutes, 0),
    usedMinutes: inPeriod.filter((e) => e.minutes < 0 && e.entryKind !== "correction").reduce((s, e) => s - e.minutes, 0),
    availableMinutes: computeBalance(upTo).totalMinutes,
  };
}

/**
 * Hours for the ESD files: hours worked plus paid sick hours (WAC 192-310-040(1),
 * (2)). L&I counts worked hours only. Kept in whole numbers until the one
 * division, so 80 hours is 80 and never 80.0000001, which ESD's "next higher
 * whole number" would turn into 81.
 */
export const esdHours = (workedHundredthHours: number, paidSickMinutes: number): number =>
  (workedHundredthHours * 3 + paidSickMinutes * 5) / 300;

/* ------------------------------------------------- what the owner types in -- */

export type LedgerEntryPlan =
  | {
      readonly ok: true;
      readonly entry: {
        readonly employee_id: string;
        readonly entry_kind: "carry_in" | "award" | "correction";
        readonly minutes: number;
        readonly entry_date: string;
        readonly reason: string;
      };
    }
  | { readonly ok: false; readonly problems: readonly string[] };

const HOURS = /^(-)?(\d{1,3})(?:\.(\d{1,2}))?$/;

/** "12.5" to 750 minutes. Null when it is not plain hours. */
export function hoursToMinutes(raw: string): number | null {
  const m = HOURS.exec(raw.trim());
  if (!m) return null;
  const hundredths = Number(m[2]) * 100 + Number((m[3] ?? "0").padEnd(2, "0"));
  return (m[1] ? -1 : 1) * Math.round((hundredths * 60) / 100);
}

/** One hand-made entry: a balance brought from Sage, extra hours, or a correction. */
export function planLedgerEntry(input: {
  readonly employeeId: string;
  readonly kind: string;
  readonly hours: string;
  readonly reason: string;
  readonly today: string;
  /** First day of the first pay period paid here. */
  readonly firstDayPaidHere: string;
  readonly dayBefore: (iso: string) => string;
}): LedgerEntryPlan {
  const problems: string[] = [];
  if (!input.employeeId) problems.push("Pick a person.");
  if (!["carry_in", "award", "correction"].includes(input.kind)) problems.push("Pick what this entry is.");
  const minutes = hoursToMinutes(input.hours);
  if (minutes === null) problems.push("Type the hours as a number, like 12 or 12.5.");
  else if (minutes === 0) problems.push("The hours cannot be zero. Leave somebody with no balance alone.");
  else if (minutes < 0 && input.kind !== "correction") problems.push("Only a correction can take hours away.");
  const typed = input.reason.trim();
  if (input.kind !== "carry_in" && typed.length < 3) problems.push("Write a short reason, so you know later why the hours changed.");
  if (problems.length > 0 || minutes === null) return { ok: false, problems };
  const opening = input.kind === "carry_in";
  return {
    ok: true,
    entry: {
      employee_id: input.employeeId,
      entry_kind: input.kind as "carry_in" | "award" | "correction",
      minutes,
      entry_date: opening ? input.dayBefore(input.firstDayPaidHere) : input.today,
      reason: opening ? "Opening balance from Sage." : typed,
    },
  };
}

/** public.sick_leave_policy, as saved. */
export type PolicyRow = {
  readonly accrual_hundredth_minutes_per_hour: number | null;
  readonly carryover_cap_minutes: number | null;
  readonly usable_after_days: number | null;
  readonly usage_increment_minutes: number | null;
  readonly verification_after_days: number | null;
  readonly verification_required: boolean | null;
};

/** The policy form. sick-leave-core's validatePolicy holds the legal limits. */
export function planPolicy(input: {
  readonly hoursWorkedPerHourEarned: string;
  readonly carryoverHours: string;
  readonly usableAfterDays: string;
  readonly incrementMinutes: string;
  /** "no", or the number of days a note may be asked for after. */
  readonly noteAfterDays: string;
}): { readonly ok: true; readonly row: PolicyRow } | { readonly ok: false; readonly problems: readonly string[] } {
  const whole = (raw: string) => (/^\d{1,4}$/.test(raw.trim()) ? Number(raw.trim()) : null);
  const per = whole(input.hoursWorkedPerHourEarned);
  const carry = whole(input.carryoverHours);
  const days = whole(input.usableAfterDays);
  const step = whole(input.incrementMinutes);
  const asksForNote = input.noteAfterDays.trim() !== "no";
  const note = asksForNote ? whole(input.noteAfterDays) : null;
  const problems: string[] = [];
  if (per === null || per === 0) problems.push("Type how many hours of work earn one hour of sick leave, like 40.");
  if (carry === null) problems.push("Type the hours that carry into the next year, like 40.");
  if (days === null || days > STATUTORY_USABLE_AFTER_DAYS) problems.push("The wait before a new hire can use sick leave is 0 to 90 days.");
  if (step === null || step === 0) problems.push("Pick the smallest amount of sick leave somebody can take.");
  if (asksForNote && note === null) problems.push("Pick whether you ask for a note.");
  if (problems.length > 0 || per === null || carry === null) return { ok: false, problems };
  const row: PolicyRow = {
    // 60 minutes earned for each `per` hours, rounded UP so it is never below the law.
    accrual_hundredth_minutes_per_hour: Math.ceil(6_000 / per),
    carryover_cap_minutes: carry * 60,
    usable_after_days: days,
    usage_increment_minutes: step,
    verification_after_days: note,
    verification_required: asksForNote,
  };
  const legal = validatePolicy({
    accrualHundredthMinutesPerHour: row.accrual_hundredth_minutes_per_hour,
    carryoverCapMinutes: row.carryover_cap_minutes,
    usableAfterDays: row.usable_after_days,
    usageIncrementMinutes: row.usage_increment_minutes,
    verificationAfterDays: row.verification_after_days,
    verificationRequired: row.verification_required,
  });
  return legal.ok ? { ok: true, row } : { ok: false, problems: legal.refusals.map((x) => `${x.message} ${x.fix}`) };
}

/* ------------------------------------------------------------- self-test --- */

export function __runPayRunSickCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`   pay-run-sick-core: ${name}`);
    }
  };
  const row = (id: string, usedOn: string, payPeriodId: string | null = null, minutes = 480): UsageRow => ({ id, employeeId: "e", usedOn, minutes, payPeriodId });
  const A = { id: "A", endDate: "2027-01-03", alreadyPosted: false };
  const B = { id: "B", endDate: "2027-01-17", alreadyPosted: false };
  const first = "2026-12-21";
  const ids = (r: UsageRow[]) => r.map((x) => x.id).join();

  ok("approved leave is owed on its payday", ids(usageOwed([row("x", "2026-12-28")], A, first)) === "x");
  ok("paid leave is never owed on a second one", ids(usageOwed([row("x", "2026-12-28", "A")], B, first)) === "");
  ok("a paid row stays on the payday that paid it", ids(usageOwed([row("x", "2026-12-28", "A")], { ...A, alreadyPosted: true }, first)) === "x");
  ok("leave approved after posting waits for the next payday", ids(usageOwed([row("x", "2026-12-28")], { ...A, alreadyPosted: true }, first)) === "" && ids(usageOwed([row("x", "2026-12-28")], B, first)) === "x");
  ok("days Sage paid are not paid again", ids(usageOwed([row("x", "2026-12-02")], A, first)) === "");
  ok("a future day is not owed yet", ids(usageOwed([row("x", "2027-01-04")], A, first)) === "");

  const mw = () => ({ ok: true as const, value: 1_713_000 });
  const price = (o: Partial<Parameters<typeof priceSickLeave>[0]>) =>
    priceSickLeave({ rows: [row("x", "2026-12-28")], basis: "hourly", hourlyRateMilliCents: 2_000_000, minimumWageOn: mw, periodStart: first, ...o });
  const p = price({});
  ok("8 hours at $20 is $160", p.ok && p.value.cents === 16_000 && p.value.minutes === 480 && p.value.rateMilliCentsPerHour === 2_000_000 && p.value.caughtUpMinutes === 0);
  const low = price({ hourlyRateMilliCents: 1_600_000 });
  ok("never below the minimum wage", low.ok && low.value.rateMilliCentsPerHour === 1_713_000);
  const sal = price({ basis: "salary", hourlyRateMilliCents: null });
  ok("a salary already holds the day", sal.ok && sal.value.cents === 0 && sal.value.minutes === 480 && sal.value.rateMilliCentsPerHour === null);
  ok("no rate is refused", !price({ hourlyRateMilliCents: null }).ok);
  const late = price({ periodStart: "2027-01-04" });
  ok("caught-up leave is counted", late.ok && late.value.caughtUpMinutes === 480);
  const none = price({ rows: [] });
  ok("nobody sick, nothing paid", none.ok && none.value.cents === 0 && none.value.rows.length === 0);

  const policy = (rate: number | null): SickLeavePolicy => ({ accrualHundredthMinutesPerHour: rate, carryoverCapMinutes: 2400, usableAfterDays: 90, usageIncrementMinutes: 15, verificationAfterDays: null, verificationRequired: false });
  const e = (h: number) => {
    const r = minutesEarned(h, policy(150));
    return r.ok ? r.value : -1;
  };
  ok("80 hours worked earns 120 minutes", e(8_000) === 120);
  ok("odd hours never earn less than one in forty", [7_853, 6_101, 7_999, 1, 67, 8_047, 33].every((h) => e(h) * 100 >= (h * 150) / 100 && e(h) * 100 < (h * 150) / 100 + 100));
  ok("no hours, nothing earned", e(0) === 0);
  ok("no rate on file is refused, not zero", !minutesEarned(8_000, policy(null)).ok && !minutesEarned(8_000, policy(149)).ok);

  const le = (entryKind: SickLeaveLedgerEntry["entryKind"], minutes: number, effectiveDate: string): SickLeaveLedgerEntry => ({ id: "i", entryKind, minutes, effectiveDate, drawnFrom: entryKind === "usage" ? "statutory" : null });
  const st = sickStatement([le("carry_in", 600, "2026-12-20"), le("accrual", 120, "2027-01-03"), le("usage", -480, "2026-12-28"), le("accrual", 120, "2027-01-17")], { start: "2026-12-21", end: "2027-01-03" });
  ok("statement: earned, used, available", st.earnedMinutes === 120 && st.usedMinutes === 480 && st.availableMinutes === 240);

  ok("ESD hours: 72 worked and 8 sick is exactly 80", esdHours(7_200, 480) === 80 && Math.ceil(esdHours(7_200, 480)) === 80);
  ok("ESD hours: a part hour stays a part hour", Math.ceil(esdHours(7_201, 480)) === 81 && esdHours(0, 90) === 1.5);

  ok("typed hours", hoursToMinutes("12.5") === 750 && hoursToMinutes("8") === 480 && hoursToMinutes("-1.25") === -75 && hoursToMinutes("0.1") === 6 && hoursToMinutes("abc") === null && hoursToMinutes("") === null && hoursToMinutes("1:30") === null);
  const entry = (o: object) => planLedgerEntry({ employeeId: "e", kind: "carry_in", hours: "10", reason: "", today: "2027-01-05", firstDayPaidHere: first, dayBefore: () => "2026-12-20", ...o });
  const c = entry({});
  ok("opening balance is dated the day before we take over", c.ok && c.entry.entry_date === "2026-12-20" && c.entry.minutes === 600);
  ok("extra hours need a reason", !entry({ kind: "award" }).ok && entry({ kind: "award", reason: "covered a shift" }).ok);
  ok("only a correction goes down", !entry({ kind: "award", hours: "-2", reason: "abc" }).ok && entry({ kind: "correction", hours: "-2", reason: "typed twice" }).ok);
  ok("nobody picked, zero hours, unknown kind are refused", !entry({ employeeId: "" }).ok && !entry({ hours: "0" }).ok && !entry({ kind: "usage" }).ok);

  const pol = (o: object = {}) => planPolicy({ hoursWorkedPerHourEarned: "40", carryoverHours: "40", usableAfterDays: "90", incrementMinutes: "15", noteAfterDays: "no", ...o });
  const minimum = pol();
  ok("the legal minimum saves", minimum.ok && minimum.row.accrual_hundredth_minutes_per_hour === 150 && minimum.row.carryover_cap_minutes === 2400 && minimum.row.verification_required === false && minimum.row.verification_after_days === null);
  const odd = pol({ hoursWorkedPerHourEarned: "35" });
  ok("an odd rate is rounded up", odd.ok && odd.row.accrual_hundredth_minutes_per_hour === 172);
  ok("below the law is refused", !pol({ hoursWorkedPerHourEarned: "41" }).ok && !pol({ carryoverHours: "39" }).ok && !pol({ usableAfterDays: "91" }).ok && !pol({ incrementMinutes: "61" }).ok && !pol({ noteAfterDays: "3" }).ok);
  ok("blank answers are refused", !pol({ hoursWorkedPerHourEarned: "" }).ok && !pol({ noteAfterDays: "" }).ok && pol({ noteAfterDays: "4" }).ok);
  return { passed, failed };
}
