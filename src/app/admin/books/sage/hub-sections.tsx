/**
 * src/app/admin/books/sage/hub-sections.tsx  (U1: Sage command center)
 *
 * The former Reports → Accounting (Sage 50) content, moved into the Sage
 * Bridge hub as tabs. The server actions and download routes stay under
 * /admin/reports/accounting/* (tests pin their permissions); only the UI
 * moved. Everything here requires financials.view (the hub page checks it).
 */
import Link from "next/link";
import { Button, CHIP_NEUTRAL } from "@/components/admin/ui";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { StatCard } from "@/components/admin/StatCard";
import { formatMinorCurrency } from "@/lib/leafly/format";
import { ReportTable, type ReportColumn } from "@/components/admin/reports/ReportTable";
import { DateRangePicker } from "@/components/admin/reports/DateRangePicker";
import { AccountingSettingsForm } from "@/components/admin/reports/AccountingSettingsForm";
import { resolveRange } from "@/lib/reports/range";
import { buildSage50Journal, getAccountingSettings, type DayJournalSummary } from "@/lib/accounting/sage50";
import {
  SAGE_EXPORT_KINDS,
  getSageCategoryAccounts,
  getSageExportSettings,
  listSageCategoryMapEntries,
  listUnmappedCategories,
} from "@/lib/accounting/sage-exports";
import {
  SageExportSettingsForm,
  SageCategoryAccountsForm,
  SageCategoryMapForm,
} from "@/components/admin/reports/SageExportMappingForms";
import { listSageUploads } from "@/lib/accounting/sage-helper";
import { SAGE_REPORT_KINDS, sageReportKindLabel } from "@/lib/accounting/sage-helper-core";
import { ChartOfAccountsValidator } from "@/components/admin/reports/ChartOfAccountsValidator";
import { uploadSageReportAction, deleteSageReportAction } from "@/app/admin/reports/accounting/sage-actions";

type SPv = Record<string, string | string[] | undefined>;
const str = (sp: SPv, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="mb-4">
        <h2 className="text-sm font-black uppercase tracking-[0.14em] text-white/80">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs text-white/40">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

const summaryColumns: ReportColumn<DayJournalSummary & Record<string, unknown>>[] = [
  { key: "date", header: "Date", emphasis: true },
  { key: "cannabisSalesMinor", header: "Cannabis", align: "right", render: (r) => formatMinorCurrency(r.cannabisSalesMinor) },
  { key: "nonCannabisSalesMinor", header: "Other", align: "right", render: (r) => formatMinorCurrency(r.nonCannabisSalesMinor) },
  { key: "salesTaxMinor", header: "Sales tax", align: "right", render: (r) => formatMinorCurrency(r.salesTaxMinor) },
  { key: "exciseMinor", header: "Excise", align: "right", render: (r) => formatMinorCurrency(r.exciseMinor) },
  { key: "cogsMinor", header: "COGS", align: "right", render: (r) => formatMinorCurrency(r.cogsMinor) },
  { key: "cashCollectedMinor", header: "Cash deposit", align: "right", emphasis: true, render: (r) => formatMinorCurrency(r.cashCollectedMinor) },
];

/** Tab "Sales & purchases": date range, KPIs, GJ + per-type Sage downloads, daily preview. */
export async function SalesSection({ sp }: { sp: SPv }) {
  const canEdit = true;
  const range = resolveRange({ from: str(sp, "from"), to: str(sp, "to"), range: str(sp, "range"), year: str(sp, "year") });
  const qs = `from=${range.fromISO.slice(0, 10)}&to=${range.toISO.slice(0, 10)}`;
  const built = isSupabaseServiceConfigured ? await buildSage50Journal(range.fromISO, range.toISO) : null;
  const totals = (built?.summaries ?? []).reduce(
    (acc, s) => {
      acc.cannabis += s.cannabisSalesMinor;
      acc.other += s.nonCannabisSalesMinor;
      acc.salesTax += s.salesTaxMinor;
      acc.excise += s.exciseMinor;
      acc.cogs += s.cogsMinor;
      acc.cash += s.cashCollectedMinor;
      return acc;
    },
    { cannabis: 0, other: 0, salesTax: 0, excise: 0, cogs: 0, cash: 0 },
  );
  return (
    <div className="space-y-5">
      <DateRangePicker />
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-5 py-3 text-xs leading-relaxed text-white/50">
        Sage 50 Quantum imports a General Journal CSV (File ▸ Select Import/Export). This builds one balanced daily
        entry per business day — debit cash/card clearing &amp; COGS, credit sales (by cannabis/non-cannabis), sales tax
        payable, excise payable, and inventory. Map your GL account ids below to match your Sage 50 chart of accounts,
        then download and import. Always review the figures first.
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Journal days" value={(built?.days ?? 0).toLocaleString()} accent="green" />
        <StatCard label="GL lines" value={(built?.lineCount ?? 0).toLocaleString()} accent="muted" />
        <StatCard label="Cash deposits" value={formatMinorCurrency(totals.cash)} accent="gold" />
        <StatCard label="COGS" value={formatMinorCurrency(totals.cogs)} accent="orange" />
      </div>

      {/* Warnings */}
      {built && built.warnings.length > 0 ? (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/[0.06] p-4">
          <p className="mb-2 text-xs font-black uppercase tracking-[0.12em] text-orange-300">Before importing</p>
          <ul className="space-y-1 text-xs text-orange-100/80">
            {built.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Download */}
      <Section title="Download Sage 50 General Journal" subtitle="One balanced entry per business day for the range.">
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/admin/reports/accounting/export?${qs}`}
              prefetch={false}
              className="rounded-lg bg-[var(--admin-accent)] px-4 py-2 text-sm font-bold text-black transition hover:opacity-90"
            >
              ⬇ Download Sage50_GeneralJournal.csv
            </Link>
            <span className="text-xs text-white/40">Import via File ▸ Select Import/Export ▸ General Journal.</span>
          </div>
        ) : (
          <p className="text-xs text-white/40">Generating the journal requires the “Change settings” permission.</p>
        )}
      </Section>

      {/* Sage 50 export pipeline — Sage-importable CSVs matching the store's real books */}
      <Section
        title="Sage 50 imports — download by data type"
        subtitle="Each file matches the official Sage 50 import spec AND your company's real layout (category customers, G/L trios, tax agencies). Import lists before journals, and Purchases before Receipts so costing lands right."
      >
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            {SAGE_EXPORT_KINDS.map((k) => (
              <Link
                key={k.value}
                href={`/admin/reports/accounting/sage-export?kind=${k.value}&${qs}`}
                prefetch={false}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-white/80 transition hover:border-[var(--admin-accent)]/50 hover:text-white"
              >
                ⬇ {k.label}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-xs text-white/40">Generating Sage exports requires the “Change settings” permission.</p>
        )}
        <p className="mt-3 text-[0.7rem] leading-relaxed text-white/35">
          Import order in Sage 50 (File ▸ Select Import/Export): 1) Vendor list · 2) Purchases · 3) Payments ·
          4) Cash Receipts · 5) Inventory-adjustment General Journal. On the Fields tab check Show for exactly the
          columns in the file, in the same order, and enable “First Row Contains Headings”. Review every file before
          importing — these are drafts for your books, not auto-posted entries.
        </p>
      </Section>

      {/* Journal preview */}
      <Section title="Daily journal preview" subtitle="What will be posted (summarized).">
        <ReportTable
          columns={summaryColumns}
          rows={(built?.summaries ?? []) as (DayJournalSummary & Record<string, unknown>)[]}
          totals={{
            date: "Total",
            cannabisSalesMinor: formatMinorCurrency(totals.cannabis),
            nonCannabisSalesMinor: formatMinorCurrency(totals.other),
            salesTaxMinor: formatMinorCurrency(totals.salesTax),
            exciseMinor: formatMinorCurrency(totals.excise),
            cogsMinor: formatMinorCurrency(totals.cogs),
            cashCollectedMinor: formatMinorCurrency(totals.cash),
          }}
          emptyLabel="No completed orders in range."
        />
      </Section>

    </div>
  );
}

/** Tab "Mappings": store-wide accounts, category buckets, menu map, GL map. */
export async function MappingsSection() {
  const canEdit = true;
  const [settings, sageAccounts, sageExportSettings, categoryMapEntries, unmappedCategories] = await Promise.all([
    getAccountingSettings(),
    getSageCategoryAccounts(),
    getSageExportSettings(),
    listSageCategoryMapEntries(),
    listUnmappedCategories(),
  ]);
  const sageAccountRows = Object.values(sageAccounts)
    .filter((a): a is NonNullable<typeof a> => a !== undefined)
    .sort((a, b) => a.bucket.localeCompare(b.bucket));
  return (
    <div className="space-y-5">
      {/* Store-wide Sage export settings (0091) */}
      <Section
        title="Sage export settings"
        subtitle="Store-wide accounts used by the export files. Pre-seeded from your real Sage company; edit if your chart changes."
      >
        <SageExportSettingsForm settings={sageExportSettings} canEdit={canEdit} />
      </Section>

      {/* Per-bucket category mapping (0091, dynamic since 0092) */}
      <Section
        title="Sage category buckets"
        subtitle="Each category maps to its Sage customers (01-/07-) and G/L trio (sales · COGS · inventory). Add detailed categories (rosin, cartridges, …) below — requires migration 0092."
      >
        <SageCategoryAccountsForm accounts={sageAccountRows} canEdit={canEdit} />
      </Section>

      {/* Menu category → bucket map (0091) */}
      <Section
        title="Menu category → Sage bucket"
        subtitle="Tell the exports which Sage category each back-office menu category belongs to. Unmapped categories are flagged — nothing is guessed."
      >
        <SageCategoryMapForm
          entries={categoryMapEntries}
          unmappedCategories={unmappedCategories}
          canEdit={canEdit}
          buckets={sageAccountRows.map((a) => a.bucket)}
        />
      </Section>

      {/* GL mapping */}
      <Section title="Sage 50 chart-of-accounts mapping" subtitle="Match each bucket to your Sage 50 GL account id.">
        <AccountingSettingsForm settings={settings} canEdit={canEdit} />
      </Section>

    </div>
  );
}

/** "From Sage" uploads: reports exported from Sage (trial balance, aged payables, CHART.CSV …). */
export async function FromSageUploads({ sp }: { sp: SPv }) {
  const uploads = await listSageUploads(25);
  return (
    <div className="space-y-5">
      {/* ── Sage 50 helper: uploads + assistant ──────────────────────────── */}
      {sp.uploaded ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] px-5 py-3 text-xs font-bold text-emerald-200">
          Report uploaded. The assistant can now reference its aggregate summary.
        </div>
      ) : null}

      <Section
        title="Upload reports for Sage import"
        subtitle="Upload the reports you use to key data into Sage (Cultivera / POS exports, or a Sage report export). Choose “Sage Chart of Accounts (CHART.CSV)” to validate your mapped GL accounts. For the fresh-start restructure, upload the Trial Balance (debits/credits are tied out automatically) and Aged Payables (open vendor invoices) — the assistant reads their findings. CSV/Excel/PDF — a .ptb backup can't be read outside Sage, so export a report instead."
      >
        <div className="mb-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.05] px-4 py-3 text-xs text-sky-100/85">
          <p className="font-bold text-sky-200">Setup check: upload a sample export from YOUR Sage company</p>
          <p className="mt-1">
            In Sage: File → Select Import/Export → pick the journal (Receive Money / Cash Receipts, Purchases, Payments, General
            Journal, Vendor List, Time Tickets) → Export, with a date range that has real entries. Upload it here as the matching
            “Sage sample export — …” type. We compare its columns, column order, date format, reference lengths, signs and the IDs
            you use against the exact file we generate (and that the Sage agent will post). Lines starting with CHECK need
            attention; ask the Import Doctor about any of them.
          </p>
        </div>
        <div className="mb-3 rounded-xl border border-violet-500/25 bg-violet-500/[0.05] px-4 py-3 text-xs text-violet-100/85">
          <p className="font-bold text-violet-200">Get advice on your statements and Sage forms</p>
          <p className="mt-1">
            Export a Balance Sheet, Income Statement or Cash Flow from Sage (Reports & Forms → Financial Statements), or a Payroll
            Register, 941 or W-2 report (Reports & Forms → Payroll), as <b>Excel or CSV</b>, and upload it with the matching
            “Financial statement — …” or “Sage form / payroll report — …” type. We run quick checks (does it balance, leftover
            Beginning Balance Equity, negative cash or payables, COGS %, draws in expenses, Social Security/Medicare rates), then open
            the <Link className="underline" href="?tab=doctor">Import doctor + ask</Link> tab and ask: “Review my latest statements and tell me what to fix.”
            PDFs are stored but can&apos;t be read for numbers. Upload the payroll register, 941 and W-2 for the same period and the
            assistant cross-checks their totals. A side-by-side with the back office&apos;s own reports comes later.
          </p>
        </div>
        <form action={uploadSageReportAction} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-white/60">
            Report type
            <select
              name="report_kind"
              defaultValue="cultivera_sales"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white"
            >
              {SAGE_REPORT_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-white/60">
            File
            <input
              type="file"
              name="file"
              accept=".csv,.xlsx,.xls,.pdf,.txt"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-white"
            />
          </label>
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-white/60">
            Notes (optional)
            <input
              name="notes"
              placeholder="e.g. May 2025 Cultivera sales export"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white placeholder:text-white/30"
            />
          </label>
          <Button type="submit" variant="confirm">
            Upload
          </Button>
        </form>

        {uploads.length > 0 ? (
          <ul className="mt-4 divide-y divide-white/5 text-sm">
            {uploads.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <span className="font-mono text-xs text-white/70">{u.file_name}</span>
                  <span className="ml-2 text-xs text-white/40">
                    {sageReportKindLabel(u.report_kind)}
                    {u.summary?.rowCount ? ` · ${u.summary.rowCount} rows` : ""}
                    {u.summary?.columnCount ? ` · ${u.summary.columnCount} cols` : ""}
                    {" · "}
                    {new Date(u.created_at).toLocaleDateString()}
                  </span>
                  {u.summary?.numericTotals && u.summary.numericTotals.length > 0 ? (
                    <div className="mt-0.5 text-[11px] text-white/35">
                      totals:{" "}
                      {u.summary.numericTotals
                        .slice(0, 6)
                        .map((t) => `${t.header}=${t.total.toLocaleString()}`)
                        .join(" · ")}
                    </div>
                  ) : null}
                  {u.summary?.analysis && u.summary.analysis.length > 0 ? (
                    <ul className="mt-1 space-y-0.5">
                      {u.summary.analysis.map((a, i) => (
                        <li
                          key={i}
                          className={`text-[11px] ${
                            a.includes("FAILED") || a.includes("Resolve") || a.startsWith("CHECK")
                              ? "text-amber-300/90"
                              : a.includes("PASSED") || a.startsWith("OK ")
                                ? "text-emerald-300/80"
                                : "text-white/45"
                          }`}
                        >
                          {a}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {u.report_kind === "chart_of_accounts" ? (
                    <ChartOfAccountsValidator uploadId={u.id} />
                  ) : null}
                </div>
                <form action={deleteSageReportAction}>
                  <input type="hidden" name="id" value={u.id} />
                  <button type="submit" className={CHIP_NEUTRAL}>
                    Delete
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-xs text-white/40">No reports uploaded yet.</p>
        )}
      </Section>

    </div>
  );
}
