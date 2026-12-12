/**
 * src/app/admin/books/reports/page.tsx   (P4 — bible 16 §16.6)
 *
 * THE REPORTS CENTER. One page that lists every standard books report, grouped
 * the way QuickBooks Online groups them, with one shared period picker at the
 * top (Sage/QBO "Report period"). Picking a period carries it into every
 * report that takes dates. Reports that are not built yet are shown greyed
 * with the slice that builds them — never as a link to nothing.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import {
  PERIOD_PRESETS,
  PRESET_LABEL,
  resolvePeriod,
  withPeriod,
} from "@/lib/accounting/reports/report-period-core";
import { catalogCounts, searchCatalog } from "@/lib/accounting/reports/report-catalog";

export const dynamic = "force-dynamic";

export default async function BooksReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), sp);
  const q = (sp.q ?? "").slice(0, 60);
  const groups = searchCatalog(q);
  const counts = catalogCounts();

  const presetHref = (p: string) => {
    const u = new URLSearchParams({ period: p });
    if (q) u.set("q", q);
    return `/admin/books/reports?${u.toString()}`;
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Reports</h1>
          <p className="text-sm text-white/55">
            Every standard report for the books, in one place. {counts.ready} ready, {counts.planned} on the way.
          </p>
        </div>
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="period" value={period.preset} />
          {period.preset === "custom" && (
            <>
              <input type="hidden" name="from" value={period.from} />
              <input type="hidden" name="to" value={period.to} />
            </>
          )}
          <input
            name="q"
            defaultValue={q}
            placeholder="Find a report…"
            aria-label="Find a report"
            className="w-56 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-sm text-white placeholder:text-white/35"
          />
          <button type="submit" className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:bg-white/5">
            Search
          </button>
        </form>
      </header>

      {/* Shared period toolbar */}
      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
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
          <form method="get" className="ml-auto flex items-center gap-2 text-xs text-white/55">
            <input type="hidden" name="period" value="custom" />
            {q && <input type="hidden" name="q" value={q} />}
            <input type="date" name="from" defaultValue={period.from} aria-label="From" className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
            <span>to</span>
            <input type="date" name="to" defaultValue={period.to} aria-label="To" className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
            <button type="submit" className="rounded-md border border-white/20 px-2.5 py-1 text-white/80 hover:bg-white/5">
              Apply
            </button>
          </form>
        </div>
        <p className="mt-2 text-sm text-white/80">
          Showing <strong>{period.label}</strong>
          <span className="text-white/45"> · reports that take dates open on this period</span>
        </p>
      </section>

      {groups.length === 0 && (
        <p className="rounded-xl border border-white/10 p-6 text-sm text-white/55">
          No report matches &ldquo;{q}&rdquo;. <Link href="/admin/books/reports" className="underline">Show all</Link>
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => (
          <section key={g.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <h2 className="text-sm font-semibold text-white">{g.title}</h2>
            <p className="mb-3 text-xs text-white/45">{g.blurb}</p>
            <ul className="space-y-1">
              {g.reports.map((r) => (
                <li key={r.id}>
                  {r.status === "ready" && r.href ? (
                    <Link
                      href={r.usesPeriod ? withPeriod(r.href, period) : r.href}
                      className="group block rounded-lg px-2 py-1.5 hover:bg-white/5"
                    >
                      <span className="text-sm text-[var(--admin-gold)] group-hover:underline">{r.title}</span>
                      <span className="block text-xs text-white/45">{r.question}</span>
                    </Link>
                  ) : (
                    <div className="rounded-lg px-2 py-1.5" aria-disabled="true">
                      <span className="text-sm text-white/40">{r.title}</span>
                      <span className="ml-2 rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-white/40">
                        {r.status === "later" ? `Starts ${r.when?.replace("after ", "")}` : "Coming soon"}
                      </span>
                      <span className="block text-xs text-white/30">{r.question}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
