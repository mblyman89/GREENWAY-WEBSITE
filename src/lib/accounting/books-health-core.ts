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

export type BooksHealthFacts = {
  todayIso: string;
  /** gl_trial_balance rows (posted, all time). */
  trialBalance: TbRow[] | Unread;
  /** Asset accounts in the chart, with their contra flag (for the setup check). */
  chartFlags: { code: string; name: string; type: string; isContra: boolean; normalBalance: string }[] | Unread;
  drafts: { kind: string; count: number; oldest: string }[] | Unread;
  /** Bank-feed lines since the cut-over with no ledger match, by account role. */
  unmatchedBank: { role: string; count: number; oldest: string | null }[] | Unread;
  refusedSales: { count: number; totalCents: number } | Unread;
  unbilledManifests: { count: number; examples: string[] } | Unread;
  /** ATM transfers out of the ATM account with no entry (draft or posted) yet. */
  intercompanyOpen: { count: number; oldest: string | null } | Unread;
  /** Shelf value (opening-inventory preview total) vs inventory accounts. */
  shelf: { shelfCents: number; openingPosted: boolean } | Unread;
  taxRates: { level: "ok" | "warning" | "critical"; problems: string[] } | Unread;
  cutover: { cutoverDate: string; parallelEnd: string; greenwayOpeningPosted: boolean } | Unread;
};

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

const LINK = {
  drafts: { label: "Waiting to Post", href: "/admin/books/drafts" },
  draftsPurchase: { label: "Waiting to Post → purchases", href: "/admin/books/drafts?kind=purchase" },
  draftsBank: { label: "Waiting to Post → bank", href: "/admin/books/drafts?kind=bank" },
  bank: { label: "Bank & Reconcile", href: "/admin/books/bank" },
  bankDeposits: { label: "Bank → Cash deposits", href: "/admin/books/bank?tab=deposits" },
  bankCharges: { label: "Bank → Bank charges", href: "/admin/books/bank?tab=charges" },
  tb: { label: "Trial Balance", href: "/admin/books/trial-balance" },
  ledger: (entity: string, code: string) => ({
    label: `General Ledger ${code}`,
    href: `/admin/books/ledger?entity=${entity}&account=${code}`,
  }),
  accounts: { label: "Chart of Accounts", href: "/admin/books/accounts" },
  purchases: { label: "Purchases → Bills to fix", href: "/admin/books/purchases" },
  receiving: { label: "Receiving", href: "/admin/inventory/intake" },
  unbooked: { label: "Sales not in the books", href: "/admin/books/unbooked-sales" },
  intercompany: { label: "Intercompany transfers", href: "/admin/books/intercompany" },
  openingInventory: { label: "Opening inventory", href: "/admin/books/conversion#opening-inventory" },
  checklist: { label: "Sage cut-over checklist", href: "/admin/books/conversion#sage-checklist" },
  taxSettings: { label: "Settings → Tax", href: "/admin/settings/tax" },
  waTaxes: { label: "WA taxes", href: "/admin/books/wa-taxes" },
  regulatory: { label: "Regulatory Watch", href: "/admin/compliance/regulatory" },
} as const;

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
      "Press Approve & post (up to 200 per press). If one is wrong, press Reject and say why; the screen that made it can make it again.",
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

function checkSales(f: BooksHealthFacts): BooksHealthCheck {
  const title = "Every sale is in the books";
  if (isUnread(f.refusedSales)) return unknownCheck("sales", title, f.refusedSales, [LINK.unbooked]);
  if (f.refusedSales.count === 0) return { key: "sales", title, level: "ok", summary: "No sale was refused by the ledger.", steps: [], links: [LINK.unbooked] };
  return {
    key: "sales",
    title,
    level: "critical",
    summary: `${f.refusedSales.count} sale${f.refusedSales.count === 1 ? " was" : "s were"} refused by the ledger (${money(f.refusedSales.totalCents)}): revenue, tax and cost of goods are all missing for ${f.refusedSales.count === 1 ? "it" : "them"}.`,
    steps: [
      "Open Sales not in the books. Each row shows why it was refused.",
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
  };
}

const RANK: Record<HealthLevel, number> = { critical: 3, warning: 2, unknown: 1, ok: 0 };

export function buildBooksHealth(f: BooksHealthFacts): BooksHealthReport {
  const checks = [
    checkTrialBalance(f),
    checkChartSetup(f),
    checkDrafts(f),
    checkInTransit(f),
    checkUnclassified(f),
    checkNegativeInventory(f),
    checkBooksVsShelf(f),
    checkBank(f),
    checkSales(f),
    checkManifests(f),
    checkIntercompany(f),
    checkTaxRates(f),
    checkCutover(f),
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
