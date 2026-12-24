/**
 * Sage Bridge server store (SB2–SB5). Service-role reads/writes for the /admin/books/sage hub.
 * Pure logic lives in sage-bridge-core.ts. docs/sage-bridge/SAGE-BRIDGE-PLAN.md
 */
import "server-only";
import { mustRead } from "@/lib/supabase/must-read";
import { pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pagedAll, chunkedIn } from "@/lib/supabase/chunked-in";
import { parseChartOfAccounts } from "@/lib/accounting/sage-helper-core";
import type { AccountsForm, SavedAccount } from "@/lib/accounting/sage-payroll-accounts-core";
import { getSageExportSettings } from "@/lib/accounting/sage-exports";
import {
  directionOf,
  merchantKeyOf,
  suggestFor,
  sidesFor,
  splitBankLines,
  buildBankReceiptsCsv,
  buildBankPaymentsCsv,
  buildBankJournalCsv,
  buildTimeTicketsCsv,
  totalHoursByEmployee,
  batchId,
  type BankRule,
  type CodedBankLine,
  type WorkPunch,
} from "@/lib/accounting/sage-bridge-core";

export type SageAccount = { account_id: string; description: string; account_type: string | null; inactive: boolean };

export type SageBridgeSettings = {
  excise: string;
  stateTax: string;
  localTax: string;
  activityItem: string;
  payLevel: number;
};

/** Replace the stored chart with an uploaded CHART.CSV. Returns counts. */
export async function loadChartCsv(text: string): Promise<{ ok: true; count: number; warnings: string[] } | { ok: false; error: string }> {
  const coa = parseChartOfAccounts(text);
  if (!coa.ok || coa.accounts.length === 0) return { ok: false, error: "No accounts found. Is this Sage's CHART.CSV export?" };
  const admin = createSupabaseAdminClient();
  const rows = coa.accounts
    .filter((a) => a.id && a.id.length <= 15)
    .map((a) => ({ account_id: a.id, description: a.description ?? "", account_type: a.typeLabel || null, inactive: a.inactive, loaded_at: new Date().toISOString() }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("sage_accounts").upsert(rows.slice(i, i + 500), { onConflict: "account_id" });
    if (error) return { ok: false, error: error.message };
  }
  // Accounts no longer in the file are marked inactive (never silently deleted).
  const keep = new Set(rows.map((r) => r.account_id));
  const existing = await listSageAccounts();
  const gone = existing.filter((a) => !keep.has(a.account_id) && !a.inactive).map((a) => a.account_id);
  if (gone.length) {
    const { error } = await admin.from("sage_accounts").update({ inactive: true }).in("account_id", gone);
    if (error) return { ok: false, error: `The new accounts were loaded, but the ones you removed in Sage could not be marked inactive: ${error.message}` };
  }
  return { ok: true, count: rows.length, warnings: [...coa.warnings, ...(gone.length ? [`${gone.length} account(s) not in this file were marked inactive.`] : [])] };
}

export async function listSageAccounts(): Promise<SageAccount[]> {
  const admin = createSupabaseAdminClient();
  return pagedAll<SageAccount>(async (from, to) => {
    const data = mustRead("the Sage chart of accounts", await admin.from("sage_accounts").select("account_id, description, account_type, inactive").order("account_id").range(from, to));
    return (data ?? []) as SageAccount[];
  });
}

export async function getSageBridgeSettings(): Promise<SageBridgeSettings> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the accounting settings", await admin
    .from("accounting_settings")
    .select("sage_excise_agency_id, sage_state_tax_agency_id, sage_local_tax_agency_id, sage_time_activity_item_id, sage_time_pay_level")
    .eq("id", true)
    .maybeSingle());
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    excise: String(d.sage_excise_agency_id ?? "WA_LCB01"),
    stateTax: String(d.sage_state_tax_agency_id ?? "WA_DOR01"),
    localTax: String(d.sage_local_tax_agency_id ?? "WA_DOR02"),
    activityItem: String(d.sage_time_activity_item_id ?? ""),
    payLevel: Number(d.sage_time_pay_level ?? 1) || 1,
  };
}

export type BankAccountRow = { account_id: string; label: string; sage_cash_account: string | null; type?: string | null };
export async function listBankAccounts(): Promise<BankAccountRow[]> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the bank accounts", await admin.from("plaid_accounts").select("account_id, name, custom_name, mask, sage_cash_account, type").order("name"));
  return ((data ?? []) as { account_id: string; name: string | null; custom_name: string | null; mask: string | null; sage_cash_account: string | null; type: string | null }[]).map((a) => ({
    account_id: a.account_id,
    label: `${a.custom_name || a.name || "Account"}${a.mask ? ` ••${a.mask}` : ""}`,
    sage_cash_account: a.sage_cash_account,
    type: a.type,
  }));
}

/** U2: connection status for the hub: each Plaid account, its login health and its Sage cash account. */
export type BankStatusRow = {
  account_id: string; label: string; institution: string; role: string | null; active: boolean;
  balanceCents: number | null; balanceAt: string | null; itemStatus: string; lastSync: string | null; sage_cash_account: string | null;
};
export async function listBankStatus(): Promise<BankStatusRow[]> {
  const admin = createSupabaseAdminClient();
  const [acctsRead, itemsRead] = await Promise.all([
    admin.from("plaid_accounts").select("account_id, item_id, name, custom_name, mask, role, active, current_balance_cents, balances_updated_at, sage_cash_account").order("name"),
    admin.from("plaid_items").select("item_id, institution_name, status, last_successful_sync"),
  ]);
  const accts = mustRead("the bank accounts", acctsRead);
  const items = mustRead("the bank connections", itemsRead);
  type A = { account_id: string; item_id: string; name: string | null; custom_name: string | null; mask: string | null; role: string | null; active: boolean; current_balance_cents: number | null; balances_updated_at: string | null; sage_cash_account: string | null };
  type I = { item_id: string; institution_name: string | null; status: string; last_successful_sync: string | null };
  const byItem = new Map(((items ?? []) as I[]).map((i) => [i.item_id, i]));
  return ((accts ?? []) as A[]).map((a) => {
    const it = byItem.get(a.item_id);
    return {
      account_id: a.account_id,
      label: `${a.custom_name || a.name || "Account"}${a.mask ? ` ••${a.mask}` : ""}`,
      institution: it?.institution_name ?? "",
      role: a.role,
      active: a.active,
      balanceCents: a.current_balance_cents,
      balanceAt: a.balances_updated_at,
      itemStatus: it?.status ?? "unknown",
      lastSync: it?.last_successful_sync ?? null,
      sage_cash_account: a.sage_cash_account,
    };
  });
}

export type EmployeeRow = { id: string; full_name: string; sage_employee_id: string | null };
export async function listActiveEmployees(): Promise<EmployeeRow[]> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the employees", await admin.from("employees").select("id, full_name, sage_employee_id").eq("active", true).order("full_name"));
  return (data ?? []) as EmployeeRow[];
}

export type VendorPick = { id: string; display_name: string; sage_vendor_id: string | null; vendor_kind: string };
export async function listVendorPicks(): Promise<VendorPick[]> {
  const admin = createSupabaseAdminClient();
  return pagedAll<VendorPick>(async (from, to) => {
    const data = mustRead("the vendors", await admin
      .from("vendors")
      .select("id, display_name, sage_vendor_id, vendor_kind")
      .is("merged_into_id", null)
      .neq("status", "archived")
      .order("display_name")
      .order("id")
      .range(from, to));
    return (data ?? []) as VendorPick[];
  });
}

export async function listRules(): Promise<(BankRule & { id: string })[]> {
  const admin = createSupabaseAdminClient();
  const rows = await pagedAll<{ id: string; merchant_key: string; direction: "in" | "out"; vendor_id: string | null; gl_account: string; memo: string | null }>(async (from, to) => {
    const data = mustRead("the bank rules", await admin.from("sage_bank_rules").select("id, merchant_key, direction, vendor_id, gl_account, memo").eq("active", true).order("id").range(from, to));
    return (data ?? []) as never[];
  });
  return rows.map((r) => ({ id: r.id, merchantKey: r.merchant_key, direction: r.direction, vendorId: r.vendor_id, glAccount: r.gl_account, memo: r.memo }));
}

export type BankTableRow = {
  id: string;
  date: string;
  name: string;
  amountCents: number;
  accountId: string;
  direction: "in" | "out";
  status: "open" | "suggested" | "confirmed" | "ignored" | "exported";
  vendorId: string | null;
  account: string; // the non-bank side
  memo: string;
  batch: string | null;
};

/** The bank table for a date range + filter. Suggestions are computed, never saved until confirmed. */
export async function loadBankTable(from: string, to: string, filter: string, accountId: string): Promise<BankTableRow[]> {
  const admin = createSupabaseAdminClient();
  type Tx = { id: string; date: string; name: string | null; merchant_name: string | null; amount_cents: number; account_id: string };
  const txs = await pagedAll<Tx>(async (f, t) => {
    let q = admin
      .from("plaid_transactions")
      .select("id, date, name, merchant_name, amount_cents, account_id")
      .gte("date", from)
      .lte("date", to)
      .eq("pending", false)
      .not("removed", "is", true)
      .order("date", { ascending: false })
      .order("id")
      .range(f, t);
    if (accountId) q = q.eq("account_id", accountId);
    const data = mustRead("the bank lines", await q);
    return (data ?? []) as Tx[];
  });
  type As = { plaid_transaction_id: string; vendor_id: string | null; debit_account: string | null; credit_account: string | null; memo: string | null; status: string; exported_batch: string | null };
  const assigned = await chunkedIn<string, As>(txs.map((t) => t.id), async (chunk, f, t) => {
    const data = mustRead("the coded bank lines", await admin
      .from("sage_bank_assignments")
      .select("plaid_transaction_id, vendor_id, debit_account, credit_account, memo, status, exported_batch")
      .in("plaid_transaction_id", chunk)
      .order("plaid_transaction_id")
      .range(f, t));
    return (data ?? []) as As[];
  });
  const byTx = new Map(assigned.map((a) => [a.plaid_transaction_id, a]));
  const rules = await listRules();
  const rows: BankTableRow[] = txs.map((t) => {
    const dir = directionOf(t.amount_cents);
    const a = byTx.get(t.id);
    if (a) {
      return {
        id: t.id, date: t.date, name: t.merchant_name || t.name || "", amountCents: t.amount_cents, accountId: t.account_id, direction: dir,
        status: a.status as BankTableRow["status"], vendorId: a.vendor_id,
        account: (dir === "out" ? a.debit_account : a.credit_account) ?? "", memo: a.memo ?? "", batch: a.exported_batch,
      };
    }
    const s = suggestFor(rules, merchantKeyOf(t.merchant_name, t.name), dir);
    return {
      id: t.id, date: t.date, name: t.merchant_name || t.name || "", amountCents: t.amount_cents, accountId: t.account_id, direction: dir,
      status: s ? "suggested" : "open", vendorId: s?.vendorId ?? null, account: s?.glAccount ?? "", memo: s?.memo ?? "", batch: null,
    };
  });
  if (filter === "todo") return rows.filter((r) => r.status === "open" || r.status === "suggested");
  if (filter === "ready") return rows.filter((r) => r.status === "confirmed");
  if (filter === "exported") return rows.filter((r) => r.status === "exported");
  return rows;
}

/** Confirm (code) bank lines. Learns a rule per merchant + direction. Never touches exported rows. */
export async function confirmBankLines(
  items: { id: string; vendorId: string | null; account: string; memo: string; ignore?: boolean }[],
  actor: string,
): Promise<{ ok: true; saved: number; skipped: number } | { ok: false; error: string }> {
  if (!items.length) return { ok: true, saved: 0, skipped: 0 };
  const admin = createSupabaseAdminClient();
  type Tx = { id: string; name: string | null; merchant_name: string | null; amount_cents: number; account_id: string };
  const txs = await chunkedIn<string, Tx>(items.map((i) => i.id), async (chunk, f, t) => {
    const data = mustRead("the bank lines", await admin.from("plaid_transactions").select("id, name, merchant_name, amount_cents, account_id").in("id", chunk).order("id").range(f, t));
    return (data ?? []) as Tx[];
  });
  const exported = await chunkedIn<string, { plaid_transaction_id: string }>(items.map((i) => i.id), async (chunk, f, t) => {
    const data = mustRead("the coded bank lines", await admin.from("sage_bank_assignments").select("plaid_transaction_id").eq("status", "exported").in("plaid_transaction_id", chunk).order("plaid_transaction_id").range(f, t));
    return (data ?? []) as { plaid_transaction_id: string }[];
  });
  const locked = new Set(exported.map((e) => e.plaid_transaction_id));
  const txById = new Map(txs.map((t) => [t.id, t]));
  const banks = new Map((await listBankAccounts()).map((b) => [b.account_id, b.sage_cash_account ?? ""]));
  let saved = 0;
  let skipped = 0;
  const rules = new Map<string, { merchant_key: string; direction: string; vendor_id: string | null; gl_account: string; memo: string | null }>();
  const rows = [];
  for (const it of items) {
    const tx = txById.get(it.id);
    if (!tx || locked.has(it.id)) { skipped += 1; continue; }
    const dir = directionOf(tx.amount_cents);
    if (it.ignore) {
      rows.push({ plaid_transaction_id: it.id, status: "ignored", vendor_id: null, debit_account: null, credit_account: null, memo: it.memo || null, confirmed_by: actor });
      saved += 1;
      continue;
    }
    const bank = banks.get(tx.account_id) ?? "";
    if (!it.account || !bank) { skipped += 1; continue; }
    const s = sidesFor(dir, it.account, bank);
    rows.push({ plaid_transaction_id: it.id, status: "confirmed", vendor_id: it.vendorId, debit_account: s.debit, credit_account: s.credit, memo: it.memo || null, confirmed_by: actor });
    const key = merchantKeyOf(tx.merchant_name, tx.name);
    if (key) rules.set(`${key}|${dir}`, { merchant_key: key, direction: dir, vendor_id: it.vendorId, gl_account: it.account, memo: it.memo || null });
    saved += 1;
  }
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("sage_bank_assignments").upsert(rows.slice(i, i + 500), { onConflict: "plaid_transaction_id" });
    if (error) return { ok: false, error: error.message };
  }
  if (rules.size) {
    const { error } = await admin.from("sage_bank_rules").upsert([...rules.values()], { onConflict: "merchant_key,direction" });
    if (error) return { ok: false, error: `Saved, but the rule could not be remembered: ${error.message}` };
  }
  return { ok: true, saved, skipped };
}

/** Build the bank export for every confirmed (not yet exported) line; optionally stamp them exported. */
/** Confirmed (coded, not yet sent) bank lines, split the way the downloads will split them. */
export async function loadConfirmedSplit() {
  const admin = createSupabaseAdminClient();
  type As = { id: string; plaid_transaction_id: string; vendor_id: string | null; debit_account: string; credit_account: string; memo: string | null };
  const as = await pagedAll<As>(async (f, t) => {
    const data = mustRead("the coded bank lines", await admin
      .from("sage_bank_assignments")
      .select("id, plaid_transaction_id, vendor_id, debit_account, credit_account, memo")
      .eq("status", "confirmed")
      .order("id")
      .range(f, t));
    return (data ?? []) as As[];
  });
  const txs = await chunkedIn<string, { id: string; date: string; name: string | null; merchant_name: string | null; amount_cents: number }>(
    as.map((a) => a.plaid_transaction_id),
    async (chunk, f, t) => {
      const data = mustRead("the bank lines", await admin.from("plaid_transactions").select("id, date, name, merchant_name, amount_cents").in("id", chunk).order("id").range(f, t));
      return (data ?? []) as never[];
    },
  );
  const vIds = [...new Set(as.map((a) => a.vendor_id).filter((v): v is string => !!v))];
  const vendors = await chunkedIn<string, { id: string; sage_vendor_id: string | null }>(vIds, async (chunk, f, t) => {
    const data = mustRead("the vendors", await admin.from("vendors").select("id, sage_vendor_id").in("id", chunk).order("id").range(f, t));
    return (data ?? []) as never[];
  });
  const sageId = new Map(vendors.map((v) => [v.id, v.sage_vendor_id]));
  const txById = new Map(txs.map((t) => [t.id, t]));
  const lines: (CodedBankLine & { assignmentId: string })[] = [];
  for (const a of as) {
    const t = txById.get(a.plaid_transaction_id);
    if (!t) continue;
    lines.push({
      assignmentId: a.id, id: t.id, date: t.date, amountCents: t.amount_cents, name: t.merchant_name || t.name || "",
      vendorSageId: a.vendor_id ? sageId.get(a.vendor_id) ?? null : null, debit: a.debit_account, credit: a.credit_account, memo: a.memo ?? "",
    });
  }
  // U2: cash moves (deposits, transfers between the checking accounts, change-fund withdrawals)
  // go out as Cash Receipts, the way the owner books them in Sage. Paired transfer "out" halves are
  // stamped together with the receipts so a transfer is never counted twice.
  const [banksRead, cashSettings] = await Promise.all([
    admin.from("plaid_accounts").select("sage_cash_account, type"),
    getSageExportSettings(),
  ]);
  // SP1: a credit card's "cash account" is its Sage liability account. It is not cash: it never makes a
  // cash move, and paying the card from checking is paired once and journaled.
  const rawBanks = (mustRead("the bank accounts", banksRead) ?? []) as { sage_cash_account: string | null; type: string | null }[];
  const cardAccts = new Set(rawBanks.filter((b) => b.type === "credit").map((b) => b.sage_cash_account ?? "").filter(Boolean));
  const bankCash = new Set(rawBanks.filter((b) => b.type !== "credit").map((b) => b.sage_cash_account ?? "").filter(Boolean));
  const split = splitBankLines(lines, cashSettings.glCashOnHand, bankCash, true, cardAccts);
  return { lines, split, bankCash, cashOnHand: cashSettings.glCashOnHand, as, noSageId: lines.filter((l) => l.amountCents > 0 && !l.vendorSageId && as.find((x) => x.id === l.assignmentId)?.vendor_id).length };
}

export async function buildBankExport(kind: "payments" | "journal" | "receipts", stamp: boolean, customerId = "TRANSFER") {
  const { split, bankCash, cashOnHand, noSageId } = await loadConfirmedSplit();
  const pick = (kind === "payments" ? split.payments : kind === "receipts" ? split.receipts : split.journal) as (CodedBankLine & { assignmentId: string })[];
  const batch = batchId(new Date());
  const built =
    kind === "payments"
      ? buildBankPaymentsCsv(pick, batch)
      : kind === "receipts"
        ? buildBankReceiptsCsv(pick, batch, cashOnHand, bankCash, customerId)
        : buildBankJournalCsv(pick, batch);
  if (kind === "receipts" && split.paired.length) built.warnings.push(`${split.paired.length} transfer line(s) were the other half of a transfer already in this file, so they are not repeated.`);
  if (noSageId && kind === "journal") built.warnings.push(`${noSageId} line(s) have a vendor without a Sage Vendor ID, so they went to the General Journal.`);
  const assignmentIds = pick.length === 0 ? [] : [...pick, ...(kind === "receipts" ? (split.paired as (CodedBankLine & { assignmentId: string })[]) : [])].map((p) => p.assignmentId);
  if (stamp) await stampBankLinesExported(assignmentIds, batch);
  return { ...built, assignmentIds };
}

/**
 * Mark bank lines as sent to Sage so they can never go out twice. All or
 * nothing: if a later chunk fails, the earlier ones are put back and it throws,
 * so nobody gets a file whose lines still look unsent.
 */
export async function stampBankLinesExported(ids: readonly string[], batch: string = batchId(new Date())): Promise<void> {
  const admin = createSupabaseAdminClient();
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await admin
      .from("sage_bank_assignments")
      .update({ status: "exported", exported_batch: batch, exported_at: new Date().toISOString() })
      .in("id", ids.slice(i, i + 200));
    if (!error) continue;
    let undone = true;
    for (let j = 0; j < i; j += 200) {
      const { error: undo } = await admin
        .from("sage_bank_assignments")
        .update({ status: "confirmed", exported_batch: null, exported_at: null })
        .in("id", ids.slice(j, j + 200))
        .eq("exported_batch", batch);
      if (undo) undone = false;
    }
    throw new Error(
      `The bank lines could not be marked as sent (${error.message}). ${undone ? "Nothing was marked, so it is safe to try again." : `Some lines are marked as batch ${batch} but no file was made: look for that batch on the bank list first.`}`,
    );
  }
}

/** TIME.CSV for a date range: closed work punches grouped per employee per Pacific day. */
/** UX3: per-employee total hours for the period (same punches as the time-ticket file). */
export async function loadHoursSummary(from: string, to: string) {
  const admin = createSupabaseAdminClient();
  type P = { employee_id: string; clock_in_at: string; minutes: number | null };
  const rows = await pagedAll<P>(async (f, t) => {
    const data = mustRead("the time punches", await admin
      .from("time_punches")
      .select("employee_id, clock_in_at, minutes")
      .eq("punch_kind", "work")
      .not("clock_out_at", "is", null)
      .gte("clock_in_at", pacificWallTimeToUtcISO(from, "start"))
      .lte("clock_in_at", pacificWallTimeToUtcISO(to, "end"))
      .order("clock_in_at")
      .order("id")
      .range(f, t));
    return (data ?? []) as P[];
  });
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
  const totals = totalHoursByEmployee(rows.map((r) => ({ employeeId: r.employee_id, day: fmt.format(new Date(r.clock_in_at)), minutes: Number(r.minutes ?? 0) })));
  const emps = new Map((await listActiveEmployees()).map((e) => [e.id, e]));
  return totals
    .map((t) => ({ ...t, name: emps.get(t.employeeId)?.full_name ?? "(inactive employee)", sageId: emps.get(t.employeeId)?.sage_employee_id ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function buildTimeExport(from: string, to: string) {
  const admin = createSupabaseAdminClient();
  const s = await getSageBridgeSettings();
  type P = { employee_id: string; clock_in_at: string; minutes: number | null };
  const rows = await pagedAll<P>(async (f, t) => {
    const data = mustRead("the time punches", await admin
      .from("time_punches")
      .select("employee_id, clock_in_at, minutes")
      .eq("punch_kind", "work")
      .not("clock_out_at", "is", null)
      .gte("clock_in_at", pacificWallTimeToUtcISO(from, "start"))
      .lte("clock_in_at", pacificWallTimeToUtcISO(to, "end"))
      .order("clock_in_at")
      .order("id")
      .range(f, t));
    return (data ?? []) as P[];
  });
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
  const punches: WorkPunch[] = rows.map((r) => ({ employeeId: r.employee_id, day: fmt.format(new Date(r.clock_in_at)), minutes: Number(r.minutes ?? 0) }));
  const emps = await listActiveEmployees();
  const ids: Record<string, string> = {};
  for (const e of emps) if (e.sage_employee_id) ids[e.id] = e.sage_employee_id;
  return buildTimeTicketsCsv(punches, ids, { activityItemId: s.activityItem, payLevel: s.payLevel });
}

// ---------------------------------------------------------------------------
// PS3: per-employee Sage payroll account IDs (employee_sage_accounts, 0380)
// ---------------------------------------------------------------------------
export type EmployeeRoleFact = { laborRoleCode: string; label: string; costClass: string; neverInventoriable: boolean };

/** The person's current labor role (employee_pay) joined to gl_payroll_labor_roles (0188). Null when unknown. */
export async function loadEmployeeRoleFact(employeeId: string): Promise<EmployeeRoleFact | null> {
  const admin = createSupabaseAdminClient();
  const pay = mustRead("the pay rates", await admin.from("employee_pay").select("labor_role_code").eq("employee_id", employeeId).eq("is_current", true).maybeSingle());
  const code = (pay as { labor_role_code?: string } | null)?.labor_role_code;
  if (!code) return null;
  const role = mustRead("the labor roles", await admin.from("gl_payroll_labor_roles").select("code, label, cost_class, never_inventoriable").eq("code", code).maybeSingle());
  const r = role as { code: string; label: string; cost_class: string; never_inventoriable: boolean } | null;
  return r ? { laborRoleCode: r.code, label: r.label, costClass: r.cost_class, neverInventoriable: r.never_inventoriable } : null;
}

export async function loadEmployeeSageAccounts(employeeId: string): Promise<{ ok: true; rows: SavedAccount[] } | { ok: false; missing: boolean; message: string }> {
  const { data, error } = await createSupabaseAdminClient()
    .from("employee_sage_accounts")
    .select("side, field_key, liability_account, expense_account")
    .eq("employee_id", employeeId);
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205" || /employee_sage_accounts/.test(error.message ?? "");
    return { ok: false, missing, message: missing ? "Apply migration 0380_payroll_sage_parity.sql to save payroll accounts." : error.message };
  }
  return { ok: true, rows: (data ?? []) as SavedAccount[] };
}

/** MP1: how many employees have at least one saved Sage payroll account (0 before 0380). */
export async function countEmployeesWithPayrollAccounts(): Promise<number> {
  type R = { employee_id: string; liability_account: string | null; expense_account: string | null };
  const admin = createSupabaseAdminClient();
  const rows = await pagedAll<R>(async (from, to) =>
    (mustRead("the employees' Sage accounts", await admin.from("employee_sage_accounts").select("employee_id, liability_account, expense_account").order("employee_id").order("side").order("field_key").range(from, to)) ?? []) as R[]);
  return new Set(rows.filter((r) => r.liability_account || r.expense_account).map((r) => r.employee_id)).size;
}

export async function saveEmployeeSageAccounts(employeeId: string, rows: AccountsForm, actorId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await createSupabaseAdminClient()
    .from("employee_sage_accounts")
    .upsert(rows.map((r) => ({ employee_id: employeeId, ...r, updated_by: actorId, updated_at: now })), { onConflict: "employee_id,side,field_key" });
  if (error) throw new Error(/employee_sage_accounts/.test(error.message ?? "") && /exist|schema cache|find/i.test(error.message ?? "") ? "Apply migration 0380_payroll_sage_parity.sql first." : error.message);
}
