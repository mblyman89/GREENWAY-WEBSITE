/**
 * src/lib/payroll/payroll-reports-store.ts  -  SERVER-ONLY, read only
 *
 * The pay runs paid in a period, for the three payroll reports. Reuses the one
 * reader of pay lines (run-lines-read) and the one "is it in the books" rule: the
 * run has an entry and that entry has not been reversed.
 */
import "server-only";

import { readAll, type Read } from "@/lib/accounting/vendor-rule-store";
import { PAYROLL_STARTS } from "@/lib/payroll/payroll-payment-core";
import { buildPayrollReport, REPORT_LINE_COLUMNS, type LineFact, type PayrollReport } from "@/lib/payroll/payroll-reports-core";
import { readRunLines } from "@/lib/payroll/run-lines-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chunkedIn } from "@/lib/supabase/chunked-in";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

type RunRow = { id: string; label: string | null; pay_date: string; gl_journal_id: string | null };

export async function loadPayrollReport(from: string, to: string): Promise<Read<PayrollReport>> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not connected." };
  const db = createSupabaseAdminClient();
  const start = from < PAYROLL_STARTS ? PAYROLL_STARTS : from;
  if (to < start) return { ok: true, value: buildPayrollReport([], []) };
  const runs = await readAll<RunRow>("the pay runs", (a, b) =>
    db.from("payroll_runs").select("id,label,pay_date,gl_journal_id").gte("pay_date", start).lte("pay_date", to).neq("status", "void").order("id").range(a, b),
  );
  if (!runs.ok) return runs;
  const lines = await readRunLines<LineFact>(db, REPORT_LINE_COLUMNS, runs.value.map((r) => r.id));
  if (!lines.ok) return { ok: false, error: `Could not read the pay lines: ${lines.error}.` };
  try {
    const ids = runs.value.flatMap((r) => (r.gl_journal_id ? [r.gl_journal_id] : []));
    const live = await chunkedIn<string, { id: string }>(ids, async (chunk, a, b) => {
      const { data, error } = await db.from("gl_journals").select("id").in("id", chunk).neq("status", "reversed").order("id").range(a, b);
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string }[];
    });
    const inBooks = new Set(live.map((j) => j.id));
    return {
      ok: true,
      value: buildPayrollReport(
        runs.value.map((r) => ({ id: r.id, label: r.label ?? "", payDate: r.pay_date, inBooks: r.gl_journal_id !== null && inBooks.has(r.gl_journal_id) })),
        lines.lines,
      ),
    };
  } catch (e) {
    return { ok: false, error: `Could not read the payroll entries: ${e instanceof Error ? e.message : "unknown error"}.` };
  }
}
