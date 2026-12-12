/**
 * /admin/books/periods   (BK7, bible G-01 / G-02)
 *
 * Month close and reopen per set of books, and the reversal door. Owner-only.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { listPeriods } from "@/lib/accounting/period-service";
import { closePeriodAction, reopenPeriodAction, reverseJournalAction } from "./actions";

export const dynamic = "force-dynamic";

const ENTITIES = ["greenway", "atm", "landholding", "personal"] as const;
const input = "rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-bold text-white hover:bg-white/10";

export default async function PeriodsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; ok?: string; error?: string }>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  const year = Number(sp.year) >= 2026 ? Number(sp.year) : new Date().getFullYear();
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const res = await listPeriods(year);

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

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-black text-white">Months in {year}</h2>
          <a className="text-xs text-white/50 underline" href={`?year=${year - 1}`}>{year - 1}</a>
          <a className="text-xs text-white/50 underline" href={`?year=${year + 1}`}>{year + 1}</a>
        </div>
        {!res.ok ? (
          <p className="mt-3 text-xs text-red-200">The periods could not be read: {res.message}</p>
        ) : (
          <table className="mt-3 w-full text-xs">
            <thead className="text-left text-white/50">
              <tr><th className="py-1">Books</th><th>Month</th><th>Status</th><th>Drafts waiting</th><th>Action</th></tr>
            </thead>
            <tbody>
              {res.rows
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
                          <button className={btn} disabled={p.drafts > 0} title={p.drafts > 0 ? "Post or delete the drafts first" : ""}>Close</button>
                        </form>
                      ) : p.status === "closed" ? (
                        <form action={reopenPeriodAction} className="flex gap-1">
                          <input type="hidden" name="period_id" value={p.id} />
                          <input type="hidden" name="year" value={year} />
                          <input name="reason" required minLength={3} placeholder="reason to reopen" className={`${input} w-40`} />
                          <button className={btn}>Reopen</button>
                        </form>
                      ) : (
                        <span className="text-white/40">locked</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
