/**
 * /admin/staffing/tips/statement   (GW-154)
 *
 * The monthly tip report each worker signs and gives to the store. IRS
 * Publication 531 lists what it needs: signature, name, address, Social
 * Security number, employer, the period and the total tips. The number and the
 * home address are left as blank lines, so this page never shows them.
 *
 * Managers get one page per person. Anyone else gets only their own.
 */
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { PrintButton } from "@/components/admin/orders/PrintButton";
import { Button, Input } from "@/components/admin/ui";
import { Breadcrumbs, EmptyState } from "@/components/admin/ux";
import { loadCompanyProfile } from "@/lib/accounting/company-profile-store";
import { can } from "@/lib/auth/roles";
import { requirePermission } from "@/lib/auth/session";
import { tipMonth } from "@/lib/payroll/tip-switch-core";
import { formatCents } from "@/lib/registers/cash";
import { pacificToday } from "@/lib/reports/timezone";
import { employeeIdForStaff, loadTipReport } from "@/lib/staffing/tips-store";

export const dynamic = "force-dynamic";

export default async function TipStatementPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const session = await requirePermission("timeclock.use");
  const manager = can(session.profile.role, "staffing.manage");
  const thisMonth = pacificToday().slice(0, 7);
  const month = tipMonth(sp.month ?? thisMonth);
  const crumbs = <Breadcrumbs items={[{ label: "Employee" }, { label: "Tip Tracker", href: "/admin/staffing/tips" }, { label: "Monthly tip report" }]} />;
  const stop = (title: string, description: string) => (
    <div className="space-y-6">
      {crumbs}
      <EmptyState title={title} description={description} />
    </div>
  );
  if (!month) return stop("Pick a month", "The month in the address is not a real month.");

  const ownId = manager ? null : await employeeIdForStaff(session.userId);
  if (!manager && !ownId) return stop("Your sign-in is not linked to an employee record", "Ask a manager to link your login on the Employees screen.");

  const [tips, company] = await Promise.all([loadTipReport(month.from, month.to, ownId), loadCompanyProfile()]);
  if ("error" in tips) return stop("The tips could not be read", tips.error);
  if (!tips.sessionsComplete) return stop("The tips could not all be read", "Some drawer closes are missing from the read, so no report is shown. Reload the page.");
  if (!company.ok) return stop("The company name could not be read", company.message);

  const str = (key: string) => {
    const v = company.profile[key];
    return typeof v === "string" ? v.trim() : "";
  };
  const employer = [str("legal_name"), str("address_line1"), [str("city"), str("state_code"), str("zip_code")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const people = tips.report.employees.filter((e) => e.totalMinor > 0 || e.sessionsNotRecorded > 0);
  const isOver = thisMonth > month.from.slice(0, 7);

  return (
    <div className="space-y-6">
      <div className="space-y-6 print:hidden">
        {crumbs}
        <AdminPageHeader
          title="Monthly tip report"
          subtitle="One page per person to check, sign and give to the store. Staff with $20 or more in cash tips in a month must do this (26 USC 6053)."
        />
        <div className="flex flex-wrap items-end gap-2 px-5 sm:px-8">
          <form method="get" className="flex items-end gap-2">
            <label className="block text-xs text-[var(--admin-text-muted)]">
              Month
              <Input type="month" name="month" defaultValue={month.from.slice(0, 7)} max={thisMonth} />
            </label>
            <Button type="submit" variant="neutral" size="sm">Show</Button>
          </form>
          <div className="rounded bg-white"><PrintButton /></div>
        </div>
        {!isOver ? <p className="px-5 text-sm text-[var(--admin-gold)] sm:px-8">This month is not over, so these totals can still grow.</p> : null}
        {employer === "" ? <p className="px-5 text-sm text-[var(--admin-danger)] sm:px-8">The store&apos;s name and address are not filled in on the Company screen.</p> : null}
        {people.length === 0 ? <p className="px-5 text-sm text-[var(--admin-text-muted)] sm:px-8">No tips were counted in this month.</p> : null}
      </div>
      {people.map((p) => (
        <section key={p.employeeId} className="mx-5 break-after-page space-y-4 rounded bg-white p-8 text-sm text-black sm:mx-8 print:mx-0 print:p-0">
          <h2 className="text-lg font-bold">Employee&apos;s report of tips to employer</h2>
          <dl className="space-y-3">
            <div><dt className="font-semibold">Employee</dt><dd>{tips.names[p.employeeId] ?? "Name could not be read"}</dd></div>
            <div><dt className="font-semibold">Home address</dt><dd className="mt-4 border-b border-black" /></div>
            <div><dt className="font-semibold">Social Security number</dt><dd className="mt-4 w-64 border-b border-black" /></div>
            <div><dt className="font-semibold">Employer</dt><dd>{employer}</dd></div>
            <div><dt className="font-semibold">Period</dt><dd>{month.from} to {month.to}</dd></div>
            <div><dt className="font-semibold">Cash tips counted at drawer closes</dt><dd className="text-lg font-bold tabular-nums">{formatCents(p.totalMinor)}</dd></div>
          </dl>
          {p.sessionsNotRecorded > 0 ? (
            <p className="font-semibold">{p.sessionsNotRecorded} drawer close{p.sessionsNotRecorded === 1 ? " has" : "s have"} no tip count. Fix that in the Tip Tracker before signing.</p>
          ) : null}
          <div><p className="font-semibold">Correct total, if the figure above is wrong</p><p className="mt-4 w-64 border-b border-black" /></div>
          <p>Give this to the store by {month.dueBy}. If the 10th is a weekend or a holiday, the next working day is fine.</p>
          <div className="flex gap-8 pt-6">
            <p className="flex-1 border-t border-black pt-1">Signature</p>
            <p className="w-48 border-t border-black pt-1">Date</p>
          </div>
        </section>
      ))}
    </div>
  );
}
