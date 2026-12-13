/**
 * /admin/books/reports/cash-flow   (PR-5 — bible 16 §16.6, R-5)
 *
 * STATEMENT OF CASH FLOWS — indirect method (ASC 230). Answers the owner's
 * question "I made a profit — so where is the cash?". Tie-out: the three
 * sections must add to the change in the cash accounts, or the page says so.
 * Posted lines only. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { entityParams, reportEntity, resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildCashFlow, cashFlowStory, type CfRow } from "@/lib/accounting/reports/cash-flow-core";
import { loadCashFlowSource } from "@/lib/accounting/reports/cash-flow-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/cash-flow";

function ledgerHref(account: string, from: string, to: string, entity: string = "greenway"): string {
  return `/admin/books/ledger?${new URLSearchParams({ entity, account, from, to }).toString()}`;
}

function Amount({ cents, strong }: { cents: number; strong?: boolean }) {
  const tone = cents < 0 ? "text-orange-300" : strong ? "text-white" : "text-white/85";
  return <span className={`tabular-nums ${tone} print:text-black`}>{formatCents(cents)}</span>;
}

export default async function CashFlowPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });

  const entity = reportEntity(sp.entity);
  const source = await loadCashFlowSource(entity, period.to);
  const r = source.ok ? buildCashFlow({ lines: source.lines, accounts: source.accounts, from: period.from, to: period.to }) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "cash_flow", from: period.from, to: period.to, ...entityParams(entity) }).toString()}`;

  const rowCell = (row: CfRow) => {
    if (row.accountCodes.length === 1) {
      return (
        <Link href={ledgerHref(row.accountCodes[0], period.from, period.to, entity)} className="hover:underline" title="See the transactions">
          <Amount cents={row.cents} />
        </Link>
      );
    }
    if (row.key === "net_income") {
      return (
        <Link href={`/admin/books/reports/pl-by-month?${new URLSearchParams({ period: "custom", from: period.from, to: period.to, ...entityParams(entity) }).toString()}`} className="hover:underline" title="See the Profit & Loss">
          <Amount cents={row.cents} />
        </Link>
      );
    }
    return <Amount cents={row.cents} />;
  };

  return (
    <ReportFrame
      title="Statement of Cash Flows"
      subtitle="You made a profit — so where did the cash go? This follows every dollar in and out."
      period={period}
      basePath={BASE}
      entitySwitch={entity}
      extraParams={entityParams(entity)}
      csvHref={r ? csv : undefined}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : r ? (
        <>
          <ReportProblems problems={r.problems} />

          {/* THE ANSWER FIRST: start, change, end — the three numbers a novice wants. */}
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 print:border-black/20">
              <p className="text-xs uppercase tracking-wide text-white/50">Cash at the start</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{formatCents(r.beginningCashCents)}</p>
              <p className="mt-1 text-xs text-white/50">Vault, tills and bank on the first day</p>
            </div>
            <div className="rounded-xl border border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/[0.08] p-4 print:border-black/30">
              <p className="text-xs uppercase tracking-wide text-[var(--admin-gold)] print:text-black">Cash went {r.netChangeCents >= 0 ? "up" : "down"} by</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${r.netChangeCents < 0 ? "text-orange-300" : ""}`}>{formatCents(Math.abs(r.netChangeCents))}</p>
              <p className="mt-1 text-xs text-white/50">The three sections below, added together</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 print:border-black/20">
              <p className="text-xs uppercase tracking-wide text-white/50">Cash at the end</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{formatCents(r.endingCashCents)}</p>
              <p className="mt-1 text-xs text-white/50">Should match what you counted</p>
            </div>
          </div>

          <p className="mb-6 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-white/85 print:border-black/20 print:text-black">
            <span className="mr-2 text-xs font-semibold uppercase tracking-wide text-[var(--admin-gold)] print:text-black">In short</span>
            {cashFlowStory(r)}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm text-white print:text-black">
              <thead>
                <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                  <th className="px-3 py-2 text-left font-medium">What happened</th>
                  <th className="w-40 px-3 py-2 text-right font-medium">Cash in / (out)</th>
                </tr>
              </thead>
              <tbody>
                {r.sections.map((s) => (
                  <SectionRows key={s.key} title={s.title} plain={s.plain} rows={s.rows} total={s.totalCents} totalLabel={`Net cash from ${s.key}`} rowCell={rowCell} period={period} entity={entity} />
                ))}
                <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] text-base font-bold">
                  <td className="px-3 py-2.5">Net change in cash</td>
                  <td className="px-3 py-2.5 text-right">
                    <Amount cents={r.netChangeCents} strong />
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-1.5 text-white/75">Cash at the start of the period</td>
                  <td className="px-3 py-1.5 text-right">
                    <Amount cents={r.beginningCashCents} />
                  </td>
                </tr>
                <tr className="border-t border-white/25 font-semibold">
                  <td className="px-3 py-2">Cash at the end of the period</td>
                  <td className="px-3 py-2 text-right">
                    <Amount cents={r.beginningCashCents + r.netChangeCents} strong />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* THE PROOF — the one thing that makes this statement trustworthy. */}
          <div
            className={`mt-6 rounded-xl border p-4 text-sm ${r.ties ? "border-emerald-400/40 bg-emerald-400/[0.06]" : "border-orange-400/50 bg-orange-400/[0.08]"} print:border-black/30`}
          >
            <p className="font-semibold">{r.ties ? "✓ This statement proves itself" : "✗ This statement does not prove"}</p>
            <p className="mt-1 text-white/70 print:text-black/70">
              The cash accounts actually moved by <strong className="text-white print:text-black">{formatCents(r.cashChangeCents)}</strong> and the three sections add to{" "}
              <strong className="text-white print:text-black">{formatCents(r.netChangeCents)}</strong>
              {r.ties ? " — the same, to the cent." : ` — a difference of ${formatCents(r.differenceCents)}.`}
            </p>
            {r.cashAccounts.length > 0 ? (
              <table className="mt-3 w-full max-w-xl text-xs">
                <thead>
                  <tr className="text-white/45 print:text-black/50">
                    <th className="py-1 text-left font-medium">Cash account</th>
                    <th className="py-1 text-right font-medium">Start</th>
                    <th className="py-1 text-right font-medium">End</th>
                  </tr>
                </thead>
                <tbody>
                  {r.cashAccounts.map((c) => (
                    <tr key={c.code} className="border-t border-white/10">
                      <td className="py-1">
                        <Link href={ledgerHref(c.code, period.from, period.to)} className="hover:underline">
                          {c.name}
                        </Link>
                      </td>
                      <td className="py-1 text-right tabular-nums">{formatCents(c.beginningCents)}</td>
                      <td className="py-1 text-right tabular-nums">{formatCents(c.endingCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>

          <p className="mt-4 text-xs text-white/45 print:hidden">
            Posted entries only (drafts waiting to post are not included). Amounts in (brackets) are cash going out. Click an amount to see the transactions behind it.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function SectionRows({
  title,
  plain,
  rows,
  total,
  totalLabel,
  rowCell,
  period,
  entity,
}: {
  title: string;
  plain: string;
  rows: CfRow[];
  total: number;
  totalLabel: string;
  rowCell: (r: CfRow) => React.ReactNode;
  period: { from: string; to: string };
  entity: string;
}) {
  return (
    <>
      <tr>
        <td colSpan={2} className="px-3 pb-0.5 pt-5 text-xs font-semibold uppercase tracking-wide text-[var(--admin-gold)] print:text-black">
          {title}
        </td>
      </tr>
      <tr>
        <td colSpan={2} className="px-3 pb-2 text-xs text-white/45 print:text-black/60">
          {plain}
        </td>
      </tr>
      {rows.length === 0 ? (
        <tr>
          <td colSpan={2} className="px-3 py-1.5 pl-8 text-xs text-white/40">
            Nothing in this period.
          </td>
        </tr>
      ) : (
        rows.map((r) => (
          <tr key={r.key} className="align-top hover:bg-white/[0.03]">
            <td className="px-3 py-1.5 pl-8">
              <span className="text-white/90 print:text-black">{r.label}</span>
              {r.hint ? <span className="block text-xs text-white/45 print:hidden">{r.hint}</span> : null}
              {r.parts.length > 1 ? (
                <details className="mt-1 print:hidden">
                  <summary className="cursor-pointer text-xs text-white/50 hover:text-white">Show the {r.parts.length} accounts</summary>
                  <ul className="mt-1 space-y-0.5 border-l border-white/10 pl-3 text-xs">
                    {r.parts.map((p) => (
                      <li key={p.code} className="flex justify-between gap-4">
                        <Link href={`/admin/books/ledger?${new URLSearchParams({ entity, account: p.code, from: period.from, to: period.to }).toString()}`} className="text-white/65 hover:underline">
                          {p.name} <span className="text-white/30">{p.code}</span>
                        </Link>
                        <span className={`tabular-nums ${p.cents < 0 ? "text-orange-300/80" : "text-white/65"}`}>{formatCents(p.cents)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </td>
            <td className="whitespace-nowrap px-3 py-1.5 text-right">{rowCell(r)}</td>
          </tr>
        ))
      )}
      <tr className="border-t border-white/15 font-semibold">
        <td className="px-3 py-1.5">{totalLabel.replace("operating", "running the store").replace("investing", "equipment & property").replace("financing", "loans & owners")}</td>
        <td className="px-3 py-1.5 text-right">
          <Amount cents={total} strong />
        </td>
      </tr>
    </>
  );
}
