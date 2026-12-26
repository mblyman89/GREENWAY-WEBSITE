/**
 * src/lib/payroll/tip-switch-store.ts   (GW-154)   SERVER-ONLY
 *
 * Reads and saves the tip switch (payroll_tip_switch, 0400) and, when it is
 * on, the tips for one pay period. The rules are in tip-switch-core.ts. A
 * failed read is an error, never "off".
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { loadTipReport } from "@/lib/staffing/tips-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkTipChoice, tipSwitchOn, tipsForRun, type TipDecision, type TipsOnRun, type TipSwitchRow } from "./tip-switch-core";
import { loadRunsInBooks } from "./runs-in-books-store";

type Row = { saved_seq: number; tax_tips: boolean; from_payday: string; reason: string; set_by_name: string; set_at: string };
type RowsRead = { readonly ok: true; readonly rows: readonly TipSwitchRow[] } | { readonly ok: false; readonly error: string };

export async function loadTipSwitch(): Promise<RowsRead> {
  const db = createSupabaseAdminClient();
  const read = await readAll<Row>("the tip switch", (from, to) =>
    db
      .from("payroll_tip_switch")
      .select("saved_seq, tax_tips, from_payday, reason, set_by_name, set_at")
      .order("saved_seq", { ascending: true })
      .range(from, to),
  );
  if (!read.ok) return read;
  return {
    ok: true,
    rows: read.value.map((r) => ({
      savedSeq: Number(r.saved_seq),
      taxTips: r.tax_tips === true,
      fromPayday: String(r.from_payday).slice(0, 10),
      reason: r.reason,
      setByName: r.set_by_name,
      setAt: r.set_at,
    })),
  };
}

/** Paydays from 2027 that can still change, plus the newest one already in the books. */
export async function loadOpenPaydays(): Promise<
  { readonly ok: true; readonly paydays: readonly string[]; readonly lastPostedPayday: string | null } | { readonly ok: false; readonly error: string }
> {
  const db = createSupabaseAdminClient();
  const [periods, posted] = await Promise.all([
    readAll<{ pay_date: string }>("the payroll calendar", (from, to) =>
      db.from("pay_periods").select("id, pay_date").gte("pay_date", "2027-01-01").order("id", { ascending: true }).range(from, to),
    ),
    loadRunsInBooks(db, "2027-01-01", null),
  ]);
  if (!periods.ok) return periods;
  if (!posted.ok) return posted;
  const last = posted.value.counted.map((r) => String(r.pay_date).slice(0, 10)).sort().at(-1) ?? null;
  const paydays = [...new Set(periods.value.map((p) => String(p.pay_date).slice(0, 10)))].filter((d) => last === null || d > last).sort();
  return { ok: true, paydays, lastPostedPayday: last };
}

export async function saveTipChoice(input: {
  readonly taxTips: string;
  readonly fromPayday: string;
  readonly reason: string;
  readonly actorId: string;
  readonly actorName: string;
}): Promise<{ readonly ok: true; readonly taxTips: boolean; readonly fromPayday: string; readonly reason: string } | { readonly ok: false; readonly message: string }> {
  const [rows, days] = await Promise.all([loadTipSwitch(), loadOpenPaydays()]);
  if (!rows.ok) return { ok: false, message: `The tip switch could not be read, so nothing was changed: ${rows.error}` };
  if (!days.ok) return { ok: false, message: `The paydays could not be read, so nothing was changed: ${days.error}` };
  const choice = checkTipChoice({ ...input, paydays: days.paydays, lastPostedPayday: days.lastPostedPayday, rows: rows.rows });
  if (!choice.ok) return choice;
  const { error } = await createSupabaseAdminClient().from("payroll_tip_switch").insert({
    tax_tips: choice.taxTips,
    from_payday: choice.fromPayday,
    reason: choice.reason,
    set_by: input.actorId,
    set_by_name: input.actorName,
  });
  if (error) return { ok: false, message: `The choice was not saved: ${error.message.slice(0, 240)}` };
  return choice;
}

export type RunTips = { readonly decision: TipDecision; readonly tips: TipsOnRun };

/** The switch for one payday and, only when it is on, the tips in its pay period. */
export async function loadRunTips(
  period: { readonly start_date: string; readonly end_date: string; readonly pay_date: string },
  peopleInRun: readonly string[],
): Promise<{ readonly readFailed: string | null; readonly value: RunTips | null }> {
  const rows = await loadTipSwitch();
  if (!rows.ok) return { readFailed: rows.error, value: null };
  const decision = tipSwitchOn(rows.rows, period.pay_date);
  if (!decision.on) return { readFailed: null, value: { decision, tips: { ok: true, byEmployeeId: new Map() } } };
  const report = await loadTipReport(period.start_date, period.end_date);
  if ("error" in report) return { readFailed: report.error, value: null };
  return {
    readFailed: null,
    value: {
      decision,
      tips: tipsForRun({
        complete: report.sessionsComplete,
        employees: report.report.employees,
        closesNotRecorded: report.report.store.sessionsNotRecorded,
        closesWithNoCloser: report.report.unattributed.count,
        peopleInRun,
      }),
    },
  };
}
