/**
 * /admin/books/reports/payment-history   (PR-8 — bible 16 §16.6)
 *
 * PAYMENT HISTORY — Sage's "Cash Disbursements Journal" / QuickBooks' "Check
 * Detail": every dollar that left a bank, cash or card account in the period,
 * who got it, how (check number), and whether the bank has shown it yet.
 * Moves between our own accounts (till → vault) are not payments and are left
 * out. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildPaymentHistory, paymentLinesOnly, paymentStatusText, type PaymentRow, type PaymentStatus } from "@/lib/accounting/reports/history-core";
import { loadHistoryLines, loadPaymentFacts } from "@/lib/accounting/reports/history-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, StatCard } from "@/components/admin/books/SalesBits";
import { HistoryTabs, Pill, fmtDate, journalHref } from "@/components/admin/books/HistoryBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/payment-history";

const STATUS_TONE: Record<PaymentStatus, "green" | "gold" | "grey" | "orange"> = { cleared: "green", bank_feed: "green", waiting: "gold", cash: "grey" };

export default async function PaymentHistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const statusFilter = (["waiting", "cleared"] as const).find((s) => s === sp.status) ?? null;

  const source = await loadHistoryLines("greenway", period.from, period.to);
  // Only journals that took money out of a pay-from account need check numbers / cleared dates.
  const payLines = source.ok ? paymentLinesOnly(source.lines) : [];
  const facts = source.ok && payLines.length ? await loadPaymentFacts("greenway", payLines) : source.ok ? { refs: {}, cleared: {} } : null;
  const p = source.ok ? buildPaymentHistory(payLines, period.from, period.to, facts) : null;
  const rows = p ? p.rows.filter((r) => !statusFilter || (statusFilter === "waiting" ? r.status === "waiting" : r.status === "cleared" || r.status === "bank_feed")) : [];
  const shown = rows.reduce((s, r) => s + r.amountCents, 0);
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "payment_history", from: period.from, to: period.to }).toString()}`;
  const filterHref = (s: string | null) => `${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, ...(s ? { status: s } : {}) }).toString()}`;

  return (
    <ReportFrame
      title="Payment History"
      subtitle="Every payment that left the bank, cash or card in this period: who got it, how it was paid, and whether the bank has shown it yet."
      period={period}
      basePath={BASE}
      extraParams={statusFilter ? { status: statusFilter } : undefined}
      csvHref={p ? csv : undefined}
      controls={<HistoryTabs active="payments" from={period.from} to={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : p ? (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            <StatCard label="Paid out" cents={p.totals.amountCents} hint={`${p.totals.count} ${p.totals.count === 1 ? "payment" : "payments"}`} gold />
            <StatCard label="Cleared the bank" cents={p.totals.clearedCents} hint="The bank has shown these." />
            <StatCard
              label="Waiting for the bank"
              cents={p.totals.waitingCents}
              hint={p.totals.waitingCount ? `${p.totals.waitingCount} waiting${p.totals.checksWaiting ? ` · ${p.totals.checksWaiting} ${p.totals.checksWaiting === 1 ? "check" : "checks"} not cashed yet` : ""}` : "Nothing outstanding"}
            />
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 print:border-black/20">
              <p className="text-xs uppercase tracking-wide text-white/50 print:text-black">Paid from</p>
              {p.byFrom.length ? (
                <ul className="mt-1.5 space-y-0.5 text-xs">
                  {p.byFrom.map((f) => (
                    <li key={f.code} className="flex justify-between gap-2">
                      <span className="truncate text-white/75" title={`${f.code} · ${f.count} ${f.count === 1 ? "payment" : "payments"}`}>
                        {f.name}
                      </span>
                      <span className="tabular-nums text-white print:text-black">{formatCents(f.amountCents)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xl font-bold text-white/40">—</p>
              )}
            </div>
          </div>

          {!p.factsRead ? (
            <p className="mb-4 rounded-xl border border-orange-400/40 bg-orange-400/10 px-4 py-2 text-xs text-orange-100">
              Check numbers and cleared dates could not be read just now, so every bank payment shows as waiting. The amounts are still right. Try again in a minute.
            </p>
          ) : null}

          {p.rows.length > 0 ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs print:hidden">
              <span className="mr-1 font-medium uppercase tracking-wide text-white/45">Show</span>
              {[
                { id: null, label: `All (${p.totals.count})` },
                { id: "waiting", label: `Waiting for the bank (${p.totals.waitingCount})` },
                { id: "cleared", label: `Cleared (${p.rows.filter((r) => r.status === "cleared" || r.status === "bank_feed").length})` },
              ].map((f) => (
                <Link
                  key={f.label}
                  href={filterHref(f.id)}
                  className={"rounded-full border px-3 py-1 " + (statusFilter === f.id ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
                >
                  {f.label}
                </Link>
              ))}
            </div>
          ) : null}

          {p.rows.length === 0 ? (
            <EmptyState />
          ) : rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No payments match this filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">Date</th>
                    <th className="px-3 py-2 text-left font-medium">Paid to</th>
                    <th className="px-3 py-2 text-left font-medium">How</th>
                    <th className="px-3 py-2 text-left font-medium">From</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Row key={`${r.journalNo}-${r.fromCode}`} r={r} />
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] text-base font-bold">
                    <td className="px-3 py-2.5" colSpan={5}>
                      Total · {rows.length} {rows.length === 1 ? "payment" : "payments"}
                    </td>
                    <td className="border-l border-white/10 px-3 py-2.5 text-right">
                      <Cents cents={shown} strong />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-3 text-xs text-white/45 print:hidden">
            “Waiting for the bank” means the payment is in the books but the bank has not shown it yet, usually a check that has not been cashed. Once it is matched on{" "}
            <Link href="/admin/books/bank" className="underline hover:text-white">
              Bank & card
            </Link>{" "}
            it turns to “Cleared” with the date. Cash paid from the vault never goes through the bank. Moves between your own accounts (tills to vault, deposits) are not payments and are
            not listed.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Row({ r }: { r: PaymentRow }) {
  return (
    <tr className="border-b border-white/5 align-top hover:bg-white/[0.03]">
      <td className="whitespace-nowrap px-3 py-1.5 text-white/70">{fmtDate(r.date)}</td>
      <td className="px-3 py-1.5">
        <span className="text-white/90 print:text-black">{r.payee}</span>
        <span className="block text-xs text-white/45">{r.whatFor}</span>
      </td>
      <td className="whitespace-nowrap px-3 py-1.5 text-white/80">{r.method}</td>
      <td className="px-3 py-1.5 text-xs text-white/65">
        {r.fromAccount} <span className="text-white/35">· {r.fromCode}</span>
      </td>
      <td className="px-3 py-1.5">
        <Pill tone={STATUS_TONE[r.status]}>{paymentStatusText(r.status)}</Pill>
        {r.clearedOn ? <span className="block pt-0.5 text-[11px] text-white/45">on {fmtDate(r.clearedOn)}</span> : null}
      </td>
      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
        <Link href={journalHref(r.journalNo, r.date)} className="hover:underline" title={`See journal #${r.journalNo}`}>
          <Cents cents={r.amountCents} />
        </Link>
      </td>
    </tr>
  );
}

function EmptyState() {
  const steps = [
    { n: 1, title: "Record the check", body: "On Vendor payments, pick the bill, choose “Check” and type the check number.", href: "/admin/vendor-payments", cta: "Vendor payments" },
    { n: 2, title: "Send it to the books", body: "It becomes a draft entry. Approve it and the bill is marked paid.", href: "/admin/books/vendor-payments", cta: "Payments to book" },
    { n: 3, title: "Match it to the bank", body: "When the check is cashed it shows in the bank feed. Match it and it turns “Cleared”.", href: "/admin/books/bank", cta: "Bank & card" },
  ];
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
      <p className="text-center text-sm font-semibold text-white">No payments in this period yet.</p>
      <p className="mx-auto mt-1 max-w-xl text-center text-xs text-white/55">
        Vendor checks and approved bank or card expenses show here. Here is how a check gets here:
      </p>
      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {steps.map((s) => (
          <li key={s.n} className="rounded-lg border border-white/10 bg-black/20 p-4">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--admin-gold)]/20 text-xs font-bold text-[var(--admin-gold)]">{s.n}</span>
            <p className="mt-2 text-sm font-medium text-white">{s.title}</p>
            <p className="mt-1 text-xs text-white/55">{s.body}</p>
            <Link href={s.href} className="mt-2 inline-block text-xs text-[var(--admin-gold)] underline hover:text-white">
              {s.cta} →
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
