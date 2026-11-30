/**
 * src/lib/printing/label-printer-store.ts — D289
 *
 * Supabase queue for direct Brother printing through the shop Pi (migration
 * 0373). Mirrors printer-store.ts (receipt printer): one settings row, one job
 * queue, claim → print → confirm, stale claims retried, attempts capped.
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { PRINTER_ONLINE_WINDOW_MS } from "@/lib/printing/printer-heartbeat-core";
import { MAX_FAILS_PER_CLAIM, hasExhaustedPrintAttempts, retryCapNote } from "@/lib/printing/print-retry-core";
import type { PrinterStatus } from "@/lib/printing/brother-raster-core";

export type LabelJobStatus = "queued" | "printing" | "printed" | "failed" | "cancelled";

export type LabelPrinterSettings = {
  id: number;
  poll_token: string | null;
  printer_host: string | null;
  printer_port: number;
  last_poll_at: string | null;
  last_status: (PrinterStatus & { at?: string; reachable?: boolean; error?: string | null }) | null;
  agent_version: string | null;
};

export type LabelJobWire = { parts: Array<string | number>; blobs: string[]; labels: number };

export type LabelJob = {
  id: string;
  title: string;
  media_key: string;
  labels: number;
  summary: string | null;
  status: LabelJobStatus;
  job_token: string | null;
  attempts: number;
  error_note: string | null;
  queued_at: string;
  claimed_at: string | null;
  printed_at: string | null;
};

const SETTINGS_COLS = "id, poll_token, printer_host, printer_port, last_poll_at, last_status, agent_version";
const JOB_COLS = "id, title, media_key, labels, summary, status, job_token, attempts, error_note, queued_at, claimed_at, printed_at";
/** A claimed job the Pi never confirmed is retried after this long. */
const STALE_MS = 3 * 60 * 1000;
/** Heartbeat write throttle (online window is 90 s). */
const HEARTBEAT_EVERY_MS = 40 * 1000;

export type StoreError = { ok: false; error: string; migrationMissing?: boolean };

function missing(err: { code?: string; message?: string } | null): boolean {
  return !!err && (err.code === "42P01" || err.code === "PGRST205" || /label_print/.test(err.message ?? "") && /does not exist|schema cache/.test(err.message ?? ""));
}

export async function getLabelPrinterSettings(): Promise<LabelPrinterSettings | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("label_printer_settings").select(SETTINGS_COLS).eq("id", 1).maybeSingle();
  if (error || !data) return null;
  return data as unknown as LabelPrinterSettings;
}

export async function updateLabelPrinterSettings(
  patch: Partial<Pick<LabelPrinterSettings, "poll_token" | "printer_host" | "printer_port">>,
): Promise<{ ok: true } | StoreError> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase service role is not configured." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("label_printer_settings").upsert({ id: 1, ...patch }, { onConflict: "id" });
  if (error) return { ok: false, error: error.message, migrationMissing: missing(error) };
  return { ok: true };
}

export function isLabelAgentOnline(lastPollAt: string | null): boolean {
  if (!lastPollAt) return false;
  const t = new Date(lastPollAt).getTime();
  return Number.isFinite(t) && Date.now() - t < PRINTER_ONLINE_WINDOW_MS;
}

/** Heartbeat + the printer status the Pi just read (throttled unless something changed). */
export async function recordLabelHeartbeat(
  current: LabelPrinterSettings | null,
  patch: { status?: LabelPrinterSettings["last_status"]; agentVersion?: string | null },
): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  const last = current?.last_poll_at ? new Date(current.last_poll_at).getTime() : 0;
  const statusChanged = patch.status !== undefined && JSON.stringify({ ...patch.status, at: null }) !== JSON.stringify({ ...(current?.last_status ?? {}), at: null });
  const versionChanged = !!patch.agentVersion && patch.agentVersion !== current?.agent_version;
  if (!statusChanged && !versionChanged && Date.now() - last < HEARTBEAT_EVERY_MS) return;
  const row: Record<string, unknown> = { id: 1, last_poll_at: new Date().toISOString() };
  if (patch.status !== undefined) row.last_status = patch.status;
  if (patch.agentVersion) row.agent_version = patch.agentVersion.slice(0, 40);
  const admin = createSupabaseAdminClient();
  await admin.from("label_printer_settings").upsert(row, { onConflict: "id" });
}

export async function queueLabelJob(input: {
  title: string;
  mediaKey: string;
  labels: number;
  summary: string;
  payload: LabelJobWire;
  queuedBy: string | null;
}): Promise<{ ok: true; id: string } | StoreError> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase service role is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("label_print_jobs")
    .insert({ title: input.title.slice(0, 120), media_key: input.mediaKey, labels: input.labels, summary: input.summary.slice(0, 300), payload: input.payload, queued_by: input.queuedBy })
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "Could not queue the job.", migrationMissing: missing(error) };
  return { ok: true, id: (data as { id: string }).id };
}

export async function listLabelJobs(limit = 15): Promise<LabelJob[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("label_print_jobs").select(JOB_COLS).order("queued_at", { ascending: false }).limit(limit);
  if (error || !data) return [];
  return data as unknown as LabelJob[];
}

export async function getLabelJob(id: string): Promise<LabelJob | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("label_print_jobs").select(JOB_COLS).eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data as unknown as LabelJob;
}

/** Oldest queued job (or a stale claim), claimed for the Pi with a fresh token and its payload. */
export async function claimNextLabelJob(): Promise<(LabelJob & { payload: LabelJobWire }) | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  for (let sweep = 0; sweep <= MAX_FAILS_PER_CLAIM; sweep += 1) {
    const staleCutoff = new Date(Date.now() - STALE_MS).toISOString();
    const { data: rows } = await admin
      .from("label_print_jobs")
      .select("id, attempts")
      .or(`status.eq.queued,and(status.eq.printing,claimed_at.lt.${staleCutoff})`)
      .order("queued_at", { ascending: true })
      .limit(1);
    const job = (rows?.[0] as { id: string; attempts: number } | undefined) ?? null;
    if (!job) return null;
    if (hasExhaustedPrintAttempts(job.attempts)) {
      await admin.from("label_print_jobs").update({ status: "failed", error_note: retryCapNote(job.attempts) }).eq("id", job.id).in("status", ["queued", "printing"]);
      continue;
    }
    const token = `lbl-${job.id.slice(0, 8)}-${Date.now().toString(36)}-${job.attempts + 1}`;
    const { data, error } = await admin
      .from("label_print_jobs")
      .update({ status: "printing", job_token: token, claimed_at: new Date().toISOString(), attempts: job.attempts + 1 })
      .eq("id", job.id)
      .eq("attempts", job.attempts)
      .select(`${JOB_COLS}, payload`)
      .maybeSingle();
    if (error) return null;
    if (!data) continue; // another poll won the race
    return data as unknown as LabelJob & { payload: LabelJobWire };
  }
  return null;
}

/** The Pi reports the outcome for the token it was given. */
export async function finishLabelJob(token: string, outcome: { ok: boolean; note?: string | null }): Promise<boolean> {
  if (!isSupabaseServiceConfigured) return false;
  const admin = createSupabaseAdminClient();
  const patch = outcome.ok
    ? { status: "printed", printed_at: new Date().toISOString(), error_note: outcome.note ?? null }
    : { status: "failed", error_note: (outcome.note ?? "The printer reported a problem.").slice(0, 400) };
  const { data } = await admin.from("label_print_jobs").update(patch).eq("job_token", token).eq("status", "printing").select("id");
  return Array.isArray(data) && data.length > 0;
}

export async function cancelLabelJob(id: string): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  const admin = createSupabaseAdminClient();
  await admin.from("label_print_jobs").update({ status: "cancelled" }).eq("id", id).in("status", ["queued", "failed"]);
}

export async function requeueLabelJob(id: string): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  const admin = createSupabaseAdminClient();
  await admin
    .from("label_print_jobs")
    .update({ status: "queued", attempts: 0, error_note: null, job_token: null, claimed_at: null })
    .eq("id", id)
    .in("status", ["failed", "printed", "cancelled"]);
}
