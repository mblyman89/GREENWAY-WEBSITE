/**
 * /admin/books/reports/budget   (GAPS-1)
 *
 * BUDGET VS ACTUAL: what you planned for each account against what the books
 * say. The actual column is the Profit & Loss report's own figures.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { readBooksSetting } from "@/lib/accounting/books-settings-store";
import { buildBudgetReport, isBudgetAccount, parseBudgetYear, type BudgetRow } from "@/lib/accounting/reports/budget-core";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { ledgerHref, StatCard } from "@/components/admin/books/SalesBits";
import { ReadFailed } from "@/components/admin/books/PayrollReportBits";
import { fillFromLastYearAction, saveBudgetRowAction } from "./actions";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/budget";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FIELD = "mt-1 w-full rounded-lg border border-white/15 bg-black/30 px-2 py-1.5 text-sm text-white";

export default async function BudgetPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const year = Number(period.from.slice(0, 4));
  const [source, saved] = await Promise.all([loadPlSource("greenway", period.from, period.to), readBooksSetting(`books_budget_${year}`, `the ${year} budget`, parseBudgetYear)]);
  const r = source.ok && saved.ok ? buildBudgetReport({ lines: source.lines, accounts: source.accounts, budget: saved.value, from: period.from, to: period.to }) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "budget", from: period.from, to: period.to }).toString()}`;
  const accounts = source.ok ? source.accounts.filter(isBudgetAccount).sort((a, b) => a.code.localeCompare(b.code)) : [];
  const picked = accounts.find((a) => a.code === sp.account) ?? null;
  const editHref = (code: string) => `${BASE}?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, edit: "1", account: code }).toString()}#set`;
  const amounts = picked && saved.ok ? saved.value[picked.code] ?? null : null;

  return (
    <ReportFrame title="Budget vs Actual" subtitle="What you planned for each account, what the books say, and the gap." period={period} basePath={BASE} csvHref={r ? csv : undefined}>
      {sp.err ? <p role="alert" className="mb-4 rounded-xl border border-orange-400/50 bg-orange-400/10 p-3 text-sm text-orange-100">{sp.err}</p> : null}
      {sp.ok ? <p role="status" className="mb-4 rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-3 text-sm text-emerald-100">{sp.ok}</p> : null}
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : !saved.ok ? (
        <ReadFailed error={saved.error} />
      ) : r ? (
        <>
          <ReportProblems problems={r.problems} />
          {r.notes.map((n) => <p key={n} className="mb-4 rounded-xl border border-white/10 p-3 text-xs text-white/65">{n}</p>)}
          {r.budgetedAccounts === 0 ? <p className="mb-4 rounded-xl border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/[0.06] p-4 text-sm text-white/85 print:hidden">There is no {year} budget yet. Set one at the bottom of this page, one account at a time. You only need the few you want to watch.</p> : null}
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <StatCard label="Net income, planned" cents={r.net.budgetCents} />
            <StatCard label="Net income, actual" cents={r.net.actualCents} gold />
            <StatCard label="Difference" cents={r.net.differenceCents} hint={r.net.good === null ? "Right on plan" : r.net.good ? "Better than planned" : "Worse than planned"} />
          </div>
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[680px] text-sm">
              <thead><tr className="text-xs uppercase tracking-wide text-white/50"><th className="p-3 text-left">Account</th><th className="p-3 text-right">Budget</th><th className="p-3 text-right">Actual</th><th className="p-3 text-right">Difference</th></tr></thead>
              {r.sections.filter((s) => s.rows.length > 0).map((s) => (
                <tbody key={s.key}>
                  <tr className="border-t border-white/20"><th colSpan={4} className="px-3 pb-1 pt-4 text-left text-xs font-semibold uppercase tracking-wide text-white/60">{s.title}</th></tr>
                  {s.rows.map((x) => (
                    <Row key={x.code} x={x} name={<><Link href={ledgerHref(x.code, period.from, period.to)} className="hover:underline">{x.name}</Link> <span className="text-[11px] text-white/35">{x.code}</span> <Link href={editHref(x.code)} className="ml-2 text-xs text-[var(--admin-gold)] underline print:hidden">Set budget</Link></>} />
                  ))}
                  <Row x={s.total} name={s.total.name} strong />
                </tbody>
              ))}
              <tbody><Row x={r.net} name="Net income" strong /></tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-white/45">Actual is posted entries only, the same figures as Profit & Loss. A budget is a plan; it never changes the books.</p>

          <details id="set" open={sp.edit === "1" || r.budgetedAccounts === 0} className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] p-4 print:hidden">
            <summary className="cursor-pointer font-semibold text-white">Set the {year} budget</summary>
            <form method="get" action={BASE} className="mt-3 flex flex-wrap items-end gap-3">
              <input type="hidden" name="period" value="custom" /><input type="hidden" name="from" value={period.from} /><input type="hidden" name="to" value={period.to} /><input type="hidden" name="edit" value="1" />
              <label className="min-w-64 flex-1 text-xs text-white/60">Account<select name="account" defaultValue={picked?.code ?? ""} className={FIELD}><option value="">Choose an account</option>{accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}{saved.value[a.code] ? " (set)" : ""}</option>)}</select></label>
              <button className="rounded-lg border border-white/25 px-4 py-2 text-sm">Open</button>
            </form>
            {picked ? (
              <form key={picked.code} action={saveBudgetRowAction} className="mt-4 rounded-lg border border-white/10 p-3">
                <input type="hidden" name="year" value={year} /><input type="hidden" name="code" value={picked.code} />
                <p className="font-medium text-white">{picked.name}{amounts ? `, ${formatCents(amounts.reduce((a, b) => a + b, 0))} for the year` : ""}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {MONTHS.map((m, i) => <label key={m} className="text-xs text-white/60">{m}<input name="month" inputMode="decimal" defaultValue={amounts ? (amounts[i] / 100).toFixed(2) : ""} className={`${FIELD} text-right`} /></label>)}
                </div>
                <label className="mt-3 block max-w-xs text-xs text-white/60">Or one amount for the whole year, split evenly<input name="whole" inputMode="decimal" className={`${FIELD} text-right`} /></label>
                <button className="mt-3 rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black">Save</button>
                <span className="ml-3 text-xs text-white/45">Empty every box and save to remove it.</span>
              </form>
            ) : null}
            <form action={fillFromLastYearAction} className="mt-4 border-t border-white/10 pt-3">
              <input type="hidden" name="year" value={year} />
              <button className="rounded-lg border border-white/25 px-4 py-2 text-sm">Fill the rest from {year - 1}</button>
              <span className="ml-3 text-xs text-white/45">{year === 2027 ? "These books only hold November and December 2026, so the other ten months would come in as zero. For 2027, type the figures." : "Copies last year's posted months. Budgets you typed are kept."}</span>
            </form>
          </details>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Row({ x, name, strong }: { x: BudgetRow; name: React.ReactNode; strong?: boolean }) {
  return (
    <tr className={`border-t border-white/10 tabular-nums ${strong ? "font-semibold" : ""}`}>
      <td className="p-3">{name}</td>
      <td className="p-3 text-right">{formatCents(x.budgetCents)}</td>
      <td className="p-3 text-right">{formatCents(x.actualCents)}</td>
      <td className={`p-3 text-right ${x.good === null ? "text-white/50" : x.good ? "text-emerald-300" : "text-orange-300"} print:text-black`}>
        {formatCents(x.differenceCents)}
        <span className="sr-only">{x.good === null ? " on plan" : x.good ? " better than planned" : " worse than planned"}</span>
      </td>
    </tr>
  );
}
