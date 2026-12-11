/**
 * /admin/books/sage — the Sage Bridge hub (SB2–SB6). One place for Michael to:
 *  Start here (live checklist + reminders) · Setup (tax IDs, time settings, banks, employees, expense vendors)
 *  · Chart (upload CHART.CSV) · Bank (code Plaid lines; rules learn) · Exports (bank + time + links to sales/purchases)
 *  · Doctor (paste a Sage import error) · Guide (how to set Sage up for the summary model).
 * docs/sage-bridge/SAGE-BRIDGE-PLAN.md + docs/sage-bridge/SAGE-SETUP-GUIDE.md
 */
import { AgentSection } from "./agent-section";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { isAiConfigured } from "@/lib/ai/provider";
import { getSageChatHistory } from "@/lib/accounting/sage-helper";
import { SageAssistantChat } from "@/components/admin/reports/SageAssistantChat";
import { diagnoseImportError } from "@/lib/accounting/sage-bridge-core";
import {
  listSageAccounts,
  getSageBridgeSettings,
  listBankAccounts,
  listActiveEmployees,
  listVendorPicks,
  loadBankTable,
} from "@/lib/accounting/sage-bridge";
import { SalesSection, FromSageUploads } from "./hub-sections";
import { MappingsSection } from "./mappings-section";
import { HistorySection } from "./history-section";
import { AlignmentPlanPanel } from "./alignment-plan";
import { BankStatusCard, BankPreview } from "./bank-sections";
import { Walkthroughs } from "./walkthroughs";
import { TabHelp, UploadMap } from "./tab-help";
import { EmployeeSyncSection } from "./employee-sync-section";
import { SageListsSection } from "./lists-section";
import { HoursSection } from "./hours-section";
import { PayrollAccountsSection } from "./payroll-accounts-section";
import { clearSageChatAction } from "@/app/admin/reports/accounting/sage-actions";
import { uploadChartAction, saveSetupAction, addExpenseVendorAction, setVendorSageAction, codeBankLinesAction } from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  ["start", "1 · Start here"],
  ["chart", "2 · From Sage (chart + reports)"],
  ["setup", "3 · Setup"],
  ["mappings", "4 · Mappings"],
  ["payroll", "4b · Payroll accounts"],
  ["bank", "5 · Bank lines"],
  ["sales", "6 · Sales & purchases"],
  ["exports", "7 · Bank & time downloads"],
  ["agent", "7b · Sage agent (auto-post)"],
  ["doctor", "8 · Import doctor + ask"],
  ["guide", "9 · Sage setup guide"],
] as const;

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const input = "rounded border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm";
const btn = "rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500";
const money = (c: number) => `${c < 0 ? "+" : "−"}$${(Math.abs(c) / 100).toFixed(2)}`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);


export default async function SageBridgePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("financials.view");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const tab = TABS.some(([k]) => k === one("tab")) ? one("tab") : "start";
  if (!isSupabaseServiceConfigured) return <p className="p-6">Supabase is not configured.</p>;

  const [accounts, settings, banks, employees] = await Promise.all([listSageAccounts(), getSageBridgeSettings(), listBankAccounts(), listActiveEmployees()]);
  const activeAccounts = accounts.filter((a) => !a.inactive);
  const today = new Date();
  const from = one("from") || ymd(new Date(today.getTime() - 30 * 86400000));
  const to = one("to") || ymd(today);

  // Live checklist — every step reads real data, so the reminders cannot drift.
  const banksMapped = banks.filter((b) => b.sage_cash_account).length;
  const empsMapped = employees.filter((e) => e.sage_employee_id).length;
  const todo = tab === "start" || tab === "bank" ? await loadBankTable(from, to, tab === "bank" ? one("filter") || "todo" : "all", one("account")) : [];
  const open = todo.filter((r) => r.status === "open" || r.status === "suggested").length;
  const ready = todo.filter((r) => r.status === "confirmed").length;
  const steps: { done: boolean; title: string; how: string; tab: string }[] = [
    { done: activeAccounts.length > 0, title: "Upload your Sage chart of accounts (CHART.CSV)", how: `${activeAccounts.length} accounts loaded.`, tab: "chart" },
    { done: banksMapped === banks.length && banks.length > 0, title: "Tell me which Sage cash account each bank is", how: `${banksMapped} of ${banks.length} banks mapped.`, tab: "setup" },
    { done: !!settings.activityItem, title: "Set the time-ticket Activity Item (Sage item class Activity)", how: settings.activityItem ? `Using ${settings.activityItem}, pay level ${settings.payLevel}.` : "Not set yet.", tab: "setup" },
    { done: empsMapped === employees.length && employees.length > 0, title: "Give each employee their Sage Employee ID", how: `${empsMapped} of ${employees.length} active employees mapped.`, tab: "setup" },
    { done: open === 0, title: "Code the bank lines from the last 30 days", how: `${open} waiting (suggestions are pre-filled from what you taught it).`, tab: "bank" },
    { done: ready === 0, title: "Download + import the coded bank lines into Sage", how: `${ready} coded and not yet sent to Sage.`, tab: "exports" },
  ];
  const next = steps.find((s) => !s.done);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <header>
        <h1 className="text-2xl font-black">Sage Bridge</h1>
        <p className="text-sm text-[var(--admin-text-muted)]">
          Everything that goes from the back office into Sage 50 Quantum, in the order you do it. Lists first, then journals. Nothing is sent to Sage
          automatically. You download a file and import it with File → Select Import/Export.
        </p>
      </header>

      <nav className="flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`?tab=${k}`} className={`rounded-full px-3 py-1 text-sm ${k === tab ? "bg-emerald-600 text-white" : "border border-[var(--admin-border)]"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {one("msg") ? <p className="rounded bg-emerald-900/40 p-2 text-sm">{one("msg")}</p> : null}
      {one("error") ? <p className="rounded bg-red-900/40 p-2 text-sm">{one("error")}</p> : null}

      <TabHelp tab={tab} />

      {tab === "chart" && <UploadMap />}

      {tab === "start" && (
        <section className={box}>
          <h2 className="mb-2 font-bold">Your checklist</h2>
          {next ? (
            <p className="mb-3 rounded bg-amber-900/30 p-2 text-sm">
              <b>Next up:</b> {next.title}. <Link className="underline" href={`?tab=${next.tab}`}>Go there →</Link>
            </p>
          ) : (
            <p className="mb-3 rounded bg-emerald-900/30 p-2 text-sm">All caught up. Come back after the next bank sync or pay period.</p>
          )}
          <ol className="space-y-2 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span>{s.done ? "✅" : "⬜"}</span>
                <span>
                  <Link href={`?tab=${s.tab}`} className="font-semibold underline">{s.title}</Link> <span className="text-[var(--admin-text-muted)]">· {s.how}</span>
                </span>
              </li>
            ))}
          </ol>
          <h3 className="mt-4 font-bold">Your rhythm</h3>
          <ul className="list-disc pl-5 text-sm">
            <li><b>Daily or weekly:</b> Sales + COGS (Cash Receipts) and Purchases from <Link className="underline" href="?tab=sales">Sales & purchases</Link>. Code the new bank lines here.</li>
            <li><b>Each pay period:</b> Download time tickets (Downloads tab), import them in Sage, then run payroll in Sage.</li>
            <li><b>Monthly:</b> Reconcile every bank in Sage. Compare the inventory accounts (20000–20006) to the back office valuation and book one adjustment if they differ.</li>
            <li><b>When an import fails:</b> paste the error in the Import doctor. It says why and how to fix it.</li>
          </ul>
        </section>
      )}

      {tab === "setup" && (
        <>
          <SageListsSection />
          <EmployeeSyncSection />
          <form action={saveSetupAction} className={`${box} space-y-3`}>
            <h2 className="font-bold">Tax agencies (they must already exist in Sage; agencies can&apos;t be imported)</h2>
            <div className="grid gap-2 sm:grid-cols-3 text-sm">
              <label>Excise (LCB) <input name="excise" defaultValue={settings.excise} className={input} /></label>
              <label>State sales tax <input name="state_tax" defaultValue={settings.stateTax} className={input} /></label>
              <label>Local sales tax <input name="local_tax" defaultValue={settings.localTax} className={input} /></label>
            </div>
            <h2 className="font-bold">Time tickets</h2>
            <div className="grid gap-2 sm:grid-cols-2 text-sm">
              <label title="In Sage: Maintain → Inventory Items → new item, Item Class = Activity item (e.g. HOURS).">
                Activity Item ID <input name="activity_item" defaultValue={settings.activityItem} placeholder="HOURS" className={input} />
              </label>
              <label title="The pay level number (1–20) that holds the hourly rate on Maintain → Employees → Pay Info.">
                Pay Level <input name="pay_level" type="number" min={1} max={20} defaultValue={settings.payLevel} className={input} />
              </label>
            </div>
            <h2 className="font-bold">Banks → Sage cash account</h2>
            <datalist id="sage-accts">{activeAccounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.description}</option>)}</datalist>
            <div className="grid gap-2 sm:grid-cols-2 text-sm">
              {banks.map((b) => (
                <label key={b.account_id}>{b.label}{b.type === "credit" ? " (credit card → its Sage liability account, e.g. 37010-GRNWY)" : ""} <input name={`bank_${b.account_id}`} list="sage-accts" defaultValue={b.sage_cash_account ?? ""} placeholder={b.type === "credit" ? "37010-GRNWY" : "10005-GRNWY"} className={input} /></label>
              ))}
            </div>
            <h2 className="font-bold">Employees → Sage Employee ID</h2>
            <div className="grid gap-2 sm:grid-cols-2 text-sm">
              {employees.map((e) => (
                <label key={e.id}>{e.full_name} <input name={`emp_${e.id}`} defaultValue={e.sage_employee_id ?? ""} placeholder="as in Maintain → Employees" className={input} /></label>
              ))}
            </div>
            <button className={btn}>Save setup</button>
          </form>
          <VendorTools />
        </>
      )}

      {tab === "chart" && (
        <section className={`${box} space-y-3`}>
          <h2 className="font-bold">Upload your Sage chart of accounts</h2>
          <ol className="list-decimal pl-5 text-sm">
            <li>In Sage: <b>File → Select Import/Export → General Ledger → Chart of Accounts → Export</b>.</li>
            <li>Fields tab: tick <b>Account ID, Account Description, Account Type, Inactive</b>. Options tab: tick <b>Include headings</b>. Save as CHART.CSV.</li>
            <li>Upload it here. Every account picker in the back office then uses your real Sage accounts. Re-upload any time you add accounts in Sage. Accounts no longer in the file are marked inactive, never deleted.</li>
          </ol>
          <form action={uploadChartAction} className="flex items-center gap-2">
            <input type="file" name="file" accept=".csv,.txt" className="text-sm" />
            <button className={btn}>Upload CHART.CSV</button>
          </form>
          <p className="text-sm">{activeAccounts.length} active accounts on file.</p>
          <div className="max-h-96 overflow-auto text-xs">
            <table className="w-full">
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.account_id} className={a.inactive ? "opacity-50" : ""}>
                    <td className="pr-3 font-mono">{a.account_id}</td><td className="pr-3">{a.description}</td><td>{a.account_type}{a.inactive ? " · inactive" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(tab === "start" || tab === "setup") && <BankStatusCard />}

      {tab === "chart" && <FromSageUploads sp={sp} />}

      {tab === "mappings" && <HistorySection />}
      {tab === "mappings" && <MappingsSection />}

      {tab === "payroll" && <PayrollAccountsSection employeeId={one("emp")} lean={one("lean") === "cogs" ? "cogs" : "expense"} />}

      {tab === "sales" && <SalesSection sp={sp} />}

      {tab === "bank" && <BankTab rows={todo} banks={banks} accounts={activeAccounts} from={from} to={to} filter={one("filter") || "todo"} account={one("account")} />}

      {tab === "exports" && (
        <section className={`${box} space-y-4 text-sm`}>
          <div>
            <h2 className="font-bold">Bank lines you coded</h2>
            <p className="text-[var(--admin-text-muted)]">
              Three files, split automatically. <b>Cash Receipts</b>: cash deposits, transfers between your checking accounts and change-fund withdrawals (your Sage style).
              <b> Payments</b>: lines with a vendor that has a Sage Vendor ID. <b>General Journal</b>: everything else. Check the preview below, then use “Download + mark sent”.
              That stamps a batch number, so the same line can never be exported twice.
            </p>
            <form action="/admin/books/sage/export" method="get" className="mt-2 flex flex-wrap items-center gap-2">
              <input type="hidden" name="kind" value="bank-receipts" />
              <label>Sage Customer ID for cash moves <input name="customer" defaultValue="TRANSFER" className={input} /></label>
              <button name="stamp" value="" className="underline">Download receipts (test, not marked)</button>
              <button name="stamp" value="1" className={btn}>Download Cash Receipts + mark sent</button>
            </form>
            <div className="mt-2 flex flex-wrap gap-2">
              <a className="underline" href="/admin/books/sage/export?kind=bank-payments">Payments (test, not marked)</a>
              <a className="underline" href="/admin/books/sage/export?kind=bank-journal">General Journal (test, not marked)</a>
              <a className={btn} href="/admin/books/sage/export?kind=bank-payments&stamp=1">Download Payments + mark sent</a>
              <a className={btn} href="/admin/books/sage/export?kind=bank-journal&stamp=1">Download General Journal + mark sent</a>
            </div>
          </div>
          <BankPreview />
          <HoursSection from={from} to={to} />
          <form action="/admin/books/sage/export" method="get" className="space-x-2">
            <h2 className="font-bold">Time tickets (TIME.CSV), only for Option B above</h2>
            <input type="hidden" name="kind" value="time" />
            <input type="date" name="from" defaultValue={from} className={input} /> to <input type="date" name="to" defaultValue={to} className={input} />
            <button className={btn}>Download time tickets</button>
            <p className="text-[var(--admin-text-muted)]">One ticket per employee per day (closed work punches; breaks excluded). Import in Sage: File → Select Import/Export → Time/Expense → Time Tickets. Then Payroll pulls the hours.</p>
          </form>
          <div>
            <h2 className="font-bold">Sales + COGS, Purchases, Vendor payments, Vendor list</h2>
            <p>Sales, COGS, Purchases, Payments and Vendors live on the <Link className="underline" href="?tab=sales">Sales & purchases</Link> tab. Import order: Chart → Vendors → Purchases → Cash Receipts (sales + COGS) → Payments → bank General Journal → Time tickets.</p>
          </div>
        </section>
      )}

      {tab === "agent" && <AgentSection code={one("code")} from={from} to={to} />}

      {tab === "doctor" && <DoctorTab text={one("err")} />}

      {tab === "guide" && <Guide />}
    </div>
  );
}

async function VendorTools() {
  const vendors = await listVendorPicks();
  const missing = vendors.filter((v) => !v.sage_vendor_id && v.vendor_kind !== "cannabis").length;
  return (
    <section className={`${box} space-y-3 text-sm`}>
      <h2 className="font-bold">Expense vendors (Lowe&apos;s, PSE, insurance…)</h2>
      <form action={addExpenseVendorAction} className="flex flex-wrap gap-2">
        <input name="name" placeholder="Name (e.g. Lowe's)" className={input} />
        <input name="sage_vendor_id" placeholder="Sage Vendor ID (e.g. 03-LOWES)" className={input} />
        <select name="kind" className={input}><option value="non_cannabis">Non-cannabis supplier</option><option value="business">Business expense</option></select>
        <button className={btn}>Add expense vendor</button>
      </form>
      <datalist id="vendor-names">{vendors.map((v) => <option key={v.id} value={v.display_name} />)}</datalist>
      <form action={setVendorSageAction} className="flex flex-wrap gap-2">
        <select name="vendor_id" className={input} defaultValue="">
          <option value="" disabled>Pick any vendor…</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.display_name}{v.sage_vendor_id ? ` (${v.sage_vendor_id})` : ""}</option>)}
        </select>
        <select name="kind" className={input}><option value="cannabis">Cannabis</option><option value="non_cannabis">Non-cannabis</option><option value="business">Business</option></select>
        <input name="sage_vendor_id" placeholder="Sage Vendor ID" className={input} />
        <button className={btn}>Save vendor</button>
      </form>
      <p className="text-[var(--admin-text-muted)]">
        {vendors.filter((v) => v.sage_vendor_id).length} vendors have a Sage ID. {missing ? `${missing} expense vendor(s) still need one.` : ""} The ID must match Sage exactly (Maintain → Vendors). Your style: 01- cannabis, 03- business (e.g. 01-TWO HEADS, 03-LOWES).
      </p>
    </section>
  );
}

async function BankTab({ rows, banks, accounts, from, to, filter, account }: {
  rows: Awaited<ReturnType<typeof loadBankTable>>;
  banks: Awaited<ReturnType<typeof listBankAccounts>>;
  accounts: { account_id: string; description: string }[];
  from: string; to: string; filter: string; account: string;
}) {
  const vendors = await listVendorPicks();
  const vName = new Map(vendors.map((v) => [v.id, v.display_name]));
  const bankName = new Map(banks.map((b) => [b.account_id, b.label]));
  const shown = rows.slice(0, 300);
  return (
    <section className={`${box} space-y-3 text-sm`}>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="bank" />
        <label>From <input type="date" name="from" defaultValue={from} className={input} /></label>
        <label>To <input type="date" name="to" defaultValue={to} className={input} /></label>
        <select name="filter" defaultValue={filter} className={input}>
          <option value="todo">Needs coding</option><option value="ready">Coded, not sent</option><option value="exported">Sent to Sage</option><option value="all">All</option>
        </select>
        <select name="account" defaultValue={account} className={input}>
          <option value="">All banks</option>{banks.map((b) => <option key={b.account_id} value={b.account_id}>{b.label}</option>)}
        </select>
        <button className={btn}>Show</button>
      </form>
      <p className="text-[var(--admin-text-muted)]">
        Pick the <b>other</b> side of each line (an expense account for money out, the source for money in). The bank&apos;s own Sage cash account is filled in for you from Setup.
        <b>Cash moves:</b> for a cash deposit from the registers, pick your cash on hand account (e.g. 10000-GRNWY) on the money-in line. For a change-fund withdrawal (small bills and coins), pick cash on hand on the money-out line.
        For a transfer between your checking accounts, pick the <i>other</i> bank&apos;s Sage cash account on both halves. The export sends one Cash Receipt and skips the twin, so it is never counted twice.
        Rows marked <b>suggested</b> were pre-filled from what you taught it, so tick them and press Code. Every line you code teaches the rule for that merchant.
        {rows.length > shown.length ? ` Showing the first ${shown.length} of ${rows.length}. Narrow the dates.` : ""}
      </p>
      <datalist id="sage-accts">{accounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.description}</option>)}</datalist>
      <datalist id="vendor-names">{vendors.map((v) => <option key={v.id} value={v.display_name} />)}</datalist>
      <form action={codeBankLinesAction}>
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left"><th></th><th>Date</th><th>Bank</th><th>Description</th><th>Amount</th><th>Status</th><th>Vendor</th><th>Sage account</th><th>Memo</th></tr></thead>
            <tbody>
              {shown.map((r) => {
                const locked = r.status === "exported";
                return (
                  <tr key={r.id} className="border-t border-[var(--admin-border)]">
                    <td><input type="checkbox" name="pick" value={r.id} disabled={locked} defaultChecked={r.status === "suggested"} /></td>
                    <td className="whitespace-nowrap">{r.date}</td>
                    <td>{bankName.get(r.accountId) ?? ""}</td>
                    <td>{r.name}</td>
                    <td className={r.direction === "in" ? "text-emerald-400" : ""}>{money(r.amountCents)}</td>
                    <td>{r.status}{r.batch ? ` · ${r.batch}` : ""}</td>
                    <td><input name={`vendor_${r.id}`} list="vendor-names" defaultValue={r.vendorId ? vName.get(r.vendorId) ?? "" : ""} disabled={locked} className={`${input} w-36`} /></td>
                    <td><input name={`acct_${r.id}`} list="sage-accts" defaultValue={r.account} disabled={locked} className={`${input} w-32`} /></td>
                    <td><input name={`memo_${r.id}`} defaultValue={r.memo} disabled={locked} className={`${input} w-40`} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex gap-2">
          <button name="op" value="code" className={btn}>Code ticked lines</button>
          <button name="op" value="ignore" className="rounded border border-[var(--admin-border)] px-3 py-1.5 text-sm">Ignore ticked (not for Sage)</button>
        </div>
      </form>
    </section>
  );
}

async function DoctorTab({ text }: { text: string }) {
  const found = diagnoseImportError(text);
  const history = await getSageChatHistory();
  return (
    <section className={`${box} space-y-3 text-sm`}>
      <h2 className="font-bold">Import doctor: paste exactly what Sage said</h2>
      <form method="get" className="space-y-2">
        <input type="hidden" name="tab" value="doctor" />
        <textarea name="err" defaultValue={text} rows={4} className={`${input} w-full`} placeholder="e.g. Account 50000 not found / The entry is out of balance / Duplicate reference" />
        <button className={btn}>Diagnose</button>
      </form>
      {text && found.length === 0 ? <p>I don&apos;t recognize that one yet. Ask the advisor below. Paste the error and say which file you imported.</p> : null}
      {found.map((d, i) => (
        <div key={i} className="rounded border border-amber-700 p-3">
          <p><b>Why:</b> {d.why}</p>
          <p className="mt-1"><b>Fix:</b></p>
          <ol className="list-decimal pl-5">{d.fix.map((f, j) => <li key={j}>{f}</li>)}</ol>
        </div>
      ))}
      <AlignmentPlanPanel />
      <h2 className="pt-2 font-bold">Ask the Sage advisor (&quot;how do I set this up so I can import it?&quot;)</h2>
      <p className="text-xs text-[var(--admin-text-muted)]">The advisor reads the plan above. Try: &ldquo;Walk me through step 3 one screen at a time.&rdquo;</p>
      <SageAssistantChat aiEnabled={isAiConfigured} initialMessages={history} />
      {history.length > 0 ? (
        <form action={clearSageChatAction}>
          <button className="text-xs underline">Clear conversation</button>
        </form>
      ) : null}
    </section>
  );
}

function Guide() {
  return (
    <section className={`${box} space-y-2 text-sm`}>
      <h2 className="font-bold">Setting up Sage 50 Quantum for Greenway (summary model, with no inventory items)</h2>
      <p>The full guide with reasons is in <code>docs/sage-bridge/SAGE-SETUP-GUIDE.md</code>. The short version:</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li><b>Back up Sage first</b> (File → Back Up). Do every setup step on a backup copy before your live company.</li>
        <li><b>The back office is your inventory system.</b> Sage gets totals, not items. You do not need Sage inventory items, UPCs or a product list.</li>
        <li><b>Chart of accounts, a trio per category:</b> Sales 5000x, COGS 6000x, Inventory 2000x (e.g. FLOWER = 50000 / 60000 / 20000). Add a trio before adding a new category in the back office.</li>
        <li><b>Customers as categories:</b> 01-FLOWER, 01-PREROLL… for sales and 07-FLOWER… for COGS (your existing style). Daily sales import as Cash Receipts per category. COGS imports as a 07- receipt that debits COGS and credits that category&apos;s inventory, at your real lot cost.</li>
        <li><b>Taxes:</b> create agencies WA_LCB01 (excise), WA_DOR01 (state) and WA_DOR02 (local) by hand, then a Sales Tax Code (≤8 characters) that groups them. Put the code in the Mappings tab (Sage export settings).</li>
        <li><b>Receiving:</b> Purchases import (vendor invoice → AP 30000, debit inventory 20009). Paying: the Payments export, or bank lines coded here.</li>
        <li><b>Expenses:</b> code the bank lines here (Lowe&apos;s → repairs, PSE → utilities). The system remembers each merchant.</li>
        <li><b>Fixed assets you own:</b> Land (not depreciated), Building and ATM as fixed-asset accounts with accumulated depreciation. Your CPA books depreciation yearly with one General Journal entry.</li>
        <li><b>Investors (mom and grandpa):</b> one equity or loan account each, depending on what the paperwork says (ask your CPA). Never mix them with owner draws.</li>
        <li><b>Payroll:</b> employees in Sage with the same IDs you enter in Setup. Import time tickets each period, then run Payroll in Sage.</li>
        <li><b>Monthly:</b> reconcile banks. If Sage inventory (20000–20009) is off from the back office valuation, book one adjusting entry to COGS.</li>
      </ol>
      <Walkthroughs />
    </section>
  );
}
