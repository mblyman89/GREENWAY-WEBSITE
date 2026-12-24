import "server-only";
/**
 * SH1 — server side of "learn from your Sage history". Reads the uploads on tab 2 (Payments,
 * Receipts, Employee List) and the bank lines we hold, then asks the pure core
 * (sage-history-core) for suggestions. Read-only; the hub's approve buttons do the writing.
 */
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { latestUploadText } from "@/lib/accounting/sage-helper";
import { listBankAccounts, listActiveEmployees, listVendorPicks, listRules } from "@/lib/accounting/sage-bridge";
import { nameKey } from "@/lib/accounting/sage-lists-core";
import {
  sageTxnsFromExport, matchHistory, payrollFromEmployeeList, payLevelSummary,
  type BankLine, type CashProposal, type RuleProposal, type SagePayrollEmployee,
} from "@/lib/accounting/sage-history-core";

export type HistoryCash = CashProposal & { label: string; current: string | null };
export type HistoryRule = RuleProposal & { vendorId: string | null; vendorName: string | null; existing: boolean };
export type HistoryPayroll = { employeeId: string; name: string; sage: SagePayrollEmployee };
export type HistoryReport = {
  sources: { payments: string | null; receipts: string | null; employees: string | null };
  matched: number; total: number;
  cash: HistoryCash[]; rules: HistoryRule[];
  payroll: HistoryPayroll[]; payLevels: string | null; otherFields: string[];
};

async function bankLinesSince(from: string): Promise<BankLine[]> {
  const admin = createSupabaseAdminClient();
  type R = { account_id: string; date: string; amount_cents: number; merchant_name: string | null; name: string | null };
  const rows = await pagedAll<R>(async (f, t) => {
    const data = mustRead("the bank lines", await admin.from("plaid_transactions").select("account_id, date, amount_cents, merchant_name, name").eq("removed", false).gte("date", from).order("date").order("id").range(f, t));
    return (data ?? []) as R[];
  });
  return rows.map((r) => ({ accountId: r.account_id, date: r.date, amountCents: Number(r.amount_cents), merchant: r.merchant_name, name: r.name }));
}

export async function loadHistoryReport(): Promise<HistoryReport> {
  const [pay, rec, emp] = await Promise.all([latestUploadText("sample_payments"), latestUploadText("sample_receipts"), latestUploadText("employee_list")]);
  const txns = [...(pay ? sageTxnsFromExport("payments", pay.text) : []), ...(rec ? sageTxnsFromExport("receipts", rec.text) : [])];
  const first = txns.map((t) => t.date).sort()[0];
  const [lines, banks, vendors, rules, employees] = await Promise.all([
    first ? bankLinesSince(new Date(Date.parse(`${first}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)) : Promise.resolve([] as BankLine[]),
    listBankAccounts(), listVendorPicks(), listRules(), listActiveEmployees(),
  ]);
  const m = txns.length && lines.length ? matchHistory(txns, lines) : { matched: 0, total: txns.length, cash: [], rules: [] };
  const bankBy = new Map(banks.map((b) => [b.account_id, b]));
  const vendorBySage = new Map(vendors.filter((v) => v.sage_vendor_id).map((v) => [v.sage_vendor_id!.toUpperCase(), v]));
  const ruleKeys = new Set(rules.map((r) => `${r.merchantKey}|${r.direction}`));
  const sageEmps = emp ? payrollFromEmployeeList(emp.text) : [];
  const payroll: HistoryPayroll[] = [];
  for (const e of employees) {
    const hit = sageEmps.find((s) => (e.sage_employee_id && s.id.toUpperCase() === e.sage_employee_id.toUpperCase()))
      ?? sageEmps.filter((s) => nameKey(s.name, "employee") === nameKey(e.full_name, "employee") || nameKey(s.id, "employee") === nameKey(e.full_name, "employee"))[0];
    if (hit && hit.accounts.length) payroll.push({ employeeId: e.id, name: e.full_name, sage: hit });
  }
  return {
    sources: { payments: pay?.fileName ?? null, receipts: rec?.fileName ?? null, employees: emp?.fileName ?? null },
    matched: m.matched, total: m.total,
    cash: m.cash.map((c) => ({ ...c, label: bankBy.get(c.accountId)?.label ?? c.accountId, current: bankBy.get(c.accountId)?.sage_cash_account ?? null })),
    rules: m.rules.map((r) => {
      const v = r.sageVendorId ? vendorBySage.get(r.sageVendorId.toUpperCase()) : undefined;
      return { ...r, vendorId: v?.id ?? null, vendorName: v?.display_name ?? null, existing: ruleKeys.has(`${r.merchantKey}|${r.direction}`) };
    }),
    payroll,
    payLevels: payLevelSummary(sageEmps),
    otherFields: [...new Set(sageEmps.filter((e) => !e.inactive).flatMap((e) => e.otherFields))],
  };
}
