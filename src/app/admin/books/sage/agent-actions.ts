"use server";

/** A2 Sage agent hub actions. financials.view gated, audit-logged. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { pairAgent, queueAgentJob, revokeAgent, setAgentJobStatus } from "@/lib/accounting/sage-agent";

const BASE = "/admin/books/sage";
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export async function pairAgentAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const r = await pairAgent(s(fd, "label"), session.profile.id);
  await recordAudit({ actorId: session.profile.id, action: "sage.agent_paired", entityType: "sage_agent_devices", entityId: r.id });
  revalidatePath(BASE);
  redirect(`${BASE}?tab=agent&code=${encodeURIComponent(r.code)}`);
}

export async function revokeAgentAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  await revokeAgent(s(fd, "id"));
  await recordAudit({ actorId: session.profile.id, action: "sage.agent_revoked", entityType: "sage_agent_devices", entityId: s(fd, "id") });
  revalidatePath(BASE);
  redirect(`${BASE}?tab=agent&msg=${encodeURIComponent("Agent key revoked.")}`);
}

export async function queueAgentJobAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const from = s(fd, "from");
  const to = s(fd, "to");
  if (!YMD.test(from) || !YMD.test(to)) redirect(`${BASE}?tab=agent&error=${encodeURIComponent("Pick a from and to date.")}`);
  const customer = s(fd, "customer").replace(/[^A-Za-z0-9 _.&-]/g, "").slice(0, 20) || "TRANSFER";
  const r = await queueAgentJob(s(fd, "source"), from, to, customer, session.profile.id);
  if (!r.ok) redirect(`${BASE}?tab=agent&error=${encodeURIComponent(r.error)}`);
  const ok = r as { ok: true; id: string; entries: number };
  await recordAudit({ actorId: session.profile.id, action: "sage.agent_job_queued", entityType: "sage_agent_jobs", entityId: ok.id, after: { source: s(fd, "source"), from, to, entries: ok.entries } });
  revalidatePath(BASE);
  redirect(`${BASE}?tab=agent&msg=${encodeURIComponent(`Approved for the Sage agent: ${ok.entries} entr${ok.entries === 1 ? "y" : "ies"}. The agent picks it up within a minute.`)}`);
}

export async function agentJobStatusAction(fd: FormData) {
  const session = await requirePermission("financials.view");
  const action = s(fd, "action") === "retry" ? "retry" : "cancel";
  await setAgentJobStatus(s(fd, "id"), action);
  await recordAudit({ actorId: session.profile.id, action: `sage.agent_job_${action}`, entityType: "sage_agent_jobs", entityId: s(fd, "id") });
  revalidatePath(BASE);
  redirect(`${BASE}?tab=agent`);
}
