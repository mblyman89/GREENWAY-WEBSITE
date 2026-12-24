/**
 * src/lib/accounting/cutover-checklist-core.ts   (BA-7)
 *
 * THE SAGE → GREENWAY CUT-OVER CHECKLIST. One list, so nothing is missed and
 * nothing drifts. Each item says WHAT to bring over, WHY, exactly WHERE it is
 * in Sage 50 (menu paths verified on help-sage50.na.sage.com), WHERE it goes
 * here (a link to the existing screen; no new data doors), and its LIVE
 * status, decided from facts read off the database. PURE: the page reads the
 * facts, this file decides.
 *
 * Owner, verbatim: "Make sure it is easy for me to add any and all cutover
 * data needed from sage and where/ how to get it and where to add to our
 * system. This bit is important, so I don't miss anything or drift in any
 * way."
 *
 * Sources (Sage 50 US help, 2024–2026):
 *   Trial balance  Reports & Forms → General Ledger → General Ledger Trial Balance
 *   Aged payables  Reports & Forms → Accounts Payable → Aged Payables
 *   Inventory      Reports & Forms → Inventory → Inventory Valuation Report
 *   Payroll YTD    Reports & Forms → Payroll → Yearly Earnings
 *   Bank rec       Tasks → Account Reconciliation
 */

export type ChecklistStatus = "done" | "todo" | "not_needed";

export type ChecklistFacts = {
  /** The opening-balance date (the Sage TB must be "as of" this day). */
  openingDate: string;
  entity: string;
  /** Live worksheet rows for this entity (staged or posted), by evidence kind. */
  rowsByEvidence: Readonly<Record<string, number>>;
  /** Worksheet rows for this entity by account code (staged, posted or excluded). */
  accountCodes: readonly string[];
  /** Newest Sage upload (ISO timestamp) per report kind, any entity. */
  latestUploadAt: Readonly<Record<string, string | undefined>>;
  /** Loans recorded on /admin/loans. */
  loanCount: number;
  /** Rows in payroll_ytd_accumulators for the cut-over year. */
  payrollYtdRows: number;
};

export type ChecklistItem = {
  id: string;
  what: string;
  why: string;
  /** Sage 50 menu path (exact words on the menus). */
  sagePath: string;
  /** The settings to choose in Sage's Options window. */
  sageOptions: string;
  /** Where it goes here, with the screen's link. */
  whereHere: string;
  href: string;
  status: ChecklistStatus;
  /** One sentence: why this status. */
  statusWhy: string;
};

const has = (f: ChecklistFacts, kind: string) => (f.rowsByEvidence[kind] ?? 0) > 0;
const codeStarts = (f: ChecklistFacts, ...prefixes: string[]) => f.accountCodes.some((c) => prefixes.some((p) => c.startsWith(p)));
/** An upload counts only when it was made AFTER the opening date (a rehearsal export is not the year-end one). */
const uploadedAfter = (f: ChecklistFacts, kind: string) => {
  const at = f.latestUploadAt[kind];
  return typeof at === "string" && at.slice(0, 10) > f.openingDate;
};

export function buildCutoverChecklist(f: ChecklistFacts): ChecklistItem[] {
  const store = f.entity === "greenway";
  const items: ChecklistItem[] = [];
  const conv = `/admin/books/conversion?entity=${encodeURIComponent(f.entity)}`;

  items.push({
    id: "tb",
    what: "Sage trial balance as of the opening date, this business only",
    why: "It is the source for every opening balance and the figure the whole check is measured against.",
    sagePath: "Reports & Forms → General Ledger → General Ledger Trial Balance",
    sageOptions: `Options → Date: ${f.openingDate} (after Sage's year-end close) · Include zero accounts: off · Export to Excel/CSV.`,
    whereHere: "Upload it on the Sage hub (tab 2, \"Trial balance export\"). The upload checks that debits equal credits.",
    href: "/admin/books/sage?tab=chart",
    status: uploadedAfter(f, "trial_balance") ? "done" : "todo",
    statusWhy: uploadedAfter(f, "trial_balance")
      ? `Uploaded ${f.latestUploadAt.trial_balance?.slice(0, 10)}.`
      : `No trial balance uploaded after ${f.openingDate} yet (an earlier rehearsal upload does not count).`,
  });

  items.push({
    id: "tb-rows",
    what: "Key each trial-balance account into the worksheet",
    why: "One row per account, each pointing at a document, so the opening balance can be proved line by line.",
    sagePath: "(the trial balance above)",
    sageOptions: "Evidence: \"sage_trial_balance\", reference = the TB file name.",
    whereHere: "This page → Enter the worksheet.",
    href: `${conv}#worksheet`,
    status: has(f, "sage_trial_balance") ? "done" : "todo",
    statusWhy: has(f, "sage_trial_balance")
      ? `${f.rowsByEvidence.sage_trial_balance} row(s) carry the Sage trial balance as evidence.`
      : "No worksheet row cites the Sage trial balance yet.",
  });

  items.push({
    id: "bank",
    what: "Bank balance on each statement, and the reconciliation at the opening date",
    why: "Cash is the one balance a third party (the bank) proves. Outstanding checks and deposits in transit must be listed, not guessed.",
    sagePath: "Tasks → Account Reconciliation (print the Account Reconciliation report); the bank's own statement",
    sageOptions: "Statement date = the opening date. Keep the PDF.",
    whereHere: "Worksheet row 10200 (and 10300 for the ATM account) with evidence \"bank_statement\".",
    href: `${conv}#worksheet`,
    status: has(f, "bank_statement") && codeStarts(f, "102", "103") ? "done" : "todo",
    statusWhy: has(f, "bank_statement") && codeStarts(f, "102", "103")
      ? "A bank row with a bank statement is on the worksheet."
      : "No bank row (10200/10300) backed by a bank statement yet.",
  });

  items.push({
    id: "ap",
    what: "Unpaid vendor bills (accounts payable)",
    why: "Each open bill must exist here so its payment has something to pay off.",
    sagePath: "Reports & Forms → Accounts Payable → Aged Payables",
    sageOptions: `Options → As of: ${f.openingDate} · Export to Excel/CSV.`,
    whereHere: "Upload on the Sage hub (\"Aged Payables\"), then worksheet row 30000 with evidence \"ap_aging\".",
    href: "/admin/books/sage?tab=chart",
    status: !store ? "not_needed" : has(f, "ap_aging") ? "done" : "todo",
    statusWhy: !store
      ? "Only the store buys on account."
      : has(f, "ap_aging")
        ? "A 30000 row backed by the aged payables is on the worksheet."
        : uploadedAfter(f, "aged_payables")
          ? "The aging is uploaded; key the 30000 total into the worksheet."
          : "No aged payables after the opening date yet.",
  });

  items.push({
    id: "inventory",
    what: "Inventory at cost from the year-end count",
    why: "Inventory opens at counted lot cost (not Sage's figure). Any difference is booked in Sage first, so Sage and here agree.",
    sagePath: "Reports & Forms → Inventory → Inventory Valuation Report (compare only)",
    sageOptions: "As of: the last period of the year. Compare its total to the approved count below.",
    whereHere: "This page → Opening inventory: approve the shelf.",
    href: `${conv}#opening-inventory`,
    status: !store ? "not_needed" : has(f, "inventory_count") ? "done" : "todo",
    statusWhy: !store
      ? "Only the store holds inventory."
      : has(f, "inventory_count")
        ? `${f.rowsByEvidence.inventory_count} category row(s) from the approved count.`
        : "The count has not been approved yet (do it after the last sale of the year).",
  });

  items.push({
    id: "loans",
    what: "Loans and notes payable: principal still owed",
    why: "The lender's statement proves the balance; interest after the opening date is booked here.",
    sagePath: "The lender's year-end statement (Sage account 34000-type balances on the trial balance)",
    sageOptions: "Balance as of the opening date, principal only.",
    whereHere: "Record each loan on Loans, then worksheet row 34000 with evidence \"loan_statement\".",
    href: "/admin/loans",
    status: has(f, "loan_statement") || (!codeStarts(f, "34") && f.loanCount === 0) ? (has(f, "loan_statement") ? "done" : "not_needed") : "todo",
    statusWhy: has(f, "loan_statement")
      ? "A loan row with a lender statement is on the worksheet."
      : f.loanCount > 0
        ? `${f.loanCount} loan(s) are recorded; their balances still need a worksheet row with the lender statement.`
        : "No loans recorded and no 34000 row: nothing to bring over.",
  });

  items.push({
    id: "fixed-assets",
    what: "Fixed assets and accumulated depreciation",
    why: "Cost and depreciation to date carry over so depreciation continues from the right number.",
    sagePath: "Your fixed-asset schedule (or tax return depreciation report); the 21xxx balances on the trial balance",
    sageOptions: "Cost and accumulated depreciation per asset class, as of the opening date.",
    whereHere: "Worksheet rows 21xxx with evidence \"fixed_asset_schedule\"; new assets after the cut-over go on Fixed assets.",
    href: "/admin/books/fixed-assets",
    status: has(f, "fixed_asset_schedule") ? "done" : "todo",
    statusWhy: has(f, "fixed_asset_schedule")
      ? "Asset rows backed by the schedule are on the worksheet."
      : "No fixed-asset row yet (if this business owns none, exclude the line with that reason).",
  });

  items.push({
    id: "taxes",
    what: "Taxes owed at the opening date: excise, sales tax, B&O, payroll",
    why: "These are trust money. The balance must equal what the returns say is still unpaid.",
    sagePath: "The December returns (LCB excise, DOR combined excise return, 941/ESD/L&I) and the 32xxx/31xxx balances on the trial balance",
    sageOptions: "Amounts due for periods ending on or before the opening date, unpaid at that date.",
    whereHere: "Worksheet rows 32000/32100/32200 and 31xxx with evidence \"tax_notice\" or \"payroll_report\".",
    href: `${conv}#worksheet`,
    status: has(f, "tax_notice") || has(f, "payroll_report") ? "done" : store ? "todo" : "not_needed",
    statusWhy: has(f, "tax_notice") || has(f, "payroll_report")
      ? "Tax rows backed by the returns are on the worksheet."
      : store
        ? "No tax-payable row backed by a return yet."
        : "No tax returns for this business.",
  });

  items.push({
    id: "payroll-ytd",
    what: "Payroll year-to-date per employee",
    why: "Only if payroll runs here before the year ends; from 1 January every wage base restarts at zero.",
    sagePath: "Reports & Forms → Payroll → Yearly Earnings",
    sageOptions: "Date: This Year.",
    whereHere: "Payroll YTD screen.",
    href: "/admin/books/ytd",
    status: !store ? "not_needed" : f.openingDate.endsWith("-12-31") ? "not_needed" : f.payrollYtdRows > 0 ? "done" : "todo",
    statusWhy: !store
      ? "Payroll is run by the store."
      : f.openingDate.endsWith("-12-31")
        ? "Cut-over is on 1 January, so year-to-date starts at zero. Keep the Sage report for the W-2s."
        : f.payrollYtdRows > 0
          ? `${f.payrollYtdRows} year-to-date row(s) recorded.`
          : "Mid-year cut-over: year-to-date wages must be entered before the first pay run.",
  });

  items.push({
    id: "equity",
    what: "Equity: owner capital and retained earnings",
    why: "After every other line is in, the remaining difference is equity. Anything left in 40400 must be explained and closed to retained earnings.",
    sagePath: "The 39xxx/40xxx equity lines on the post-closing trial balance",
    sageOptions: "Post-closing (after Sage's year-end close).",
    whereHere: "This page → Bless, then Close Opening Balance Equity to 40300.",
    href: `${conv}#bless`,
    status: codeStarts(f, "40") ? "done" : "todo",
    statusWhy: codeStarts(f, "40") ? "Equity rows are on the worksheet." : "No equity row yet; key it from the post-closing trial balance.",
  });

  return items;
}

export function checklistProgress(items: readonly ChecklistItem[]): { done: number; needed: number } {
  const needed = items.filter((i) => i.status !== "not_needed");
  return { done: needed.filter((i) => i.status === "done").length, needed: needed.length };
}
