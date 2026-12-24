/**
 * /admin/books/reports/payroll-csv?report=payroll-summary|payroll-liability|employer-cost&from&to
 *
 * Read-only CSV for the three payroll reports. Kept apart from reports/csv,
 * which by rule never touches payroll.
 */
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { formatPeriodLabel, resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { loadPayrollOwing } from "@/lib/payroll/payroll-payment-store";
import { employerCostToCsv, payrollLiabilityToCsv, payrollSummaryToCsv } from "@/lib/payroll/payroll-reports-core";
import { loadPayrollReport } from "@/lib/payroll/payroll-reports-store";
import { pacificToday } from "@/lib/reports/timezone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REPORTS = new Set(["payroll-summary", "payroll-liability", "employer-cost"]);

export async function GET(request: Request) {
  await requireBooksAccess();
  const sp = Object.fromEntries(new URL(request.url).searchParams.entries());
  const report = sp.report ?? "";
  if (!REPORTS.has(report)) return new Response("Unknown report.", { status: 400 });
  const period = resolvePeriod(pacificToday(), sp);
  const label = formatPeriodLabel(period.from, period.to);
  const read = await loadPayrollReport(period.from, period.to);
  if (!read.ok) return new Response(read.error, { status: 503 });
  let body: string;
  if (report === "payroll-liability") {
    const owing = await loadPayrollOwing(pacificToday());
    if (!owing.ok) return new Response(owing.error, { status: 503 });
    body = payrollLiabilityToCsv(read.value, owing.value.obligations, label);
  } else {
    body = report === "employer-cost" ? employerCostToCsv(read.value, label) : payrollSummaryToCsv(read.value, label);
  }
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${report}_${period.from}_to_${period.to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
