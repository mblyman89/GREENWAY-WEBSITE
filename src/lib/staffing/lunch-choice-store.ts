/**
 * src/lib/staffing/lunch-choice-store.ts   (GW-155)   SERVER-ONLY
 *
 * Reads and saves who works through lunch (lunch_choices, 0401). The rules are
 * in lunch-choice-core.ts.
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { addPacificDays, pacificDayKey, pacificToday, pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { BreakPunch, DayBreakFlag } from "./break-clock-core";
import { mealQuestionDue, mealWarnAt, withMealAnswers, type MealAnswer, type SavedMealAnswer } from "./meal-answer-core";
import { checkLunchChoice, withoutAgreedLunches, worksThroughLunch, type LunchChoice, type LunchChoiceRow } from "./lunch-choice-core";

type Row = { saved_seq: number; employee_id: string | null; skips_lunch: boolean; from_day: string; signed_on: string | null; note: string; set_by_name: string };
type RowsRead = { readonly ok: true; readonly rows: readonly LunchChoiceRow[] } | { readonly ok: false; readonly error: string };

export async function loadLunchChoices(): Promise<RowsRead> {
  const db = createSupabaseAdminClient();
  const read = await readAll<Row>("the lunch choices", (from, to) =>
    db
      .from("lunch_choices")
      .select("saved_seq, employee_id, skips_lunch, from_day, signed_on, note, set_by_name")
      .order("saved_seq", { ascending: true })
      .range(from, to),
  );
  if (!read.ok) return read;
  return {
    ok: true,
    rows: read.value.map((r) => ({
      savedSeq: Number(r.saved_seq),
      employeeId: r.employee_id,
      skipsLunch: r.skips_lunch === true,
      fromDay: String(r.from_day).slice(0, 10),
      signedOn: r.signed_on ? String(r.signed_on).slice(0, 10) : null,
      note: r.note,
      setByName: r.set_by_name,
    })),
  };
}

/**
 * The meal warnings without the lunches people gave up, and with what people
 * answered at clock-out (GW-105). If the choices or answers can't be read,
 * every warning stays: too many warnings is the safe mistake, and they never
 * change pay.
 */
export async function dropAgreedLunches(flags: DayBreakFlag[]): Promise<DayBreakFlag[]> {
  if (!flags.some((f) => f.code === "NO_MEAL_AFTER_5H" || f.code === "MEAL_LATE_START")) return flags;
  let read: RowsRead;
  try {
    read = await loadLunchChoices();
  } catch (e) {
    read = { ok: false, error: e instanceof Error ? e.message : "unknown error" };
  }
  if (!read.ok) {
    console.error(`[lunch-choices] all meal warnings kept: ${read.error}`);
    return flags;
  }
  const left = withoutAgreedLunches(flags, read.rows);
  const days = left.filter((f) => f.code === "NO_MEAL_AFTER_5H").map((f) => f.day).sort();
  if (days.length === 0) return left;
  const answers = await readMealAnswers(days[0]!, days[days.length - 1]!);
  if (!answers.ok) {
    console.error(`[meal-answers] all meal warnings kept: ${answers.error}`);
    return left;
  }
  return withMealAnswers(left, answers.rows);
}

async function readMealAnswers(from: string, to: string): Promise<{ readonly ok: true; readonly rows: readonly SavedMealAnswer[] } | { readonly ok: false; readonly error: string }> {
  try {
    const db = createSupabaseAdminClient();
    const read = await readAll<{ employee_id: string; clock_in_at: string; meal_answer: MealAnswer }>("the meal answers", (a, b) =>
      db
        .from("time_punches")
        .select("id, employee_id, clock_in_at, meal_answer")
        .not("meal_answer", "is", null)
        .gte("clock_in_at", pacificWallTimeToUtcISO(from, "start"))
        .lt("clock_in_at", pacificWallTimeToUtcISO(addPacificDays(to, 1), "start"))
        .order("id", { ascending: true })
        .range(a, b),
    );
    if (!read.ok) return read;
    return { ok: true, rows: read.value.map((r) => ({ employeeId: r.employee_id, day: pacificDayKey(r.clock_in_at), answer: r.meal_answer })) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "unknown error" };
  }
}

export type MealWatch = {
  /** Clocking out now needs an answer. */
  readonly ask: boolean;
  /** When they reach 4 and a half hours in a row. */
  readonly warnAt: string | null;
};

/**
 * GW-105: who is due a lunch, for people on the clock. People who agreed to
 * work through lunch are left out. If their choices can't be read, everybody
 * is asked.
 */
export async function readMealWatch(employeeIds: readonly string[], nowIso: string): Promise<{ readonly ok: true; readonly by: ReadonlyMap<string, MealWatch> } | { readonly ok: false; readonly error: string }> {
  const by = new Map<string, MealWatch>();
  if (employeeIds.length === 0) return { ok: true, by };
  const db = createSupabaseAdminClient();
  // Two days back reaches the start of a shift nobody clocked out of.
  const since = new Date(Date.parse(nowIso) - 48 * 3_600_000).toISOString();
  const [punches, choices] = await Promise.all([
    readAll<{ employee_id: string; punch_kind: string; break_reason: string | null; clock_in_at: string; clock_out_at: string | null }>("today's punches", (a, b) =>
      db
        .from("time_punches")
        .select("id, employee_id, punch_kind, break_reason, clock_in_at, clock_out_at")
        .in("employee_id", [...employeeIds])
        .or(`clock_in_at.gte.${since},clock_out_at.is.null`)
        .order("id", { ascending: true })
        .range(a, b),
    ),
    loadLunchChoices().catch((e: unknown): RowsRead => ({ ok: false, error: e instanceof Error ? e.message : "unknown error" })),
  ]);
  if (!punches.ok) return { ok: false, error: punches.error };
  if (!choices.ok) console.error(`[lunch-choices] everybody is asked about lunch: ${choices.error}`);
  for (const id of employeeIds) {
    if (choices.ok && worksThroughLunch(choices.rows, id, pacificDayKey(nowIso))) continue;
    const mine: BreakPunch[] = punches.value
      .filter((p) => p.employee_id === id)
      .map((p) => ({ employeeId: id, kind: p.punch_kind === "break" ? "break" : "work", reason: p.break_reason, clockInIso: p.clock_in_at, clockOutIso: p.clock_out_at }));
    by.set(id, { ask: mealQuestionDue(mine, nowIso), warnAt: mealWarnAt(mine) });
  }
  return { ok: true, by };
}

/** Warn times for a screen. A failed read shows no warning and is logged; the clock-out question still runs. */
export async function mealWarnTimes(employeeIds: readonly string[], nowIso: string): Promise<ReadonlyMap<string, string | null>> {
  const read = await readMealWatch(employeeIds, nowIso).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "unknown error" }));
  if (!read.ok) {
    console.error(`[meal-watch] no lunch warnings shown: ${read.error}`);
    return new Map();
  }
  return new Map([...read.by].map(([id, w]) => [id, w.warnAt]));
}

export async function loadActivePeople(): Promise<
  { readonly ok: true; readonly people: readonly { readonly id: string; readonly name: string }[] } | { readonly ok: false; readonly error: string }
> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("employees").select("id, full_name").eq("active", true).order("full_name", { ascending: true });
  if (error) return { ok: false, error: `The employee list could not be read: ${error.message}` };
  return { ok: true, people: ((data ?? []) as { id: string; full_name: string }[]).map((e) => ({ id: e.id, name: e.full_name })) };
}

export async function saveLunchChoice(input: {
  readonly who: string;
  readonly lunch: string;
  readonly fromDay: string;
  readonly signedOn: string;
  readonly note: string;
  readonly theyAsked: boolean;
  readonly isOwner: boolean;
  readonly actorId: string;
  readonly actorName: string;
}): Promise<LunchChoice> {
  const [rows, people] = await Promise.all([loadLunchChoices(), loadActivePeople()]);
  if (!rows.ok) return { ok: false, message: `Nothing was changed. ${rows.error}` };
  if (!people.ok) return { ok: false, message: `Nothing was changed. ${people.error}` };
  const choice = checkLunchChoice({ ...input, today: pacificToday(), activeEmployeeIds: people.people.map((p) => p.id), rows: rows.rows });
  if (!choice.ok) return choice;
  const { error } = await createSupabaseAdminClient().from("lunch_choices").insert({
    employee_id: choice.employeeId,
    skips_lunch: choice.skipsLunch,
    from_day: choice.fromDay,
    signed_on: choice.signedOn,
    note: choice.note,
    set_by: input.actorId,
    set_by_name: input.actorName,
  });
  if (error) return { ok: false, message: `The choice was not saved: ${error.message.slice(0, 240)}` };
  return choice;
}
