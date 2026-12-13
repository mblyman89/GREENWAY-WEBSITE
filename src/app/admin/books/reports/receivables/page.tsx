/**
 * /admin/books/reports/receivables   (PR-7 — bible 16 §16.6)
 *
 * RECEIVABLES AGING — "who owes us, and for how long?" Greenway is a
 * cash-and-carry retailer, so there are no customer invoices; what is owed to
 * it lives in three accounts: 12100 employee advances, 12300 excise tax
 * overpaid, 36000 the related company. Aged first-in, first-out from posted
 * lines. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolveAsOf } from "@/lib/accounting/reports/report-period-core";
import { AGING_BUCKETS } from "@/lib/accounting/reports/ap-core";
import { buildReceivablesAging, RECEIVABLE_ACCOUNTS } from "@/lib/accounting/reports/sales-core";
import { loadBalanceLines } from "@/lib/accounting/reports/sales-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { BUCKET_TONE } from "@/components/admin/books/ApBits";
import { Cents, StatCard, ledgerHref } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/receivables";

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolveAsOf(pacificToday(), { to: sp.to });

  const source = await loadBalanceLines(
    "greenway",
    RECEIVABLE_ACCOUNTS.map((a) => a.code),
    period.to,
  );
  const r = source.ok ? buildReceivablesAging(source.lines, period.to) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "receivables", to: period.to }).toString()}`;
  const allZero = !!r && r.rows.every((x) => x.balanceCents === 0);

  return (
    <ReportFrame
      title="Receivables Aging"
      subtitle="Who owes you money, and for how long. Customers pay at the register, so this is staff advances, tax refunds and your related company."
      period={period}
      basePath={BASE}
      asOfOnly
      csvHref={r ? csv : undefined}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : r ? (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <StatCard label="Owed to you" cents={r.owedToYouCents} gold />
            <StatCard label="Over 90 days old" cents={r.totals.over_90} hint={r.totals.over_90 ? "Follow up on these first." : "Nothing old is waiting."} />
            <StatCard label="You owe the related company" cents={r.youOweCents} hint="Shown here so both directions are in one place." />
          </div>

          {allZero ? (
            <div className="mb-5 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.05] p-4 text-sm text-white/80 print:border-black/20 print:text-black">
              <p className="font-semibold text-emerald-300 print:text-black">Nobody owes you anything on this date.</p>
              <p className="mt-1 text-xs text-white/60 print:text-black/70">
                All three accounts are at zero. When you give a staff advance, overpay excise, or your related company owes you, it will show up here and age
                automatically.
              </p>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm text-white print:text-black">
              <thead>
                <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                  <th className="px-3 py-2 text-left font-medium">Who owes</th>
                  {AGING_BUCKETS.map((b) => (
                    <th key={b.key} className="whitespace-nowrap px-3 py-2 text-right font-medium">
                      {b.label}
                    </th>
                  ))}
                  <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Balance</th>
                </tr>
              </thead>
              <tbody>
                {r.rows.map((row) => (
                  <tr key={row.code} className="border-b border-white/[0.05] align-top hover:bg-white/[0.03]">
                    <td className="px-3 py-2">
                      <p className="text-white/90 print:text-black">
                        {row.name} <span className="ml-1 text-[11px] text-white/35">{row.code}</span>
                      </p>
                      <p className="mt-0.5 max-w-sm text-[11px] leading-snug text-white/45 print:text-black/60">{row.plain}</p>
                    </td>
                    {AGING_BUCKETS.map((b) => (
                      <td key={b.key} className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${row.buckets[b.key] && b.key !== "current" ? BUCKET_TONE[b.key].text : ""}`}>
                        <Cents cents={row.buckets[b.key]} muted />
                      </td>
                    ))}
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2 text-right font-semibold">
                      <Link href={ledgerHref(row.code, null, period.to)} className="hover:underline" title="See every entry">
                        <Cents cents={row.balanceCents} muted strong />
                      </Link>
                      {row.balanceCents < 0 ? <p className="text-[10px] font-normal text-orange-300/80">you owe this</p> : null}
                    </td>
                  </tr>
                ))}
                <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                  <td className="px-3 py-2.5">Owed to you</td>
                  {AGING_BUCKETS.map((b) => (
                    <td key={b.key} className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={r.totals[b.key]} muted strong />
                    </td>
                  ))}
                  <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right text-base">{formatCents(r.owedToYouCents)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs text-white/45 print:hidden">
            Age counts from the date each amount was booked; repayments clear the oldest amount first. A negative balance means you owe that account
            instead, so it is not aged. Click a balance to see every entry. For a full picture between your companies, open{" "}
            <Link href="/admin/books/intercompany" className="underline hover:text-white">
              Intercompany balances
            </Link>
            .
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}
