/**
 * ReportFrame — the ONE chrome every books report shares (bible 16 §16.6).
 *
 * QuickBooks/Sage report layout, for a novice reader:
 *   1. a breadcrumb back to Reports,
 *   2. the shared period bar (QBO preset names + custom dates),
 *   3. a centred report heading: company, report name, period,
 *   4. the report body,
 *   5. Print / Download CSV.
 * Server component except the tiny print button. Print CSS hides the chrome.
 */
import Link from "next/link";

import {
  PERIOD_PRESETS,
  PRESET_LABEL,
  REPORT_COMPANY_NAME,
  REPORT_ENTITIES,
  REPORT_ENTITY_LABEL,
  type ReportEntity,
  type ReportPeriod,
} from "@/lib/accounting/reports/report-period-core";
import { PrintButton } from "./PrintButton";

export function ReportFrame({
  title,
  subtitle,
  period,
  basePath,
  extraParams,
  csvHref,
  controls,
  asOfOnly,
  company,
  entitySwitch,
  children,
}: {
  title: string;
  /** One plain sentence: the question this report answers. */
  subtitle: string;
  period: ReportPeriod;
  /** e.g. /admin/books/reports/pl-by-month */
  basePath: string;
  /** Params to keep when the period changes (e.g. compare mode). */
  extraParams?: Record<string, string>;
  csvHref?: string;
  /** Optional extra toolbar (e.g. comparison picker). */
  controls?: React.ReactNode;
  /**
   * "As of" reports (A/P aging, unpaid bills): one date, no period pills.
   * The page reads `sp.to` as the as-of date.
   */
  asOfOnly?: boolean;
  /** Company line in the heading (ATM-R1). Defaults to the store. */
  company?: string;
  /** ATM-R1: show the "Greenway store | ATM business" switch for this entity. */
  entitySwitch?: ReportEntity;
  children: React.ReactNode;
}) {
  const keep = extraParams ?? {};
  const presetHref = (p: string) => `${basePath}?${new URLSearchParams({ ...keep, period: p }).toString()}`;

  return (
    <div className="space-y-4 report-frame">
      <nav className="text-xs text-white/50 print:hidden" aria-label="Breadcrumb">
        <Link href="/admin/books/reports" className="hover:text-white hover:underline">
          Reports
        </Link>
        <span className="px-1.5">›</span>
        <span className="text-white/75">{title}</span>
      </nav>

      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-3 print:hidden">
        {asOfOnly ? (
          <form method="get" action={basePath} className="flex flex-wrap items-center gap-2 text-xs text-white/55">
            {Object.entries(keep).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <span className="mr-1 font-medium uppercase tracking-wide text-white/45">As of</span>
            <input type="hidden" name="period" value="custom" />
            <input type="date" name="to" defaultValue={period.to} aria-label="As of" className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
            <button type="submit" className="rounded-md border border-white/20 px-2.5 py-1 text-white/80 hover:bg-white/5">
              Apply
            </button>
            <Link href={basePath} className="rounded-full border border-white/15 px-3 py-1 text-white/60 hover:text-white">
              Today
            </Link>
          </form>
        ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">Report period</span>
          {PERIOD_PRESETS.filter((p) => p !== "custom").map((p) => (
            <Link
              key={p}
              href={presetHref(p)}
              className={
                "rounded-full border px-3 py-1 text-xs " +
                (period.preset === p
                  ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white"
                  : "border-white/15 text-white/60 hover:text-white")
              }
            >
              {PRESET_LABEL[p]}
            </Link>
          ))}
          <form method="get" action={basePath} className="ml-auto flex items-center gap-2 text-xs text-white/55">
            {Object.entries(keep).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <input type="hidden" name="period" value="custom" />
            <input type="date" name="from" defaultValue={period.from} aria-label="From" className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
            <span>to</span>
            <input type="date" name="to" defaultValue={period.to} aria-label="To" className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
            <button type="submit" className="rounded-md border border-white/20 px-2.5 py-1 text-white/80 hover:bg-white/5">
              Apply
            </button>
          </form>
        </div>
        )}
        {entitySwitch ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs">
            <span className="mr-1 font-medium uppercase tracking-wide text-white/45">Books</span>
            {REPORT_ENTITIES.map((e) => {
              const p: Record<string, string> = { ...keep, period: "custom", from: period.from, to: period.to };
              if (e === "greenway") delete p.entity;
              else p.entity = e;
              return (
                <Link
                  key={e}
                  href={`${basePath}?${new URLSearchParams(p).toString()}`}
                  className={
                    "rounded-full border px-3 py-1 " +
                    (entitySwitch === e ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")
                  }
                >
                  {REPORT_ENTITY_LABEL[e]}
                </Link>
              );
            })}
          </div>
        ) : null}
        {controls ? <div className="mt-3 border-t border-white/10 pt-3">{controls}</div> : null}
      </section>

      <div className="flex items-center justify-end gap-2 print:hidden">
        {csvHref ? (
          <a href={csvHref} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:bg-white/5">
            Download CSV
          </a>
        ) : null}
        <PrintButton />
      </div>

      <article className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 print:border-0 print:bg-white print:p-0 print:text-black">
        <header className="mb-5 text-center">
          <p className="text-xs uppercase tracking-[0.18em] text-white/50 print:text-black/60">{company ?? (entitySwitch ? REPORT_COMPANY_NAME[entitySwitch] : "Greenway Marijuana")}</p>
          <h1 className="mt-1 text-xl font-semibold text-white print:text-black">{title}</h1>
          <p className="text-sm text-white/70 print:text-black/70">{asOfOnly ? `As of ${formatAsOf(period.to)}` : period.label}</p>
          <p className="mt-1 text-xs text-white/45 print:hidden">{subtitle}</p>
        </header>
        {children}
      </article>
    </div>
  );
}

function formatAsOf(d: string): string {
  const m = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${m[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
}

/** A calm notice that the report does not tie or is incomplete (anti-drift 16.9). */
export function ReportProblems({ problems }: { problems: readonly string[] }) {
  if (problems.length === 0) return null;
  return (
    <div className="mb-4 rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-4 text-sm text-white/85">
      <p className="font-semibold text-white">This report is not finished — check these first:</p>
      <ul className="mt-1 list-disc pl-5">
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}
