/**
 * /admin/books/reports/ap-aging   (PR-6 — bible 16 §16.6)
 *
 * A/P AGING SUMMARY — QuickBooks' "A/P Aging Summary": one row per vendor,
 * columns 0–30 / 31–60 / 61–90 / 90+ days. Built from posted lines on 30000.
 * Tie-out: the total equals Accounts Payable on the books. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolveAsOf } from "@/lib/accounting/reports/report-period-core";
import { AGING_BUCKETS, agingByVendor, buildOpenBills } from "@/lib/accounting/reports/ap-core";
import { loadApLines } from "@/lib/accounting/reports/ap-store";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { AgingCards, ApTieOut, BUCKET_TONE, Money, OweTabs } from "@/components/admin/books/ApBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/ap-aging";

export default async function ApAgingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolveAsOf(pacificToday(), { to: sp.to });

  const source = await loadApLines("greenway", period.to);
  const r = source.ok ? buildOpenBills(source.lines, period.to) : null;
  const a = r ? agingByVendor(r) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "ap_aging", to: period.to }).toString()}`;
  const unpaid = (vendor: string) => `/admin/books/reports/unpaid-bills?${new URLSearchParams({ period: "custom", to: period.to, vendor }).toString()}`;

  return (
    <ReportFrame
      title="A/P Aging Summary"
      subtitle="How old are the bills you have not paid yet? Older bills are the ones to look at first."
      period={period}
      basePath={BASE}
      asOfOnly
      csvHref={r ? csv : undefined}
      controls={<OweTabs active="aging" asOf={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : r && a ? (
        <>
          <ReportProblems problems={r.problems} />
          <AgingCards totals={a.totals} total={a.totalCents} />

          {a.rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No unpaid bills on this date. Nothing is owed to any vendor.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">Vendor</th>
                    {AGING_BUCKETS.map((b) => (
                      <th key={b.key} className="whitespace-nowrap px-3 py-2 text-right font-medium">
                        {b.label}
                      </th>
                    ))}
                    <th className="whitespace-nowrap border-l border-white/10 px-3 py-2 text-right font-semibold">Total owed</th>
                  </tr>
                </thead>
                <tbody>
                  {a.rows.map((row) => (
                    <tr key={row.vendor} className="border-b border-white/[0.05] hover:bg-white/[0.03]">
                      <td className="px-3 py-1.5">
                        <Link href={unpaid(row.vendor)} className="text-white/90 hover:underline print:text-black" title="See these bills">
                          {row.vendor}
                        </Link>
                        <span className="ml-2 text-[11px] text-white/35 print:hidden">
                          {row.billCount} {row.billCount === 1 ? "bill" : "bills"}
                        </span>
                      </td>
                      {AGING_BUCKETS.map((b) => (
                        <td key={b.key} className={`whitespace-nowrap px-3 py-1.5 text-right ${row.buckets[b.key] !== 0 && b.key !== "current" ? BUCKET_TONE[b.key].text : ""}`}>
                          {row.buckets[b.key] === 0 ? <span className="text-white/25">—</span> : <span className="tabular-nums">{formatMoney(row.buckets[b.key])}</span>}
                        </td>
                      ))}
                      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right font-semibold">
                        <Money cents={row.totalCents} strong />
                      </td>
                    </tr>
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                    <td className="px-3 py-2.5">Total</td>
                    {AGING_BUCKETS.map((b) => (
                      <td key={b.key} className="whitespace-nowrap px-3 py-2.5 text-right">
                        <Money cents={a.totals[b.key]} muted strong />
                      </td>
                    ))}
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right">
                      <Money cents={a.totalCents} strong />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <ApTieOut ties={r.ties} openCents={r.openTotalCents} ledgerCents={r.ledgerBalanceCents} asOf={period.to} />
          <p className="mt-3 text-xs text-white/45 print:hidden">
            Age is counted from the bill date (the day the delivery was accepted). Payment terms are not on file yet, so “0–30 days” means “billed in the last 30
            days”, not “not yet due”. Click a vendor to see their bills.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function formatMoney(c: number): string {
  const a = Math.abs(c);
  const s = `$${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
  return c < 0 ? `(${s})` : s;
}
