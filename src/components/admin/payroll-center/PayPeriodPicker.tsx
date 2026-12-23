/**
 * D-LIST-2 S3 — readable pay-period picker (server component, zero JS).
 *
 * Replaces the long "<select>" of "2026-11-15 → 2026-11-28 · paid … · planned"
 * strings. Shows: ← Previous | This period | Next →, a strip of nearby period
 * cards (range in words, pay date, status, CURRENT highlighted), and every
 * loaded period grouped by year behind a disclosure.
 */
import Link from "next/link";
import {
  groupByYear,
  nearbyPeriods,
  neighborPeriods,
  payLabel,
  periodWhen,
  rangeLabel,
  type PickerPeriod,
} from "@/lib/payroll/period-picker-core";

const STATUS_TONE: Record<string, string> = {
  planned: "text-[var(--admin-gold)]",
  approved: "text-[var(--admin-accent)]",
  locked: "text-[var(--admin-text-muted)]",
};

export function PayPeriodPicker({
  periods,
  chosenId,
  today,
  hrefFor,
  extra,
}: {
  periods: readonly PickerPeriod[];
  chosenId: string;
  today: string;
  /** Build the link for a period id (keeps the page's own params). */
  hrefFor: (periodId: string) => string;
  /** Right-side extras (status badge, workweek note, cross-links). */
  extra?: React.ReactNode;
}) {
  const { prev, next } = neighborPeriods(periods, chosenId);
  const current = periods.find((p) => periodWhen(p, today) === "current") ?? null;
  const chosen = periods.find((p) => p.id === chosenId) ?? null;
  const strip = nearbyPeriods(periods, chosenId, 3, 2);
  const years = groupByYear(periods);
  const btn =
    "rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--admin-accent)]";

  return (
    <div className="space-y-3 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4" data-testid="period-picker">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">Pay period</span>
        {chosen ? (
          <span className="text-base font-bold text-[var(--admin-text)]" data-testid="period-picker-current">
            {rangeLabel(chosen.start_date, chosen.end_date)}
          </span>
        ) : null}
        {chosen ? <span className="text-xs text-[var(--admin-text-muted)]">· {payLabel(chosen.pay_date)}</span> : null}
        {chosen && periodWhen(chosen, today) === "current" ? (
          <span className="rounded-full bg-[var(--admin-accent)] px-2 py-0.5 text-[0.65rem] font-bold uppercase text-black">Current</span>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {prev ? (
            <Link href={hrefFor(prev.id)} className={btn} aria-label="Previous pay period">
              ← Previous
            </Link>
          ) : null}
          {current && current.id !== chosenId ? (
            <Link href={hrefFor(current.id)} className={`${btn} text-[var(--admin-accent)]`}>
              Current period
            </Link>
          ) : null}
          {next ? (
            <Link href={hrefFor(next.id)} className={btn} aria-label="Next pay period">
              Next →
            </Link>
          ) : null}
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6" role="list" aria-label="Nearby pay periods">
        {strip.map((p) => {
          const when = periodWhen(p, today);
          const sel = p.id === chosenId;
          return (
            <Link
              key={p.id}
              role="listitem"
              href={hrefFor(p.id)}
              aria-current={sel ? "page" : undefined}
              className={`rounded-lg border p-2.5 text-left transition hover:border-[var(--admin-accent)] ${
                sel
                  ? "border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] ring-1 ring-[var(--admin-accent)]/40"
                  : when === "current"
                    ? "border-[var(--admin-accent)]/50 bg-[var(--admin-surface-2)]"
                    : "border-[var(--admin-border)] bg-[var(--admin-surface-2)]"
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[0.6rem] font-bold uppercase tracking-wide">
                <span className={when === "current" ? "text-[var(--admin-accent)]" : "text-[var(--admin-text-muted)]"}>
                  {when === "current" ? "Current" : when === "past" ? "Past" : "Upcoming"}
                </span>
                <span className={STATUS_TONE[p.status] ?? "text-[var(--admin-text-muted)]"}>{p.status}</span>
              </div>
              <div className="mt-1 text-sm font-semibold leading-tight text-[var(--admin-text)]">{rangeLabel(p.start_date, p.end_date)}</div>
              <div className="mt-0.5 text-[0.7rem] text-[var(--admin-text-muted)]">{payLabel(p.pay_date)}</div>
            </Link>
          );
        })}
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer select-none font-semibold text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]">
          All pay periods ({periods.length})
        </summary>
        <div className="mt-2 max-h-80 space-y-3 overflow-y-auto pr-1">
          {years.map((y) => (
            <div key={y.year}>
              <div className="mb-1 font-bold text-[var(--admin-text)]">{y.year}</div>
              <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {y.periods.map((p) => {
                  const when = periodWhen(p, today);
                  return (
                    <Link
                      key={p.id}
                      href={hrefFor(p.id)}
                      aria-current={p.id === chosenId ? "page" : undefined}
                      className={`flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-[var(--admin-surface-hover)] ${
                        p.id === chosenId ? "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]" : ""
                      }`}
                    >
                      <span>
                        {rangeLabel(p.start_date, p.end_date)}
                        {when === "current" ? <strong className="ml-1 text-[var(--admin-accent)]">· current</strong> : null}
                      </span>
                      <span className={STATUS_TONE[p.status] ?? ""}>{p.status}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </details>

      {extra ? <div className="flex flex-wrap items-center gap-2 border-t border-[var(--admin-border)] pt-3 text-xs">{extra}</div> : null}
    </div>
  );
}
