/**
 * Sage Bridge core (SB3–SB6) — PURE, no I/O. docs/sage-bridge/SAGE-BRIDGE-PLAN.md
 *
 *  SB3  bank coding: direction, rule suggestions, default debit/credit.
 *  SB4  bank exports: Payments Journal (rows with a Sage vendor) + General Journal (the rest).
 *  SB5  TIME.CSV: one ticket per employee per day from closed work punches.
 *  SB6  import doctor: paste a Sage import error -> plain-English cause + fix steps.
 *
 * Sign rule (Plaid): amount_cents > 0 = money OUT of the account, < 0 = money IN.
 */
import { dollars, csvCell, clean } from "@/lib/accounting/sage50-core";
import { mdyy, PAYMENTS_HEADER, GJ_IMPORT_HEADER, RECEIPTS_HEADER, type SageCsvResult } from "@/lib/accounting/sage-exports-core";
import { normalizeMerchant } from "@/lib/accounting/expense-classification-core";

// ---------------------------------------------------------------------------
// SB3 — bank coding
// ---------------------------------------------------------------------------

export type BankDirection = "out" | "in";
export const directionOf = (amountCents: number): BankDirection => (amountCents < 0 ? "in" : "out");

export type BankRule = { merchantKey: string; direction: BankDirection; vendorId: string | null; glAccount: string; memo: string | null };

/** Rule key for a bank line: normalized merchant (falls back to name). */
export function merchantKeyOf(merchantName: string | null | undefined, name: string | null | undefined): string {
  return normalizeMerchant(merchantName || name || "");
}

/** The remembered rule for a line, or null. Suggestions only — the owner confirms. */
export function suggestFor(rules: BankRule[], key: string, direction: BankDirection): BankRule | null {
  if (!key) return null;
  return rules.find((r) => r.merchantKey === key && r.direction === direction) ?? null;
}

/**
 * Debit / credit for a coded line. Money out: DR the chosen account (expense / AP), CR the bank's
 * Sage cash account. Money in: DR the bank, CR the chosen account (e.g. deposit from cash on hand).
 */
export function sidesFor(direction: BankDirection, chosenAccount: string, bankCashAccount: string): { debit: string; credit: string } {
  return direction === "out" ? { debit: chosenAccount, credit: bankCashAccount } : { debit: bankCashAccount, credit: chosenAccount };
}

// ---------------------------------------------------------------------------
// SB4 — bank exports
// ---------------------------------------------------------------------------

export type CodedBankLine = {
  id: string;
  date: string; // YYYY-MM-DD
  amountCents: number; // Plaid sign
  name: string;
  vendorSageId: string | null; // Sage Vendor ID when a vendor is assigned
  debit: string;
  credit: string;
  memo: string;
};

/** Batch id stamped on every exported row, e.g. SB-20261210-1530. */
export function batchId(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `SB-${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}`;
}

/** Split coded lines: vendor money-out -> Payments Journal; everything else -> General Journal. */
export function splitForExport(lines: CodedBankLine[]): { payments: CodedBankLine[]; journal: CodedBankLine[]; skipped: string[] } {
  const payments: CodedBankLine[] = [];
  const journal: CodedBankLine[] = [];
  const skipped: string[] = [];
  for (const l of lines) {
    if (!l.debit || !l.credit || l.amountCents === 0) {
      skipped.push(l.id);
      continue;
    }
    if (l.vendorSageId && l.amountCents > 0) payments.push(l);
    else journal.push(l);
  }
  return { payments, journal, skipped };
}

// ---------------------------------------------------------------------------
// U2 — cash moves as Cash Receipts (the owner's Sage style)
//   Michael records these with Sage's Receipts window, not the General Journal:
//     deposit     cash from the registers (cash on hand) -> bank      DR bank        CR cash on hand
//     transfer    one checking account -> another                   DR receiving   CR sending
//     change      bank -> small bills / coins (cash on hand)        DR cash on hand CR bank
//   A receipt row: Cash Account = the DEBIT side, one distribution crediting the other side.
//   A transfer between two CONNECTED banks shows up twice (out of A, into B). Only the "in"
//   line is exported; its matching "out" line is marked paired and stamped with it.
// ---------------------------------------------------------------------------

export type CashMoveKind = "deposit" | "transfer" | "change";

/** Is this coded line a cash move? Both sides must be cash accounts (a bank's Sage cash account or cash on hand). */
export function cashMoveKind(l: CodedBankLine, cashOnHand: string, bankCash: ReadonlySet<string>): CashMoveKind | null {
  const isCash = (a: string) => !!a && (a === cashOnHand || bankCash.has(a));
  if (!isCash(l.debit) || !isCash(l.credit) || l.debit === l.credit) return null;
  if (l.credit === cashOnHand && bankCash.has(l.debit)) return "deposit";
  if (l.debit === cashOnHand && bankCash.has(l.credit)) return "change";
  return bankCash.has(l.debit) && bankCash.has(l.credit) ? "transfer" : null;
}

export type BankSplit = { payments: CodedBankLine[]; journal: CodedBankLine[]; receipts: CodedBankLine[]; paired: CodedBankLine[]; skipped: string[] };

/**
 * Three-way split. Cash moves -> receipts (when receiptsForCashMoves), vendor money-out -> payments,
 * the rest -> General Journal. Transfer "out" lines with a matching "in" line (same amount, same two
 * accounts, dates within 3 days) -> paired (not exported, so nothing is counted twice).
 */
export function splitBankLines(lines: CodedBankLine[], cashOnHand: string, bankCash: ReadonlySet<string>, receiptsForCashMoves = true, cardAccts: ReadonlySet<string> = new Set()): BankSplit {
  const base = splitForExport(lines);
  const out: BankSplit = { payments: base.payments, journal: [], receipts: [], paired: [], skipped: base.skipped };
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86400000;
  // SP1: a credit-card payment from a connected checking account shows up twice (out of checking, in on
  // the card). Both halves carry DR card / CR bank; keep one, pair the other. It is a liability payment,
  // so it goes to the General Journal, never to Cash Receipts.
  const isCardPay = (l: CodedBankLine) => cardAccts.has(l.debit) && bankCash.has(l.credit);
  const pairable = (l: CodedBankLine) => cashMoveKind(l, cashOnHand, bankCash) === "transfer" || isCardPay(l);
  const ins = base.journal.filter((l) => l.amountCents < 0 && pairable(l));
  const used = new Set<string>();
  for (const l of base.journal) {
    const kind = cardAccts.has(l.debit) || cardAccts.has(l.credit) ? null : cashMoveKind(l, cashOnHand, bankCash);
    if ((kind === "transfer" || isCardPay(l)) && l.amountCents > 0) {
      const twin = ins.find((i) => !used.has(i.id) && -i.amountCents === l.amountCents && i.debit === l.debit && i.credit === l.credit && Math.abs(day(i.date) - day(l.date)) <= 3);
      if (twin) {
        used.add(twin.id);
        out.paired.push(l);
        continue;
      }
    }
    if (kind && receiptsForCashMoves) out.receipts.push(l);
    else out.journal.push(l);
  }
  return out;
}

const MOVE_LABEL: Record<CashMoveKind, { method: string; desc: string }> = {
  deposit: { method: "Cash", desc: "CASH DEPOSIT" },
  transfer: { method: "Transfer", desc: "TRANSFER" },
  change: { method: "Cash", desc: "CHANGE FUND WITHDRAWAL" },
};

/** CASH RECEIPTS.CSV for cash moves. customerId: the Sage customer used for these (e.g. TRANSFER); blank allowed but warned. */
export function buildBankReceiptsCsv(lines: CodedBankLine[], batch: string, cashOnHand: string, bankCash: ReadonlySet<string>, customerId: string): SageCsvResult {
  const out = [RECEIPTS_HEADER];
  const warnings: string[] = [];
  const cust = clean(customerId).slice(0, 20);
  if (!cust) warnings.push("No Customer ID given for cash moves. Create a customer in Sage (e.g. TRANSFER) and type it before downloading.");
  let n = 0;
  for (const l of [...lines].sort((a, b) => a.date.localeCompare(b.date))) {
    const kind = cashMoveKind(l, cashOnHand, bankCash) ?? "transfer";
    n += 1;
    const cents = Math.abs(l.amountCents);
    out.push(
      [
        csvCell(cust),
        csvCell(`${batch.slice(3, 11)}-R${n}`.slice(0, 20)),
        mdyy(l.date),
        MOVE_LABEL[kind].method,
        csvCell(l.debit),
        "",
        1,
        "0.00",
        csvCell(clean(l.memo || MOVE_LABEL[kind].desc).slice(0, 160)),
        csvCell(l.credit),
        "0.00",
        0,
        dollars(-cents),
      ].join(","),
    );
  }
  return { csv: out.join("\n"), fileName: `Sage_BankReceipts_${batch}.csv`, transactionCount: n, rowCount: out.length - 1, warnings };
}

/**
 * Bank PAYMENTS.CSV — a direct (non-invoice) payment: Cash Account = the credit (bank), one
 * distribution debiting the chosen account. Same field order as the owner's own export.
 */
export function buildBankPaymentsCsv(lines: CodedBankLine[], batch: string): SageCsvResult {
  const out = [PAYMENTS_HEADER];
  const warnings: string[] = [];
  for (const l of [...lines].sort((a, b) => a.date.localeCompare(b.date))) {
    const amt = dollars(Math.abs(l.amountCents));
    out.push(
      [
        csvCell(clean(l.vendorSageId ?? "")),
        csvCell(clean(batch).slice(0, 20)),
        mdyy(l.date),
        csvCell(clean(l.memo || l.name).slice(0, 30)),
        csvCell(l.credit),
        amt,
        "Yes",
        1,
        "",
        "0.00",
        csvCell(clean(l.memo || l.name).slice(0, 160)),
        csvCell(l.debit),
        amt,
        "Electronic",
      ].join(","),
    );
  }
  return { csv: out.join("\n"), fileName: `Sage_BankPayments_${batch}.csv`, transactionCount: lines.length, rowCount: out.length - 1, warnings };
}

/** Bank GENERAL.CSV — two balanced rows per line (DR +, CR −). Reference = SB<n> (unique per line). */
export function buildBankJournalCsv(lines: CodedBankLine[], batch: string): SageCsvResult {
  const out = [GJ_IMPORT_HEADER];
  let n = 0;
  for (const l of [...lines].sort((a, b) => a.date.localeCompare(b.date))) {
    n += 1;
    const ref = `${batch.slice(3, 11)}-${n}`.slice(0, 20); // date part + counter, ≤20
    const desc = clean(l.memo || l.name).slice(0, 160);
    const cents = Math.abs(l.amountCents);
    out.push([mdyy(l.date), csvCell(ref), 2, csvCell(l.debit), csvCell(desc), dollars(cents), 0, 0].join(","));
    out.push([mdyy(l.date), csvCell(ref), 2, csvCell(l.credit), csvCell(desc), dollars(-cents), 0, 0].join(","));
  }
  return { csv: out.join("\n"), fileName: `Sage_BankJournal_${batch}.csv`, transactionCount: n, rowCount: out.length - 1, warnings: [] };
}

// ---------------------------------------------------------------------------
// SB5 — TIME.CSV
// ---------------------------------------------------------------------------

export const TIME_HEADER = [
  "Employee/Vendor",
  "Recorded by ID",
  "Ticket Number",
  "Ticket Date",
  "Has been used in Sales/Invoicing",
  "Activity Item ID",
  "Customer/Job/Adm",
  "Pay Level",
  "Has been used in Payroll",
  "Manual/Timed Option", // SH1: Sage's own field name (owner's TIME.CSV export)
  "Duration",
  "Billing Type",
  "Billing Status",
].join(",");

export type WorkPunch = { employeeId: string; day: string; minutes: number }; // day = Pacific YYYY-MM-DD
export type TimeSettings = { activityItemId: string; payLevel: number };

/** UX3: total hours per employee for a pay period (for typing straight into Sage Payroll Entry). */
export function totalHoursByEmployee(punches: WorkPunch[]): { employeeId: string; minutes: number; hours: number; days: number }[] {
  const m = new Map<string, { minutes: number; days: Set<string> }>();
  for (const p of punches) {
    const e = m.get(p.employeeId) ?? { minutes: 0, days: new Set<string>() };
    e.minutes += Math.max(0, Math.round(p.minutes));
    e.days.add(p.day);
    m.set(p.employeeId, e);
  }
  return [...m.entries()].map(([employeeId, e]) => ({ employeeId, minutes: e.minutes, hours: Math.round(e.minutes / 0.6) / 100, days: e.days.size }));
}

export function hhmm(minutes: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** One ticket per employee per day (minutes summed). Employees without a Sage ID are reported, not guessed. */
export function buildTimeTicketsCsv(punches: WorkPunch[], sageIds: Record<string, string>, s: TimeSettings): SageCsvResult {
  const warnings: string[] = [];
  if (!s.activityItemId) warnings.push("Set the Sage Activity Item ID (item class Activity) in Sage Bridge settings first.");
  const byKey = new Map<string, number>();
  const missing = new Set<string>();
  for (const p of punches) {
    if (!sageIds[p.employeeId]) {
      missing.add(p.employeeId);
      continue;
    }
    const k = `${p.employeeId}|${p.day}`;
    byKey.set(k, (byKey.get(k) ?? 0) + Math.max(0, p.minutes));
  }
  if (missing.size) warnings.push(`${missing.size} employee(s) have punches but no Sage Employee ID — add it on the Sage Bridge page.`);
  const out = [TIME_HEADER];
  const level = Math.min(20, Math.max(1, Math.round(s.payLevel || 1)));
  for (const [k, mins] of [...byKey.entries()].sort()) {
    const [emp, day] = k.split("|");
    if (mins <= 0) continue;
    if (mins > 23 * 60 + 59) warnings.push(`${sageIds[emp]} on ${day} has more than 23:59 — capped; check the punches.`);
    const sid = sageIds[emp];
    const ticket = `T${day.replace(/-/g, "").slice(2)}-${clean(sid)}`.slice(0, 20);
    out.push([0, csvCell(clean(sid)), csvCell(ticket), mdyy(day), "FALSE", csvCell(s.activityItemId), 3, level, "FALSE", 1, hhmm(mins), 1, 2].join(","));
  }
  return { csv: out.join("\n"), fileName: "Sage_TimeTickets.csv", transactionCount: out.length - 1, rowCount: out.length - 1, warnings };
}

// ---------------------------------------------------------------------------
// SB6 — import doctor
// ---------------------------------------------------------------------------

export type ImportDiagnosis = { match: string; why: string; fix: string[] };

const DOCTOR: { test: RegExp; d: Omit<ImportDiagnosis, "match"> }[] = [
  {
    test: /(account|g\/l).{0,40}(not found|does not exist|invalid|not valid)|invalid (g\/l )?account/i,
    d: {
      why: "A G/L account in the file is not in your Sage chart of accounts (or is spelled differently, e.g. 50000 vs 50000-GRNWY).",
      fix: [
        "Open Sage Bridge -> Chart of accounts and re-upload CHART.CSV so the back office knows your real accounts.",
        "Fix the mapping (Accounting -> Sage category buckets / settings) to the exact Sage Account ID, or create the account in Sage: Maintain -> Chart of Accounts.",
        "Re-download the file and import again.",
      ],
    },
  },
  {
    test: /(vendor|customer|employee).{0,40}(not found|does not exist|invalid|not valid)|invalid (vendor|customer|employee)/i,
    d: {
      why: "The file names a Vendor/Customer/Employee ID that does not exist in Sage yet. Journals can only point at IDs already in the lists.",
      fix: [
        "Import or create the list record first (lists before journals): Maintain -> Vendors / Customers / Employees.",
        "Make sure the ID in the back office matches Sage exactly (Vendors page -> Sage vendor ID; Sage Bridge -> employee Sage IDs).",
        "Re-import the journal.",
      ],
    },
  },
  {
    test: /(out of balance|not balanced|unbalanced|debits.{0,20}credits)/i,
    d: {
      why: "A General Journal entry's debits do not equal its credits, or rows of one entry were split across different Reference/Date values.",
      fix: [
        "Every entry's rows must share the same Date and Reference and sum to 0.00 (debits +, credits -).",
        "Do not edit the CSV in Excel (it can reformat amounts and dates). Re-download it from the back office instead.",
      ],
    },
  },
  {
    test: /(date).{0,40}(invalid|out of range|not within|period|fiscal)|fiscal year/i,
    d: {
      why: "The date is outside Sage's two open fiscal years, or not in MM/DD/YY format.",
      fix: [
        "Check Sage's open years: Maintain -> Company Information / Tasks -> System -> Change Accounting Period.",
        "If the date is in a closed year, it cannot be imported. If it is past the second open year, close the oldest year first (Year-End Wizard, after a backup).",
        "Keep the date column as M/D/YY (do not let Excel change it).",
      ],
    },
  },
  {
    test: /(duplicate|already exists|already used).{0,40}(reference|invoice|ticket|number)|(reference|invoice|ticket).{0,40}(duplicate|already)/i,
    d: {
      why: "That Reference / Invoice / Ticket number is already in Sage, usually because the file was imported once before.",
      fix: [
        "Check Sage before re-importing. If the first import worked, do NOT import again. The back office stamps exported bank rows so they do not export twice.",
        "If you really need it again, delete the earlier transaction in Sage first, or re-export from the back office (new batch number).",
      ],
    },
  },
  {
    test: /(tax|agency).{0,40}(not found|invalid|does not exist)|sales tax (id|code)/i,
    d: {
      why: "A Sales Tax ID or Agency ID in the file does not exist in Sage. Tax codes and agencies cannot be imported; they must be created by hand.",
      fix: [
        "In Sage: Maintain -> Sales Taxes -> Sales Tax Agencies: create WA_LCB01 (excise), WA_DOR01 (state), WA_DOR02 (local) exactly.",
        "Then Maintain -> Sales Taxes -> Sales Tax Codes, and make the IDs match Sage Bridge -> Settings.",
      ],
    },
  },
  {
    test: /(field|column).{0,40}(too long|length|exceed)|exceeds.{0,20}(characters|length)/i,
    d: {
      why: "A text field is longer than Sage allows (Reference ≤ 20, G/L ≤ 15, Description ≤ 160, IDs ≤ 20).",
      fix: ["Shorten the value at its source (vendor ID, account ID or memo) in the back office, then re-download."],
    },
  },
  {
    test: /(template|field order|number of fields|unexpected|cannot read|format)/i,
    d: {
      why: "The import template's field list/order in Sage does not match the file's columns, or the file was changed in Excel.",
      fix: [
        "In Sage: File -> Select Import/Export -> pick the journal -> Import -> Fields tab: tick Show exactly the columns in the file's header row, in that order. Options tab: tick 'First Row Contains Headings'.",
        "Save the template under a clear name (e.g. GW Bank GJ) and reuse it.",
        "Open the CSV in Notepad, not Excel, if you need to look at it.",
      ],
    },
  },
  {
    test: /(activity item|pay level|time ticket|recorded by)/i,
    d: {
      why: "Time tickets need an Activity item (item class Activity), an employee ID that exists, and a Pay Level 1–20 that matches the employee's pay setup.",
      fix: [
        "Sage: Maintain -> Inventory Items -> create e.g. HOURS with Item Class 'Activity item'. Put that ID in Sage Bridge -> Settings.",
        "Sage: Maintain -> Employees -> Pay Info: the Pay Level number used in Settings must be an hourly rate there.",
        "Time & Billing import needs Premium (Quantum includes it).",
      ],
    },
  },
];

/** Diagnose a pasted Sage import error. Returns [] when nothing known matches (then ask the assistant). */
export function diagnoseImportError(text: string): ImportDiagnosis[] {
  const t = String(text ?? "");
  if (!t.trim()) return [];
  return DOCTOR.filter((x) => x.test.test(t)).map((x) => ({ match: (t.match(x.test)?.[0] ?? "").slice(0, 80), ...x.d }));
}

// ---------------------------------------------------------------------------
// Self-tests
// ---------------------------------------------------------------------------

export function __runSageBridgeCoreTests(): number {
  let n = 0;
  const ok = (c: unknown, m: string) => {
    if (!c) throw new Error(`sage-bridge-core: ${m}`);
    n += 1;
  };
  ok(directionOf(1999) === "out" && directionOf(-500) === "in", "plaid sign -> direction");
  const rules: BankRule[] = [{ merchantKey: merchantKeyOf("Lowe's", "x"), direction: "out", vendorId: "v1", glAccount: "70000", memo: null }];
  ok(suggestFor(rules, merchantKeyOf("LOWE'S", ""), "out")?.glAccount === "70000", "rule suggests by normalized merchant");
  ok(suggestFor(rules, merchantKeyOf("Lowe's", ""), "in") === null, "direction matters");
  ok(suggestFor(rules, "", "out") === null, "empty key never matches");
  ok(sidesFor("out", "70000", "10005-GRNWY").credit === "10005-GRNWY", "money out credits the bank");
  {
    // SP1: card payment from checking + the same payment seen on the card = one GJ line, not a receipt.
    const base = { name: "CITI", vendorSageId: null, memo: "" };
    const cardSplit = splitBankLines([
      { ...base, id: "c1", date: "2026-03-01", amountCents: 50000, debit: "37009-GRNWY", credit: "10005-GRNWY" },
      { ...base, id: "c2", date: "2026-03-02", amountCents: -50000, debit: "37009-GRNWY", credit: "10005-GRNWY" },
      { ...base, id: "c3", date: "2026-03-03", amountCents: 1200, debit: "70001-GRNWY", credit: "37009-GRNWY" },
    ], "10000-GRNWY", new Set(["10005-GRNWY"]), true, new Set(["37009-GRNWY"]));
    ok(cardSplit.paired.length === 1 && cardSplit.receipts.length === 0 && cardSplit.journal.length === 2, "card payment paired once and kept out of receipts");
  }
  ok(sidesFor("in", "10000-GRNWY", "10005-GRNWY").debit === "10005-GRNWY", "money in debits the bank");
  ok(batchId(new Date(Date.UTC(2026, 11, 10, 15, 30))) === "SB-20261210-1530", "batch id");

  const lines: CodedBankLine[] = [
    { id: "a", date: "2026-12-01", amountCents: 4163, name: "Fred Meyer", vendorSageId: "03-FRED MEYER", debit: "70000", credit: "10005-GRNWY", memo: "Supplies" },
    { id: "b", date: "2026-12-02", amountCents: -250000, name: "Deposit", vendorSageId: null, debit: "10005-GRNWY", credit: "10000-GRNWY", memo: "Cash deposit" },
    { id: "c", date: "2026-12-02", amountCents: 100, name: "x", vendorSageId: null, debit: "", credit: "10005-GRNWY", memo: "" },
  ];
  const sp = splitForExport(lines);
  ok(sp.payments.length === 1 && sp.journal.length === 1 && sp.skipped[0] === "c", "split: vendor out -> payments; uncoded skipped");
  const pay = buildBankPaymentsCsv(sp.payments, "SB-20261210-1530").csv.split("\n");
  ok(pay[0] === PAYMENTS_HEADER && pay[1].startsWith("03-FRED MEYER,SB-20261210-1530,12/1/26"), "payments row");
  ok(pay[1].includes(",10005-GRNWY,41.63,Yes,1,,0.00,") && pay[1].endsWith(",70000,41.63,Electronic"), "payments cash + distribution");
  const gj = buildBankJournalCsv(sp.journal, "SB-20261210-1530").csv.split("\n");
  ok(gj.length === 3 && gj[1].includes(",10005-GRNWY,") && gj[1].includes(",2500.00,") && gj[2].includes(",-2500.00,"), "GJ balanced DR/CR");
  ok(gj[1].split(",")[1] === "20261210-1" && gj[1].split(",")[1] === gj[2].split(",")[1], "GJ shared unique reference");

  ok(hhmm(475) === "07:55" && hhmm(5000) === "23:59" && hhmm(-3) === "00:00", "HH:MM duration");
  const t = buildTimeTicketsCsv(
    [
      { employeeId: "e1", day: "2026-12-01", minutes: 240 },
      { employeeId: "e1", day: "2026-12-01", minutes: 235 },
      { employeeId: "e2", day: "2026-12-01", minutes: 60 },
    ],
    { e1: "JSMITH" },
    { activityItemId: "HOURS", payLevel: 1 },
  );
  const tl = t.csv.split("\n");
  ok(tl[0] === TIME_HEADER && tl.length === 2, "one ticket per employee per day");
  ok(tl[1] === "0,JSMITH,T261201-JSMITH,12/1/26,FALSE,HOURS,3,1,FALSE,1,07:55,1,2", "TIME.CSV row");
  ok(t.warnings.some((w) => w.includes("no Sage Employee ID")), "missing employee id reported");
  ok(buildTimeTicketsCsv([], {}, { activityItemId: "", payLevel: 0 }).warnings.length === 1, "activity item required");

  ok(diagnoseImportError("Account 50000 not found in chart")[0]?.why.includes("chart"), "doctor: bad account");
  ok(diagnoseImportError("Vendor ID 01-TWO HEADS does not exist").length >= 1, "doctor: vendor");
  ok(diagnoseImportError("The entry is out of balance")[0]?.fix.length >= 1, "doctor: balance");
  ok(diagnoseImportError("Duplicate reference number").some((d) => d.why.includes("already")), "doctor: duplicate");
  ok(diagnoseImportError("hello").length === 0 && diagnoseImportError("").length === 0, "doctor: unknown -> ask assistant");
  // U2 cash moves
  const banks = new Set(["10005-GRNWY", "10006-GRNWY", "10007-GRNWY"]);
  const L = (id: string, date: string, amt: number, debit: string, credit: string): CodedBankLine => ({ id, date, amountCents: amt, name: id, vendorSageId: null, debit, credit, memo: "" });
  ok(cashMoveKind(L("d", "2026-12-01", -100, "10005-GRNWY", "10000-GRNWY"), "10000-GRNWY", banks) === "deposit", "cash move: deposit");
  ok(cashMoveKind(L("c", "2026-12-01", 100, "10000-GRNWY", "10005-GRNWY"), "10000-GRNWY", banks) === "change", "cash move: change withdrawal");
  ok(cashMoveKind(L("x", "2026-12-01", 100, "70000", "10005-GRNWY"), "10000-GRNWY", banks) === null, "expense is not a cash move");
  const mv = splitBankLines(
    [L("in", "2026-12-03", -5000, "10006-GRNWY", "10005-GRNWY"), L("out", "2026-12-02", 5000, "10006-GRNWY", "10005-GRNWY"), L("dep", "2026-12-02", -900, "10005-GRNWY", "10000-GRNWY"), L("lone", "2026-12-09", 700, "10007-GRNWY", "10005-GRNWY")],
    "10000-GRNWY",
    banks,
  );
  ok(mv.paired.length === 1 && mv.paired[0].id === "out", "transfer out with a matching in is paired (no double count)");
  ok(mv.receipts.map((r) => r.id).sort().join() === "dep,in,lone", "cash moves -> receipts; unmatched transfer still exported");
  ok(splitBankLines([L("dep", "2026-12-02", -900, "10005-GRNWY", "10000-GRNWY")], "10000-GRNWY", banks, false).journal.length === 1, "receipts off -> GJ");
  const rc = buildBankReceiptsCsv(mv.receipts, "SB-20261210-1530", "10000-GRNWY", banks, "TRANSFER").csv.split("\n");
  ok(rc[0] === RECEIPTS_HEADER && rc.length === 4, "receipts csv header + rows");
  ok(rc.some((r) => r.startsWith("TRANSFER,20261210-R") && r.includes(",Cash,10005-GRNWY,,1,0.00,CASH DEPOSIT,10000-GRNWY,0.00,0,-9.00")), "deposit row: DR bank, CR cash on hand");
  ok(buildBankReceiptsCsv(mv.receipts, "SB-1", "10000-GRNWY", banks, "").warnings.length === 1, "blank customer warned");
  const th = totalHoursByEmployee([{ employeeId: "a", day: "d1", minutes: 450 }, { employeeId: "a", day: "d1", minutes: 30 }, { employeeId: "a", day: "d2", minutes: 20 }]);
  ok(th.length === 1 && th[0].minutes === 500 && th[0].hours === 8.33 && th[0].days === 2, "total hours: decimal to 2 places, distinct days");
  return n;
}
