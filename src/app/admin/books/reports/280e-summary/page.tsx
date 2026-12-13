/**
 * /admin/books/reports/280e-summary   (P5 — bible 16 §16.6)
 *
 * THE 280E SUMMARY — which of the period's costs federal tax lets a cannabis
 * seller subtract, and which it does not, using each account's cost class from
 * the chart. Posted lines only. Not a tax return: a plain picture to take to
 * the accountant.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { build280eSummary, buildPlColumns } from "@/lib/accounting/reports/pl-columns-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/280e-summary";

const BUCKET_TONE: Record<string, string> = {
  allowed_cogs: "border-[var(--admin-accent)]/35 bg-[var(--admin-accent)]/[0.06]",
  not_deductible: "border-[var(--admin-orange)]/40 bg-[var(--admin-orange)]/[0.06]",
  personal: "border-white/15 bg-white/[0.03]",
  unclassified: "border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/[0.06]",
};

export default async function S280eSummaryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period ?? (sp.from ? undefined : "ytd"), from: sp.from, to: sp.to });
  const entity = "greenway";

  const source = await loadPlSource(entity, period.from, period.to);
  const pl = source.ok
    ? buildPlColumns({
        lines: source.lines,
        accounts: source.accounts,
        columns: [{ key: "p", label: "Period", from: period.from, to: period.to }],
        totalSpan: { from: period.from, to: period.to },
      })
    : null;
  const s = pl && source.ok ? build280eSummary(pl, source.accounts) : null;
  const ledger = (code: string) =>
    `/admin/books/ledger?${new URLSearchParams({ entity, account: code, from: period.from, to: period.to }).toString()}`;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "s280e", from: period.from, to: period.to }).toString()}`;

  return (
    <ReportFrame
      title="280E Summary"
      subtitle="Which costs federal tax lets you subtract, and which it does not."
      period={period}
      basePath={BASE}
      csvHref={s ? csv : undefined}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : s ? (
        <>
          <ReportProblems problems={s.problems} />

          {/* The three numbers that matter, side by side. */}
          <div className="grid gap-3 md:grid-cols-3">
            <Figure label="Sales" value={formatCents(s.salesCents)} note="Net of discounts and returns" />
            <Figure
              label="Federal tax starts from about"
              value={formatCents(s.taxStartingPointCents)}
              note="Sales (plus other income) minus allowed cost of goods sold"
              strong
            />
            <Figure label="Profit on your books" value={formatCents(s.bookNetIncomeCents)} note="Sales minus every cost" />
          </div>
          <p className="mt-3 text-sm text-white/70">
            Because of §280E, tax is figured on roughly <strong className="text-white">{formatCents(s.taxStartingPointCents)}</strong>, not on
            the {formatCents(s.bookNetIncomeCents)} your books show as profit. The difference is the not-deductible costs below.
          </p>

          <div className="mt-6 space-y-4">
            {s.buckets
              .filter((b) => b.cents !== 0 || b.key === "allowed_cogs" || b.key === "not_deductible")
              .map((b) => (
                <section key={b.key} className={`rounded-xl border p-4 ${BUCKET_TONE[b.key]}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-white">{b.title}</h2>
                    <p className="text-lg font-bold tabular-nums text-white">{formatCents(b.cents)}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-white/60">{b.plain}</p>
                  {b.accounts.length > 0 ? (
                    <table className="mt-3 w-full text-sm">
                      <tbody>
                        {b.accounts.map((a) => (
                          <tr key={a.code} className="border-t border-white/10">
                            <td className="py-1.5 pr-3 text-white/85">
                              {a.name} <span className="ml-1 text-[11px] text-white/35">{a.code}</span>
                            </td>
                            <td className="py-1.5 text-right tabular-nums">
                              <Link href={ledger(a.code)} className="hover:underline">
                                {formatCents(a.cents)}
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="mt-3 text-xs text-white/45">Nothing posted in this period.</p>
                  )}
                </section>
              ))}
          </div>

          <p className="mt-5 text-xs text-white/45">
            Posted entries only. Each account&apos;s bucket comes from its cost class in the{" "}
            <Link href="/admin/books/accounts" className="underline">
              chart of accounts
            </Link>
            . This is a picture for planning and for your accountant — not a tax return.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Figure({ label, value, note, strong }: { label: string; value: string; note: string; strong?: boolean }) {
  return (
    <div
      className={
        "rounded-xl border p-4 " +
        (strong ? "border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/[0.08]" : "border-white/10 bg-white/[0.03]")
      }
    >
      <p className="text-xs uppercase tracking-wide text-white/55">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-white">{value}</p>
      <p className="mt-1 text-xs text-white/50">{note}</p>
    </div>
  );
}
