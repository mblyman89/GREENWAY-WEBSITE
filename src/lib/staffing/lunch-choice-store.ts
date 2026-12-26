/**
 * src/lib/staffing/lunch-choice-store.ts   (GW-155)   SERVER-ONLY
 *
 * Reads and saves who works through lunch (lunch_choices, 0401). The rules are
 * in lunch-choice-core.ts.
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DayBreakFlag } from "./break-clock-core";
import { checkLunchChoice, withoutAgreedLunches, type LunchChoice, type LunchChoiceRow } from "./lunch-choice-core";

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
 * The meal warnings without the lunches people gave up. If the choices can't
 * be read, every warning stays: too many warnings is the safe mistake, and
 * they never change pay.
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
  return withoutAgreedLunches(flags, read.rows);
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
