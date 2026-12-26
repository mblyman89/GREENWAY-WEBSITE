/**
 * src/lib/payroll/pay-run-sick-store.ts   (GW-071)   -   SERVER-ONLY
 *
 * Reads the sick leave a payday owes, marks it paid, and saves what the payday's
 * hours earned. Every decision is in pay-run-sick-core.ts.
 *
 * The owner's words: "Always reuse, never build duplicate logic."
 *
 * PAID ONCE. The rows are marked with the pay period BEFORE the books are
 * touched. If the posting then fails, the same rows still belong to the same
 * payday and Post can be pressed again. The other order could pay twice.
 *
 * EARNED ONCE. An accrual row's id is made from the pay period and the person,
 * so a second Post lands on the same row.
 */
import "server-only";

import { createHash } from "node:crypto";

import { loadHolidayMinutes } from "./pay-run-extra-store";
import { loadRunsInBooks } from "./runs-in-books-store";
import { readAll } from "@/lib/accounting/vendor-rule-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { minutesEarned, type SickPayForPerson, type UsageRow } from "./pay-run-sick-core";
import { PAYROLL_STARTS } from "./payroll-payment-core";
import type { SickLeaveLedgerEntry, SickLeavePolicy } from "./sick-leave-core";
import { toLedgerEntry, toPolicy } from "./sick-leave-store";

type LedgerRow = {
  id: string;
  employee_id: string;
  entry_kind: string;
  minutes: number;
  drawn_from: string | null;
  entry_date: string;
  pay_period_id: string | null;
};

export type SickFacts = {
  readonly usage: readonly UsageRow[];
  readonly entriesByEmployee: ReadonlyMap<string, readonly SickLeaveLedgerEntry[]>;
  /** People whose hours in this period have already earned their leave. */
  readonly accruedEmployeeIds: ReadonlySet<string>;
  readonly policy: SickLeavePolicy;
  readonly firstDayPaidHere: string;
  readonly alreadyPosted: boolean;
};

const NO_POLICY: SickLeavePolicy = {
  accrualHundredthMinutesPerHour: null,
  carryoverCapMinutes: null,
  usableAfterDays: null,
  usageIncrementMinutes: null,
  verificationAfterDays: null,
  verificationRequired: null,
};

/** First day of the first pay period this system pays. Everything before it was Sage's. */
export async function loadFirstDayPaidHere(): Promise<{ ok: true; day: string | null } | { ok: false; message: string }> {
  const { data, error } = await createSupabaseAdminClient()
    .from("pay_periods")
    .select("start_date")
    .gte("pay_date", PAYROLL_STARTS)
    .order("pay_date", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  return { ok: true, day: (data as { start_date: string } | null)?.start_date ?? null };
}

/** Whether this payday stands in the books. A run whose entry was reversed does not (GW-109). */
async function readPostedRun(
  db: ReturnType<typeof createSupabaseAdminClient>,
  payDate: string,
): Promise<{ ok: true; posted: boolean } | { ok: false; message: string }> {
  const runs = await loadRunsInBooks(db, payDate, payDate);
  return runs.ok ? { ok: true, posted: runs.value.counted.length > 0 } : { ok: false, message: runs.error };
}

export async function loadSickFacts(
  employeeIds: readonly string[],
  period: { readonly id: string; readonly start_date: string; readonly pay_date: string },
): Promise<{ readonly facts: SickFacts | null; readonly readFailed: string | null }> {
  const failed = (readFailed: string) => ({ facts: null, readFailed });
  const db = createSupabaseAdminClient();
  const [ledger, policy, first, posted] = await Promise.all([
    readAll<LedgerRow>("the sick leave ledger", (from, to) =>
      db
        .from("sick_leave_ledger")
        .select("id, employee_id, entry_kind, minutes, drawn_from, entry_date, pay_period_id")
        .in("employee_id", [...employeeIds])
        .order("id", { ascending: true })
        .range(from, to),
    ),
    db
      .from("sick_leave_policy")
      .select("accrual_hundredth_minutes_per_hour, carryover_cap_minutes, usable_after_days, usage_increment_minutes, verification_after_days, verification_required")
      .eq("id", 1)
      .maybeSingle(),
    loadFirstDayPaidHere(),
    readPostedRun(db, period.pay_date),
  ]);
  if (!ledger.ok) return failed(ledger.error);
  if (policy.error) return failed(policy.error.message);
  if (!first.ok) return failed(first.message);
  if (!posted.ok) return failed(posted.message);

  const entriesByEmployee = new Map<string, SickLeaveLedgerEntry[]>();
  for (const r of ledger.value) entriesByEmployee.set(r.employee_id, [...(entriesByEmployee.get(r.employee_id) ?? []), toLedgerEntry(r)]);
  return {
    readFailed: null,
    facts: {
      usage: ledger.value
        .filter((r) => r.entry_kind === "usage")
        .map((r) => ({ id: r.id, employeeId: r.employee_id, usedOn: r.entry_date, minutes: Math.abs(r.minutes), payPeriodId: r.pay_period_id })),
      entriesByEmployee,
      accruedEmployeeIds: new Set(ledger.value.filter((r) => r.entry_kind === "accrual" && r.pay_period_id === period.id).map((r) => r.employee_id)),
      policy: policy.data ? toPolicy(policy.data as Parameters<typeof toPolicy>[0]) : NO_POLICY,
      firstDayPaidHere: first.day ?? period.start_date,
      alreadyPosted: posted.posted,
    },
  };
}

export type SickWrite = { readonly ok: true } | { readonly ok: false; readonly message: string };

/** Mark each used day as paid by this pay period, at the rate it was paid. */
export async function markSickLeavePaid(periodId: string, people: ReadonlyMap<string, SickPayForPerson>): Promise<SickWrite> {
  const db = createSupabaseAdminClient();
  for (const person of people.values()) {
    for (const row of person.rows) {
      const { data, error } = await db
        .from("sick_leave_ledger")
        .update({ pay_period_id: periodId, paid_rate_milli_cents_per_hour: row.rateMilliCentsPerHour, paid_amount_cents: row.cents })
        .eq("id", row.id)
        .or(`pay_period_id.is.null,pay_period_id.eq.${periodId}`)
        .select("id");
      if (error) return { ok: false, message: error.message };
      if ((data ?? []).length !== 1) return { ok: false, message: "one of the sick days was just paid on a different payday" };
    }
  }
  return { ok: true };
}

/** One id per person per pay period, so earning twice is one row. */
function accrualId(periodId: string, employeeId: string): string {
  const h = createHash("sha256").update(`sick-accrual:${periodId}:${employeeId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Save the sick leave this payday's worked hours earned. */
export async function saveSickLeaveEarned(input: {
  readonly periodId: string;
  readonly periodLabel: string;
  readonly periodEnd: string;
  readonly policy: SickLeavePolicy;
  readonly workedHundredthHours: ReadonlyMap<string, number>;
  readonly actorId: string;
}): Promise<SickWrite> {
  const rows: Record<string, unknown>[] = [];
  for (const [employeeId, hours] of input.workedHundredthHours) {
    const earned = minutesEarned(hours, input.policy);
    if (!earned.ok) return { ok: false, message: `${earned.refusals[0].message} ${earned.refusals[0].fix}` };
    if (earned.value === 0) continue;
    rows.push({
      id: accrualId(input.periodId, employeeId),
      employee_id: employeeId,
      entry_date: input.periodEnd,
      entry_kind: "accrual",
      minutes: earned.value,
      pay_period_id: input.periodId,
      reason: `Earned from ${(hours / 100).toFixed(2)} hours worked, ${input.periodLabel}.`,
      created_by_staff_id: input.actorId,
    });
  }
  if (rows.length === 0) return { ok: true };
  const { error } = await createSupabaseAdminClient().from("sick_leave_ledger").upsert(rows, { onConflict: "id" });
  return error ? { ok: false, message: error.message } : { ok: true };
}

/**
 * Paid sick and paid holiday (GW-102) minutes per person for the paydays in a date range. ESD counts them
 * as hours; L&I does not.
 */
export async function loadPaidSickMinutes(range: {
  readonly start: string;
  readonly end: string;
}): Promise<{ readonly ok: true; readonly minutesByEmployee: ReadonlyMap<string, number> } | { readonly ok: false; readonly error: string }> {
  const minutesByEmployee = new Map<string, number>();
  const db = createSupabaseAdminClient();
  const [periods, runs] = await Promise.all([
    db.from("pay_periods").select("id, pay_date").gte("pay_date", range.start).lte("pay_date", range.end),
    loadRunsInBooks(db, range.start, range.end),
  ]);
  if (periods.error) return { ok: false, error: periods.error.message };
  if (!runs.ok) return { ok: false, error: runs.error };
  // GW-143: only paydays in the books, the same ones the wages come from.
  const paid = new Set(runs.value.counted.map((r) => r.pay_date));
  const ids = ((periods.data ?? []) as { id: string; pay_date: string }[]).filter((p) => paid.has(p.pay_date)).map((p) => p.id);
  if (ids.length === 0) return { ok: true, minutesByEmployee };
  const read = await readAll<{ employee_id: string; minutes: number }>("the paid sick leave", (from, to) =>
    db
      .from("sick_leave_ledger")
      .select("employee_id, minutes, id")
      .eq("entry_kind", "usage")
      .gt("paid_amount_cents", 0)
      .in("pay_period_id", ids)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (!read.ok) return read;
  const holiday = await loadHolidayMinutes(ids);
  if (!holiday.ok) return holiday;
  for (const r of [...read.value, ...holiday.rows]) minutesByEmployee.set(r.employee_id, (minutesByEmployee.get(r.employee_id) ?? 0) + Math.abs(r.minutes));
  return { ok: true, minutesByEmployee };
}

/**
 * GW-143. Give back what a payday took: the sick days it paid can be paid
 * again, and the leave its hours earned is removed until it is posted again.
 */
export async function releaseSickLeave(periodId: string): Promise<SickWrite> {
  const db = createSupabaseAdminClient();
  const used = await db
    .from("sick_leave_ledger")
    .update({ pay_period_id: null, paid_rate_milli_cents_per_hour: null, paid_amount_cents: null })
    .eq("pay_period_id", periodId)
    .eq("entry_kind", "usage");
  if (used.error) return { ok: false, message: used.error.message };
  const earned = await db.from("sick_leave_ledger").delete().eq("pay_period_id", periodId).eq("entry_kind", "accrual");
  return earned.error ? { ok: false, message: earned.error.message } : { ok: true };
}
