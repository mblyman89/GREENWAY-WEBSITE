/** GW-152: where each Form 940 fact comes from, and the two that have to be typed. */
import Link from "next/link";

import { Card, CardHeader } from "@/components/admin/ui";
import { saveForm940FactsAction } from "@/components/admin/books/form-940-actions";
import type { Form940Filled } from "@/lib/payroll/form-940-facts-store";

const input = "mt-1 w-32 rounded border border-[var(--admin-border)] bg-transparent px-2 py-1 text-right font-mono text-sm";

export function Form940FactsCard({ year, loaded, msg, err }: { year: number; loaded: Form940Filled; msg?: string; err?: string }) {
  const { facts } = loaded;
  return (
    <div id="form-940-facts">
      <Card>
        <CardHeader title="Two things to look up" subtitle="Everything else on this form comes from the books." />
        {msg ? <p role="status" className="mb-2 text-sm text-emerald-300">{msg}</p> : null}
        {err ? <p role="alert" className="mb-2 text-sm text-[var(--admin-danger)]">{err}</p> : null}
        {!loaded.yearOver ? <p className="mb-2 text-sm">{year} is not over, so this form stays unfinished for now. Come back in January {year + 1}, after the last payday is posted and ESD is paid.</p> : null}
        {loaded.factsNote ? (
          <p className="text-sm text-[var(--admin-danger)]">{loaded.factsNote}</p>
        ) : loaded.canTypeFacts ? (
          <form action={saveForm940FactsAction} className="space-y-3 text-sm">
            <input type="hidden" name="year" value={year} />
            <label className="block">
              Credit reduction for Washington, as a percent. Type 0 if it is not on the list.
              <input name="credit_reduction" required inputMode="decimal" defaultValue={facts ? String(facts.creditReductionMilliPct / 1000) : ""} className={`${input} block`} />
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="checked_list" required className="mt-1" />
              <span>
                I looked at the {year} list on the{" "}
                <a href="https://oui.doleta.gov/unemploy/futa_credit.asp" target="_blank" rel="noreferrer" className="underline">Department of Labor page</a>.
              </span>
            </label>
            <label className="block">
              Federal unemployment deposits not in Payroll Payments, or last year&rsquo;s overpayment. Type 0 if none.
              <input name="other_deposits" required inputMode="decimal" defaultValue={facts ? (facts.otherDepositsCents / 100).toFixed(2) : ""} className={`${input} block`} />
            </label>
            <button className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500">Save</button>
          </form>
        ) : (
          <p className="text-sm text-[var(--admin-text-muted)]">{year < 2027 ? "Years before 2027 were filed from Sage." : `You can fill these in from November 10, ${year}. The Department of Labor settles its list after that day.`}</p>
        )}
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[var(--admin-text-muted)]">
          <li>State unemployment paid, and when: <Link className="underline" href="/admin/books/payroll-payments">Payroll Payments</Link>. The EAF part is left out because it earns no federal credit.</li>
          <li>State rate: <Link className="underline" href="/admin/books/payroll-rates">Payroll Rates</Link>, from the ESD notice.</li>
          <li>Wages, state taxable wages and who the state covers: the posted pay runs.</li>
        </ul>
      </Card>
    </div>
  );
}
