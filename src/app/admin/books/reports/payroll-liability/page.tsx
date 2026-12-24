/**
 * /admin/books/reports/payroll-liability: the payroll taxes a period created,
 * and which of them are still to be paid.
 *
 * Owner, 2026-12-24: "finish the remaining pieces, the eight places you
 * outlined." The second table is the same list Payroll Payments, Books Health
 * and the 941 use, so this report cannot disagree with them. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { KIND_SPEC, type ObligationStatus } from "@/lib/payroll/payroll-payment-core";
import { loadPayrollOwing } from "@/lib/payroll/payroll-payment-store";
import { liabilityRows, taxObligations } from "@/lib/payroll/payroll-reports-core";
import { loadPayrollReport } from "@/lib/payroll/payroll-reports-store";
import { pacificToday } from "@/lib/reports/timezone";
import { NoPayRuns, payrollCsvHref, PayrollReportTabs, ReadFailed, td, th } from "@/components/admin/books/PayrollReportBits";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { StatCard } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

const STATUS: Readonly<Record<ObligationStatus, { label: string; className: string }>> = {
  paid: { label: "Paid", className: "text-emerald-300" },
  late: { label: "Late", className: "text-red-300 font-semibold" },
  due: { label: "To pay", className: "text-orange-200" },
  building: { label: "Quarter still open", className: "text-white/55" },
};

export default async function PayrollLiabilityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const today = pacificToday();
  const period = resolvePeriod(today, { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const [read, owing] = await Promise.all([loadPayrollReport(period.from, period.to), loadPayrollOwing(today)]);
  const r = read.ok ? read.value : null;
  const rows = r ? liabilityRows(r.total) : [];
  const total = rows.reduce((a, x) => a + x.totalCents, 0);
  const obligations = owing.ok ? taxObligations(owing.value.obligations) : [];
  const unpaid = obligations.reduce((a, o) => a + o.remainingCents, 0);

  return (
    <ReportFrame
      title="Payroll Tax Liability"
      subtitle="Which payroll taxes these paydays created, who they go to, and what is still to be paid."
      period={period}
      basePath="/admin/books/reports/payroll-liability"
      csvHref={r && r.runs.length > 0 && owing.ok ? payrollCsvHref("payroll-liability", period.from, period.to) : undefined}
      controls={<PayrollReportTabs active="payroll-liability" from={period.from} to={period.to} />}
    >
      {!read.ok ? (
        <ReadFailed error={read.error} />
      ) : r === null || r.runs.length === 0 ? (
        <NoPayRuns />
      ) : (
        <>
          <ReportProblems problems={r.problems} />
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Held from staff" cents={rows.reduce((a, x) => a + x.fromStaffCents, 0)} hint="This is their money. It must be paid on time." />
            <StatCard label="Paid by the store" cents={rows.reduce((a, x) => a + x.fromStoreCents, 0)} />
            <StatCard label="Created in this period" cents={total} gold />
          </div>
          <table className="mt-5 w-full text-sm">
            <thead>
              <tr className="text-xs text-white/50 print:text-black">
                <th className="p-2 text-left font-medium">Tax</th>
                <th className="p-2 text-left font-medium">Goes to</th>
                <th className={th}>Held from staff</th>
                <th className={th}>Paid by the store</th>
                <th className={th}>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.label} className="border-t border-white/10">
                  <td className="p-2">{x.label}</td>
                  <td className="p-2 text-white/60 print:text-black">{x.payTo}</td>
                  <td className={td}>{formatCents(x.fromStaffCents)}</td>
                  <td className={td}>{formatCents(x.fromStoreCents)}</td>
                  <td className={td + " font-semibold"}>{formatCents(x.totalCents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-white/30 font-semibold">
                <td className="p-2" colSpan={4}>
                  Total
                </td>
                <td className={td}>{formatCents(total)}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-white print:text-black">What is still to be paid, as of today</h2>
          <Link href="/admin/books/payroll-payments" className="text-sm underline print:hidden">
            Pay or record one
          </Link>
        </div>
        {!owing.ok ? (
          <ReadFailed error={owing.error} />
        ) : obligations.length === 0 ? (
          <p className="mt-2 text-sm text-white/60">Nothing yet. The first payday in this system creates the first one.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-white/65 print:text-black">{unpaid === 0 ? "Everything recorded so far is paid." : `${formatCents(unpaid)} is not paid yet.`} This list covers every payday, not only the dates above.</p>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-xs text-white/50 print:text-black">
                  <th className="p-2 text-left font-medium">Payment</th>
                  <th className="p-2 text-left font-medium">For</th>
                  <th className="p-2 text-left font-medium">Due</th>
                  <th className={th}>Owed</th>
                  <th className={th}>Still to pay</th>
                  <th className="p-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {obligations.map((o) => (
                  <tr key={o.id} className="border-t border-white/10">
                    <td className="p-2">{KIND_SPEC[o.kind].label}</td>
                    <td className="p-2">{o.forWhat}</td>
                    <td className="p-2 tabular-nums">{o.dueDate}</td>
                    <td className={td}>{formatCents(o.owedCents)}</td>
                    <td className={td}>{formatCents(o.remainingCents)}</td>
                    <td className={"p-2 print:text-black " + STATUS[o.status].className}>{STATUS[o.status].label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </ReportFrame>
  );
}
