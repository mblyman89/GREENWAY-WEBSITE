"use server";

/** Sage Bridge hub actions (SB2–SB5). financials.view gated, audit-logged. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadChartCsv, confirmBankLines, listVendorPicks, listSageAccounts, saveEmployeeSageAccounts } from "@/lib/accounting/sage-bridge";
import { parseAccountsForm } from "@/lib/accounting/sage-payroll-accounts-core";
import { applySageList, group3PlusPicks } from "@/lib/accounting/sage-lists";
import { applyEmployeeFills } from "@/lib/accounting/sage-profile";
import { parseCategoryMapForm } from "@/lib/accounting/sage-mappings-core";
import { getSageCategoryAccounts } from "@/lib/accounting/sage-exports";

const BASE = "/admin/books/sage";
const back = (tab: string, msg: string, err = false): never => redirect(`${BASE}?tab=${tab}&${err ? "error" : "msg"}=${encodeURIComponent(msg)}`);
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function uploadChartAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) back("chart", "Choose your CHART.CSV file first.", true);
  const text = Buffer.from(await (file as File).arrayBuffer()).toString("utf8");
  const r = await loadChartCsv(text);
  if (!r.ok) back("chart", r.error, true);
  const ok = r as { ok: true; count: number; warnings: string[] };
  await recordAudit({ actorId: session.profile.id, action: "sage.chart_loaded", entityType: "sage_accounts", entityId: "chart", after: { accounts: ok.count } });
  revalidatePath(BASE);
  back("chart", `Loaded ${ok.count} Sage accounts.${ok.warnings.length ? " " + ok.warnings.join(" ") : ""}`);
}

export async function saveSetupAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const admin = createSupabaseAdminClient();
  const level = Math.min(20, Math.max(1, Number(s(fd, "pay_level")) || 1));
  const { error } = await admin
    .from("accounting_settings")
    .update({
      sage_excise_agency_id: s(fd, "excise") || "WA_LCB01",
      sage_state_tax_agency_id: s(fd, "state_tax") || "WA_DOR01",
      sage_local_tax_agency_id: s(fd, "local_tax") || "WA_DOR02",
      sage_time_activity_item_id: s(fd, "activity_item") || null,
      sage_time_pay_level: level,
    })
    .eq("id", true);
  if (error) back("setup", error.message, true);
  const failed: string[] = [];
  for (const [k, v] of fd.entries()) {
    const val = String(v).trim() || null;
    const note = (r: { error: { message: string } | null }, what: string) => { if (r.error) failed.push(`${what} ${val ?? "(blank)"}: ${r.error.message}`); };
    if (k.startsWith("bank_")) note(await admin.from("plaid_accounts").update({ sage_cash_account: val }).eq("account_id", k.slice(5)), "bank cash account");
    if (k.startsWith("emp_")) note(await admin.from("employees").update({ sage_employee_id: val }).eq("id", k.slice(4)), "employee ID");
  }
  await recordAudit({ actorId: session.profile.id, action: "sage.bridge_setup_saved", entityType: "accounting_settings", entityId: "sage_bridge" });
  revalidatePath(BASE);
  if (failed.length) back("setup", `Not everything saved. ${failed.length} did not: ${failed.slice(0, 3).join("; ")}. Press Save again.`, true);
  back("setup", "Saved.");
}

export async function addExpenseVendorAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const name = s(fd, "name");
  const sageId = s(fd, "sage_vendor_id").toUpperCase();
  const kind = s(fd, "kind") === "business" ? "business" : "non_cannabis";
  if (!name || !sageId) back("setup", "Give the vendor a name and its Sage Vendor ID (e.g. 03-LOWES).", true);
  if (sageId.length > 20 || sageId.includes('"')) back("setup", "Sage Vendor IDs are up to 20 characters, no quotes.", true);
  const admin = createSupabaseAdminClient();
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;
  const { data, error } = await admin
    .from("vendors")
    .insert({ display_name: name, slug, status: "draft", vendor_kind: kind, sage_vendor_id: sageId })
    .select("id")
    .single();
  if (error) back("setup", error.message, true);
  await recordAudit({ actorId: session.profile.id, action: "sage.expense_vendor_added", entityType: "vendors", entityId: (data as { id: string }).id, after: { name, sageId, kind } });
  revalidatePath(BASE);
  back("setup", `Added ${name} (${sageId}). Create the same Vendor ID in Sage: Maintain → Vendors.`);
}

export async function setVendorSageAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const id = s(fd, "vendor_id");
  const kind = ["cannabis", "non_cannabis", "business"].includes(s(fd, "kind")) ? s(fd, "kind") : "cannabis";
  const sageId = s(fd, "sage_vendor_id").toUpperCase() || null;
  if (!id) back("setup", "Pick a vendor.", true);
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("vendors").update({ vendor_kind: kind, sage_vendor_id: sageId }).eq("id", id);
  if (error) back("setup", error.message, true);
  await recordAudit({ actorId: session.profile.id, action: "sage.vendor_coded", entityType: "vendors", entityId: id, after: { kind, sageId } });
  revalidatePath(BASE);
  back("setup", "Vendor updated.");
}

/** Bank table: confirm or ignore the ticked lines. Vendor is typed by name (datalist) and resolved here. */
export async function codeBankLinesAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const ignore = s(fd, "op") === "ignore";
  const ids = fd.getAll("pick").map(String);
  if (!ids.length) back("bank", "Tick at least one line.", true);
  const vendors = await listVendorPicks();
  const byName = new Map(vendors.map((v) => [v.display_name.toLowerCase(), v.id]));
  const items = ids.map((id) => ({
    id,
    vendorId: byName.get(s(fd, `vendor_${id}`).toLowerCase()) ?? null,
    account: s(fd, `acct_${id}`),
    memo: s(fd, `memo_${id}`).replace(/"/g, "").slice(0, 160),
    ignore,
  }));
  const r = await confirmBankLines(items, session.email ?? session.profile.id);
  if (!r.ok) back("bank", r.error, true);
  const ok = r as { ok: true; saved: number; skipped: number };
  await recordAudit({ actorId: session.profile.id, action: ignore ? "sage.bank_ignored" : "sage.bank_confirmed", entityType: "sage_bank_assignments", entityId: "batch", after: { saved: ok.saved, skipped: ok.skipped } });
  revalidatePath(BASE);
  back(
    "bank",
    `${ignore ? "Ignored" : "Coded"} ${ok.saved} line(s).${ok.skipped ? ` Skipped ${ok.skipped}: no account picked, the bank has no Sage cash account yet (Setup), or already exported.` : ""}`,
  );
}

/** UX2: apply the ticked rows of the uploaded Sage Employee / Vendor List (match recomputed server-side). */
export async function applySageListAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const kind = s(fd, "kind") === "vendor" ? "vendor" : "employee";
  const picked = new Set(fd.getAll("pick").map((v) => String(v)));
  if (picked.size === 0) back("setup", "Tick at least one row first.", true);
  const r = await applySageList(kind, picked);
  if (r.error) back("setup", r.error, true);
  await recordAudit({ actorId: session.profile.id, action: `sage.${kind}_list_applied`, entityType: kind === "vendor" ? "vendors" : "employees", entityId: "sage_list", after: { ...r } });
  revalidatePath(BASE);
  back("setup", `${kind === "vendor" ? "Vendors" : "Employees"}: ${r.linked} linked to their Sage ID${kind === "vendor" ? `, ${r.created} added` : ""}${r.skipped ? `, ${r.skipped} skipped` : ""}.`);
}

/** SP1: add (or link) every active 03-and-above vendor from the Sage Vendor List in one click. */
export async function addGroup3PlusVendorsAction() {
  const session = await requirePermission("financials.view");
  const ids = await group3PlusPicks();
  if (ids.length === 0) back("setup", "Every active 03-and-above vendor is already in the back office.");
  const r = await applySageList("vendor", new Set(ids));
  if (r.error) back("setup", r.error, true);
  await recordAudit({ actorId: session.profile.id, action: "sage.vendor_group3_added", entityType: "vendors", entityId: "sage_list", after: { ...r, picked: ids.length } });
  revalidatePath(BASE);
  back("setup", `03-and-above vendors: ${r.created} added, ${r.linked} linked${r.skipped ? `, ${r.skipped} skipped` : ""}.`);
}

/** SP1: fill blank employee profile fields from the Sage Employee List (never W-4, pay or staff_id). */
export async function applyEmployeeFillsAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const picked = new Set(fd.getAll("pick").map((v) => String(v)));
  if (picked.size === 0) back("setup", "Tick at least one employee first.", true);
  const r = await applyEmployeeFills(picked);
  if (r.error) back("setup", r.error, true);
  await recordAudit({ actorId: session.profile.id, action: "sage.employee_details_filled", entityType: "employees", entityId: "sage_list", after: { ...r } });
  revalidatePath(BASE);
  back("setup", `Employee details: ${r.fields} blank field(s) filled for ${r.updated} employee(s).`);
}

/** PS3: save one employee's Sage payroll account IDs (Employee Fields + Company Fields). */
export async function saveEmployeeSageAccountsAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const employeeId = s(fd, "employee_id");
  const lean = s(fd, "lean") === "cogs" ? "cogs" : "expense";
  const where = `${BASE}?tab=payroll&emp=${encodeURIComponent(employeeId)}&lean=${lean}`;
  const done = (k: "msg" | "error", t: string): never => redirect(`${where}&${k}=${encodeURIComponent(t)}`);
  if (!/^[0-9a-f-]{36}$/i.test(employeeId)) back("payroll", "Pick an employee first.", true);
  const chart = await listSageAccounts();
  const parsed = parseAccountsForm((k) => s(fd, k), new Set(chart.filter((a) => !a.inactive).map((a) => a.account_id)));
  if (!parsed.ok) done("error", `Nothing was saved. ${parsed.errors.join(" ")}`);
  const rows = parsed.ok ? parsed.rows : [];
  let failure: string | null = null;
  try {
    await saveEmployeeSageAccounts(employeeId, rows, session.profile.id);
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (failure) done("error", failure);
  await recordAudit({ actorId: session.profile.id, action: "sage.payroll_accounts.save", entityType: "employee", entityId: employeeId, after: rows }).catch(() => {});
  revalidatePath(BASE);
  done("msg", "Saved. Type the same IDs in Sage: Maintain → Employees → this person → Employee Fields / Company Fields tabs.");
}

/** MP1: bulk-save the category → bucket table on the Mappings tab. Only changed rows are written. */
export async function saveCategoryMapBulkAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const useSuggested = s(fd, "apply_suggested") === "1";
  const valid = new Set(Object.keys(await getSageCategoryAccounts()));
  const sources = [...fd.keys()].filter((k) => k.startsWith("cat.")).map((k) => k.slice(4));
  const pick = (k: string) => {
    const v = s(fd, k);
    if (v || !useSuggested || !k.startsWith("cat.")) return v;
    return s(fd, `sug.${k.slice(4)}`);
  };
  const parsed = parseCategoryMapForm(pick, sources, valid);
  if (!parsed.ok) back("mappings", `Nothing was saved. ${parsed.errors.join(" ")}`, true);
  const ok = parsed as { ok: true; rows: { source: string; bucket: string }[]; clears: string[] };
  const changed = ok.rows.filter((r) => s(fd, `cur.${r.source}`) !== r.bucket);
  const clears = ok.clears.filter((c) => s(fd, `saved.${c}`) === "1");
  if (changed.length === 0 && clears.length === 0) back("mappings", "No changes to save.");
  const admin = createSupabaseAdminClient();
  if (changed.length) {
    const { error } = await admin.from("sage_category_map").upsert(changed.map((r) => ({ source_category: r.source, bucket: r.bucket, active: true })), { onConflict: "source_category" });
    if (error) back("mappings", error.message, true);
  }
  if (clears.length) {
    const { error } = await admin.from("sage_category_map").delete().in("source_category", clears);
    if (error) back("mappings", error.message, true);
  }
  await recordAudit({ actorId: session.profile.id, action: "sage_category_map.bulk", entityType: "sage_category_map", entityId: "bulk", after: { mapped: changed, cleared: clears, useSuggested } }).catch(() => {});
  revalidatePath(BASE);
  back("mappings", `Saved ${changed.length} category mapping(s)${clears.length ? `, removed ${clears.length}` : ""}.`);
}

/** 0404: every line of every stored Sage report into the database. Safe to press again: each report is replaced whole. */
export async function loadSageRecordsAction() {
  const session = await requireBooksAccess();
  const { loadAllSageRecords } = await import("@/lib/accounting/sage-records");
  const r = await loadAllSageRecords();
  await recordAudit({ actorId: session.profile.id, action: "sage.records_loaded", entityType: "sage_records", entityId: "all", after: { loaded: r.loaded, lines: r.lines, problems: r.problems.length } });
  revalidatePath(BASE);
  back("chart", `Loaded ${r.lines.toLocaleString("en-US")} lines from ${r.loaded} report(s).${r.problems.length ? ` Not loaded: ${r.problems.join("; ")}` : ""}`, r.problems.length > 0);
}

/** SH1: re-read every stored Sage upload with the current readers (Excel, fixed header names). */
export async function reanalyzeUploadsAction() {
  const session = await requirePermission("financials.view");
  const { reanalyzeSageUploads } = await import("@/lib/accounting/sage-helper");
  const r = await reanalyzeSageUploads();
  await recordAudit({ actorId: session.profile.id, action: "sage.uploads_reanalyzed", entityType: "sage_import_uploads", entityId: "all", after: r });
  revalidatePath(BASE);
  back("chart", `Re-read ${r.updated} upload(s)${r.failed ? `, ${r.failed} could not be read` : ""}.`, r.failed > 0 && r.updated === 0);
}

/** SH1: approve suggestions learned from Sage history (bank cash accounts, bank rules, payroll accounts). */
export async function applyHistoryAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const { loadHistoryReport } = await import("@/lib/accounting/sage-history");
  const rep = await loadHistoryReport();
  const admin = createSupabaseAdminClient();
  const picked = (k: string) => new Set(fd.getAll(k).map((v) => String(v)));
  const cashPick = picked("cash"), rulePick = picked("rule"), empPick = picked("emp");
  let cash = 0, rules = 0, emps = 0;
  const missed: string[] = [];
  for (const c of rep.cash) {
    if (!cashPick.has(c.accountId)) continue;
    const { error } = await admin.from("plaid_accounts").update({ sage_cash_account: c.sageCash }).eq("account_id", c.accountId);
    if (error) missed.push(`bank cash account ${c.sageCash}: ${error.message}`);
    else cash += 1;
  }
  const ruleRows = rep.rules
    .filter((r) => !r.existing && rulePick.has(`${r.merchantKey}|${r.direction}`))
    .map((r) => ({ merchant_key: r.merchantKey, direction: r.direction, vendor_id: r.vendorId, gl_account: r.gl, memo: null, active: true }));
  if (ruleRows.length) {
    const { error } = await admin.from("sage_bank_rules").upsert(ruleRows, { onConflict: "merchant_key,direction", ignoreDuplicates: true });
    if (error) back("mappings", error.message, true);
    rules = ruleRows.length;
  }
  const emps0 = await listActiveEmployeesSafe();
  for (const p of rep.payroll) {
    if (!empPick.has(p.employeeId)) continue;
    await saveEmployeeSageAccounts(p.employeeId, p.sage.accounts, session.profile.id);
    if (!emps0.get(p.employeeId)) {
      const { error } = await admin.from("employees").update({ sage_employee_id: p.sage.id }).eq("id", p.employeeId).is("sage_employee_id", null);
      if (error) missed.push(`employee ID ${p.sage.id}: ${error.message}`);
    }
    emps += 1;
  }
  await recordAudit({ actorId: session.profile.id, action: "sage.history_applied", entityType: "sage_bank_rules", entityId: "history", after: { cash, rules, emps } });
  revalidatePath(BASE);
  back("mappings", `Saved from your Sage history: ${cash} bank cash account(s), ${rules} bank rule(s), ${emps} employee payroll setup(s).${missed.length ? ` ${missed.length} did not save: ${missed.slice(0, 3).join("; ")}. Press it again.` : ""}`, missed.length > 0);
}

async function listActiveEmployeesSafe(): Promise<Map<string, string | null>> {
  const { listActiveEmployees } = await import("@/lib/accounting/sage-bridge");
  return new Map((await listActiveEmployees()).map((e) => [e.id, e.sage_employee_id]));
}
