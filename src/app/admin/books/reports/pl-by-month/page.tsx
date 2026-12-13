/**
 * /admin/books/reports/pl-by-month   (P5 — bible 16 §16.6)
 *
 * PROFIT & LOSS BY MONTH — QuickBooks' "Profit and Loss by Month": one column
 * per month plus a Total column. Posted lines only. Tie-out: the months must
 * add to the total, or the page says so.
 */
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { entityParams, reportEntity, resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildPlColumns, monthColumns, monthsTieToTotal } from "@/lib/accounting/reports/pl-columns-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { PlColumnsTable } from "@/components/admin/books/PlColumnsTable";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/pl-by-month";

export default async function PlByMonthPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  // By-month defaults to the year so far (QBO default for this report).
  const period = resolvePeriod(pacificToday(), { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const entity = reportEntity(sp.entity);

  const source = await loadPlSource(entity, period.from, period.to);
  const columns = monthColumns(period.from, period.to);
  const report = source.ok
    ? buildPlColumns({ lines: source.lines, accounts: source.accounts, columns, totalSpan: { from: period.from, to: period.to } })
    : null;
  const problems = report ? [...report.problems] : [];
  if (report && !monthsTieToTotal(report)) problems.push("The months do not add up to the total. Do not rely on this report until this is fixed.");
  if (columns.length === 24) problems.push("Only the first 24 months are shown. Pick a shorter period to see the rest.");

  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "pl_by_month", from: period.from, to: period.to, ...entityParams(entity) }).toString()}`;

  return (
    <ReportFrame
      title="Profit & Loss by Month"
      subtitle="How much you sold, what it cost, and what was left — month by month."
      period={period}
      basePath={BASE}
      entitySwitch={entity}
      extraParams={entityParams(entity)}
      csvHref={report ? csv : undefined}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : report ? (
        <>
          <ReportProblems problems={problems} />
          <PlColumnsTable report={report} entity={entity} showTotal totalLabel="Total" totalSpan={{ from: period.from, to: period.to }} />
          <p className="mt-4 text-xs text-white/45 print:hidden">
            Posted entries only (drafts waiting to post are not included). Click any amount to see the transactions behind it.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}
