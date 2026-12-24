/**
 * src/lib/payments/check-print-store.ts   (GAPS-1)  -  SERVER-ONLY
 *
 * The reads behind Print Checks. Every figure comes from a reader that already
 * exists: the pay run, the payroll report (this pay run and the year to date),
 * the pay preview (hours and rate), the pay calendar, the company profile and
 * the recorded vendor payments. Any read that fails stops the page: a check is
 * never printed from half the facts.
 */
import "server-only";

import { loadCompanyProfile } from "@/lib/accounting/company-profile-store";
import { readAll, type Read } from "@/lib/accounting/vendor-rule-store";
import { loadPayPreview } from "@/lib/payroll/pay-preview-store";
import { loadPeriodsForYear } from "@/lib/payroll/pay-schedule-store";
import { loadPayrollReport } from "@/lib/payroll/payroll-reports-store";
import { getPayrollRun } from "@/lib/payroll/payroll-store";
import { pacificDayKey, pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { listEmployeeIdsWithDirectDeposit } from "@/lib/staffing/store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chunkedIn } from "@/lib/supabase/chunked-in";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { mustRead } from "@/lib/supabase/must-read";
import { buildStatement, groupVendorChecks, parseCheckNo, readPrinted, splitPayLines, type CheckPayment, type PayStatement, type Printed, type VendorCheck } from "./check-print-core";

export const PRINTED_ACTION = "payroll.checks.printed";

export type Payer = { readonly name: string; readonly address: string[] };

async function loadPayer(): Promise<Payer> {
  const c = await loadCompanyProfile();
  if (!c.ok) throw new Error(c.message);
  const f = (v: unknown) => String(v ?? "").trim();
  const p = c.profile as unknown as Record<string, unknown>;
  const name = f(p.legal_name);
  if (!name) throw new Error("The company name is not filled in. Open Books, Company information first.");
  return { name, address: [f(p.address_line1), f(p.address_line2), [f(p.city), [f(p.state_code), f(p.zip_code)].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean) };
}

/** Check numbers saved for a pay run. Throws when they cannot be read. */
export async function loadPrinted(runId: string): Promise<Map<string, Printed>> {
  const rows = await readAll<{ created_at: string; after_json: unknown }>("the saved check numbers", (a, b) =>
    createSupabaseAdminClient().from("audit_logs").select("created_at,after_json").eq("entity_type", "payroll_run").eq("entity_id", runId).eq("action", PRINTED_ACTION).order("id").range(a, b),
  );
  if (!rows.ok) throw new Error(rows.error);
  return readPrinted(rows.value);
}

export type PersonToPay = { readonly lineId: string; readonly statement: PayStatement; readonly blocked: boolean; readonly printed: Printed | null };
export type PayrollChecks = {
  readonly payer: Payer;
  readonly payDate: string;
  readonly runTitle: string;
  readonly isVoid: boolean;
  readonly isDraft: boolean;
  readonly inBooks: boolean;
  readonly checks: PersonToPay[];
  readonly deposit: PersonToPay[];
  readonly nothing: readonly string[];
  readonly notes: readonly string[];
};

/** null = there is no such pay run. */
export async function loadPayrollChecks(runId: string): Promise<Read<PayrollChecks | null>> {
  try {
    const detail = await getPayrollRun(runId);
    if (!detail) return { ok: true, value: null };
    const { run, lines } = detail;
    const payDate = run.pay_date.slice(0, 10);
    const year = Number(payDate.slice(0, 4));
    const [payer, saved, printed, now, ytd, periods] = await Promise.all([
      loadPayer(),
      listEmployeeIdsWithDirectDeposit(),
      loadPrinted(runId),
      loadPayrollReport(payDate, payDate),
      loadPayrollReport(`${year}-01-01`, payDate),
      loadPeriodsForYear(year),
    ]);
    if (!now.ok) return now;
    if (!ytd.ok) return ytd;

    const notes: string[] = [];
    const period = periods.find((p) => p.pay_date.slice(0, 10) === payDate) ?? null;
    const preview = period ? await loadPayPreview(period.id) : null;
    if (preview && !preview.ok) notes.push(`The hours could not be split into regular and overtime: ${preview.message}`);
    const previewOf = new Map(preview?.ok ? preview.rows.map((r) => [r.employeeId, r]) : []);
    const thisRun = now.value.runs.find((r) => r.run.id === runId) ?? null;

    const split = splitPayLines(
      lines.map((l) => ({ id: l.id, employeeId: l.employee_id, name: l.employee_name, netCents: Number(l.net_pay_cents), lineHasBank: Boolean(l.bank_routing && l.bank_account_number), savedBank: l.employee_id !== null && saved.has(l.employee_id) })),
      run.status === "draft",
    );
    const person = (l: (typeof split.checks)[number]): PersonToPay | null => {
      const key = l.employeeId ?? `name:${l.name}`;
      const mine = thisRun?.people.find((p) => p.key === key);
      const all = ytd.value.people.find((p) => p.key === key);
      if (!mine || !all) {
        notes.push(`${l.name}: this pay run has no worked-out pay for them, so no pay statement can be made.`);
        return null;
      }
      const statement = buildStatement({ now: mine, ytd: all, preview: previewOf.get(l.employeeId ?? "") ?? null, payDate, period: period ? { start: period.start_date, end: period.end_date } : null });
      return { lineId: l.id, statement, blocked: mine.netCents !== l.netCents || statement.problems.some((p) => p.includes("Do not hand this out")), printed: printed.get(l.id) ?? null };
    };
    const real = (p: PersonToPay | null): p is PersonToPay => p !== null;
    return {
      ok: true,
      value: {
        payer,
        payDate,
        runTitle: run.label?.trim() || `Pay run ${payDate}`,
        isVoid: run.status === "void",
        isDraft: run.status === "draft",
        inBooks: thisRun?.run.inBooks ?? false,
        checks: split.checks.map(person).filter(real),
        deposit: split.deposit.map(person).filter(real),
        nothing: split.nothing.map((l) => l.name),
        notes,
      },
    };
  } catch (e) {
    return { ok: false, error: `${e instanceof Error ? e.message : String(e)}.`.replace(/\.\.$/, ".") };
  }
}

/* ---------------------------------------------------------- vendor checks -- */

export type VendorAddress = { readonly name: string | null; readonly lines: string[] };
export type VendorChecks = { readonly payer: Payer; readonly checks: VendorCheck[]; readonly addresses: Record<string, VendorAddress> };

type PaymentRow = { id: string; vendor_id: string | null; vendor_name: string | null; manifest_number: string | null; amount_minor_units: number | string; reference: string | null; note: string | null; created_at: string };
type VendorRow = { id: string; legal_name: string | null; shipping_address1: string | null; shipping_address2: string | null; shipping_city: string | null; shipping_state: string | null; shipping_zip: string | null };

/** Vendor payments recorded as "check" since a day. */
export async function loadVendorChecks(sinceDay: string): Promise<Read<VendorChecks>> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not connected." };
  try {
    const db = createSupabaseAdminClient();
    const since = pacificWallTimeToUtcISO(sinceDay, "start");
    const [payer, rows] = await Promise.all([
      loadPayer(),
      readAll<PaymentRow>("the recorded checks", (a, b) =>
        db.from("vendor_manifest_payments").select("id,vendor_id,vendor_name,manifest_number,amount_minor_units,reference,note,created_at").eq("payment_method", "check").gte("created_at", since).order("id").range(a, b),
      ),
    ]);
    if (!rows.ok) return rows;
    const payments: CheckPayment[] = rows.value.map((r) => ({
      id: r.id,
      vendorId: r.vendor_id,
      vendorName: r.vendor_name?.trim() || "No vendor name",
      invoiceNo: r.manifest_number?.trim() || "no number",
      amountCents: Number(r.amount_minor_units),
      reference: r.reference,
      note: r.note,
      day: pacificDayKey(r.created_at),
    }));
    const ids = [...new Set(payments.flatMap((p) => (p.vendorId ? [p.vendorId] : [])))];
    const vendors = await chunkedIn<string, VendorRow>(ids, async (chunk, a, b) =>
      (mustRead("the vendor addresses", await db.from("vendors").select("id,legal_name,shipping_address1,shipping_address2,shipping_city,shipping_state,shipping_zip").in("id", chunk).order("id").range(a, b)) ?? []) as VendorRow[],
    );
    const t = (v: string | null) => v?.trim() ?? "";
    return {
      ok: true,
      value: {
        payer,
        checks: groupVendorChecks(payments),
        addresses: Object.fromEntries(
          vendors.map((v) => [v.id, { name: t(v.legal_name) || null, lines: t(v.shipping_address1) ? [t(v.shipping_address1), t(v.shipping_address2), [t(v.shipping_city), [t(v.shipping_state), t(v.shipping_zip)].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean) : [] }]),
        ),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Every check number already used, by payroll line or vendor payment, except on these pay lines. */
export async function loadUsedNumbers(exceptLineIds: ReadonlySet<string>): Promise<Set<number>> {
  const db = createSupabaseAdminClient();
  const [payroll, vendors] = await Promise.all([
    readAll<{ created_at: string; after_json: unknown }>("the saved check numbers", (a, b) => db.from("audit_logs").select("created_at,after_json").eq("action", PRINTED_ACTION).order("id").range(a, b)),
    readAll<{ reference: string | null }>("the vendor check numbers", (a, b) => db.from("vendor_manifest_payments").select("reference").eq("payment_method", "check").order("id").range(a, b)),
  ]);
  if (!payroll.ok) throw new Error(payroll.error);
  if (!vendors.ok) throw new Error(vendors.error);
  const used = [...readPrinted(payroll.value)].filter(([id]) => !exceptLineIds.has(id)).map(([, p]) => p.checkNo);
  return new Set([...used, ...vendors.value.map((v) => v.reference)].flatMap((n) => parseCheckNo(n) ?? []));
}
