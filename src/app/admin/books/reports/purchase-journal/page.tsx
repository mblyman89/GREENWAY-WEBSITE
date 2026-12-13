/**
 * /admin/books/reports/purchase-journal   (PR-8 — bible 16 §16.6)
 *
 * PURCHASE HISTORY — Sage's "Purchase Journal" / QuickBooks' "Purchases by
 * Vendor": every bill booked in the period (the accepted manifest is the
 * invoice), what it was for, any discount, and every purchase paid straight
 * from the bank or card. Optional ?vendor= narrows to one vendor. Ties to the
 * new charges on Accounts Payable (30000). Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildPurchaseHistory, purchaseKindText, type PurchaseRow } from "@/lib/accounting/reports/history-core";
import { loadHistoryLines } from "@/lib/accounting/reports/history-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, StatCard, TieBox } from "@/components/admin/books/SalesBits";
import { HistoryTabs, Pill, fmtDate, journalHref } from "@/components/admin/books/HistoryBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/purchase-journal";

export default async function PurchaseJournalPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const vendorFilter = (sp.vendor ?? "").trim();

  const source = await loadHistoryLines("greenway", period.from, period.to);
  const p = source.ok ? buildPurchaseHistory(source.lines, period.from, period.to) : null;
  const rows = p ? p.rows.filter((r) => !vendorFilter || r.vendor === vendorFilter) : [];
  const shown = rows.reduce((s, r) => s + r.amountCents, 0);
  const shownDiscount = rows.reduce((s, r) => s + r.discountCents, 0);
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "purchase_journal", from: period.from, to: period.to }).toString()}`;
  const vendorHref = (v: string) => `${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, vendor: v }).toString()}`;
  const top = p ? p.byVendor.slice(0, 8) : [];
  const topMax = top.length ? Math.max(...top.map((v) => v.amountCents)) : 0;

  return (
    <ReportFrame
      title="Purchase History"
      subtitle="Everything you bought in this period: each vendor bill, what it was for, and purchases paid straight from the bank."
      period={period}
      basePath={BASE}
      extraParams={vendorFilter ? { vendor: vendorFilter } : undefined}
      csvHref={p ? csv : undefined}
      controls={<HistoryTabs active="purchases" from={period.from} to={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : p ? (
        <>
          {vendorFilter ? (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-sm print:hidden">
              <span>
                Showing <strong>{vendorFilter}</strong> only
              </span>
              <Link href={`${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to }).toString()}`} className="text-xs text-white/60 underline hover:text-white">
                Show every vendor
              </Link>
            </div>
          ) : null}

          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            <StatCard label={vendorFilter ? "Bought from this vendor" : "Total purchases"} cents={vendorFilter ? shown : p.totals.amountCents} gold />
            <StatCard
              label="Vendor bills"
              value={vendorFilter ? rows.filter((r) => r.kind !== "direct").length : p.totals.billCount}
              hint={vendorFilter ? undefined : formatCents(p.totals.billedCents)}
            />
            <StatCard
              label="Paid from bank / card"
              value={vendorFilter ? rows.filter((r) => r.kind === "direct").length : p.totals.directCount}
              hint={vendorFilter ? undefined : p.totals.directCount ? formatCents(p.totals.directCents) : "None approved yet"}
            />
            <StatCard label="Discounts you got" cents={vendorFilter ? shownDiscount : p.totals.discountCents} hint="Taken off the bill by the vendor." />
          </div>

          {!vendorFilter && top.length > 1 ? (
            <section className="mb-6 rounded-xl border border-white/10 bg-white/[0.02] p-4 print:hidden">
              <h2 className="mb-3 text-xs font-medium uppercase tracking-wide text-white/50">Top vendors this period</h2>
              <ul className="space-y-1.5">
                {top.map((v) => (
                  <li key={v.vendor} className="grid grid-cols-[minmax(0,16rem)_1fr_9rem] items-center gap-3 text-xs">
                    <Link href={vendorHref(v.vendor)} className="truncate text-white/80 hover:text-white hover:underline" title={v.vendor}>
                      {v.vendor}
                    </Link>
                    <span className="h-2 rounded-full bg-white/5">
                      <span className="block h-2 rounded-full bg-[var(--admin-gold)]/70" style={{ width: `${topMax > 0 ? Math.max(2, Math.round((v.amountCents * 100) / topMax)) : 0}%` }} />
                    </span>
                    <span className="text-right tabular-nums text-white/80">
                      {formatCents(v.amountCents)}{" "}
                      <span className="text-white/40">
                        · {v.count} {v.count === 1 ? "purchase" : "purchases"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No purchases in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">Date</th>
                    <th className="px-3 py-2 text-left font-medium">Vendor</th>
                    <th className="px-3 py-2 text-left font-medium">Invoice / manifest</th>
                    <th className="px-3 py-2 text-left font-medium">What for</th>
                    <th className="px-3 py-2 text-right font-medium">Discount</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Row key={r.journalNo} r={r} vendorHref={vendorFilter ? null : vendorHref(r.vendor)} />
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] text-base font-bold">
                    <td className="px-3 py-2.5" colSpan={4}>
                      Total{vendorFilter ? ` for ${vendorFilter}` : ""} · {rows.length} {rows.length === 1 ? "purchase" : "purchases"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Cents cents={shownDiscount} muted negative />
                    </td>
                    <td className="border-l border-white/10 px-3 py-2.5 text-right">
                      <Cents cents={shown} strong />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {vendorFilter ? null : (
            <TieBox ok={p.ties}>
              New charges on Accounts Payable (30000) in this period: <strong className="text-white print:text-black">{formatCents(p.apCreditsCents)}</strong> · vendor bills in this
              report: <strong className="text-white print:text-black">{formatCents(p.totals.billedCents)}</strong>. Purchases paid straight from the bank or card never go through
              Accounts Payable, so they are listed but not part of this check.
            </TieBox>
          )}
          <p className="mt-3 text-xs text-white/45 print:hidden">
            A bill is the accepted delivery manifest (the manifest is the invoice). “What for” shows the inventory the goods went into. Click an amount to see the full entry.
            Expenses you approve from the bank feed or the shop card show here as “Paid from bank / card”.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Row({ r, vendorHref }: { r: PurchaseRow; vendorHref: string | null }) {
  const what = r.what.slice(0, 3).join(", ") + (r.what.length > 3 ? ` +${r.what.length - 3} more` : "");
  return (
    <tr className="border-b border-white/5 align-top hover:bg-white/[0.03]">
      <td className="whitespace-nowrap px-3 py-1.5 text-white/70">{fmtDate(r.date)}</td>
      <td className="px-3 py-1.5">
        {vendorHref ? (
          <Link href={vendorHref} className="text-white/90 hover:underline print:text-black">
            {r.vendor}
          </Link>
        ) : (
          <span className="text-white/90 print:text-black">{r.vendor}</span>
        )}
        {r.kind !== "bill" ? (
          <span className="ml-2">
            <Pill tone={r.kind === "direct" ? "green" : "grey"}>{purchaseKindText(r.kind)}</Pill>
          </span>
        ) : null}
      </td>
      <td className="px-3 py-1.5 font-mono text-xs text-white/60">{r.ref || "—"}</td>
      <td className="px-3 py-1.5 text-xs text-white/65" title={r.what.join(", ")}>
        {what || "—"}
        {r.paidFrom ? <span className="block text-white/40">from {r.paidFrom}</span> : null}
      </td>
      <td className="whitespace-nowrap px-3 py-1.5 text-right">
        <Cents cents={r.discountCents} muted negative />
      </td>
      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
        <Link href={journalHref(r.journalNo, r.date)} className="hover:underline" title={`See journal #${r.journalNo}`}>
          <Cents cents={r.amountCents} />
        </Link>
      </td>
    </tr>
  );
}
