/**
 * src/app/admin/reports/tax/page.tsx  (Run 4 / Slice 16)
 *
 * The "Tax" tab — WSLCB excise (37% cannabis-only) + DOR retail sales tax
 * (state + local, at each sale day's rate). Monthly summary, per-category breakdown,
 * and a printable / CSV export for filing.
 */
import { partialRefundNote } from "@/lib/tax/return-deductions-core";
import { ExportButtons } from "@/components/admin/reports/ExportButtons";
import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { StatCard } from "@/components/admin/StatCard";
import { formatMinorCurrency } from "@/lib/leafly/format";
import { ReportTable, type ReportColumn } from "@/components/admin/reports/ReportTable";
import { DateRangePicker } from "@/components/admin/reports/DateRangePicker";
import { resolveRange } from "@/lib/reports/range";
import {
  getWaTaxReport,
  type WaTaxMonthRow,
  type WaTaxCategoryRow,
  type WaTaxTypeRow,
} from "@/lib/reports/wa-tax";
import { getBoTaxReport } from "@/lib/reports/bo-tax-report";
import { merchSalesReport } from "@/lib/merch/merch-reports-core";
import { loadMerchSales } from "@/lib/merch/merch-reports-server";
// SLICE 78: DB-backed category labels (owner renames propagate to reports).
import { getCategoryLabeler } from "@/lib/pos/category-registry";

export const dynamic = "force-dynamic";

function Section({
  title,
  subtitle,
  exportHref,
  children,
}: {
  title: string;
  subtitle?: string;
  exportHref?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-[0.14em] text-white/80">{title}</h2>
          {subtitle ? <p className="mt-1 text-xs text-white/40">{subtitle}</p> : null}
        </div>
        {exportHref ? <ExportButtons baseHref={exportHref} /> : null}
      </div>
      {children}
    </section>
  );
}

const monthColumns: ReportColumn<WaTaxMonthRow & Record<string, unknown>>[] = [
  { key: "label", header: "Month", emphasis: true },
  { key: "cannabisBaseMinor", header: "Cannabis sales", align: "right", render: (r) => formatMinorCurrency(r.cannabisBaseMinor) },
  { key: "nonCannabisBaseMinor", header: "Non-cannabis sales", align: "right", render: (r) => formatMinorCurrency(r.nonCannabisBaseMinor) },
  { key: "salesTaxMinor", header: "Sales tax", align: "right", render: (r) => formatMinorCurrency(r.salesTaxMinor) },
  { key: "exciseTaxMinor", header: "Excise (37%)", align: "right", emphasis: true, render: (r) => formatMinorCurrency(r.exciseTaxMinor) },
  { key: "totalTaxMinor", header: "Total tax", align: "right", emphasis: true, render: (r) => formatMinorCurrency(r.totalTaxMinor) },
  { key: "returns", header: "Returns (deduct)", align: "right", render: (r) => formatMinorCurrency(r.returns.baseMinor) },
];

const catColumnsFor = (categoryLabel: (s: string) => string): ReportColumn<WaTaxCategoryRow & Record<string, unknown>>[] => [
  { key: "category", header: "Category", emphasis: true, render: (r) => categoryLabel(r.category) },
  { key: "isCannabis", header: "Cannabis?", render: (r) => (r.isCannabis ? "Yes" : "No") },
  { key: "baseMinor", header: "Taxable sales", align: "right", render: (r) => formatMinorCurrency(r.baseMinor) },
  { key: "salesTaxMinor", header: "Sales tax", align: "right", render: (r) => formatMinorCurrency(r.salesTaxMinor) },
  { key: "exciseTaxMinor", header: "Excise", align: "right", emphasis: true, render: (r) => formatMinorCurrency(r.exciseTaxMinor) },
  { key: "units", header: "Units", align: "right", render: (r) => r.units.toLocaleString() },
];

const typeColumns: ReportColumn<WaTaxTypeRow & Record<string, unknown>>[] = [
  { key: "type", header: "Type", emphasis: true },
  { key: "isCannabis", header: "Cannabis?", render: (r) => (r.isCannabis ? "Yes" : "No") },
  { key: "baseMinor", header: "Taxable sales", align: "right", render: (r) => formatMinorCurrency(r.baseMinor) },
  { key: "salesTaxMinor", header: "Sales tax", align: "right", render: (r) => formatMinorCurrency(r.salesTaxMinor) },
  { key: "exciseTaxMinor", header: "Excise", align: "right", emphasis: true, render: (r) => formatMinorCurrency(r.exciseTaxMinor) },
  { key: "units", header: "Units", align: "right", render: (r) => r.units.toLocaleString() },
];

// Non-cannabis-only category rows for the dedicated taxable non-cannabis section.
const nonCannabisCatColumnsFor = (categoryLabel: (s: string) => string): ReportColumn<WaTaxCategoryRow & Record<string, unknown>>[] => [
  { key: "category", header: "Category", emphasis: true, render: (r) => categoryLabel(r.category) },
  { key: "baseMinor", header: "Taxable sales", align: "right", render: (r) => formatMinorCurrency(r.baseMinor) },
  { key: "salesTaxMinor", header: "Sales tax", align: "right", emphasis: true, render: (r) => formatMinorCurrency(r.salesTaxMinor) },
  { key: "units", header: "Units", align: "right", render: (r) => r.units.toLocaleString() },
];

export default async function TaxReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string; year?: string }>;
}) {
  await requirePermission("reports.view");
  const sp = await searchParams;
  const range = resolveRange(sp);

  if (!isSupabaseServiceConfigured) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-white/50">
        Supabase isn’t configured in this environment, so tax data is unavailable.
      </div>
    );
  }

  // PERF2 round 4: the report and the category labels are read together.
  const categoryLabelP = getCategoryLabeler();
  const merchP = loadMerchSales().then(
    (board) => ({ board, report: merchSalesReport(board.orders, range) }),
    (e: unknown) => ({ board: null, report: null, error: e instanceof Error ? e.message : String(e) }),
  );
  const report = await getWaTaxReport(range.fromISO, range.toISO);
  const [bo, merch] = await Promise.all([
    getBoTaxReport({ retailBaseCents: Math.max(0, report.totalBaseMinor - report.returns.baseMinor), fromDate: range.fromDate, toDate: range.toDate }),
    merchP,
  ]);
  // SLICE 78: owner's live category labels (renames at Settings → Types show here).
  const categoryLabel = await categoryLabelP;
  const catColumns = catColumnsFor(categoryLabel);
  const nonCannabisCatColumns = nonCannabisCatColumnsFor(categoryLabel);
  const qs = `from=${range.fromISO.slice(0, 10)}&to=${range.toISO.slice(0, 10)}`;

  return (
    <div className="space-y-5">
      <DateRangePicker />

      {/* Rate banner */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-5 py-3 text-xs text-white/50">
        Rates in effect: <span className="font-bold text-white/80">{report.exciseRatePct.toFixed(2)}%</span> cannabis
        excise · <span className="font-bold text-white/80">{report.rateText.combined}</span> retail sales
        tax (state {report.rateText.state} + local {report.rateText.local})
        {report.settings.medicalEndorsement ? " · medical endorsement: ON" : ""}
      </div>

      {/* Headline KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Cannabis excise (37%)"
          value={formatMinorCurrency(report.exciseTaxMinor)}
          hint="WSLCB excise return"
          accent="green"
        />
        <StatCard
          label="Retail sales tax"
          value={formatMinorCurrency(report.salesTaxMinor)}
          hint="DOR return"
          accent="gold"
        />
        <StatCard label="Total tax collected" value={formatMinorCurrency(report.totalTaxMinor)} accent="orange" />
        <StatCard
          label="Taxable cannabis sales"
          value={formatMinorCurrency(report.cannabisBaseMinor)}
          hint={`${formatMinorCurrency(report.nonCannabisBaseMinor)} non-cannabis`}
          accent="muted"
        />
      </div>

      {/* State / local split */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label={`State sales tax (${report.rateText.state})`} value={formatMinorCurrency(report.stateSalesTaxMinor)} accent="muted" />
        <StatCard label={`Local sales tax (${report.rateText.local})`} value={formatMinorCurrency(report.localSalesTaxMinor)} accent="muted" />
        <StatCard label="Orders in range" value={report.orders.toLocaleString()} accent="muted" />
      </div>

      {report.returns.count + report.returns.partialCount > 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-5 py-3 text-sm text-white/75" data-testid="returns-deduction">
          <p>
            Returns to take off the tax returns: <strong>{formatMinorCurrency(report.returns.baseMinor)}</strong> of sales, <strong>{formatMinorCurrency(report.returns.salesTaxMinor)}</strong> of
            sales tax and <strong>{formatMinorCurrency(report.returns.exciseTaxMinor)}</strong> of excise ({report.returns.count} refund{report.returns.count === 1 ? "" : "s"}). The other figures on this page are
            before returns; the B&O below is after returns.
          </p>
          {partialRefundNote(report.returns) ? <p className="mt-1 text-[var(--admin-gold)]">{partialRefundNote(report.returns)}</p> : null}
        </div>
      ) : null}

      {/* Monthly summary */}
      <Section
        title="Monthly tax summary"
        subtitle="Bucketed by calendar month — use for filing periods."
        exportHref={`/admin/reports/tax/export?view=month&${qs}`}
      >
        <ReportTable
          columns={monthColumns}
          rows={report.byMonth as (WaTaxMonthRow & Record<string, unknown>)[]}
          totals={{
            label: "Total",
            cannabisBaseMinor: formatMinorCurrency(report.cannabisBaseMinor),
            nonCannabisBaseMinor: formatMinorCurrency(report.nonCannabisBaseMinor),
            salesTaxMinor: formatMinorCurrency(report.salesTaxMinor),
            exciseTaxMinor: formatMinorCurrency(report.exciseTaxMinor),
            totalTaxMinor: formatMinorCurrency(report.totalTaxMinor),
            returns: formatMinorCurrency(report.returns.baseMinor),
          }}
          emptyLabel="No taxable sales in range."
        />
      </Section>

      {/* Category breakdown */}
      <Section
        title="Tax by category"
        subtitle="Shows which categories carry excise (cannabis) vs sales tax only."
        exportHref={`/admin/reports/tax/export?view=category&${qs}`}
      >
        <ReportTable
          columns={catColumns}
          rows={report.byCategory as (WaTaxCategoryRow & Record<string, unknown>)[]}
          totals={{
            category: "Total",
            baseMinor: formatMinorCurrency(report.totalBaseMinor),
            salesTaxMinor: formatMinorCurrency(report.salesTaxMinor),
            exciseTaxMinor: formatMinorCurrency(report.exciseTaxMinor),
          }}
          emptyLabel="No taxable sales in range."
        />
      </Section>

      {/* Tax by type (detailed POS type) */}
      <Section
        title="Tax by type"
        subtitle="Detailed POS product types — same granularity as the Sales and COGS tabs."
        exportHref={`/admin/reports/tax/export?view=type&${qs}`}
      >
        <ReportTable
          columns={typeColumns}
          rows={report.byType as (WaTaxTypeRow & Record<string, unknown>)[]}
          totals={{
            type: "Total",
            baseMinor: formatMinorCurrency(report.totalBaseMinor),
            salesTaxMinor: formatMinorCurrency(report.salesTaxMinor),
            exciseTaxMinor: formatMinorCurrency(report.exciseTaxMinor),
          }}
          emptyLabel="No taxable sales in range."
        />
      </Section>

      {/* Dedicated taxable non-cannabis section */}
      <section className="rounded-2xl border border-[#8ab4f8]/25 bg-[#8ab4f8]/[0.04] p-5">
        <div className="mb-4">
          <h2 className="text-sm font-black uppercase tracking-[0.14em] text-[#8ab4f8]">Taxable non-cannabis sales</h2>
          <p className="mt-1 text-xs text-white/50">
            Non-cannabis retail goods (accessories, apparel, etc.) carry retail{" "}
            <span className="font-bold text-white/75">sales tax only</span> — no 37% excise. Reported separately so you
            can reconcile the non-cannabis portion of your DOR return.
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard
            label="Non-cannabis taxable sales"
            value={formatMinorCurrency(report.nonCannabisBaseMinor)}
            accent="muted"
          />
          <StatCard
            label="Sales tax on non-cannabis"
            value={formatMinorCurrency(report.nonCannabisSalesTaxMinor)}
            hint={`Retail rate ${report.rateText.combined}`}
            accent="gold"
          />
          <StatCard label="Non-cannabis units" value={report.nonCannabisUnits.toLocaleString()} accent="muted" />
        </div>

        <ReportTable
          columns={nonCannabisCatColumns}
          rows={report.byCategory.filter((c) => !c.isCannabis) as (WaTaxCategoryRow & Record<string, unknown>)[]}
          totals={{
            category: "Total",
            baseMinor: formatMinorCurrency(report.nonCannabisBaseMinor),
            salesTaxMinor: formatMinorCurrency(report.nonCannabisSalesTaxMinor),
            units: report.nonCannabisUnits.toLocaleString(),
          }}
          emptyLabel="No non-cannabis taxable sales in range."
        />
      </section>

      {/* B&O (Greenway's own tax: retail + ATM surcharge) */}
      <Section
        title="B&O tax (Washington DOR)"
        subtitle="Business & Occupation tax on gross receipts - Greenway's own expense, not collected from customers. Retailing = in-store sales; Service and Other = ATM surcharge income. Rates: Settings \u2192 Tax."
        exportHref={`/admin/reports/tax/export?view=bo&${qs}`}
      >
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="B&O tax owed" value={formatMinorCurrency(bo.boTaxCents)} hint="Expense (75040)" accent="orange" />
          <StatCard label="ATM surcharge income" value={formatMinorCurrency(bo.atmSurchargeCents)} hint={`${bo.atmSettlements} settlement(s)`} accent="muted" />
          <StatCard label="Sales + excise + B&O" value={formatMinorCurrency(report.totalTaxMinor + bo.boTaxCents)} hint="Total owed to the state" accent="gold" />
          <StatCard label="In-store taxable sales" value={formatMinorCurrency(report.totalBaseMinor)} hint="Retailing B&O base" accent="muted" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[0.7rem] uppercase tracking-wider text-white/40">
                <th className="py-2 pr-3">Classification</th>
                <th className="py-2 pr-3 text-right">Gross receipts</th>
                <th className="py-2 pr-3 text-right">Rate</th>
                <th className="py-2 text-right">B&O tax</th>
              </tr>
            </thead>
            <tbody>
              {bo.lines.map((l) => (
                <tr key={l.classification} className="border-t border-white/5 text-white/80">
                  <td className="py-2 pr-3">{l.label}</td>
                  <td className="py-2 pr-3 text-right">{formatMinorCurrency(l.grossCents)}</td>
                  <td className="py-2 pr-3 text-right">{(l.rate / 1_000_000).toFixed(6)}</td>
                  <td className="py-2 text-right font-bold">{formatMinorCurrency(l.taxCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {bo.ratesFromDefaults ? (
          <p className="mt-3 text-xs text-white/40">Using the filed default rates (0.004710 / 0.015000). Enter your rates on Settings \u2192 Tax.</p>
        ) : null}
        {bo.problems.map((p) => (
          <p key={p} className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{p}</p>
        ))}
      </Section>

      {/* Online merch (separate company, separate DOR account) */}
      <Section
        title="Online merch sales tax (greenwaymerch.com)"
        subtitle="Sold by Greenway Merchandising LLC on its own website. It files its own DOR return, so these figures are NOT added to the store totals above. Full detail: Reports \u2192 Merch."
      >
        {merch.report ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Merch orders" value={merch.report.totals.orders.toLocaleString()} accent="muted" />
            <StatCard label="Merch sales (before tax)" value={formatMinorCurrency(merch.report.totals.subtotalCents - merch.report.totals.discountCents)} accent="muted" />
            <StatCard label="Sales tax collected" value={formatMinorCurrency(merch.report.totals.taxCents)} hint={merch.report.totals.taxUnknown ? `${merch.report.totals.taxUnknown} order(s) with no tax figure` : "Charged at Stripe checkout"} accent="gold" />
            <StatCard label="Merch total paid" value={formatMinorCurrency(merch.report.totals.totalCents)} accent="muted" />
          </div>
        ) : null}
        {merch.board && !merch.board.configured ? (
          <p className="text-xs text-white/40">Printful is not connected in this environment, so online merch orders cannot be read.</p>
        ) : null}
        {merch.board?.problem || ("error" in merch && merch.error) ? (
          <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {merch.board?.problem || ("error" in merch ? merch.error : "")}
          </p>
        ) : null}
      </Section>

      {(report.medicalExemptLines > 0 || report.medicalExemptUnmatchedRecords > 0) && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold uppercase tracking-widest text-white/60">
              Medical exemptions (WAC 314-55-090(2))
            </h2>
            <p className="mt-1 text-xs text-white/40">
              Exempted amounts are excluded from the collected-tax totals above and reported here separately — the
              LIQ-1295 needs both the taxable figure and the exempt deduction.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Exempt sales base"
              value={formatMinorCurrency(report.medicalExemptBaseMinor)}
              accent="muted"
            />
            <StatCard
              label="Excise exempted (37%)"
              value={formatMinorCurrency(report.medicalExemptExciseMinor)}
              accent="gold"
            />
            <StatCard
              label="Sales tax exempted"
              value={formatMinorCurrency(report.medicalExemptSalesTaxMinor)}
              accent="muted"
            />
            <StatCard label="Exempt lines" value={report.medicalExemptLines.toLocaleString()} accent="muted" />
          </div>
          {report.medicalExemptUnmatchedRecords > 0 && (
            <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              {report.medicalExemptUnmatchedRecords} exempt-sale record(s) in this range could not be matched to a sold
              line (the record&apos;s product SKU must equal the order line&apos;s product id). Those lines are still
              reported at full recreational tax — fix the records before filing.
            </p>
          )}
        </section>
      )}

      <p className="px-1 text-[0.7rem] leading-relaxed text-white/30">
        Excise is charged on cannabis products only; sales tax applies to all retail goods. Medical sales with a valid
        card are exempt from both taxes when the store holds the medical endorsement. These figures are computed from
        completed orders (register and online), including Other Inventory and keypad non-cannabis lines, and should be reconciled against your POS and CCRS submissions before filing.
      </p>
    </div>
  );
}
