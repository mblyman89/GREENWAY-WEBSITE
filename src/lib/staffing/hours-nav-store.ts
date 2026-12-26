/**
 * D-LIST-2 S2 — read side for the Adjust Hours finder (calendar + problem
 * punches). Reads only. Same flags as the payroll command center time card:
 * missing clock-outs, >24h, >12h, and the WAC 296-126-092 meal-break checks.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { addPacificDays, pacificDayKey, pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { BREAK_FLAG_TEXT, dayBreakFlags } from "@/lib/staffing/break-clock-core";
import { dropAgreedLunches } from "@/lib/staffing/lunch-choice-store";
import {
  classifyPunches,
  groupProblemDays,
  type ProblemDay,
  type ProblemItem,
  type ProblemPunchInput,
} from "@/lib/staffing/hours-nav-core";

type Row = {
  id: string;
  employee_id: string;
  punch_kind: string | null;
  clock_in_at: string | null;
  clock_out_at: string | null;
  break_reason?: string | null;
  employees: { full_name: string } | null;
};

/** Problem days between from..to (Pacific, inclusive), newest first. */
export async function loadProblemDays(from: string, to: string, today: string): Promise<ProblemDay[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const lo = pacificWallTimeToUtcISO(from, "start");
  const hi = pacificWallTimeToUtcISO(addPacificDays(to, 1), "start");
  const read = (cols: string) =>
    pagedAll<Row>(async (a, b) => {
      const { data, error } = await admin
        .from("time_punches")
        .select(cols)
        .gte("clock_in_at", lo)
        .lt("clock_in_at", hi)
        .order("clock_in_at", { ascending: true })
        .order("id", { ascending: true })
        .range(a, b);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Row[];
    });
  let rows: Row[];
  try {
    rows = await read("id, employee_id, punch_kind, clock_in_at, clock_out_at, break_reason, employees(full_name)");
  } catch {
    // break_reason arrives with migration 0348; fall back without it.
    rows = await read("id, employee_id, punch_kind, clock_in_at, clock_out_at, employees(full_name)");
  }
  const punches: (ProblemPunchInput & { reason: string | null })[] = rows
    .filter((r) => r.clock_in_at)
    .map((r) => ({
      day: pacificDayKey(r.clock_in_at as string),
      employeeId: r.employee_id,
      employeeName: r.employees?.full_name ?? "Employee",
      kind: r.punch_kind === "break" ? "break" : "work",
      clockInIso: r.clock_in_at as string,
      clockOutIso: r.clock_out_at,
      reason: r.break_reason ?? null,
    }));
  const items: ProblemItem[] = classifyPunches(punches, today);
  const nameBy = new Map(punches.map((p) => [p.employeeId, p.employeeName]));
  for (const f of await dropAgreedLunches(dayBreakFlags(
    punches.map((p) => ({ employeeId: p.employeeId, kind: p.kind, reason: p.reason, clockInIso: p.clockInIso, clockOutIso: p.clockOutIso })),
  ))) {
    // An open break today is someone on lunch right now, not a problem.
    if (f.code === "OPEN_BREAK" && f.day >= today) continue;
    items.push({
      day: f.day,
      employeeId: f.employeeId,
      employeeName: nameBy.get(f.employeeId) ?? "Employee",
      code: "BREAK_FLAG",
      severity: "warn",
      message: `${BREAK_FLAG_TEXT[f.code].label} (${f.detail}).`,
    });
  }
  return groupProblemDays(items);
}

/** Days in a range that have any punch at all (for calendar dots). */
export async function loadPunchDays(from: string, to: string): Promise<Set<string>> {
  if (!isSupabaseServiceConfigured) return new Set();
  const admin = createSupabaseAdminClient();
  const lo = pacificWallTimeToUtcISO(from, "start");
  const hi = pacificWallTimeToUtcISO(addPacificDays(to, 1), "start");
  const rows = await pagedAll<{ id: string; clock_in_at: string }>(async (a, b) => {
    const { data, error } = await admin
      .from("time_punches")
      .select("id, clock_in_at")
      .gte("clock_in_at", lo)
      .lt("clock_in_at", hi)
      .order("clock_in_at", { ascending: true })
      .order("id", { ascending: true })
      .range(a, b);
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; clock_in_at: string }[];
  });
  return new Set(rows.map((r) => pacificDayKey(r.clock_in_at)));
}
