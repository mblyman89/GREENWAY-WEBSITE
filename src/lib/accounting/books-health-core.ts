/**
 * src/lib/accounting/books-health-core.ts   (BA-10)
 *
 * PURE scorer for Books → Books Health: one screen that answers "are the books
 * right, right now?" and, for every check that is not green, says exactly what
 * to do and links to the screen where you do it.
 *
 * Owner mandate (2026-12-23): "Part of the books health should be making sure
 * all checks are green. And if one isn't, detailed instructions and links to
 * get it in the system for use."
 *
 * Same shape as compliance-health-core (Slice 110): the server reader
 * (books-health.ts) gathers facts from the stores that already exist; this file
 * does no I/O, so every verdict is unit-tested. A fact that could not be read
 * is "unknown" (grey), never green.
 */

import type { HealthLevel } from "@/lib/compliance/compliance-health-core";
import { EMPLOYEE_TAB_ACCOUNT } from "./sale-journal-core";
import { tieStaffTabs } from "./staff-tab-journal-core";
import type { UnreconciledAccount } from "./bank-reconcile-core";

export type { HealthLevel };

export type BooksHealthLink = { label: string; href: string };

export type BooksHealthCheck = {
  key: string;
  title: string;
  level: HealthLevel;
  summary: string;
  /** Numbered steps to turn the check green (empty when green). */
  steps: string[];
  links: BooksHealthLink[];
  details?: string[];
  /** Nothing can be done before this day (YYYY-MM-DD). The walk-through files it under Later until then. */
  waitUntil?: string;
};

export type BooksHealthReport = {
  overall: HealthLevel;
  checks: BooksHealthCheck[];
  criticalCount: number;
  warningCount: number;
  unknownCount: number;
  okCount: number;
};

/** A fact the reader could not get. */
export type Unread = { error: string };
export const isUnread = (v: unknown): v is Unread =>
  typeof v === "object" && v !== null && "error" in v && typeof (v as Unread).error === "string";

export type TbRow = {
  entity: string;
  code: string;
  name: string;
  type: string;
  normalBalance: "debit" | "credit";
  isContra: boolean;
  balanceCents: number;
  isAbnormal: boolean;
};

export type CashOnHand = {
  vaultCents: number;
  safeCountCents: number;
  unsealedBagCents: number;
  bagsToSeal: number;
  oldestBag: string | null;
  /** Null when the machine or its bank account has no reading. */
  atm: { booksCents: number; machineCents: number; bankCents: number; inTransitCents: number } | null;
};

export type BooksHealthFacts = {
  todayIso: string;
  /** gl_trial_balance rows (posted, all time). */
  trialBalance: TbRow[] | Unread;
  /** Asset accounts in the chart, with their contra flag (for the setup check). */
  chartFlags: { code: string; name: string; type: string; isContra: boolean; normalBalance: string }[] | Unread;
  drafts: { kind: string; count: number; oldest: string }[] | Unread;
  /** Bank-feed lines since the cut-over with no ledger match, by account role. */
  unmatchedBank: { role: string; count: number; oldest: string | null }[] | Unread;
  /** GW-074: finished days that handed money back with no refund entry. */
  refundDaysMissing: { days: string[]; totalCents: number } | Unread;
  /** GW-078: finished 2027 days with an inventory correction and no entry. */
  correctionDaysMissing: string[] | Unread;
  /** GW-053: accessory invoices with no bill, and accessory stock received with no invoice. */
  accessoryGaps: { invoices: { label: string; cents: number }[]; byHand: { units: number; lines: number } } | Unread;
  /** GW-039. Business accounts with a finished month and no signed-off statement. Practice months never count. */
  unreconciled: UnreconciledAccount[] | Unread;
  refusedSales: { count: number; totalCents: number } | Unread;
  unbilledManifests: { count: number; examples: string[] } | Unread;
  /** ATM transfers out of the ATM account with no entry (draft or posted) yet. */
  intercompanyOpen: { count: number; oldest: string | null } | Unread;
  /** GW-091. Open staff tabs since the cut-over, and supply-run cash still out. Both live in 12100. */
  staffTabs: { openTabCents: number; openTabCount: number; openAdvanceCents: number } | Unread;
  /** GW-109. Automatic entries that were reversed with no corrected entry since. */
  reversedOpen: { examples: string[]; count: number } | Unread;
  /** GW-069. Sales the register took that CCRS does not have, and weeks past their Sunday with no upload recorded. */
  ccrs: { heldLines: number; heldCents: number; heldWeeks: number; overdueWeeks: string[] } | Unread;
  /** Shelf value (opening-inventory preview total) vs inventory accounts. */
  shelf: { shelfCents: number; openingPosted: boolean } | Unread;
  taxRates: { level: "ok" | "warning" | "critical"; problems: string[]; waitUntil?: string } | Unread;
  cutover: { cutoverDate: string; parallelEnd: string; greenwayOpeningPosted: boolean } | Unread;
  /** BA-15. Drawers since the cut-over whose close never reached the books. */
  drawers: { noEntry: DrawerRef[]; notReconciled: DrawerRef[] } | Unread;
  /** BA-15. Payees charged twice or more that nothing can file yet, most frequent first. */
  /** GW-079: the cash accounts against what was last counted or read. */
  cashOnHand: CashOnHand | Unread;
  payeesToSetUp: string[] | Unread;
  payrollSetup: { scheduleSet: boolean; activeEmployees: number; missingPay: readonly string[]; missingW4: readonly string[]; withoutBank: number } | Unread;
  /** The next payday this system runs, and the rates it still lacks. Null payday = no pay schedule yet. */
  payrollRates: { payday: string | null; missing: string[]; note: string | null } | Unread;
  /** Paydays from 2027-01-01 to today, and the ones with no pay run in the books. */
  payRuns: { nextPayday: string | null; missing: string[] } | Unread;
  payrollPayments: { late: PaymentDue[]; due: PaymentDue[] } | Unread;
  /** GW-108. Months whose excise or DOR payment was due a while ago and is not in the books. */
  salesTaxPayments: TaxPaymentMissing[] | Unread;
  /** Months still open well after they ended, oldest first. */
  openMonths: { books: string; month: string; drafts: number }[] | Unread;
};

export type DrawerRef = { id: string; day: string };
export type TaxPaymentMissing = { form: "LIQ-1295" | "DOR return"; month: string; dueDate: string };
export type PaymentDue = { label: string; forWhat: string; dueDate: string; cents: number; how: string };

/** A month is due for closing this many days after it ends (late bank lines have settled by then). */
export const CLOSE_AFTER_DAYS = 10;
/** A closed drawer is normally reconciled the next morning. */
export const DRAWER_RECONCILE_DAYS = 2;
/** GW-108. Days after a tax is due before a payment with no entry is reported. */
export const TAX_PAYMENT_GRACE_DAYS = 5;
/** Missing payroll rates turn red this close to the payday they stop. */
export const PAYDAY_SOON_DAYS = 7;

export const IN_TRANSIT_CODE = "20800";
export const UNCLASSIFIED_CODE = "20890";
/** Bank and cash accounts: plain assets, debit-normal. Never contra. */
export const CASH_BLOCK = /^10\d{3}$/;
/** Inventory category accounts (20010-20220). */
export const INVENTORY_CATEGORY = /^20(0[1-9]\d|1\d\d|2[0-2]\d)$/;
export const STALE_DRAFT_DAYS = 7;
/** Books vs shelf: green within the larger of $50 or 0.5% of the shelf. */
export const SHELF_TOLERANCE_CENTS = 5000;
export const SHELF_TOLERANCE_MILLI = 5; // 0.5% = 5/1000

export const BANK_FIX_SQL = "docs/sql/ba10_bank_accounts_debit_normal.sql";

const money = (c: number): string => {
  const s = (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${c < 0 ? "−" : ""}$${s}`;
};
export const formatMoney = money;

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "A, B, C and 4 more" */
function shortList(names: readonly string[], max = 4): string {
  return names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

const LINK = {
  refunds: { label: "Waiting to Post → Draft refunds", href: "/admin/books/drafts?tab=refunds" },
  drafts: { label: "Waiting to Post", href: "/admin/books/drafts" },
  draftsPurchase: { label: "Waiting to Post → purchases", href: "/admin/books/drafts?kind=purchase" },
  draftsBank: { label: "Waiting to Post → bank", href: "/admin/books/drafts?kind=bank" },
  bank: { label: "Bank & Reconcile", href: "/admin/books/bank" },
  bankReconcile: { label: "Bank → Reconcile", href: "/admin/books/bank?tab=reconcile" },
  bankDeposits: { label: "Bank → Cash deposits", href: "/admin/books/bank?tab=deposits" },
  bankCharges: { label: "Bank → Bank charges", href: "/admin/books/bank?tab=charges" },
  tb: { label: "Trial Balance", href: "/admin/books/trial-balance" },
  ledger: (entity: string, code: string) => ({
    label: `General Ledger ${code}`,
    href: `/admin/books/ledger?entity=${entity}&account=${code}`,
  }),
  accounts: { label: "Chart of Accounts", href: "/admin/books/accounts" },
  otherInventory: { label: "Other Inventory", href: "/admin/inventory/noncannabis" },
  purchases: { label: "Purchases → Bills to fix", href: "/admin/books/purchases" },
  receiving: { label: "Receiving", href: "/admin/inventory/intake" },
  unbooked: { label: "Sales not in the books", href: "/admin/books/unbooked-sales" },
  intercompany: { label: "Intercompany transfers", href: "/admin/books/intercompany" },
  employeeTabs: { label: "Employee Tabs", href: "/admin/staffing/employee-tabs" },
  ccrsWeek: { label: "CCRS weekly report", href: "/admin/compliance/ccrs" },
  salesCheck: { label: "CCRS sales check", href: "/admin/compliance/sales-check" },
  openingInventory: { label: "Opening inventory", href: "/admin/books/conversion#opening-inventory" },
  checklist: { label: "Sage cut-over checklist", href: "/admin/books/conversion#sage-checklist" },
  taxSettings: { label: "Settings → Tax", href: "/admin/settings/tax" },
  excise: { label: "LIQ-1295 return", href: "/admin/reports/excise" },
  waTaxes: { label: "WA taxes", href: "/admin/books/wa-taxes" },
  regulatory: { label: "Regulatory Watch", href: "/admin/compliance/regulatory" },
  tills: { label: "Registers & Drawers", href: "/admin/registers" },
  depositBags: { label: "Deposit Bags", href: "/admin/registers/deposit-bags" },
  tillHistory: { label: "Till history", href: "/admin/registers/history" },
  vendorRules: { label: "Bank → Vendor rules", href: "/admin/books/bank?tab=rules" },
  payrollRates: { label: "Payroll Rates", href: "/admin/books/payroll-rates" },
  payRun: { label: "Pay Run", href: "/admin/books/pay-run" },
  payCompare: { label: "Compare with Sage", href: "/admin/payroll-center/compare" },
  paySchedule: { label: "Pay schedule", href: "/admin/payroll-center/schedule" },
  payrollSetup: { label: "Payroll Setup (W-4)", href: "/admin/books/payroll-setup" },
  employeeBank: { label: "Banking → Employees", href: "/admin/settings/banking?tab=employees" },
  payrollPayments: { label: "Payroll Payments", href: "/admin/books/payroll-payments" },
  periods: { label: "Periods & Reversals", href: "/admin/books/periods" },
} as const;

/** Opening balances can only be typed in once Sage has closed. */
function afterSage(f: BooksHealthFacts): { waitUntil?: string } {
  if (isUnread(f.cutover) || f.todayIso > f.cutover.parallelEnd) return {};
  return { waitUntil: addDays(f.cutover.parallelEnd, 1) };
}

function unknownCheck(key: string, title: string, u: Unread, links: BooksHealthLink[]): BooksHealthCheck {
  return {
    key,
    title,
    level: "unknown",
    summary: `Could not be read: ${u.error}`,
    steps: ["Reload this page. If it stays grey, open the linked screen: it shows the same data and its own error."],
    links,
  };
}

// ---------------------------------------------------------------------------

function checkTrialBalance(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Trial balance in balance (every set of books)";
  if (isUnread(f.trialBalance)) return unknownCheck("tb_balanced", title, f.trialBalance, [LINK.tb]);
  const by = new Map<string, number>();
  for (const r of f.trialBalance) by.set(r.entity, (by.get(r.entity) ?? 0) + r.balanceCents);
  const off = [...by].filter(([, d]) => d !== 0);
  if (off.length === 0) {
    return {
      key: "tb_balanced",
      title,
      level: "ok",
      summary: `Debits equal credits in ${by.size} set${by.size === 1 ? "" : "s"} of books (${[...by.keys()].join(", ") || "none posted yet"}).`,
      steps: [],
      links: [LINK.tb],
    };
  }
  return {
    key: "tb_balanced",
    title,
    level: "critical",
    summary: `Out of balance: ${off.map(([e, d]) => `${e} by ${money(d)}`).join("; ")}.`,
    steps: [
      "This should be impossible: the database refuses an unbalanced entry. Do not post anything else until it is explained.",
      "Open the Trial Balance for that set of books and note the difference.",
      "Send the difference and today's date to the developer: it means a guard was bypassed.",
    ],
    links: [LINK.tb],
  };
}

function checkChartSetup(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Bank and cash accounts set up as normal assets";
  if (isUnread(f.chartFlags)) return unknownCheck("chart_setup", title, f.chartFlags, [LINK.accounts]);
  const bad = f.chartFlags.filter((a) => CASH_BLOCK.test(a.code) && a.type === "asset" && (a.isContra || a.normalBalance !== "debit"));
  if (bad.length === 0) {
    return { key: "chart_setup", title, level: "ok", summary: "Every 10xxx bank/cash account is a debit-normal asset.", steps: [], links: [LINK.accounts] };
  }
  return {
    key: "chart_setup",
    title,
    level: "critical",
    summary: `${bad.map((a) => `${a.code} ${a.name}`).join(" and ")} ${bad.length === 1 ? "is" : "are"} marked as a contra (credit-normal) account. Money in the bank then reads as "wrong side", and a real overdraft would read as normal.`,
    details: [
      "Migration 0178 corrected this in August; a later re-run of the 0173 chart seed (2026-08-24) put the old flag back.",
      "No posted entry changes: only the account's flag. Every balance stays the same number.",
    ],
    steps: [
      `Open Supabase → SQL editor and paste ${BANK_FIX_SQL} from the repository.`,
      "Run STEP 1 (read-only). It should list the accounts named above with is_contra = true.",
      "Run STEP 2 (the fix). Run STEP 3: every row should say is_contra = false, normal_balance = debit.",
      "Reload this page: this check turns green and the ATM bank account stops showing as \"wrong side\" on the Trial Balance.",
    ],
    links: [LINK.accounts, LINK.tb],
  };
}

function checkDrafts(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Nothing stuck in Waiting to Post";
  if (isUnread(f.drafts)) return unknownCheck("drafts", title, f.drafts, [LINK.drafts]);
  const total = f.drafts.reduce((s, d) => s + d.count, 0);
  if (total === 0) return { key: "drafts", title, level: "ok", summary: "No drafts are waiting.", steps: [], links: [LINK.drafts] };
  const oldest = f.drafts.map((d) => d.oldest).sort()[0];
  const age = daysBetween(oldest, f.todayIso);
  const level: HealthLevel = age > STALE_DRAFT_DAYS ? "critical" : "warning";
  return {
    key: "drafts",
    title,
    level,
    summary: `${total} draft${total === 1 ? "" : "s"} not in the books yet (${f.drafts.map((d) => `${d.count} ${d.kind}`).join(", ")}); the oldest is dated ${oldest} (${age} day${age === 1 ? "" : "s"} ago). A draft counts in no report.`,
    steps: [
      "Open Waiting to Post. Pick a chip (for example Bank, drawer & cash, or Purchases) to see one kind at a time.",
      "Open a draft, read the lines and the note under it. If it is right, tick it; tick all the routine ones the same way.",
      "Press Approve & post (up to 200 per press). If one is wrong, open it, press \"This draft is wrong\", write why and discard it; the box links to the screen that makes it again.",
      "Purchase drafts that wait on an invoice credit: follow docs/sql/ba4c_credit_bills_and_check_7182.sql step 3, then approve here.",
    ],
    links: [LINK.drafts, LINK.draftsPurchase, LINK.draftsBank],
  };
}

function checkInTransit(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Goods in transit (20800) back to $0";
  if (isUnread(f.trialBalance)) return unknownCheck("in_transit", title, f.trialBalance, [LINK.ledger("greenway", IN_TRANSIT_CODE)]);
  const rows = f.trialBalance.filter((r) => r.code === IN_TRANSIT_CODE && r.balanceCents !== 0);
  if (rows.length === 0) {
    return { key: "in_transit", title, level: "ok", summary: "20800 is $0: every delivery received has its bill posted.", steps: [], links: [LINK.ledger("greenway", IN_TRANSIT_CODE)] };
  }
  const bal = rows.reduce((s, r) => s + r.balanceCents, 0);
  return {
    key: "in_transit",
    title,
    level: "critical",
    summary: `20800 In Transit is ${money(bal)}. ${bal < 0 ? "Goods were received into inventory but their vendor bill is not posted (usually still a draft)." : "A bill was posted for goods not yet received."}`,
    steps: [
      bal < 0
        ? "Open Waiting to Post → Purchases. Each manifest bill there is the other half of a receipt already in the books; approve the ones that match the invoice."
        : "Open General Ledger 20800 and find the bill without a receipt; finish receiving that manifest on Receiving.",
      "If a bill is missing entirely, open Purchases → Bills to fix and press Retry bill on that manifest.",
      "Reload: 20800 returns to $0 once every receipt has its bill.",
    ],
    links: [LINK.draftsPurchase, LINK.purchases, LINK.ledger("greenway", IN_TRANSIT_CODE)],
  };
}

/** GW-069. Every sale in the books is also on the state's record. */
function checkCcrs(f: BooksHealthFacts): BooksHealthCheck {
  const key = "ccrs_reported";
  const title = "Every sale was reported to the state (CCRS)";
  const links = [LINK.ccrsWeek, LINK.salesCheck];
  if (isUnread(f.ccrs)) return unknownCheck(key, title, f.ccrs, links);
  const { heldLines, heldCents, heldWeeks, overdueWeeks } = f.ccrs;
  if (heldLines === 0 && overdueWeeks.length === 0) {
    return { key, title, level: "ok", summary: "No sale is waiting to be reported and no week is overdue.", steps: [], links };
  }
  const parts: string[] = [];
  if (heldLines > 0) parts.push(`${heldLines} sale line(s) worth ${money(heldCents)} from ${heldWeeks} week(s) are not on the state's record yet.`);
  if (overdueWeeks.length > 0) parts.push(`${overdueWeeks.length} week(s) are past due with no upload recorded: ${shortList(overdueWeeks)}.`);
  return {
    key,
    title,
    level: "critical",
    summary: parts.join(" "),
    steps: [
      "Open the CCRS weekly report. Under Held back, fix what each row asks for (a product id, a strain, a type).",
      "Build this week and upload every file. Held sales from earlier weeks go out in the same files.",
      "Record the week, then reload this page. The count drops as the state accepts the rows.",
    ],
    links,
  };
}

/** GW-109. Something real happened, its entry was taken out, and nothing replaced it. */
function checkReversed(f: BooksHealthFacts): BooksHealthCheck {
  const key = "reversed_open";
  const title = "Every reversed entry was corrected";
  const links = [LINK.periods, LINK.drafts];
  if (isUnread(f.reversedOpen)) return unknownCheck(key, title, f.reversedOpen, links);
  const { count, examples } = f.reversedOpen;
  if (count === 0) return { key, title, level: "ok", summary: "No automatic entry was reversed and left without a corrected one.", steps: [], links };
  return {
    key,
    title,
    level: "warning",
    summary: `${count} automatic entr${count === 1 ? "y was" : "ies were"} reversed and nothing has replaced ${count === 1 ? "it" : "them"}: ${shortList(examples)}.`,
    steps: [
      "For each one ask: did it really happen? If it did, open the screen that made it and post it again. The corrected entry waits in Waiting to Post and says which one it replaces.",
      "If it never happened (a duplicate, for example), nothing more is needed; the reason you wrote is kept on the reversal.",
    ],
    links,
  };
}

/** GW-091. "Receivable equals the open tabs list." */
function checkStaffTabs(f: BooksHealthFacts): BooksHealthCheck {
  const key = "staff_tabs";
  const title = "Staff tabs owed match the books (12100)";
  const links = [LINK.employeeTabs, LINK.drafts, LINK.ledger("greenway", EMPLOYEE_TAB_ACCOUNT)];
  if (isUnread(f.staffTabs)) return unknownCheck(key, title, f.staffTabs, links);
  if (isUnread(f.trialBalance)) return unknownCheck(key, title, f.trialBalance, links);
  const booksCents = f.trialBalance.filter((r) => r.entity === "greenway" && r.code === EMPLOYEE_TAB_ACCOUNT).reduce((s, r) => s + r.balanceCents, 0);
  const tie = tieStaffTabs({ ...f.staffTabs, booksCents });
  if (tie.gapCents === 0) {
    return { key, title, level: "ok", summary: `Staff owe ${money(tie.owedCents)} and the books agree.`, steps: [], links };
  }
  return {
    key,
    title,
    level: "critical",
    summary: `The books say staff owe ${money(tie.booksCents)}. The lists say ${money(tie.owedCents)} (${f.staffTabs.openTabCount} open tabs and ${money(f.staffTabs.openAdvanceCents)} of supply-run cash). The gap is ${money(Math.abs(tie.gapCents))}.`,
    steps: [
      "Open Employee Tabs. For every tab marked Not in the books, press Post to the books.",
      "Open Waiting to Post and approve the staff tab and payroll entries. A draft does not count until it is approved.",
      "Reload this page. If a gap is left, open General Ledger 12100: each open tab should have one line there.",
    ],
    links,
  };
}

function checkUnclassified(f: BooksHealthFacts): BooksHealthCheck {
  const title = "No unclassified inventory (20890)";
  if (isUnread(f.trialBalance)) return unknownCheck("unclassified", title, f.trialBalance, [LINK.ledger("greenway", UNCLASSIFIED_CODE)]);
  const bal = f.trialBalance.filter((r) => r.code === UNCLASSIFIED_CODE).reduce((s, r) => s + r.balanceCents, 0);
  if (bal === 0) return { key: "unclassified", title, level: "ok", summary: "20890 is $0: every product cost landed in its category account.", steps: [], links: [LINK.ledger("greenway", UNCLASSIFIED_CODE)] };
  return {
    key: "unclassified",
    title,
    level: "warning",
    summary: `${money(bal)} sits in 20890 because a product's category was not recognised when it was received or sold.`,
    steps: [
      "Open General Ledger 20890 and note the manifest or sale on each line.",
      "Fix the product's category on the lot (Inventory → the lot → Category).",
      "Re-run the entry from its own screen (Purchases → Retry bill, or Sales not in the books → Re-post) so it lands in the right account.",
    ],
    links: [LINK.ledger("greenway", UNCLASSIFIED_CODE), LINK.purchases, LINK.unbooked],
  };
}

function checkNegativeInventory(f: BooksHealthFacts): BooksHealthCheck {
  const title = "No inventory account below $0";
  if (isUnread(f.trialBalance) || isUnread(f.shelf)) {
    const u = isUnread(f.trialBalance) ? f.trialBalance : (f.shelf as Unread);
    return unknownCheck("negative_inventory", title, u, [LINK.tb]);
  }
  const neg = f.trialBalance.filter((r) => INVENTORY_CATEGORY.test(r.code) && r.balanceCents < 0);
  if (neg.length === 0) return { key: "negative_inventory", title, level: "ok", summary: "Every inventory category account is $0 or more.", steps: [], links: [LINK.tb] };
  const total = neg.reduce((s, r) => s + r.balanceCents, 0);
  const openingMissing = !f.shelf.openingPosted;
  return {
    key: "negative_inventory",
    title,
    level: openingMissing ? "warning" : "critical",
    summary: `${neg.length} inventory account${neg.length === 1 ? " is" : "s are"} below $0 (together ${money(total)}): ${neg.slice(0, 6).map((r) => `${r.code} ${money(r.balanceCents)}`).join(", ")}${neg.length > 6 ? ", …" : ""}.`,
    details: openingMissing
      ? ["Expected until the opening inventory is posted: sales have been taking cost out of accounts that never had the shelf put in."]
      : ["The opening inventory is posted, so a negative account means more cost left than came in: a sale costed from the wrong category, or a receipt not yet billed."],
    steps: openingMissing
      ? [
          "After Sage closes 12/31: open Leaving Cultivera and Sage → Opening inventory, read the preview and press Approve opening inventory.",
          "On the same page press Post on the worksheet (Greenway). The category accounts fill with the counted shelf.",
          "Reload: any account still negative is a real problem; this check then turns red with the next steps.",
        ]
      : [
          "Open General Ledger for the account and find the sales or adjustments that took it below $0.",
          "Check the product category on those lots; a wrong category moves cost into the wrong account.",
          "Approve any purchase drafts (receipts add cost back) and re-check.",
        ],
    links: openingMissing ? [LINK.openingInventory, LINK.tb] : [LINK.tb, LINK.draftsPurchase],
    ...(openingMissing ? afterSage(f) : {}),
  };
}

function checkBooksVsShelf(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Inventory in the books = value on the shelf";
  if (isUnread(f.trialBalance) || isUnread(f.shelf)) {
    const u = isUnread(f.trialBalance) ? f.trialBalance : (f.shelf as Unread);
    return unknownCheck("books_vs_shelf", title, u, [LINK.openingInventory]);
  }
  const books = f.trialBalance
    .filter((r) => r.entity === "greenway" && (INVENTORY_CATEGORY.test(r.code) || r.code === IN_TRANSIT_CODE || r.code === UNCLASSIFIED_CODE))
    .reduce((s, r) => s + r.balanceCents, 0);
  const diff = books - f.shelf.shelfCents;
  const tol = Math.max(SHELF_TOLERANCE_CENTS, Math.round((Math.abs(f.shelf.shelfCents) * SHELF_TOLERANCE_MILLI) / 1000));
  const summary = `Books ${money(books)} vs shelf ${money(f.shelf.shelfCents)} (difference ${money(diff)}; green within ${money(tol)}).`;
  if (Math.abs(diff) <= tol) return { key: "books_vs_shelf", title, level: "ok", summary, steps: [], links: [LINK.tb] };
  if (!f.shelf.openingPosted) {
    return {
      key: "books_vs_shelf",
      title,
      level: "warning",
      summary,
      details: ["Expected until the opening inventory is posted: the shelf you brought over from Cultivera is not in the books yet."],
      steps: [
        "After Sage closes 12/31: Leaving Cultivera and Sage → Opening inventory → Approve opening inventory, then Post the worksheet.",
        "Approve purchase drafts on Waiting to Post (each adds that delivery's cost).",
        "Reload: if the difference is still over the tolerance, this check turns red with the next steps.",
      ],
      links: [LINK.openingInventory, LINK.draftsPurchase],
      ...afterSage(f),
    };
  }
  return {
    key: "books_vs_shelf",
    title,
    level: "critical",
    summary,
    steps: [
      "Approve every purchase draft on Waiting to Post and re-post refused sales: both move inventory value.",
      "Check 20800 and 20890 above are green.",
      "Run a cycle count on the biggest categories; a count adjustment posts the difference with evidence.",
    ],
    links: [LINK.draftsPurchase, LINK.unbooked, { label: "Cycle counts", href: "/admin/inventory/cycle-counts" }],
  };
}

function checkBank(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Every bank and card line is in the books";
  if (isUnread(f.unmatchedBank)) return unknownCheck("bank_unmatched", title, f.unmatchedBank, [LINK.bank]);
  const total = f.unmatchedBank.reduce((s, r) => s + r.count, 0);
  if (total === 0) return { key: "bank_unmatched", title, level: "ok", summary: "Every settled bank and card line since the cut-over is matched to an entry.", steps: [], links: [LINK.bank] };
  const oldest = f.unmatchedBank.map((r) => r.oldest).filter((x): x is string => !!x).sort()[0] ?? null;
  const age = oldest ? daysBetween(oldest, f.todayIso) : 0;
  return {
    key: "bank_unmatched",
    title,
    level: age > 30 ? "critical" : "warning",
    summary: `${total} settled line${total === 1 ? "" : "s"} have no entry yet (${f.unmatchedBank.map((r) => `${r.role} ${r.count}`).join(", ")})${oldest ? `; the oldest is ${oldest}` : ""}.`,
    steps: [
      "Approve the bank drafts first (Waiting to Post → Bank): a line is only matched to a POSTED entry.",
      "Open Bank & Reconcile → Match lines and press Auto-match. It ties every posted bank entry to its line, including ATM settled days and posted ATM transfers.",
      "ATM transfers (6228 → 6048 or → 3557): Intercompany transfers, draft each one, approve both halves, then Auto-match again.",
      "Cash deposits: Bank → Cash deposits, clear each deposit against its sealed bags.",
      "Charges and card purchases: Bank → Bank charges, pick the account and record them (each becomes a draft; approve it, then Auto-match again).",
    ],
    links: [LINK.draftsBank, LINK.bank, LINK.intercompany, LINK.bankDeposits, LINK.bankCharges],
  };
}

function checkReconciled(f: BooksHealthFacts): BooksHealthCheck {
  const key = "bank_reconciled";
  const title = "Every bank and card statement is reconciled";
  const links = [LINK.bankReconcile, LINK.bank];
  if (isUnread(f.unreconciled)) return unknownCheck(key, title, f.unreconciled, links);
  const open = f.unreconciled;
  if (open.length === 0) return { key, title, level: "ok", summary: "No finished month is waiting for a statement. The first one is December 31, 2026.", steps: [], links };
  return {
    key,
    title,
    level: open.some((a) => a.months.length > 2) ? "critical" : "warning",
    summary: `${open.length} account${open.length === 1 ? " has" : "s have"} a finished month that nobody has compared with the statement. Until then the balance in the books is not proven.`,
    details: open.map((a) => `${a.label}: ${shortList(a.months)}`),
    steps: [
      "Get the statements ready. Each one shows a closing date and a closing balance.",
      "Open Bank, Reconcile. Pick the account and the closing date, and type the closing balance.",
      "Give every bank line it lists an entry and match it, then compare again.",
      "When it agrees to the penny, sign off. Start with the oldest month.",
    ],
    links,
  };
}

function checkRefunds(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Every refund is in the books";
  if (isUnread(f.refundDaysMissing)) return unknownCheck("refunds", title, f.refundDaysMissing, [LINK.refunds]);
  const { days, totalCents } = f.refundDaysMissing;
  if (days.length === 0) return { key: "refunds", title, level: "ok", summary: "Every finished day with a refund has its entry.", steps: [], links: [LINK.refunds] };
  return {
    key: "refunds",
    title,
    level: "warning",
    summary: `${days.length} day${days.length === 1 ? " has" : "s have"} refunds with no entry (${money(totalCents)}): ${days.slice(0, 5).join(", ")}${days.length > 5 ? " and more" : ""}. Sales and tax look higher than they are.`,
    steps: [
      "Nothing to do on the first morning: the daily job drafts these by itself.",
      "Still here the next day? Open Draft refunds, pick the day and press the button. The message says what is missing (usually where the cash came from).",
      "Then approve the draft on Waiting to Post.",
    ],
    links: [LINK.refunds],
  };
}

function checkCorrections(f: BooksHealthFacts): BooksHealthCheck {
  const key = "inventory_corrections";
  const title = "Every inventory correction is in the books";
  const links = [LINK.drafts];
  if (isUnread(f.correctionDaysMissing)) return unknownCheck(key, title, f.correctionDaysMissing, links);
  const days = f.correctionDaysMissing;
  if (days.length === 0) {
    const summary = f.todayIso < "2027-01-02" ? "Starts 1/1/2027. Corrections before then are inside the opening inventory." : "Every finished day with shrink, damage or a count correction has its entry.";
    return { key, title, level: "ok", summary, steps: [], links };
  }
  return {
    key,
    title,
    level: "warning",
    summary: `${days.length} day${days.length === 1 ? " has" : "s have"} inventory corrections with no entry: ${days.slice(0, 5).join(", ")}${days.length > 5 ? " and more" : ""}. Inventory is off by that much, and shrink is missing from cost of goods.`,
    steps: [
      "Nothing to do on the first morning: the daily job drafts these by itself.",
      "Still here the next day? A corrected lot has no cost or no category. Open the lot, fill it in, and the next morning's job drafts the day.",
      "Then approve the draft on Waiting to Post.",
    ],
    links,
  };
}

function checkAccessoryBills(f: BooksHealthFacts): BooksHealthCheck {
  const key = "accessory_bills";
  const title = "Every accessory purchase is in the books";
  const links = [LINK.otherInventory, LINK.drafts];
  if (isUnread(f.accessoryGaps)) return unknownCheck(key, title, f.accessoryGaps, links);
  const { invoices, byHand } = f.accessoryGaps;
  if (invoices.length === 0 && byHand.units === 0) return { key, title, level: "ok", summary: "Every accessory invoice entered here has its bill.", steps: [], links };
  const what: string[] = [];
  const steps: string[] = [];
  if (invoices.length > 0) {
    what.push(`${invoices.length} accessory invoice${invoices.length === 1 ? " has" : "s have"} no bill (${money(invoices.reduce((s, i) => s + i.cents, 0))}): ${invoices.slice(0, 3).map((i) => i.label).join(", ")}${invoices.length > 3 ? " and more" : ""}.`);
    steps.push("An invoice with no bill: the morning job drafts it. Still here the next day? A product on the invoice was deleted, or the job failed. The morning health email says which.");
  }
  if (byHand.units > 0) {
    what.push(`${byHand.units} accessory unit${byHand.units === 1 ? " was" : "s were"} added as Received with no invoice, so the shelf went up and the books did not.`);
    steps.push("Units received with no invoice: take them back off with a Count correction, then enter the vendor's invoice on Other Inventory. Next time start with the invoice.");
  }
  steps.push("Then approve the bill on Waiting to Post.");
  return { key, title, level: "warning", summary: what.join(" "), steps, links };
}

function checkSales(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Every sale is in the books";
  if (isUnread(f.refusedSales)) return unknownCheck("sales", title, f.refusedSales, [LINK.unbooked]);
  if (f.refusedSales.count === 0) return { key: "sales", title, level: "ok", summary: "Every completed sale has reached the ledger.", steps: [], links: [LINK.unbooked] };
  return {
    key: "sales",
    title,
    level: "critical",
    summary: `${f.refusedSales.count} sale${f.refusedSales.count === 1 ? " is" : "s are"} not in the ledger (${money(f.refusedSales.totalCents)}): revenue, tax and cost of goods are all missing for ${f.refusedSales.count === 1 ? "it" : "them"}.`,
    steps: [
      "Open Sales not in the books. Each row shows why it is not there.",
      "Fix the cause (usually a lot with no cost or an unknown category) on the lot.",
      "Press Re-post (one order, or the oldest batch). Re-posted sales leave the list.",
    ],
    links: [LINK.unbooked],
  };
}

function checkManifests(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Every accepted delivery has a vendor bill";
  if (isUnread(f.unbilledManifests)) return unknownCheck("manifests", title, f.unbilledManifests, [LINK.purchases]);
  if (f.unbilledManifests.count === 0) return { key: "manifests", title, level: "ok", summary: "Every delivery accepted since the cut-over has its bill (draft or posted).", steps: [], links: [LINK.purchases] };
  return {
    key: "manifests",
    title,
    level: "warning",
    summary: `${f.unbilledManifests.count} accepted deliver${f.unbilledManifests.count === 1 ? "y has" : "ies have"} no bill${f.unbilledManifests.examples.length ? ` (${f.unbilledManifests.examples.join(", ")}${f.unbilledManifests.count > f.unbilledManifests.examples.length ? ", …" : ""})` : ""}.`,
    steps: [
      "Open Purchases → Bills to fix. Each row shows why the bill was refused.",
      "Fix the cost or category on that manifest's lots (Receiving), or mark it No bill due if it is a sample/transfer.",
      "Press Retry bill. The bill appears on Waiting to Post; approve it there.",
    ],
    links: [LINK.purchases, LINK.receiving],
  };
}

function checkIntercompany(f: BooksHealthFacts): BooksHealthCheck {
  const title = "ATM transfers recorded on both sets of books";
  if (isUnread(f.intercompanyOpen)) return unknownCheck("intercompany", title, f.intercompanyOpen, [LINK.intercompany]);
  if (f.intercompanyOpen.count === 0) return { key: "intercompany", title, level: "ok", summary: "Every transfer out of the ATM account has its entry.", steps: [], links: [LINK.intercompany] };
  return {
    key: "intercompany",
    title,
    level: "warning",
    summary: `${f.intercompanyOpen.count} transfer${f.intercompanyOpen.count === 1 ? "" : "s"} out of the ATM account ${f.intercompanyOpen.count === 1 ? "has" : "have"} no entry yet${f.intercompanyOpen.oldest ? ` (oldest ${f.intercompanyOpen.oldest})` : ""}.`,
    steps: [
      "Open Intercompany transfers. \"To the store\" and \"To you\" list each transfer with what it records.",
      "Press Draft on each. It writes the drafts (both sets of books for a store transfer).",
      "Approve them on Waiting to Post, then Auto-match on Bank & Reconcile.",
    ],
    links: [LINK.intercompany, LINK.drafts],
  };
}

function checkTaxRates(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Tax rates match the law";
  if (isUnread(f.taxRates)) return unknownCheck("tax_rates", title, f.taxRates, [LINK.taxSettings]);
  if (f.taxRates.level === "ok") return { key: "tax_rates", title, level: "ok", summary: "Excise, sales and B&O rates match RCW / WA DOR for today.", steps: [], links: [LINK.taxSettings] };
  return {
    key: "tax_rates",
    title,
    level: f.taxRates.level,
    summary: f.taxRates.problems[0] ?? "A tax rate needs attention.",
    details: f.taxRates.problems.slice(1),
    steps: [
      "Open Settings → Tax. The rate check at the top shows each rate, the law's rate and the source.",
      "Follow the steps under the rate that is not green (change it only on the date it says).",
      "Reload: this check turns green when the stored rate matches the law for today.",
    ],
    links: [LINK.taxSettings, LINK.waTaxes, LINK.regulatory],
    ...(f.taxRates.waitUntil && f.taxRates.waitUntil > f.todayIso ? { waitUntil: f.taxRates.waitUntil } : {}),
  };
}

function checkCutover(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Sage cut-over finished";
  if (isUnread(f.cutover)) return unknownCheck("cutover", title, f.cutover, [LINK.checklist]);
  if (f.cutover.greenwayOpeningPosted) return { key: "cutover", title, level: "ok", summary: "The Greenway opening balance sheet is posted.", steps: [], links: [LINK.checklist] };
  const due = f.todayIso > f.cutover.parallelEnd;
  return {
    key: "cutover",
    title,
    level: due ? "critical" : "warning",
    summary: due
      ? `Sage's parallel run ended ${f.cutover.parallelEnd} and the opening balances are not posted yet.`
      : `Opening balances are posted after Sage closes (parallel run ends ${f.cutover.parallelEnd}). Not yet posted.`,
    steps: [
      "After Sage's 12/31 close, open Leaving Cultivera and Sage → the Sage cut-over checklist.",
      "Work it top to bottom for each set of books: every row says what to print in Sage (with the menu path) and where it goes here.",
      "Post the worksheet when it balances. This check turns green.",
    ],
    links: [LINK.checklist, LINK.openingInventory],
    ...afterSage(f),
  };
}

// ----------------------------------------------------------- BA-15 checks ----

function checkDrawers(f: BooksHealthFacts): BooksHealthCheck {
  const key = "drawers";
  const title = "Every drawer close is in the books";
  if (isUnread(f.drawers)) return unknownCheck(key, title, f.drawers, [LINK.tillHistory, LINK.tills]);
  const { noEntry, notReconciled } = f.drawers;
  if (noEntry.length + notReconciled.length === 0) {
    return { key, title, level: "ok", summary: "Every drawer since the cut-over is reconciled and has its entry.", steps: [], links: [LINK.tillHistory] };
  }
  const said = [
    noEntry.length ? `${noEntry.length} reconciled drawer${noEntry.length === 1 ? " has" : "s have"} no entry (${shortList(noEntry.map((d) => d.day))})` : "",
    notReconciled.length ? `${notReconciled.length} closed drawer${notReconciled.length === 1 ? " was" : "s were"} never reconciled (${shortList(notReconciled.map((d) => d.day))})` : "",
  ].filter(Boolean);
  return {
    key,
    title,
    level: noEntry.length ? "critical" : "warning",
    summary: `${said.join("; ")}. That day's drawer cash and over/short are missing from the books.`,
    steps: [
      ...(notReconciled.length ? ["Never reconciled: open Registers & Drawers, find the drawer by its date and reconcile it. Its entry is then written by itself."] : []),
      ...(noEntry.length
        ? [
            "No entry: open the drawer with the button below and read the count. If the count is wrong (for example $0), correct it there.",
            "On the same page press Send to the books. If it is refused, the message says what is still wrong.",
          ]
        : []),
      "Open Waiting to Post and approve the new drawer entry.",
    ],
    links: [
      ...noEntry.slice(0, 4).map((d) => ({ label: `Drawer of ${d.day}`, href: `/admin/registers/history/${d.id}` })),
      ...(notReconciled.length ? [LINK.tills] : []),
      LINK.tillHistory,
      LINK.draftsBank,
    ],
  };
}

/** Same tolerance as a till count (ba5). */
export const CASH_TOLERANCE_CENTS = 2_500;

function checkCashOnHand(f: BooksHealthFacts): BooksHealthCheck {
  const key = "cash_on_hand";
  const title = "Cash in the books is cash you have";
  const links = [LINK.depositBags, LINK.drafts, LINK.ledger("greenway", "10100"), LINK.ledger("atm", "10300")];
  if (isUnread(f.cashOnHand)) return unknownCheck(key, title, f.cashOnHand, links);
  const c = f.cashOnHand;
  const said: string[] = [];
  const safeCents = c.safeCountCents + c.unsealedBagCents;
  if (Math.abs(c.vaultCents - safeCents) > CASH_TOLERANCE_CENTS) {
    said.push(`The books say ${money(c.vaultCents)} is in the vault; the last safe count plus unsealed deposit bags is ${money(safeCents)}`);
  }
  // Card-network money for the last few days is between the machine and the bank.
  if (c.atm && Math.abs(c.atm.booksCents - c.atm.machineCents - c.atm.bankCents) > CASH_TOLERANCE_CENTS + c.atm.inTransitCents) {
    said.push(`The books say the ATM business holds ${money(c.atm.booksCents)}; the machine and its bank account hold ${money(c.atm.machineCents + c.atm.bankCents)}`);
  }
  if (c.bagsToSeal > 0) said.push(`${c.bagsToSeal} counted deposit bag${c.bagsToSeal === 1 ? " is" : "s are"} waiting for you to seal${c.oldestBag ? ` (oldest ${c.oldestBag})` : ""}`);
  if (said.length === 0) return { key, title, level: "ok", summary: "The vault and the ATM agree with the last count, the machine and the bank.", steps: [], links: [] };
  const openingPosted = !isUnread(f.cutover) && f.cutover.greenwayOpeningPosted;
  return {
    key,
    title,
    level: openingPosted ? "critical" : "warning",
    summary: `${said.join(". ")}.`,
    steps: [
      "Deposit Bags: seal each counted bag. Sealing takes its cash out of the vault.",
      "Waiting to Post: approve the ATM loads. Each one takes its cash out of the vault and puts it in the ATM.",
      "Bank \u2192 Cash deposits: clear each deposit the bank received.",
      ...(openingPosted ? ["If a difference is left, count the safe and look through the ledger from the last day it agreed."] : ["The opening cash is not in the books until Sage closes, so a difference can remain until then."]),
    ],
    links,
  };
}

function checkVendorRules(f: BooksHealthFacts): BooksHealthCheck {
  const key = "vendor_rules";
  const title = "Repeat vendors file themselves";
  if (isUnread(f.payeesToSetUp)) return unknownCheck(key, title, f.payeesToSetUp, [LINK.vendorRules]);
  const names = f.payeesToSetUp;
  if (names.length === 0) return { key, title, level: "ok", summary: "Every payee charged more than once has a rule.", steps: [], links: [LINK.vendorRules] };
  return {
    key,
    title,
    level: "warning",
    summary: `${names.length} payee${names.length === 1 ? " has" : "s have"} been charged more than once with no rule yet: ${shortList(names)}. Until then you pick the account by hand every time.`,
    steps: [
      "Open Bank → Vendor rules. The vendors waiting for a rule are listed, most frequent first.",
      "Press Set up on one, pick the account, press Test it to see which charges it would catch, then Save this rule.",
      "Open Bank → Bank charges and press File charges. Everything the new rules catch is drafted for you.",
    ],
    links: [LINK.vendorRules, LINK.bankCharges],
  };
}

function checkPayrollSetup(f: BooksHealthFacts): BooksHealthCheck {
  const key = "payroll_setup";
  const title = "Everyone is set up to be paid";
  if (isUnread(f.payrollSetup)) return unknownCheck(key, title, f.payrollSetup, [LINK.payrollSetup, LINK.paySchedule]);
  const p = f.payrollSetup;
  // Checks are a legal way to pay, so missing bank details are said, not failed.
  const bank = p.withoutBank
    ? [`${p.withoutBank} of ${p.activeEmployees} employees have no direct-deposit details. Add them on Banking → Employees, or plan to hand out checks.`]
    : [];
  const wrong = [
    p.scheduleSet ? "" : "no pay schedule is set",
    p.missingPay.length ? `no pay rate for ${shortList(p.missingPay)}` : "",
    p.missingW4.length ? `no W-4 for ${shortList(p.missingW4)}` : "",
  ].filter(Boolean);
  if (wrong.length === 0) {
    return {
      key, title, level: "ok",
      summary: `The pay schedule is set, and all ${p.activeEmployees} active employees have a pay rate and a W-4.`,
      details: bank, steps: [], links: [LINK.payrollSetup, LINK.employeeBank],
    };
  }
  return {
    key,
    title,
    level: "warning",
    summary: `Payroll can't run for everyone yet: ${wrong.join("; ")}.`,
    details: bank,
    steps: [
      ...(p.scheduleSet ? [] : ["Open Pay schedule and set the pay Friday, how often you pay and the days in between."]),
      "Open Payroll Setup (W-4), pick each person named above and fill in what is missing.",
      "Reload this page to confirm it turns green.",
    ],
    links: [...(p.scheduleSet ? [] : [LINK.paySchedule]), LINK.payrollSetup, LINK.employeeBank],
  };
}

function checkPayrollRates(f: BooksHealthFacts): BooksHealthCheck {
  const key = "payroll_rates";
  const title = "Payroll tax rates on file for the next payday";
  if (isUnread(f.payrollRates)) return unknownCheck(key, title, f.payrollRates, [LINK.payrollRates]);
  const { payday, missing, note } = f.payrollRates;
  if (!payday) {
    return {
      key, title, level: "warning",
      summary: "No pay schedule is set, so the next payday isn't known.",
      steps: ["Open Pay schedule and set it.", "Reload this page: it then checks the rates for that payday."],
      links: [LINK.paySchedule],
    };
  }
  if (missing.length === 0) {
    return { key, title, level: "ok", summary: `Every rate the ${payday} payday needs is on file.`, steps: [], links: [LINK.payrollRates] };
  }
  return {
    key,
    title,
    level: daysBetween(f.todayIso, payday) <= PAYDAY_SOON_DAYS ? "critical" : "warning",
    summary: `The ${payday} payday can't be calculated yet. Missing: ${missing.join(", ")}.`,
    details: note ? [note] : undefined,
    steps: [
      ...(note ? ["Run migration 0390 (supabase/migrations/0390_payroll_rate_notices.sql) in the Supabase SQL editor first. The screen can't save a notice without it."] : []),
      "Find the two letters: ESD's tax rate notice (Employer Account Management Services) and L&I's rate notice for risk class 6403 (My L&I).",
      "Open Payroll Rates and type in the numbers exactly as printed.",
      "Reload this page. The pay run works as soon as this is green.",
    ],
    links: [LINK.payrollRates],
  };
}

function checkPayRuns(f: BooksHealthFacts): BooksHealthCheck {
  const key = "pay_run";
  const title = "Every payday has its pay run in the books";
  if (isUnread(f.payRuns)) return unknownCheck(key, title, f.payRuns, [LINK.payRun]);
  const { missing, nextPayday } = f.payRuns;
  if (missing.length === 0) {
    return { key, title, level: "ok", summary: `No payday is behind.${nextPayday ? ` The next one is ${nextPayday}.` : ""}`, steps: [], links: [LINK.payRun] };
  }
  const past = missing.some((d) => d < f.todayIso);
  return {
    key,
    title,
    level: past ? "critical" : "warning",
    summary: `No pay run in the books for ${shortList(missing)}. Wages, payroll taxes and what you owe the IRS and the state are all missing for ${missing.length === 1 ? "it" : "them"}.`,
    steps: [
      "Open Pay Run and pick the pay period paid on the oldest payday named above. It calculates by itself.",
      "Read each person's pay, then press Post this payroll to the books.",
      "Open Compare with Sage and clear every red cell (during the three months both systems run).",
      "Open Waiting to Post and approve the payroll entry.",
    ],
    links: [LINK.payRun, LINK.payCompare, LINK.drafts],
  };
}

function checkPayrollPayments(f: BooksHealthFacts): BooksHealthCheck {
  const key = "payroll_payments";
  const title = "Payroll taxes and paychecks paid on time";
  if (isUnread(f.payrollPayments)) return unknownCheck(key, title, f.payrollPayments, [LINK.payrollPayments]);
  const { late, due } = f.payrollPayments;
  if (late.length + due.length === 0) return { key, title, level: "ok", summary: "Nothing is late and nothing is due.", steps: [], links: [LINK.payrollPayments] };
  const line = (p: PaymentDue) => `${p.label}, ${p.forWhat}: ${money(p.cents)}, due ${p.dueDate}. ${p.how}`;
  const all = [...late, ...due];
  return {
    key,
    title,
    level: late.length ? "critical" : "warning",
    summary: `${late.length ? `${late.length} late` : ""}${late.length && due.length ? " and " : ""}${due.length ? `${due.length} due` : ""}. The first is ${all[0].label} for ${all[0].forWhat} (${money(all[0].cents)}, due ${all[0].dueDate}).`,
    details: [...late.slice(0, 6).map((p) => `LATE: ${line(p)}`), ...due.slice(0, 6).map(line)],
    steps: [
      "Pay the ones listed above at the agency's site, oldest first. If you already paid, go straight to step 2.",
      "When the money leaves the bank, open Payroll Payments, find that bank line and say what it paid. Keep the confirmation number.",
      "Open Waiting to Post and approve the payment entry.",
    ],
    links: [LINK.payrollPayments, LINK.drafts],
  };
}

/**
 * GW-108. The months to look for: every payment due since the books began, so
 * the month before the first one counts too (its tax was paid from this bank).
 */
export function taxPaymentsMissing(input: {
  todayIso: string;
  booksStart: string;
  /** Source refs of the payment entries in the books, drafts included. */
  refs: readonly string[];
  liqDue: (month: string) => string;
  dorDue: (month: string) => string;
}): TaxPaymentMissing[] {
  const have = (prefix: string, month: string) => input.refs.some((r) => r === `${prefix}:${month}` || r.startsWith(`${prefix}:${month}:`));
  const out: TaxPaymentMissing[] = [];
  let [y, m] = [Number(input.booksStart.slice(0, 4)), Number(input.booksStart.slice(5, 7)) - 1];
  if (m === 0) [y, m] = [y - 1, 12];
  for (;;) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    if (month >= input.todayIso.slice(0, 7)) return out;
    for (const [form, prefix, dueDate] of [["LIQ-1295", "excise-remit", input.liqDue(month)], ["DOR return", "dor-remit", input.dorDue(month)]] as const) {
      if (dueDate >= input.booksStart && daysBetween(dueDate, input.todayIso) > TAX_PAYMENT_GRACE_DAYS && !have(prefix, month)) out.push({ form, month, dueDate });
    }
    [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  }
}

function checkSalesTaxPayments(f: BooksHealthFacts): BooksHealthCheck {
  const key = "sales_tax_payments";
  const title = "Excise and sales tax payments are in the books";
  const links = [LINK.excise, LINK.waTaxes, LINK.drafts];
  if (isUnread(f.salesTaxPayments)) return unknownCheck(key, title, f.salesTaxPayments, links);
  const missing = f.salesTaxPayments;
  if (missing.length === 0) return { key, title, level: "ok", summary: "Every excise and sales tax payment that was due has its entry.", steps: [], links };
  return {
    key,
    title,
    level: "warning",
    summary: `${missing.length} tax payment${missing.length === 1 ? " has" : "s have"} no entry: ${shortList(missing.map((x) => `${x.form} ${x.month}`))}. Until each is entered, the books say you still owe that tax.`,
    details: missing.slice(0, 6).map((x) => `${x.form} for ${x.month}, due ${x.dueDate}.`),
    steps: [
      "If one of these was never paid, pay it first at the agency.",
      "LIQ-1295: open that month's return, set it to paid with the amount, the date and the check or confirmation number, and save. Saving drafts the entry.",
      "DOR return: open WA taxes, pick the month, draft the B&O tax, then record the payment with its confirmation number.",
      "Open Waiting to Post and approve the drafts.",
    ],
    links,
  };
}

function checkMonthClose(f: BooksHealthFacts): BooksHealthCheck {
  const key = "month_close";
  const title = "Finished months are closed";
  if (isUnread(f.openMonths)) return unknownCheck(key, title, f.openMonths, [LINK.periods]);
  const open = f.openMonths;
  if (open.length === 0) return { key, title, level: "ok", summary: `Every month that ended more than ${CLOSE_AFTER_DAYS} days ago is closed.`, steps: [], links: [LINK.periods] };
  const drafts = open.reduce((n, m) => n + m.drafts, 0);
  return {
    key,
    title,
    level: "warning",
    summary: `${open.length} month${open.length === 1 ? " is" : "s are"} still open: ${shortList(open.map((m) => `${m.books} ${m.month}`))}. While a month is open its numbers can still change.`,
    details: drafts ? [`${drafts} draft${drafts === 1 ? " is" : "s are"} dated in these months. A month can't close until each one is approved or discarded.`] : undefined,
    steps: [
      "Do this last: get every check above it in the walk-through green first, because a closed month refuses new entries.",
      "Open Periods & Reversals, pick the year, and close the oldest month first, for each set of books.",
      "Closed one too early? Reopen on the same screen asks for a reason and opens it again.",
    ],
    links: [LINK.periods, LINK.drafts],
  };
}

const RANK: Record<HealthLevel, number> = { critical: 3, warning: 2, unknown: 1, ok: 0 };

export function buildBooksHealth(f: BooksHealthFacts): BooksHealthReport {
  const checks = [
    checkTrialBalance(f),
    checkChartSetup(f),
    checkDrafts(f),
    checkInTransit(f),
    checkStaffTabs(f),
    checkCcrs(f),
    checkReversed(f),
    checkUnclassified(f),
    checkNegativeInventory(f),
    checkBooksVsShelf(f),
    checkBank(f),
    checkReconciled(f),
    checkSales(f),
    checkRefunds(f),
    checkCorrections(f),
    checkAccessoryBills(f),
    checkManifests(f),
    checkIntercompany(f),
    checkTaxRates(f),
    checkCutover(f),
    checkDrawers(f),
    checkCashOnHand(f),
    checkVendorRules(f),
    checkPayrollSetup(f),
    checkPayrollRates(f),
    checkPayRuns(f),
    checkPayrollPayments(f),
    checkSalesTaxPayments(f),
    checkMonthClose(f),
  ];
  // Worst first, keeping the order above within a level.
  const sorted = checks.map((c, i) => ({ c, i })).sort((a, b) => RANK[b.c.level] - RANK[a.c.level] || a.i - b.i).map((x) => x.c);
  const count = (l: HealthLevel) => checks.filter((c) => c.level === l).length;
  const overall = sorted[0]?.level ?? "ok";
  return {
    overall,
    checks: sorted,
    criticalCount: count("critical"),
    warningCount: count("warning"),
    unknownCount: count("unknown"),
    okCount: count("ok"),
  };
}

// ------------------------------------------------------- the walk-through ----

/**
 * THE ORDER TO WORK IN (BA-15). Owner: "please move on to the discard button
 * and the guided walk through." The checks above are sorted by how bad they
 * are; this puts the same checks in the order the work depends on. A draft has
 * to exist before it can be approved, and has to be approved before the bank
 * can match it, and all of it has to be done before a month is closed.
 */
export const WALKTHROUGH: readonly { title: string; why: string; keys: readonly string[] }[] = [
  { title: "Foundations", why: "If these are off, everything built on them is off.", keys: ["tb_balanced", "chart_setup", "tax_rates"] },
  { title: "Get everything in", why: "Each of these writes drafts, so do them before approving.", keys: ["sales", "refunds", "inventory_corrections", "accessory_bills", "drawers", "manifests", "unclassified", "intercompany", "staff_tabs", "ccrs_reported", "reversed_open", "sales_tax_payments"] },
  { title: "Approve", why: "A draft counts in no report until you approve it.", keys: ["drafts", "in_transit"] },
  { title: "Match the bank", why: "A bank line only matches an entry that is approved.", keys: ["vendor_rules", "bank_unmatched", "bank_reconciled"] },
  { title: "Payroll", why: "Rates first, then the pay run, then paying the taxes it created.", keys: ["payroll_setup", "payroll_rates", "pay_run", "payroll_payments"] },
  { title: "Opening balances", why: "Needs Sage's final numbers, and the entries above to be in.", keys: ["cutover", "cash_on_hand", "negative_inventory", "books_vs_shelf"] },
  { title: "Close the month", why: "Last, because a closed month refuses new entries.", keys: ["month_close"] },
];

export type WalkState = "done" | "now" | "todo" | "later" | "unknown";
export type WalkStep = { key: string; title: string; state: WalkState; waitUntil: string | null };
export type Walkthrough = {
  /** The one thing to do next. Null when nothing can be done today. */
  now: BooksHealthCheck | null;
  phases: { title: string; why: string; steps: WalkStep[] }[];
  done: number;
  total: number;
};

export function buildWalkthrough(report: BooksHealthReport, todayIso: string): Walkthrough {
  const by = new Map(report.checks.map((c) => [c.key, c]));
  let now: BooksHealthCheck | null = null;
  const phases = WALKTHROUGH.map((p) => ({
    title: p.title,
    why: p.why,
    steps: p.keys.flatMap((k): WalkStep[] => {
      const c = by.get(k);
      if (!c) return [];
      const step = (state: WalkState): WalkStep[] => [{ key: k, title: c.title, state, waitUntil: state === "later" ? c.waitUntil ?? null : null }];
      if (c.level === "ok") return step("done");
      if (c.level === "unknown") return step("unknown");
      if (c.waitUntil && c.waitUntil > todayIso) return step("later");
      if (now) return step("todo");
      now = c;
      return step("now");
    }),
  }));
  return { now, phases, done: report.okCount, total: report.checks.length };
}
