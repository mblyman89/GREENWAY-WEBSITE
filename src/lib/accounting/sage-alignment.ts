import "server-only";
/**
 * AL1 — server side of the Sage alignment plan. Reads the newest uploads (tab 2) and the back
 * office setup, then hands both to the pure planner (sage-alignment-core). Read-only.
 */
import { mustRead, ReadFailed } from "@/lib/supabase/must-read";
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
import { balancesFromReport } from "@/lib/accounting/sage-history-core";
import { formCrossCheck, isGroup3Plus } from "@/lib/accounting/sage-profile-core";
import { loadEmployeeSync } from "@/lib/accounting/sage-profile";
import { previewSageList } from "@/lib/accounting/sage-lists";

type PlaidAcct = { account_id: string; name: string | null; custom_name: string | null; mask: string | null; type: string | null; sage_cash_account: string | null; current_balance_cents: number | null; active: boolean };

/** SP1: connected accounts with their type (cards are liabilities, investments are not Greenway cash). */
async function plaidAccounts(): Promise<(PlaidAcct & { lines: number })[]> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the bank accounts", await admin.from("plaid_accounts").select("account_id, name, custom_name, mask, type, sage_cash_account, current_balance_cents, active").order("name"));
  const rows = ((data ?? []) as PlaidAcct[]).filter((a) => a.active && (a.type === "credit" || a.type === "depository"));
  return Promise.all(rows.map(async (a) => {
    const { count, error } = await admin.from("plaid_transactions").select("id", { count: "exact", head: true }).eq("account_id", a.account_id).eq("removed", false);
    if (error) throw new ReadFailed("the bank lines", error.message);
    return { ...a, lines: count ?? 0 };
  }));
}

/** SP1: the cross-form checks on every uploaded payroll form summary. */
async function formSummaries(): Promise<{ kind: string; file: string; analysis: string[] }[]> {
  const data = mustRead("the Sage uploads", await createSupabaseAdminClient().from("sage_import_uploads").select("report_kind, file_name, summary").like("report_kind", "form_%").order("created_at", { ascending: false }).range(0, 49));
  return ((data ?? []) as { report_kind: string; file_name: string; summary: { analysis?: string[] } | null }[]).map((r) => ({ kind: r.report_kind, file: r.file_name, analysis: r.summary?.analysis ?? [] }));
}

/** SP1: vendors that receive product (deliveries this year) but cannot be sent to Sage. */
async function cannabisVendorsWithoutId(): Promise<number> {
  const { count, error } = await createSupabaseAdminClient().from("vendors").select("id", { count: "exact", head: true }).eq("vendor_kind", "cannabis").is("merged_into_id", null).is("sage_vendor_id", null).gt("total_accepted_ytd_cents", 0);
  if (error) throw new ReadFailed("the vendors", error.message);
  return count ?? 0;
}

async function payrollAccountIds(): Promise<string[]> {
  type R = { liability_account: string | null; expense_account: string | null; employee_id: string; side: string; field_key: string };
  const admin = createSupabaseAdminClient();
  const rows = await pagedAll<R>(async (from, to) =>
    (mustRead("the employees' Sage accounts", await admin.from("employee_sage_accounts").select("employee_id, side, field_key, liability_account, expense_account").order("employee_id").order("side").order("field_key").range(from, to)) ?? []) as R[]);
  return [...new Set(rows.flatMap((r) => [r.liability_account, r.expense_account]).filter((x): x is string => !!x))];
}

/** SH1: CHECK lines already computed for the newest trial balance / GL summary / balance sheet uploads. */
async function balanceCheckLines(): Promise<string[]> {
  const data = mustRead("the Sage uploads", await createSupabaseAdminClient().from("sage_import_uploads").select("report_kind, summary, created_at").in("report_kind", ["trial_balance", "gl_export", "fs_balance_sheet"]).order("created_at", { ascending: false }).range(0, 19));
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
  const data = mustRead("the Sage uploads", await createSupabaseAdminClient().from("sage_import_uploads").select("report_kind").order("created_at", { ascending: false }).range(0, 499));
  return new Set(((data ?? []) as { report_kind: string }[]).map((r) => r.report_kind));
}

export async function loadAlignmentPlan(): Promise<{ steps: PlanStep[]; counts: { do: number; verify: number; ok: number } }> {
  const [kinds, chart, vendorUp, empUp, recUp, payUp, settings, exp, accounts, map, live, registry, banks, employees, vendors, bridge, payIds, gjUp, timeUp, findings] = await Promise.all([
    uploadedKinds(), listSageAccounts(), latestUploadText("vendor_list"), latestUploadText("employee_list"), latestUploadText("sample_receipts"),
    latestUploadText("form_payroll_register"), getAccountingSettings(), getSageExportSettings(), getSageCategoryAccounts(), getSageCategoryMap(),
    listLiveCategoryCounts(), listWebsiteCategoryTypes({ includeInactive: false }), listBankAccounts(), listActiveEmployees(), listVendorPicks(),
    getSageBridgeSettings(), payrollAccountIds(), latestUploadText("sample_gj"), latestUploadText("sample_time"), balanceCheckLines(),
  ]);
  const [accts, tbUp, empSync, venPrev, forms, cannNoId] = await Promise.all([
    plaidAccounts(), latestUploadText("trial_balance"), loadEmployeeSync().catch(() => null), previewSageList("vendor"), formSummaries(), cannabisVendorsWithoutId(),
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
    banks: banks.filter((b) => accts.some((a) => a.account_id === b.account_id && a.type === "depository")).map((b) => ({ label: b.label, cash: b.sage_cash_account })),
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
    extra: (() => {
      const label = (a: PlaidAcct) => a.custom_name || a.name || "Account";
      const tb = tbUp ? balancesFromReport(tbUp.text) : [];
      const tbNet = tb.reduce((t, b) => t + b.cents, 0);
      const es = empSync ? {
        fills: empSync.rows.reduce((t, r) => t + r.fills.length, 0),
        people: empSync.rows.filter((r) => r.fills.length).length,
        diffs: empSync.rows.flatMap((r) => r.diffs.map((d) => `${r.boName ?? r.sageName}: ${d}`)),
        sageMissing: empSync.rows.filter((r) => r.boActive && !r.sageInactive && r.sageMissing.length).map((r) => `${r.sageName} is missing ${r.sageMissing.join(", ")}.`),
        notInSage: empSync.notInSage,
      } : null;
      const v3 = venPrev ? venPrev.proposals.filter((p) => isGroup3Plus(p.sage.id) && !p.sage.inactive) : null;
      const activeEmps = employees.filter((e) => !/@/.test(e.full_name));
      const storeSet = [exp.glCashOnHand, exp.glBankAccount, exp.glApAccount, exp.glPurchasesDefault, settings.glSalesTaxPayable, settings.glExciseTaxPayable].every(Boolean);
      const live = cats.filter((c) => c.live);
      return {
        cards: accts.filter((a) => a.type === "credit").map((a) => ({ label: label(a), mask: a.mask ?? "", cash: a.sage_cash_account, balanceCents: a.current_balance_cents, lines: a.lines })),
        chartBalances: tb.map((b) => ({ id: b.id, cents: b.cents })),
        employeeSync: es,
        vendors3Plus: v3 ? { total: v3.length, unlinked: v3.filter((p) => p.status !== "already").length } : null,
        forms: { uploaded: [...kinds].filter((k) => k.startsWith("form_")), crossCheck: formCrossCheck(forms) },
        audit: [
          { label: `Sage chart of accounts loaded (${chart.length} accounts)`, ok: chart.length > 0, fix: "Upload CHART.CSV on tab 2 as “Sage Chart of Accounts”." },
          { label: "Store-wide accounts set (cash on hand, bank, payables, purchases, sales tax, excise)", ok: storeSet, fix: "Tab 4 → Store-wide export accounts." },
          { label: "Every checking/savings account has its Sage cash account", ok: accts.filter((a) => a.type === "depository" && a.lines > 0).every((a) => !!a.sage_cash_account), fix: "Tab 4 → approve the history suggestions, or type them on tab 3." },
          { label: "Every credit card has its Sage liability account", ok: accts.filter((a) => a.type === "credit").every((a) => !!a.sage_cash_account), fix: "Follow the Credit cards step above, then type the account on tab 3." },
          { label: "Cannabis vendors with deliveries have a Sage Vendor ID", ok: cannNoId === 0, fix: `${cannNoId} vendor(s) would be skipped in the Purchases file. Tab 3 → Sage lists → Vendors: tick the name matches; add any missing 01- vendors in Sage first.` },
          { label: "Every active employee has a Sage Employee ID", ok: activeEmps.length > 0 && activeEmps.every((e) => !!e.sage_employee_id), fix: "Tab 3 → Employee details from Sage (fills the ID too)." },
          { label: "Employees have their payroll accounts", ok: payIds.length > 0, fix: "Tab 4 → approve the payroll suggestions, or tab 4b." },
          { label: "Time-ticket activity item set", ok: !!bridge.activityItem, fix: "Create HOURS in Sage, then type it on tab 3." },
          { label: "Every live category is mapped to a bucket", ok: live.every((c) => !!c.bucket && !c.staleBucket), fix: `${live.filter((c) => !c.bucket || c.staleBucket).length} left. Tab 4 → “Save + fill with suggestions”.` },
          { label: "Every bucket has its Sage customers", ok: buckets.every((b) => !!(b.salesCustomerId && b.cogsCustomerId)), fix: "Tab 4 → Sage category buckets." },
          { label: "Sage trial balance nets to zero", ok: tb.length > 0 && Math.abs(tbNet) <= 1, fix: tb.length ? `It is off by $${(tbNet / 100).toFixed(2)}. Follow the CPA clean-up step with your CPA before sending.` : "Upload the Working Trial Balance on tab 2." },
        ],
      };
    })(),
  });
}
