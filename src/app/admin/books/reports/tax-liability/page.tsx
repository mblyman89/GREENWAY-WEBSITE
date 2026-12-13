/**
 * /admin/books/reports/tax-liability   (PR-7 — bible 16 §16.6)
 *
 * EXCISE & SALES TAX LIABILITY — QuickBooks' "Sales Tax Liability": for each
 * tax account, what you owed at the start, what you collected, what you paid
 * the state, and what you still owe — with a month-by-month roll-forward.
 * Accounts 32000 (excise, trust), 32100 (sales tax, trust), 32200 (B&O).
 * Posted lines only. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { buildTaxLiability, TAX_ACCOUNTS, type TaxAccountReport } from "@/lib/accounting/reports/sales-core";
import { loadBalanceLines } from "@/lib/accounting/reports/sales-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { Cents, SalesTabs, StatCard, ledgerHref } from "@/components/admin/books/SalesBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/tax-liability";

export default async function TaxLiabilityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolvePeriod(pacificToday(), { period: sp.period, from: sp.from, to: sp.to });

  const source = await loadBalanceLines(
    "greenway",
    TAX_ACCOUNTS.map((a) => a.code),
    period.to,
  );
  const t = source.ok ? buildTaxLiability(source.lines, period.from, period.to) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "tax_liability", from: period.from, to: period.to }).toString()}`;
  const trust = t ? t.accounts.filter((a) => a.code !== "32200").reduce((s, a) => s + a.endCents, 0) : 0;
  const nothingPaid = !!t && t.totals.paidCents === 0 && t.totals.endCents > 0;

  return (
    <ReportFrame
      title="Excise & Sales Tax Liability"
      subtitle="Tax you collected for the state, what you have paid, and what you still owe."
      period={period}
      basePath={BASE}
      csvHref={t ? csv : undefined}
      controls={<SalesTabs active="tax" from={period.from} to={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : t ? (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Owed at the start" cents={t.totals.startCents} />
            <StatCard label="Collected" cents={t.totals.collectedCents} hint="Added at the register during the period." />
            <StatCard label="Paid to the state" cents={t.totals.paidCents} hint={t.totals.paidCents === 0 ? "No tax payments are posted yet." : undefined} />
            <StatCard label="Still owed" cents={t.totals.endCents} hint={`Trust money (excise + sales tax): ${formatCents(trust)}`} gold />
          </div>

          {nothingPaid ? (
            <div className="mb-5 rounded-xl border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/[0.06] p-3 text-xs text-white/80 print:border-black/30 print:text-black">
              <strong className="text-[var(--admin-gold)] print:text-black">Keep this money set aside.</strong> Excise and sales tax are trust funds — they belong
              to the state the moment a customer pays. When you pay a return, record it so it shows here as “Paid”.
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm text-white print:text-black">
              <thead>
                <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                  <th className="px-3 py-2 text-left font-medium">Tax</th>
                  <th className="px-3 py-2 text-right font-medium">Owed at start</th>
                  <th className="px-3 py-2 text-right font-medium">+ Collected</th>
                  <th className="px-3 py-2 text-right font-medium">− Paid</th>
                  <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">= Owed at end</th>
                </tr>
              </thead>
              <tbody>
                {t.accounts.map((a) => (
                  <TaxRows key={a.code} a={a} from={period.from} to={period.to} />
                ))}
                <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] font-bold">
                  <td className="px-3 py-2.5">Total</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <Cents cents={t.totals.startCents} strong />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <Cents cents={t.totals.collectedCents} strong />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <Cents cents={t.totals.paidCents} strong />
                  </td>
                  <td className="whitespace-nowrap border-l border-white/10 px-3 py-2.5 text-right text-base">
                    <Cents cents={t.totals.endCents} strong />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs text-white/45 print:hidden">
            “Owed at end” is each account&apos;s balance on the books on {period.label.split(" – ").pop()}. For the return figures themselves, see{" "}
            <Link href="/admin/reports/excise" className="underline hover:text-white">
              Excise Tax (LIQ-1295)
            </Link>{" "}
            and{" "}
            <Link href="/admin/books/wa-taxes" className="underline hover:text-white">
              WA Taxes (DOR)
            </Link>
            . Click an amount to see its entries.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function TaxRows({ a, from, to }: { a: TaxAccountReport; from: string; to: string }) {
  const empty = a.startCents === 0 && a.collectedCents === 0 && a.paidCents === 0;
  return (
    <>
      <tr className="border-b border-white/[0.05] align-top">
        <td className="px-3 pb-1 pt-3">
          <p className="font-semibold text-white print:text-black">
            {a.name} <span className="ml-1 text-[11px] font-normal text-white/35">{a.code}</span>
          </p>
          <p className="mt-0.5 max-w-md text-[11px] leading-snug text-white/50 print:text-black/60">{a.plain}</p>
          <p className="mt-0.5 max-w-md text-[11px] leading-snug text-white/40 print:text-black/50">{a.due}</p>
        </td>
        <td className="whitespace-nowrap px-3 pt-3 text-right">
          <Cents cents={a.startCents} muted />
        </td>
        <td className="whitespace-nowrap px-3 pt-3 text-right">
          {a.collectedCents ? (
            <Link href={ledgerHref(a.code, from, to)} className="hover:underline" title="See the entries">
              <Cents cents={a.collectedCents} />
            </Link>
          ) : (
            <Cents cents={0} muted />
          )}
        </td>
        <td className="whitespace-nowrap px-3 pt-3 text-right">
          <Cents cents={a.paidCents} muted />
        </td>
        <td className="whitespace-nowrap border-l border-white/10 px-3 pt-3 text-right font-semibold">
          <Link href={ledgerHref(a.code, null, to)} className="hover:underline" title="See every entry">
            <Cents cents={a.endCents} strong={!empty} muted={empty} />
          </Link>
        </td>
      </tr>
      {a.months.length > 1
        ? a.months.map((m) => (
            <tr key={m.key} className="text-xs text-white/60 print:text-black/70">
              <td className="px-3 py-0.5 pl-7">{monthName(m.key)}</td>
              <td />
              <td className="whitespace-nowrap px-3 py-0.5 text-right tabular-nums">{m.collectedCents ? formatCents(m.collectedCents) : "—"}</td>
              <td className="whitespace-nowrap px-3 py-0.5 text-right tabular-nums">{m.paidCents ? formatCents(m.paidCents) : "—"}</td>
              <td className="whitespace-nowrap border-l border-white/10 px-3 py-0.5 text-right tabular-nums">{formatCents(m.endCents)}</td>
            </tr>
          ))
        : null}
      <tr>
        <td colSpan={5} className="pb-2" />
      </tr>
    </>
  );
}

function monthName(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
