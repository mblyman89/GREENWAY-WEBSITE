/**
 * src/lib/compliance/compliance-calendar-store.ts  (S-18)
 *
 * Server glue for the compliance calendar. Persists the "done" map in the
 * EXISTING `site_settings` KV table (same pattern as sales-hours-store) — no
 * migration required. Reads degrade to an empty map (everything shows due),
 * which fails SAFE: a lost row can only make the calendar nag MORE.
 *
 * WRITES are the opposite. A sign-off rewrites the whole map, so a sign-off
 * built on a failed read would erase every earlier one: the owner's own record
 * of having filed. Writes therefore refuse when the map cannot be read.
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pacificParts, storeNow } from "@/lib/reports/timezone";
import {
  evaluateCalendar,
  normalizeDoneMap,
  overdueCount,
  upcomingDeadlines,
  CALENDAR_TASKS,
  type CalendarEntry,
  type CalendarTaskId,
  type DoneMap,
  type PlainDate,
  type UpcomingDeadline,
} from "./compliance-calendar-core";
import { mustRead } from "@/lib/supabase/must-read";
import { getObligationContext } from "./obligation-waiver-store";
import { backlogStart, missedPeriods, type MissedPeriod } from "./catch-up-core";

export const CALENDAR_KEY = "compliance_calendar_done";
const CALENDAR_LABEL = "Compliance calendar — completed periods (S-18)";

/** Today as a plain Pacific calendar date (the store's wall clock). */
export function todayPacific(): PlainDate {
  const p = pacificParts(storeNow());
  return { y: p.year, m: p.month, d: p.day };
}

/** Read the done map, or throw ReadFailed. The only read a write may build on. */
async function readDoneMap(): Promise<DoneMap> {
  const row = mustRead("the calendar's sign-offs", await createSupabaseAdminClient()
    .from("site_settings")
    .select("value_json")
    .eq("key", CALENDAR_KEY)
    .maybeSingle());
  return normalizeDoneMap(row?.value_json ?? null);
}

/** The done map for showing and reminding; empty (everything pending) when unset/unavailable. */
export async function getDoneMap(): Promise<DoneMap> {
  if (!isSupabaseServiceConfigured) return {};
  try {
    return await readDoneMap();
  } catch (e) {
    console.error("[compliance-calendar] sign-offs could not be read; showing everything as pending:", e instanceof Error ? e.message : e);
    return {};
  }
}

/** The evaluated calendar for today. */
export async function getCalendarEntries(): Promise<CalendarEntry[]> {
  // S-12d: the first day of sales + written dismissals quiet the State
  // reporting tasks (fails safe: an unreadable context nags as before).
  const [doneMap, ctx] = await Promise.all([getDoneMap(), getObligationContext()]);
  return evaluateCalendar(todayPacific(), doneMap, ctx);
}

/** Unfinished deadlines due within `horizonDays`, soonest first (Accounting home). */
export async function getUpcomingDeadlines(horizonDays: number): Promise<UpcomingDeadline[]> {
  const [doneMap, ctx] = await Promise.all([getDoneMap(), getObligationContext()]);
  return upcomingDeadlines(todayPacific(), doneMap, horizonDays, ctx);
}

/** D-BACKLOG-1: every past period nobody signed off, since `since` / the first day of sales. */
export async function getMissedCalendarPeriods(since?: string): Promise<{ start: string; missed: MissedPeriod[] }> {
  const [doneMap, ctx] = await Promise.all([getDoneMap(), getObligationContext()]);
  const today = todayPacific();
  const start = backlogStart(since, ctx.startDate, today);
  return { start, missed: missedPeriods(today, doneMap, start, ctx) };
}

/** D-BACKLOG-1: sign off many periods in ONE write (catch-up). */
export async function setManyPeriodsDone(pairs: readonly { taskId: CalendarTaskId; periodKey: string }[], byEmail: string | null): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database is not configured." };
  if (pairs.length === 0) return { ok: false, error: "Tick at least one period." };
  try {
    const current = await readDoneMap();
    const next: DoneMap = { ...current };
    const doneAt = new Date().toISOString();
    for (const p of pairs) next[p.taskId] = { ...(next[p.taskId] ?? {}), [p.periodKey]: { doneAt, byEmail } };
    const { error } = await createSupabaseAdminClient().from("site_settings").upsert(
      { key: CALENDAR_KEY, label: CALENDAR_LABEL, value_json: next as unknown as Record<string, unknown>, updated_by: null },
      { onConflict: "key" },
    );
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed." };
  }
}

/** Overdue count for the dashboard nag (0 when DB unavailable = quiet). */
export async function getOverdueComplianceCount(): Promise<number> {
  if (!isSupabaseServiceConfigured) return 0;
  try {
    return overdueCount(await getCalendarEntries());
  } catch {
    return 0;
  }
}

/**
 * Mark a task's period done (or undo). Validates the task id against the
 * definitions and stores who/when for the audit story.
 */
export async function setPeriodDone(opts: {
  taskId: string;
  periodKey: string;
  done: boolean;
  byEmail: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database is not configured." };
  if (!CALENDAR_TASKS.some((t) => t.id === opts.taskId)) {
    return { ok: false, error: "Unknown compliance task." };
  }
  if (!opts.periodKey || opts.periodKey.length > 40) {
    return { ok: false, error: "Invalid period." };
  }
  try {
    const admin = createSupabaseAdminClient();
    const current = await readDoneMap();
    const taskId = opts.taskId as CalendarTaskId;
    const periods = { ...(current[taskId] ?? {}) };
    if (opts.done) {
      periods[opts.periodKey] = { doneAt: new Date().toISOString(), byEmail: opts.byEmail };
    } else {
      delete periods[opts.periodKey];
    }
    const next: DoneMap = { ...current, [taskId]: periods };
    const { error } = await admin.from("site_settings").upsert(
      {
        key: CALENDAR_KEY,
        label: CALENDAR_LABEL,
        value_json: next as unknown as Record<string, unknown>,
        updated_by: null,
      },
      { onConflict: "key" },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed." };
  }
}
