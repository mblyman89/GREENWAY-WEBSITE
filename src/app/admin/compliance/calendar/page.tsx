import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { StatCard } from "@/components/admin/StatCard";
import { Badge, Button, Card } from "@/components/admin/ui";
import {
  getCalendarEntries,
  getMissedCalendarPeriods,
  todayPacific,
} from "@/lib/compliance/compliance-calendar-store";
import {
  formatPlainDate,
  overdueCount,
  type CalendarEntry,
} from "@/lib/compliance/compliance-calendar-core";
import { setPeriodDoneAction } from "./actions";
import SendRemindersNowPanel from "@/components/admin/compliance/SendRemindersNowPanel";
import MissedPeriodsPanel from "@/components/admin/compliance/MissedPeriodsPanel";

export const dynamic = "force-dynamic";

/**
 * Compliance calendar (S-18) — the recurring licensing obligations with due
 * dates and a logged done-check per period. This page (plus the dashboard
 * nag) is part of the WAC 314-55-509 mitigation story: the store demonstrably
 * TRACKS its reporting and operational duties.
 */

function statusBadge(entry: CalendarEntry) {
  if (entry.status === "done") return <Badge tone="green">Done</Badge>;
  if (entry.status === "overdue") return <Badge tone="danger">Overdue</Badge>;
  // S-12d: set on the CCRS page (first day of sales / dismiss with a reason)
  if (entry.status === "before_start") return <Badge tone="neutral">Before go-live</Badge>;
  if (entry.status === "dismissed") return <Badge tone="neutral">Dismissed</Badge>;
  if (entry.daysUntilDue <= 3) return <Badge tone="orange">Due in {entry.daysUntilDue}d</Badge>;
  return <Badge tone="neutral">Due in {entry.daysUntilDue}d</Badge>;
}

export default async function ComplianceCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; since?: string }>;
}) {
  // books-23: OWNER ONLY. Was settings.manage (owner + admin). Michael, verbatim:
  // "I want it to be for me alone too, the employees should not be harassed by
  // the system for my not making a payment or filing a report etc. I'll keep
  // that burden for myself."
  await requirePermission("compliance.calendar");
  const sp = await searchParams;
  // D-BACKLOG-1: every missed past period, not only the current one.
  const [entries, backlog] = await Promise.all([getCalendarEntries(), getMissedCalendarPeriods(sp.since)]);
  const today = todayPacific();
  const overdue = overdueCount(entries);
  const dueSoon = entries.filter((e) => e.status === "due" && e.daysUntilDue <= 3).length;

  return (
    <div>
      <AdminPageHeader
        title="Compliance calendar"
        subtitle="Recurring licensing obligations — due dates, logged sign-offs, dashboard nags."
        breadcrumbs={
          <Breadcrumbs
            items={[{ label: "Compliance", href: "/admin/compliance/health" }, { label: "Calendar" }]}
          />
        }
        help={
          <HelpPanel
            id="compliance-calendar"
            title="How the calendar works"
            steps={[
              "Each obligation shows its CURRENT pending period and due date (store Pacific time).",
              "The link on each card opens the screen where that work is done or its figures are prepared.",
              "When you finish the real-world task, tick it done — who and when is logged for audit.",
              "Anything past due turns red here AND on the admin dashboard until it's ticked.",
              "Periods roll automatically: a new month/week/year re-opens the task by itself.",
              "Missed earlier periods (bottom of the page) lists every older month/week/year never ticked, so old DOR or LIQ-1295 returns can still be signed off.",
            ]}
          />
        }
      />

      <div className="space-y-6 px-5 py-6 sm:px-8">
        {sp.saved ? (
          <div className="rounded-[var(--admin-radius-sm)] border border-emerald-300/40 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">
            {Number(sp.saved) > 1 ? `Saved ${sp.saved} sign-offs.` : "Saved."}
          </div>
        ) : null}
        {sp.error ? (
          <div className="rounded-[var(--admin-radius-sm)] border border-red-400/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
            {sp.error}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-4">
          <StatCard label="Today (store time)" value={formatPlainDate(today)} accent="muted" />
          <StatCard label="Overdue" value={String(overdue)} accent={overdue > 0 ? "orange" : "green"} />
          <StatCard label="Due within 3 days" value={String(dueSoon)} accent={dueSoon > 0 ? "gold" : "muted"} />
          <StatCard label="Missed earlier" value={String(backlog.missed.length)} accent={backlog.missed.length > 0 ? "orange" : "green"} />
        </div>

        {/* books-90: the reminder engine, made pressable. Sits above the task
            list because it acts on ALL of them plus the books' large-entry
            check, rather than belonging to any one obligation. */}
        <Card className="p-5">
          <h2 className="text-sm font-bold text-[var(--admin-text)]">Reminder emails</h2>
          <p className="mt-1 mb-3 max-w-3xl text-sm text-[var(--admin-muted)]">
            Every morning the system checks these obligations, the register exception
            queue, wage-order deadlines, and any large entries waiting for your approval
            in the books — then emails you about anything that needs you. Press this to
            run the same check right now.
          </p>
          <SendRemindersNowPanel />
        </Card>

        <div className="space-y-4">
          {entries.map((entry) => (
            <Card key={entry.task.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-[var(--admin-text)]">{entry.task.label}</h2>
                    {statusBadge(entry)}
                    <Badge tone="neutral">{entry.task.cadence}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-[var(--admin-text-muted)]">{entry.task.description}</p>
                  <p className="mt-1 text-xs text-[var(--admin-text-faint)]">
                    {entry.task.authority} · Period: {entry.period.periodLabel} · Due{" "}
                    {formatPlainDate(entry.period.dueDate)}
                    {entry.done
                      ? ` · Signed off ${new Date(entry.done.doneAt).toLocaleString()}${entry.done.byEmail ? ` by ${entry.done.byEmail}` : ""}`
                      : ""}
                    {entry.status === "dismissed" && entry.waiver
                      ? ` · Dismissed on the CCRS page${entry.waiver.waivedByEmail ? ` by ${entry.waiver.waivedByEmail}` : ""}: "${entry.waiver.reason}"`
                      : ""}
                    {entry.status === "before_start" ? " · This period ended before the system went live (first day of sales, set on the CCRS page)" : ""}
                  </p>
                </div>
                <Link
                  href={entry.task.href}
                  className="self-center text-sm font-semibold text-[var(--admin-accent)] underline underline-offset-2"
                >
                  {entry.task.hrefLabel}
                </Link>
                <form action={setPeriodDoneAction}>
                  <input type="hidden" name="task_id" value={entry.task.id} />
                  <input type="hidden" name="period_key" value={entry.period.periodKey} />
                  <input type="hidden" name="done" value={entry.status === "done" ? "0" : "1"} />
                  {sp.since ? <input type="hidden" name="since" value={sp.since} /> : null}
                  <Button
                    type="submit"
                    variant={entry.status === "done" ? "neutral" : "save"}
                    size="sm"
                  >
                    {entry.status === "done" ? "Undo sign-off" : "Mark done"}
                  </Button>
                </form>
              </div>
            </Card>
          ))}
        </div>

        <MissedPeriodsPanel start={backlog.start} missed={backlog.missed} />
      </div>
    </div>
  );
}
