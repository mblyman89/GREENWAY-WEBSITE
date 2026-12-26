/**
 * src/lib/staffing/lunch-choice-core.ts   (GW-155)
 *
 * Working through lunch. Pure: no database, no clock.
 *
 * Washington lets an employee give up the meal break if the employee and the
 * employer both agree, and the employee can take it back at any time (L&I
 * policy ES.C.6.1, question 8). So two things must both say yes: the store
 * switch and the person. The paid 10-minute rest breaks can never be given up
 * (question 9), and nothing here touches them.
 *
 * This never changes pay. Time on the clock is paid; a lunch somebody clocks
 * out for is not. All it does is stop the "no lunch" warning for a person who
 * asked to work through it.
 */
import type { BreakFlagCode } from "./break-clock-core";

export type LunchChoiceRow = {
  readonly savedSeq: number;
  /** Null is the store switch. */
  readonly employeeId: string | null;
  readonly skipsLunch: boolean;
  readonly fromDay: string;
  readonly signedOn: string | null;
  readonly note: string;
  readonly setByName: string;
};

/** The last saved row for this person (null = the store) that has started by this day. */
export function lunchChoiceOn(rows: readonly LunchChoiceRow[], employeeId: string | null, day: string): LunchChoiceRow | null {
  let found: LunchChoiceRow | null = null;
  for (const r of rows) {
    if (r.employeeId === employeeId && r.fromDay <= day && (found === null || r.savedSeq > found.savedSeq)) found = r;
  }
  return found;
}

/** Both the store and the person must have said yes by that day. */
export function worksThroughLunch(rows: readonly LunchChoiceRow[], employeeId: string, day: string): boolean {
  return lunchChoiceOn(rows, null, day)?.skipsLunch === true && lunchChoiceOn(rows, employeeId, day)?.skipsLunch === true;
}

/**
 * Takes out the two warnings a person gave up: no lunch, and a lunch after the
 * 5th hour. A lunch under 30 minutes stays, because it can be paid time. An
 * open break stays, because the hours are wrong until it is closed.
 */
export function withoutAgreedLunches<F extends { readonly employeeId: string; readonly day: string; readonly code: BreakFlagCode }>(
  flags: readonly F[],
  rows: readonly LunchChoiceRow[],
): F[] {
  return flags.filter((f) => !((f.code === "NO_MEAL_AFTER_5H" || f.code === "MEAL_LATE_START") && worksThroughLunch(rows, f.employeeId, f.day)));
}

export const LUNCH_FACTS: readonly { readonly text: string; readonly source: string }[] = [
  { text: "An employee may give up the lunch break if you both agree. It has to be their choice. You can say no, but you can't make them skip it.", source: "WAC 296-126-092, L&I policy ES.C.6.1 question 8" },
  { text: "They can change their mind at any time. Then the agreement is over and they get the lunch.", source: "L&I policy ES.C.6.1 question 8" },
  { text: "L&I recommends getting the request in writing. It is not required.", source: "L&I policy ES.C.6.1 question 8" },
  { text: "Nobody can give up the paid 10-minute rest break for each 4 hours worked. No one may work more than 3 hours without one.", source: "WAC 296-126-092(4), L&I policy ES.C.6.1 question 9" },
  { text: "Time worked through lunch is paid and counts toward overtime after 40 hours in a week.", source: "WAC 296-126-002(8), RCW 49.46.130" },
];

/** What the employee signs. */
export const LUNCH_REQUEST_LINES: readonly string[] = [
  "Washington law gives me a meal break of at least 30 minutes when I work more than five hours (WAC 296-126-092).",
  "I am asking to work through that meal break. This is my own choice. Nobody required it.",
  "I will be paid for the time, and it counts toward overtime.",
  "I can still take a lunch on any day by clocking out for it.",
  "I can change my mind at any time by telling a manager. Then this request is over.",
  "I still get my paid 10-minute rest breaks. This request does not change them.",
];

export type LunchChoice =
  | { readonly ok: true; readonly employeeId: string | null; readonly skipsLunch: boolean; readonly fromDay: string; readonly signedOn: string | null; readonly note: string }
  | { readonly ok: false; readonly message: string };

const DAY = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const realDay = (d: string) => DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

export function checkLunchChoice(input: {
  /** "store" or an employee id. */
  readonly who: string;
  readonly lunch: string;
  readonly fromDay: string;
  readonly signedOn: string;
  readonly note: string;
  readonly theyAsked: boolean;
  readonly today: string;
  readonly isOwner: boolean;
  readonly activeEmployeeIds: readonly string[];
  readonly rows: readonly LunchChoiceRow[];
}): LunchChoice {
  const no = (message: string): LunchChoice => ({ ok: false, message });
  if (input.lunch !== "skip" && input.lunch !== "normal") return no("Pick lunch break or work through lunch.");
  const skipsLunch = input.lunch === "skip";
  const employeeId = input.who === "store" ? null : input.who;
  if (employeeId !== null && !input.activeEmployeeIds.includes(employeeId)) return no("Pick a person who works here now.");
  // Giving a lunch back is the employee's right, so any manager may record it.
  if (!input.isOwner && (employeeId === null || skipsLunch)) return no("Only the owner can turn lunch breaks off. A manager can turn one back on.");
  if (!realDay(input.fromDay)) return no("Pick the first day.");
  if (input.fromDay < input.today) return no("Pick today or a later day. An agreement can't be made for days already worked.");
  if (employeeId !== null && skipsLunch && !input.theyAsked) return no("Check the box that says they asked for this. It has to be their choice.");
  const signedOn = input.signedOn.trim() === "" ? null : input.signedOn.trim();
  if (signedOn !== null) {
    if (employeeId === null || !skipsLunch) return no("A signed date only goes with a person who asked to work through lunch.");
    if (!realDay(signedOn) || signedOn > input.today) return no("The signed date must be today or earlier.");
  }
  const note = input.note.trim().replace(/\s+/g, " ");
  if (note.length < 3 || note.length > 300) return no("Write a short note, 3 to 300 letters.");
  const now = lunchChoiceOn(input.rows, employeeId, input.fromDay);
  const later = input.rows.some((r) => r.employeeId === employeeId && r.fromDay > input.fromDay);
  if ((now?.skipsLunch ?? false) === skipsLunch && !later && (signedOn === null || signedOn === now?.signedOn)) {
    return no("It is already set that way for that day. Nothing was changed.");
  }
  return { ok: true, employeeId, skipsLunch, fromDay: input.fromDay, signedOn, note };
}

export function __runLunchChoiceCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`  FAIL - lunch-choice-core: ${m}`);
    }
  };
  const row = (savedSeq: number, employeeId: string | null, skipsLunch: boolean, fromDay: string): LunchChoiceRow => ({ savedSeq, employeeId, skipsLunch, fromDay, signedOn: null, note: "test", setByName: "Owner" });
  const store = row(1, null, true, "2027-01-04");
  const ana = row(2, "a", true, "2027-01-04");
  ok(!worksThroughLunch([], "a", "2027-01-05"), "nothing saved means lunch as normal");
  ok(!worksThroughLunch([store], "a", "2027-01-05") && !worksThroughLunch([ana], "a", "2027-01-05"), "the store alone or the person alone is not enough");
  ok(worksThroughLunch([store, ana], "a", "2027-01-04") && !worksThroughLunch([store, ana], "a", "2027-01-03"), "starts on its day, not before");
  ok(!worksThroughLunch([store, ana], "b", "2027-01-05"), "one person's choice is not another's");
  const back = [store, ana, row(3, "a", false, "2027-01-10")];
  ok(worksThroughLunch(back, "a", "2027-01-09") && !worksThroughLunch(back, "a", "2027-01-10"), "a change of mind ends it that day and keeps the past");
  ok(!worksThroughLunch([store, ana, row(3, null, false, "2027-01-06")], "a", "2027-01-06"), "the store switch off ends it for everybody");
  const flag = (code: BreakFlagCode, day = "2027-01-05", employeeId = "a") => ({ employeeId, day, code });
  const kept = withoutAgreedLunches([flag("NO_MEAL_AFTER_5H"), flag("MEAL_LATE_START"), flag("MEAL_UNDER_30"), flag("OPEN_BREAK"), flag("NO_MEAL_AFTER_5H", "2027-01-05", "b")], [store, ana]);
  ok(kept.map((f) => `${f.employeeId}${f.code}`).join() === "aMEAL_UNDER_30,aOPEN_BREAK,bNO_MEAL_AFTER_5H", "only the given-up lunch warnings go away");
  const choose = (o: Partial<Parameters<typeof checkLunchChoice>[0]> = {}) =>
    checkLunchChoice({ who: "a", lunch: "skip", fromDay: "2027-01-04", signedOn: "2027-01-02", note: " asked  me ", theyAsked: true, today: "2027-01-03", isOwner: true, activeEmployeeIds: ["a"], rows: [], ...o });
  const good = choose();
  ok(good.ok && good.note === "asked me" && good.signedOn === "2027-01-02", "a good choice is cleaned and kept");
  ok(!choose({ theyAsked: false }).ok && !choose({ who: "z" }).ok && !choose({ note: " " }).ok && !choose({ lunch: "" }).ok, "their own request, a real person, a note and a clear choice are needed");
  ok(!choose({ fromDay: "2027-01-02" }).ok && !choose({ fromDay: "2027-02-30" }).ok, "no backdating and no made-up day");
  ok(!choose({ signedOn: "2027-01-04" }).ok && choose({ signedOn: "" }).ok, "the paper is optional but can't be signed later than today");
  ok(!choose({ isOwner: false }).ok && !choose({ isOwner: false, who: "store", lunch: "normal", signedOn: "" }).ok, "a manager can't turn lunches off or move the store switch");
  ok(choose({ isOwner: false, lunch: "normal", signedOn: "", rows: [ana] }).ok, "a manager can give a lunch back");
  ok(!choose({ rows: [ana], signedOn: "" }).ok && choose({ rows: [ana] }).ok, "the same choice again saves nothing, unless it adds the signed paper");
  return { passed, failed };
}
