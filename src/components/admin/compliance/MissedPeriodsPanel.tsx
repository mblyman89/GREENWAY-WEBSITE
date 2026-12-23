/**
 * D-BACKLOG-1 — "clearing old compliance issues like old dor sales tax payment
 * being done." Every PAST period of every calendar task nobody signed off,
 * since the first day of sales (or the owner's "Show from" day). Tick the
 * ones that were really done and press once, or sign off a whole task's list.
 * Server component: the forms post to the owner-only calendar actions.
 */
import { Badge, Button, Card } from "@/components/admin/ui";
import { formatPlainDate } from "@/lib/compliance/compliance-calendar-core";
import { groupMissed, type MissedPeriod } from "@/lib/compliance/catch-up-core";
import { markMissedDoneAction } from "@/app/admin/compliance/calendar/actions";

const INPUT = "rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-2 py-1 text-sm text-[var(--admin-text)]";

export default function MissedPeriodsPanel({ start, missed }: { start: string; missed: readonly MissedPeriod[] }) {
  const groups = groupMissed(missed);
  return (
    <div data-testid="missed-periods"><Card className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--admin-text)]">Missed earlier periods ({missed.length})</h2>
          <p className="mt-1 max-w-3xl text-sm text-[var(--admin-text-muted)]">
            Every past month, week or year since {start} that was never ticked done. Once the real filing or payment
            is made (or was already made), tick it here. Each sign-off is logged with your name and the time.
          </p>
        </div>
        <form method="get" className="flex items-end gap-2">
          <label className="text-xs text-[var(--admin-text-muted)]">
            Show from
            <input type="date" name="since" defaultValue={start} className={`${INPUT} mt-1 block`} />
          </label>
          <Button type="submit" variant="neutral" size="sm">Show</Button>
        </form>
      </div>
      {groups.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--admin-accent)]">Nothing missed since {start}.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {groups.map((g) => (
            <div key={g.task.id} className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--admin-text)]">
                  {g.task.label} <Badge tone="danger">{g.periods.length} missed</Badge>
                </h3>
                <form action={markMissedDoneAction}>
                  <input type="hidden" name="since" value={start} />
                  {g.periods.map((p) => (
                    <input key={p.period.periodKey} type="hidden" name="pair" value={`${g.task.id}|${p.period.periodKey}`} />
                  ))}
                  <Button type="submit" variant="neutral" size="sm">Mark all {g.periods.length} done</Button>
                </form>
              </div>
              <form action={markMissedDoneAction} className="mt-2">
                <input type="hidden" name="since" value={start} />
                <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                  {g.periods.map((p) => (
                    <li key={p.period.periodKey}>
                      <label className="flex items-start gap-2 text-sm text-[var(--admin-text)]">
                        <input type="checkbox" name="pair" value={`${g.task.id}|${p.period.periodKey}`} className="mt-1" />
                        <span>
                          {p.period.periodLabel}
                          <span className="block text-xs text-[var(--admin-text-faint)]">
                            Due {formatPlainDate(p.period.dueDate)}
                            {p.daysLate > 0 ? ` · ${p.daysLate} days late` : ""}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <Button type="submit" variant="save" size="sm" className="mt-2">Mark ticked done</Button>
              </form>
            </div>
          ))}
        </div>
      )}
    </Card></div>
  );
}
