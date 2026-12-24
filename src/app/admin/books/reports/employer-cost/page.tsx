/**
 * /admin/books/reports/employer-cost: what each employee really costs the store.
 *
 * Owner, 2026-12-24: "finish the remaining pieces, the eight places you
 * outlined." Gross pay plus the taxes the store pays on top. Read-only.
 */
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { costPerHourCents, EMPLOYER_TAX_COLUMNS, hoursText, type PayTotals } from "@/lib/payroll/payroll-reports-core";
import { loadPayrollReport } from "@/lib/payroll/payroll-reports-store";
import { pacificToday } from "@/lib/reports/timezone";
import { NoPayRuns, payrollCsvHref, PayrollReportTabs, ReadFailed, td, th } from "@/components/admin/books/PayrollReportBits";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { StatCard } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

export default async function EmployerCostPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const read = await loadPayrollReport(period.from, period.to);
  const r = read.ok ? read.value : null;
  const taxes = EMPLOYER_TAX_COLUMNS.filter((c) => r !== null && r.total.employerTaxes[c.key] !== 0);
  const cells = (t: PayTotals) => {
    const per = costPerHourCents(t);
    return (
      <>
        <td className={td}>{hoursText(t.hundredthHours)}</td>
        <td className={td}>{formatCents(t.grossCents)}</td>
        {taxes.map((c) => (
          <td key={c.key} className={td}>
            {formatCents(t.employerTaxes[c.key])}
          </td>
        ))}
        <td className={td + " font-semibold"}>{formatCents(t.employerCostCents)}</td>
        <td className={td}>{per === null ? "no hours" : formatCents(per)}</td>
      </>
    );
  };

  return (
    <ReportFrame
      title="Total Employer Cost"
      subtitle="Pay is not the whole cost. This adds the taxes the store pays on top of each person's wages."
      period={period}
      basePath="/admin/books/reports/employer-cost"
      csvHref={r && r.runs.length > 0 ? payrollCsvHref("employer-cost", period.from, period.to) : undefined}
      controls={<PayrollReportTabs active="employer-cost" from={period.from} to={period.to} />}
    >
      {!read.ok ? (
        <ReadFailed error={read.error} />
      ) : r === null || r.runs.length === 0 ? (
        <NoPayRuns />
      ) : (
        <>
          <ReportProblems problems={r.problems} />
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Gross pay" cents={r.total.grossCents} />
            <StatCard label="Taxes on top" cents={r.total.employerTaxCents} />
            <StatCard label="Total cost" cents={r.total.employerCostCents} gold />
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-white/50 print:text-black">
                  <th className="p-2 text-left font-medium">Employee</th>
                  <th className={th}>Hours</th>
                  <th className={th}>Gross pay</th>
                  {taxes.map((c) => (
                    <th key={c.key} className={th}>
                      {c.label}
                    </th>
                  ))}
                  <th className={th}>Total cost</th>
                  <th className={th}>Per hour</th>
                </tr>
              </thead>
              <tbody>
                {r.people.map((p) => (
                  <tr key={p.key} className="border-t border-white/10">
                    <td className="p-2">{p.name}</td>
                    {cells(p)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-white/30 font-semibold">
                  <td className="p-2">Total</td>
                  {cells(r.total)}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-4 text-xs text-white/50">
            Hours are the hours reported to L&I. Federal unemployment and state unemployment stop once a person passes the yearly wage limit, so the cost per hour falls later in the year.
          </p>
        </>
      )}
    </ReportFrame>
  );
}
