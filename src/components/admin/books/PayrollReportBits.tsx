/** Shared pieces of the three payroll reports. Markup only. */
import Link from "next/link";

export type PayrollReportTab = "payroll-summary" | "payroll-liability" | "employer-cost";

// Whole addresses, not built ones, so the dead-link census can check each door.
const TABS: readonly { id: PayrollReportTab; label: string; href: string }[] = [
  { id: "payroll-summary", label: "Payroll summary", href: "/admin/books/reports/payroll-summary" },
  { id: "payroll-liability", label: "Payroll taxes", href: "/admin/books/reports/payroll-liability" },
  { id: "employer-cost", label: "Employer cost", href: "/admin/books/reports/employer-cost" },
];

export function PayrollReportTabs({ active, from, to }: { active: PayrollReportTab; from: string; to: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">Payroll reports</span>
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={{ pathname: t.href, query: { period: "custom", from, to } }}
          aria-current={t.id === active ? "page" : undefined}
          className={"rounded-full border px-3 py-1 text-xs " + (t.id === active ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export function payrollCsvHref(report: PayrollReportTab, from: string, to: string): string {
  return `/admin/books/reports/payroll-csv?${new URLSearchParams({ report, from, to }).toString()}`;
}

export function NoPayRuns() {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-white/70">
      <p>No pay runs were paid in this period. The first payday in this system is January 8, 2027; paydays through December 31, 2026 are in Sage.</p>
      <Link href="/admin/books/pay-run" className="mt-2 inline-block underline">
        Open Pay Run
      </Link>
    </div>
  );
}

export function ReadFailed({ error }: { error: string }) {
  return (
    <p role="alert" className="rounded-xl border border-orange-400/50 bg-orange-400/[0.08] p-4 text-sm text-orange-100">
      {error} Nothing is shown, because a partial report would be wrong. Refresh the page to try again.
    </p>
  );
}

export const th = "p-2 text-right font-medium";
export const td = "p-2 text-right tabular-nums";
