/**
 * src/lib/accounting/reports/vendor-1099-core.ts   (GAPS-1; pure: no database, no React)
 *
 * Owner, 2026-12-24: "I want the order to be finish the remaining pieces, the
 * eight places you outlined." One of the eight: 1099 vendor totals.
 *
 * Adds up what each contractor, attorney and landlord was paid in the calendar
 * year and says which 1099, if any, each one needs.
 *
 * THE RULES (IRS Instructions for Forms 1099-MISC and 1099-NEC, rev. 12/2026):
 *   - $2,000 or more in the year, for payments made after 2025 ($600 before).
 *   - Services go on 1099-NEC box 1a. Rent goes on 1099-MISC box 1. Payments
 *     to doctors and other health care providers go on 1099-MISC box 6.
 *   - Only payments by cash, check or bank transfer count. Card payments are
 *     reported by the card company, so they are left out here.
 *   - Corporations are left out, except attorneys and health care providers.
 *   - Merchandise, freight, telephone and utilities are left out.
 *
 * A reversed payment never happened, so neither the original nor its reversal
 * counts. Every dollar paid lands either under a payee or in a named reason it
 * was left out, and the two must add back to the total paid.
 *
 * TAX ID NUMBERS ARE NEVER STORED OR SHOWN. The report records only whether
 * the owner has a signed W-9 on file.
 */
import { CARD_ACCOUNT, groupJournals, isPayFrom, payeeFor, type HistLine } from "./history-core";
import { AP_ACCOUNT } from "./ap-core";
import { centsToCsv, csvLines } from "./pl-columns-core";

export type Form1099Kind = "nec" | "rent" | "medical";
export type PayeeAnswer = Form1099Kind | "corporation" | "not_needed";
export type PayeeSetting = {
  /** What the owner decided this payee is. null = not answered yet. */
  answer: PayeeAnswer | null;
  /** A signed W-9 is on file. */
  w9: boolean;
  /** The payee's real name, when the bank's wording is not it. Payees with the same real name are added together. */
  realName: string | null;
};
export type PayeeSettings = Record<string, PayeeSetting>;

export const ANSWER_LABELS: Readonly<Record<PayeeAnswer, string>> = {
  nec: "Person or partnership who did work for us (1099-NEC)",
  rent: "Landlord we pay rent to (1099-MISC, rent)",
  medical: "Health care provider (1099-MISC, medical)",
  corporation: "Corporation (none needed)",
  not_needed: "None needed for another reason",
};
export const FORM_LABELS: Readonly<Record<Form1099Kind, string>> = {
  nec: "1099-NEC, box 1a",
  rent: "1099-MISC, box 1",
  medical: "1099-MISC, box 6",
};

/** Accounts that almost always mean a 1099 question, and the usual form. */
const USUAL: Readonly<Record<string, Form1099Kind>> = { "70010": "rent", "74010": "nec", "74020": "nec", "74030": "nec" };
/** Accounts that are sometimes a contractor and sometimes a company or goods. The owner decides. */
const MAYBE = new Set(["70030", "70050", "70060", "72010", "72020", "73010", "73020", "73030", "75020", "75030", "77020"]);
export const isServiceAccount = (code: string): boolean => code in USUAL || MAYBE.has(code);

/** IRS threshold in cents for payments made in this calendar year. */
export function threshold1099Cents(year: number): number {
  return year >= 2026 ? 200_000 : 60_000;
}

/** One spelling of a payee: case, punctuation and spacing do not make a new person. */
export function payeeKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
}

const ANSWERS: readonly string[] = Object.keys(ANSWER_LABELS);
export function parsePayeeSettings(raw: unknown): PayeeSettings {
  const out: PayeeSettings = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const key = payeeKey(k);
    if (!key) continue;
    const realName = typeof o.realName === "string" ? o.realName.trim().slice(0, 120) : "";
    out[key] = { answer: typeof o.answer === "string" && ANSWERS.includes(o.answer) ? (o.answer as PayeeAnswer) : null, w9: o.w9 === true, realName: realName || null };
  }
  return out;
}

/** Nine digits in a row, or in the shape of an SSN or EIN. Refused before saving: this is the wrong place for one. */
export function looksLikeTaxId(s: string): boolean {
  return /\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b|\b\d{9}\b/.test(s);
}

export type PayeeStatus = "ready" | "need_w9" | "need_answer" | "under" | "none_needed";
export type PayeePayment = { journalNo: number; date: string; accountCode: string; accountName: string; amountCents: number };
export type Payee1099 = {
  key: string;
  /** Every bank or memo spelling that was added into this payee. */
  names: string[];
  name: string;
  totalCents: number;
  accounts: { code: string; name: string; cents: number }[];
  payments: PayeePayment[];
  setting: PayeeSetting;
  /** What the accounts suggest, before the owner answers. */
  suggested: Form1099Kind | null;
  form: Form1099Kind | null;
  status: PayeeStatus;
};

export type LeftOut = { reason: "card" | "merchandise" | "other_accounts"; label: string; cents: number };
export type Vendor1099Report = {
  year: number;
  thresholdCents: number;
  payees: Payee1099[];
  leftOut: LeftOut[];
  totalPaidCents: number;
  payeeCents: number;
  ties: boolean;
  counts: Record<PayeeStatus, number>;
  problems: string[];
  notes: string[];
};

const dollars = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_ORDER: Record<PayeeStatus, number> = { need_answer: 0, need_w9: 1, ready: 2, under: 3, none_needed: 4 };
export const STATUS_LABELS: Readonly<Record<PayeeStatus, string>> = {
  need_answer: "Needs your answer",
  need_w9: "Get a W-9",
  ready: "Send a 1099",
  under: "Under the limit",
  none_needed: "None needed",
};

export function buildVendor1099(input: { lines: readonly HistLine[]; from: string; to: string; settings: PayeeSettings }): Vendor1099Report {
  const { from, to, settings } = input;
  const year = Number(to.slice(0, 4));
  const thresholdCents = threshold1099Cents(year);
  const problems: string[] = [];
  const notes: string[] = [];
  const left = { card: 0, merchandise: 0, other_accounts: 0 };
  let totalPaid = 0;
  type Acc = { names: Set<string>; payments: PayeePayment[]; accounts: Map<string, { code: string; name: string; cents: number }> };
  const map = new Map<string, Acc>();

  const live = input.lines.filter(
    (l) => l.journal_date >= from && l.journal_date <= to && l.source_kind !== "pos_sale" && l.source_kind !== "reversal" && l.journal_status !== "reversed",
  );
  for (const j of groupJournals(live)) {
    // A contractor's invoice entered as a vendor bill is paid through Accounts Payable, where the
    // payment no longer says what it was for. Name it, so it is not lost among the product bills.
    const billed = j.lines.filter((l) => l.debit_cents > 0 && isServiceAccount(l.account_code));
    if (billed.length > 0 && j.lines.some((l) => l.account_code === AP_ACCOUNT && l.credit_cents > 0)) {
      problems.push(`${payeeFor(j, billed).payee}: a ${dollars(billed.reduce((s, l) => s + l.debit_cents, 0))} bill for services went through Accounts Payable (journal #${j.no}). Its payment is not in the totals below; add it by hand once paid.`);
    }
    const paidOut = j.lines.filter((l) => isPayFrom(l.account_code) && l.credit_cents > 0);
    if (paidOut.length === 0) continue;
    // Not another of our own cash accounts, and not paying down our own card.
    const debits = j.lines.filter((l) => l.debit_cents > 0 && !l.account_code.startsWith("10"));
    if (debits.length === 0) continue;
    const debitSum = debits.reduce((s, l) => s + l.debit_cents, 0);
    totalPaid += debitSum;
    const card = paidOut.filter((l) => l.account_code === CARD_ACCOUNT);
    if (card.length === paidOut.length) {
      left.card += debitSum;
      continue;
    }
    if (card.length > 0 && debits.some((l) => isServiceAccount(l.account_code))) {
      problems.push(`Journal #${j.no} was paid partly by card and partly by bank or cash. All of it is counted here; take the card part off by hand.`);
    }
    const { payee } = payeeFor(j, debits);
    for (const l of debits) {
      if (!isServiceAccount(l.account_code)) {
        if (l.account_code === AP_ACCOUNT) left.merchandise += l.debit_cents;
        else left.other_accounts += l.debit_cents;
        continue;
      }
      const raw = payeeKey(payee) || `journal ${j.no}`;
      const key = payeeKey(settings[raw]?.realName ?? "") || raw;
      const a: Acc = map.get(key) ?? { names: new Set(), payments: [], accounts: new Map() };
      a.names.add(payee);
      a.payments.push({ journalNo: j.no, date: j.date, accountCode: l.account_code, accountName: l.account_name, amountCents: l.debit_cents });
      const at = a.accounts.get(l.account_code) ?? { code: l.account_code, name: l.account_name, cents: 0 };
      at.cents += l.debit_cents;
      a.accounts.set(l.account_code, at);
      map.set(key, a);
    }
  }

  const payees: Payee1099[] = [];
  for (const [key, a] of map) {
    const names = [...a.names].sort();
    // The answer may sit under the real name or under any spelling joined to it.
    const all = [key, ...names.map(payeeKey)].map((k) => settings[k]).filter((s): s is PayeeSetting => Boolean(s));
    const setting: PayeeSetting = {
      answer: all.find((s) => s.answer)?.answer ?? null,
      w9: all.some((s) => s.w9),
      realName: all.find((s) => s.realName)?.realName ?? null,
    };
    const accounts = [...a.accounts.values()].sort((x, y) => y.cents - x.cents);
    const totalCents = accounts.reduce((s, x) => s + x.cents, 0);
    const kinds = new Set(accounts.map((x) => USUAL[x.code] ?? null));
    const suggested = kinds.size === 1 ? [...kinds][0] : null;
    const form = setting.answer === "nec" || setting.answer === "rent" || setting.answer === "medical" ? setting.answer : null;
    const status: PayeeStatus =
      setting.answer === "corporation" || setting.answer === "not_needed"
        ? "none_needed"
        : totalCents < thresholdCents
          ? "under"
          : form === null
            ? "need_answer"
            : setting.w9
              ? "ready"
              : "need_w9";
    if (setting.answer === "corporation" && a.accounts.has("74020") && totalCents >= thresholdCents) {
      problems.push(`${setting.realName ?? names[0]} is marked as a corporation but was paid for legal work. Attorneys get a 1099 even when they are a corporation. Check this one.`);
    }
    if (form === "nec" && a.accounts.has("70010") && accounts.length > 1) {
      problems.push(`${setting.realName ?? names[0]} was paid both rent and fees. Rent goes on a 1099-MISC and fees on a 1099-NEC, each with its own amount.`);
    }
    payees.push({ key, names, name: setting.realName ?? names[0], totalCents, accounts, payments: a.payments.sort((x, y) => x.date.localeCompare(y.date)), setting, suggested, form, status });
  }
  payees.sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || y.totalCents - x.totalCents || x.name.localeCompare(y.name));

  if (from.slice(0, 4) !== to.slice(0, 4)) problems.push("A 1099 covers one calendar year. Pick dates inside a single year.");
  else if (from.slice(5) !== "01-01" || to.slice(5) !== "12-31") notes.push("These dates are not a full calendar year. File only from January 1 to December 31.");
  if (from < "2026-11-01") notes.push("These books start November 1, 2026. For the 2026 forms use Sage's 1099 report, which has the whole year.");
  if (year >= 2027) notes.push("The $2,000 limit can rise with inflation from 2027. Check the IRS instructions for that year before you file.");

  const payeeCents = payees.reduce((s, p) => s + p.totalCents, 0);
  const leftOut: LeftOut[] = [
    { reason: "merchandise", label: "Vendor bills paid through Accounts Payable (mostly product)", cents: left.merchandise },
    { reason: "card", label: "Paid by card (the card company reports these)", cents: left.card },
    { reason: "other_accounts", label: "Payroll, taxes, utilities, supplies and everything else", cents: left.other_accounts },
  ];
  const counts: Record<PayeeStatus, number> = { ready: 0, need_w9: 0, need_answer: 0, under: 0, none_needed: 0 };
  for (const p of payees) counts[p.status] += 1;
  return {
    year, thresholdCents, payees, leftOut, totalPaidCents: totalPaid, payeeCents,
    ties: payeeCents + leftOut.reduce((s, l) => s + l.cents, 0) === totalPaid,
    counts, problems, notes,
  };
}

export function vendor1099ToCsv(r: Vendor1099Report, label: string): string {
  const rows: (string | number)[][] = [["1099 Vendor Totals", label], ["Payee", "Form", "Status", "W-9 on file", "Accounts", "Total paid"]];
  for (const p of r.payees) rows.push([p.name, p.form ? FORM_LABELS[p.form] : "", STATUS_LABELS[p.status], p.setting.w9 ? "Yes" : "No", p.accounts.map((a) => `${a.code} ${a.name}`).join("; "), centsToCsv(p.totalCents)]);
  rows.push(["Total for these payees", "", "", "", "", centsToCsv(r.payeeCents)]);
  for (const l of r.leftOut) rows.push([`Left out: ${l.label}`, "", "", "", "", centsToCsv(l.cents)]);
  rows.push(["Total paid", "", "", "", "", centsToCsv(r.totalPaidCents)]);
  return csvLines(rows);
}

export function __runVendor1099Tests(): { passed: number; failed: number; failures: string[] } {
  const failures: string[] = [];
  let passed = 0;
  const ok = (name: string, c: boolean) => {
    if (c) passed += 1;
    else failures.push(name);
  };
  let n = 0;
  const pay = (payee: string, account: string, cents: number, o: { from?: string; date?: string; status?: string; kind?: string } = {}): HistLine[] => {
    n += 1;
    const b = { journal_date: o.date ?? "2027-03-01", journal_no: n, journal_status: o.status ?? "posted", source_kind: o.kind ?? "bank", source_ref: `t${n}`, memo: `Bank feed: ${payee}`, description: null };
    return [
      { ...b, account_code: account, account_name: `Account ${account}`, debit_cents: cents, credit_cents: 0 },
      { ...b, account_code: o.from ?? "10200", account_name: "Checking", debit_cents: 0, credit_cents: cents },
    ];
  };
  const year = { from: "2027-01-01", to: "2027-12-31" };
  const run = (lines: HistLine[], settings: PayeeSettings = {}) => buildVendor1099({ lines, settings, ...year });
  const set = (p: Partial<PayeeSetting>): PayeeSetting => ({ answer: null, w9: false, realName: null, ...p });

  ok("limits by year", threshold1099Cents(2025) === 60_000 && threshold1099Cents(2026) === 200_000);
  const edge = run([...pay("Ann Smith", "74030", 199_999), ...pay("Bob Jones", "74030", 200_000)]);
  ok("exactly $2,000 counts, a cent less does not", edge.payees.find((p) => p.name === "Bob Jones")?.status === "need_answer" && edge.payees.find((p) => p.name === "Ann Smith")?.status === "under");
  const two = run([...pay("Ann Smith", "74030", 150_000), ...pay("ANN  SMITH", "74030", 50_000)]);
  ok("spelling does not split a payee", two.payees.length === 1 && two.payees[0].totalCents === 200_000);
  const joined = run([...pay("CHECK 1041", "74030", 150_000), ...pay("CHECK 1050", "74030", 60_000)], { "check 1041": set({ realName: "Ann Smith", answer: "nec" }), "check 1050": set({ realName: "ann smith" }) });
  ok("real name joins payees", joined.payees.length === 1 && joined.payees[0].totalCents === 210_000 && joined.payees[0].status === "need_w9");
  ok("w-9 on file makes it ready", run(pay("Ann", "74030", 300_000), { ann: set({ answer: "nec", w9: true }) }).payees[0].status === "ready");
  ok("rent suggests 1099-MISC", run(pay("Landlord", "70010", 300_000)).payees[0].suggested === "rent");
  ok("repairs suggest nothing", run(pay("Fixit", "70030", 300_000)).payees[0].suggested === null);
  const card = run(pay("Ann", "74030", 300_000, { from: "33000" }));
  ok("card payments are left out", card.payees.length === 0 && card.leftOut.find((l) => l.reason === "card")?.cents === 300_000 && card.ties);
  const rev = run([...pay("Ann", "74030", 300_000, { status: "reversed" }), ...pay("Ann", "74030", 300_000, { kind: "reversal" })]);
  ok("reversed payments never count", rev.payees.length === 0 && rev.totalPaidCents === 0);
  const mix = run([...pay("Ann", "74030", 300_000), ...pay("Grower", "30000", 900_000), ...pay("PSE", "70020", 40_000)]);
  ok("every dollar is accounted for", mix.ties && mix.totalPaidCents === 1_240_000 && mix.payeeCents === 300_000);
  ok("moves between our own accounts are not payments", run(pay("Transfer", "10300", 500_000)).totalPaidCents === 0);
  ok("attorney marked corporation is questioned", run(pay("Law PC", "74020", 300_000), { "law pc": set({ answer: "corporation" }) }).problems.length === 1);
  ok("other year is ignored", run(pay("Ann", "74030", 300_000, { date: "2026-12-31" })).payees.length === 0);
  ok("two years is a problem", buildVendor1099({ lines: [], settings: {}, from: "2026-12-01", to: "2027-01-31" }).problems.length === 1);
  ok("bad settings are dropped", Object.keys(parsePayeeSettings({ "": {}, A: null, B: { answer: "nope", w9: "yes" } })).length === 1 && parsePayeeSettings({ B: { answer: "nope", w9: "yes" } }).b.answer === null);
  ok("tax ids are refused", looksLikeTaxId("123-45-6789") && looksLikeTaxId("12-3456789") && looksLikeTaxId("id 123456789") && !looksLikeTaxId("CHECK 1041"));
  ok("csv ends on the total", vendor1099ToCsv(mix, "2027").includes("Total paid,,,,,12400.00"));
  return { passed, failed: failures.length, failures };
}
