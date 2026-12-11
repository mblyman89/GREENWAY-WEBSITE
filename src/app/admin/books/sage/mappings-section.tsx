/**
 * MP1: Sage hub tab "Mappings" (moved here from hub-sections.tsx and upgraded).
 *
 *  1. Readiness scoreboard over the WHOLE Sage setup, each line linking to the place that fixes it.
 *  2. Every category in the system (Types registry + live menu + saved rows) auto-listed with an
 *     empty bucket box, a suggestion, and one bulk save.
 *  3. Every mapped G/L account checked against the uploaded Sage chart (exists, active, right type),
 *     with a suggestion when a box is empty or wrong.
 *  4. The existing store / bucket / GL forms, now with the chart picker on every account box.
 * Nothing is saved without the owner pressing a button; suggestions are never written on their own.
 */
import Link from "next/link";
import { getAccountingSettings } from "@/lib/accounting/sage50";
import { getSageCategoryAccounts, getSageExportSettings, getSageCategoryMap, listLiveCategoryCounts } from "@/lib/accounting/sage-exports";
import { listSageAccounts, listBankAccounts, listActiveEmployees, listVendorPicks, getSageBridgeSettings, countEmployeesWithPayrollAccounts } from "@/lib/accounting/sage-bridge";
import { listWebsiteCategoryTypes } from "@/lib/pos/types-store";
import {
  buildCategoryRows, checkAccount, suggestChartAccount, mappingReadiness, CLEAR_MAPPING,
  type AccountKind, type AccountCheck, type BucketDef,
} from "@/lib/accounting/sage-mappings-core";
import { SageExportSettingsForm, SageCategoryAccountsForm } from "@/components/admin/reports/SageExportMappingForms";
import { AccountingSettingsForm } from "@/components/admin/reports/AccountingSettingsForm";
import { saveCategoryMapBulkAction } from "./actions";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const sel = "rounded border border-[var(--admin-border)] bg-black/30 px-2 py-0.5 text-sm";
const DOT = { ok: "bg-emerald-400", warn: "bg-amber-400", missing: "bg-red-400" } as const;
const CHECK_CLS: Record<AccountCheck["state"], string> = {
  ok: "text-emerald-300", empty: "text-amber-300", nochart: "text-[var(--admin-text-faint)]", missing: "text-red-300", inactive: "text-red-300", type: "text-amber-300",
};
const CHART_LIST = "sage-chart-map";

function Head({ id, title, help }: { id: string; title: string; help: string }) {
  return (
    <div id={id} className="mb-2 scroll-mt-24">
      <h3 className="font-semibold">{title}</h3>
      <p className="text-xs text-[var(--admin-text-muted)]">{help}</p>
    </div>
  );
}

export async function MappingsSection() {
  const [settings, accounts, exportSettings, map, live, registry, chart, banks, employees, vendors, bridge, withPayroll] = await Promise.all([
    getAccountingSettings(), getSageCategoryAccounts(), getSageExportSettings(), getSageCategoryMap(), listLiveCategoryCounts(),
    listWebsiteCategoryTypes({ includeInactive: false }), listSageAccounts(), listBankAccounts(), listActiveEmployees(), listVendorPicks(),
    getSageBridgeSettings(), countEmployeesWithPayrollAccounts(),
  ]);
  const bucketRows = Object.values(accounts).filter((a): a is NonNullable<typeof a> => !!a).sort((a, b) => a.bucket.localeCompare(b.bucket));
  const buckets: BucketDef[] = bucketRows.map((b) => ({ bucket: b.bucket, label: b.label, isCannabis: b.isCannabis }));
  const cats = buildCategoryRows({ registry: registry.map((r) => ({ value: r.value, label: r.label })), live, map, buckets });
  const active = chart.filter((a) => !a.inactive);

  // Store-wide accounts (unique DB columns; the two forms below share some of them).
  const store: { label: string; id: string; kind: AccountKind; words: string[]; required: boolean; key?: string }[] = [
    { label: "Cash on hand", id: exportSettings.glCashOnHand, kind: "cash", words: ["cash on hand", "cash drawer", "petty", "cash"], required: true },
    { label: "Bank / checking", id: exportSettings.glBankAccount, kind: "cash", words: ["checking", "bank"], required: true },
    { label: "Accounts payable", id: exportSettings.glApAccount, kind: "ap", words: ["accounts payable", "payable"], required: true },
    { label: "Purchases default", id: exportSettings.glPurchasesDefault, kind: "asset_or_expense", words: ["inventory", "purchases"], required: true },
    { label: "Sales tax payable", id: settings.glSalesTaxPayable, kind: "liability", words: ["sales tax", "dor"], required: true , key: "gl_sales_tax_payable" },
    { label: "Excise tax payable", id: settings.glExciseTaxPayable, kind: "liability", words: ["excise", "lcb", "cannabis tax"], required: true , key: "gl_excise_tax_payable" },
    { label: "Sales discounts (optional)", id: settings.glDiscounts, kind: "income", words: ["discount"], required: false , key: "gl_discounts" },
    { label: "Daily journal: cash/card clearing", id: settings.glCashClearing, kind: "any", words: ["undeposited", "clearing", "cash on hand"], required: false , key: "gl_cash_clearing" },
    { label: "Daily journal: sales cannabis", id: settings.glSalesCannabis, kind: "income", words: ["cannabis", "sales"], required: false , key: "gl_sales_cannabis" },
    { label: "Daily journal: sales non-cannabis", id: settings.glSalesNonCannabis, kind: "income", words: ["non", "merch", "accessor"], required: false , key: "gl_sales_non_cannabis" },
    { label: "Daily journal: COGS", id: settings.glCogs, kind: "cogs", words: ["cost of goods", "cogs"], required: false , key: "gl_cogs" },
    { label: "Daily journal: inventory", id: settings.glInventory, kind: "inventory", words: ["inventory"], required: false , key: "gl_inventory" },
  ];
  const storeChecks = store.map((s) => ({ ...s, check: checkAccount(active.length ? chart : [], s.id, s.kind) }));
  const bucketChecks = bucketRows.map((b) => {
    const word = b.label.toLowerCase().replace(/[-_]/g, " ");
    const trio = [
      { what: "Sales", id: b.glSales, kind: "income" as const },
      { what: "COGS", id: b.glCogs, kind: "cogs" as const },
      { what: "Inventory", id: b.glInventory, kind: "inventory" as const },
    ].map((t) => ({ ...t, check: checkAccount(active.length ? chart : [], t.id, t.kind), word }));
    return { bucket: b.bucket, label: b.label, trio, customersSet: !!(b.salesCustomerId && b.cogsCustomerId) };
  });
  const expenseVendors = vendors.filter((v) => v.vendor_kind !== "cannabis");
  const ready = mappingReadiness({
    chartCount: active.length,
    storeAccounts: storeChecks.filter((s) => s.required).map((s) => ({ label: s.label, check: s.check })),
    bucketChecks: bucketChecks.map((b) => ({ bucket: b.bucket, checks: b.trio.map((t) => t.check), customersSet: b.customersSet })),
    categories: cats,
    banks: { total: banks.length, mapped: banks.filter((b) => b.sage_cash_account).length },
    employees: { total: employees.length, mapped: employees.filter((e) => e.sage_employee_id).length, withPayrollAccounts: withPayroll },
    expenseVendors: { total: expenseVendors.length, mapped: expenseVendors.filter((v) => v.sage_vendor_id).length },
    taxAgencies: { excise: bridge.excise, stateTax: bridge.stateTax, localTax: bridge.localTax },
  });
  const empty = cats.filter((c) => !c.bucket || c.staleBucket);
  const withSuggestion = empty.filter((c) => c.suggested).length;
  const sugg = (kind: AccountKind, words: string[], check: AccountCheck) =>
    check.state === "ok" || check.state === "nochart" ? "" : suggestChartAccount(active, kind, words);

  return (
    <div className="space-y-5">
      <datalist id={CHART_LIST}>
        {active.map((a) => <option key={a.account_id} value={a.account_id}>{`${a.description} (${a.account_type ?? "?"})`}</option>)}
      </datalist>

      {/* 1 · Readiness */}
      <div className={box}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Sage mapping readiness</h3>
          <span className={`text-2xl font-black ${ready.score >= 90 ? "text-emerald-300" : ready.score >= 60 ? "text-amber-300" : "text-red-300"}`}>{ready.score}%</span>
        </div>
        <p className="mb-2 text-xs text-[var(--admin-text-muted)]">Everything the exports and the Sage agent need, in one place. Click a line to go where it is fixed.</p>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {ready.items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-white/5">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[i.status]}`} />
                <span><b>{i.label}</b> <span className="text-xs text-[var(--admin-text-muted)]">· {i.detail}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {/* 2 · Every category → bucket */}
      <div className={box}>
        <Head id="categories" title={`Every category → Sage bucket (${cats.length} categories, ${empty.length} empty)`}
          help="Every category from Settings → Types, the live menu and earlier mappings is listed automatically. Empty boxes are yours to fill; a suggestion is shown next to each but is only saved if you choose it or press the suggestions button. Live categories that stay empty export to non-cannabis (if the tax engine agrees) or are skipped and flagged." />
        {cats.length === 0 ? <p className="text-sm text-[var(--admin-text-muted)]">No categories found yet.</p> : (
          <form action={saveCategoryMapBulkAction}>
            <div className="max-h-[32rem] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-[var(--admin-surface)] text-left text-xs text-[var(--admin-text-muted)]">
                  <tr><th className="py-1 pr-2">Category</th><th className="pr-2">Where it comes from</th><th className="pr-2">Sage bucket</th><th>Suggestion</th></tr>
                </thead>
                <tbody>
                  {cats.map((c) => {
                    const cur = c.staleBucket ? "" : c.bucket;
                    return (
                      <tr key={c.source} className={`border-t border-white/5 ${!cur ? "bg-amber-500/[0.05]" : ""}`}>
                        <td className="py-1 pr-2"><span className="font-medium">{c.label}</span>{c.label.toLowerCase() !== c.source ? <span className="ml-1 font-mono text-[10px] text-[var(--admin-text-faint)]">{c.source}</span> : null}</td>
                        <td className="pr-2 text-xs text-[var(--admin-text-muted)]">
                          {[c.inRegistry ? "Types" : "", c.live ? `live menu · ${c.products} product${c.products === 1 ? "" : "s"}` : "", c.via === "map" ? "saved" : c.via === "identity" ? "same name as bucket" : ""].filter(Boolean).join(" · ")}
                          {c.staleBucket ? <span className="ml-1 text-red-300">saved bucket “{c.bucket}” no longer exists</span> : null}
                        </td>
                        <td className="pr-2">
                          <input type="hidden" name={`cur.${c.source}`} value={cur} />
                          {c.via === "map" ? <input type="hidden" name={`saved.${c.source}`} value="1" /> : null}
                          {c.suggested ? <input type="hidden" name={`sug.${c.source}`} value={c.suggested} /> : null}
                          <select name={`cat.${c.source}`} defaultValue={cur || c.suggested || ""} className={`${sel} ${!cur && c.suggested ? "border-sky-400/60 text-sky-200" : ""}`} title={!cur && c.suggested ? "Pre-filled from the suggestion; saved only when you press Save" : undefined}>
                            <option value="">— empty —</option>
                            {buckets.map((b) => <option key={b.bucket} value={b.bucket}>{b.label}{b.isCannabis ? "" : " (non-cannabis)"}</option>)}
                            {c.via === "map" ? <option value={CLEAR_MAPPING}>✕ remove saved mapping</option> : null}
                          </select>
                        </td>
                        <td className="text-xs">{c.suggested ? <span className="text-sky-300">{!cur ? "pre-filled: " : ""}{buckets.find((b) => b.bucket === c.suggested)?.label ?? c.suggested}</span> : !cur ? <span className="text-[var(--admin-text-faint)]">no guess</span> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="submit" className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500">Save category mappings</button>
              {withSuggestion > 0 ? (
                <button type="submit" name="apply_suggested" value="1" className="rounded border border-sky-400/50 px-3 py-1.5 text-sm text-sky-200 hover:bg-sky-900/30">
                  Save + fill {withSuggestion} empty box{withSuggestion === 1 ? "" : "es"} with suggestions
                </button>
              ) : null}
            </div>
          </form>
        )}
      </div>

      {/* 3 · Account check */}
      <div className={box}>
        <Head id="accounts" title="Account check against your Sage chart"
          help={active.length ? `Every account ID below is looked up in your uploaded chart (${active.length} active accounts): it must exist, be active and be the right type. A suggestion appears when a box is empty or wrong; edit it in the forms underneath.` : "Upload CHART.CSV on tab 2 and every account below is checked and suggested automatically."} />
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-[var(--admin-text-muted)]"><tr><th className="py-1 pr-2">Mapping</th><th className="pr-2">Account</th><th className="pr-2">Check</th><th>Suggestion</th></tr></thead>
          <tbody>
            {storeChecks.map((s) => {
              const sg = sugg(s.kind, s.words, s.check);
              return (
                <tr key={s.label} className="border-t border-white/5">
                  <td className="py-1 pr-2">{s.label}</td><td className="pr-2 font-mono text-xs">{s.id || "—"}</td>
                  <td className={`pr-2 text-xs ${s.check.state === "empty" && !s.required ? "text-[var(--admin-text-faint)]" : CHECK_CLS[s.check.state]}`}>{s.check.text}</td>
                  <td className="font-mono text-xs text-sky-300">{sg}</td>
                </tr>
              );
            })}
            {bucketChecks.flatMap((b) => b.trio.map((t) => {
              const sg = sugg(t.kind, [t.word, t.what === "COGS" ? "cost" : t.what.toLowerCase()], t.check);
              return (
                <tr key={`${b.bucket}.${t.what}`} className="border-t border-white/5">
                  <td className="py-1 pr-2">{b.label} · {t.what}{!b.customersSet && t.what === "Sales" ? <span className="ml-1 text-xs text-amber-300">(customer IDs missing)</span> : null}</td>
                  <td className="pr-2 font-mono text-xs">{t.id || "—"}</td>
                  <td className={`pr-2 text-xs ${CHECK_CLS[t.check.state]}`}>{t.check.text}</td>
                  <td className="font-mono text-xs text-sky-300">{sg}</td>
                </tr>
              );
            }))}
          </tbody>
        </table>
      </div>

      {/* 4 · Existing forms with the chart picker */}
      <div className={box}>
        <Head id="store" title="Store-wide export accounts" help="Cash on hand, bank, payables, purchases and the two sales tax IDs used by every export file. Start typing to pick from your Sage chart." />
        <SageExportSettingsForm settings={exportSettings} canEdit chartListId={CHART_LIST} />
      </div>
      <div className={box}>
        <Head id="buckets" title="Sage category buckets" help="Each bucket has its Sage customers (01-/07-) and its G/L trio (sales · COGS · inventory). Add a detailed bucket (rosin, cartridges…) and it appears in the category table above." />
        <SageCategoryAccountsForm accounts={bucketRows} canEdit chartListId={CHART_LIST} />
      </div>
      <div className={box}>
        <Head id="gl" title="Tax payables + daily journal accounts" help="Sales tax and excise payable (used by every receipts export), the optional discounts account, and the accounts for the daily journal summary on tab 6." />
        <AccountingSettingsForm settings={settings} canEdit chartListId={CHART_LIST} suggestions={Object.fromEntries(storeChecks.filter((x) => x.key).map((x) => [x.key, sugg(x.kind, x.words, x.check)]))} />
      </div>
      <p className="text-xs text-[var(--admin-text-muted)]">
        Related mappings live where they are used: bank cash accounts, employee IDs, tax agency IDs and expense vendors on <Link className="underline" href="?tab=setup">3 · Setup</Link>; per-employee payroll accounts on <Link className="underline" href="?tab=payroll">4b · Payroll accounts</Link>; bank-line rules on <Link className="underline" href="?tab=bank">5 · Bank lines</Link>; new categories on <Link className="underline" href="/admin/settings/types">Settings → Types</Link>.
      </p>
    </div>
  );
}
