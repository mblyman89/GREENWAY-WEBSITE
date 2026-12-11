/**
 * src/app/admin/books/sage/hours-section.tsx  (UX3)
 * Payroll made simple: total hours per employee for the pay period, to type into Sage Payroll
 * Entry, plus a plain-English explanation of time tickets versus typing hours.
 */
import { loadHoursSummary } from "@/lib/accounting/sage-bridge";

const input = "rounded border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm";
const btn = "rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500";

export async function HoursSection({ from, to }: { from: string; to: string }) {
  const rows = await loadHoursSummary(from, to);
  const total = rows.reduce((a, r) => a + r.minutes, 0);
  return (
    <div className="space-y-3">
      <h2 className="font-bold">Payroll hours: the simple way</h2>
      <div className="rounded-lg border border-sky-500/25 bg-sky-500/[0.05] p-3 text-sky-50/90">
        <p><b>What Sage needs from you each pay period is just one number per employee: total regular hours (and overtime hours if any).</b> Sage then works out gross pay from the rate on the employee record, withholds federal tax, Social Security and Medicare, WA Paid Family Leave and WA Cares, applies any deductions (like child support), and shows what the business owes the government.</p>
        <p className="mt-2"><b>Option A, easiest (no time tickets):</b> use the table below. In Sage: <b>Tasks → Payroll Entry</b> (or Select for Payroll Entry for everyone at once) → pick the pay date and period end → for each employee, type the hours from the table into the <b>Regular</b> line (and <b>Overtime</b> if the table shows over 40 in a week) → check the net pay → Save/Print the check. That is all.</p>
        <p className="mt-2"><b>Option B, time tickets (optional):</b> a time ticket is just a record of hours for one person on one day. If you import the TIME.CSV file below, Sage’s Payroll Entry fills the hours in for you. The employee must have “Pay Method: Hourly – Time Ticket Hours” on Maintain → Employees → Pay Info for this to work. If that sounds like extra work, stay with Option A; the paychecks come out the same.</p>
        <p className="mt-2 text-xs">Hours are from closed clock-in/out punches (breaks excluded), in decimal hours: 8.50 means 8 hours 30 minutes. Fix missing clock-outs in Time Clock first or they are not counted.</p>
      </div>
      <form method="get" className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="tab" value="exports" />
        Pay period <input type="date" name="from" defaultValue={from} className={input} /> to <input type="date" name="to" defaultValue={to} className={input} />
        <button className={btn}>Show hours</button>
      </form>
      {rows.length === 0 ? (
        <p className="text-[var(--admin-text-muted)]">No closed work punches in this period.</p>
      ) : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[var(--admin-text-muted)]"><th>Employee</th><th>Sage Employee ID</th><th className="text-right">Days worked</th><th className="text-right">Total hours (type into Sage)</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.employeeId} className="border-t border-[var(--admin-border)]">
                <td>{r.name}</td>
                <td className="font-mono">{r.sageId ?? <span className="text-amber-300">not set (tab 3)</span>}</td>
                <td className="text-right">{r.days}</td>
                <td className="text-right font-mono font-bold">{r.hours.toFixed(2)}</td>
              </tr>
            ))}
            <tr className="border-t border-[var(--admin-border)] font-semibold"><td colSpan={3}>Total</td><td className="text-right font-mono">{(Math.round(total / 0.6) / 100).toFixed(2)}</td></tr>
          </tbody>
        </table>
      )}
      <p className="text-xs text-[var(--admin-text-muted)]">Overtime: WA requires 1.5× pay over 40 hours in a workweek. If a period spans two weeks, check each week separately before typing overtime.</p>
    </div>
  );
}
