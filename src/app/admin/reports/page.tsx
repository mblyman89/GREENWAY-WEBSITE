import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { StatCard } from "@/components/admin/StatCard";
import { formatMinorCurrency } from "@/lib/leafly/format";
import { BarList, StatusBar, REPORT_COLORS } from "@/components/admin/reports/Charts";
import {
  OrdersTrendChart,
  LoyaltyTrendChart,
  StatusDonut,
} from "@/components/admin/reports/InteractiveReportCharts";
import {
  getOrdersReport,
  getLoyaltyReport,
  getInventoryHealthReport,
  getPromotionsReport,
} from "@/lib/reports/analytics";
import { isAiConfigured } from "@/lib/reports/ai-insights";
import { ReportInsightsPanel } from "@/components/admin/reports/ReportInsightsPanel";
import { ExportButtons } from "@/components/admin/reports/ExportButtons";
import { can } from "@/lib/auth/roles";
import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
import { getLastYearComparison, type LastYearResult } from "@/lib/reports/last-year";
import { LastYearPanel } from "@/components/admin/reports/LastYearPanel";

export const dynamic = "force-dynamic";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[#0d0d0d] p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-black uppercase tracking-[0.14em] text-white/70">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default async function ReportsOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; compare?: string }>;
}) {
  const session = await requirePermission("reports.view");
  const sp = await searchParams;
  const days = [7, 30, 90].includes(Number(sp.range)) ? Number(sp.range) : 30;
  // CVB-10: optional "Same period last year"; the Cultivera part is owner only (cultivera.benchmark).
  const compare = sp.compare === "ly";
  const canSeeCultivera = can(session.profile.role, "cultivera.benchmark");

  if (!isSupabaseServiceConfigured) {
    return (
      <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] p-5 text-sm text-[var(--admin-gold)]">
        The database isn&apos;t fully set up yet. Once your administrator finishes the one-time
        setup and you have orders, loyalty signups, and a published menu, live reports will appear
        here automatically.
      </div>
    );
  }

  const today = pacificToday();
  const noComparison: LastYearResult = { comparison: null, error: null };
  const [orders, loyalty, inventory, promos, lastYear] = await Promise.all([
    getOrdersReport(days),
    getLoyaltyReport(days),
    getInventoryHealthReport(),
    getPromotionsReport(),
    compare ? getLastYearComparison(addPacificDays(today, -(days - 1)), today, canSeeCultivera) : Promise.resolve(noComparison),
  ]);

  return (
    <div className="space-y-5">
      {/* Date range filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-bold uppercase tracking-[0.1em] text-white/40">Range:</span>
          {RANGES.map((r) => (
            <Link
              key={r.days}
              href={`/admin/reports?range=${r.days}${compare ? "&compare=ly" : ""}`}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] transition ${
                days === r.days
                  ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-black"
                  : "border-white/15 bg-white/5 text-white/60 hover:text-white"
              }`}
            >
              {r.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            data-testid="compare-ly"
            href={`/admin/reports?range=${days}${compare ? "" : "&compare=ly"}`}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] transition ${
              compare ? "border-[var(--admin-gold)] bg-[var(--admin-gold)] text-black" : "border-white/15 bg-white/5 text-white/60 hover:text-white"
            }`}
          >
            {compare ? "Hide last year" : "Compare with last year"}
          </Link>
          <ExportButtons baseHref={`/admin/reports/export?range=${days}`} />
        </div>
      </div>

      {compare && <LastYearPanel comparison={lastYear.comparison} error={lastYear.error} />}

      {/* AI insights briefing */}
      {can(session.profile.role, "financials.view") ? <ReportInsightsPanel days={days} aiEnabled={isAiConfigured} /> : null}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Orders" value={orders.totalOrders} hint={`Last ${days} days`} />
        <StatCard
          label="Gross (completed orders)"
          value={formatMinorCurrency(orders.grossMinorUnits)}
          accent="green"
        />
        <StatCard label="Avg order (AOV)" value={formatMinorCurrency(orders.avgOrderMinorUnits)} accent="gold" />
        <StatCard label="Avg items / order" value={orders.avgItemsPerOrder} />
      </div>

      {/* Orders charts */}
      <OrdersTrendChart
        ordersByDay={orders.ordersByDay}
        revenueByDayMajor={orders.revenueByDay.map((p) => ({ date: p.date, value: p.value / 100 }))}
      />

      <Section title="Order status breakdown">
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <StatusBar
            segments={[
              { label: "New", value: orders.statusCounts.new, color: REPORT_COLORS.ORANGE },
              { label: "Acknowledged", value: orders.statusCounts.acknowledged, color: REPORT_COLORS.GOLD },
              { label: "Preparing", value: orders.statusCounts.preparing, color: "#9ad97f" },
              { label: "Ready", value: orders.statusCounts.ready, color: REPORT_COLORS.GREEN },
              { label: "Completed", value: orders.statusCounts.completed, color: "#4b7a52" },
              { label: "Cancelled", value: orders.cancelledOrders, color: "#b34b4b" },
              { label: "No-show", value: orders.noShowOrders, color: "#7a3b3b" },
            ]}
          />
          <StatusDonut
            segments={[
              { name: "New", value: orders.statusCounts.new, color: REPORT_COLORS.ORANGE },
              { name: "Acknowledged", value: orders.statusCounts.acknowledged, color: REPORT_COLORS.GOLD },
              { name: "Preparing", value: orders.statusCounts.preparing, color: "#9ad97f" },
              { name: "Ready", value: orders.statusCounts.ready, color: REPORT_COLORS.GREEN },
              { name: "Completed", value: orders.statusCounts.completed, color: "#4b7a52" },
              { name: "Cancelled", value: orders.cancelledOrders, color: "#b34b4b" },
              { name: "No-show", value: orders.noShowOrders, color: "#7a3b3b" },
            ]}
          />
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Top products (by units)">
          <BarList data={orders.topProducts} color={REPORT_COLORS.GREEN} />
        </Section>
        <Section title="Top brands (by units sold)">
          <BarList data={orders.topBrands} color={REPORT_COLORS.GOLD} />
        </Section>
      </div>

      {/* Loyalty */}
      <Section
        title="Loyalty signups"
        action={
          <Link href="/admin/loyalty-signups" className="text-xs font-bold text-[var(--admin-accent)] hover:underline">
            Open queue →
          </Link>
        }
      >
        <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
          <LoyaltyTrendChart signupsByDay={loyalty.signupsByDay} />
          <div className="space-y-3">
            <StatusBar
              segments={[
                { label: "New", value: loyalty.newCount, color: REPORT_COLORS.GOLD },
                { label: "Entered", value: loyalty.enteredCount, color: REPORT_COLORS.GREEN },
                { label: "Duplicate", value: loyalty.duplicateCount, color: REPORT_COLORS.ORANGE },
                { label: "Archived", value: loyalty.archivedCount, color: "#555" },
              ]}
            />
            <p className="text-xs text-white/50">
              {loyalty.total} signups · {loyalty.dedupeFlagged} flagged as possible duplicates
            </p>
          </div>
        </div>
      </Section>

      {/* Inventory health */}
      <Section
        title="Inventory health (published menu)"
        action={
          <Link href="/admin/menu-imports" className="text-xs font-bold text-[var(--admin-accent)] hover:underline">
            Menu imports →
          </Link>
        }
      >
        {!inventory.hasPublishedMenu ? (
          <p className="text-sm text-white/40">No published menu version yet.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Mini label="Items" value={inventory.totalItems} />
              <Mini label="Out of stock" value={inventory.outOfStock} warn={inventory.outOfStock > 0} />
              <Mini label="Low stock" value={inventory.lowStock} warn={inventory.lowStock > 0} />
              <Mini label="Zero price" value={inventory.zeroPrice} warn={inventory.zeroPrice > 0} />
              <Mini label="No description" value={inventory.missingDescription} warn={inventory.missingDescription > 0} />
              <Mini label="Susp. potency" value={inventory.suspiciousPotency} warn={inventory.suspiciousPotency > 0} />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-white/40">
                  Items per category
                </p>
                <BarList data={inventory.topCategoriesByCount} color={REPORT_COLORS.GREEN} />
              </div>
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-white/40">
                  Items per brand (top 10)
                </p>
                <BarList data={inventory.topBrandsByCount} color={REPORT_COLORS.GOLD} />
              </div>
            </div>
          </>
        )}
      </Section>

      {/* Promotions */}
      <Section
        title="Promotions"
        action={
          <Link href="/admin/promotions" className="text-xs font-bold text-[var(--admin-accent)] hover:underline">
            Manage →
          </Link>
        }
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Mini label="Published" value={promos.published} />
          <Mini label="Scheduled" value={promos.scheduled} />
          <Mini label="Draft" value={promos.draft} />
          <Mini label="Archived" value={promos.archived} />
        </div>
      </Section>
    </div>
  );
}

function Mini({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
  return (
    <div
      className={`rounded-xl border p-3 ${
        warn ? "border-[var(--admin-orange)]/40 bg-[var(--admin-orange)]/5" : "border-white/10 bg-black/30"
      }`}
    >
      <p className="text-[0.62rem] font-bold uppercase tracking-[0.1em] text-white/40">{label}</p>
      <p className={`mt-1 text-2xl font-black ${warn ? "text-[var(--admin-orange)]" : "text-white"}`}>{value}</p>
    </div>
  );
}
