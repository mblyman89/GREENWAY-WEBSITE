/**
 * src/lib/accounting/sage-agent.ts  (A2 — Greenway Sage Agent, server side)
 *
 * Pairing (token shown once; sha256 stored), queueing owner-approved batches
 * built by the SAME builders the hub downloads, and the two calls the Windows
 * agent makes: next (claim a job) and report (per-entry results).
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicSiteOrigin } from "@/lib/site/site-domain-core";
import { pacificToday } from "@/lib/reports/timezone";
import { buildSage50Journal } from "@/lib/accounting/sage50";
import { buildSageExport } from "@/lib/accounting/sage-exports";
import { buildBankExport, stampBankLinesExported } from "@/lib/accounting/sage-bridge";
import { agentSource, mergeResults, parseAgentEntries, type AgentJobKind, type AgentResult } from "@/lib/accounting/sage-agent-core";

export const hashToken = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
const PREFIX = "GWSAGE1";
/** A claimed job not reported within this window is handed out again (agent crashed / RDP logged off). */
const RECLAIM_MS = 20 * 60 * 1000;

export type AgentDevice = {
  id: string;
  label: string;
  created_at: string;
  last_seen_at: string | null;
  last_version: string | null;
  last_status: { ok?: boolean; company?: string; message?: string; at?: string } | null;
  revoked_at: string | null;
};
export type AgentJob = {
  id: string;
  kind: AgentJobKind;
  source: string;
  label: string;
  entries: number;
  status: string;
  attempts: number;
  claimed_at: string | null;
  finished_at: string | null;
  results: AgentResult[];
  error: string | null;
  created_at: string;
};
const DEV_COLS = "id, label, created_at, last_seen_at, last_version, last_status, revoked_at";
const JOB_COLS = "id, kind, source, label, entries, status, attempts, claimed_at, finished_at, results, error, created_at";

/** New agent key. The pairing code (origin + key) is shown ONCE. */
export async function pairAgent(label: string, actorId: string): Promise<{ id: string; code: string }> {
  const admin = createSupabaseAdminClient();
  const key = randomBytes(32).toString("base64url");
  const { data, error } = await admin
    .from("sage_agent_devices")
    .insert({ label: label.trim().slice(0, 80) || "Sage server", token_hash: hashToken(key), created_by: actorId })
    .select("id")
    .single();
  if (error || !data) throw new Error(`sage_agent_devices: ${error?.message ?? "no row"}`);
  return { id: (data as { id: string }).id, code: `${PREFIX}.${publicSiteOrigin(process.env).replace(/\/+$/, "")}.${key}` };
}

export async function revokeAgent(id: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("sage_agent_devices").update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null);
  if (error) throw new Error(`The key was NOT turned off (${error.message}). Try again.`);
}

export async function listAgentDevices(): Promise<AgentDevice[]> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the paired Sage computers", await admin.from("sage_agent_devices").select(DEV_COLS).order("created_at", { ascending: false }).limit(10));
  return (data as AgentDevice[] | null) ?? [];
}

export async function listAgentJobs(): Promise<AgentJob[]> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the Sage agent jobs", await admin.from("sage_agent_jobs").select(JOB_COLS).order("created_at", { ascending: false }).limit(30));
  return (data as AgentJob[] | null) ?? [];
}

export async function agentJobCsv(id: string): Promise<{ csv: string; label: string } | null> {
  const admin = createSupabaseAdminClient();
  const data = mustRead("the Sage agent jobs", await admin.from("sage_agent_jobs").select("csv, label").eq("id", id).maybeSingle());
  return (data as { csv: string; label: string } | null) ?? null;
}

/** Build the batch with the existing builders and queue it (blocks on parse errors / duplicates). */
export async function queueAgentJob(
  source: string,
  from: string,
  to: string,
  customer: string,
  actorId: string,
): Promise<{ ok: true; id: string; entries: number } | { ok: false; error: string }> {
  const src = agentSource(source);
  if (!src) return { ok: false, error: "Unknown batch type." };
  const admin = createSupabaseAdminClient();
  const label = src.ranged ? `${src.label.replace(/ \(.*\)$/, "")} ${from} → ${to}` : `${src.label.replace(/ \(.*\)$/, "")} ${pacificToday()}`;
  if (src.ranged) {
    const dup = mustRead("the Sage agent jobs", await admin.from("sage_agent_jobs").select("id").eq("label", label).neq("status", "cancelled").limit(1));
    if (dup && dup.length) return { ok: false, error: "That batch is already queued or posted. Cancel the old one first if you really mean to post it again." };
  }
  let csv: string;
  let bankIds: readonly string[] = [];
  // Bank batches are built WITHOUT stamping first; lines are stamped only once the batch is safely queued.
  if (source === "sales-journal") csv = (await buildSage50Journal(from, to)).csv;
  else if (source === "cash-receipts") csv = (await buildSageExport("receipts", from, to)).csv;
  else if (source === "adjustments") csv = (await buildSageExport("adjustments", from, to)).csv;
  else {
    const bank = await buildBankExport(source === "bank-journal" ? "journal" : "receipts", false, customer);
    csv = bank.csv;
    bankIds = bank.assignmentIds;
  }
  const parsed = parseAgentEntries(src.kind, csv);
  if (parsed.errors.length) return { ok: false, error: `Not queued — fix first: ${parsed.errors.slice(0, 3).join(" ")}` };
  if (parsed.entries.length === 0) return { ok: false, error: "Nothing to post for that choice." };
  const { data, error } = await admin
    .from("sage_agent_jobs")
    .insert({ kind: src.kind, source, label, csv, entries: parsed.entries.length, created_by: actorId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: `Could not queue: ${error?.message ?? "no row"}` };
  if (!src.ranged) {
    // Stamp exactly the lines in the queued batch (not a second, later read of what is ready).
    try {
      await stampBankLinesExported(bankIds);
    } catch (e) {
      // The lines still look unsent, so a second batch would post them twice: take the job back.
      const { error: undo } = await admin.from("sage_agent_jobs").update({ status: "cancelled" }).eq("id", (data as { id: string }).id).eq("status", "queued");
      const why = e instanceof Error ? e.message : String(e);
      return { ok: false, error: undo ? `${why} The batch may still be queued: cancel it below before you try again.` : `Not queued. ${why}` };
    }
  }
  return { ok: true, id: (data as { id: string }).id, entries: parsed.entries.length };
}

export async function setAgentJobStatus(id: string, action: "cancel" | "retry"): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = action === "cancel"
    ? await admin.from("sage_agent_jobs").update({ status: "cancelled" }).eq("id", id).in("status", ["queued", "error", "partial"])
    : await admin.from("sage_agent_jobs").update({ status: "queued", error: null, claimed_at: null }).eq("id", id).in("status", ["error", "partial"]);
  if (error) throw new Error(`The job was NOT changed (${error.message}). Try again.`);
}

/* ---------------- agent side ---------------- */

export async function authenticateAgent(authorization: string | null): Promise<AgentDevice | null> {
  const m = /^Bearer\s+([A-Za-z0-9_-]{43,128})$/.exec((authorization ?? "").trim());
  if (!m) return null;
  const admin = createSupabaseAdminClient();
  const data = mustRead("the paired Sage computers", await admin.from("sage_agent_devices").select(DEV_COLS).eq("token_hash", hashToken(m[1])).maybeSingle());
  const d = data as AgentDevice | null;
  return d && !d.revoked_at ? d : null;
}

function cleanStatus(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  return { ok: r.ok === true, company: s(r.company, 80), message: s(r.message, 500), at: new Date().toISOString() };
}

/** Heartbeat + hand out the oldest queued job (or a stale claim). */
export async function agentNext(device: AgentDevice, body: { version?: unknown; status?: unknown }) {
  const admin = createSupabaseAdminClient();
  await admin
    .from("sage_agent_devices")
    .update({
      last_seen_at: new Date().toISOString(),
      last_version: typeof body.version === "string" ? body.version.slice(0, 40) : null,
      ...(body.status ? { last_status: cleanStatus(body.status) } : {}),
    })
    .eq("id", device.id);
  const stale = new Date(Date.now() - RECLAIM_MS).toISOString();
  const data = mustRead("the Sage agent jobs", await admin
    .from("sage_agent_jobs")
    .select("id, kind, csv, results, attempts, status, claimed_at")
    .or(`status.eq.queued,and(status.eq.claimed,claimed_at.lt.${stale})`)
    .order("created_at", { ascending: true })
    .limit(1));
  const job = (data as { id: string; kind: AgentJobKind; csv: string; results: AgentResult[]; attempts: number; status: string; claimed_at: string | null }[] | null)?.[0];
  if (!job) return { job: null, pollSeconds: 60 };
  // Compare-and-set claim so two agents can never take the same job.
  let q = admin
    .from("sage_agent_jobs")
    .update({ status: "claimed", claimed_at: new Date().toISOString(), device_id: device.id, attempts: job.attempts + 1 })
    .eq("id", job.id)
    .eq("status", job.status);
  q = job.claimed_at ? q.eq("claimed_at", job.claimed_at) : q.is("claimed_at", null);
  const claimed = mustRead("the Sage agent jobs", await q.select("id"));
  if (!claimed || claimed.length === 0) return { job: null, pollSeconds: 5 };
  const { entries } = parseAgentEntries(job.kind, job.csv);
  const done = new Set((job.results ?? []).filter((r) => r.ok).map((r) => r.i));
  return { job: { id: job.id, kind: job.kind, entries: entries.map((e, i) => ({ i, done: done.has(i), ...e })) }, pollSeconds: 5 };
}

/** Per-entry results; fatal = the agent could not reach Sage at all (job goes back to the queue). */
export async function agentReport(device: AgentDevice, body: { jobId?: unknown; results?: unknown; fatal?: unknown }) {
  const admin = createSupabaseAdminClient();
  const jobId = typeof body.jobId === "string" ? body.jobId : "";
  const data = mustRead("the Sage agent jobs", await admin.from("sage_agent_jobs").select("id, entries, results, device_id, status").eq("id", jobId).maybeSingle());
  const job = data as { id: string; entries: number; results: AgentResult[]; device_id: string | null; status: string } | null;
  if (!job || job.device_id !== device.id || job.status !== "claimed") return { ok: false, error: "job not claimed by this agent" };
  if (typeof body.fatal === "string" && body.fatal) {
    const { error } = await admin.from("sage_agent_jobs").update({ status: "error", error: body.fatal.slice(0, 1000) }).eq("id", job.id);
    return error ? { ok: false, error: error.message } : { ok: true };
  }
  const incoming = (Array.isArray(body.results) ? body.results : [])
    .filter((r): r is AgentResult => !!r && typeof r === "object" && typeof (r as AgentResult).i === "number")
    .slice(0, 5000);
  const merged = mergeResults(job.results ?? [], incoming, job.entries);
  const firstErr = merged.results.find((r) => !r.ok)?.error ?? null;
  const { error: saveErr } = await admin
    .from("sage_agent_jobs")
    .update({ results: merged.results, status: merged.status, error: firstErr, finished_at: new Date().toISOString() })
    .eq("id", job.id);
  if (saveErr) return { ok: false, error: saveErr.message };
  return { ok: true, status: merged.status, posted: merged.posted };
}
