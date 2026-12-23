import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel, EmptyState } from "@/components/admin/ux";
import { StatCard } from "@/components/admin/StatCard";
import { Button, Badge } from "@/components/admin/ui";
import { recentSessions, sessionsInRange, sessionsNeedingWork } from "@/lib/registers/store";
import { resolveDrawerHistoryView } from "@/lib/compliance/catch-up-core";
import { pacificToday } from "@/lib/reports/timezone";
import { formatCents, overShortLabel } from "@/lib/registers/cash";
import { CLOSER_COUNT_HIDDEN_TEXT, closerCountVisible, countedCashMinor, loudFlags, cleanFlags } from "@/lib/registers/count-integrity-core";
import { backHref } from "@/lib/admin/back-link-core";

export const dynamic = "force-dynamic";

const BASE = "/admin/registers";

const STATUS_TONE: Record<string, "neutral" | "green" | "gold" | "orange" | "danger" | "outline"> = {
  open: "outline",
  closed: "gold",
  reconciled: "green",
  verified: "green",
};

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  closed: "Closed (blind)",
  reconciled: "Reconciled",
  verified: "Verified",
};

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone: "America/Los_Angeles",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default async function RegisterHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string; view?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const { back } = sp;
  await requirePermission("inventory.manage");

  if (!isSupabaseServiceConfigured) {
    return (
      <div className="space-y-6">
        <Breadcrumbs items={[{ label: "Sell" }, { label: "Register Activity", href: BASE }, { label: "Cash drawer reports" }]} />
        <AdminPageHeader title="Cash drawer reports" subtitle="Closed, reconciled, and verified drawer sessions." />
        <EmptyState title="Supabase not configured" description="Connect the service role key to view cash drawer history." />
      </div>
    );
  }

  // D-BACKLOG-1: any age. "Needs work" = every drawer still open or awaiting
  // reconcile; a From/To range reaches back to the first drawer ever.
  const view = resolveDrawerHistoryView(sp, pacificToday());
  const sessions =
    view.mode === "needs_work" ? await sessionsNeedingWork() : view.mode === "range" ? await sessionsInRange(view.from, view.to) : await recentSessions(80);
  const shownHint = view.mode === "needs_work" ? "All needing work, any age" : view.mode === "range" ? `${view.from} to ${view.to}` : "Most recent 80";
  const FIELD = "rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-2 py-1 text-sm text-[var(--admin-text)]";

  const reconciledCount = sessions.filter((s) => s.status === "reconciled" || s.status === "verified").length;
  const awaiting = sessions.filter((s) => s.status === "closed").length;
  const totalOverShort = sessions
    .filter((s) => s.over_short_minor != null)
    .reduce((acc, s) => acc + (s.over_short_minor ?? 0), 0);
  // Tips at close (migration 0134) — employee money, informational only.
  const tipSessions = sessions.filter((s) => s.tips_minor != null);
  const totalTips = tipSessions.reduce((acc, s) => acc + (s.tips_minor ?? 0), 0);

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Sell" }, { label: "Register Activity", href: BASE }, { label: "Cash drawer reports" }]} />
      <AdminPageHeader
        title="Cash drawer reports"
        subtitle="Closed, reconciled, and verified drawer sessions across all registers."
        action={
          <div className="flex flex-wrap gap-2">
            <Button href={`${BASE}/eod`} variant="neutral">
              End-of-day report
            </Button>
            <Button href={backHref(BASE, back)} variant="neutral">
              Back to Register Activity
            </Button>
          </div>
        }
        help={
          <HelpPanel id="registers-history" title="About cash drawer reports">
            <p>
              Every drawer session is recorded here once it has been counted out. Blind closes show as
              <strong> Closed</strong> until a manager reconciles them with the day&apos;s cash sales, which reveals the
              over/short variance. The shared manager till adds a next-morning <strong>Verify</strong> step.
            </p>
            <p className="mt-2">
              Over/short totals are informational. Investigate any single session that exceeds your store&apos;s
              tolerance, and review patterns by employee over time.
            </p>
            <p className="mt-2">
              <strong>Tips</strong> counted at close are the employee&apos;s money, recorded here for visibility
              only &mdash; they are counted separately from the drawer and never enter the expected-close or
              over/short math. A dash means tips weren&apos;t recorded for that session.
            </p>
          </HelpPanel>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Sessions shown" value={String(sessions.length)} hint={shownHint} accent="muted" />
        <StatCard label="Awaiting reconcile" value={String(awaiting)} hint="Blind-closed" accent={awaiting > 0 ? "orange" : "muted"} />
        <StatCard
          label="Net over / short"
          value={overShortLabel(totalOverShort)}
          hint={`${reconciledCount} reconciled`}
          accent={totalOverShort === 0 ? "green" : totalOverShort > 0 ? "gold" : "orange"}
        />
        <StatCard
          label="Tips at close"
          value={formatCents(totalTips)}
          hint={
            tipSessions.length > 0
              ? `${tipSessions.length} session${tipSessions.length === 1 ? "" : "s"} recorded tips`
              : "None recorded in these sessions"
          }
          accent={totalTips > 0 ? "gold" : "muted"}
        />
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2" data-testid="drawer-history-filter">
        {back ? <input type="hidden" name="back" value={back} /> : null}
        <label className="text-xs text-white/60">
          From
          <input type="date" name="from" defaultValue={view.from ?? ""} className={`${FIELD} mt-1 block`} />
        </label>
        <label className="text-xs text-white/60">
          To
          <input type="date" name="to" defaultValue={view.to ?? ""} className={`${FIELD} mt-1 block`} />
        </label>
        <Button type="submit" variant="neutral" size="sm">Show these days</Button>
        <Button href={`${BASE}/history?view=needs_work`} variant={view.mode === "needs_work" ? "primary" : "neutral"} size="sm">
          Everything still needing work (any age)
        </Button>
        <Button href={`${BASE}/history`} variant="neutral" size="sm">Most recent</Button>
      </form>
      {view.error ? <p className="text-sm text-orange-300">{view.error}</p> : null}
      {view.mode === "needs_work" && sessions.length > 0 ? (
        <p className="text-sm text-white/70">
          Open a drawer&apos;s Till summary, or go to Register Activity: every closed drawer below, however old, is in its Needs
          attention list for the second count and the reconcile.
        </p>
      ) : null}

      {sessions.length === 0 ? (
        <EmptyState
          title="No drawer sessions yet"
          description="Once employees count in and close drawers, the history will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)]">
          <table className="w-full min-w-[1000px] text-sm">
            <thead>
              <tr className="border-b border-[var(--admin-border)] text-left text-xs uppercase tracking-wide text-white/40">
                <th className="px-4 py-3 font-medium">Register</th>
                <th className="px-4 py-3 font-medium">Business day</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Opening</th>
                <th className="px-4 py-3 text-right font-medium">Counted close</th>
                <th className="px-4 py-3 text-right font-medium">Expected</th>
                <th className="px-4 py-3 text-right font-medium">Over / short</th>
                <th className="px-4 py-3 text-right font-medium">Tips</th>
                <th className="px-4 py-3 font-medium">Closed</th>
                <th className="px-4 py-3 font-medium">Record</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} className="border-b border-[var(--admin-border)]/50 last:border-0">
                  <td className="px-4 py-3 font-medium text-white">{s.register_name}</td>
                  <td className="px-4 py-3 text-white/70">{s.business_day}</td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONE[s.status] ?? "neutral"}>{STATUS_LABEL[s.status] ?? s.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-white/70">
                    {s.opening_count_minor != null ? formatCents(s.opening_count_minor) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-white/70">
                    {/* D180: hidden until the second count; then the count the drawer was reconciled on. */}
                    {!closerCountVisible(s) ? (
                      <span className="text-xs italic text-white/40">{CLOSER_COUNT_HIDDEN_TEXT}</span>
                    ) : countedCashMinor(s) != null ? (
                      formatCents(countedCashMinor(s) as number)
                    ) : (
                      "—"
                    )}
                    {loudFlags(cleanFlags(s.second_count_flags)).length > 0 ? (
                      <span className="ml-1 rounded bg-red-600/80 px-1 text-[0.6rem] font-bold uppercase text-white" title="Second count warning: open the record">
                        Check
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-white/50">
                    {s.expected_close_minor != null ? formatCents(s.expected_close_minor) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {s.over_short_minor != null ? (
                      <span
                        className={
                          s.over_short_minor === 0
                            ? "text-[var(--admin-green)]"
                            : s.over_short_minor > 0
                              ? "text-[var(--admin-gold)]"
                              : "text-orange-400"
                        }
                      >
                        {overShortLabel(s.over_short_minor)}
                      </span>
                    ) : (
                      <span className="text-white/30">hidden</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-white/70">
                    {s.tips_minor != null ? formatCents(s.tips_minor) : "\u2014"}
                  </td>
                  <td className="px-4 py-3 text-white/50">{fmtTime(s.closed_at)}</td>
                  <td className="px-4 py-3">
                    <a
                      href={`${BASE}/history/${s.id}`}
                      className="text-xs font-semibold text-[var(--admin-accent)] underline-offset-2 hover:underline"
                    >
                      Till summary
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
