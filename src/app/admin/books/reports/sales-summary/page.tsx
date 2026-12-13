/**
 * /admin/books/reports/sales-summary   (PR-7 — bible 16 §16.6)
 *
 * SALES SUMMARY — QuickBooks' "Sales by Day / Month": shelf price, discounts,
 * loyalty, what customers paid, the two trust taxes and the sales you keep.
 * From posted register sales (500xx, 32000, 32100, tills) plus the register's
 * own discount figures. Each row proves: customers paid = sales + taxes.
 * Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildSalesSummary, defaultGroupBy, salesRowLabel, type SalesGroupBy, type SalesRow } from "@/lib/accounting/reports/sales-core";
import { loadSalesSource } from "@/lib/accounting/reports/sales-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, SalesTabs, StatCard, TieBox, pctText } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/sales-summary";

export default async function SalesSummaryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const groupBy: SalesGroupBy = sp.by === "day" || sp.by === "month" ? sp.by : defaultGroupBy(period.from, period.to);

  const source = await loadSalesSource("greenway", period.from, period.to);
  const s = source.ok ? buildSalesSummary({ lines: source.lines, orders: source.orders, from: period.from, to: period.to, groupBy }) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "sales_summary", from: period.from, to: period.to, by: groupBy }).toString()}`;
  const byHref = (by: SalesGroupBy) => `${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, by }).toString()}`;
  const dayLedger = (r: SalesRow) => `/admin/books/ledger?${new URLSearchParams({ entity: "greenway", account: "10110", from: r.from, to: r.to }).toString()}`;
  const showRefunds = !!s && s.totals.refundCents !== 0;
  const taxes = s ? s.totals.exciseCents + s.totals.salesTaxCents : 0;

  return (
    <ReportFrame
      title="Sales Summary"
      subtitle="What you sold, what customers paid, and how much of that is tax you hold for the state."
      period={period}
      basePath={BASE}
      extraParams={sp.by ? { by: groupBy } : undefined}
      csvHref={s ? csv : undefined}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SalesTabs active="summary" from={period.from} to={period.to} />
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
      ) : s ? (
        <>
          <ReportProblems problems={[...s.problems, ...(source.ordersRead ? [] : ["The register's discount figures could not be read just now, so shelf price and discounts show as zero. The money totals are still right."])]} />

          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Customers paid" cents={s.totals.paidCents} hint="Everything that went into the tills, tax included." />
            <StatCard label="Taxes collected" cents={taxes} hint="Excise + sales tax. Not yours — it goes to the state." />
            <StatCard label="Your sales" cents={s.totals.netSalesCents} hint="What you keep before cost of goods." gold />
            <StatCard
              label="Orders"
              value={s.totals.orders.toLocaleString("en-US")}
              hint={s.totals.orders ? `Average order ${formatCents(s.avgOrderCents)} paid` : "No sales in this period."}
            />
          </div>

          {s.totals.orders > 0 ? (
            <div className="mb-6 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm print:border-black/20">
              <p className="mb-3 text-xs font-medium uppercase tracking-wide text-white/45 print:text-black/60">How a sale breaks down</p>
              <Waterfall
                steps={[
                  { label: "Shelf price", cents: s.totals.shelfCents, tone: "base" },
                  { label: "Discounts", cents: -s.totals.discountCents, tone: "minus" },
                  { label: "Loyalty", cents: -s.totals.loyaltyCents, tone: "minus" },
                  { label: "Customers paid", cents: s.totals.paidCents, tone: "sub" },
                  { label: "Excise tax (37%)", cents: -s.totals.exciseCents, tone: "minus" },
                  { label: "Sales tax", cents: -s.totals.salesTaxCents, tone: "minus" },
                  ...(showRefunds ? [{ label: "Refunds", cents: s.totals.refundCents, tone: "minus" as const }] : []),
                  { label: "Your sales", cents: s.totals.netSalesCents, tone: "total" },
                ]}
              />
              <p className="mt-3 text-xs text-white/50 print:text-black/60">
                Discounts and loyalty took {pctText(s.discountShareTenths)} off shelf price. Washington register prices include tax, so the taxes come out of what
                customers paid.
              </p>
            </div>
          ) : null}

          {s.rows.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No register sales are booked in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">{groupBy === "day" ? "Day" : "Month"}</th>
                    <th className="px-3 py-2 text-right font-medium">Orders</th>
                    <th className="px-3 py-2 text-right font-medium">Shelf price</th>
                    <th className="px-3 py-2 text-right font-medium">Discounts</th>
                    <th className="px-3 py-2 text-right font-medium">Loyalty</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-medium">Customers paid</th>
                    {showRefunds ? <th className="px-3 py-2 text-right font-medium">Refunds</th> : null}
                    <th className="px-3 py-2 text-right font-medium">Excise tax</th>
                    <th className="px-3 py-2 text-right font-medium">Sales tax</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Your sales</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr key={r.key} className={`border-b border-white/[0.05] hover:bg-white/[0.03] ${r.ties ? "" : "bg-orange-400/[0.06]"}`}>
                      <td className="whitespace-nowrap px-3 py-1.5 text-white/85">
                        {salesRowLabel(r, groupBy)}
                        {r.ties ? null : <span className="ml-2 text-[11px] text-orange-300">does not balance</span>}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-white/70">{r.orders.toLocaleString("en-US")}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <Cents cents={r.shelfCents} muted />
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <Cents cents={r.discountCents} muted negative />
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">
                        <Cents cents={r.loyaltyCents} muted negative />
                      </td>
                      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
                        <Link href={dayLedger(r)} className="hover:underline" title="See the till entries">
                          <Cents cents={r.paidCents} />
                        </Link>
                      </td>
                      {showRefunds ? (
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">
                          <Cents cents={r.refundCents} muted />
                        </td>
                      ) : null}
                      <td className="whitespace-nowrap px-3 py-1.5 text-right text-white/70">
                        <Cents cents={r.exciseCents} muted />
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right text-white/70">
                        <Cents cents={r.salesTaxCents} muted />
                      </td>
                      <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right font-semibold">
                        <Cents cents={r.netSalesCents} strong />
                      </td>
                    </tr>
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                    <td className="px-3 py-2.5">Total</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{s.totals.orders.toLocaleString("en-US")}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={s.totals.shelfCents} strong />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={s.totals.discountCents} negative />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={s.totals.loyaltyCents} negative />
                    </td>
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right">
                      <Cents cents={s.totals.paidCents} strong />
                    </td>
                    {showRefunds ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <Cents cents={s.totals.refundCents} />
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={s.totals.exciseCents} strong />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Cents cents={s.totals.salesTaxCents} strong />
                    </td>
                    <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right text-base">
                      <Cents cents={s.totals.netSalesCents} strong />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {s.rows.length ? (
            <TieBox ok={s.totals.ties}>
              Customers paid <strong className="text-white print:text-black">{formatCents(s.totals.paidCents + s.totals.refundCents)}</strong> = your sales{" "}
              <strong className="text-white print:text-black">{formatCents(s.totals.netSalesCents)}</strong> + taxes{" "}
              <strong className="text-white print:text-black">{formatCents(taxes)}</strong>
              {s.totals.ties ? ", on every row." : "."}{" "}
              {s.otherSalesCents !== 0 ? (
                <>
                  The{" "}
                  <Link href={`/admin/books/reports/pl-by-month?${new URLSearchParams({ period: "custom", from: period.from, to: period.to }).toString()}`} className="underline hover:text-white print:hidden">
                    Profit & Loss
                  </Link>{" "}
                  also counts {s.otherSales.map((o) => `${o.name.replace(/^Sales\s*[—–-]\s*/, "")} ${formatCents(o.cents)}`).join(", ")} (not from the register), so its Sales total is{" "}
                  <strong className="text-white print:text-black">{formatCents(s.totals.netSalesCents + s.otherSalesCents)}</strong>.
                </>
              ) : (
                <>
                  Your sales match the Sales lines on the{" "}
                  <Link href={`/admin/books/reports/pl-by-month?${new URLSearchParams({ period: "custom", from: period.from, to: period.to }).toString()}`} className="underline hover:text-white print:hidden">
                    Profit & Loss
                  </Link>
                  .
                </>
              )}
            </TieBox>
          ) : null}
          <p className="mt-3 text-xs text-white/45 print:hidden">
            Shelf price and discounts come from the register&apos;s own receipt totals; every other column comes from the posted books. Click an amount in
            “Customers paid” to see the till entries for that {groupBy}.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

type Step = { label: string; cents: number; tone: "base" | "minus" | "sub" | "total" };

/** A horizontal "bridge": each step is a bar sized against the shelf price. */
function Waterfall({ steps }: { steps: Step[] }) {
  const max = Math.max(1, ...steps.map((st) => Math.abs(st.cents)));
  return (
    <div className="space-y-1.5">
      {steps.map((st) => {
        const w = Math.max(0.5, (Math.abs(st.cents) * 100) / max);
        const bar =
          st.tone === "minus" ? "bg-orange-400/60" : st.tone === "total" ? "bg-[var(--admin-gold)]" : st.tone === "sub" ? "bg-emerald-400/70" : "bg-white/35";
        const strong = st.tone === "sub" || st.tone === "total";
        return (
          <div key={st.label} className="grid grid-cols-[150px_1fr_120px] items-center gap-3">
            <span className={`text-xs ${strong ? "font-semibold text-white" : "text-white/65"} print:text-black`}>{st.label}</span>
            <div className="h-3 rounded-full bg-white/[0.04] print:bg-black/5">
              <div className={`h-3 rounded-full ${bar}`} style={{ width: `${w}%` }} />
            </div>
            <span className={`text-right text-xs tabular-nums ${strong ? "font-semibold text-white" : st.tone === "minus" ? "text-orange-300/90" : "text-white/80"} print:text-black`}>
              {st.tone === "minus" && st.cents !== 0 ? `(${formatCents(Math.abs(st.cents))})` : formatCents(st.cents)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
