/**
 * src/lib/payroll/pay-rate-core.ts   (GW-140)   -   PURE
 *
 * Which hourly rate belongs to which day, and whether a raise may be saved.
 *
 * Two rates in one workweek: each hour is paid at its own rate, and overtime
 * uses the weighted average of the week (29 CFR 778.115). Every rate is kept at
 * least three years (WAC 296-126-050(2)(a)), so an old one is closed with an
 * end date and never changed.
 *
 * READING employee_pay
 *   - The current row is the newest rate. It may start in the future.
 *   - A row with an end date was in force on those days.
 *   - A row that is neither was a typing mistake that got replaced. Not a rate.
 */
import { addPacificDays } from "@/lib/reports/timezone";

export type DatedRate = {
  readonly startsOn: string;
  /** Last day of this rate. Null for the newest one. */
  readonly endsOn: string | null;
  readonly milliCents: number;
};

export type PayRateRow = {
  readonly employee_id: string;
  readonly basis: string | null;
  readonly hourly_rate_milli_cents: number | string | null;
  readonly effective_from?: string | null;
  readonly effective_to?: string | null;
  readonly is_current?: boolean | null;
};

/** One person's hourly rates, oldest first. */
export function datedRates(rows: readonly PayRateRow[]): DatedRate[] {
  return rows
    .filter((r) => r.basis !== "salary" && r.hourly_rate_milli_cents !== null && (r.is_current === true || Boolean(r.effective_to)))
    .map((r) => ({ startsOn: r.effective_from ?? "0001-01-01", endsOn: r.is_current === true ? null : (r.effective_to as string), milliCents: Number(r.hourly_rate_milli_cents) }))
    .sort((a, b) => (a.endsOn ?? "9999").localeCompare(b.endsOn ?? "9999"));
}

/** The rate for a day. A day before the first rate gets the first rate. Null when there is none. */
export function rateOnDay(rates: readonly DatedRate[], day: string): number | null {
  const hit = rates.find((r) => r.endsOn === null || day <= r.endsOn);
  return hit?.milliCents ?? null;
}

const usd = (milliCents: number) => `$${(milliCents / 100_000).toFixed(4).replace(/0{1,2}$/, "")}`;

export type RaiseCheck = { readonly ok: true; readonly kind: "raise" | "correction" } | { readonly ok: false; readonly error: string };

/** May this rate start on this day? Paydays already in the books are checked by planRateChange. */
export function checkRaise(args: {
  readonly name: string;
  readonly rates: readonly DatedRate[];
  readonly newMilliCents: number | null;
  readonly startsOn: string;
  readonly today: string;
  /** The Washington minimum wage on the start day. Null when it is not on file. */
  readonly minimumMilliCents: number | null;
}): RaiseCheck {
  const no = (error: string): RaiseCheck => ({ ok: false, error: `${args.name}: ${error}` });
  const now = args.rates[args.rates.length - 1];
  if (!now || now.endsOn !== null) return no("no hourly rate is on file yet. Use Set up on the list above.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.startsOn) || addPacificDays(args.startsOn, 0) !== args.startsOn) return no("pick the first day of the new rate.");
  if (args.newMilliCents === null || !Number.isInteger(args.newMilliCents) || args.newMilliCents <= 0) return no("type the new hourly rate, like 18.50.");
  if (args.newMilliCents > 20_000_000) return no(`${usd(args.newMilliCents)} an hour looks like a typing mistake. The most this accepts is $200.00.`);
  if (args.startsOn > addPacificDays(args.today, 366)) return no("the start day is more than a year away.");
  if (args.startsOn < now.startsOn) return no(`a rate starting ${now.startsOn} is already on file, so a new one cannot start before it.`);
  const before = args.rates.length > 1 ? args.rates[args.rates.length - 2] : null;
  if (before?.endsOn && args.startsOn <= before.endsOn) return no(`the start day has to be after ${before.endsOn}.`);
  if (args.newMilliCents === now.milliCents) return no(`${usd(now.milliCents)} is already the rate.`);
  if (args.minimumMilliCents === null) return no(`the Washington minimum wage for ${args.startsOn} is not on file, so the rate cannot be checked.`);
  if (args.newMilliCents < args.minimumMilliCents) return no(`${usd(args.newMilliCents)} is under the Washington minimum wage of ${usd(args.minimumMilliCents)} on ${args.startsOn}.`);
  if (args.startsOn === now.startsOn) return { ok: true, kind: "correction" };
  if (args.newMilliCents < now.milliCents && args.startsOn <= args.today) return no("a lower rate can only start on a day after today, because hours already worked were worked at the higher rate.");
  return { ok: true, kind: "raise" };
}

export type RatePeriod = { readonly id: string; readonly label: string; readonly endDate: string; readonly payDate: string; readonly status: "planned" | "approved" | "locked" };

/** Every period with a day on or after the start changes. One already paid stops the raise. */
export function planRateChange(args: {
  readonly startsOn: string;
  readonly periods: readonly RatePeriod[];
  readonly postedPayDates: ReadonlySet<string>;
}): { readonly ok: true; readonly reopenIds: readonly string[] } | { readonly ok: false; readonly error: string } {
  const touched = args.periods.filter((p) => p.endDate >= args.startsOn);
  const paid = touched.filter((p) => p.status === "locked" || args.postedPayDates.has(p.payDate)).sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
  if (paid) {
    return {
      ok: false,
      error: `${paid.label} is already paid and in the books. Start the new rate on ${addPacificDays(paid.endDate, 1)} or later, or void that payroll first. Nothing was changed.`,
    };
  }
  return { ok: true, reopenIds: touched.filter((p) => p.status === "approved").map((p) => p.id) };
}

/** The first day, today or later, this person would be under the minimum wage. */
export function firstDayUnderMinimum(
  rates: readonly DatedRate[],
  days: readonly { readonly day: string; readonly minimumMilliCents: number }[],
): { readonly day: string; readonly minimumMilliCents: number } | null {
  return [...days].sort((a, b) => a.day.localeCompare(b.day)).find((d) => {
    const r = rateOnDay(rates, d.day);
    return r !== null && r < d.minimumMilliCents;
  }) ?? null;
}

export function __runPayRateTests(): { passed: number; failed: number } {
  let passed = 0;
  const ok = (what: string, cond: boolean) => {
    if (!cond) throw new Error(`pay-rate-core: ${what}`);
    passed += 1;
  };
  const row = (rate: number | null, from: string, to: string | null, cur: boolean, basis = "hourly"): PayRateRow => ({ employee_id: "e", basis, hourly_rate_milli_cents: rate, effective_from: from, effective_to: to, is_current: cur });
  const one = datedRates([row(1_713_000, "2025-03-01", null, true)]);
  const two = datedRates([row(1_773_000, "2027-01-01", null, true), row(1_713_000, "2025-03-01", "2026-12-31", false), row(9_900_000, "2025-03-01", null, false)]);
  ok("one rate covers every day", rateOnDay(one, "2024-01-01") === 1_713_000 && rateOnDay(one, "2030-01-01") === 1_713_000);
  ok("a replaced typing mistake is not a rate", two.length === 2);
  ok("the last day of the old rate", rateOnDay(two, "2026-12-31") === 1_713_000);
  ok("the first day of the new rate", rateOnDay(two, "2027-01-01") === 1_773_000);
  ok("before the first rate", rateOnDay(two, "2020-01-01") === 1_713_000);
  ok("salary has no hourly rate", datedRates([row(null, "2025-01-01", null, true, "salary")]).length === 0 && rateOnDay([], "2027-01-01") === null);
  ok("numbers sent as text are read", datedRates([{ ...row(null, "2025-01-01", null, true), hourly_rate_milli_cents: "1800000" }])[0].milliCents === 1_800_000);

  const c = (o: Partial<Parameters<typeof checkRaise>[0]> = {}) =>
    checkRaise({ name: "Dana", rates: one, newMilliCents: 1_773_000, startsOn: "2027-01-01", today: "2026-12-26", minimumMilliCents: 1_773_000, ...o });
  const kind = (r: RaiseCheck) => (r.ok ? r.kind : "no");
  ok("a raise", kind(c()) === "raise");
  ok("same start day corrects", kind(c({ startsOn: "2025-03-01" })) === "correction");
  ok("no rate on file", kind(c({ rates: [] })) === "no");
  ok("blank rate", kind(c({ newMilliCents: null })) === "no");
  ok("a slipped decimal", kind(c({ newMilliCents: 177_300_000 })) === "no");
  ok("not a day", kind(c({ startsOn: "2027-02-30" })) === "no" && kind(c({ startsOn: "" })) === "no");
  ok("too far away", kind(c({ startsOn: "2029-01-01" })) === "no");
  ok("before the newest rate", kind(c({ rates: two, startsOn: "2026-12-15", newMilliCents: 1_800_000 })) === "no");
  ok("inside a closed rate", kind(c({ rates: datedRates([row(1_713_000, "2025-03-01", "2026-12-31", false), row(1_773_000, "2025-03-01", null, true)]), startsOn: "2026-12-15", newMilliCents: 1_800_000 })) === "no");
  ok("no change", kind(c({ newMilliCents: 1_713_000, minimumMilliCents: 1_713_000 })) === "no");
  ok("under the minimum", kind(c({ newMilliCents: 1_772_900 })) === "no");
  ok("minimum unknown", kind(c({ minimumMilliCents: null })) === "no");
  ok("a cut only from tomorrow", kind(c({ newMilliCents: 1_700_000, minimumMilliCents: 1_600_000, startsOn: "2026-12-26" })) === "no" && kind(c({ newMilliCents: 1_700_000, minimumMilliCents: 1_600_000, startsOn: "2026-12-27" })) === "raise");

  const per = (id: string, endDate: string, payDate: string, status: RatePeriod["status"]): RatePeriod => ({ id, label: id, endDate, payDate, status });
  const ps = [per("a", "2026-12-20", "2026-12-25", "locked"), per("b", "2027-01-03", "2027-01-08", "approved"), per("c", "2027-01-17", "2027-01-22", "planned")];
  const plan = (startsOn: string, posted: string[] = []) => planRateChange({ startsOn, periods: ps, postedPayDates: new Set(posted) });
  const p1 = plan("2027-01-01");
  ok("an approved period loses its approval", p1.ok && p1.reopenIds.join() === "b");
  const p2 = plan("2027-01-01", ["2027-01-08"]);
  ok("a paid period stops it and says when", !p2.ok && p2.error.includes("2027-01-04"));
  ok("a locked period stops it", !plan("2026-12-20").ok);
  ok("later is fine", plan("2027-01-04", ["2027-01-08"]).ok);

  const mins = [{ day: "2027-01-01", minimumMilliCents: 1_773_000 }, { day: "2026-12-26", minimumMilliCents: 1_713_000 }];
  ok("under from January 1", firstDayUnderMinimum(one, mins)?.day === "2027-01-01");
  ok("raise on file, nothing to do", firstDayUnderMinimum(two, mins) === null);
  return { passed, failed: 0 };
}
