/**
 * src/lib/payroll/pay-run-persist-store.ts   (BA-11, closes D-68)
 *
 * Saves a computed pay run as payroll_runs + payroll_run_lines, the rows the
 * 941, 940, W-2, Washington returns and next payday's year-to-date all read.
 *
 * Michael, verbatim: "Always reuse, never build duplicate logic."
 *
 * Every decision is in pay-run-persist-core.ts. This file reads, asks, writes.
 *
 * SAFE TO PRESS TWICE. A new run takes the PAY PERIOD's id as its own, and a
 * new line's id is derived from run + employee, so a second click (or two
 * browser tabs at once) lands on the same rows instead of making a second set.
 * Two sets would count everybody's wages twice on the 941.
 *
 * SERVICE ROLE. Callers must pass the owner gate first; postPayrollRun does.
 */
import "server-only";

import { createHash } from "node:crypto";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requiredBigint, optionalBigint } from "@/lib/supabase/pg-bigint";
import type { PayRunLine } from "./pay-run-core";
import { chooseRun, planRunLines, type ExistingRunLine } from "./pay-run-persist-core";
import { createPayrollRun } from "./payroll-store";

export type SavePayRunResult =
  | {
      readonly ok: true;
      readonly runId: string;
      /**
       * The run is already in the books with different figures. Nothing was
       * written: the database will refuse the post (GL_PAYROLL_RUN_CHANGED) and
       * the saved lines still match what was booked.
       */
      readonly changedSincePosted: boolean;
      /** Everybody whose year these lines touch, including anyone taken off. */
      readonly employeeIds: readonly string[];
      readonly warnings: readonly string[];
    }
  | { readonly ok: false; readonly message: string; readonly whatToDo: string };

type RunRow = { id: string; status: string; gl_journal_id: string | null; gl_content_fingerprint: string | null };
type LineRow = { id: string; run_id: string; employee_id: string | null; employee_name: string; net_pay_cents: number | string; oasdi_wages_cents: number | string | null };

const dbFail = (what: string, message: string): SavePayRunResult => ({
  ok: false,
  message: `${what}: ${message}`,
  whatToDo: "This is a database problem, not a payroll one. The books were not touched. Press Post again: it is safe, and it will not double anything.",
});

/** One id per person per run, so saving twice is one row. */
function runLineId(runId: string, employeeId: string): string {
  const h = createHash("sha256").update(`${runId}:${employeeId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function saveComputedPayRun(input: {
  readonly periodId: string;
  readonly periodLabel: string;
  readonly payDateIso: string;
  readonly fingerprint: string;
  readonly lines: readonly PayRunLine[];
  readonly actorId: string;
}): Promise<SavePayRunResult> {
  const db = createSupabaseAdminClient();

  const { data: runData, error: runError } = await db
    .from("payroll_runs")
    .select("id, status, gl_journal_id, gl_content_fingerprint")
    .eq("pay_date", input.payDateIso)
    .limit(100);
  if (runError) return dbFail("Could not read the payroll runs for this pay date", runError.message);
  const runs = (runData ?? []) as RunRow[];

  const lineRows: LineRow[] = [];
  if (runs.length > 0) {
    // Paged: a short read here would look like "nobody is saved yet".
    for (let from = 0; ; from += 500) {
      const { data, error } = await db
        .from("payroll_run_lines")
        .select("id, run_id, employee_id, employee_name, net_pay_cents, oasdi_wages_cents")
        .in("run_id", runs.map((r) => r.id))
        .order("id", { ascending: true })
        .range(from, from + 499);
      if (error) return dbFail("Could not read the saved pay lines for this pay date", error.message);
      const page = (data ?? []) as LineRow[];
      lineRows.push(...page);
      if (page.length < 500) break;
    }
  }

  const chosen = chooseRun(runs.map((r) => ({ id: r.id, status: r.status, gl_journal_id: r.gl_journal_id, lineCount: lineRows.filter((l) => l.run_id === r.id).length })));
  if (!chosen.ok) return chosen;
  const run = runs.find((r) => r.id === chosen.run?.id) ?? null;

  const existing: ExistingRunLine[] = lineRows
    .filter((l) => l.run_id === run?.id)
    .map((l) => ({
      id: l.id,
      employee_id: l.employee_id,
      employee_name: l.employee_name,
      net_pay_cents: requiredBigint(l.net_pay_cents, { table: "payroll_run_lines", column: "net_pay_cents", context: `line ${l.id}` }),
      oasdi_wages_cents: optionalBigint(l.oasdi_wages_cents, { table: "payroll_run_lines", column: "oasdi_wages_cents", context: `line ${l.id}` }),
    }));

  // GW-109: once its entry is reversed the run may be corrected and posted again.
  let stands = Boolean(run?.gl_journal_id);
  if (run?.gl_journal_id) {
    const entry = await db.from("gl_journals").select("status").eq("id", run.gl_journal_id).maybeSingle();
    if (entry.error) return dbFail("Could not read the entry this payroll posted", entry.error.message);
    stands = (entry.data as { status: string } | null)?.status !== "reversed";
  }
  if (stands && run?.gl_content_fingerprint && run.gl_content_fingerprint !== input.fingerprint) {
    return { ok: true, runId: run.id, changedSincePosted: true, employeeIds: [], warnings: [] };
  }

  const plan = planRunLines(input.lines, existing, run !== null && run.status !== "draft");
  if (!plan.ok) return plan;

  let runId = run?.id ?? null;
  if (runId === null) {
    // GW-143: a voided run keeps its id and its lines as the record of what was undone.
    const idTaken = runs.some((r) => r.id === input.periodId);
    const made = await createPayrollRun({ ...(idTaken ? {} : { id: input.periodId }), label: input.periodLabel, payDate: input.payDateIso }, input.actorId);
    if (!made.ok) return dbFail("Could not create the payroll run", made.error);
    runId = made.id;
  }

  // One statement, so it is all of the lines or none of them. Bank columns are
  // not named, so whatever the ACH screen saved there is left alone.
  const savedRunId = runId;
  const rows = plan.saves.map((s) => ({ id: s.id ?? runLineId(savedRunId, s.row.employee_id), run_id: savedRunId, ...s.row }));
  const { error: saveError } = await db.from("payroll_run_lines").upsert(rows, { onConflict: "id" });
  if (saveError) return dbFail("Could not save the pay lines", saveError.message);

  if (plan.deleteIds.length > 0) {
    const { error } = await db.from("payroll_run_lines").delete().in("id", [...plan.deleteIds]);
    if (error) return dbFail("Could not remove a line for somebody no longer on this payroll", error.message);
  }

  const { error: totalsError } = await db
    .from("payroll_runs")
    .update({
      total_net_cents: plan.totals.net,
      total_gross_cents: plan.totals.gross,
      total_taxes_cents: plan.totals.taxes,
      total_deductions_cents: plan.totals.deductions,
      entry_count: plan.totals.count,
      updated_by: input.actorId,
    })
    .eq("id", runId);
  if (totalsError) return dbFail("The pay lines were saved but the run totals were not", totalsError.message);

  const employeeIds = [...new Set([...rows.map((r) => r.employee_id), ...existing.flatMap((e) => (e.employee_id === null ? [] : [e.employee_id]))])];
  return { ok: true, runId, changedSincePosted: false, employeeIds, warnings: plan.warnings };
}
