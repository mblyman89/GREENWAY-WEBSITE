/**
 * /admin/books/reports/pl-compare   (P5 — bible 16 §16.6)
 *
 * PROFIT & LOSS COMPARISON — QuickBooks' "Profit and Loss Comparison": this
 * period beside the previous period (or the same period last year), with the
 * $ change and % change. Posted lines only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { entityParams, reportEntity, resolvePeriod, formatPeriodLabel } from "@/lib/accounting/reports/report-period-core";
import {
  buildPlColumns,
  changeTenthsPct,
  comparisonColumns,
  type CompareMode,
  type PlRow,
} from "@/lib/accounting/reports/pl-columns-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { PlColumnsTable } from "@/components/admin/books/PlColumnsTable";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/pl-compare";

/** Rows where a bigger number is good news (sales, profit). Costs are the reverse. */
function goodWhenUp(row: PlRow): boolean {
  return /sales|income|gross_profit|net_income/.test(row.key) && !/other_expense/.test(row.key);
}

export default async function PlComparePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });
  const mode: CompareMode = sp.compare === "prior_year" ? "prior_year" : "prior_period";
  const entity = reportEntity(sp.entity);

  const cols = comparisonColumns(period.from, period.to, mode, "This period");
  const [cur, cmp] = cols;
  const source = await loadPlSource(entity, cmp.from < cur.from ? cmp.from : cur.from, cur.to > cmp.to ? cur.to : cmp.to);
  const report = source.ok
    ? buildPlColumns({ lines: source.lines, accounts: source.accounts, columns: cols, totalSpan: { from: cur.from, to: cur.to } })
    : null;

  // Facts this report needs — sectionKey decides which rows are "good when up".
  const sectionOf = new Map<string, string>();
  report?.sections.forEach((s) => {
    s.rows.forEach((r) => sectionOf.set(r.key, s.key));
    sectionOf.set(s.total.key, s.key);
  });
  const isGoodUp = (r: PlRow) => {
    const sk = sectionOf.get(r.key);
    if (sk) return sk === "sales" || sk === "other_income";
    return goodWhenUp(r);
  };

  const extra = [
    {
      label: "$ Change",
      value: (r: PlRow) => {
        const d = r.cents[0] - r.cents[1];
        return d === 0 ? "—" : formatCents(d);
      },
      tone: (r: PlRow) => {
        const d = r.cents[0] - r.cents[1];
        if (d === 0) return null;
        return (d > 0) === isGoodUp(r) ? ("good" as const) : ("bad" as const);
      },
    },
    {
      label: "% Change",
      value: (r: PlRow) => {
        const p = changeTenthsPct(r.cents[0], r.cents[1]);
        if (p === null) return r.cents[0] === 0 ? "—" : "new";
        if (p > 9990) return "over +999%";
        if (p < -9990) return "over -999%";
        return `${p > 0 ? "+" : ""}${(p / 10).toFixed(1)}%`;
      },
    },
  ];

  const modeLink = (m: CompareMode, label: string) => {
    const q = new URLSearchParams({ period: period.preset, compare: m });
    if (period.preset === "custom") {
      q.set("from", period.from);
      q.set("to", period.to);
    }
    return (
      <Link
        href={`${BASE}?${q.toString()}`}
        className={
          "rounded-full border px-3 py-1 text-xs " +
          (mode === m ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")
        }
      >
        {label}
      </Link>
    );
  };

  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "pl_compare", from: period.from, to: period.to, compare: mode, ...entityParams(entity) }).toString()}`;

  return (
    <ReportFrame
      title="Profit & Loss Comparison"
      subtitle="Did you do better or worse than before? Green is good news, orange is worth a look."
      period={period}
      basePath={BASE}
      entitySwitch={entity}
      extraParams={{ compare: mode, ...entityParams(entity) }}
      csvHref={report ? csv : undefined}
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">Compare with</span>
          {modeLink("prior_period", "Previous period")}
          {modeLink("prior_year", "Same period last year")}
          <span className="ml-2 text-xs text-white/50">({formatPeriodLabel(cmp.from, cmp.to)})</span>
        </div>
      }
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : report ? (
        <>
          <ReportProblems problems={report.problems} />
          <p className="mb-3 text-center text-xs text-white/55">
            This period: <strong className="text-white/80">{formatPeriodLabel(cur.from, cur.to)}</strong> · compared with{" "}
            <strong className="text-white/80">{formatPeriodLabel(cmp.from, cmp.to)}</strong>
          </p>
          <PlColumnsTable
            report={{ ...report, columns: [{ ...cur, label: "This period" }, { ...cmp, label: mode === "prior_year" ? "Last year" : "Previous" }] }}
            entity={entity}
            showTotal={false}
            totalLabel=""
            totalSpan={{ from: cur.from, to: cur.to }}
            extra={extra}
          />
          {cmp.to < "2026-11-01" ? (
            <p className="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs text-white/60">
              The books in this system start in November 2026, so the comparison column is empty for earlier dates. Your
              Sage history covers the time before that.
            </p>
          ) : null}
          <p className="mt-4 text-xs text-white/45 print:hidden">
            Posted entries only. Click any amount to see the transactions behind it.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}
