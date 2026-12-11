/**
 * PS3: Sage hub tab "Payroll accounts" — per-employee G/L account IDs, in the same two
 * windows Sage 50 uses (Maintain Employees → Employee Fields / Company Fields).
 * Suggestions come from the uploaded Sage chart; the owner decides and saves.
 */
import Link from "next/link";
import { listActiveEmployees, listSageAccounts, loadEmployeeRoleFact, loadEmployeeSageAccounts } from "@/lib/accounting/sage-bridge";
import { grossRiskNote, planAccounts, type CostLean, type PlanRow } from "@/lib/accounting/sage-payroll-accounts-core";
import { saveEmployeeSageAccountsAction } from "./actions";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const input = "w-28 rounded border border-[var(--admin-border)] bg-transparent px-2 py-0.5 font-mono text-sm";
const RISK = { ok: "text-emerald-300", caution: "text-amber-300", high: "text-red-300 font-semibold" } as const;

function Cell({ name, value, suggested, list }: { name: string; value: string; suggested: boolean; list: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <input name={name} defaultValue={value} list={list} className={input} />
      {suggested ? <span className="text-[10px] text-sky-300" title="Suggested from your Sage chart. Check it, then save.">suggested</span> : null}
    </span>
  );
}

function Window({ title, help, rows, list, employer }: { title: string; help: string; rows: PlanRow[]; list: string; employer: boolean }) {
  return (
    <div className={box}>
      <h3 className="font-semibold">{title}</h3>
      <p className="mb-2 text-xs text-[var(--admin-text-muted)]">{help}</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-[var(--admin-text-muted)]">
            <th className="pr-2">Sage field</th><th className="pr-2">What it is</th>
            {employer ? <><th className="pr-2">Liability account</th><th>Expense account</th></> : <th>G/L account</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field.key} className="border-t border-[var(--admin-border)]">
              <td className="pr-2 font-mono text-xs">{r.field.sageName}</td>
              <td className="pr-2 text-xs">{r.field.label}</td>
              {employer ? (
                <>
                  <td className="pr-2"><Cell name={`employer.${r.field.key}.liability`} value={r.liability} suggested={r.liabilitySuggested} list={list} /></td>
                  <td><Cell name={`employer.${r.field.key}.expense`} value={r.expense} suggested={r.expenseSuggested} list={list} /></td>
                </>
              ) : r.field.needsExpense ? (
                <td><Cell name={`employee.${r.field.key}.expense`} value={r.expense} suggested={r.expenseSuggested} list={list} /></td>
              ) : (
                <td><Cell name={`employee.${r.field.key}.liability`} value={r.liability} suggested={r.liabilitySuggested} list={list} /></td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function PayrollAccountsSection({ employeeId, lean }: { employeeId: string; lean: CostLean }) {
  const [employees, chart] = await Promise.all([listActiveEmployees(), listSageAccounts()]);
  const active = chart.filter((a) => !a.inactive);
  const emp = employees.find((e) => e.id === employeeId) ?? null;
  const [saved, role] = emp ? await Promise.all([loadEmployeeSageAccounts(emp.id), loadEmployeeRoleFact(emp.id)]) : [null, null];
  const plan = planAccounts(active, saved && saved.ok ? saved.rows : [], lean);
  const gross = plan.find((p) => p.field.key === "gross");
  const risk = gross ? grossRiskNote(active, gross.expense, role) : null;
  const href = (id: string, l: CostLean) => `/admin/books/sage?tab=payroll&emp=${id}&lean=${l}`;
  return (
    <div className="space-y-4">
      {active.length === 0 ? (
        <p className="rounded bg-amber-900/30 p-2 text-sm">Upload your Sage chart of accounts on tab 2 first. Without it nothing can be suggested or checked, but you can still type IDs.</p>
      ) : null}
      <div className={box}>
        <h3 className="font-semibold">1 · Pick an employee</h3>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          {employees.map((e) => (
            <Link key={e.id} href={href(e.id, lean)} className={`rounded border px-2 py-1 ${e.id === employeeId ? "border-emerald-400 bg-emerald-900/30" : "border-[var(--admin-border)] hover:border-emerald-400/50"}`}>
              {e.full_name}{e.sage_employee_id ? <span className="ml-1 font-mono text-xs text-[var(--admin-text-faint)]">{e.sage_employee_id}</span> : null}
            </Link>
          ))}
        </div>
      </div>
      {emp ? (
        <form action={saveEmployeeSageAccountsAction} className="space-y-4">
          <input type="hidden" name="employee_id" value={emp.id} />
          <input type="hidden" name="lean" value={lean} />
          <datalist id="sage-chart">
            {active.map((a) => <option key={a.account_id} value={a.account_id}>{`${a.description} (${a.account_type ?? "?"})`}</option>)}
          </datalist>
          <div className={box}>
            <h3 className="font-semibold">2 · Where should {emp.full_name}&apos;s wages land?</h3>
            <p className="text-xs text-[var(--admin-text-muted)]">
              Labor role on file: <b>{role ? role.label : "none yet (set it on Payroll setup)"}</b>. Suggestions lean toward:
              {" "}<Link className={lean === "expense" ? "font-bold underline" : "underline opacity-70"} href={href(emp.id, "expense")}>Expense (safe)</Link>
              {" · "}<Link className={lean === "cogs" ? "font-bold underline" : "underline opacity-70"} href={href(emp.id, "cogs")}>Cost of sales (riskier, §280E)</Link>
            </p>
            {risk ? <p className={`mt-2 text-sm ${RISK[risk.level]}`}>{risk.text}</p> : null}
          </div>
          <Window
            title="Employee Fields (what the employee pays)"
            help="Sage: Maintain → Employees → Employee Fields tab. Gross is the wage expense account; each withholding is the liability it is held in until you pay it over."
            rows={plan.filter((p) => p.field.side === "employee")}
            list="sage-chart"
            employer={false}
          />
          <Window
            title="Company Fields (your employer share)"
            help="Sage: Maintain → Employees → Company Fields tab. Each needs a liability (owed to the agency) and an expense (your cost)."
            rows={plan.filter((p) => p.field.side === "employer")}
            list="sage-chart"
            employer
          />
          <p className="text-xs text-[var(--admin-text-faint)]">
            Saving keeps these IDs here so you can copy them into Sage (and the agent can check them later). It does not change Sage or our own books, which keep using the labor roles on Payroll setup.
          </p>
          <button className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500">Save payroll accounts</button>
          {saved && !saved.ok ? <p className="text-sm text-amber-300">{saved.message}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
