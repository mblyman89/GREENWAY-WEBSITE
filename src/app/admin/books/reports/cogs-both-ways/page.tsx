/**
 * /admin/books/reports/cogs-both-ways
 *
 * Owner, 2026-12-24: "I would like to add the screen to show the cost of goods
 * sold both ways, our way and the conservative way."
 *
 * Posted lines only, split by the cost class stored on each line. Read-only:
 * looking at this screen never changes which way the books are kept.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildCogsBothWays } from "@/lib/accounting/reports/cogs-both-ways-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/cogs-both-ways";

export default async function CogsBothWaysPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const entity = "greenway";
  const source = await loadPlSource(entity, period.from, period.to);
  const r = source.ok ? buildCogsBothWays({ lines: source.lines, accounts: source.accounts, from: period.from, to: period.to }) : null;
  const ledger = (code: string) =>
    `/admin/books/ledger?${new URLSearchParams({ entity, account: code, from: period.from, to: period.to }).toString()}`;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "cogs_both_ways", from: period.from, to: period.to }).toString()}`;

  return (
    <ReportFrame
      title="Cost of Goods Sold, Both Ways"
      subtitle="How much product cost we claim our way, how much the conservative way, and what the gap is worth."
      period={period}
      basePath={BASE}
      csvHref={r ? csv : undefined}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : r ? (
        <>
          <ReportProblems problems={r.problems} />
          <p className="rounded-xl border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/[0.06] p-4 text-sm text-white/85">{r.headline}</p>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <Way
              title="Conservative way"
              plain="Only what the product itself cost you. This is the version an IRS examiner is least likely to argue with."
              cogs={r.conservativeCents}
              taxable={r.conservativeTaxableCents}
            />
            <Way
              title="Our way"
              plain="The product, plus the share of employee pay you assign to handling it. This is what your books use."
              cogs={r.ourWayCents}
              taxable={r.ourWayTaxableCents}
              strong
            />
          </div>

          <section className="mt-6 overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-white/50">
                  <th className="p-3">Account</th>
                  <th className="p-3 text-right">Conservative</th>
                  <th className="p-3 text-right">Our way</th>
                  <th className="p-3 text-right">Difference</th>
                </tr>
              </thead>
              <tbody>
                {r.rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="border-t border-white/10 p-3 text-white/50">
                      Nothing posted in this period.
                    </td>
                  </tr>
                ) : (
                  r.rows.map((x) => (
                    <tr key={x.code} className="border-t border-white/10 tabular-nums">
                      <td className="p-3">
                        <Link href={ledger(x.code)} className="hover:underline">
                          {x.name}
                        </Link>{" "}
                        <span className="text-[11px] text-white/35">{x.code}</span>
                      </td>
                      <td className="p-3 text-right">{formatCents(x.conservativeCents)}</td>
                      <td className="p-3 text-right">{formatCents(x.ourWayCents)}</td>
                      <td className="p-3 text-right">{formatCents(x.differenceCents)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/25 font-semibold tabular-nums">
                  <td className="p-3">Total cost of goods sold</td>
                  <td className="p-3 text-right">{formatCents(r.conservativeCents)}</td>
                  <td className="p-3 text-right">{formatCents(r.ourWayCents)}</td>
                  <td className="p-3 text-right">{formatCents(r.differenceCents)}</td>
                </tr>
              </tfoot>
            </table>
          </section>

          {r.examples.length > 0 ? (
            <section className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <h2 className="text-base font-semibold text-white">What the gap is worth in tax</h2>
              <p className="mt-1 text-sm text-white/65">
                If the IRS ever turned our way down, this is about how much more federal income tax would be due for this period, before
                penalties and interest. The store&apos;s profit is taxed on your personal return, so the rate depends on your bracket.
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                {r.examples.map((e) => (
                  <div key={e.ratePct} className="rounded-lg border border-white/10 p-3">
                    <dt className="text-xs text-white/55">At {e.ratePct}%</dt>
                    <dd className="text-lg font-bold tabular-nums text-white">{formatCents(e.taxCents)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <p className="mt-5 text-xs text-white/50">
            Posted entries only; drafts are not counted. Which employees count, and how much of their pay, is set on{" "}
            <Link href="/admin/books/payroll" className="underline">
              Payroll & COGS
            </Link>
            . The full split of costs is on{" "}
            <Link href="/admin/books/reports/280e-summary" className="underline">
              the 280E Summary
            </Link>{" "}
            . This is a picture for you and your accountant, not a tax return.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Way({ title, plain, cogs, taxable, strong }: { title: string; plain: string; cogs: number; taxable: number; strong?: boolean }) {
  return (
    <section className={"rounded-xl border p-4 " + (strong ? "border-[var(--admin-accent)]/45 bg-[var(--admin-accent)]/[0.07]" : "border-white/15 bg-white/[0.03]")}>
      <h2 className="text-base font-semibold text-white">{title}</h2>
      <p className="mt-0.5 text-xs text-white/60">{plain}</p>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-white/70">Cost of goods sold</dt>
          <dd className="font-bold tabular-nums text-white">{formatCents(cogs)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-white/70">Left to tax under 280E</dt>
          <dd className="tabular-nums text-white">{formatCents(taxable)}</dd>
        </div>
      </dl>
    </section>
  );
}
