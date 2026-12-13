/**
 * /admin/books/reports/sales-by-category   (PR-7 — bible 16 §16.6)
 *
 * SALES BY CATEGORY — QuickBooks' "Sales by Product/Service Summary": each
 * Sales account (500xx) beside its matching Cost of Goods account (600xx),
 * with gross profit, margin and share of sales. Posted lines only. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildSalesByCategory } from "@/lib/accounting/reports/sales-core";
import { loadSalesSource } from "@/lib/accounting/reports/sales-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, SalesTabs, StatCard, ledgerHref, pctText } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/sales-by-category";

export default async function SalesByCategoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });

  const source = await loadSalesSource("greenway", period.from, period.to);
  const c = source.ok ? buildSalesByCategory(source.lines, period.from, period.to) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "sales_by_category", from: period.from, to: period.to }).toString()}`;
  const top = c?.rows.find((r) => !r.isAdjustment);
  const best = c ? [...c.rows].filter((r) => !r.isAdjustment && r.salesCents >= (c.totals.salesCents * 2) / 100 && r.marginTenths !== null).sort((a, b) => (b.marginTenths ?? 0) - (a.marginTenths ?? 0))[0] : undefined;

  return (
    <ReportFrame
      title="Sales by Category"
      subtitle="Which kinds of product sell — and which ones make you the most money after their cost."
      period={period}
      basePath={BASE}
      csvHref={c ? csv : undefined}
      controls={<SalesTabs active="category" from={period.from} to={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : c ? (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Sales" cents={c.totals.salesCents} hint="Your sales, after discounts and without tax." />
            <StatCard label="Gross profit" cents={c.totals.grossProfitCents} hint={`Margin ${pctText(c.totals.marginTenths)}`} gold />
            <StatCard label="Top seller" value={top ? top.name : "—"} hint={top ? `${formatCents(top.salesCents)} · ${pctText(top.shareTenths)} of sales` : undefined} />
            <StatCard label="Best margin" value={best ? best.name : "—"} hint={best ? `${pctText(best.marginTenths)} kept after cost` : undefined} />
          </div>

          {c.rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No sales are booked in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">Category</th>
                    <th className="px-3 py-2 text-right font-medium">Sales</th>
                    <th className="w-40 px-3 py-2 text-left font-medium print:hidden">Share of sales</th>
                    <th className="px-3 py-2 text-right font-medium">Cost of goods</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Gross profit</th>
                    <th className="px-3 py-2 text-right font-medium">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.suffix} className="border-b border-white/[0.05] hover:bg-white/[0.03]">
                      <td className="px-3 py-1.5 text-white/90">
                        {r.name}
                        {r.isAdjustment ? <span className="ml-2 text-[11px] text-white/40">adjustment, not a product</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        {r.salesCode ? (
                          <Link href={ledgerHref(r.salesCode, period.from, period.to)} className="hover:underline" title={`Account ${r.salesCode}`}>
                            <Cents cents={r.salesCents} />
                          </Link>
                        ) : (
                          <Cents cents={r.salesCents} muted />
                        )}
                      </td>
                      <td className="px-3 py-1.5 print:hidden">
                        {r.isAdjustment ? null : (
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 rounded-full bg-white/[0.05]">
                              <div className="h-2 rounded-full bg-[var(--admin-gold)]/80" style={{ width: `${r.shareTenths / 10}%` }} />
                            </div>
                            <span className="w-11 text-right text-[11px] tabular-nums text-white/55">{pctText(r.shareTenths)}</span>
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right text-white/70">
                        {r.cogsCode ? (
                          <Link href={ledgerHref(r.cogsCode, period.from, period.to)} className="hover:underline" title={`Account ${r.cogsCode}`}>
                            <Cents cents={r.cogsCents} muted />
                          </Link>
                        ) : (
                          <Cents cents={r.cogsCents} muted />
                        )}
                      </td>
                      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right font-semibold">
                        <Cents cents={r.grossProfitCents} strong />
                      </td>
                      <td className={`px-3 py-1.5 text-right tabular-nums ${marginTone(r.marginTenths)}`}>{pctText(r.marginTenths)}</td>
                    </tr>
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                    <td className="px-3 py-2.5">Total</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={c.totals.salesCents} strong />
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-white/55 print:hidden">100%</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={c.totals.cogsCents} strong />
                    </td>
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right text-base">
                      <Cents cents={c.totals.grossProfitCents} strong />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{pctText(c.totals.marginTenths)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-4 text-xs text-white/45 print:hidden">
            Each category is one Sales account and its matching Cost of Goods account in your chart. Margin = gross profit ÷ sales. The totals match Gross
            Profit on the{" "}
            <Link href={`/admin/books/reports/pl-by-month?${new URLSearchParams({ period: "custom", from: period.from, to: period.to }).toString()}`} className="underline hover:text-white">
              Profit &amp; Loss
            </Link>
            . Click an amount to see its entries.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function marginTone(t: number | null): string {
  if (t === null) return "text-white/40";
  if (t < 0) return "text-orange-300";
  if (t >= 450) return "text-emerald-300";
  return "text-white/75";
}
