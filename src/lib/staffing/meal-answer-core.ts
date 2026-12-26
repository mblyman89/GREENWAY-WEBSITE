/**
 * src/lib/staffing/meal-answer-core.ts   (GW-105)
 *
 * "Did you get your 30-minute meal?" Pure: no database, no clock.
 *
 * Somebody who worked more than 5 hours in a row with no lunch on the clock is
 * asked at clock-out, and the answer is kept on the punch. At 4 and a half
 * hours the register and the Time Clock page say a lunch is due, so it can
 * still be taken in time.
 *
 * Sources: WAC 296-126-092(1) and (2) (30 minutes, no more than 5 hours in a
 * row). Androckitis v. Virginia Mason Medical Center, No. 85502-6-I (Wash. Ct.
 * App.): a missed meal is owed 30 more minutes of pay on top of the time
 * worked. L&I policy ES.C.6.1 question 8: an employee may agree to skip it;
 * those people are not asked.
 *
 * The answer never changes pay by itself.
 */
import { pacificDayKey } from "@/lib/reports/timezone";
import { dayBreakFlags, MEAL_MIN_MINUTES, type BreakFlagCode, type BreakPunch } from "./break-clock-core";

/** "not_asked": the punch was saved while the register was offline. */
export type MealAnswer = "yes" | "no" | "not_asked";

export const MEAL_WARN_MINUTES = 270;
export const MEAL_QUESTION = "Did you get your 30-minute meal?";
export const MEAL_ANSWER_WORDS: Record<MealAnswer, string> = {
  yes: "Said they got a 30-minute meal",
  no: "Said they did not get a 30-minute meal",
  not_asked: "Not asked about a meal (register was offline)",
};

/** What a person may answer. Nobody can type "not_asked". */
export function parseMealAnswer(raw: unknown): "yes" | "no" | null {
  return raw === "yes" || raw === "no" ? raw : null;
}

const ms = (iso: string) => Date.parse(iso);

/** One person's punches from the day their open work punch began, oldest first. */
function shiftOf(punches: readonly BreakPunch[]): BreakPunch[] | null {
  const open = punches.find((p) => p.kind === "work" && !p.clockOutIso);
  if (!open) return null;
  const day = pacificDayKey(open.clockInIso);
  return punches.filter((p) => pacificDayKey(p.clockInIso) === day).sort((a, b) => ms(a.clockInIso) - ms(b.clockInIso));
}

/** True when this clock-out needs an answer: over 5 hours in a row and no 30-minute lunch on the clock. */
export function mealQuestionDue(punches: readonly BreakPunch[], nowIso: string): boolean {
  const shift = shiftOf(punches);
  if (!shift) return false;
  const hadMeal = shift.some((p) => p.kind === "break" && p.reason === "lunch" && p.clockOutIso && ms(p.clockOutIso) - ms(p.clockInIso) >= MEAL_MIN_MINUTES * 60_000);
  return !hadMeal && dayBreakFlags(shift, { nowIso, includeOpenWork: true }).some((f) => f.code === "NO_MEAL_AFTER_5H");
}

/** When this person reaches 4 and a half hours in a row. Null when they are not working. */
export function mealWarnAt(punches: readonly BreakPunch[]): string | null {
  const shift = shiftOf(punches);
  if (!shift) return null;
  let worked = 0;
  let lastEnd: number | null = null;
  for (const p of shift) {
    const start = ms(p.clockInIso);
    const rested = p.kind === "break" ? p.reason === "lunch" && p.clockOutIso !== null && ms(p.clockOutIso) - start >= MEAL_MIN_MINUTES * 60_000 : lastEnd !== null && start - lastEnd >= MEAL_MIN_MINUTES * 60_000;
    if (rested) worked = 0;
    if (p.kind === "work") {
      if (!p.clockOutIso) return new Date(start + MEAL_WARN_MINUTES * 60_000 - worked).toISOString();
      worked += ms(p.clockOutIso) - start;
    }
    if (p.clockOutIso) lastEnd = ms(p.clockOutIso);
  }
  return null;
}

/** The warning to show now, or null. `at` comes from mealWarnAt. */
export function mealWarning(at: string | null | undefined, nowMs: number): string | null {
  if (!at || !Number.isFinite(ms(at)) || nowMs < ms(at)) return null;
  const limit = ms(at) + 30 * 60_000;
  const time = new Date(limit).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
  return nowMs < limit ? `Lunch is due. Start it by ${time}.` : `Lunch is late. It was due by ${time}.`;
}

export type SavedMealAnswer = { readonly employeeId: string; readonly day: string; readonly answer: MealAnswer };

/**
 * Puts the answers into the "no lunch" warnings. Yes takes the warning away:
 * the answer is the record. No keeps it and says what may be owed.
 */
export function withMealAnswers<F extends { readonly employeeId: string; readonly day: string; readonly code: BreakFlagCode; readonly detail: string }>(
  flags: readonly F[],
  answers: readonly SavedMealAnswer[],
): F[] {
  const out: F[] = [];
  for (const f of flags) {
    const mine = f.code === "NO_MEAL_AFTER_5H" ? answers.filter((a) => a.employeeId === f.employeeId && a.day === f.day) : [];
    if (mine.some((a) => a.answer === "no")) out.push({ ...f, detail: `${f.detail}. They said they did not get a meal, so 30 more minutes of pay may be owed` });
    else if (!mine.some((a) => a.answer === "yes")) out.push(f);
  }
  return out;
}

export function __runMealAnswerCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (cond: boolean, msg: string) => {
    if (cond) passed++;
    else {
      failed++;
      console.error(`meal-answer-core FAIL: ${msg}`);
    }
  };
  // 17:00Z in January is 9:00 AM Pacific.
  const at = (h: number, m = 0) => new Date(Date.UTC(2027, 0, 4, 17 + h, m)).toISOString();
  const work = (a: string, b: string | null): BreakPunch => ({ employeeId: "e1", kind: "work", reason: null, clockInIso: a, clockOutIso: b });
  const rest = (reason: string, a: string, b: string): BreakPunch => ({ employeeId: "e1", kind: "break", reason, clockInIso: a, clockOutIso: b });

  ok(mealQuestionDue([work(at(0), null)], at(6)), "six hours straight asks");
  ok(!mealQuestionDue([work(at(0), null)], at(5)), "exactly five hours does not");
  ok(!mealQuestionDue([work(at(0), at(4)), rest("lunch", at(4), at(4, 30)), work(at(4, 30), null)], at(8, 30)), "a 30-minute lunch does not ask");
  ok(mealQuestionDue([work(at(0), at(3)), rest("lunch", at(3), at(3, 20)), work(at(3, 20), null)], at(6)), "a 20-minute lunch asks");
  ok(!mealQuestionDue([work(at(0), at(5, 30)), rest("lunch", at(5, 30), at(6)), work(at(6), null)], at(8)), "a late lunch was still a lunch");
  ok(!mealQuestionDue([], at(6)), "nobody on the clock is not asked");

  ok(mealWarnAt([work(at(0), null)]) === at(4, 30), "warned at four and a half hours");
  ok(mealWarnAt([work(at(0), at(3)), rest("lunch", at(3), at(3, 30)), work(at(3, 30), null)]) === at(8), "a lunch starts the count again");
  ok(mealWarnAt([work(at(0), at(2)), rest("other", at(2), at(2, 10)), work(at(2, 10), null)]) === at(4, 40), "a short other break does not");
  ok(mealWarnAt([work(at(0), at(4))]) === null, "nothing for somebody who left");
  ok(mealWarning(at(4, 30), ms(at(4, 29))) === null, "quiet before then");
  ok(mealWarning(at(4, 30), ms(at(4, 30))) === "Lunch is due. Start it by 2:00 PM.", "says by when");
  ok(mealWarning(at(4, 30), ms(at(5))) === "Lunch is late. It was due by 2:00 PM.", "says when it is late");

  const flag = { employeeId: "e1", day: "2027-01-04", code: "NO_MEAL_AFTER_5H" as const, detail: "6h 0m worked in a row with no lunch" };
  const ans = (answer: MealAnswer, day = "2027-01-04"): SavedMealAnswer => ({ employeeId: "e1", day, answer });
  ok(withMealAnswers([flag], [ans("yes")]).length === 0, "yes takes the warning away");
  ok(withMealAnswers([flag], [ans("no")])[0]!.detail.includes("30 more minutes of pay may be owed"), "no says what may be owed");
  ok(withMealAnswers([flag], [ans("not_asked"), ans("yes", "2027-01-05")]).length === 1, "not asked and another day change nothing");
  ok(withMealAnswers([{ ...flag, code: "MEAL_UNDER_30" as const }], [ans("yes")]).length === 1, "other warnings stay");
  ok(parseMealAnswer("not_asked") === null && parseMealAnswer("yes") === "yes", "only yes and no can be typed");
  return { passed, failed };
}
