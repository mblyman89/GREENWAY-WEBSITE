/**
 * src/lib/accounting/sage-opening-map-core.ts  (bible 15 I-02), pure.
 *
 * Reads a Sage trial balance and says, for every account in it, where the
 * balance belongs in our chart and which document proves the amount. It never
 * stages a Sage number: the drifted Sage ledger is the thing being replaced
 * (rule 11), so Sage's figure is shown beside the box and the amount typed in
 * comes from the bank, loan, tax or count document.
 *
 * An account no rule knows is never dropped. It comes back under `questions`
 * with a sentence, and the lines always add up to the trial balance.
 */
import type { EvidenceKind } from "@/lib/accounting/cutover-core";

export type SageBook = "greenway" | "atm" | "landholding" | "personal";
export type SageTbLine = { account_id: string | null; description: string | null; amount_cents: number | null };
type Line = { id: string; name: string; cents: number };
export type SageTarget = {
  code: string;
  label: string;
  /** Which way this account normally sits. */
  side: "debit" | "credit";
  evidence: EvidenceKind;
  /** The document to have in hand, and what to read off it. */
  proof: string;
  lines: Line[];
  sageCents: number;
  /** Plain sentences about figures that cannot be right. */
  warnings: string[];
};
export type SageQuestion = Line & { why: string };
export type SageOpeningMap = {
  book: SageBook;
  totalCents: number;
  targets: SageTarget[];
  inventory: { lines: Line[]; cents: number };
  equity: { lines: Line[]; cents: number };
  yearSoFar: { lines: Line[]; cents: number };
  retired: SageQuestion[];
  questions: SageQuestion[];
};

/** The suffix on a Sage account names the business. Sage itself misspells one of them. */
const BOOKS: Record<string, SageBook> = { GRNWY: "greenway", GRWNY: "greenway", GRWYE: "atm", LYMAN: "landholding", OTHER: "personal" };

type Spec = Pick<SageTarget, "label" | "side" | "evidence" | "proof">;
const T: Record<string, Spec> = {
  "10100": { label: "Cash in the vault", side: "debit", evidence: "other", proof: "Count the vault at close on 12/31 and type what was counted." },
  "10110": { label: "Cash in the tills", side: "debit", evidence: "other", proof: "The starting cash counted into each drawer at close on 12/31, added together." },
  "10200": { label: "Main bank account", side: "debit", evidence: "bank_statement", proof: "Enter the ending balance on the December bank statement. Then add one credit row, evidence \"other\", for each check that had not cleared by 12/31, with its check number. Each one can then be matched when it is cashed." },
  "10300": { label: "ATM bank account and cash in the machine", side: "debit", evidence: "bank_statement", proof: "Two rows. The ending balance on the December ATM bank statement, and, with evidence \"other\", the cash counted in the machine." },
  "10900": { label: "ATM money on its way to the bank", side: "debit", evidence: "bank_statement", proof: "ATM withdrawals from December that reached the bank in January." },
  "21000": { label: "Land and building", side: "debit", evidence: "fixed_asset_schedule", proof: "Your CPA's depreciation schedule. Enter land (21100), buildings (21300) and depreciation so far (21900) as separate rows, because land is never depreciated." },
  "30000": { label: "Bills owed to vendors", side: "credit", evidence: "ap_aging", proof: "The total on Sage's Aged Payables report as of 12/31, after removing bills already paid." },
  "31000": { label: "Wages earned and not yet paid", side: "credit", evidence: "payroll_report", proof: "Wages earned through 12/31 and paid on the first January payday. Nothing else belongs here." },
  "31100": { label: "Payroll tax taken out of paychecks, not yet sent in", side: "credit", evidence: "payroll_report", proof: "The December payroll tax report: the employees' part that had not been paid by 12/31." },
  "31200": { label: "The store's own payroll tax, not yet sent in", side: "credit", evidence: "payroll_report", proof: "The December payroll tax report: the store's part that had not been paid by 12/31." },
  "31300": { label: "Child support and garnishments not yet sent in", side: "credit", evidence: "payroll_report", proof: "Amounts taken from December paychecks and sent in after 12/31." },
  "32000": { label: "Cannabis excise tax owed", side: "credit", evidence: "tax_notice", proof: "The December excise report, which is paid in January." },
  "32100": { label: "Sales tax owed", side: "credit", evidence: "tax_notice", proof: "The December combined excise return, which is filed in January." },
  "33000": { label: "Business credit card", side: "credit", evidence: "bank_statement", proof: "What the card company says you owed at the end of 12/31. Pending charges are not included." },
  "34000": { label: "Loans", side: "credit", evidence: "loan_statement", proof: "The principal still owed on the lender's 12/31 statement." },
};

type Ruling = { to: string } | { group: "inventory" | "equity" | "year" } | { retire: string } | { ask: string };

function rule(id: string): Ruling {
  const n = Number(id.slice(0, 5));
  const biz = id.slice(6);
  if (n >= 50000) return { group: "year" };
  if (n === 39999) return { ask: "Sage writes to this account by itself when a beginning balance does not balance. No document stands behind it, so it cannot be brought over. Ask your CPA what it was." };
  if (n >= 40000) {
    if (n === 42000) return { retire: "Personal, and closed. You confirmed it does not belong in the business books." };
    return { group: "equity" };
  }
  if (biz === "GRNWY") {
    if (n === 10000) return { to: "10100" };
    if (n >= 10001 && n <= 10004) return { to: "10110" };
    if (n === 10005) return { to: "10200" };
    if (n === 10006) return { to: "10300" };
    if (n === 11001) return { retire: "The employee loan you confirmed was repaid in full." };
    if (n >= 20000 && n <= 20010) return { group: "inventory" };
    if (n === 30000) return { to: "30000" };
    if (n >= 30001 && n <= 30023) return { to: "31000" };
    if (n === 30993) return { ask: "This looks like the other half of the employee loan that was repaid. If it was, nothing is owed and it stays behind. Please confirm." };
    if (n === 30994 || n === 30995) return { to: "31300" };
    if (n >= 30996 && n <= 30999) return { ask: "Sage says the store owes this to the owner as pay. If it was really paid as a draw, or never earned as wages, it is not a debt. Your CPA should say which before it is entered." };
    if (n === 31000) return { to: "32000" };
    if (n === 31001) return { to: "32100" };
    // 32xxx is payroll tax for production staff, 33xxx the same list for sales staff.
    if ((n >= 32000 && n <= 32007) || (n >= 33000 && n <= 33007)) {
      const k = n % 10;
      if (k === 0 || k === 7) return { to: "31100" }; // federal income tax and WA Cares come only from the employee
      if (k === 3 || k === 4) return { to: "31200" }; // unemployment tax is paid only by the employer
      return { ask: "Employees and the store each pay part of this tax, and Sage keeps both parts in one account. Use the December payroll tax report to split it between 31100 (employees) and 31200 (the store)." };
    }
    if (n === 37009) return { to: "33000" };
  }
  if (biz === "GRWYE") {
    if (n === 12000) return { to: "10300" };
    if (n === 13000 || n === 13001) return { to: "10900" };
    if (n === 34000) return { to: "30000" };
  }
  if (biz === "LYMAN") {
    if (n === 14000) return { to: "10200" };
    if (n === 14100) return { to: "21000" };
    if (n === 35000) return { to: "30000" };
    if (n === 36000) return { to: "34000" };
  }
  return { ask: "No rule says where this account belongs, so it is not carried over until you or your CPA decide." };
}

export function bookOf(accountId: string): SageBook | null {
  const m = /^\d{5}(?:-([A-Z]+))?$/.exec(accountId.trim().toUpperCase());
  if (!m) return null;
  return m[1] ? BOOKS[m[1]] ?? null : "greenway";
}

/** Personal accounts are counted in `totalCents` and nothing else: they are not company books. */
export function buildSageOpeningMap(book: SageBook, tb: readonly SageTbLine[]): SageOpeningMap {
  const out: SageOpeningMap = {
    book, totalCents: 0, targets: [], retired: [], questions: [],
    inventory: { lines: [], cents: 0 }, equity: { lines: [], cents: 0 }, yearSoFar: { lines: [], cents: 0 },
  };
  const targets = new Map<string, SageTarget>();
  for (const l of tb) {
    const cents = l.amount_cents ?? 0;
    if (cents === 0) continue;
    const id = (l.account_id ?? "").trim().toUpperCase();
    const line: Line = { id: id || "(no number)", name: (l.description ?? "").trim(), cents };
    const b = bookOf(id);
    // An unreadable account number is asked about in the store's books, never dropped.
    if ((b ?? "greenway") !== book) continue;
    out.totalCents += cents;
    if (b === null) { out.questions.push({ ...line, why: "The ending on this account number does not name one of your businesses." }); continue; }
    if (book === "personal") continue;
    const r = rule(id);
    if ("to" in r) {
      const t = targets.get(r.to) ?? { code: r.to, ...T[r.to], lines: [], sageCents: 0, warnings: [] };
      t.lines.push(line);
      t.sageCents += cents;
      targets.set(r.to, t);
    } else if ("group" in r) {
      const g = r.group === "year" ? out.yearSoFar : out[r.group];
      g.lines.push(line);
      g.cents += cents;
    } else if ("retire" in r) out.retired.push({ ...line, why: r.retire });
    else out.questions.push({ ...line, why: r.ask });
  }
  for (const t of targets.values()) {
    const wrong = t.lines.filter((l) => (t.side === "debit" ? l.cents < 0 : l.cents > 0));
    if (wrong.length > 0) {
      t.warnings.push(`${wrong.map((l) => l.id).join(", ")}: ${t.side === "debit" ? "Sage shows less than zero, which cash or property cannot be" : "Sage shows more paid than was owed"}. Do not copy Sage's figure.`);
    }
  }
  out.targets = [...targets.values()].sort((a, b) => a.code.localeCompare(b.code));
  return out;
}

/** Every cent of the trial balance is in exactly one place. */
export function mapTies(m: SageOpeningMap): boolean {
  if (m.book === "personal") return true;
  const s = (xs: readonly { cents: number }[]) => xs.reduce((a, x) => a + x.cents, 0);
  return m.targets.reduce((a, t) => a + t.sageCents, 0) + m.inventory.cents + m.equity.cents + m.yearSoFar.cents + s(m.retired) + s(m.questions) === m.totalCents;
}

export function __runSageOpeningMapCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(`sage-opening-map-core: ${m}`); n += 1; };
  const l = (account_id: string, amount_cents: number): SageTbLine => ({ account_id, description: "X", amount_cents });
  const tb = [
    l("10000-GRNWY", 500), l("10002-GRNWY", 100), l("20000-GRNWY", -900), l("30000-GRNWY", -700), l("30001-GRNWY", -50),
    l("30995-GRNWY", 5), l("32001-GRNWY", -20), l("32003-GRNWY", -3), l("33007-GRNWY", -4), l("39999", -10), l("40000-GRNWY", -60),
    l("50000-GRNWY", -80), l("71000-GRWNY", 40), l("11001-GRNWY", 7), l("19999-GRNWY", 9), l("12000-GRWYE", -45), l("14100-LYMAN", 52), l("15001-OTHER", 6), l("10005-GRNWY", 0), l("99-WHAT", 2),
  ];
  const g = buildSageOpeningMap("greenway", tb);
  const at = (c: string) => g.targets.find((t) => t.code === c);
  ok(mapTies(g), "every cent is placed once");
  ok(at("10100")?.sageCents === 500 && at("10110")?.sageCents === 100, "vault and tills are kept apart");
  ok(g.inventory.cents === -900, "inventory comes from the shelf count, not from Sage");
  ok(at("31100")?.sageCents === -4 && at("31200")?.sageCents === -3, "each payroll tax goes to whoever pays it");
  ok(g.questions.some((q) => q.id === "32001-GRNWY"), "a tax both sides pay is asked about, not guessed");
  ok(g.questions.some((q) => q.id === "19999-GRNWY") && g.questions.some((q) => q.id === "39999"), "an unknown account is a question");
  ok(g.questions.some((q) => q.id === "99-WHAT"), "an unreadable account number is not dropped");
  ok(g.yearSoFar.cents === -40, "Sage's misspelled ending still belongs to the store");
  ok(at("31300")?.warnings.length === 1, "a debt below zero is called out");
  ok(!at("10200"), "a zero account makes no row");
  ok(g.retired.length === 1, "the repaid loan stays behind");
  const atm = buildSageOpeningMap("atm", tb);
  ok(atm.targets[0]?.code === "10300" && atm.targets[0].warnings.length === 1 && mapTies(atm), "negative ATM cash is called out");
  ok(buildSageOpeningMap("landholding", tb).targets[0]?.code === "21000", "the property goes to the land holding books");
  const p = buildSageOpeningMap("personal", tb);
  ok(p.totalCents === 6 && p.targets.length === 0, "personal accounts are never proposed");
  return n;
}
