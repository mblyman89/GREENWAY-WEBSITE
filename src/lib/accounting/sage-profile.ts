import "server-only";
/**
 * src/lib/accounting/sage-profile.ts  (SP1) — server side of "Fill employee details from Sage".
 * Reads the newest Sage Employee List (tab 2), compares it with every back-office employee (profile,
 * current W-4, current pay) and fills ONLY blank profile fields Michael ticks. W-4s and pay rates are
 * legal/pay records: differences are shown for a human to settle, never written from here.
 */
import { datedRates, rateOnDay, type PayRateRow } from "@/lib/payroll/pay-rate-core";
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pacificToday } from "@/lib/reports/timezone";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { latestUploadText } from "@/lib/accounting/sage-helper";
import { PROFILE_FIELDS, type ProfileField } from "@/lib/staffing/employee-profile-core";
import { parseEmployeeProfiles, planEmployeeSync, type BoEmployee, type EmpSyncRow } from "@/lib/accounting/sage-profile-core";

export type EmployeeSync = { fileName: string; at: string; rows: EmpSyncRow[]; notInSage: string[] } | null;

const today = () => pacificToday();

async function boEmployees(): Promise<BoEmployee[]> {
  const admin = createSupabaseAdminClient();
  type E = Record<string, string | boolean | null> & { id: string; full_name: string; active: boolean; sage_employee_id: string | null; hire_date: string | null; ssn_last_four: string | null };
  const cols = ["id", "full_name", "active", "sage_employee_id", "hire_date", "ssn_last_four", ...PROFILE_FIELDS].join(", ");
  const emps = await pagedAll<E>(async (f, t) => {
    const data = mustRead("the employees", await admin.from("employees").select(cols).order("full_name").range(f, t));
    return (data ?? []) as unknown as E[];
  });
  type W = { employee_id: string; filing_status: string; step2_multiple_jobs: boolean; step3_annual_credit_cents: number; step4a_other_income_cents: number; step4b_deductions_cents: number; step4c_extra_per_period_cents: number; legacy_allowances: number | null };
  type P = PayRateRow;
  const [w4s, pays] = await Promise.all([
    pagedAll<W>(async (f, t) => {
      const data = mustRead("the W-4s", await admin.from("employee_w4").select("employee_id, filing_status, step2_multiple_jobs, step3_annual_credit_cents, step4a_other_income_cents, step4b_deductions_cents, step4c_extra_per_period_cents, legacy_allowances").eq("is_current", true).order("employee_id").range(f, t));
      return (data ?? []) as W[];
    }),
    pagedAll<P>(async (f, t) => {
      const data = mustRead("the pay rates", await admin.from("employee_pay").select("employee_id, basis, hourly_rate_milli_cents, effective_from, effective_to, is_current").order("employee_id").order("id").range(f, t));
      return (data ?? []) as P[];
    }),
  ]);
  const w4By = new Map(w4s.map((w) => [w.employee_id, w]));
  // GW-140: the rate in force today, not a raise that has not started.
  const rateToday = (id: string) => rateOnDay(datedRates(pays.filter((p) => p.employee_id === id)), today());
  // Logins that were once created as employees (an e-mail as the name) are not people; skip them.
  return emps.filter((e) => !/@/.test(e.full_name)).map((e) => {
    const w = w4By.get(e.id);
    const rate = rateToday(e.id);
    const profile: Partial<Record<ProfileField, string | null>> = {};
    for (const k of PROFILE_FIELDS) profile[k] = (e[k] as string | null) ?? null;
    return {
      id: e.id, name: e.full_name, active: e.active, sageId: e.sage_employee_id, profile, hireDate: e.hire_date, ssnLast4: e.ssn_last_four,
      rateCents: rate !== null ? Math.round(rate / 1000) : null,
      w4: w ? { filing: w.filing_status, multipleJobs: w.step2_multiple_jobs, step3: Number(w.step3_annual_credit_cents), step4a: Number(w.step4a_other_income_cents), step4b: Number(w.step4b_deductions_cents), step4c: Number(w.step4c_extra_per_period_cents), legacy: w.legacy_allowances } : null,
    };
  });
}

export async function loadEmployeeSync(): Promise<EmployeeSync> {
  const up = await latestUploadText("employee_list");
  if (!up) return null;
  const plan = planEmployeeSync(parseEmployeeProfiles(up.text, today()), await boEmployees());
  return { fileName: up.fileName, at: up.at, ...plan };
}

/** Fill the ticked employees' BLANK profile fields from Sage, and their Sage Employee ID when it is empty. Recomputed on save. */
export async function applyEmployeeFills(picked: Set<string>): Promise<{ updated: number; fields: number; error?: string }> {
  const sync = await loadEmployeeSync();
  if (!sync) return { updated: 0, fields: 0, error: "Upload the Sage Employee List on tab 2 first." };
  const admin = createSupabaseAdminClient();
  const bo = new Map((await boEmployees()).map((b) => [b.id, b]));
  let updated = 0, fields = 0;
  for (const r of sync.rows) {
    if (!r.boId || !picked.has(r.sageId)) continue;
    const patch: Record<string, string> = {};
    for (const f of r.fills) patch[f.field] = f.value;
    if (!bo.get(r.boId)?.sageId && r.sageId.length <= 20) patch.sage_employee_id = r.sageId;
    if (Object.keys(patch).length === 0) continue;
    const { error } = await admin.from("employees").update(patch).eq("id", r.boId);
    if (error) return { updated, fields, error: `${r.boName}: ${error.message}` };
    updated += 1;
    fields += r.fills.length;
  }
  return { updated, fields };
}
