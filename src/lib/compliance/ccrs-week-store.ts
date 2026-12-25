/**
 * src/lib/compliance/ccrs-week-store.ts  (Task W)
 *
 * Server glue for the WEEKLY CCRS submission ledger (ccrs_week_submissions,
 * migration 0118). All deadline math lives in the PURE ccrs-week-core; this
 * file only does I/O + assembly.
 *
 * Fails SAFE: when the DB is unavailable, reads return an empty resolution map
 * so every completed week shows as unresolved — the command center can only
 * nag MORE, never less.
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pacificDayKey, pacificToday } from "@/lib/reports/timezone";
import { weekOnTime, weekUpload, type WeekEmission, type WeekUpload } from "@/lib/compliance/ccrs-week-status-core";
import {
  weekFromKey,
  weeklyDeadlineOverview,
  type WeekResolution,
  type WeeklyOverview,
} from "@/lib/compliance/ccrs-week-core";
import { getObligationContext } from "@/lib/compliance/obligation-waiver-store";

export type WeekSubmissionRow = {
  id: string;
  week_key: string;
  week_start: string;
  week_end: string;
  due_date: string;
  resolution: WeekResolution;
  resolved_at: string;
  resolved_by_email: string | null;
  on_time: boolean;
  files_json: { type: string; fileName: string; recordCount: number }[] | null;
  total_records: number;
  error_status: "clean" | "errors_reported" | "resolved";
  error_notes: string | null;
  notes: string | null;
};

const ROW_COLUMNS =
  "id, week_key, week_start, week_end, due_date, resolution, resolved_at, " +
  "resolved_by_email, on_time, files_json, total_records, error_status, error_notes, notes";

/** Recent ledger rows, newest week first. */
export async function listWeekSubmissions(limit = 12): Promise<WeekSubmissionRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("ccrs_week_submissions")
      .select(ROW_COLUMNS)
      .order("week_start", { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 60));
    return (data as WeekSubmissionRow[] | null) ?? [];
  } catch {
    return [];
  }
}

/** week_key → resolution map for the deadline engine. */
export async function getWeekResolutions(lookbackWeeks = 8): Promise<Map<string, WeekResolution>> {
  const out = new Map<string, WeekResolution>();
  const rows = await listWeekSubmissions(Math.max(lookbackWeeks, 8));
  for (const r of rows) out.set(r.week_key, r.resolution);
  return out;
}

/** The full weekly deadline picture as of today (Pacific). */
export async function getWeeklyOverview(opts?: { lookbackWeeks?: number }): Promise<WeeklyOverview> {
  const lookbackWeeks = opts?.lookbackWeeks ?? 4;
  // S-12d: the first day of sales + written dismissals (fails safe: an
  // unreadable context nags as before).
  const [resolutions, ctx] = await Promise.all([getWeekResolutions(lookbackWeeks), getObligationContext()]);
  return weeklyDeadlineOverview(pacificToday(), resolutions, { lookbackWeeks, ctx });
}

/**
 * GW-110: what was really uploaded for a week, from the CCRS outbox (the
 * `ccrs.batch.emit` audit row names the week and its files). THROWS on a read
 * error: a guess here would become the evidence shown to an inspector.
 */
export async function readWeekUpload(env: "preprod" | "prod", weekStart: string): Promise<WeekUpload> {
  const admin = createSupabaseAdminClient();
  const { data: emits, error } = await admin
    .from("audit_logs")
    .select("created_at, after_json")
    .eq("action", "ccrs.batch.emit")
    .eq("after_json->>env", env)
    .eq("after_json->range->>0", weekStart)
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw new Error(`audit_logs: ${error.message}`);
  const rows = (emits ?? []) as { created_at: string; after_json: { files?: { id?: string }[] } | null }[];
  const idsOf = (r: (typeof rows)[number]) => (r.after_json?.files ?? []).map((f) => f.id ?? "").filter(Boolean);
  const ids = [...new Set(rows.flatMap(idsOf))];
  const byId = new Map<string, WeekEmission["files"][number]>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error: fErr } = await admin
      .from("ccrs_files")
      .select("id, file_type, file_name, number_records, state, uploaded_at")
      .in("id", ids.slice(i, i + 100));
    if (fErr) throw new Error(`ccrs_files: ${fErr.message}`);
    for (const f of (data ?? []) as { id: string; file_type: string; file_name: string; number_records: number | null; state: string; uploaded_at: string | null }[]) {
      byId.set(f.id, { type: f.file_type, fileName: f.file_name, recordCount: f.number_records ?? 0, state: f.state, uploadedAt: f.uploaded_at });
    }
  }
  return weekUpload(
    rows.map((r) => ({ emittedAt: r.created_at, files: idsOf(r).flatMap((id) => byId.get(id) ?? []) })),
    pacificDayKey,
  );
}

/**
 * Resolve a week: record 'submitted' (with the generated files summary) or
 * 'nothing_to_report'. Upserts on week_key so a correction overwrites the
 * previous resolution rather than duplicating it.
 */
export async function resolveWeek(opts: {
  weekKey: string;
  resolution: WeekResolution;
  byId: string | null;
  byEmail: string | null;
  files?: { type: string; fileName: string; recordCount: number }[];
  totalRecords?: number;
  notes?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database is not configured." };
  const week = weekFromKey(opts.weekKey);
  if (!week) return { ok: false, error: "Invalid week key." };
  // A week can only be resolved once it has COMPLETED (today past its end).
  const today = pacificToday();
  if (today <= week.end) {
    return { ok: false, error: "This reporting week is still in progress — it can be resolved after Saturday." };
  }
  try {
    const admin = createSupabaseAdminClient();
    // GW-110: the day the files went up decides, not the day this is pressed.
    const uploaded = opts.resolution === "submitted" ? (await readWeekUpload("prod", week.start)).uploadedDay : null;
    const { error } = await admin.from("ccrs_week_submissions").upsert(
      {
        week_key: week.key,
        week_start: week.start,
        week_end: week.end,
        due_date: week.due,
        resolution: opts.resolution,
        resolved_at: new Date().toISOString(),
        resolved_by: opts.byId,
        resolved_by_email: opts.byEmail,
        on_time: weekOnTime(week.due, uploaded, today),
        files_json: opts.resolution === "submitted" ? (opts.files ?? []) : null,
        total_records: opts.resolution === "submitted" ? (opts.totalRecords ?? 0) : 0,
        notes: opts.notes ?? null,
      },
      { onConflict: "week_key" },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed." };
  }
}

/** Un-resolve a week (undo a mistaken sign-off). */
export async function unresolveWeek(weekKey: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database is not configured." };
  if (!weekFromKey(weekKey)) return { ok: false, error: "Invalid week key." };
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("ccrs_week_submissions").delete().eq("week_key", weekKey);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Delete failed." };
  }
}

/** Flag / clear an error-email status on a submitted week. */
export async function setWeekErrorStatus(opts: {
  weekKey: string;
  errorStatus: "clean" | "errors_reported" | "resolved";
  errorNotes?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database is not configured." };
  if (!weekFromKey(opts.weekKey)) return { ok: false, error: "Invalid week key." };
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("ccrs_week_submissions")
      .update({ error_status: opts.errorStatus, error_notes: opts.errorNotes ?? null })
      .eq("week_key", opts.weekKey);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Update failed." };
  }
}
