/**
 * src/lib/accounting/sage-helper.ts  (Slice 56)
 *
 * Server-side Sage 50 helper:
 *   - uploadSageReport(): store an uploaded report in the private 'sage-imports'
 *     bucket + extract a light aggregate summary (CSV totals) for AI mapping hints.
 *   - listSageUploads() / getSageChatHistory(): read the uploads + chat log.
 *   - askSageAssistant(): answer a Sage 50 question grounded on the verified KB +
 *     the store's GL mapping + recent upload summaries. Persists the Q and A.
 *
 * Grounded on docs/sage50-knowledge.md. .ptb backups are rejected in code.
 */
import "server-only";
import { analyzeSageSample, isSampleKind } from "@/lib/accounting/sage-sample-core";
import { analyzeSageList } from "@/lib/accounting/sage-lists-core";
import { analyzeStatement } from "@/lib/accounting/sage-statements-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { generate, isAiConfigured, aiModelId } from "@/lib/ai/provider";
import { getAccountingSettings } from "@/lib/accounting/sage50";
import {
  summarizeCsv,
  analyzeUploadByKind,
  buildSageSystemPrompt,
  isRejectedSageFile,
  isAcceptedSageFile,
  fileExtension,
  isSageReportKind,
  sageReportKindLabel,
  parseChartOfAccounts,
  validateGlMappingAgainstCoa,
  type SageUploadSummary,
  type GlValidationResult,
} from "@/lib/accounting/sage-helper-core";
import type { AccountingSettings } from "@/lib/accounting/sage50-core";

const SAGE_BUCKET = "sage-imports";

export type SageUpload = {
  id: string;
  file_name: string;
  storage_path: string;
  content_type: string | null;
  file_bytes: number | null;
  report_kind: string;
  summary: SageUploadSummary | null;
  notes: string | null;
  created_at: string;
};

export type SageChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  upload_id: string | null;
  created_at: string;
};

const UPLOAD_COLS =
  "id, file_name, storage_path, content_type, file_bytes, report_kind, summary, notes, created_at";

function sanitize(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}

export type UploadSageReportInput = {
  fileName: string;
  contentType: string;
  buffer: Buffer;
  reportKind: string;
  notes?: string | null;
  uploadedBy: string | null;
};

/** Store an uploaded report + extract an aggregate summary. */
export async function uploadSageReport(
  input: UploadSageReportInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  if (isRejectedSageFile(input.fileName)) {
    return {
      ok: false,
      error:
        "A .ptb file is a proprietary Sage backup and cannot be read outside Sage 50. Please export the report (e.g. General Ledger or Trial Balance) to CSV or PDF and upload that instead.",
    };
  }
  if (!isAcceptedSageFile(input.fileName)) {
    return { ok: false, error: `Unsupported file type ${fileExtension(input.fileName)}. Upload a CSV, Excel, PDF, or TXT report.` };
  }
  const reportKind = isSageReportKind(input.reportKind) ? input.reportKind : "other";

  const admin = createSupabaseAdminClient();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const key = `${stamp}/${sanitize(input.fileName)}`;

  const { error: upErr } = await admin.storage.from(SAGE_BUCKET).upload(key, input.buffer, {
    contentType: input.contentType || "application/octet-stream",
    upsert: true,
  });
  if (upErr) return { ok: false, error: `Upload failed: ${upErr.message}` };

  // Aggregate extraction for CSV/TXT only; other types stored as-is.
  let summary: SageUploadSummary | null = null;
  const ext = fileExtension(input.fileName);
  if (ext === ".csv" || ext === ".txt") {
    try {
      const text = input.buffer.toString("utf8");
      summary = summarizeCsv(text);
      // Kind-aware analysis (trial balance tie-out, aged payables totals, …).
      const analysis = isSampleKind(reportKind)
        ? analyzeSageSample(reportKind, text)
        : reportKind === "employee_list" || reportKind === "vendor_list"
          ? analyzeSageList(reportKind === "employee_list" ? "employee" : "vendor", text)
          : reportKind.startsWith("fs_") || reportKind.startsWith("form_")
            ? analyzeStatement(reportKind, text)
            : analyzeUploadByKind(reportKind, text);
      if (analysis && analysis.length > 0) summary.analysis = analysis;
    } catch {
      summary = null;
    }
  } else {
    summary = { format: "non-csv", rowCount: 0, columnCount: 0, columns: [], numericTotals: [], note: `${ext} stored as a file; totals not auto-extracted.` };
  }

  const { data, error } = await admin
    .from("sage_import_uploads")
    .insert({
      file_name: input.fileName,
      storage_path: key,
      content_type: input.contentType || null,
      file_bytes: input.buffer.byteLength,
      report_kind: reportKind,
      summary,
      notes: input.notes?.trim() || null,
      uploaded_by: input.uploadedBy,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: (data as { id: string }).id };
}

export async function listSageUploads(limit = 25): Promise<SageUpload[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("sage_import_uploads")
    .select(UPLOAD_COLS)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as SageUpload[] | null) ?? [];
}

export async function deleteSageUpload(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from("sage_import_uploads").select("storage_path").eq("id", id).maybeSingle();
  const path = (row as { storage_path?: string } | null)?.storage_path;
  if (path) await admin.storage.from(SAGE_BUCKET).remove([path]).catch(() => undefined);
  const { error } = await admin.from("sage_import_uploads").delete().eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Flatten the AccountingSettings GL mappings into label/accountId pairs. */
export function glMappingsFromSettings(settings: AccountingSettings): { label: string; accountId: string }[] {
  return [
    { label: "Cash / clearing", accountId: settings.glCashClearing },
    { label: "Cannabis sales", accountId: settings.glSalesCannabis },
    { label: "Non-cannabis sales", accountId: settings.glSalesNonCannabis },
    { label: "Sales tax payable", accountId: settings.glSalesTaxPayable },
    { label: "Excise tax payable", accountId: settings.glExciseTaxPayable },
    { label: "COGS", accountId: settings.glCogs },
    { label: "Inventory", accountId: settings.glInventory },
    { label: "Discounts", accountId: settings.glDiscounts },
  ].filter((m) => m.accountId && m.accountId.trim());
}

export type ChartValidationOutcome =
  | { ok: true; accountsInCoa: number; validation: GlValidationResult; warnings: string[] }
  | { ok: false; error: string };

/**
 * Download a stored Chart-of-Accounts upload, parse it, and cross-check the
 * store's configured GL mappings against it (grounded: Sage requires every G/L
 * account used in an import to already exist in the CoA).
 */
export async function validateChartOfAccounts(uploadId: string): Promise<ChartValidationOutcome> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("sage_import_uploads")
    .select("storage_path, file_name")
    .eq("id", uploadId)
    .maybeSingle();
  const path = (row as { storage_path?: string; file_name?: string } | null)?.storage_path;
  const fileName = (row as { file_name?: string } | null)?.file_name ?? "";
  if (!path) return { ok: false, error: "Upload not found." };

  const ext = fileExtension(fileName);
  if (ext !== ".csv" && ext !== ".txt") {
    return { ok: false, error: "Chart of Accounts must be a CSV/TXT export (CHART.CSV). Excel/PDF can't be parsed here." };
  }

  const { data: blob, error: dlErr } = await admin.storage.from(SAGE_BUCKET).download(path);
  if (dlErr || !blob) return { ok: false, error: `Could not read the uploaded file: ${dlErr?.message ?? "unknown error"}` };
  const text = Buffer.from(await blob.arrayBuffer()).toString("utf8");

  const coa = parseChartOfAccounts(text);
  if (!coa.ok) return { ok: false, error: "No account rows found — is this the Chart of Accounts export (CHART.CSV)?" };

  const settings = await getAccountingSettings();
  const validation = validateGlMappingAgainstCoa(glMappingsFromSettings(settings), coa);
  return { ok: true, accountsInCoa: coa.accounts.length, validation, warnings: coa.warnings };
}

/** UX2: text of the newest CSV/TXT upload of a kind (for the list matchers). */
export async function latestUploadText(kind: string): Promise<{ text: string; fileName: string; at: string } | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("sage_import_uploads")
    .select("storage_path, file_name, created_at")
    .eq("report_kind", kind)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as { storage_path: string; file_name: string; created_at: string } | null;
  if (!row || ![".csv", ".txt"].includes(fileExtension(row.file_name))) return null;
  const { data: blob } = await admin.storage.from(SAGE_BUCKET).download(row.storage_path);
  if (!blob) return null;
  return { text: Buffer.from(await blob.arrayBuffer()).toString("utf8"), fileName: row.file_name, at: row.created_at };
}

export async function getSageChatHistory(limit = 40): Promise<SageChatMessage[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("sage_chat_messages")
    .select("id, role, content, upload_id, created_at")
    .order("created_at", { ascending: true })
    .limit(limit);
  return (data as SageChatMessage[] | null) ?? [];
}

export async function clearSageChatHistory(): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  const admin = createSupabaseAdminClient();
  await admin.from("sage_chat_messages").delete().neq("id", "00000000-0000-0000-0000-000000000000");
}

/** Build the store/upload context string fed to the assistant (aggregate only). */
async function buildStoreContext(): Promise<string> {
  const lines: string[] = [];
  try {
    const s = await getAccountingSettings();
    lines.push("Store General-Journal G/L mapping (accounts must exist in Sage):");
    lines.push(`  Cash clearing=${s.glCashClearing || "(unset)"} · Cannabis sales=${s.glSalesCannabis || "(unset)"} · Non-cannabis sales=${s.glSalesNonCannabis || "(unset)"}`);
    lines.push(`  Sales tax payable=${s.glSalesTaxPayable || "(unset)"} · Excise tax payable=${s.glExciseTaxPayable || "(unset)"}`);
    lines.push(`  COGS=${s.glCogs || "(unset)"} · Inventory=${s.glInventory || "(unset)"} · Discounts=${s.glDiscounts || "(unset)"} · Ref prefix=${s.journalRefPrefix || "GW"}`);
  } catch {
    // settings optional
  }
  const uploads = await listSageUploads(5);
  if (uploads.length > 0) {
    lines.push("", "Recently uploaded reports (aggregate only — headers + numeric totals):");
    for (const u of uploads) {
      const totals = (u.summary?.numericTotals ?? [])
        .slice(0, 8)
        .map((t) => `${t.header}=${t.total}`)
        .join(", ");
      lines.push(
        `  • ${u.file_name} [${sageReportKindLabel(u.report_kind)}] — ${u.summary?.rowCount ?? 0} rows, ${u.summary?.columnCount ?? 0} cols${totals ? `; totals: ${totals}` : ""}`,
      );
      for (const a of u.summary?.analysis ?? []) lines.push(`      ↳ ${a}`);
    }
  }
  // AL1: the step-by-step Sage alignment plan (uploads vs back office), so "what do I do in Sage?"
  // is answered from the real gaps. Dynamic import: sage-alignment imports this module.
  try {
    const { loadAlignmentPlan } = await import("@/lib/accounting/sage-alignment");
    const { planAsText } = await import("@/lib/accounting/sage-alignment-core");
    const plan = await loadAlignmentPlan();
    lines.push("", `Sage alignment plan (DO = must do in Sage, VERIFY = no upload proves it yet, OK = done): ${plan.counts.do} do, ${plan.counts.verify} verify.`);
    lines.push(planAsText(plan.steps).slice(0, 6000));
  } catch {
    // plan optional
  }
  return lines.join("\n");
}

export type SageAskResult =
  | { ok: true; answer: string; model: string }
  | { ok: false; error: string };

/** Answer a Sage 50 question grounded on the KB + store context; persist Q&A. */
export async function askSageAssistant(
  question: string,
  actor: { id: string | null; email: string | null },
  uploadId?: string | null,
): Promise<SageAskResult> {
  const q = question.trim();
  if (!q) return { ok: false, error: "Ask a question first." };
  if (!isAiConfigured) return { ok: false, error: "The AI assistant is not configured (missing API key)." };

  const context = await buildStoreContext();
  const system = buildSageSystemPrompt(context);

  let answer: string;
  try {
    answer = await generate({
      system,
      user: q,
      temperature: 0.2,
      maxTokens: 700,
      context: {
        feature: "sage.assistant",
        entityType: "sage_chat_messages",
        actorId: actor.id,
        actorEmail: actor.email,
      },
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "AI request failed." };
  }

  // Persist both messages (best-effort).
  if (isSupabaseServiceConfigured) {
    const admin = createSupabaseAdminClient();
    await admin
      .from("sage_chat_messages")
      .insert([
        { role: "user", content: q, upload_id: uploadId ?? null, author_id: actor.id },
        { role: "assistant", content: answer, upload_id: uploadId ?? null, author_id: actor.id },
      ])
      .then(() => undefined, () => undefined);
  }

  return { ok: true, answer, model: aiModelId };
}
