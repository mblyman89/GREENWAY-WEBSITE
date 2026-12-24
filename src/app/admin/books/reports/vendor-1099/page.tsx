/**
 * /admin/books/reports/vendor-1099   (GAPS-1)
 *
 * 1099 VENDOR TOTALS: who we paid for services and rent in the year, how much,
 * and which of them need a 1099. The owner answers once per payee; the answer
 * is remembered for next year. No tax ID is ever asked for, stored or shown.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolvePeriod } from "@/lib/accounting/reports/report-period-core";
import { loadHistoryLines } from "@/lib/accounting/reports/history-store";
import { readBooksSetting } from "@/lib/accounting/books-settings-store";
import { ANSWER_LABELS, buildVendor1099, FORM_LABELS, parsePayeeSettings, STATUS_LABELS, type Payee1099, type PayeeStatus } from "@/lib/accounting/reports/vendor-1099-core";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { StatCard, TieBox } from "@/components/admin/books/SalesBits";
import { fmtDate, journalHref, Pill } from "@/components/admin/books/HistoryBits";
import { ReadFailed } from "@/components/admin/books/PayrollReportBits";
import { savePayeeAnswerAction } from "./actions";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/vendor-1099";
const TONE: Record<PayeeStatus, "green" | "gold" | "grey" | "orange"> = { need_answer: "orange", need_w9: "gold", ready: "green", under: "grey", none_needed: "grey" };

export default async function Vendor1099Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const today = pacificToday();
  const year = today.slice(0, 4);
  // In January the year being filed is the one that just ended.
  const filingYear = today.slice(5, 7) === "01" ? String(Number(year) - 1) : year;
  const asked = sp.from || sp.period;
  const period = resolvePeriod(today, asked ? { period: sp.period, from: sp.from, to: sp.to } : { period: "custom", from: `${filingYear}-01-01`, to: `${filingYear}-12-31` });

  const [source, answers] = await Promise.all([loadHistoryLines("greenway", period.from, period.to), readBooksSetting("books_1099_payees", "your 1099 answers", parsePayeeSettings)]);
  const r = source.ok && answers.ok ? buildVendor1099({ lines: source.lines, from: period.from, to: period.to, settings: answers.value }) : null;
  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "vendor_1099", from: period.from, to: period.to }).toString()}`;

  return (
    <ReportFrame
      title="1099 Vendor Totals"
      subtitle="Everyone you paid for services or rent this year by bank, check or cash, what each was paid, and who needs a 1099."
      period={period}
      basePath={BASE}
      csvHref={r ? csv : undefined}
    >
      {sp.err ? <p role="alert" className="mb-4 rounded-xl border border-orange-400/50 bg-orange-400/10 p-3 text-sm text-orange-100">{sp.err}</p> : null}
      {sp.ok ? <p role="status" className="mb-4 rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-3 text-sm text-emerald-100">{sp.ok}</p> : null}
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : !answers.ok ? (
        <ReadFailed error={answers.error} />
      ) : r ? (
        <>
          <ReportProblems problems={r.problems} />
          {r.notes.length ? (
            <ul className="mb-4 list-disc space-y-1 rounded-xl border border-white/10 bg-white/[0.02] p-4 pl-8 text-xs text-white/65">
              {r.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          ) : null}
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            <StatCard label="Need your answer" value={r.counts.need_answer} hint="Say what they are, below." gold={r.counts.need_answer > 0} />
            <StatCard label="Get a W-9" value={r.counts.need_w9} hint="Ask before you pay them again." />
            <StatCard label="Send a 1099" value={r.counts.ready} hint={`Paid ${formatCents(r.thresholdCents)} or more in ${r.year}`} />
            <StatCard label="Paid to these payees" cents={r.payeeCents} hint={`${r.payees.length} ${r.payees.length === 1 ? "payee" : "payees"}`} />
          </div>

          <details className="mb-5 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-white/75 print:hidden">
            <summary className="cursor-pointer font-semibold text-white">How to finish your 1099s</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
              <li>Open each payee marked &ldquo;Needs your answer&rdquo; and say what they are. You only do this once.</li>
              <li>Get a signed W-9 from each one that needs a form, then tick the W-9 box. Keep the paper W-9 with your records. Never type a tax ID here.</li>
              <li>In January, set the dates to January 1 through December 31 and use the totals on the forms.</li>
              <li>File on the IRS site. The <Link href="/admin/books/filing" className="underline">Filing Center</Link> has the link and the due date.</li>
            </ol>
          </details>

          {r.payees.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No service or rent payments are posted in this period.</p>
          ) : (
            <div className="space-y-2">{r.payees.map((p) => <PayeeRow key={p.key} p={p} from={period.from} to={period.to} />)}</div>
          )}

          <section className="mt-6 rounded-xl border border-white/10 p-4 text-sm">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-white/50">Every dollar paid out</h2>
            <dl className="mt-2 space-y-1 tabular-nums">
              <Line label="Payees listed above" cents={r.payeeCents} />
              {r.leftOut.map((l) => <Line key={l.reason} label={l.label} cents={l.cents} />)}
              <Line label="Total paid" cents={r.totalPaidCents} strong />
            </dl>
          </section>
          <TieBox ok={r.ties}>The payees and the left-out amounts add up to every payment posted in this period.</TieBox>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Line({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "border-t border-white/20 pt-1 font-semibold" : "text-white/75"}`}>
      <dt>{label}</dt>
      <dd>{formatCents(cents)}</dd>
    </div>
  );
}

function PayeeRow({ p, from, to }: { p: Payee1099; from: string; to: string }) {
  const field = "mt-1 w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2 text-sm text-white";
  return (
    <details className="rounded-xl border border-white/10 bg-white/[0.02]">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-3 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium text-white">{p.name}</span>
        <span className="text-xs text-white/50">{p.form ? FORM_LABELS[p.form] : p.accounts.map((a) => a.name).join(", ")}</span>
        <Pill tone={TONE[p.status]}>{STATUS_LABELS[p.status]}</Pill>
        <span className="tabular-nums font-semibold text-white">{formatCents(p.totalCents)}</span>
      </summary>
      <div className="grid gap-4 border-t border-white/10 p-4 md:grid-cols-2">
        <form action={savePayeeAnswerAction} className="space-y-3 print:hidden">
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="to" value={to} />
          {[p.key, ...p.names].map((n) => <input key={n} type="hidden" name="key" value={n} />)}
          <label className="block text-xs text-white/60">
            What are they?
            <select name="answer" defaultValue={p.setting.answer ?? p.suggested ?? ""} className={field}>
              <option value="">Not sure yet</option>
              {Object.entries(ANSWER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block text-xs text-white/60">
            Real name, if the bank&rsquo;s wording is not it
            <input name="realName" defaultValue={p.setting.realName ?? ""} maxLength={120} autoComplete="off" className={field} />
            <span className="mt-1 block text-[11px] text-white/40">Give two payees the same real name and they are added together.</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-white/80">
            <input type="checkbox" name="w9" defaultChecked={p.setting.w9} /> I have their signed W-9
          </label>
          <button className="rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black">Save</button>
        </form>
        <div>
          <p className="text-xs uppercase tracking-wide text-white/45">Payments</p>
          <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto text-xs">
            {p.payments.map((x, i) => (
              <li key={`${x.journalNo}-${i}`} className="flex justify-between gap-3">
                <Link href={journalHref(x.journalNo, x.date)} className="text-white/75 underline-offset-2 hover:underline">{fmtDate(x.date)} · {x.accountName}</Link>
                <span className="tabular-nums">{formatCents(x.amountCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
