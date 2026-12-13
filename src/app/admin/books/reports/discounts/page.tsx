/**
 * /admin/books/reports/discounts   (PR-7 — bible 16 §16.6, BK17)
 *
 * GROSS SALES vs DISCOUNTS & LOYALTY — "how much did discounts cost us?"
 * Shelf price against what customers actually paid, split into register
 * discounts and loyalty rewards, by day or month. Discount figures are the
 * register's own receipt totals for BOOKED sales; "customers paid" is the till
 * line in the books. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildSalesSummary, defaultGroupBy, salesRowLabel, type SalesGroupBy } from "@/lib/accounting/reports/sales-core";
import { loadSalesSource } from "@/lib/accounting/reports/sales-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, SalesTabs, StatCard, pctText } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/discounts";

const share = (part: number, whole: number) => (whole > 0 ? Math.round((part * 1000) / whole) : null);

export default async function DiscountsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const groupBy: SalesGroupBy = sp.by === "day" || sp.by === "month" ? sp.by : defaultGroupBy(period.from, period.to);

  const source = await loadSalesSource("greenway", period.from, period.to);
  const s = source.ok ? buildSalesSummary({ lines: source.lines, orders: source.orders, from: period.from, to: period.to, groupBy }) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "discounts", from: period.from, to: period.to, by: groupBy }).toString()}`;
  const byHref = (by: SalesGroupBy) => `${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, by }).toString()}`;
  const t = s?.totals;
  const off = t ? t.discountCents + t.loyaltyCents : 0;
  const maxOff = s ? Math.max(1, ...s.rows.map((r) => r.discountCents + r.loyaltyCents)) : 1;

  return (
    <ReportFrame
      title="Gross Sales vs Discounts & Loyalty"
      subtitle="How much shelf price you gave away — through register discounts and loyalty rewards."
      period={period}
      basePath={BASE}
      extraParams={sp.by ? { by: groupBy } : undefined}
      csvHref={s ? csv : undefined}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SalesTabs active="discounts" from={period.from} to={period.to} />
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
        <RefusalNotice refusal={source.refusal} />
      ) : s && t ? (
        <>
          <ReportProblems problems={[...s.problems.filter((p) => !p.includes("do not balance") && !p.includes("does not balance")), ...(source.ordersRead ? [] : ["The register's discount figures could not be read just now. Try again in a minute."])]} />

          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Shelf price" cents={t.shelfCents} hint="What the items were marked at, tax included." />
            <StatCard
              label="Register discounts"
              cents={t.discountCents}
              hint={`${t.discountOrders.toLocaleString("en-US")} of ${t.orders.toLocaleString("en-US")} orders · ${pctText(share(t.discountCents, t.shelfCents))} of shelf`}
            />
            <StatCard
              label="Loyalty rewards"
              cents={t.loyaltyCents}
              hint={`${t.loyaltyOrders.toLocaleString("en-US")} orders used a reward · ${pctText(share(t.loyaltyCents, t.shelfCents))} of shelf`}
            />
            <StatCard label="Total given away" cents={off} hint={`${pctText(s.discountShareTenths)} of shelf price`} gold />
          </div>

          {t.shelfCents > 0 ? (
            <div className="mb-6 rounded-xl border border-white/10 bg-white/[0.02] p-4 print:border-black/20">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-white/45 print:text-black/60">Every $100 of shelf price</p>
              <div className="flex h-5 overflow-hidden rounded-full bg-white/[0.04]">
                <div className="bg-emerald-400/70" style={{ width: `${(t.paidCents * 100) / t.shelfCents}%` }} title="Customers paid" />
                <div className="bg-orange-400/70" style={{ width: `${(t.discountCents * 100) / t.shelfCents}%` }} title="Register discounts" />
                <div className="bg-[var(--admin-gold)]" style={{ width: `${(t.loyaltyCents * 100) / t.shelfCents}%` }} title="Loyalty rewards" />
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-white/70 print:text-black/70">
                <Legend tone="bg-emerald-400/70" label="Customers paid" value={dollarsOf100(t.paidCents, t.shelfCents)} />
                <Legend tone="bg-orange-400/70" label="Register discounts" value={dollarsOf100(t.discountCents, t.shelfCents)} />
                <Legend tone="bg-[var(--admin-gold)]" label="Loyalty rewards" value={dollarsOf100(t.loyaltyCents, t.shelfCents)} />
              </div>
            </div>
          ) : null}

          {s.rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No register sales are booked in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">{groupBy === "day" ? "Day" : "Month"}</th>
                    <th className="px-3 py-2 text-right font-medium">Shelf price</th>
                    <th className="px-3 py-2 text-right font-medium">Discounts</th>
                    <th className="px-3 py-2 text-right font-medium">Loyalty</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Given away</th>
                    <th className="px-3 py-2 text-right font-medium">% off</th>
                    <th className="w-32 px-3 py-2 print:hidden" aria-label="Size" />
                    <th className="border-l border-white/10 px-3 py-2 text-right font-medium">Customers paid</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => {
                    const o = r.discountCents + r.loyaltyCents;
                    return (
                      <tr key={r.key} className="border-b border-white/[0.05] hover:bg-white/[0.03]">
                        <td className="whitespace-nowrap px-3 py-1.5 text-white/85">{salesRowLabel(r, groupBy)}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">
                          <Cents cents={r.shelfCents} muted />
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">
                          <Cents cents={r.discountCents} muted />
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">
                          <Cents cents={r.loyaltyCents} muted />
                        </td>
                        <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right font-semibold">
                          <Cents cents={o} muted strong />
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-white/70">{pctText(share(o, r.shelfCents))}</td>
                        <td className="px-3 py-1.5 print:hidden">
                          <div className="h-2 rounded-full bg-white/[0.05]">
                            <div className="h-2 rounded-full bg-orange-400/60" style={{ width: `${(o * 100) / maxOff}%` }} />
                          </div>
                        </td>
                        <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right text-white/80">
                          <Cents cents={r.paidCents} muted />
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                    <td className="px-3 py-2.5">Total</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={t.shelfCents} strong />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={t.discountCents} strong />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={t.loyaltyCents} strong />
                    </td>
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right text-base">
                      <Cents cents={off} strong />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{pctText(s.discountShareTenths)}</td>
                    <td className="print:hidden" />
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right">
                      <Cents cents={t.paidCents} strong />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-4 text-xs text-white/45 print:hidden">
            Shelf price = customers paid + discounts + loyalty. “Register discounts” are price changes made at the register (deals, staff and manager
            discounts); “Loyalty rewards” are points and codes customers redeemed. Prices include tax. For the money that reached the books, see the{" "}
            <Link href={`/admin/books/reports/sales-summary?${new URLSearchParams({ period: "custom", from: period.from, to: period.to }).toString()}`} className="underline hover:text-white">
              Sales Summary
            </Link>
            .
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function dollarsOf100(part: number, whole: number): string {
  return formatCents(Math.round((part * 10000) / whole));
}

function Legend({ tone, label, value }: { tone: string; label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${tone}`} />
      {label} <strong className="tabular-nums text-white print:text-black">{value}</strong>
    </span>
  );
}
