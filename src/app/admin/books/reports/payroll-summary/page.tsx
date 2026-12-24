/**
 * /admin/books/reports/payroll-summary: gross to net, by pay run and person.
 *
 * Owner, 2026-12-24: "finish the remaining pieces, the eight places you
 * outlined." Read-only, from the stored pay lines.
 */
import Link from "next/link";
import { Fragment } from "react";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { EMPLOYEE_TAX_COLUMNS, hoursText, type PayTotals } from "@/lib/payroll/payroll-reports-core";
import { loadPayrollReport } from "@/lib/payroll/payroll-reports-store";
import { pacificToday } from "@/lib/reports/timezone";
import { NoPayRuns, payrollCsvHref, PayrollReportTabs, ReadFailed, td, th } from "@/components/admin/books/PayrollReportBits";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { StatCard } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

export default async function PayrollSummaryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const read = await loadPayrollReport(period.from, period.to);
  const r = read.ok ? read.value : null;
  // A tax nobody paid is left off the screen; the CSV always has every column.
  const taxes = EMPLOYEE_TAX_COLUMNS.filter((c) => r !== null && r.total.employeeTaxes[c.key] !== 0);
  const cells = (t: PayTotals) => (
    <>
      <td className={td}>{hoursText(t.hundredthHours)}</td>
      <td className={td}>{formatCents(t.grossCents)}</td>
      {taxes.map((c) => (
        <td key={c.key} className={td}>
          {formatCents(t.employeeTaxes[c.key])}
        </td>
      ))}
      <td className={td}>{formatCents(t.deductionsCents)}</td>
      <td className={td + " font-semibold"}>{formatCents(t.netCents)}</td>
    </>
  );

  return (
    <ReportFrame
      title="Payroll Summary"
      subtitle="What each person earned, what was held back, and what they took home."
      period={period}
      basePath="/admin/books/reports/payroll-summary"
      csvHref={r && r.runs.length > 0 ? payrollCsvHref("payroll-summary", period.from, period.to) : undefined}
      controls={<PayrollReportTabs active="payroll-summary" from={period.from} to={period.to} />}
    >
      {!read.ok ? (
        <ReadFailed error={read.error} />
      ) : r === null || r.runs.length === 0 ? (
        <NoPayRuns />
      ) : (
        <>
          <ReportProblems problems={r.problems} />
          <div className="grid gap-3 sm:grid-cols-4">
            <StatCard label="Gross pay" cents={r.total.grossCents} />
            <StatCard label="Taxes held" cents={r.total.employeeTaxCents} />
            <StatCard label="Other deductions" cents={r.total.deductionsCents} hint="Child support, garnishments and anything they chose" />
            <StatCard label="Take-home pay" cents={r.total.netCents} gold />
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
                  <th className={th}>Other deductions</th>
                  <th className={th}>Take-home</th>
                </tr>
              </thead>
              <tbody>
                {r.runs.map((x) => (
                  <Fragment key={x.run.id}>
                    <tr className="border-t border-white/20">
                      <td colSpan={taxes.length + 5} className="p-2 font-semibold text-white print:text-black">
                        <Link href={`/admin/books/pay-run?${new URLSearchParams({ payday: x.run.payDate }).toString()}`} className="hover:underline">
                          Paid {x.run.payDate}
                        </Link>
                        {x.run.inBooks ? null : <span className="ml-2 text-xs font-normal text-orange-300">not in the books yet</span>}
                      </td>
                    </tr>
                    {x.people.map((p) => (
                      <tr key={p.key} className="border-t border-white/5">
                        <td className="p-2 pl-5">{p.name}</td>
                        {cells(p)}
                      </tr>
                    ))}
                    <tr className="border-t border-white/10 text-white/70 print:text-black">
                      <td className="p-2 pl-5">Total for this payday</td>
                      {cells(x)}
                    </tr>
                  </Fragment>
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
        </>
      )}
    </ReportFrame>
  );
}
