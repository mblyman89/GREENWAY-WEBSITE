/**
 * src/lib/payroll/pay-run-tabs-store.ts   (GW-091, GW-102)   SERVER-ONLY
 *
 * Reads the staff tabs a payday may collect and marks the ones it did. The
 * decisions are in pay-run-tabs-core.ts. Marked BEFORE the books are touched,
 * the same order as sick leave, so a tab can never be on two checks.
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { readLoanDeductDays } from "@/lib/pos/employee-loan-store";
import type { LoanStatus } from "@/lib/pos/employee-loan-core";
import { pacificDayKey } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { payTag, type PayTab } from "./pay-run-tabs-core";
import { PAYROLL_STARTS } from "./payroll-payment-core";

export type TabFacts = { readonly tabsByEmployee: ReadonlyMap<string, readonly PayTab[]>; readonly deductDays: number };

type Row = { id: string; employee_id: string; amount_minor: number; status: LoanStatus; taken_at: string; settle_note: string | null; ack_text: string | null };

export async function loadTabFacts(employeeIds: readonly string[], payDateIso: string): Promise<{ readonly facts: TabFacts | null; readonly readFailed: string | null }> {
  const tabsByEmployee = new Map<string, PayTab[]>();
  // Paydays before this system started paying were Sage's.
  if (employeeIds.length === 0 || payDateIso < PAYROLL_STARTS) return { facts: { tabsByEmployee, deductDays: 0 }, readFailed: null };
  const db = createSupabaseAdminClient();
  const [rows, days] = await Promise.all([
    readAll<Row>("the staff tabs", (from, to) =>
      db
        .from("employee_product_loans")
        .select("id, employee_id, amount_minor, status, taken_at, settle_note, ack_text")
        .in("employee_id", [...employeeIds])
        .in("status", ["open", "deducted"])
        .order("id", { ascending: true })
        .range(from, to),
    ),
    readLoanDeductDays(),
  ]);
  if (!rows.ok) return { facts: null, readFailed: rows.error };
  if (!days.ok) return { facts: null, readFailed: days.message };
  for (const r of rows.value) {
    const tab: PayTab = {
      id: r.id,
      employeeId: r.employee_id,
      amountCents: Number(r.amount_minor),
      status: r.status,
      takenDay: pacificDayKey(r.taken_at),
      settleNote: r.settle_note,
      ackText: r.ack_text,
    };
    tabsByEmployee.set(r.employee_id, [...(tabsByEmployee.get(r.employee_id) ?? []), tab]);
  }
  return { facts: { tabsByEmployee, deductDays: days.days }, readFailed: null };
}

/** Mark each tab as taken by this payday. Safe to run again. */
export async function markTabsDeducted(input: {
  readonly periodId: string;
  readonly payDateIso: string;
  readonly people: ReadonlyMap<string, readonly PayTab[]>;
  readonly actorId: string;
}): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  const db = createSupabaseAdminClient();
  for (const tabs of input.people.values()) {
    for (const t of tabs) {
      if (t.status === "deducted") continue; // already marked for this payday (pickTabs checked the tag)
      const { data, error } = await db
        .from("employee_product_loans")
        .update({
          status: "deducted",
          settled_at: new Date().toISOString(),
          settled_by: input.actorId,
          settle_note: `Taken out of the ${input.payDateIso} paycheck ${payTag(input.periodId)}`,
        })
        .eq("id", t.id)
        .eq("status", "open")
        .select("id");
      if (error) return { ok: false, message: error.message };
      if ((data ?? []).length !== 1) return { ok: false, message: `the staff tab from ${t.takenDay} was just settled another way` };
    }
  }
  return { ok: true };
}

/** GW-143. Open the tabs this payday took again, because nobody was paid from it. */
export async function reopenTabs(periodId: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  const db = createSupabaseAdminClient();
  const tag = payTag(periodId);
  const taken = await readAll<{ id: string; settle_note: string | null }>("the staff tabs this payday took", (from, to) =>
    db.from("employee_product_loans").select("id, settle_note").eq("status", "deducted").like("settle_note", `%${periodId}%`).order("id", { ascending: true }).range(from, to),
  );
  if (!taken.ok) return { ok: false, message: taken.error };
  const ids = taken.value.filter((t) => t.settle_note?.includes(tag)).map((t) => t.id);
  if (ids.length === 0) return { ok: true };
  const { error } = await db.from("employee_product_loans").update({ status: "open", settled_at: null, settled_by: null, settle_note: null }).in("id", ids).eq("status", "deducted");
  return error ? { ok: false, message: error.message } : { ok: true };
}
