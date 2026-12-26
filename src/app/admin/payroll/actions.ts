"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission, type StaffSession } from "@/lib/auth/session";
import { achGate } from "@/lib/payments/ach-gate";
import type { RedirectOutcome } from "@/lib/payments/ach-gate-core";
import { recordAudit } from "@/lib/auth/audit";
import { voidPayrollRun } from "@/lib/accounting/payroll-void-service";
import { createHash } from "node:crypto";
import {
  createPayrollRun,
  savePayrollLines,
  generatePayrollNacha,
  createPayrollSourceDocument,
  setRunSourceDocument,
} from "@/lib/payroll/payroll-store";
import { dollarsToCents, type PayrollLineInput } from "@/lib/payroll/payroll-core";
import { listEmployeeBanking } from "@/lib/staffing/store";

const ROOT = "/admin/payroll";



// The originating bank / company ACH settings now live on their own Banking
// settings page (/admin/settings/banking, saveBankingSettingsAction) so they
// are shared by both payroll and vendor (AP) ACH files and can capture the
// funding account number. The old inline payroll form + saveAchSettingsAction
// were removed to keep a single write path.

/** Create a new draft payroll run and open it. */
export async function createRunAction(formData: FormData): Promise<void> {
  const session = await requirePermission("settings.manage");
  const label = String(formData.get("label") ?? "").trim() || null;
  const payDate = String(formData.get("pay_date") ?? "").trim();
  if (!payDate) redirect(`${ROOT}?error=${encodeURIComponent("Pick a pay date.")}`);
  const res = await createPayrollRun({ label, payDate }, session.profile.id);
  if (!res.ok) redirect(`${ROOT}?error=${encodeURIComponent(res.error)}`);
  await recordAudit({ actorId: session.profile.id, action: "payroll.run.create", entityType: "payroll_run", entityId: res.id }).catch(() => {});
  redirect(`${ROOT}/${res.id}`);
}

/**
 * Save all the manually-typed lines for a run. Form fields are indexed arrays
 * keyed by employee id, e.g. net_<id>, gross_<id>. `emp_ids` is a hidden
 * comma-separated list of the employees on this run.
 *
 * SLICE 80: banking is resolved SERVER-SIDE from the employee's saved direct
 * deposit (the payee vault — Admin → Banking is the ONLY editing
 * surface). The form posts no bank fields, and any that arrive are ignored,
 * so nobody can redirect a paycheck from the payroll screen.
 */
export async function saveRunLinesAction(runId: string, formData: FormData): Promise<void> {
  const session = await requirePermission("settings.manage");
  const ids = String(formData.get("emp_ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  const employeeBanking = await listEmployeeBanking();
  const savedBanking = new Map(employeeBanking.map((b) => [b.employee_id, b]));

  const lines: PayrollLineInput[] = [];
  for (const id of ids) {
    const net = dollarsToCents(String(formData.get(`net_${id}`) ?? ""));
    // Skip employees left entirely blank (no net pay typed).
    if (net == null) continue;
    const saved = savedBanking.get(id);
    const line: PayrollLineInput = {
      employeeId: id,
      employeeName: String(formData.get(`name_${id}`) ?? "").trim(),
      netPayCents: net,
      grossPayCents: dollarsToCents(String(formData.get(`gross_${id}`) ?? "")),
      taxesCents: dollarsToCents(String(formData.get(`taxes_${id}`) ?? "")),
      deductionsCents: dollarsToCents(String(formData.get(`deductions_${id}`) ?? "")),
      accountType: saved?.bank_account_type ?? "checking",
      routing: saved?.bank_routing ?? "",
      accountNumber: saved?.bank_account_number ?? "",
    };
    lines.push(line);
  }

  const res = await savePayrollLines(runId, lines);
  await recordAudit({ actorId: session.profile.id, action: "payroll.run.save_lines", entityType: "payroll_run", entityId: runId, after: { lines: lines.length } }).catch(() => {});
  revalidatePath(`${ROOT}/${runId}`);
  redirect(res.ok ? `${ROOT}/${runId}?msg=${encodeURIComponent("Payroll entries saved.")}` : `${ROOT}/${runId}?error=${encodeURIComponent(res.error)}`);
}

/**
 * Upload a payroll source document AND tie it to this run in one step. The run
 * cannot generate an ACH file until it has a source document (owner's rule:
 * "block payments unless there is a source document to tie it to"). We record
 * the file's metadata + a SHA-256 content hash so the same file can be
 * recognised; the run points at the new document.
 */
export async function uploadSourceDocAction(runId: string, formData: FormData): Promise<void> {
  const session = await requirePermission("settings.manage");
  const file = formData.get("source_file");
  if (!(file instanceof File) || file.size === 0) {
    redirect(`${ROOT}/${runId}?error=${encodeURIComponent("Choose a payroll file to upload.")}`);
  }
  const f = file as File;
  const buffer = Buffer.from(await f.arrayBuffer());
  const sha = createHash("sha256").update(buffer).digest("hex");
  const label = String(formData.get("doc_label") ?? "").trim() || null;
  const periodStart = String(formData.get("period_start") ?? "").trim() || null;
  const periodEnd = String(formData.get("period_end") ?? "").trim() || null;

  const created = await createPayrollSourceDocument(
    {
      label,
      fileName: f.name,
      mimeType: f.type || null,
      byteSize: buffer.byteLength,
      storagePath: null,
      contentSha256: sha,
      periodStart,
      periodEnd,
      notes: null,
    },
    session.profile.id,
  );
  if (!created.ok) {
    redirect(`${ROOT}/${runId}?error=${encodeURIComponent(created.error)}`);
  }
  const linked = await setRunSourceDocument(runId, created.id, session.profile.id);
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.source_doc.upload",
    entityType: "payroll_run",
    entityId: runId,
    after: { file_name: f.name, bytes: buffer.byteLength, sha256: sha, document_id: created.id },
  }).catch(() => {});
  revalidatePath(`${ROOT}/${runId}`);
  redirect(
    linked.ok
      ? `${ROOT}/${runId}?msg=${encodeURIComponent("Payroll document attached. You can now generate the file.")}`
      : `${ROOT}/${runId}?error=${encodeURIComponent(linked.error)}`,
  );
}

/** Generate (or regenerate) the NACHA file for a run. Validates + enforces the
 * payroll guardrails first. Soft warnings require an explicit, recorded
 * override checkbox; hard blocks can never be bypassed. */
export async function generateRunAction(runId: string, formData: FormData): Promise<void> {
  return achGate(
    "payroll.generate",
    formData,
    {
      explicitId: runId,
      reply: (r: RedirectOutcome): never =>
        redirect(`${ROOT}/${encodeURIComponent(runId)}?${r.ok ? "msg" : "error"}=${encodeURIComponent(r.message)}`),
    },
    (session) => generateRunBody(session, runId, formData),
  );
}

/** R41 S0: the body runs for Michael (owner) at once, or when he approves Stephen's request. */
async function generateRunBody(session: StaffSession, runId: string, formData: FormData): Promise<void> {
  const overrideWarnings = String(formData.get("override_warnings") ?? "") === "on";
  const overrideReason = String(formData.get("override_reason") ?? "").trim() || null;
  const extraCheckReason = String(formData.get("extra_check_reason") ?? "").trim() || null;
  const res = await generatePayrollNacha(runId, session.profile.id, { overrideWarnings, overrideReason, extraCheckReason });
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.run.generate",
    entityType: "payroll_run",
    entityId: runId,
    after: res.ok
      ? { entryCount: res.entryCount, totalCents: res.totalCents, overrideWarnings, overrideReason, extraCheckReason, splitsReady: res.splitsReady, notes: res.notes }
      : { error: res.error, overrideWarnings, extraCheckReason },
  }).catch(() => {});
  revalidatePath(`${ROOT}/${runId}`);
  // R39 S3: split-deposit notes ride along with the success message so a
  // single-account fallback or a shared account is never silent (rule 48).
  const okMsg = ["ACH file ready to download.", ...(res.ok ? res.notes : [])].join(" ");
  redirect(res.ok ? `${ROOT}/${runId}?msg=${encodeURIComponent(okMsg)}` : `${ROOT}/${runId}?error=${encodeURIComponent(res.error)}`);
}

/** GW-143. Owner only: the service checks the role and every rule again. */
export async function voidRunAction(runId: string, formData: FormData): Promise<void> {
  const session = await requirePermission("settings.manage");
  const reason = String(formData.get("reason") ?? "");
  const nobodyPaid = formData.get("nobody_paid") === "on";
  const res = await voidPayrollRun({ runId, reason, nobodyPaid });
  await recordAudit({ actorId: session.profile.id, action: "payroll.run.void", entityType: "payroll_run", entityId: runId, after: { ok: res.ok, reason, message: res.message } }).catch(() => {});
  for (const path of [ROOT, `${ROOT}/${runId}`, "/admin/books/pay-run", "/admin/books/drafts", "/admin/books/ytd"]) revalidatePath(path);
  redirect(`${ROOT}/${encodeURIComponent(runId)}?${res.ok ? "msg" : "error"}=${encodeURIComponent(res.message)}`);
}
