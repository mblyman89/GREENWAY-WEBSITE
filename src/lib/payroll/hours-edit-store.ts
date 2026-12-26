/**
 * GW-136. Asked before any manager changes hours: is that pay period already in
 * the books, and does its approval have to come off? Rules: pay-run-checks-core.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pacificDayKey } from "@/lib/reports/timezone";
import { planHoursEdit, type PeriodForEdit } from "./pay-run-checks-core";

type PeriodRow = { id: string; label: string; start_date: string; end_date: string; pay_date: string; status: PeriodForEdit["status"] };

export async function openHoursForEdit(clockIns: readonly string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createSupabaseAdminClient();
  const days = [...new Set(clockIns.map((t) => pacificDayKey(t)))].sort();
  const stop = (why: string) => ({ ok: false as const, error: `The pay period could not be checked, so nothing was changed: ${why}` });

  const read = await db
    .from("pay_periods")
    .select("id, label, start_date, end_date, pay_date, status")
    .lte("start_date", days[days.length - 1])
    .gte("end_date", days[0]);
  if (read.error) return stop(read.error.message);
  const periods = ((read.data ?? []) as PeriodRow[]).map((p) => ({ id: p.id, label: p.label, startDate: p.start_date, endDate: p.end_date, payDate: p.pay_date, status: p.status }));
  if (periods.length === 0) return { ok: true };

  const runs = await db
    .from("payroll_runs")
    .select("pay_date, gl_journal_id")
    .in("pay_date", periods.map((p) => p.payDate))
    .neq("status", "void")
    .not("gl_journal_id", "is", null);
  if (runs.error) return stop(runs.error.message);
  const posted = (runs.data ?? []) as { pay_date: string; gl_journal_id: string }[];
  let standing = posted;
  if (posted.length > 0) {
    // GW-109: once its entry is reversed, a payroll may be corrected.
    const entries = await db.from("gl_journals").select("id, status").in("id", posted.map((r) => r.gl_journal_id));
    if (entries.error) return stop(entries.error.message);
    const reversed = new Set(((entries.data ?? []) as { id: string; status: string }[]).filter((j) => j.status === "reversed").map((j) => j.id));
    standing = posted.filter((r) => !reversed.has(r.gl_journal_id));
  }

  const plan = planHoursEdit({ days, periods, postedPayDates: new Set(standing.map((r) => r.pay_date)) });
  if (!plan.ok) return plan;
  if (plan.reopenIds.length > 0) {
    // Before the edit, so changed hours can never keep an old approval.
    const { error } = await db
      .from("pay_periods")
      .update({ status: "planned", approved_by: null, approved_at: null })
      .in("id", [...plan.reopenIds])
      .eq("status", "approved");
    if (error) return stop(error.message);
  }
  return { ok: true };
}
