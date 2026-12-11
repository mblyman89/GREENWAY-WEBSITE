/**
 * src/app/admin/books/sage/tab-help.tsx  (UX1)
 *
 * Plain-English help for every Sage Bridge tab: what this tab is, what it does for you, and what
 * you do here. Plus the "Where do I upload my Sage files?" map. Static text only (no data), so it
 * can be shown on every tab without slowing the page.
 */
import Link from "next/link";

type Help = { what: string; does: string[]; you: string[]; tip?: string };

export const TAB_HELP: Record<string, Help> = {
  start: {
    what: "Your home base. A live checklist that reads real data, so it always shows what is actually left to do.",
    does: ["Checks your chart, bank mappings, employee IDs, time settings and bank lines.", "Shows the single next step with a link straight to it."],
    you: ["Work top to bottom. Click a step title to jump to the tab that fixes it.", "Come back after every bank sync or pay period."],
    tip: "Green check means done. A white box means something is still missing.",
  },
  chart: {
    what: "The upload desk. Every file you export FROM Sage comes in here (chart of accounts, employee list, vendor list, reports, statements, forms and sample exports).",
    does: [
      "CHART.CSV makes every account picker in the back office use your real Sage account IDs.",
      "Other uploads are checked automatically. The findings show in the list below, and the Sage assistant can read them.",
      "Excel reports (trial balance, GL summary, financial statements, payroll registers) are read too. Press \u201cRe-read all uploads\u201d to refresh every finding after an update.",
    ],
    you: ["Find your file in the map below, export it from Sage the way it says, then upload it with the matching Report type.", "Re-upload the chart whenever you add accounts in Sage."],
    tip: "A .ptb backup can't be read outside Sage. Export a report or list as CSV instead.",
  },
  setup: {
    what: "One-time settings that connect the back office to the IDs inside your Sage company.",
    does: ["Saves your tax agency IDs, the time-ticket item, which Sage cash account each bank is, and each employee's Sage Employee ID.", "Lets you give expense vendors (rent, utilities…) a Sage Vendor ID."],
    you: ["Type the IDs exactly as they appear in Sage (Maintain → Employees, Maintain → Vendors, Maintain → Chart of Accounts).", "Click Save setup. Nothing is sent to Sage from here."],
    tip: "The employee and vendor IDs are filled in faster by uploading Sage's employee and vendor lists on tab 2.",
  },
  mappings: {
    what: "The rules that decide which Sage account each kind of sale, cost, tax and payment goes to, plus a readiness score for your whole Sage setup.",
    does: ["Lists every category in the system automatically (Settings → Types, the live menu and earlier mappings) with an empty bucket box and a suggestion.", "Checks every mapped account against your uploaded Sage chart (exists, active, right type) and suggests one when a box is empty or wrong.", "The readiness list links to the place that fixes each item (banks, employees, payroll accounts, vendors, tax IDs)."],
    you: ["Tick and approve the “Learned from your Sage history” suggestions at the top (bank cash accounts, bank rules, employee payroll accounts).", "Fill the empty bucket boxes (or press “fill with suggestions”), then save once.", "Fix anything red or amber in the account check using the forms underneath; start typing to pick from your chart."],
    tip: "Suggestions are never saved on their own. Add a detailed bucket (rosin, cartridges…) and it appears in the category table straight away.",
  },
  payroll: {
    what: "Each employee's Sage payroll account IDs, in the same two windows Sage uses: Employee Fields (wages and withholdings) and Company Fields (your employer share).",
    does: ["Suggests an account for every field from your uploaded Sage chart (account type + description).", "Warns when wages go to Cost of Sales for someone whose labor role can never be COGS under §280E, so you choose your risk knowingly."],
    you: ["Pick a person, choose Expense (safe) or Cost of sales, check the suggested IDs, then save.", "Type the same IDs in Sage: Maintain → Employees → Employee Fields / Company Fields."],
    tip: "Our own books keep using the labor roles on Payroll setup; these IDs are your Sage-side setup.",
  },
  bank: {
    what: "Your bank transactions pulled in from Plaid, waiting to be given a Sage account.",
    does: ["Pre-fills a suggestion from what you coded before (rules learn as you go).", "Marks each line coded so it can be exported once, and only once."],
    you: ["Pick the Sage account (and vendor if it is a bill payment) for each line, then save.", "For a transfer between your own checking accounts, pick the other bank's cash account."],
  },
  sales: {
    what: "Daily sales, cost of goods sold and vendor purchases, built from the back office into Sage-ready files.",
    does: ["Builds Cash Receipts (sales + COGS), Purchases, Payments and the Vendor List files in Sage's exact column order.", "Shows a preview with debits and credits so you can check before downloading."],
    you: ["Pick the date range, look at the preview, then Download + mark sent.", "Import in Sage with File → Select Import/Export (see the walkthroughs on tab 9)."],
  },
  exports: {
    what: "Downloads for the bank lines you coded and the time tickets for payroll.",
    does: ["Splits bank lines into Cash Receipts, Payments and General Journal files.", "Builds the hours file (or the per-employee total-hours sheet) for your pay period."],
    you: ["Use the test link first if you want to look at a file. Use “Download + mark sent” for the real one.", "Import into Sage in the order shown at the bottom of this tab."],
  },
  agent: {
    what: "The optional Windows helper that runs on your work server and posts entries into Sage for you.",
    does: ["Picks up queued jobs, posts them through Sage's own SDK and reports back what posted.", "Never posts the same entry twice."],
    you: ["Pair the agent once, then queue a job here instead of importing a file by hand.", "If a job errors, read the hint next to it, fix, and press Retry."],
  },
  doctor: {
    what: "Help when something goes wrong, a step-by-step plan to get Sage in line with the back office, plus the Sage assistant you can ask anything.",
    does: ["Reads a Sage import error message and tells you the cause and the fix.", "Compares your uploaded Sage files (chart, vendor and employee lists, a Receive Money sample, a payroll register) with the back office and lists what to add in Sage, screen by screen, including new accounts and customers for more category detail.", "The assistant knows your uploads, your setup and Sage 50 accounting (liabilities, payroll deductions, equity, chart design)."],
    you: ["Paste the exact error text from Sage, or ask a question in plain English.", "Work the plan top to bottom; re-upload the Sage file afterwards and the step turns OK."],
  },
  guide: {
    what: "How to set up Sage itself so the imports fit, plus step-by-step import walkthroughs.",
    does: ["Lists the customers, items, tax agencies and accounts Sage needs.", "Shows exactly which fields to tick, in which order, for each import."],
    you: ["Do the setup items once. Open a walkthrough the first time you import each file."],
  },
};

export function TabHelp({ tab }: { tab: string }) {
  const h = TAB_HELP[tab];
  if (!h) return null;
  return (
    <details open className="rounded-xl border border-sky-500/25 bg-sky-500/[0.05] px-4 py-3 text-sm text-sky-50/90">
      <summary className="cursor-pointer font-bold text-sky-200">What is this tab? (click to hide)</summary>
      <p className="mt-2">{h.what}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="font-semibold text-sky-200">What it does for you</p>
          <ul className="list-disc pl-5">{h.does.map((d) => <li key={d}>{d}</li>)}</ul>
        </div>
        <div>
          <p className="font-semibold text-sky-200">What you do here</p>
          <ul className="list-disc pl-5">{h.you.map((d) => <li key={d}>{d}</li>)}</ul>
        </div>
      </div>
      {h.tip ? <p className="mt-2 text-xs text-sky-100/70">Tip: {h.tip}</p> : null}
    </details>
  );
}

type Row = { file: string; sage: string; type: string; why: string };

/** Every file that comes FROM Sage, where it is in Sage, and which Report type to pick here. */
export const UPLOAD_MAP: Row[] = [
  { file: "Chart of accounts (CHART.CSV)", sage: "File → Select Import/Export → General Ledger → Chart of Accounts → Export", type: "Use the “Upload CHART.CSV” box above", why: "Every account picker uses your real Sage accounts." },
  { file: "Employee list", sage: "File → Select Import/Export → Payroll → Employee List → Export (tick Employee ID and Employee Name)", type: "Sage Employee List", why: "Matches your staff and fills in their Sage Employee IDs." },
  { file: "Vendor list", sage: "File → Select Import/Export → Accounts Payable → Vendor List → Export", type: "Sage Vendor List", why: "Matches your vendors and fills in their Sage Vendor IDs." },
  { file: "Trial balance", sage: "Reports & Forms → General Ledger → General Ledger Trial Balance → Excel/CSV", type: "Trial balance export", why: "Checks debits equal credits and spots odd balances." },
  { file: "Balance sheet / income statement / cash flow", sage: "Reports & Forms → Financial Statements → pick the statement → Excel/CSV or PDF", type: "Financial statement — …", why: "The assistant reviews it and suggests improvements." },
  { file: "Aged payables", sage: "Reports & Forms → Accounts Payable → Aged Payables", type: "Aged Payables", why: "Lists open vendor bills for clean-up." },
  { file: "Payroll register, 941, W-2, other forms", sage: "Reports & Forms → Payroll (or Forms) → print to PDF or Excel", type: "Sage form / payroll report — …", why: "The assistant reviews them; later we compare them to ours." },
  { file: "A sample journal export (setup check)", sage: "File → Select Import/Export → the journal → Export", type: "Sage sample export — …", why: "Proves our files match your Sage company's format." },
];

export function UploadMap() {
  return (
    <section className="rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
      <h2 className="font-bold">Where do I upload my Sage files?</h2>
      <p className="text-sm text-[var(--admin-text-muted)]">
        Everything you export from Sage is uploaded on this tab. Find the file, export it in Sage the way the middle column says,
        then use the upload box below and choose the Report type in the third column. The findings appear in the list under it.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[var(--admin-text-muted)]"><th className="pr-3">File</th><th className="pr-3">Where it is in Sage</th><th className="pr-3">Report type to pick here</th><th>Why</th></tr>
          </thead>
          <tbody>
            {UPLOAD_MAP.map((r) => (
              <tr key={r.file} className="border-t border-[var(--admin-border)] align-top">
                <td className="py-1 pr-3 font-semibold">{r.file}</td><td className="py-1 pr-3">{r.sage}</td><td className="py-1 pr-3">{r.type}</td><td className="py-1">{r.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-[var(--admin-text-muted)]">
        Files going the other way (from the back office INTO Sage) are downloaded on <Link className="underline" href="?tab=sales">tab 6</Link> and{" "}
        <Link className="underline" href="?tab=exports">tab 7</Link>, or posted by the <Link className="underline" href="?tab=agent">Sage agent</Link>.
      </p>
    </section>
  );
}
