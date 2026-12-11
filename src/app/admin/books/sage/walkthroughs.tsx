/**
 * src/app/admin/books/sage/walkthroughs.tsx  (U4)
 *
 * Step-by-step Sage import walkthroughs. The column lists are read from the SAME header constants
 * the export builders use, so the "tick these fields in this order" list can never drift from the
 * file. Long-form version: docs/sage-bridge/SAGE-IMPORT-WALKTHROUGHS.md.
 */
import { RECEIPTS_HEADER, PURCHASES_HEADER, PAYMENTS_HEADER, GJ_IMPORT_HEADER, VENDOR_LIST_HEADER } from "@/lib/accounting/sage-exports-core";
import { TIME_HEADER } from "@/lib/accounting/sage-bridge-core";

type Walk = { id: string; title: string; where: string; program: string; header: string; needs: string[]; notes: string[] };

const WALKS: Walk[] = [
  {
    id: "receipts",
    title: "Cash Receipts: daily sales + COGS",
    where: "Tab 6 · Sales & purchases → Cash Receipts",
    program: "Accounts Receivable → Cash Receipts Journal",
    header: RECEIPTS_HEADER,
    needs: ["Customers 01-<CATEGORY> (sales) and 07-<CATEGORY> (COGS)", "Sales / COGS / Inventory account trio per category", "Cash on hand account", "Sales Tax Code of 8 characters or fewer (Mappings tab)"],
    notes: ["Import Purchases first so inventory has cost.", "Each receipt's lines share Customer + Reference + Date."],
  },
  {
    id: "bank-receipts",
    title: "Cash Receipts: cash deposits, transfers between checking accounts, change-fund withdrawals",
    where: "Tab 7 · Bank & time downloads → Download Cash Receipts",
    program: "Accounts Receivable → Cash Receipts Journal (same template as daily sales)",
    header: RECEIPTS_HEADER,
    needs: [
      "Customer TRANSFER (Maintain → Customers: ID TRANSFER, no tax code). Or type your own ID before downloading.",
      "Payment methods Cash and Transfer (Maintain → Default Information → Customers → Payment Methods)",
      "Every bank mapped to its Sage cash account (Setup) and the Cash on hand account set (Mappings)",
    ],
    notes: [
      "Cash Account = where the money landed (debit). The distribution's G/L Account = where it came from (credit).",
      "Deposit: bank ← cash on hand. Transfer: receiving bank ← sending bank. Change fund: cash on hand ← bank.",
      "A transfer appears in both banks' feeds. Only the money-in half is exported, so it is never doubled.",
    ],
  },
  {
    id: "purchases",
    title: "Purchases: vendor invoices",
    where: "Tab 6 · Sales & purchases → Purchases",
    program: "Accounts Payable → Purchases Journal",
    header: PURCHASES_HEADER,
    needs: ["Vendors whose Sage IDs match Setup exactly", "AP account (30000) and inventory accounts"],
    notes: ["A duplicate Invoice # for the same vendor is rejected, because it's already in Sage."],
  },
  {
    id: "payments",
    title: "Payments: vendor payments and coded bank lines with a vendor",
    where: "Tab 6 (vendor payments) or Tab 7 (bank lines) → Payments",
    program: "Accounts Payable → Payments Journal",
    header: PAYMENTS_HEADER,
    needs: ["Vendors with matching IDs", "Each bank's Sage cash account", "Payment method Electronic (Maintain → Default Information → Vendors)"],
    notes: ["Check Number carries the batch ID (SB-…) so you can find a whole export later."],
  },
  {
    id: "gj",
    title: "General Journal: other bank lines, inventory adjustments, daily summary",
    where: "Tab 7 (bank) or Tab 6 (adjustments / daily GJ)",
    program: "General Ledger → General Journal",
    header: GJ_IMPORT_HEADER,
    needs: ["Every account used exists in the chart (upload CHART.CSV again after adding accounts)"],
    notes: ["Debits positive, credits negative. Each Date + Reference group must add up to zero."],
  },
  {
    id: "vendors",
    title: "Vendor list",
    where: "Tab 6 · Sales & purchases → Vendor list",
    program: "Accounts Payable → Vendor List",
    header: VENDOR_LIST_HEADER,
    needs: ["Nothing. Import this first."],
    notes: ["If Sage says the record exists, choose Skip to keep your Sage copy."],
  },
  {
    id: "time",
    title: "Time tickets (payroll hours)",
    where: "Tab 7 · Bank & time downloads → Download time tickets",
    program: "Time/Expense → Time Tickets",
    header: TIME_HEADER,
    needs: ["Employees whose IDs match Setup", "One inventory item of class Activity (e.g. HOURS), entered in Setup"],
    notes: ["Then Tasks → Payroll Entry pulls the hours into the pay run."],
  },
];

const FROM_SAGE: [string, string, string][] = [
  ["Chart of accounts (CHART.CSV)", "File → Select Import/Export → General Ledger → Chart of Accounts List → Export. Fields: Account ID, Account Description, Account Type, Inactive. Options: Include Headings.", "Tab 2 → Upload CHART.CSV"],
  ["Trial balance", "Reports & Forms → General Ledger → General Ledger Trial Balance → Excel/CSV", "Tab 2 → Upload reports → Trial balance export"],
  ["Aged payables", "Reports & Forms → Accounts Payable → Aged Payables → Excel/CSV", "Tab 2 → Upload reports → Aged Payables"],
  ["Vendor IDs", "Reports & Forms → Accounts Payable → Vendor List", "Type each ID in Setup → Vendors (exact match, with the 01- or 03- prefix)"],
  ["Employee IDs", "Reports & Forms → Payroll → Employee List", "Type each ID in Setup → Employees"],
  ["GL history (optional)", "File → Select Import/Export → General Ledger → General Journal → Export", "Tab 2 → Upload reports → Sage GL export"],
];

export function Walkthroughs() {
  return (
    <div className="space-y-4">
      <div className="rounded border border-amber-700 p-3">
        <b>Before every import: File → Back Up.</b> If an import goes wrong, File → Restore takes two minutes.
        <span className="block mt-1">
          <b>Template recipe (first time only):</b> File → Select Import/Export → pick the program → <b>Import</b>. On the <b>Fields</b> tab tick <i>Show</i> for exactly the columns below,
          in the same order. On the <b>Options</b> tab tick <i>First Row Contains Headings</i> and pick the file, then <b>Save</b> the template (e.g. &quot;GW Receipts&quot;). After that: click the saved template, choose the new file, OK.
        </span>
      </div>

      <h3 className="font-bold">Download from Sage, upload here (so the back office matches your Sage company)</h3>
      <table className="w-full text-xs">
        <thead><tr className="text-left"><th>What</th><th>In Sage</th><th>Where it goes here</th></tr></thead>
        <tbody>{FROM_SAGE.map(([w, s, h]) => <tr key={w} className="border-t border-[var(--admin-border)] align-top"><td className="font-semibold">{w}</td><td>{s}</td><td>{h}</td></tr>)}</tbody>
      </table>

      <h3 className="font-bold">Import walkthroughs (back office → Sage)</h3>
      {WALKS.map((w) => (
        <details key={w.id} className="rounded border border-[var(--admin-border)] p-3">
          <summary className="cursor-pointer font-semibold">{w.title}</summary>
          <div className="mt-2 space-y-2">
            <p><b>Download:</b> {w.where}. <b>Sage program:</b> File → Select Import/Export → {w.program}.</p>
            <div>
              <b>Fields tab: tick Show for these, in this order:</b>
              <ol className="mt-1 grid list-decimal gap-x-6 pl-5 sm:grid-cols-2">{w.header.split(",").map((c) => <li key={c}>{c}</li>)}</ol>
            </div>
            <div><b>Must exist in Sage first:</b><ul className="list-disc pl-5">{w.needs.map((n) => <li key={n}>{n}</li>)}</ul></div>
            <ul className="list-disc pl-5 text-[var(--admin-text-muted)]">{w.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        </details>
      ))}
      <p className="text-xs text-[var(--admin-text-muted)]">
        Sage dates must be in an open period (Tasks → System → Change Accounting Period). If Sage rejects a file, paste its exact words into the Import doctor tab.
        Wondering about one-button posting like AccuPOS? See docs/sage-bridge/SAGE-AUTO-IMPORT-RESEARCH.md: it needs a small Windows agent on your Sage PC (planned, not built).
      </p>
    </div>
  );
}
