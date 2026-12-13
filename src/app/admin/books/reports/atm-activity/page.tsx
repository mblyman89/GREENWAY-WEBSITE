/**
 * /admin/books/reports/atm-activity   (ATM-R1 — bible 16 §16.6)
 *
 * ATM ACTIVITY — the ATM business's day-by-day (or month-by-month) activity:
 * transactions, cash dispensed, surcharge earned, cash loaded, and whether
 * each day is in the ATM business's books. Ties the surcharge earned to
 * account 51000 on the `atm` books. Read-only; filing stays on /admin/atm.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import {
  BOOK_STATE_LABEL,
  atmRowLabel,
  buildAtmActivity,
  defaultAtmGroupBy,
  type AtmBookState,
  type AtmGroupBy,
} from "@/lib/accounting/reports/atm-activity-core";
import { loadAtmActivity } from "@/lib/accounting/reports/atm-activity-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { Cents, StatCard, TieBox } from "@/components/admin/books/SalesBits";
import { AtmReportTabs } from "@/components/admin/books/AtmReportTabs";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/atm-activity";

const STATE_TONE: Record<AtmBookState, string> = {
  booked: "text-emerald-300",
  draft: "text-[var(--admin-gold)]",
  not_filed: "text-orange-300",
  before_cutover: "text-white/45",
  cannot_file: "text-red-300",
};

export default async function AtmActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const groupBy: AtmGroupBy = sp.by === "day" || sp.by === "month" ? sp.by : defaultAtmGroupBy(period.from, period.to);

  const source = await loadAtmActivity(period.from, period.to);
  const a = source.ok
    ? buildAtmActivity({ ...source, from: period.from, to: period.to, groupBy })
    : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "atm_activity", from: period.from, to: period.to, by: groupBy }).toString()}`;
  const byHref = (by: AtmGroupBy) => `${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, by }).toString()}`;
  const ledger51000 = `/admin/books/ledger?${new URLSearchParams({ entity: "atm", account: "51000", from: period.from, to: period.to }).toString()}`;
  const needsFiling = !!a && (a.totals.counts.not_filed > 0 || a.totals.counts.cannot_file > 0);

  return (
    <ReportFrame
      title="ATM Activity"
      subtitle="What the ATM did each day, what it earned, and whether it is in the ATM business's books."
      company="ATM Operation (separate business)"
      period={period}
      basePath={BASE}
      extraParams={sp.by ? { by: groupBy } : undefined}
      csvHref={a ? csv : undefined}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AtmReportTabs active="activity" from={period.from} to={period.to} />
          <div className="flex items-center gap-1 text-xs">
            <span className="mr-1 font-medium uppercase tracking-wide text-white/45">Show by</span>
            {(["day", "month"] as const).map((b) => (
              <Link
                key={b}
                href={byHref(b)}
                className={"rounded-full border px-3 py-1 " + (groupBy === b ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
              >
                {b === "day" ? "Day" : "Month"}
              </Link>
            ))}
          </div>
        </div>
      }
    >
      {!source.ok ? (
        <div className="rounded-xl border border-red-400/40 bg-red-400/[0.06] p-4 text-sm text-white/85">
          <p className="font-semibold text-red-200">The ATM figures could not be read, so nothing is shown.</p>
          <p className="mt-1 text-xs text-white/65">{source.message}</p>
          <p className="mt-1 text-xs text-white/55">This is a read problem, not a quiet ATM. Try again in a minute; if it stays, check Settings → Platform health.</p>
        </div>
      ) : a ? (
        <>
          <ReportProblems problems={a.problems} />

          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Surcharge earned" cents={a.totals.surchargeCents} hint={`${a.totals.withdrawals.toLocaleString("en-US")} withdrawals · ${formatCents(a.avgSurchargeCents)} each`} gold />
            <StatCard label="Cash dispensed" cents={a.totals.dispensedCents} hint={a.totals.withdrawals ? `Average withdrawal ${formatCents(a.avgWithdrawalCents)}` : "No withdrawals in this period."} />
            <StatCard label="Cash loaded" cents={a.totals.loadedCents} hint={`${a.totals.loads} load(s) into the machine`} />
            <StatCard
              label="Not in the books yet"
              cents={a.unbookedSurchargeCents}
              hint={
                needsFiling
                  ? `${a.totals.counts.not_filed + a.totals.counts.cannot_file} day(s) to file, ${a.totals.counts.draft} waiting for approval.`
                  : a.totals.counts.draft
                    ? `${a.totals.counts.draft} day(s) waiting for your approval.`
                    : "Every day since cut-over is filed."
              }
            />
          </div>

          {a.ledgerSurchargeCents !== null ? (
            <div className="mb-5">
              <TieBox ok={!!a.ties}>
                Surcharge on filed days <strong>{formatCents(a.bookedSurchargeCents)}</strong> ={" "}
                <Link href={ledger51000} className="underline hover:text-white">
                  ATM Surcharge Income (51000) in the books
                </Link>{" "}
                <strong>{formatCents(a.ledgerSurchargeCents)}</strong>
                {a.ties ? " — ties." : " — does not tie."}
              </TieBox>
            </div>
          ) : null}

          {needsFiling || a.totals.counts.draft > 0 ? (
            <div className="mb-5 rounded-xl border border-[var(--admin-gold)]/35 bg-[var(--admin-gold)]/[0.06] p-4 text-sm text-white/80 print:hidden">
              <p className="font-semibold text-white">How ATM days get into the books</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs text-white/65">
                <li>
                  Every morning, after the PAI sync, each settled day since the cut-over posts itself
                  using the ATM-SETTLE template you approved. To do it right now, open{" "}
                  <Link href="/admin/atm?tab=transactions" className="text-[var(--admin-gold)] underline">
                    ATM → Transactions &amp; Fees
                  </Link>{" "}
                  and press <em>Book settled days now</em>.
                </li>
                <li>
                  A day larger than $25,000, or one that does not match what PAI reported, waits on{" "}
                  <Link href="/admin/books/drafts" className="text-[var(--admin-gold)] underline">
                    Drafts waiting
                  </Link>{" "}
                  for you to approve.
                </li>
                <li>Come back here: the day turns green and the surcharge ties to 51000.</li>
              </ol>
            </div>
          ) : null}

          {a.rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">
              No ATM activity was synced from PAI for this period.
              {source.lastSyncAt ? ` Last sync ${new Date(source.lastSyncAt).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}.` : ""}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">{groupBy === "day" ? "Day" : "Month"}</th>
                    <th className="px-3 py-2 text-right font-medium">Transactions</th>
                    <th className="px-3 py-2 text-right font-medium">Withdrawals</th>
                    <th className="px-3 py-2 text-right font-medium">Cash dispensed</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Surcharge earned</th>
                    <th className="px-3 py-2 text-right font-medium">Cash loaded</th>
                    <th className="px-3 py-2 text-left font-medium">In the books</th>
                  </tr>
                </thead>
                <tbody>
                  {a.rows.map((r) => (
                    <tr key={r.key} className="border-b border-white/[0.05] hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-3 py-1.5 text-white/85">
                        {groupBy === "month" ? (
                          <Link href={byHref("day").replace(`from=${period.from}`, `from=${r.from}`).replace(`to=${period.to}`, `to=${r.to}`)} className="hover:underline">
                            {atmRowLabel(r, groupBy)}
                          </Link>
                        ) : (
                          atmRowLabel(r, groupBy)
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-white/70">{r.transactions.toLocaleString("en-US")}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-white/70">{r.withdrawals.toLocaleString("en-US")}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <Cents cents={r.dispensedCents} muted />
                      </td>
                      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
                        <Cents cents={r.surchargeCents} strong />
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">{r.loadedCents ? <Cents cents={r.loadedCents} muted /> : <span className="text-white/30">—</span>}</td>
                      <td className={`whitespace-nowrap px-3 py-1.5 text-xs ${STATE_TONE[r.state]}`}>
                        {groupBy === "day" && r.state === "booked" && r.journalNo !== null ? (
                          <Link href={`/admin/books/reports/journal?${new URLSearchParams({ entity: "atm", period: "custom", from: r.from, to: r.to, q: `#${r.journalNo}` }).toString()}`} className="hover:underline">
                            {BOOK_STATE_LABEL[r.state]} · #{r.journalNo}
                          </Link>
                        ) : groupBy === "month" && r.days - r.counts.before_cutover > 0 && r.counts.booked !== r.days - r.counts.before_cutover ? (
                          `${r.counts.booked} of ${r.days - r.counts.before_cutover} days in the books`
                        ) : (
                          BOOK_STATE_LABEL[r.state]
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-white/25 font-semibold">
                    <td className="px-3 py-2">Total</td>
                    <td className="px-3 py-2 text-right tabular-nums">{a.totals.transactions.toLocaleString("en-US")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{a.totals.withdrawals.toLocaleString("en-US")}</td>
                    <td className="px-3 py-2 text-right">
                      <Cents cents={a.totals.dispensedCents} />
                    </td>
                    <td className="border-l border-white/10 px-3 py-2 text-right">
                      <Cents cents={a.totals.surchargeCents} strong />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Cents cents={a.totals.loadedCents} />
                    </td>
                    <td className="px-3 py-2 text-xs text-white/55">
                      {a.totals.days - a.totals.counts.before_cutover > 0 ? `${a.totals.counts.booked} of ${a.totals.days - a.totals.counts.before_cutover} days since cut-over` : "Sage era"}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="mt-4 text-xs text-white/45 print:hidden">
            Machine figures come from PAI (synced every morning). &ldquo;In the books&rdquo; reads the ATM business&apos;s own ledger — posted entries only. Days before
            the books cut-over{source.cutover ? ` (${source.cutover})` : ""} were kept in Sage and are not filed here.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}
