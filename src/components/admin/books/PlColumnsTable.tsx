/**
 * PlColumnsTable — renders a column P&L (by month, or comparison) the way
 * QuickBooks does: section heading, account rows indented, a bold total per
 * section, then Gross profit and Net income as strong summary rows.
 *
 * Every account amount links to the General Ledger for that account and that
 * column's dates (drill-down rule, bible 16 §16.6). No arithmetic about money
 * happens here beyond formatting; extra columns ($ change / % change) come in
 * pre-computed via `extra`.
 */
import Link from "next/link";

import { formatCents } from "@/lib/accounting/financial-statements-core";
import type { PlColumnsReport, PlRow } from "@/lib/accounting/reports/pl-columns-core";

export type ExtraColumn = {
  label: string;
  /** Text for a row, given the row. */
  value: (row: PlRow) => string;
  /** Optional tone per row: "up" good (green), "down" bad (orange). */
  tone?: (row: PlRow) => "good" | "bad" | null;
};

function money(c: number): string {
  return c === 0 ? "—" : formatCents(c);
}

function ledgerHref(entity: string, code: string, from: string, to: string): string {
  return `/admin/books/ledger?${new URLSearchParams({ entity, account: code, from, to }).toString()}`;
}

export function PlColumnsTable({
  report,
  entity,
  showTotal,
  totalLabel,
  totalSpan,
  extra,
}: {
  report: PlColumnsReport;
  entity: string;
  showTotal: boolean;
  totalLabel: string;
  totalSpan: { from: string; to: string };
  extra?: ExtraColumn[];
}) {
  const cols = report.columns;
  const extras = extra ?? [];
  const colCount = 1 + cols.length + (showTotal ? 1 : 0) + extras.length;

  const toneCls = (t: "good" | "bad" | null | undefined) =>
    t === "good" ? "text-[var(--admin-accent)]" : t === "bad" ? "text-[var(--admin-orange)]" : "";

  const cells = (row: PlRow, strong: boolean) => (
    <>
      {cols.map((c, i) => (
        <td key={c.key} className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
          {row.accountCode && row.cents[i] !== 0 ? (
            <Link href={ledgerHref(entity, row.accountCode, c.from, c.to)} className="hover:underline" title="See the transactions">
              {money(row.cents[i])}
            </Link>
          ) : (
            <span className={strong ? "" : "text-white/80"}>{money(row.cents[i])}</span>
          )}
        </td>
      ))}
      {showTotal ? (
        <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right font-semibold tabular-nums">
          {row.accountCode && row.totalCents !== 0 ? (
            <Link href={ledgerHref(entity, row.accountCode, totalSpan.from, totalSpan.to)} className="hover:underline">
              {money(row.totalCents)}
            </Link>
          ) : (
            money(row.totalCents)
          )}
        </td>
      ) : null}
      {extras.map((x) => (
        <td key={x.label} className={`whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right tabular-nums ${toneCls(x.tone?.(row))}`}>
          {x.value(row)}
        </td>
      ))}
    </>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm text-white print:text-black">
        <thead>
          <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
            <th className="px-3 py-2 text-left font-medium">Account</th>
            {cols.map((c) => (
              <th key={c.key} className="whitespace-nowrap px-3 py-2 text-right font-medium">
                {c.label}
              </th>
            ))}
            {showTotal ? <th className="whitespace-nowrap border-l border-white/10 px-3 py-2 text-right font-semibold">{totalLabel}</th> : null}
            {extras.map((x) => (
              <th key={x.label} className="whitespace-nowrap border-l border-white/10 px-3 py-2 text-right font-medium">
                {x.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.sections.map((s) => {
            if (s.rows.length === 0 && (s.key === "other_income" || s.key === "other_expense")) return null;
            return (
              <SectionRows key={s.key} title={s.title} colCount={colCount}>
                {s.rows.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="px-3 py-1.5 pl-8 text-xs text-white/40">
                      Nothing posted in this period.
                    </td>
                  </tr>
                ) : (
                  s.rows.map((r) => (
                    <tr key={r.key} className="hover:bg-white/[0.03]">
                      <td className="px-3 py-1.5 pl-8 text-white/85 print:text-black">
                        {r.label}
                        <span className="ml-2 text-[11px] text-white/35 print:hidden">{r.accountCode}</span>
                      </td>
                      {cells(r, false)}
                    </tr>
                  ))
                )}
                <tr className="border-t border-white/15 font-semibold">
                  <td className="px-3 py-1.5">{s.total.label}</td>
                  {cells(s.total, true)}
                </tr>
                {s.key === "cogs" ? (
                  <tr className="border-y border-white/25 bg-white/[0.04] font-semibold">
                    <td className="px-3 py-2">Gross profit</td>
                    {cells(report.grossProfit, true)}
                  </tr>
                ) : null}
              </SectionRows>
            );
          })}
          <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] text-base font-bold">
            <td className="px-3 py-2.5">Net income</td>
            {cells(report.netIncome, true)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SectionRows({ title, colCount, children }: { title: string; colCount: number; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={colCount} className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-[var(--admin-gold)] print:text-black">
          {title}
        </td>
      </tr>
      {children}
    </>
  );
}
