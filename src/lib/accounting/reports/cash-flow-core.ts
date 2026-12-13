/**
 * src/lib/accounting/reports/cash-flow-core.ts   (PR-5 — bible 16 §16.6, R-5)
 *
 * STATEMENT OF CASH FLOWS — ASC 230, INDIRECT METHOD, from posted lines only.
 *
 *   Operating  = net income
 *              + non-cash items (depreciation, 21900)
 *              ± changes in working capital (inventory, receivables, prepaid,
 *                payables, taxes collected, accrued items)
 *   Investing  = − change in property & equipment (21000–21899)
 *   Financing  = change in loans (34xxx), related-entity balances (36xxx) and
 *                owner equity (4xxxx: contributions, distributions)
 *
 * PROOF: operating + investing + financing = change in cash (10000–10999).
 * If every journal balances this holds to the cent by construction; when it
 * does not, the difference is shown and the report refuses to look finished.
 *
 * Pure. No I/O. Every amount is integer cents. Read-only by construction.
 */

export type CfAccountFact = { code: string; name: string; type: string };
export type CfLine = { journal_date: string; account_code: string; debit_cents: number; credit_cents: number };

export type CfSectionKey = "operating" | "investing" | "financing";

export type CfRow = {
  key: string;
  label: string;
  /** Plain-English hint for a novice ("Inventory went up, so cash was spent on stock"). */
  hint: string;
  cents: number;
  /** Account codes behind the row (drill-down). One code → link straight to its ledger. */
  accountCodes: string[];
  /** Per-account split of a grouped row (e.g. the inventory sub-accounts). */
  parts: { code: string; name: string; cents: number }[];
};

export type CfSection = { key: CfSectionKey; title: string; plain: string; rows: CfRow[]; totalCents: number };

export type CashFlowReport = {
  netIncomeCents: number;
  sections: CfSection[];
  netChangeCents: number;
  beginningCashCents: number;
  endingCashCents: number;
  /** Ending − beginning cash, measured directly from the cash accounts. */
  cashChangeCents: number;
  /** netChange − cashChange. Zero means the statement proves itself. */
  differenceCents: number;
  ties: boolean;
  cashAccounts: { code: string; name: string; beginningCents: number; endingCents: number }[];
  problems: string[];
};

const PL_TYPES = new Set(["income", "cogs", "expense", "other_income", "other_expense"]);
const BS_TYPES = new Set(["asset", "liability", "equity"]);

type Bucket = "cash" | "depreciation" | "investing" | "financing" | "operating";

/** Which part of the statement a balance-sheet account belongs to, by its number (bible 03c ranges). */
export function cashFlowBucket(code: string): Bucket {
  const n = Number(code);
  if (n >= 10000 && n <= 10999) return "cash";
  if (n === 21900) return "depreciation";
  if (n >= 21000 && n <= 21899) return "investing";
  if ((n >= 34000 && n <= 34999) || (n >= 36000 && n <= 36999) || (n >= 40000 && n <= 49999)) return "financing";
  return "operating";
}

/**
 * Grouping so a novice sees "Inventory", not sixteen inventory sub-accounts.
 * hintUp = the sentence when the row is cash OUT; hintDown = when cash IN.
 */
function groupOf(code: string, name: string, type: string): { key: string; label: string; hintUp: string; hintDown: string } {
  const n = Number(code);
  if (n >= 20000 && n <= 20999)
    return { key: "inventory", label: "Inventory", hintUp: "You bought more stock than you sold, so cash went into inventory.", hintDown: "You sold more stock than you bought, which freed up cash." };
  if (code === "30000")
    return { key: "ap", label: "Bills you have not paid yet (accounts payable)", hintUp: "You paid down bills, which used cash.", hintDown: "Unpaid bills grew. The cash is still in the bank until you pay them." };
  if (code === "32000")
    return { key: "excise", label: "Excise tax collected, not yet paid to the state", hintUp: "You paid the state more excise than you collected in the period.", hintDown: "You are holding excise tax that belongs to the state until it is paid." };
  if (code === "32100")
    return { key: "salestax", label: "Sales tax collected, not yet paid to the state", hintUp: "You paid the state more sales tax than you collected in the period.", hintDown: "You are holding sales tax that belongs to the state until it is paid." };
  const isAsset = type === "asset";
  return {
    key: `acct_${code}`,
    label: name,
    hintUp: isAsset ? "This went up, which tied up cash." : "This went down, which used cash.",
    hintDown: isAsset ? "This went down, which freed up cash." : "This went up, which kept cash in the business.",
  };
}

const SECTION_META: Record<CfSectionKey, { title: string; plain: string }> = {
  operating: { title: "Cash from running the store (operating)", plain: "Profit, adjusted for money that changed hands at a different time from the sale or cost." },
  investing: { title: "Cash spent on equipment and property (investing)", plain: "Buying or selling long-lived things: fixtures, equipment, vehicles, building work." },
  financing: { title: "Cash from loans and owners (financing)", plain: "Borrowing and repaying loans, and money the owners put in or took out." },
};

export function buildCashFlow(input: {
  lines: readonly CfLine[];
  accounts: readonly CfAccountFact[];
  from: string;
  to: string;
}): CashFlowReport {
  const facts = new Map(input.accounts.map((a) => [a.code, a]));
  const problems: string[] = [];
  const unknown = new Set<string>();

  let plSigned = 0; // debit-positive sum of P&L lines in the period
  const periodChange = new Map<string, number>(); // balance-sheet account → signed change in period
  const cashBegin = new Map<string, number>();
  const cashEnd = new Map<string, number>();

  for (const l of input.lines) {
    const d = l.journal_date;
    if (d > input.to) continue;
    const f = facts.get(l.account_code);
    if (!f) {
      unknown.add(l.account_code);
      continue;
    }
    const signed = Math.trunc(l.debit_cents) - Math.trunc(l.credit_cents);
    const inPeriod = d >= input.from;
    if (PL_TYPES.has(f.type)) {
      if (inPeriod) plSigned += signed;
      continue;
    }
    if (!BS_TYPES.has(f.type)) continue;
    if (cashFlowBucket(f.code) === "cash") {
      cashEnd.set(f.code, (cashEnd.get(f.code) ?? 0) + signed);
      if (!inPeriod) cashBegin.set(f.code, (cashBegin.get(f.code) ?? 0) + signed);
      continue;
    }
    if (inPeriod) periodChange.set(f.code, (periodChange.get(f.code) ?? 0) + signed);
  }

  if (unknown.size > 0) {
    problems.push(
      `${unknown.size} account${unknown.size === 1 ? "" : "s"} in the ledger ${unknown.size === 1 ? "is" : "are"} missing from the chart of accounts (${[...unknown].sort().join(", ")}), so ${unknown.size === 1 ? "it was" : "they were"} left out.`,
    );
  }

  const netIncomeCents = -plSigned;

  // Cash effect of a balance-sheet change is the opposite of its debit-positive change:
  // an asset going up (debit) used cash; a liability going up (credit) kept cash.
  // hintOut is shown when the row is cash OUT (negative), hintIn when cash IN.
  const groups = new Map<string, { section: CfSectionKey; row: CfRow; hintOut: string; hintIn: string }>();
  const codes = [...periodChange.keys()].sort();
  for (const code of codes) {
    const signed = periodChange.get(code) ?? 0;
    if (signed === 0) continue;
    const f = facts.get(code) as CfAccountFact;
    const bucket = cashFlowBucket(code);
    const section: CfSectionKey = bucket === "investing" ? "investing" : bucket === "financing" ? "financing" : "operating";
    let g: { key: string; label: string; hintUp: string; hintDown: string };
    if (bucket === "depreciation") g = { key: "depreciation", label: "Depreciation (a cost that used no cash)", hintUp: "", hintDown: "Wear-and-tear on equipment is a cost on paper only, so it is added back." };
    else if (bucket === "investing") g = { key: `acct_${code}`, label: f.name, hintUp: "Bought: cash went out.", hintDown: "Sold or written off: cash came in." };
    else if (bucket === "financing")
      g =
        f.type === "equity"
          ? { key: `acct_${code}`, label: f.name, hintUp: "Owners took money out.", hintDown: "Owners put money in." }
          : { key: `acct_${code}`, label: f.name, hintUp: "Repaid: cash went out.", hintDown: "Borrowed: cash came in." };
    else g = groupOf(code, f.name, f.type);

    const cur = groups.get(g.key);
    if (cur) {
      cur.row.cents += -signed;
      cur.row.accountCodes.push(code);
      cur.row.parts.push({ code, name: f.name, cents: -signed });
    } else {
      groups.set(g.key, { section, row: { key: g.key, label: g.label, hint: "", cents: -signed, accountCodes: [code], parts: [{ code, name: f.name, cents: -signed }] }, hintOut: g.hintUp, hintIn: g.hintDown });
    }
  }

  const ORDER = ["depreciation", "inventory", "ap", "excise", "salestax"];
  const rank = (k: string) => {
    const i = ORDER.indexOf(k);
    return i === -1 ? ORDER.length : i;
  };

  const sections: CfSection[] = (["operating", "investing", "financing"] as CfSectionKey[]).map((key) => {
    const rows = [...groups.values()]
      .filter((g) => g.section === key && g.row.cents !== 0)
      .sort((a, b) => rank(a.row.key) - rank(b.row.key) || a.row.accountCodes[0].localeCompare(b.row.accountCodes[0]))
      .map((g) => ({ ...g.row, hint: g.row.cents < 0 ? g.hintOut || g.hintIn : g.hintIn || g.hintOut }));
    if (key === "operating") {
      rows.unshift({
        key: "net_income",
        label: "Net income (profit on your books)",
        hint: "Sales minus every cost, from the Profit & Loss for the same dates.",
        cents: netIncomeCents,
        accountCodes: [],
        parts: [],
      });
    }
    return { key, ...SECTION_META[key], rows, totalCents: rows.reduce((s, r) => s + r.cents, 0) };
  });

  const netChangeCents = sections.reduce((s, x) => s + x.totalCents, 0);
  const beginningCashCents = [...cashBegin.values()].reduce((a, b) => a + b, 0);
  const endingCashCents = [...cashEnd.values()].reduce((a, b) => a + b, 0);
  const cashChangeCents = endingCashCents - beginningCashCents;
  const differenceCents = netChangeCents - cashChangeCents;
  const ties = differenceCents === 0;
  if (!ties) {
    problems.push(
      `The statement does not prove: the three sections add to a different number than the change in your cash accounts (off by ${Math.abs(differenceCents / 100).toFixed(2)} dollars). Usually this means a journal that does not balance. Do not rely on this report until it is fixed.`,
    );
  }

  const cashCodes = [...new Set([...cashEnd.keys()])].sort();
  const cashAccounts = cashCodes
    .map((code) => ({ code, name: facts.get(code)?.name ?? code, beginningCents: cashBegin.get(code) ?? 0, endingCents: cashEnd.get(code) ?? 0 }))
    .filter((c) => c.beginningCents !== 0 || c.endingCents !== 0);

  return { netIncomeCents, sections, netChangeCents, beginningCashCents, endingCashCents, cashChangeCents, differenceCents, ties, cashAccounts, problems };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function cell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
function dollars(c: number): string {
  const a = Math.abs(c);
  return `${c < 0 ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

export function cashFlowToCsv(r: CashFlowReport, periodLabel: string): string {
  const rows: string[][] = [["Greenway Marijuana"], ["Statement of Cash Flows"], [periodLabel], [], ["Line", "Amount"]];
  for (const s of r.sections) {
    rows.push([s.title]);
    for (const x of s.rows) rows.push([x.label, dollars(x.cents)]);
    rows.push([`Net cash from ${s.key}`, dollars(s.totalCents)]);
  }
  rows.push(["Net change in cash", dollars(r.netChangeCents)]);
  rows.push(["Cash at the start", dollars(r.beginningCashCents)]);
  rows.push(["Cash at the end", dollars(r.endingCashCents)]);
  rows.push(["Difference (should be 0.00)", dollars(r.differenceCents)]);
  return rows.map((x) => x.map(cell).join(",")).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// THE STORY IN ONE SENTENCE — why cash differs from profit, for a novice.
// ---------------------------------------------------------------------------

function plainDollars(c: number): string {
  const a = Math.abs(c);
  return `$${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
}

/** Short names for the biggest movers, used in the summary sentence. */
const SHORT: Record<string, { in: string; out: string }> = {
  inventory: { in: "selling down inventory", out: "buying more inventory" },
  ap: { in: "bills not yet paid", out: "paying down bills" },
  excise: { in: "excise tax collected but not yet paid to the state", out: "paying excise tax owed from before" },
  salestax: { in: "sales tax collected but not yet paid to the state", out: "paying sales tax owed from before" },
  depreciation: { in: "depreciation (a paper cost)", out: "depreciation" },
};

export function cashFlowStory(r: CashFlowReport): string {
  const profit = r.netIncomeCents;
  const change = r.netChangeCents;
  const movers = r.sections
    .flatMap((s) => s.rows.map((x) => ({ ...x, section: s.key })))
    .filter((x) => x.key !== "net_income" && x.cents !== 0)
    .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))
    .slice(0, 2);
  const head = `You made ${profit < 0 ? "a loss of " : ""}${plainDollars(profit)}${profit < 0 ? "" : " profit"}, and your cash went ${change >= 0 ? "up" : "down"} by ${plainDollars(change)}.`;
  if (movers.length === 0 || Math.abs(change - profit) < 100) return head;
  const why = movers
    .map((m) => {
      const s = SHORT[m.key];
      const what = s ? (m.cents > 0 ? s.in : s.out) : m.label.toLowerCase();
      return `${what} (${m.cents > 0 ? "+" : "−"}${plainDollars(m.cents)})`;
    })
    .join(" and ");
  return `${head} The biggest reasons for the difference: ${why}.`;
}
