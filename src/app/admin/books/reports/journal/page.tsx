/**
 * /admin/books/reports/journal   (PR-8 — bible 16 §16.6)
 *
 * JOURNAL — QuickBooks' "Journal" / Sage's "General Journal": every posted
 * entry in the period in number order, each with its debit and credit lines
 * and a balanced check. Filter by type (?kind=), search (?q= — "#123" opens
 * that exact entry; words search memo, reference and account), 100 per page
 * (?page=). The entry FORM lives at /admin/books/journal; this is the report.
 * Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { entityParams, reportEntity, resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildJournalReport, kindLabel, type Journal } from "@/lib/accounting/reports/history-core";
import { attachmentCountLabel } from "@/lib/accounting/entry-attachments-core";
import { countAttachments } from "@/lib/accounting/entry-attachments-store";
import { loadHistoryLines } from "@/lib/accounting/reports/history-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, StatCard, TieBox } from "@/components/admin/books/SalesBits";
import { Pill, fmtDate } from "@/components/admin/books/HistoryBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/journal";

export default async function JournalReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const kind = (sp.kind ?? "").trim() || null;
  const q = (sp.q ?? "").trim().slice(0, 80) || null;
  const pageNo = Number(sp.page ?? "1") || 1;

  const entity = reportEntity(sp.entity);
  const source = await loadHistoryLines(entity, period.from, period.to);
  const r = source.ok ? buildJournalReport(source.lines, { from: period.from, to: period.to, kind, q, page: pageNo }) : null;
  const files = r ? await countAttachments(entity, r.journals.map((j) => j.no)) : null;

  const keep = { period: "custom", from: period.from, to: period.to, ...entityParams(entity), ...(kind ? { kind } : {}), ...(q ? { q } : {}) };
  const href = (over: Record<string, string | null>) => {
    const p: Record<string, string> = { ...keep };
    for (const [k, v] of Object.entries(over)) {
      if (v === null) delete p[k];
      else p[k] = v;
    }
    return `${BASE}?${new URLSearchParams(p).toString()}`;
  };
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "journal", from: period.from, to: period.to, ...entityParams(entity), ...(kind ? { kind } : {}), ...(q ? { q } : {}) }).toString()}`;
  const allCount = r ? r.kinds.reduce((s, k) => s + k.count, 0) : 0;
  const first = r ? (r.page - 1) * 100 + 1 : 0;
  const last = r ? first + r.journals.length - 1 : 0;

  const controls = (
    <div className="space-y-3">
      <form method="get" action={BASE} className="flex flex-wrap items-center gap-2 text-xs text-white/55">
        <input type="hidden" name="period" value="custom" />
        <input type="hidden" name="from" value={period.from} />
        <input type="hidden" name="to" value={period.to} />
        {entity !== "greenway" ? <input type="hidden" name="entity" value={entity} /> : null}
        {kind ? <input type="hidden" name="kind" value={kind} /> : null}
        <label htmlFor="jr-q" className="font-medium uppercase tracking-wide text-white/45">
          Find
        </label>
        <input
          id="jr-q"
          type="search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Entry #, vendor, memo or account — e.g. #1042, Goodgood, 30000"
          className="w-full max-w-md rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white placeholder:text-white/30"
        />
        <button type="submit" className="rounded-md border border-white/20 px-2.5 py-1 text-white/80 hover:bg-white/5">
          Search
        </button>
        {q ? (
          <Link href={href({ q: null, page: null })} className="text-white/50 underline hover:text-white">
            Clear search
          </Link>
        ) : null}
      </form>
      {r && r.kinds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-medium uppercase tracking-wide text-white/45">Type</span>
          <Link
            href={href({ kind: null, page: null })}
            className={"rounded-full border px-3 py-1 " + (!kind ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
          >
            All <span className="text-white/45">{allCount.toLocaleString()}</span>
          </Link>
          {r.kinds.some((k) => k.kind === "pos_sale") && r.kinds.length > 1 ? (
            <Link
              href={href({ kind: "!pos_sale", page: null })}
              className={"rounded-full border px-3 py-1 " + (kind === "!pos_sale" ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
            >
              Everything but register sales <span className="text-white/45">{(allCount - (r.kinds.find((k) => k.kind === "pos_sale")?.count ?? 0)).toLocaleString()}</span>
            </Link>
          ) : null}
          {r.kinds.map((k) => (
            <Link
              key={k.kind}
              href={href({ kind: k.kind, page: null })}
              className={"rounded-full border px-3 py-1 " + (kind === k.kind ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
            >
              {k.label} <span className="text-white/45">{k.count.toLocaleString()}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );

  return (
    <ReportFrame
      title="Journal"
      subtitle="Every entry in your books, in number order, with its debits and credits."
      period={period}
      basePath={BASE}
      entitySwitch={entity}
      extraParams={{ ...entityParams(entity), ...(kind ? { kind } : {}), ...(q ? { q } : {}) }}
      csvHref={r ? csv : undefined}
      controls={controls}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : r ? (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <StatCard label={kind || q ? "Entries found" : "Entries"} value={r.matched.toLocaleString()} hint={kind ? kindLabel(kind) : q ? `Matching “${q}”` : "Posted in this period"} gold />
            <StatCard label="Total debits" cents={r.totals.debitCents} />
            <StatCard label="Total credits" cents={r.totals.creditCents} hint={r.totals.debitCents === r.totals.creditCents ? "Equal to debits ✓" : "Not equal to debits"} />
          </div>

          {r.unbalanced.length > 0 ? (
            <p className="mb-4 rounded-xl border border-orange-400/50 bg-orange-400/10 px-4 py-2 text-sm text-orange-100">
              {r.unbalanced.length} {r.unbalanced.length === 1 ? "entry does" : "entries do"} not balance:{" "}
              {r.unbalanced.slice(0, 10).map((no, i) => (
                <span key={no}>
                  {i ? ", " : ""}
                  <Link href={href({ q: `#${no}`, kind: null, page: null })} className="underline">
                    #{no}
                  </Link>
                </span>
              ))}
              {r.unbalanced.length > 10 ? ` and ${r.unbalanced.length - 10} more` : ""}. Tell your bookkeeper.
            </p>
          ) : null}

          {files && !files.ok ? <p className="mb-3 text-xs text-white/60 print:hidden">Receipts are not shown: {files.error}</p> : null}

          {r.journals.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">
              {q ? `No entries match “${q}” in this period.` : "No entries in this period."}
              {q && /^#?\d+$/.test(q) ? " Entry numbers are searched only inside the period above — try a wider period." : ""}
            </p>
          ) : (
            <>
              {r.pages > 1 ? <Pager r={r} first={first} last={last} href={href} /> : null}
              <div className="space-y-3">
                {r.journals.map((j) => (
                  <Entry key={j.no} j={j} files={files?.ok ? files.value.get(j.no) ?? null : null} />
                ))}
              </div>
              {r.pages > 1 ? <Pager r={r} first={first} last={last} href={href} /> : null}
            </>
          )}

          <TieBox ok={r.unbalanced.length === 0}>
            Every entry in this period has equal debits and credits. Showing {r.matched.toLocaleString()} of {allCount.toLocaleString()} entries.
          </TieBox>
          <p className="mt-3 text-xs text-white/45 print:hidden">
            Register sales post one entry per sale, so they make up most of the list. Click “Everything but register sales” to hide them. Drafts are not shown until they are approved. To write a new
            entry, use{" "}
            <Link href="/admin/books/journal" className="underline hover:text-white">
              New journal entry
            </Link>
            .
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Pager({ r, first, last, href }: { r: { page: number; pages: number; matched: number }; first: number; last: number; href: (o: Record<string, string | null>) => string }) {
  const btn = "rounded-md border border-white/15 px-3 py-1 text-xs";
  return (
    <nav className="my-3 flex items-center justify-between text-xs text-white/55 print:hidden" aria-label="Pages">
      <span>
        Showing {first.toLocaleString()}–{last.toLocaleString()} of {r.matched.toLocaleString()}
      </span>
      <span className="flex items-center gap-2">
        {r.page > 1 ? (
          <Link href={href({ page: String(r.page - 1) })} className={`${btn} text-white/80 hover:bg-white/5`}>
            ← Previous
          </Link>
        ) : (
          <span className={`${btn} text-white/25`}>← Previous</span>
        )}
        <span>
          Page {r.page} of {r.pages}
        </span>
        {r.page < r.pages ? (
          <Link href={href({ page: String(r.page + 1) })} className={`${btn} text-white/80 hover:bg-white/5`}>
            Next →
          </Link>
        ) : (
          <span className={`${btn} text-white/25`}>Next →</span>
        )}
      </span>
    </nav>
  );
}

function Entry({ j, files }: { j: Journal; files: { journalId: string; count: number } | null }) {
  const balanced = j.debitCents === j.creditCents;
  return (
    <section className="overflow-x-auto rounded-xl border border-white/10 print:break-inside-avoid">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 bg-white/[0.03] px-4 py-2 text-sm">
        <span className="font-mono font-semibold text-white">#{j.no}</span>
        <span className="text-white/60">{fmtDate(j.date)}</span>
        <Pill tone="grey">{kindLabel(j.kind)}</Pill>
        {j.status === "reversed" ? <Pill tone="orange">Reversed</Pill> : null}
        <span className="min-w-0 flex-1 truncate text-white/80" title={j.memo}>
          {j.memo || "—"}
        </span>
        {j.ref ? <span className="font-mono text-[11px] text-white/40">{j.ref}</span> : null}
        {files ? (
          <Link href={`/admin/books/attachments?entry=${files.journalId}`} className={`text-xs underline underline-offset-2 hover:text-white ${files.count > 0 ? "text-white/85" : "text-white/45 print:hidden"}`}>
            {attachmentCountLabel(files.count)}
          </Link>
        ) : null}
        {balanced ? <span className="text-xs text-emerald-300">Balanced ✓</span> : <Pill tone="orange">Out of balance</Pill>}
      </header>
      <table className="w-full min-w-[700px] text-sm text-white print:text-black">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-white/35 print:text-black/50">
            <th className="w-20 px-3 pt-1.5 text-left font-medium">Account</th>
            <th className="px-3 pt-1.5 text-left font-medium" />
            <th className="w-36 px-3 pt-1.5 text-right font-medium">Debit</th>
            <th className="w-36 px-3 pt-1.5 text-right font-medium">Credit</th>
          </tr>
        </thead>
        <tbody>
          {j.lines.map((l, i) => (
            <tr key={i} className="border-b border-white/5 last:border-0">
              <td className="w-20 px-3 py-1 font-mono text-xs text-white/50">{l.account_code}</td>
              <td className={`px-3 py-1 ${l.credit_cents > 0 ? "pl-10 text-white/75" : "text-white/90"}`}>
                {l.account_name}
                {l.description && l.description !== j.memo ? <span className="ml-2 text-xs text-white/40">{l.description}</span> : null}
              </td>
              <td className="w-36 px-3 py-1 text-right">{l.debit_cents > 0 ? <Cents cents={l.debit_cents} /> : null}</td>
              <td className="w-36 px-3 py-1 text-right">{l.credit_cents > 0 ? <Cents cents={l.credit_cents} /> : null}</td>
            </tr>
          ))}
          {j.lines.length > 2 ? (
            <tr className="bg-white/[0.03] text-xs font-semibold">
              <td className="px-3 py-1" colSpan={2}>
                Total
              </td>
              <td className="px-3 py-1 text-right tabular-nums">{formatCents(j.debitCents)}</td>
              <td className="px-3 py-1 text-right tabular-nums">{formatCents(j.creditCents)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}
