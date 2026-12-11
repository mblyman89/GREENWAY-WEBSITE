import "server-only";
/**
 * AL1 — server side of the Sage alignment plan. Reads the newest uploads (tab 2) and the back
 * office setup, then hands both to the pure planner (sage-alignment-core). Read-only.
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { latestUploadText } from "@/lib/accounting/sage-helper";
import { parseSageList } from "@/lib/accounting/sage-lists-core";
import { getAccountingSettings } from "@/lib/accounting/sage50";
import { getSageCategoryAccounts, getSageExportSettings, getSageCategoryMap, listLiveCategoryCounts } from "@/lib/accounting/sage-exports";
import { listSageAccounts, listBankAccounts, listActiveEmployees, listVendorPicks, getSageBridgeSettings } from "@/lib/accounting/sage-bridge";
import { listWebsiteCategoryTypes } from "@/lib/pos/types-store";
import { buildCategoryRows } from "@/lib/accounting/sage-mappings-core";
import { buildAlignmentPlan, customerIdsFromSample, csvHeaders, type PlanStep } from "@/lib/accounting/sage-alignment-core";
import { payrollFromEmployeeList, payLevelSummary } from "@/lib/accounting/sage-history-core";
import { splitCsvLine } from "@/lib/accounting/sage-helper-core";

async function payrollAccountIds(): Promise<string[]> {
  type R = { liability_account: string | null; expense_account: string | null; employee_id: string; side: string; field_key: string };
  try {
    const admin = createSupabaseAdminClient();
    const rows = await pagedAll<R>(async (from, to) => {
      const { data, error } = await admin.from("employee_sage_accounts").select("employee_id, side, field_key, liability_account, expense_account").order("employee_id").range(from, to);
      if (error) throw new Error(error.message);
      return (data ?? []) as R[];
    });
    return [...new Set(rows.flatMap((r) => [r.liability_account, r.expense_account]).filter((x): x is string => !!x))];
  } catch {
    return []; // before 0380
  }
}

/** SH1: CHECK lines already computed for the newest trial balance / GL summary / balance sheet uploads. */
async function balanceCheckLines(): Promise<string[]> {
  const { data } = await createSupabaseAdminClient().from("sage_import_uploads").select("report_kind, summary, created_at").in("report_kind", ["trial_balance", "gl_export", "fs_balance_sheet"]).order("created_at", { ascending: false }).range(0, 19);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of (data ?? []) as { report_kind: string; summary: { analysis?: string[] } | null }[]) {
    if (seen.has(r.report_kind)) continue;
    seen.add(r.report_kind);
    for (const a of r.summary?.analysis ?? []) if (a.startsWith("CHECK") && !out.some((x) => x.slice(0, 40) === a.slice(0, 40))) out.push(a);
  }
  return out;
}

/** Distinct non-empty values of one column in a CSV. */
function columnValues(text: string, header: string): string[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const head = csvHeaders(lines[0] ?? "").map((h) => h.toLowerCase());
  const i = head.indexOf(header.toLowerCase());
  if (i < 0) return [];
  const out = new Set<string>();
  for (const l of lines.slice(1)) { const v = (splitCsvLine(l)[i] ?? "").trim(); if (v) out.add(v); }
  return [...out];
}

async function uploadedKinds(): Promise<Set<string>> {
  const { data } = await createSupabaseAdminClient().from("sage_import_uploads").select("report_kind").order("created_at", { ascending: false }).range(0, 499);
  return new Set(((data ?? []) as { report_kind: string }[]).map((r) => r.report_kind));
}

export async function loadAlignmentPlan(): Promise<{ steps: PlanStep[]; counts: { do: number; verify: number; ok: number } }> {
  const [kinds, chart, vendorUp, empUp, recUp, payUp, settings, exp, accounts, map, live, registry, banks, employees, vendors, bridge, payIds, gjUp, timeUp, findings] = await Promise.all([
    uploadedKinds(), listSageAccounts(), latestUploadText("vendor_list"), latestUploadText("employee_list"), latestUploadText("sample_receipts"),
    latestUploadText("form_payroll_register"), getAccountingSettings(), getSageExportSettings(), getSageCategoryAccounts(), getSageCategoryMap(),
    listLiveCategoryCounts(), listWebsiteCategoryTypes({ includeInactive: false }), listBankAccounts(), listActiveEmployees(), listVendorPicks(),
    getSageBridgeSettings(), payrollAccountIds(), latestUploadText("sample_gj"), latestUploadText("sample_time"), balanceCheckLines(),
  ]);
  const sageEmps = empUp ? payrollFromEmployeeList(empUp.text) : [];
  const buckets = Object.values(accounts).filter((a): a is NonNullable<typeof a> => !!a);
  const cats = buildCategoryRows({ registry: registry.map((r) => ({ value: r.value, label: r.label })), live, map, buckets: buckets.map((b) => ({ bucket: b.bucket, label: b.label, isCannabis: b.isCannabis })) });
  const vl = vendorUp ? parseSageList("vendor", vendorUp.text) : null;
  const el = empUp ? parseSageList("employee", empUp.text) : null;
  return buildAlignmentPlan({
    uploads: {
      chart: chart.length > 0,
      vendorList: !!vl?.ok,
      employeeList: !!el?.ok,
      receiptsSample: kinds.has("sample_receipts"),
      payrollRegister: kinds.has("form_payroll_register"),
    },
    chart,
    sageVendorIds: vl?.ok ? vl.rows.map((r) => r.id) : null,
    sageEmployeeIds: el?.ok ? el.rows.map((r) => r.id) : null,
    sampleCustomerIds: recUp ? customerIdsFromSample(recUp.text) : null,
    payrollHeaders: payUp ? csvHeaders(payUp.text) : null,
    buckets,
    storeAccounts: [
      { label: "Cash on hand", id: exp.glCashOnHand, type: "Cash" },
      { label: "Bank / checking", id: exp.glBankAccount, type: "Cash" },
      { label: "Accounts payable", id: exp.glApAccount, type: "Accounts Payable" },
      { label: "Purchases default", id: exp.glPurchasesDefault, type: "Inventory" },
      { label: "Sales tax payable", id: settings.glSalesTaxPayable, type: "Other Current Liabilities" },
      { label: "Excise tax payable", id: settings.glExciseTaxPayable, type: "Other Current Liabilities" },
      { label: "Sales discounts", id: settings.glDiscounts, type: "Income" },
    ],
    taxAgencies: { excise: bridge.excise, stateTax: bridge.stateTax, localTax: bridge.localTax, taxIdCannabis: exp.salesTaxIdCannabis, taxIdOther: exp.salesTaxIdOther },
    vendors: vendors.map((v) => ({ name: v.display_name, sageId: v.sage_vendor_id, kind: v.vendor_kind })),
    employees: employees.map((e) => ({ name: e.full_name, sageId: e.sage_employee_id })),
    payrollAccountIds: payIds,
    banks: banks.map((b) => ({ label: b.label, cash: b.sage_cash_account })),
    categories: cats.map((c) => ({ label: c.label, source: c.source, bucket: c.staleBucket ? "" : c.bucket, live: c.live, products: c.products })),
    history: {
      gjHeaders: gjUp ? csvHeaders(gjUp.text) : null,
      timeHeaders: timeUp ? csvHeaders(timeUp.text) : null,
      timeUsed: !!timeUp && timeUp.text.trim().split(/\r?\n/).length > 1,
      activityItem: bridge.activityItem,
      payLevels: payLevelSummary(sageEmps),
      receiptMethods: recUp ? columnValues(recUp.text, "Payment Method") : null,
      balanceFindings: findings,
    },
  });
}
