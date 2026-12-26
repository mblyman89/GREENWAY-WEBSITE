/**
 * src/lib/accounting/reports/history-core.ts   (PR-8 — bible 16 §16.6)
 *
 * THE LAST FOUR REPORTS BEFORE PAYROLL, rebuilt from posted ledger lines:
 *
 *   Purchase History  every bill (credit to Accounts Payable 30000) and every
 *                     purchase paid straight from the bank feed, in the period
 *   Vendor Ledger     per vendor: balance at the start, each bill and payment,
 *                     a running balance, and the balance at the end
 *   Payment History   every dollar that left a bank, cash or card account to
 *                     pay someone, with HOW (check #, ACH, card) and whether
 *                     the bank has shown it yet (cleared / waiting)
 *   Journal           every posted entry in number order, each one balanced
 *
 * Every report states its tie-out. Pure. Integer cents. Read-only.
 */

import { CHECK_REF_PREFIX, checkFromMemo } from "@/lib/accounting/vendor-check-core";
import { AP_ACCOUNT, classifyApLine, type ApLine } from "./ap-core";
import { centsToCsv } from "./pl-columns-core";

export type HistLine = {
  journal_date: string;
  journal_no: number;
  journal_status: string;
  source_kind: string | null;
  source_ref: string | null;
  memo: string | null;
  description: string | null;
  account_code: string;
  account_name: string;
  debit_cents: number;
  credit_cents: number;
};

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Group lines into journals, in journal-number order. */
export type Journal = {
  no: number;
  date: string;
  status: string;
  kind: string;
  ref: string;
  memo: string;
  lines: HistLine[];
  debitCents: number;
  creditCents: number;
};

export function groupJournals(lines: readonly HistLine[]): Journal[] {
  const map = new Map<number, Journal>();
  for (const l of lines) {
    let j = map.get(l.journal_no);
    if (!j) {
      j = { no: l.journal_no, date: l.journal_date, status: l.journal_status, kind: l.source_kind ?? "manual", ref: l.source_ref ?? "", memo: l.memo ?? "", lines: [], debitCents: 0, creditCents: 0 };
      map.set(l.journal_no, j);
    }
    if (!j.memo && l.memo) j.memo = l.memo;
    j.lines.push(l);
    j.debitCents += Math.trunc(l.debit_cents);
    j.creditCents += Math.trunc(l.credit_cents);
  }
  const out = [...map.values()].sort((a, b) => a.no - b.no);
  // Debits first, then credits; each side by account code (the way an accountant writes it).
  for (const j of out) j.lines.sort((a, b) => (b.debit_cents > 0 ? 1 : 0) - (a.debit_cents > 0 ? 1 : 0) || a.account_code.localeCompare(b.account_code));
  return out;
}

// ---------------------------------------------------------------------------
// PURCHASE HISTORY
// ---------------------------------------------------------------------------

export const DISCOUNT_ACCOUNT = "60900";
const CASH_LIKE = (code: string) => code.startsWith("10");
export const CARD_ACCOUNT = "33000";
const OVER_SHORT = "50920";

export type PurchaseKind = "bill" | "freight" | "direct" | "other";
export type PurchaseRow = {
  journalNo: number;
  date: string;
  kind: PurchaseKind;
  vendor: string;
  ref: string;
  /** What was bought (inventory categories from the receipt, or the expense account). */
  what: string[];
  /** Before any discount. */
  grossCents: number;
  discountCents: number;
  /** What the purchase cost: owed on the bill, or paid straight from the bank / card. */
  amountCents: number;
  /** For direct purchases: the account it was paid from. */
  paidFrom: string | null;
};

export type PurchaseHistory = {
  rows: PurchaseRow[];
  totals: { billCount: number; billedCents: number; directCount: number; directCents: number; discountCents: number; amountCents: number };
  byVendor: { vendor: string; count: number; amountCents: number }[];
  /** New charges on Accounts Payable in the period, straight from the ledger (all credits, net of credit memos on bills). */
  apCreditsCents: number;
  ties: boolean;
};

const BANK_FEED_MEMO = /^Bank feed:\s*(.+)$/;
const shortName = (n: string) => n.replace(/^Inventory\s+—\s+/, "").trim();

export function buildPurchaseHistory(lines: readonly HistLine[], from: string, to: string): PurchaseHistory {
  const inPeriod = lines.filter((l) => l.journal_date >= from && l.journal_date <= to);
  const journals = groupJournals(inPeriod);
  // "<manifest no>#receipt" journals (receipt-service.ts) say which inventory the bill's goods went into.
  const receiptWhat = new Map<string, string[]>();
  for (const j of journals) {
    const m = /^(.+)#receipt$/.exec(j.ref);
    if (!m) continue;
    const cats = j.lines.filter((l) => l.debit_cents > 0 && l.account_code !== "20800").map((l) => shortName(l.account_name));
    receiptWhat.set(m[1], [...new Set(cats)]);
  }

  const rows: PurchaseRow[] = [];
  let apNew = 0;
  for (const j of journals) {
    const apCr = j.lines.filter((l) => l.account_code === AP_ACCOUNT).reduce((s, l) => s + Math.trunc(l.credit_cents), 0);
    const apDr = j.lines.filter((l) => l.account_code === AP_ACCOUNT).reduce((s, l) => s + Math.trunc(l.debit_cents), 0);
    // Every credit to Accounts Payable is a new charge, except the AP debits inside a bill (a credit memo on that bill).
    apNew += apCr - (apCr > 0 && apCr >= apDr ? apDr : 0);
    if (apCr > 0 && apCr >= apDr) {
      const apLine = j.lines.find((l) => l.account_code === AP_ACCOUNT && l.credit_cents > 0)!;
      const c = classifyApLine(apLine as ApLine);
      const kind: PurchaseKind = c.kind === "bill" ? "bill" : c.kind === "freight" ? "freight" : "other";
      const gross = j.lines.filter((l) => l.account_code !== AP_ACCOUNT).reduce((s, l) => s + Math.trunc(l.debit_cents), 0);
      const disc = j.lines.filter((l) => l.account_code === DISCOUNT_ACCOUNT).reduce((s, l) => s + Math.trunc(l.credit_cents) - Math.trunc(l.debit_cents), 0);
      const fromReceipt = kind === "bill" ? receiptWhat.get(c.ref) : undefined; // freight is freight, not the goods
      const what = fromReceipt && fromReceipt.length ? fromReceipt : [...new Set(j.lines.filter((l) => l.debit_cents > 0 && l.account_code !== AP_ACCOUNT).map((l) => shortName(l.account_name)))];
      rows.push({
        journalNo: j.no,
        date: j.date,
        kind,
        vendor: c.vendor ?? (kind === "other" ? "Other bill" : "Unknown vendor"),
        ref: c.ref || j.ref,
        what,
        grossCents: gross,
        discountCents: disc,
        amountCents: apCr - apDr,
        paidFrom: null,
      });
      continue;
    }
    const feed = BANK_FEED_MEMO.exec(j.memo.trim());
    if (feed) {
      const paid = j.lines.filter((l) => (CASH_LIKE(l.account_code) || l.account_code === CARD_ACCOUNT) && l.credit_cents > 0);
      const amount = paid.reduce((s, l) => s + Math.trunc(l.credit_cents), 0) - j.lines.filter((l) => (CASH_LIKE(l.account_code) || l.account_code === CARD_ACCOUNT) && l.debit_cents > 0).reduce((s, l) => s + Math.trunc(l.debit_cents), 0);
      if (amount === 0) continue;
      const exp = j.lines.filter((l) => l.debit_cents > 0 && !CASH_LIKE(l.account_code) && l.account_code !== CARD_ACCOUNT);
      rows.push({
        journalNo: j.no,
        date: j.date,
        kind: "direct",
        vendor: feed[1].trim(),
        ref: "",
        what: [...new Set(exp.map((l) => l.account_name))],
        grossCents: amount,
        discountCents: 0,
        amountCents: amount,
        paidFrom: paid[0]?.account_name ?? null,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.journalNo - b.journalNo);

  const bills = rows.filter((r) => r.kind !== "direct");
  const direct = rows.filter((r) => r.kind === "direct");
  const vmap = new Map<string, { vendor: string; count: number; amountCents: number }>();
  for (const r of rows) {
    const v = vmap.get(r.vendor) ?? { vendor: r.vendor, count: 0, amountCents: 0 };
    v.count += 1;
    v.amountCents += r.amountCents;
    vmap.set(r.vendor, v);
  }
  const billed = bills.reduce((s, r) => s + r.amountCents, 0);
  return {
    rows,
    totals: {
      billCount: bills.length,
      billedCents: billed,
      directCount: direct.length,
      directCents: direct.reduce((s, r) => s + r.amountCents, 0),
      discountCents: rows.reduce((s, r) => s + r.discountCents, 0),
      amountCents: rows.reduce((s, r) => s + r.amountCents, 0),
    },
    byVendor: [...vmap.values()].sort((a, b) => b.amountCents - a.amountCents || a.vendor.localeCompare(b.vendor)),
    apCreditsCents: apNew,
    // Every new charge on Accounts Payable in the period is a bill row, to the cent.
    ties: billed === apNew,
  };
}

const KIND_TEXT: Record<PurchaseKind, string> = { bill: "Bill", freight: "Freight bill", direct: "Paid from bank / card", other: "Other bill" };
export const purchaseKindText = (k: PurchaseKind) => KIND_TEXT[k];

export function purchaseHistoryToCsv(p: PurchaseHistory, label: string): string {
  const out = [`Purchase History,${csvCell(label)}`, "Date,Journal,Vendor,Type,Invoice / manifest,What,Before discount,Discount,Amount,Paid from"];
  for (const r of p.rows) {
    out.push([r.date, r.journalNo, csvCell(r.vendor), KIND_TEXT[r.kind], csvCell(r.ref), csvCell(r.what.join("; ")), centsToCsv(r.grossCents), centsToCsv(r.discountCents), centsToCsv(r.amountCents), csvCell(r.paidFrom ?? "")].join(","));
  }
  out.push(["", "", "Total", "", "", "", "", centsToCsv(p.totals.discountCents), centsToCsv(p.totals.amountCents), ""].join(","));
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// VENDOR LEDGER
// ---------------------------------------------------------------------------

export type VendorLedgerEntry = {
  date: string;
  journalNo: number;
  type: "Bill" | "Freight" | "Payment" | "Other";
  ref: string;
  chargeCents: number;
  paymentCents: number;
  balanceCents: number;
};
export type VendorLedgerBlock = { vendor: string; openingCents: number; entries: VendorLedgerEntry[]; chargesCents: number; paymentsCents: number; closingCents: number };
export type VendorLedger = { blocks: VendorLedgerBlock[]; vendors: string[]; totals: { openingCents: number; chargesCents: number; paymentsCents: number; closingCents: number }; apBalanceCents: number; ties: boolean };

export function buildVendorLedger(lines: readonly ApLine[], from: string, to: string): VendorLedger {
  // A payment names its vendor in its memo; anything that names none sits under "Other".
  const vendorOf = new Map<string, string>();
  for (const l of lines) {
    const c = classifyApLine(l);
    if (c.vendor && (c.kind === "bill" || !vendorOf.has(c.key))) vendorOf.set(c.key, c.vendor);
  }
  const blocks = new Map<string, VendorLedgerBlock>();
  let ap = 0;
  const sorted = [...lines].filter((l) => l.journal_date <= to).sort((a, b) => a.journal_date.localeCompare(b.journal_date) || a.journal_no - b.journal_no);
  for (const l of sorted) {
    const owed = Math.trunc(l.credit_cents) - Math.trunc(l.debit_cents);
    if (owed === 0) continue;
    ap += owed;
    const c = classifyApLine(l);
    const vendor = vendorOf.get(c.key) ?? c.vendor ?? "Other (not tied to a vendor bill)";
    let b = blocks.get(vendor);
    if (!b) {
      b = { vendor, openingCents: 0, entries: [], chargesCents: 0, paymentsCents: 0, closingCents: 0 };
      blocks.set(vendor, b);
    }
    if (l.journal_date < from) {
      b.openingCents += owed;
      b.closingCents += owed;
      continue;
    }
    b.closingCents += owed;
    const type: VendorLedgerEntry["type"] = c.kind === "bill" ? (owed > 0 ? "Bill" : "Other") : c.kind === "freight" ? "Freight" : c.kind === "payment" ? "Payment" : "Other";
    b.entries.push({ date: l.journal_date, journalNo: l.journal_no, type, ref: c.ref, chargeCents: owed > 0 ? owed : 0, paymentCents: owed < 0 ? -owed : 0, balanceCents: b.closingCents });
    if (owed > 0) b.chargesCents += owed;
    else b.paymentsCents += -owed;
  }
  const list = [...blocks.values()].filter((b) => b.entries.length > 0 || b.openingCents !== 0).sort((a, b) => a.vendor.localeCompare(b.vendor));
  const sum = (k: "openingCents" | "chargesCents" | "paymentsCents" | "closingCents") => list.reduce((s, b) => s + b[k], 0);
  const totals = { openingCents: sum("openingCents"), chargesCents: sum("chargesCents"), paymentsCents: sum("paymentsCents"), closingCents: sum("closingCents") };
  return { blocks: list, vendors: list.map((b) => b.vendor), totals, apBalanceCents: ap, ties: totals.closingCents === ap };
}

export function vendorLedgerToCsv(v: VendorLedger, label: string): string {
  const out = [`Vendor Ledger,${csvCell(label)}`, "Vendor,Date,Journal,Type,Invoice / manifest,Charge,Payment,Balance"];
  for (const b of v.blocks) {
    out.push([csvCell(b.vendor), "", "", "Balance at start", "", "", "", centsToCsv(b.openingCents)].join(","));
    for (const e of b.entries) out.push([csvCell(b.vendor), e.date, e.journalNo, e.type, csvCell(e.ref), centsToCsv(e.chargeCents), centsToCsv(e.paymentCents), centsToCsv(e.balanceCents)].join(","));
    out.push([csvCell(b.vendor), "", "", "Balance at end", "", centsToCsv(b.chargesCents), centsToCsv(b.paymentsCents), centsToCsv(b.closingCents)].join(","));
  }
  out.push(["Total", "", "", "", "", centsToCsv(v.totals.chargesCents), centsToCsv(v.totals.paymentsCents), centsToCsv(v.totals.closingCents)].join(","));
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// PAYMENT HISTORY (cash disbursements)
// ---------------------------------------------------------------------------

/** Accounts money is paid FROM. */
export const PAY_FROM_ACCOUNTS = ["10100", "10110", "10200", "10300", CARD_ACCOUNT] as const;
export const isPayFrom = (c: string) => (PAY_FROM_ACCOUNTS as readonly string[]).includes(c);

export type PaymentFacts = {
  /** vendor-pay:<id> → how it was paid and the check / confirmation number. */
  refs: Record<string, { method: string; reference: string | null }>;
  /** journal no → the date the bank showed it. */
  cleared: Record<number, string>;
};

export type PaymentStatus = "cleared" | "waiting" | "cash" | "bank_feed";
export type PaymentRow = {
  journalNo: number;
  date: string;
  payee: string;
  whatFor: string;
  method: string;
  fromAccount: string;
  fromCode: string;
  amountCents: number;
  status: PaymentStatus;
  clearedOn: string | null;
};
export type PaymentHistory = {
  rows: PaymentRow[];
  totals: { count: number; amountCents: number; clearedCents: number; waitingCents: number; waitingCount: number; checksWaiting: number };
  byFrom: { code: string; name: string; count: number; amountCents: number }[];
  factsRead: boolean;
};

const PAY_MEMO = /^Vendor payment\s*\(([^)]*)\)\s+—\s+(.+?)\s+(?:manifest|invoice)\s+(.+?)\s*$/;
const METHOD_TEXT: Record<string, string> = { ach: "ACH", check: "Check", wire: "Wire", cash: "Cash", card: "Shop card", other: "Other" };

/** Who a payment went to, read from its memo. Shared with the 1099 report. */
export function payeeFor(j: Journal, debits: HistLine[]): { payee: string; method: string } {
  const memo = j.memo.trim();
  const m = PAY_MEMO.exec(memo);
  if (m) return { payee: m[2].trim(), method: METHOD_TEXT[m[1].trim().toLowerCase()] ?? m[1].trim() };
  const check = checkFromMemo(memo);
  if (check) return { payee: check.vendor, method: `Check #${check.number}` };
  const feed = BANK_FEED_MEMO.exec(memo);
  if (feed) return { payee: feed[1].trim(), method: "Bank feed" };
  if (j.ref.startsWith("card-payment:")) return { payee: "Shop credit card", method: "Bank transfer" };
  return { payee: memo || debits.map((l) => l.account_name).join(", ") || `Journal ${j.no}`, method: "Journal entry" };
}

/** Only the journals that took money out of a pay-from account (keeps the check-number / bank lookups small). */
export function paymentLinesOnly(lines: readonly HistLine[]): HistLine[] {
  const nos = new Set(lines.filter((l) => l.source_kind !== "pos_sale" && isPayFrom(l.account_code) && l.credit_cents > 0).map((l) => l.journal_no));
  return lines.filter((l) => nos.has(l.journal_no));
}

export function buildPaymentHistory(lines: readonly HistLine[], from: string, to: string, facts: PaymentFacts | null): PaymentHistory {
  const journals = groupJournals(lines.filter((l) => l.journal_date >= from && l.journal_date <= to && l.source_kind !== "pos_sale"));
  const rows: PaymentRow[] = [];
  for (const j of journals) {
    for (const out of j.lines.filter((l) => isPayFrom(l.account_code) && l.credit_cents > 0)) {
      // Who got the money: debit lines that are not another cash account and not the drawer's over/short.
      const debits = j.lines.filter((l) => l.debit_cents > 0 && l.account_code !== out.account_code && !CASH_LIKE(l.account_code) && l.account_code !== OVER_SHORT);
      if (debits.length === 0) continue; // a move between our own accounts, not a payment
      const { payee, method: baseMethod } = payeeFor(j, debits);
      const ref = facts?.refs[j.ref];
      let method = baseMethod;
      if (ref) {
        const mt = METHOD_TEXT[ref.method] ?? ref.method;
        method = ref.reference ? (ref.method === "check" ? `Check #${ref.reference.replace(/^#/, "")}` : `${mt} ${ref.reference}`) : mt;
      }
      const clearedOn = facts?.cleared[j.no] ?? null;
      const status: PaymentStatus = clearedOn
        ? "cleared"
        : out.account_code === "10100" || out.account_code === "10110"
          ? "cash"
          : baseMethod === "Bank feed" || j.ref.startsWith("card-payment:") || j.ref.startsWith(CHECK_REF_PREFIX)
            ? "bank_feed"
            : "waiting";
      rows.push({
        journalNo: j.no,
        date: j.date,
        payee,
        whatFor: [...new Set(debits.map((l) => (l.account_code === AP_ACCOUNT ? "Vendor bill" : l.account_name)))].join(", "),
        method,
        fromAccount: out.account_name,
        fromCode: out.account_code,
        amountCents: Math.trunc(out.credit_cents),
        status,
        clearedOn,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.journalNo - b.journalNo);
  const waiting = rows.filter((r) => r.status === "waiting");
  const fmap = new Map<string, { code: string; name: string; count: number; amountCents: number }>();
  for (const r of rows) {
    const f = fmap.get(r.fromCode) ?? { code: r.fromCode, name: r.fromAccount, count: 0, amountCents: 0 };
    f.count += 1;
    f.amountCents += r.amountCents;
    fmap.set(r.fromCode, f);
  }
  return {
    rows,
    totals: {
      count: rows.length,
      amountCents: rows.reduce((s, r) => s + r.amountCents, 0),
      clearedCents: rows.filter((r) => r.status === "cleared" || r.status === "bank_feed").reduce((s, r) => s + r.amountCents, 0),
      waitingCents: waiting.reduce((s, r) => s + r.amountCents, 0),
      waitingCount: waiting.length,
      checksWaiting: waiting.filter((r) => r.method.startsWith("Check")).length,
    },
    byFrom: [...fmap.values()].sort((a, b) => a.code.localeCompare(b.code)),
    factsRead: facts !== null,
  };
}

const STATUS_TEXT: Record<PaymentStatus, string> = { cleared: "Cleared", waiting: "Waiting for the bank", cash: "Cash — no bank", bank_feed: "From the bank feed" };
export const paymentStatusText = (s: PaymentStatus) => STATUS_TEXT[s];

export function paymentHistoryToCsv(p: PaymentHistory, label: string): string {
  const out = [`Payment History,${csvCell(label)}`, "Date,Journal,Paid to,For,How,From account,Amount,Status,Cleared on"];
  for (const r of p.rows) out.push([r.date, r.journalNo, csvCell(r.payee), csvCell(r.whatFor), csvCell(r.method), csvCell(r.fromAccount), centsToCsv(r.amountCents), STATUS_TEXT[r.status], r.clearedOn ?? ""].join(","));
  out.push(["", "", "Total", "", "", "", centsToCsv(p.totals.amountCents), "", ""].join(","));
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// JOURNAL (every entry in number order)
// ---------------------------------------------------------------------------

export const KIND_LABELS: Record<string, string> = {
  pos_sale: "Register sale",
  purchase: "Purchase",
  bank: "Bank & cash",
  manual: "Manual entry",
  opening_balance: "Opening balance",
  payroll: "Payroll",
  accrual: "Accrual",
  depreciation: "Depreciation",
  excise: "Excise",
  inventory: "Inventory",
  intercompany: "Intercompany",
  loan: "Loan",
  atm: "ATM",
  close: "Year-end close",
  reversal: "Reversal",
  crypto: "Crypto",
};
export const kindLabel = (k: string): string => (k.startsWith("!") ? `Everything but ${kindLabel(k.slice(1)).toLowerCase()}s` : KIND_LABELS[k] ?? k.replace(/_/g, " "));

export const JOURNAL_PAGE_SIZE = 100;

export type JournalReport = {
  kinds: { kind: string; label: string; count: number; debitCents: number }[];
  journals: Journal[];
  matched: number;
  page: number;
  pages: number;
  totals: { count: number; debitCents: number; creditCents: number };
  unbalanced: number[];
};

export function buildJournalReport(lines: readonly HistLine[], opts: { from: string; to: string; kind?: string | null; q?: string | null; page?: number; pageSize?: number }): JournalReport {
  const all = groupJournals(lines.filter((l) => l.journal_date >= opts.from && l.journal_date <= opts.to));
  const kmap = new Map<string, { kind: string; label: string; count: number; debitCents: number }>();
  for (const j of all) {
    const k = kmap.get(j.kind) ?? { kind: j.kind, label: kindLabel(j.kind), count: 0, debitCents: 0 };
    k.count += 1;
    k.debitCents += j.debitCents;
    kmap.set(j.kind, k);
  }
  const q = (opts.q ?? "").trim().toLowerCase();
  const filtered = all.filter((j) => {
    // "!pos_sale" = every type except register sales.
    if (opts.kind && (opts.kind.startsWith("!") ? j.kind === opts.kind.slice(1) : j.kind !== opts.kind)) return false;
    if (!q) return true;
    // "#123" is exactly entry 123; a plain number is that entry OR that account code (e.g. 30000).
    if (/^#\d+$/.test(q)) return String(j.no) === q.slice(1);
    if (/^\d+$/.test(q)) return String(j.no) === q || j.lines.some((l) => l.account_code === q);
    return j.memo.toLowerCase().includes(q) || j.ref.toLowerCase().includes(q) || j.lines.some((l) => l.account_code === q || l.account_name.toLowerCase().includes(q));
  });
  const size = opts.pageSize ?? JOURNAL_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const page = Math.min(Math.max(1, Math.trunc(opts.page ?? 1) || 1), pages);
  return {
    kinds: [...kmap.values()].sort((a, b) => b.count - a.count),
    journals: filtered.slice((page - 1) * size, page * size),
    matched: filtered.length,
    page,
    pages,
    totals: { count: filtered.length, debitCents: filtered.reduce((s, j) => s + j.debitCents, 0), creditCents: filtered.reduce((s, j) => s + j.creditCents, 0) },
    unbalanced: all.filter((j) => j.debitCents !== j.creditCents).map((j) => j.no),
  };
}

/** The CSV is every matching entry, not just the page on screen. */
export function journalReportToCsv(lines: readonly HistLine[], opts: { from: string; to: string; kind?: string | null; q?: string | null }, label: string): string {
  const r = buildJournalReport(lines, { ...opts, page: 1, pageSize: Number.MAX_SAFE_INTEGER });
  const out = [`Journal,${csvCell(label)}`, "Journal,Date,Type,Status,Reference,Memo,Account,Account name,Line description,Debit,Credit"];
  for (const j of r.journals) {
    for (const l of j.lines) {
      out.push([j.no, j.date, csvCell(kindLabel(j.kind)), j.status, csvCell(j.ref), csvCell(j.memo), l.account_code, csvCell(l.account_name), csvCell(l.description ?? ""), centsToCsv(l.debit_cents), centsToCsv(l.credit_cents)].join(","));
    }
  }
  out.push(["", "", "", "", "", "Total", "", "", "", centsToCsv(r.totals.debitCents), centsToCsv(r.totals.creditCents)].join(","));
  return out.join("\n");
}
