/**
 * /admin/books/periods   (BK7, bible G-01 / G-02)
 *
 * Month close and reopen per set of books, and the reversal door. Owner-only.
 */

import { pacificToday } from "@/lib/reports/timezone";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { listPeriods } from "@/lib/accounting/period-service";
import { closePeriodAction, lockPeriodAction, reopenPeriodAction, reverseJournalAction } from "./actions";
import { PageTabs } from "@/components/admin/ui/PageTabs";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";

export const dynamic = "force-dynamic";

const ENTITIES = ["greenway", "atm", "landholding", "personal"] as const;
const input = "rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-bold text-white hover:bg-white/10";

export default async function PeriodsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; ok?: string; error?: string; tab?: string; books?: string; early?: string }>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  const year = Number(sp.year) >= 2026 ? Number(sp.year) : Number(pacificToday().slice(0, 4));
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const res = await listPeriods(year);
  // books-overhaul: one set of books at a time (48 rows -> 12). "all" keeps the old view.
  const books = (ENTITIES as readonly string[]).includes(sp.books ?? "") ? (sp.books as string) : sp.books === "all" ? "all" : "greenway";
  const bookRows = res.ok ? res.rows.filter((r) => books === "all" || r.entityCode === books) : [];
  // books-overhaul: months before the 2026-11-01 cut-over that are open and empty are folded away
  // (one click shows them; nothing is hidden that needs action).
  const showEarly = sp.early === "1";
  const isQuietEarly = (r: (typeof bookRows)[number]) => r.startDate < "2026-11-01" && r.drafts === 0 && r.status === "open";
  const earlyCount = bookRows.filter(isQuietEarly).length;
  const rows = showEarly ? bookRows : bookRows.filter((r) => !isQuietEarly(r));
  const waiting = rows.reduce((n, r) => n + (r.drafts > 0 ? 1 : 0), 0);
  const tabs: TabSpec[] = [
    { key: "months", label: "Months", count: waiting || undefined, attention: waiting > 0 },
    { key: "reverse", label: "Reverse an entry" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "months");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Periods &amp; reversals</h1>
        <p className="mt-1 text-xs text-white/60">
          Close a month once its drafts are posted and the bank is reconciled. A closed month accepts nothing new. To fix a
          posted entry, reverse it below: the system writes a mirror-image draft you then post. Nothing is ever deleted.
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-red-500/30 bg-red-500/[0.06] px-4 py-2 text-xs font-bold text-red-200">{sp.error}</div> : null}

      <PageTabs base="/admin/books/periods" tabs={tabs} active={tab} keep={sp} allow={["year", "books", "early"]} ariaLabel="Periods views" />

      {tab === "reverse" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <h2 className="text-sm font-black text-white">Reverse a posted entry</h2>
        <form action={reverseJournalAction} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="year" value={year} />
          <label className="text-xs text-white/60">Books
            <select name="entity" className={`${input} ml-1`} defaultValue="greenway">
              {ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
          <label className="text-xs text-white/60">Journal #<input name="journal_no" type="number" min={1} required className={`${input} ml-1 w-24`} /></label>
          <label className="text-xs text-white/60">Date (optional)<input name="date" type="date" className={`${input} ml-1`} /></label>
          <label className="text-xs text-white/60">Reason<input name="reason" required minLength={3} className={`${input} ml-1 w-72`} /></label>
          <button className={btn}>Create reversing draft</button>
        </form>
      </section>
      ) : null}

      {tab === "months" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-black text-white">Months in {year}</h2>
          <a className="text-xs text-white/50 underline" href={`?year=${year - 1}&books=${books}`}>{year - 1}</a>
          <a className="text-xs text-white/50 underline" href={`?year=${year + 1}&books=${books}`}>{year + 1}</a>
          <span className="ml-auto flex flex-wrap gap-1.5">
            {[...ENTITIES, "all"].map((e) => (
              <a
                key={e}
                href={`?year=${year}&books=${e}`}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${e === books ? "border-[var(--admin-accent)]/50 bg-[var(--admin-accent)]/15 text-white" : "border-white/10 text-white/55 hover:text-white"}`}
              >
                {e === "all" ? "All books" : e}
              </a>
            ))}
          </span>
        </div>
        {!res.ok ? (
          <p className="mt-3 text-xs text-red-200">The periods could not be read: {res.message}</p>
        ) : (
          <table className="mt-3 w-full text-xs">
            <thead className="text-left text-white/50">
              <tr><th className="py-1">Books</th><th>Month</th><th>Status</th><th>Drafts waiting</th><th>Action</th></tr>
            </thead>
            <tbody>
              {rows
                .slice()
                .sort((a, b) => a.entityCode.localeCompare(b.entityCode) || a.periodNo - b.periodNo)
                .map((p) => (
                  <tr key={p.id} className="border-t border-white/5 text-white/80">
                    <td className="py-1">{p.entityCode}</td>
                    <td>{p.startDate.slice(0, 7)}</td>
                    <td>{p.status}{p.closeNote ? ` — ${p.closeNote}` : ""}</td>
                    <td>{p.drafts}</td>
                    <td>
                      {p.status === "open" ? (
                        <form action={closePeriodAction} className="flex gap-1">
                          <input type="hidden" name="period_id" value={p.id} />
                          <input type="hidden" name="year" value={year} />
                          <input name="note" placeholder="note (optional)" className={`${input} w-40`} />
                          <button className={btn} disabled={p.drafts > 0} title={p.drafts > 0 ? "Post or discard the drafts first, on the Drafts page" : ""}>Close</button>
                        </form>
                      ) : p.status === "closed" ? (
                        <div className="flex flex-col gap-1">
                        <form action={reopenPeriodAction} className="flex gap-1">
                          <input type="hidden" name="period_id" value={p.id} />
                          <input type="hidden" name="year" value={year} />
                          <input name="reason" required minLength={3} placeholder="reason to reopen" className={`${input} w-40`} />
                          <button className={btn}>Reopen</button>
                        </form>
                        <form action={lockPeriodAction} className="flex gap-1">
                          <input type="hidden" name="period_id" value={p.id} />
                          <input type="hidden" name="year" value={year} />
                          <input name="filed" required minLength={3} placeholder="return filed, e.g. 2027 Form 1120-S" className={`${input} w-52`} />
                          <input name="confirm" required placeholder="type LOCK" className={`${input} w-24`} />
                          <button className={btn} title="Only after the tax return is filed. A locked month can never be reopened.">Lock for good</button>
                        </form>
                        </div>
                      ) : (
                        <span className="text-white/40">locked</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
        {earlyCount > 0 || showEarly ? (
          <p className="mt-3 text-xs text-white/45">
            {showEarly ? "Showing every month." : `${earlyCount} open, empty month${earlyCount === 1 ? "" : "s"} before the 2026-11-01 cut-over folded away.`}{" "}
            <a className="text-[var(--admin-accent)] underline" href={`?year=${year}&books=${books}${showEarly ? "" : "&early=1"}`}>
              {showEarly ? "Fold them again" : "Show them"}
            </a>
          </p>
        ) : null}
      </section>
      ) : null}
    </div>
  );
}
