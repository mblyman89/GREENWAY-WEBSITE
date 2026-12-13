/**
 * /admin/books/reports/vendor-balance   (PR-6 — bible 16 §16.6)
 *
 * VENDOR BALANCE — how much Greenway owes each vendor at the end of the
 * period, with what was billed and paid during it (QuickBooks' "Vendor
 * Balance Summary" plus the period's activity). Tie-out to 30000. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { vendorBalances } from "@/lib/accounting/reports/ap-core";
import { loadApLines } from "@/lib/accounting/reports/ap-store";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { ApTieOut, Money, OweTabs } from "@/components/admin/books/ApBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/vendor-balance";

export default async function VendorBalancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });

  const source = await loadApLines("greenway", period.to);
  const v = source.ok ? vendorBalances(source.lines, period.from, period.to) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "vendor_balance", from: period.from, to: period.to }).toString()}`;
  const unpaid = (vendor: string) => `/admin/books/reports/unpaid-bills?${new URLSearchParams({ period: "custom", to: period.to, vendor }).toString()}`;
  const max = v ? Math.max(1, ...v.rows.map((r) => r.owedCents)) : 1;

  return (
    <ReportFrame
      title="Vendor Balance"
      subtitle="How much you owe each vendor at the end of the period — and what you were billed and paid during it."
      period={period}
      basePath={BASE}
      csvHref={v ? csv : undefined}
      controls={<OweTabs active="balance" asOf={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : v ? (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <Stat label="Billed in the period" cents={v.totals.billedInPeriodCents} />
            <Stat label="Paid in the period" cents={v.totals.paidInPeriodCents} />
            <Stat label="Owed at the end" cents={v.totals.owedCents} gold />
          </div>

          {v.rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No vendor activity and nothing owed in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">Vendor</th>
                    <th className="px-3 py-2 text-right font-medium">Billed</th>
                    <th className="px-3 py-2 text-right font-medium">Paid</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Owed at end</th>
                    <th className="w-40 px-3 py-2 print:hidden" aria-label="Share" />
                  </tr>
                </thead>
                <tbody>
                  {v.rows.map((r) => (
                    <tr key={r.vendor} className="border-b border-white/[0.05] hover:bg-white/[0.03]">
                      <td className="px-3 py-1.5">
                        {r.openBills > 0 ? (
                          <Link href={unpaid(r.vendor)} className="text-white/90 hover:underline print:text-black" title="See the open bills">
                            {r.vendor}
                          </Link>
                        ) : (
                          <span className="text-white/90 print:text-black">{r.vendor}</span>
                        )}
                        {r.openBills > 0 ? (
                          <span className="ml-2 text-[11px] text-white/35 print:hidden">
                            {r.openBills} open {r.openBills === 1 ? "bill" : "bills"}
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <Money cents={r.billedInPeriodCents} muted />
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <Money cents={r.paidInPeriodCents} muted />
                      </td>
                      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right font-semibold">
                        <Money cents={r.owedCents} muted strong />
                      </td>
                      <td className="px-3 py-1.5 print:hidden">
                        {r.owedCents > 0 ? (
                          <div className="h-1.5 rounded-full bg-white/5">
                            <div className="h-1.5 rounded-full bg-[var(--admin-gold)]/70" style={{ width: `${Math.max(2, Math.round((r.owedCents * 100) / max))}%` }} />
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                    <td className="px-3 py-2.5">Total</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Money cents={v.totals.billedInPeriodCents} strong />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Money cents={v.totals.paidInPeriodCents} strong />
                    </td>
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right">
                      <Money cents={v.totals.owedCents} strong />
                    </td>
                    <td className="print:hidden" />
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <ApTieOut ties={v.ties} openCents={v.totals.owedCents} ledgerCents={v.ledgerBalanceCents} asOf={period.to} />
          <p className="mt-3 text-xs text-white/45 print:hidden">
            “Billed” and “Paid” are what happened between the two dates. “Owed at end” is the balance on the last day. Click a vendor to see their open bills.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Stat({ label, cents, gold }: { label: string; cents: number; gold?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${gold ? "border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/[0.08]" : "border-white/10 bg-white/[0.03]"} print:border-black/20`}>
      <p className={`text-xs uppercase tracking-wide ${gold ? "text-[var(--admin-gold)]" : "text-white/50"} print:text-black`}>{label}</p>
      <p className="mt-1 text-2xl font-bold">
        <Money cents={cents} strong />
      </p>
    </div>
  );
}
