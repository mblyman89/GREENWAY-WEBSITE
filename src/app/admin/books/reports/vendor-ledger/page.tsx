/**
 * /admin/books/reports/vendor-ledger   (PR-8 — bible 16 §16.6)
 *
 * VENDOR LEDGER — Sage's "Vendor Ledgers" / QuickBooks' "Vendor Balance
 * Detail": for each vendor, what you owed at the start of the period, every
 * bill and payment in the period with a running balance, and what you owe at
 * the end. Optional ?vendor= shows one vendor. Ties to Accounts Payable
 * (30000) at the end date. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildVendorLedger, type VendorLedgerBlock, type VendorLedgerEntry } from "@/lib/accounting/reports/history-core";
import { loadApLines } from "@/lib/accounting/reports/ap-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, StatCard, TieBox } from "@/components/admin/books/SalesBits";
import { HistoryTabs, Pill, fmtDate, journalHref } from "@/components/admin/books/HistoryBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/vendor-ledger";

const TYPE_TONE: Record<VendorLedgerEntry["type"], "gold" | "green" | "grey" | "orange"> = { Bill: "gold", Freight: "grey", Payment: "green", Other: "orange" };

export default async function VendorLedgerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const vendorFilter = (sp.vendor ?? "").trim();

  // Every AP line up to the end date: lines before the start make the opening balances.
  const source = await loadApLines("greenway", period.to);
  const v = source.ok ? buildVendorLedger(source.lines, period.from, period.to) : null;
  const blocks = v ? v.blocks.filter((b) => !vendorFilter || b.vendor === vendorFilter) : [];
  const sum = (k: "openingCents" | "chargesCents" | "paymentsCents" | "closingCents") => blocks.reduce((s, b) => s + b[k], 0);
  const shown = { opening: sum("openingCents"), charges: sum("chargesCents"), payments: sum("paymentsCents"), closing: sum("closingCents") };
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "vendor_ledger", from: period.from, to: period.to }).toString()}`;

  const vendorPicker = v && v.vendors.length > 0 ? (
    <form method="get" action={BASE} className="flex flex-wrap items-center gap-2 text-xs text-white/55">
      <input type="hidden" name="period" value="custom" />
      <input type="hidden" name="from" value={period.from} />
      <input type="hidden" name="to" value={period.to} />
      <label htmlFor="vl-vendor" className="font-medium uppercase tracking-wide text-white/45">
        Vendor
      </label>
      <select id="vl-vendor" name="vendor" defaultValue={vendorFilter} className="max-w-[20rem] rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white">
        <option value="">Every vendor ({v.vendors.length})</option>
        {v.vendors.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded-md border border-white/20 px-2.5 py-1 text-white/80 hover:bg-white/5">
        Show
      </button>
    </form>
  ) : null;

  return (
    <ReportFrame
      title="Vendor Ledger"
      subtitle="Vendor by vendor: what you owed at the start, every bill and payment, and what you owe at the end."
      period={period}
      basePath={BASE}
      extraParams={vendorFilter ? { vendor: vendorFilter } : undefined}
      csvHref={v ? csv : undefined}
      controls={
        <div className="space-y-3">
          <HistoryTabs active="vendor_ledger" from={period.from} to={period.to} />
          {vendorPicker}
        </div>
      }
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : v ? (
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
            <StatCard label="Owed at the start" cents={shown.opening} hint={`On ${fmtDate(period.from)}`} />
            <StatCard label="+ New bills" cents={shown.charges} />
            <StatCard label="− Payments" cents={shown.payments} hint={shown.payments === 0 ? "No vendor payments entered yet" : undefined} />
            <StatCard label="= Owed at the end" cents={shown.closing} hint={`On ${fmtDate(period.to)}`} gold />
          </div>

          {blocks.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No vendor activity and nothing owed in this period.</p>
          ) : (
            <div className="space-y-5">
              {blocks.map((b) => (
                <Block key={b.vendor} b={b} from={period.from} to={period.to} />
              ))}
              {blocks.length > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] px-4 py-3 text-base font-bold">
                  <span>
                    Total · {blocks.length} vendors
                  </span>
                  <span className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold tabular-nums">
                    <span className="text-white/60">Start {formatCents(shown.opening)}</span>
                    <span className="text-white/60">+ Bills {formatCents(shown.charges)}</span>
                    <span className="text-white/60">− Paid {formatCents(shown.payments)}</span>
                    <span className="text-base">= Owed {formatCents(shown.closing)}</span>
                  </span>
                </div>
              ) : null}
            </div>
          )}

          {vendorFilter ? null : (
            <TieBox ok={v.ties}>
              Accounts Payable (30000) on the books on {fmtDate(period.to)}: <strong className="text-white print:text-black">{formatCents(v.apBalanceCents)}</strong> · owed at the
              end in this report: <strong className="text-white print:text-black">{formatCents(v.totals.closingCents)}</strong>.
            </TieBox>
          )}
          <p className="mt-3 text-xs text-white/45 print:hidden">
            A bill is the accepted delivery manifest. When you record a check to a vendor it shows here as a payment and the balance drops. Click any amount to see the full entry.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Block({ b, from, to }: { b: VendorLedgerBlock; from: string; to: string }) {
  return (
    <section className="overflow-x-auto rounded-xl border border-white/10 print:break-inside-avoid">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-2">
        <h2 className="text-sm font-semibold text-white print:text-black">{b.vendor}</h2>
        {b.closingCents === 0 ? <Pill tone="green">Paid in full</Pill> : <span className="text-xs text-white/55">Owed <strong className="tabular-nums text-white">{formatCents(b.closingCents)}</strong></span>}
      </header>
      <table className="w-full min-w-[760px] text-sm text-white print:text-black">
        <thead>
          <tr className="border-b border-white/10 text-[11px] uppercase tracking-wide text-white/45 print:text-black/60">
            <th className="w-32 px-3 py-1.5 text-left font-medium">Date</th>
            <th className="w-28 px-3 py-1.5 text-left font-medium">Type</th>
            <th className="px-3 py-1.5 text-left font-medium">Invoice / manifest</th>
            <th className="w-32 px-3 py-1.5 text-right font-medium">Bill</th>
            <th className="w-32 px-3 py-1.5 text-right font-medium">Payment</th>
            <th className="w-36 border-l border-white/10 px-3 py-1.5 text-right font-semibold">Balance</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-white/5 text-white/55">
            <td className="px-3 py-1.5">{fmtDate(from)}</td>
            <td className="px-3 py-1.5 italic" colSpan={4}>
              Owed at the start
            </td>
            <td className="border-l border-white/10 px-3 py-1.5 text-right">
              <Cents cents={b.openingCents} />
            </td>
          </tr>
          {b.entries.map((e) => (
            <tr key={`${e.journalNo}-${e.ref}`} className="border-b border-white/5 hover:bg-white/[0.03]">
              <td className="whitespace-nowrap px-3 py-1.5 text-white/70">{fmtDate(e.date)}</td>
              <td className="px-3 py-1.5">
                <Pill tone={TYPE_TONE[e.type]}>{e.type}</Pill>
              </td>
              <td className="px-3 py-1.5 font-mono text-xs text-white/60">{e.ref || "—"}</td>
              <td className="whitespace-nowrap px-3 py-1.5 text-right">
                {e.chargeCents ? (
                  <Link href={journalHref(e.journalNo, e.date)} className="hover:underline" title={`See journal #${e.journalNo}`}>
                    <Cents cents={e.chargeCents} />
                  </Link>
                ) : (
                  <span className="text-white/25">—</span>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-1.5 text-right">
                {e.paymentCents ? (
                  <Link href={journalHref(e.journalNo, e.date)} className="text-emerald-200 hover:underline" title={`See journal #${e.journalNo}`}>
                    {formatCents(e.paymentCents)}
                  </Link>
                ) : (
                  <span className="text-white/25">—</span>
                )}
              </td>
              <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
                <Cents cents={e.balanceCents} />
              </td>
            </tr>
          ))}
          <tr className="bg-white/[0.04] font-semibold">
            <td className="px-3 py-1.5">{fmtDate(to)}</td>
            <td className="px-3 py-1.5" colSpan={2}>
              Owed at the end <span className="text-xs font-normal text-white/45">· bills and payments this period</span>
            </td>
            <td className="px-3 py-1.5 text-right">
              <Cents cents={b.chargesCents} muted />
            </td>
            <td className="px-3 py-1.5 text-right">
              <Cents cents={b.paymentsCents} muted />
            </td>
            <td className="border-l border-white/10 px-3 py-1.5 text-right">
              <Cents cents={b.closingCents} strong />
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
