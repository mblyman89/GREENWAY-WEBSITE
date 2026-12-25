/**
 * src/lib/payroll/pay-run-extra-store.ts   (GW-102)
 *
 * Reads and saves pay_extra_lines (0397). Migration not run yet means no line
 * can exist, so the pay run goes on without any. Any other read failure stops
 * the run: a bonus might be there and we could not see it.
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ExtraKind, ExtraLine } from "./pay-run-extra-core";

export const EXTRA_PAY_MIGRATION_MISSING =
  "The table that keeps bonuses and holiday pay is not in the database yet. Run migration 0397_pay_extra_lines.sql in the Supabase SQL editor, then come back.";

const isMissingTable = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

type Row = { id: string; employee_id: string; kind: ExtraKind; amount_cents: number; minutes: number | null; note: string };
type Saved = { readonly ok: true } | { readonly ok: false; readonly message: string };

export type ExtraPayLoad = {
  readonly linesByEmployee: ReadonlyMap<string, readonly ExtraLine[]>;
  readonly migrationApplied: boolean;
  readonly readFailed: string | null;
};

export async function loadExtraPay(periodId: string): Promise<ExtraPayLoad> {
  const db = createSupabaseAdminClient();
  const none = new Map<string, readonly ExtraLine[]>();
  const probe = await db.from("pay_extra_lines").select("id").limit(1);
  if (probe.error) {
    if (isMissingTable(probe.error)) return { linesByEmployee: none, migrationApplied: false, readFailed: null };
    return { linesByEmployee: none, migrationApplied: true, readFailed: probe.error.message };
  }
  const rows = await readAll<Row>("the bonuses and holiday pay", (from, to) =>
    db
      .from("pay_extra_lines")
      .select("id, employee_id, kind, amount_cents, minutes, note")
      .eq("pay_period_id", periodId)
      .is("voided_at", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (!rows.ok) return { linesByEmployee: none, migrationApplied: true, readFailed: rows.error };
  const by = new Map<string, ExtraLine[]>();
  for (const r of rows.value) {
    by.set(r.employee_id, [
      ...(by.get(r.employee_id) ?? []),
      { id: r.id, employeeId: r.employee_id, kind: r.kind, amountCents: Number(r.amount_cents), minutes: r.minutes, note: r.note },
    ]);
  }
  return { linesByEmployee: by, migrationApplied: true, readFailed: null };
}

/** Paid holiday minutes per person on these paydays, for the ESD hours. */
export async function loadHolidayMinutes(
  periodIds: readonly string[],
): Promise<{ readonly ok: true; readonly rows: readonly { employee_id: string; minutes: number }[] } | { readonly ok: false; readonly error: string }> {
  const db = createSupabaseAdminClient();
  const probe = await db.from("pay_extra_lines").select("id").limit(1);
  if (probe.error) return isMissingTable(probe.error) ? { ok: true, rows: [] } : { ok: false, error: probe.error.message };
  // Only paydays in the books: a run is saved under its pay period's id.
  const posted = await db.from("payroll_runs").select("id").in("id", [...periodIds]).neq("status", "void").not("gl_journal_id", "is", null);
  if (posted.error) return { ok: false, error: posted.error.message };
  const ids = ((posted.data ?? []) as { id: string }[]).map((r) => r.id);
  if (ids.length === 0) return { ok: true, rows: [] };
  const read = await readAll<{ employee_id: string; minutes: number }>("the holiday pay", (from, to) =>
    db
      .from("pay_extra_lines")
      .select("employee_id, minutes, id")
      .eq("kind", "holiday_pay")
      .is("voided_at", null)
      .in("pay_period_id", ids)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return read.ok ? { ok: true, rows: read.value } : read;
}

/** A payday already in the books keeps the pay it was recorded with. */
async function openPeriod(periodId: string): Promise<Saved> {
  const db = createSupabaseAdminClient();
  const period = await db.from("pay_periods").select("id, pay_date").eq("id", periodId).maybeSingle();
  if (period.error) return { ok: false, message: `The pay period could not be read: ${period.error.message}` };
  if (!period.data) return { ok: false, message: "That pay period was not found. Reload the page." };
  const posted = await db
    .from("payroll_runs")
    .select("id")
    .eq("pay_date", period.data.pay_date)
    .neq("status", "void")
    .not("gl_journal_id", "is", null)
    .limit(1);
  if (posted.error) return { ok: false, message: `The posted payrolls could not be read: ${posted.error.message}` };
  if ((posted.data ?? []).length > 0) {
    return { ok: false, message: "This payday is already in the books, so its pay can't change. Add the line to the next pay period instead." };
  }
  return { ok: true };
}

export async function addExtraPay(input: {
  readonly periodId: string;
  readonly employeeId: string;
  readonly kind: ExtraKind;
  readonly amountCents: number;
  readonly minutes: number | null;
  readonly note: string;
  readonly actorId: string;
}): Promise<Saved> {
  const open = await openPeriod(input.periodId);
  if (!open.ok) return open;
  const { error } = await createSupabaseAdminClient().from("pay_extra_lines").insert({
    pay_period_id: input.periodId,
    employee_id: input.employeeId,
    kind: input.kind,
    amount_cents: input.amountCents,
    minutes: input.minutes,
    note: input.note,
    entered_by: input.actorId,
  });
  if (!error) return { ok: true };
  if (isMissingTable(error)) return { ok: false, message: EXTRA_PAY_MIGRATION_MISSING };
  if (error.code === "23505") return { ok: false, message: "The same line is already on this payday. If you really mean to pay it twice, write a different reason." };
  return { ok: false, message: `The line was not saved: ${error.message.slice(0, 240)}` };
}

export async function takeBackExtraPay(input: {
  readonly periodId: string;
  readonly lineId: string;
  readonly reason: string;
  readonly actorId: string;
}): Promise<Saved> {
  const open = await openPeriod(input.periodId);
  if (!open.ok) return open;
  const { data, error } = await createSupabaseAdminClient()
    .from("pay_extra_lines")
    .update({ voided_at: new Date().toISOString(), voided_by: input.actorId, void_reason: input.reason })
    .eq("id", input.lineId)
    .eq("pay_period_id", input.periodId)
    .is("voided_at", null)
    .select("id");
  if (error) return { ok: false, message: `The line was not taken back: ${error.message.slice(0, 240)}` };
  if ((data ?? []).length !== 1) return { ok: false, message: "That line was already taken back. Reload the page." };
  return { ok: true };
}
