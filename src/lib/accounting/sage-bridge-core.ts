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
import { mdyy, PAYMENTS_HEADER, GJ_IMPORT_HEADER, type SageCsvResult } from "@/lib/accounting/sage-exports-core";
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
  "Manual/Timed",
  "Duration",
  "Billing Type",
  "Billing Status",
].join(",");

export type WorkPunch = { employeeId: string; day: string; minutes: number }; // day = Pacific YYYY-MM-DD
export type TimeSettings = { activityItemId: string; payLevel: number };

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
  return n;
}
