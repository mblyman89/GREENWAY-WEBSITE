/**
 * Employee product loans (Register S5) — database access.
 * Table employee_product_loans (0302); N-day policy in site_settings.
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import { DEFAULT_LOAN_DEDUCT_DAYS, canSettle, type LoanStatus } from "@/lib/pos/employee-loan-core";

export const LOAN_POLICY_KEY = "employee_loan_policy";

/** The policy as saved. Payroll uses this one: a failed read must never quietly become the default. */
export async function readLoanDeductDays(): Promise<{ ok: true; days: number } | { ok: false; message: string }> {
  const { data, error } = await createSupabaseAdminClient().from("site_settings").select("value_json").eq("key", LOAN_POLICY_KEY).maybeSingle();
  if (error) return { ok: false, message: error.message };
  const n = (data?.value_json as { deductDays?: unknown } | null)?.deductDays;
  return { ok: true, days: Number.isInteger(n) && (n as number) > 0 ? (n as number) : DEFAULT_LOAN_DEDUCT_DAYS };
}

export async function getLoanDeductDays(): Promise<number> {
  if (!isSupabaseServiceConfigured) return DEFAULT_LOAN_DEDUCT_DAYS;
  const r = await readLoanDeductDays().catch(() => null);
  return r?.ok ? r.days : DEFAULT_LOAN_DEDUCT_DAYS;
}

export async function setLoanDeductDays(days: number, byId: string | null): Promise<string | null> {
  if (!isSupabaseServiceConfigured) return "Database is not configured.";
  const { error } = await createSupabaseAdminClient()
    .from("site_settings")
    .upsert(
      {
        key: LOAN_POLICY_KEY,
        label: "Employee tabs: deduct unpaid product loans from pay after N days (Register S5)",
        value_json: { deductDays: days },
        updated_by: byId,
      },
      { onConflict: "key" },
    );
  return error ? error.message : null;
}

export type OpenLoanInput = {
  clientUuid: string;
  orderId: string;
  employeeId: string;
  cashierId: string | null;
  witnessId: string | null;
  registerId: string | null;
  amountMinor: number;
  ackText: string;
  takenAtIso: string;
};

/** Idempotent on client_uuid (a sync retry never opens a second loan). */
export async function openEmployeeLoan(i: OpenLoanInput): Promise<string | null> {
  const { error } = await createSupabaseAdminClient()
    .from("employee_product_loans")
    .upsert(
      {
        client_uuid: i.clientUuid,
        order_id: i.orderId,
        employee_id: i.employeeId,
        cashier_id: i.cashierId,
        witness_id: i.witnessId,
        register_id: i.registerId,
        amount_minor: i.amountMinor,
        ack_text: i.ackText,
        taken_at: i.takenAtIso,
      },
      { onConflict: "client_uuid", ignoreDuplicates: true },
    );
  if (!error) return null;
  return /relation .*employee_product_loans.* does not exist|42P01/i.test(`${error.code} ${error.message}`)
    ? "employee_product_loans table missing — apply migration 0302."
    : error.message;
}

/** GW-091: how a sale was paid, and its tab when it was a pay-later sale. */
export type SaleTab = { isTab: false } | { isTab: true; loan: { id: string; status: LoanStatus; amountMinor: number } | null };

/** The register's own record decides; the tab record is the second witness. Throws on a failed read. */
export async function readSaleTab(admin: ReturnType<typeof createSupabaseAdminClient>, orderId: string): Promise<SaleTab> {
  const [ev, loan] = await Promise.all([
    admin.from("pos_sale_events").select("payment_method:payload->>paymentMethod").eq("order_id", orderId).limit(5),
    admin.from("employee_product_loans").select("id, status, amount_minor").eq("order_id", orderId).limit(1),
  ]);
  const err = ev.error ?? loan.error;
  if (err) throw new Error(`Could not check how this sale was paid: ${err.message}`);
  const l = ((loan.data as { id: string; status: LoanStatus; amount_minor: number }[] | null) ?? [])[0] ?? null;
  const said = ((ev.data as { payment_method: string | null }[] | null) ?? []).some((e) => e.payment_method === "employee_tab");
  if (!said && !l) return { isTab: false };
  return { isTab: true, loan: l ? { id: l.id, status: l.status, amountMinor: Number(l.amount_minor) } : null };
}

/** GW-091: the sale was voided, so nothing is owed any more. No expense: the void entry clears 12100. */
export async function closeTabForVoid(loanId: string, note: string): Promise<string | null> {
  const { data, error } = await createSupabaseAdminClient()
    .from("employee_product_loans")
    .update({ status: "forgiven", settled_at: new Date().toISOString(), settle_note: note.slice(0, 300) })
    .eq("id", loanId)
    .eq("status", "open")
    .select("id");
  if (error) return error.message;
  return (data ?? []).length === 1 ? null : "the tab was settled by someone else at the same moment";
}

export type LoanListRow = {
  id: string;
  employee_id: string;
  order_id: string | null;
  amount_minor: number;
  status: LoanStatus;
  taken_at: string;
  settled_at: string | null;
  settle_note: string | null;
  witness_id: string | null;
};

export async function listEmployeeLoans(): Promise<{ rows: LoanListRow[]; migrationMissing: boolean; error: string | null }> {
  if (!isSupabaseServiceConfigured) return { rows: [], migrationMissing: false, error: null };
  // Paged (never a .limit(N>=1000): PostgREST caps a single read at 1000).
  const admin = createSupabaseAdminClient();
  let failure: { code?: string; message: string } | null = null;
  const rows = await pagedAll<LoanListRow>(async (from, to) => {
    const { data, error } = await admin
      .from("employee_product_loans")
      .select("id, employee_id, order_id, amount_minor, status, taken_at, settled_at, settle_note, witness_id")
      .order("taken_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) {
      failure = error;
      return [];
    }
    return (data ?? []) as LoanListRow[];
  });
  if (failure) {
    const f = failure as { code?: string; message: string };
    const missing = /does not exist|42P01/i.test(`${f.code} ${f.message}`);
    return { rows: [], migrationMissing: missing, error: missing ? null : f.message };
  }
  return { rows, migrationMissing: false, error: null };
}

export async function settleEmployeeLoan(
  id: string,
  to: LoanStatus,
  byId: string | null,
  note: string | null,
): Promise<{ ok: true; before: LoanListRow } | { ok: false; error: string }> {
  const admin = createSupabaseAdminClient();
  const { data: row, error: readError } = await admin
    .from("employee_product_loans")
    .select("id, employee_id, order_id, amount_minor, status, taken_at, settled_at, settle_note, witness_id")
    .eq("id", id)
    .maybeSingle<LoanListRow>();
  if (readError) return { ok: false, error: `The tab could not be read: ${readError.message}` };
  if (!row) return { ok: false, error: "Loan not found." };
  if (!canSettle(row.status, to)) return { ok: false, error: `A ${row.status} loan cannot be marked ${to}.` };
  const { data: changed, error } = await admin
    .from("employee_product_loans")
    .update({ status: to, settled_at: new Date().toISOString(), settled_by: byId, settle_note: note })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) return { ok: false, error: error.message };
  if ((changed ?? []).length === 0) return { ok: false, error: "Someone else settled this tab just now. Reload the page." };
  return { ok: true, before: row };
}

export async function employeeNames(ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length || !isSupabaseServiceConfigured) return out;
  const found = await chunkedIn(uniq, async (chunk) => {
    const { data } = await createSupabaseAdminClient().from("employees").select("id, full_name").in("id", chunk);
    return (data as { id: string; full_name: string | null }[] | null) ?? [];
  });
  for (const r of found) out[r.id] = r.full_name?.trim() || "Employee";
  return out;
}
