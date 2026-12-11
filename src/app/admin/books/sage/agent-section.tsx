/** A2 — "Sage agent" tab: pair the Windows agent, approve batches, see results + fixes. */
import { listAgentDevices, listAgentJobs } from "@/lib/accounting/sage-agent";
import { AGENT_SOURCES, agentFixHint } from "@/lib/accounting/sage-agent-core";
import { agentJobStatusAction, pairAgentAction, queueAgentJobAction, revokeAgentAction } from "./agent-actions";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const input = "rounded border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm";
const btn = "rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500";
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 120 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

const isFresh = (iso: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 5 * 60000;

export async function AgentSection({ code, from, to }: { code: string; from: string; to: string }) {
  const [devices, jobs] = await Promise.all([listAgentDevices(), listAgentJobs()]);
  const live = devices.filter((d) => !d.revoked_at);
  return (
    <div className="space-y-4">
      <section className={box}>
        <h2 className="text-lg font-bold">Greenway Sage Agent</h2>
        <p className="mt-1 text-sm text-[var(--admin-text-muted)]">
          A small Windows app on your Sage 50 server (the Remote Desktop machine). It asks this back office every minute for batches you approved here,
          posts them into Sage through Sage&apos;s own SDK, and reports each entry back. Nothing posts until you approve a batch. Setup steps are in
          tools/sage-agent/README.md and in the Guide tab.
        </p>
        {code ? (
          <div className="mt-3 rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="font-bold">Pairing code. Copy it now; it is shown only once:</p>
            <code className="mt-1 block break-all select-all text-xs">{code}</code>
            <p className="mt-1 text-xs">In the agent: tray icon → Settings → paste into “Pairing code” → Save.</p>
          </div>
        ) : null}
        <div className="mt-3 space-y-2">
          {live.length === 0 ? <p className="text-sm">No agent paired yet.</p> : null}
          {live.map((d) => {
            const fresh = isFresh(d.last_seen_at);
            const st = d.last_status;
            return (
              <div key={d.id} className="flex flex-wrap items-center gap-3 rounded border border-[var(--admin-border)] p-2 text-sm">
                <span className={`h-2.5 w-2.5 rounded-full ${fresh && st?.ok ? "bg-emerald-500" : fresh ? "bg-amber-500" : "bg-red-500"}`} />
                <b>{d.label}</b>
                <span>last check-in {ago(d.last_seen_at)}</span>
                {d.last_version ? <span>v{d.last_version}</span> : null}
                {st ? <span>{st.ok ? `Sage OK${st.company ? ` · ${st.company}` : ""}` : `Sage: ${st.message ?? "not connected"}`}</span> : null}
                <form action={revokeAgentAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <button className="text-xs text-red-400 underline">Revoke</button>
                </form>
                {st && !st.ok && st.message ? <p className="w-full text-xs text-amber-300">How to fix: {agentFixHint(st.message)}</p> : null}
              </div>
            );
          })}
        </div>
        <form action={pairAgentAction} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-xs">
            Name
            <input name="label" defaultValue="Sage server" className={input} />
          </label>
          <button className={btn}>{live.length ? "Pair another / replace" : "Pair the agent"}</button>
        </form>
      </section>

      <section className={box}>
        <h2 className="text-lg font-bold">Approve a batch for the agent</h2>
        <p className="mt-1 text-sm text-[var(--admin-text-muted)]">
          The batch is the exact same file the download buttons make, so you can still import it by hand. Unbalanced or unreadable batches are refused
          before they are queued. Do not also import the same file by hand, or it posts twice.
        </p>
        <form action={queueAgentJobAction} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-xs">
            What
            <select name="source" className={input}>
              {AGENT_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-xs">
            From
            <input type="date" name="from" defaultValue={from} className={input} />
          </label>
          <label className="flex flex-col text-xs">
            To
            <input type="date" name="to" defaultValue={to} className={input} />
          </label>
          <label className="flex flex-col text-xs">
            Cash-move customer
            <input name="customer" defaultValue="TRANSFER" className={`${input} w-28`} />
          </label>
          <button className={btn}>Approve for Sage agent</button>
        </form>
      </section>

      <section className={box}>
        <h2 className="text-lg font-bold">Batches</h2>
        {jobs.length === 0 ? <p className="text-sm">None yet.</p> : null}
        <div className="mt-2 space-y-2">
          {jobs.map((j) => {
            const posted = j.results.filter((r) => r.ok).length;
            const errs = j.results.filter((r) => !r.ok);
            const color = j.status === "posted" ? "text-emerald-400" : j.status === "error" || j.status === "partial" ? "text-amber-400" : "";
            return (
              <div key={j.id} className="rounded border border-[var(--admin-border)] p-2 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <b>{j.label}</b>
                  <span className={color}>{j.status}</span>
                  <span>
                    {posted}/{j.entries} posted
                  </span>
                  <span className="text-xs text-[var(--admin-text-muted)]">
                    queued {ago(j.created_at)}
                    {j.attempts ? ` · ${j.attempts} attempt(s)` : ""}
                  </span>
                  <a href={`/admin/books/sage/agent-job?id=${j.id}`} className="text-xs underline">
                    CSV
                  </a>
                  {j.status === "error" || j.status === "partial" ? (
                    <form action={agentJobStatusAction}>
                      <input type="hidden" name="id" value={j.id} />
                      <input type="hidden" name="action" value="retry" />
                      <button className="text-xs underline">Retry (skips entries already posted)</button>
                    </form>
                  ) : null}
                  {j.status === "queued" || j.status === "error" || j.status === "partial" ? (
                    <form action={agentJobStatusAction}>
                      <input type="hidden" name="id" value={j.id} />
                      <input type="hidden" name="action" value="cancel" />
                      <button className="text-xs text-red-400 underline">Cancel</button>
                    </form>
                  ) : null}
                </div>
                {j.error && errs.length === 0 ? (
                  <p className="mt-1 text-xs text-amber-300">
                    {j.error}
                    <br />
                    How to fix: {agentFixHint(j.error)}
                  </p>
                ) : null}
                {errs.slice(0, 5).map((r) => (
                  <p key={r.i} className="mt-1 text-xs text-amber-300">
                    Entry #{r.i + 1}: {r.error}
                    <br />
                    How to fix: {agentFixHint(r.error ?? "")}
                  </p>
                ))}
                {errs.length > 5 ? <p className="text-xs">…and {errs.length - 5} more.</p> : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
