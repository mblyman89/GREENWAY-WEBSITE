/**
 * /admin/books/filing   (GAPS-1)
 *
 * FILING CENTER: every return the business files, soonest first, with where the
 * figures are, what to upload, where to file and what proof to keep. Dates and
 * done marks are the compliance calendar's own. Nothing is sent from here.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { getCalendarEntries } from "@/lib/compliance/compliance-calendar-store";
import { buildFilingRows, WAY_LABELS, type FilingRow } from "@/lib/accounting/filing-center-core";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { fmtDate, Pill } from "@/components/admin/books/HistoryBits";

export const dynamic = "force-dynamic";

export default async function FilingCenterPage() {
  await requireBooksAccess();
  const rows = buildFilingRows(await getCalendarEntries());
  const open = rows.filter((r) => r.status === "due" || r.status === "overdue");
  const rest = rows.filter((r) => r.status !== "due" && r.status !== "overdue");
  return (
    <div className="mx-auto max-w-5xl text-white">
      <AdminPageHeader title="Filing Center" subtitle="Every return, soonest first: get the figures, file it, keep the proof." />
      <p className="mb-5 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/75">
        This system prepares the figures and the upload files. It cannot send a return for you: the IRS and the state only accept returns through their own sites or an approved provider. Links that leave this system open in a new tab.
      </p>
      {open.length === 0 ? <p className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm text-emerald-100">Nothing is waiting to be filed.</p> : null}
      <div className="space-y-3">{open.map((r, i) => <Filing key={r.id} r={r} first={i === 0} />)}</div>
      {rest.length ? (
        <>
          <h2 className="mb-2 mt-8 text-xs font-semibold uppercase tracking-wide text-white/50">Done, or filed from Sage</h2>
          <div className="space-y-2">{rest.map((r) => <Filing key={r.id} r={r} first={false} />)}</div>
        </>
      ) : null}
    </div>
  );
}

function Filing({ r, first }: { r: FilingRow; first: boolean }) {
  const waiting = r.status === "due" || r.status === "overdue";
  return (
    <details open={first} className="rounded-xl border border-white/10 bg-white/[0.02]">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{r.label}</span>
          <span className="block text-xs text-white/50">{r.periodLabel} · due {fmtDate(r.due)}</span>
        </span>
        <span className="text-xs text-white/50">{WAY_LABELS[r.how.way]}</span>
        <Pill tone={r.status === "overdue" ? "orange" : r.status === "done" ? "green" : waiting ? "gold" : "grey"}>{r.dueText}</Pill>
      </summary>
      <div className="grid gap-5 border-t border-white/10 p-4 text-sm md:grid-cols-[1.4fr_1fr]">
        <div>
          <ol className="list-decimal space-y-1.5 pl-5 text-white/80">{r.how.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="mt-3 text-xs text-white/55"><strong className="text-white/75">Keep as proof:</strong> {r.how.proof}</p>
        </div>
        <div className="flex flex-col items-start gap-2 text-sm">
          {r.links.map((l) =>
            l.external ? (
              <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{l.label} ↗</a>
            ) : (
              <Link key={l.href} href={l.href} className="rounded-lg border border-[var(--admin-gold)]/50 px-3 py-1.5">{l.label}</Link>
            ),
          )}
          {waiting ? <Link href="/admin/compliance/calendar" className="mt-1 text-xs text-white/60 underline">Filed it? Mark it done on the calendar</Link> : null}
        </div>
      </div>
    </details>
  );
}
