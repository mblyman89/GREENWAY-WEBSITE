/**
 * src/lib/accounting/reports/report-catalog.ts   (P4 — bible 16 §16.6)
 *
 * The standard report catalogue, grouped the way QuickBooks Online groups its
 * Reports page (bible 16 R-3) so an outside CPA finds things where they expect.
 * "ready" reports open an existing page; "planned" ones name the slice that
 * builds them, so the catalogue never pretends a report exists when it doesn't.
 */

export type ReportStatus = "ready" | "planned" | "later";

export type CatalogReport = {
  readonly id: string;
  readonly title: string;
  /** The question the report answers, in plain English. */
  readonly question: string;
  readonly href: string | null;
  readonly status: ReportStatus;
  /** For planned/later: when it arrives. */
  readonly when?: string;
  /** Does the shared period toolbar apply (append ?from&to)? */
  readonly usesPeriod: boolean;
};

export type CatalogGroup = {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  readonly reports: readonly CatalogReport[];
};

export const REPORT_CATALOG: readonly CatalogGroup[] = [
  {
    id: "overview",
    title: "Business overview",
    blurb: "How the business did, and what it owns and owes.",
    reports: [
      { id: "income", title: "Income Statement (Profit & Loss)", question: "Did we make money this period?", href: "/admin/books/financial-statements", status: "ready", usesPeriod: true },
      { id: "balance", title: "Balance Sheet", question: "What do we own and owe on the last day?", href: "/admin/books/financial-statements", status: "ready", usesPeriod: true },
      { id: "pl_by_month", title: "Profit & Loss by Month", question: "How did each month compare?", href: "/admin/books/reports/pl-by-month", status: "ready", usesPeriod: true },
      { id: "pl_compare", title: "Profit & Loss Comparison", question: "Better or worse than last year?", href: "/admin/books/reports/pl-compare", status: "ready", usesPeriod: true },
      { id: "cash_flow", title: "Statement of Cash Flows", question: "Where did the cash come from and go?", href: "/admin/books/reports/cash-flow", status: "ready", usesPeriod: true },
      { id: "s280e", title: "280E Summary", question: "Which costs are deductible?", href: "/admin/books/reports/280e-summary", status: "ready", usesPeriod: true },
    ],
  },
  {
    id: "owe",
    title: "What you owe",
    blurb: "Bills, vendors and when they are due.",
    reports: [
      { id: "unbilled", title: "Received, not yet billed", question: "Which manifests have no bill yet?", href: "/admin/books/purchases", status: "ready", usesPeriod: false },
      { id: "ap_aging", title: "A/P Aging Summary", question: "How old are our unpaid bills?", href: null, status: "planned", when: "vendor reports slice", usesPeriod: false },
      { id: "unpaid_bills", title: "Unpaid Bills", question: "What is still open, bill by bill?", href: null, status: "planned", when: "vendor reports slice", usesPeriod: false },
      { id: "vendor_balance", title: "Vendor Balance", question: "How much do we owe each vendor?", href: null, status: "planned", when: "vendor reports slice", usesPeriod: false },
    ],
  },
  {
    id: "vendors",
    title: "Expenses & vendors",
    blurb: "Purchase and payment history, Sage style.",
    reports: [
      { id: "bills_280e", title: "Bills & 280E", question: "What did we spend, and in which bucket?", href: "/admin/books/bills", status: "ready", usesPeriod: false },
      { id: "vendor_payments", title: "Vendor payments recorded", question: "Which payments reached the books?", href: "/admin/books/vendor-payments", status: "ready", usesPeriod: false },
      { id: "purchase_journal", title: "Purchase History (Purchase Journal)", question: "Everything we bought, by vendor", href: null, status: "planned", when: "vendor reports slice", usesPeriod: true },
      { id: "vendor_ledger", title: "Vendor Ledger", question: "Bills, payments and a running balance per vendor", href: null, status: "planned", when: "vendor reports slice", usesPeriod: true },
      { id: "payment_history", title: "Payment History (Cash Disbursements)", question: "Every payment we made, and from where", href: null, status: "planned", when: "vendor reports slice", usesPeriod: true },
    ],
  },
  {
    id: "sales",
    title: "Sales & customers",
    blurb: "What we sold, before and after discounts.",
    reports: [
      { id: "unbooked", title: "Sales not yet in the books", question: "Which register days are missing?", href: "/admin/books/unbooked-sales", status: "ready", usesPeriod: false },
      { id: "sales_summary", title: "Sales Summary", question: "Gross, discounts, net and tax by day or month", href: null, status: "planned", when: "sales reports slice", usesPeriod: true },
      { id: "gross_vs_disc", title: "Gross Sales vs Discounts & Loyalty", question: "How much did discounts cost us?", href: null, status: "planned", when: "sales reports slice", usesPeriod: true },
      { id: "sales_by_cat", title: "Sales by Category", question: "Which product types sell?", href: null, status: "planned", when: "sales reports slice", usesPeriod: true },
    ],
  },
  {
    id: "owed",
    title: "Who owes you",
    blurb: "Retail is cash-and-carry; this covers advances, excise refunds and intercompany.",
    reports: [
      { id: "intercompany", title: "Intercompany balances", question: "What do our companies owe each other?", href: "/admin/books/intercompany", status: "ready", usesPeriod: false },
      { id: "ar_aging", title: "Receivables Aging", question: "Who owes us, and for how long?", href: null, status: "planned", when: "sales reports slice", usesPeriod: false },
    ],
  },
  {
    id: "tax",
    title: "Sales tax & excise",
    blurb: "What we collected, owe and paid to the state.",
    reports: [
      { id: "wa_taxes", title: "WA Taxes (DOR)", question: "B&O and sales tax by month", href: "/admin/books/wa-taxes", status: "ready", usesPeriod: false },
      { id: "excise_report", title: "Excise Tax (LIQ-1295)", question: "Monthly excise return figures", href: "/admin/reports/excise", status: "ready", usesPeriod: false },
      { id: "tax_liability", title: "Excise & Sales Tax Liability", question: "Collected, paid and still owed", href: null, status: "planned", when: "sales reports slice", usesPeriod: true },
    ],
  },
  {
    id: "accountant",
    title: "For my accountant",
    blurb: "The ledger-level reports a CPA asks for.",
    reports: [
      { id: "trial_balance", title: "Trial Balance", question: "Do debits equal credits, account by account?", href: "/admin/books/trial-balance", status: "ready", usesPeriod: true },
      { id: "general_ledger", title: "General Ledger", question: "Every posted line, account by account", href: "/admin/books/ledger", status: "ready", usesPeriod: true },
      { id: "chart", title: "Account List (Chart of Accounts)", question: "Every account and its type", href: "/admin/books/accounts", status: "ready", usesPeriod: false },
      { id: "bank_rec", title: "Bank Reconciliation", question: "Does the bank agree with the books?", href: "/admin/books/bank", status: "ready", usesPeriod: false },
      { id: "periods", title: "Periods & Reversals", question: "Which months are closed?", href: "/admin/books/periods", status: "ready", usesPeriod: false },
      { id: "journal_report", title: "Journal", question: "Every posted entry, in number order", href: null, status: "planned", when: "next reports slice", usesPeriod: true },
    ],
  },
  {
    id: "payroll",
    title: "Payroll",
    blurb: "Arrives with payroll go-live on 2027-01-01.",
    reports: [
      { id: "ytd", title: "Year-to-Date Totals", question: "Pay and taxes so far this year", href: "/admin/books/ytd", status: "ready", usesPeriod: false },
      { id: "payroll_summary", title: "Payroll Summary", question: "Gross to net, by pay run", href: null, status: "later", when: "after 2027-01-01", usesPeriod: true },
      { id: "payroll_tax_liab", title: "Payroll Tax Liability", question: "What payroll taxes are owed", href: null, status: "later", when: "after 2027-01-01", usesPeriod: true },
      { id: "employer_cost", title: "Total Employer Cost", question: "What each employee really costs", href: null, status: "later", when: "after 2027-01-01", usesPeriod: true },
    ],
  },
];

export function catalogCounts(): { ready: number; planned: number; later: number } {
  const all = REPORT_CATALOG.flatMap((g) => g.reports);
  return {
    ready: all.filter((r) => r.status === "ready").length,
    planned: all.filter((r) => r.status === "planned").length,
    later: all.filter((r) => r.status === "later").length,
  };
}

/** Case-insensitive search over title + question (Sage's "Find a Report"). */
export function searchCatalog(q: string): readonly CatalogGroup[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return REPORT_CATALOG;
  return REPORT_CATALOG.map((g) => ({
    ...g,
    reports: g.reports.filter((r) => `${r.title} ${r.question}`.toLowerCase().includes(needle)),
  })).filter((g) => g.reports.length > 0);
}
