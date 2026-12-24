"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/auth/audit";
import { requirePermission } from "@/lib/auth/session";
import { parseCheckNo } from "@/lib/payments/check-print-core";
import { loadPayrollChecks, loadPrinted, loadUsedNumbers, PRINTED_ACTION } from "@/lib/payments/check-print-store";

/** Keep which check number went to whom. Line id and number only: the audit log is readable by staff, so no pay goes in it. */
export async function saveCheckNumbersAction(formData: FormData): Promise<void> {
  const session = await requirePermission("settings.manage");
  const runId = String(formData.get("runId") ?? "");
  const base = `/admin/payroll/${encodeURIComponent(runId)}/checks`;
  const fail = (m: string) => redirect(`${base}?err=${encodeURIComponent(m)}`);

  const run = await loadPayrollChecks(runId);
  if (!run.ok) return fail(`${run.error} The numbers were not saved.`);
  const mine = new Set(run.value?.checks.map((c) => c.lineId));
  const checks = formData.getAll("check").map((v) => {
    const [lineId, no] = String(v).split("|");
    return { lineId, checkNo: String(parseCheckNo(no) ?? "") };
  });
  if (checks.length === 0 || checks.some((c) => !c.checkNo || !mine.has(c.lineId))) return fail("Those checks do not match this pay run. Reload the page and try again.");
  let problem: string | null = null;
  try {
    const used = await loadUsedNumbers(new Set(checks.map((c) => c.lineId)));
    const clash = checks.find((c) => used.has(Number(c.checkNo)));
    if (clash) problem = `Check ${clash.checkNo} is already recorded for another payment. Nothing was saved.`;
    else {
      await recordAudit({ actorId: session.userId, actorEmail: session.email, action: PRINTED_ACTION, entityType: "payroll_run", entityId: runId, after: { checks } });
      const saved = await loadPrinted(runId);
      if (checks.some((c) => saved.get(c.lineId)?.checkNo !== c.checkNo)) problem = "The check numbers could not be saved. Write them down and try again.";
    }
  } catch (e) {
    problem = `${e instanceof Error ? e.message : String(e)} The numbers were not saved.`;
  }
  if (problem) return fail(problem);
  revalidatePath(base);
  redirect(`${base}?ok=${encodeURIComponent("Check numbers saved.")}`);
}
