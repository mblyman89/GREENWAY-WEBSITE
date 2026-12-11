/**
 * src/lib/accounting/sage-agent-core.ts  (A2 — Greenway Sage Agent)
 *
 * PURE. Turns the SAME Sage-format CSV the hub downloads into normalized
 * entries the Windows agent posts through the Sage 50 SDK
 * (Sage.Peachtree.API: GeneralJournalEntryFactory / ReceiptFactory). Keeping
 * the parsing here means the C# agent stays tiny and every rule is tested.
 *
 * Signs. CSV/import convention: debit = positive, credit = negative.
 *   - Journal: GeneralJournalEntryLine.Amount uses the SAME convention
 *     (positive = debit, negative = credit), so amounts pass through.
 *   - Receipts: on Receive Money, a ReceiptSalesLine.Amount is POSITIVE when
 *     it credits the G/L account (it adds to the deposit). Our CSV writes those
 *     credits as negative, so sdkAmount = -csvAmount, and the receipt total
 *     (debit to the Cash Account) = sum(sdkAmount). The agent checks Sage's
 *     computed receipt.Amount against `total` BEFORE saving (catches Sage adding
 *     its own sales tax on top of our explicit tax lines).
 */
import { splitCsvLine, parseNumericCell } from "@/lib/accounting/sage-helper-core";

export type AgentJobKind = "journal" | "receipts";

export type AgentJournalEntry = {
  type: "journal";
  date: string; // YYYY-MM-DD
  reference: string;
  lines: { account: string; description: string; amount: number }[];
};
export type AgentReceiptEntry = {
  type: "receipt";
  date: string;
  reference: string;
  customerId: string;
  paymentMethod: string;
  cashAccount: string;
  total: number;
  lines: { account: string; description: string; quantity: number; unitPrice: number; taxType: number; sdkAmount: number }[];
};
export type AgentEntry = AgentJournalEntry | AgentReceiptEntry;

export const AGENT_SOURCES = [
  { value: "sales-journal", kind: "journal", label: "Daily sales General Journal (date range)", ranged: true },
  { value: "cash-receipts", kind: "receipts", label: "Daily sales as Cash Receipts (date range)", ranged: true },
  { value: "adjustments", kind: "journal", label: "Inventory adjustments General Journal (date range)", ranged: true },
  { value: "bank-journal", kind: "journal", label: "Confirmed bank lines — General Journal (not yet exported)", ranged: false },
  { value: "bank-receipts", kind: "receipts", label: "Confirmed cash moves — Cash Receipts (not yet exported)", ranged: false },
] as const;
export type AgentSource = (typeof AGENT_SOURCES)[number]["value"];
export function agentSource(v: string) {
  return AGENT_SOURCES.find((s) => s.value === v) ?? null;
}

/** M/D/YY, MM/DD/YYYY or YYYY-MM-DD → YYYY-MM-DD (null when unreadable). */
export function toIsoDate(v: string): string | null {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return t;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const mo = Number(m[1]);
  const d = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function table(csv: string) {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter((l) => l.trim().length > 0);
  const head = (lines[0] ? splitCsvLine(lines[0]) : []).map((h) => h.trim().toLowerCase());
  const rows = lines.slice(1).map((l) => splitCsvLine(l).map((c) => c.trim()));
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = head.indexOf(n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  return { rows, col };
}

/**
 * Parse a Sage-format CSV into agent entries. Errors are per-file problems that
 * must block queueing (an unbalanced entry, an unreadable date, a missing column).
 */
export function parseAgentEntries(kind: AgentJobKind, csv: string): { entries: AgentEntry[]; errors: string[] } {
  const { rows, col } = table(csv);
  const errors: string[] = [];
  const entries: AgentEntry[] = [];
  if (kind === "journal") {
    const c = {
      date: col("Date"),
      ref: col("Reference"),
      txn: col("Transaction Number"),
      gl: col("G/L Account", "G/L Account ID"),
      desc: col("Description"),
      amt: col("Amount"),
    };
    if (c.date < 0 || c.ref < 0 || c.gl < 0 || c.amt < 0) return { entries, errors: ["Journal file is missing Date, Reference, G/L Account or Amount."] };
    let cur: AgentJournalEntry | null = null;
    let curKey = "";
    for (const [i, r] of rows.entries()) {
      const date = toIsoDate(r[c.date] ?? "");
      if (!date) {
        errors.push(`Row ${i + 2}: unreadable date "${r[c.date] ?? ""}".`);
        continue;
      }
      const amount = parseNumericCell(r[c.amt] ?? "");
      if (amount == null || amount === 0) continue;
      const key = `${date}|${r[c.ref]}|${c.txn >= 0 ? r[c.txn] : ""}`;
      if (!cur || key !== curKey) {
        cur = { type: "journal", date, reference: (r[c.ref] ?? "").slice(0, 20), lines: [] };
        curKey = key;
        entries.push(cur);
      }
      cur.lines.push({ account: r[c.gl] ?? "", description: (c.desc >= 0 ? r[c.desc] : "").slice(0, 160), amount: r2(amount) });
    }
    for (const e of entries as AgentJournalEntry[]) {
      const net = r2(e.lines.reduce((s, l) => s + l.amount, 0));
      if (net !== 0) errors.push(`Journal ${e.reference} on ${e.date} is off by ${net.toFixed(2)} (debits must equal credits).`);
      if (e.lines.some((l) => !l.account)) errors.push(`Journal ${e.reference} on ${e.date} has a line without a G/L account.`);
    }
    return { entries, errors };
  }
  const c = {
    cust: col("Customer ID"),
    ref: col("Reference"),
    date: col("Date"),
    method: col("Payment Method"),
    cash: col("Cash Account"),
    qty: col("Quantity"),
    desc: col("Description"),
    gl: col("G/L Account"),
    unit: col("Unit Price"),
    tax: col("Tax Type"),
    amt: col("Amount"),
  };
  if (c.cust < 0 || c.ref < 0 || c.date < 0 || c.cash < 0 || c.gl < 0 || c.amt < 0)
    return { entries, errors: ["Receipts file is missing Customer ID, Reference, Date, Cash Account, G/L Account or Amount."] };
  let cur: AgentReceiptEntry | null = null;
  let curKey = "";
  for (const [i, r] of rows.entries()) {
    const date = toIsoDate(r[c.date] ?? "");
    if (!date) {
      errors.push(`Row ${i + 2}: unreadable date "${r[c.date] ?? ""}".`);
      continue;
    }
    const amount = parseNumericCell(r[c.amt] ?? "");
    if (amount == null || amount === 0) continue;
    const key = `${r[c.cust]}|${r[c.ref]}|${date}|${r[c.cash]}`;
    if (!cur || key !== curKey) {
      cur = {
        type: "receipt",
        date,
        reference: (r[c.ref] ?? "").slice(0, 20),
        customerId: r[c.cust] ?? "",
        paymentMethod: c.method >= 0 ? (r[c.method] ?? "") : "",
        cashAccount: r[c.cash] ?? "",
        total: 0,
        lines: [],
      };
      curKey = key;
      entries.push(cur);
    }
    const num = (idx: number) => (idx >= 0 ? (parseNumericCell(r[idx] ?? "") ?? 0) : 0);
    cur.lines.push({
      account: r[c.gl] ?? "",
      description: (c.desc >= 0 ? r[c.desc] : "").slice(0, 160),
      quantity: num(c.qty),
      unitPrice: num(c.unit),
      taxType: Math.trunc(num(c.tax)),
      sdkAmount: r2(-amount),
    });
  }
  for (const e of entries as AgentReceiptEntry[]) {
    e.total = r2(e.lines.reduce((s, l) => s + l.sdkAmount, 0));
    if (!e.customerId) errors.push(`Receipt ${e.reference} on ${e.date} has no Customer ID.`);
    if (e.lines.some((l) => !l.account)) errors.push(`Receipt ${e.reference} on ${e.date} has a line without a G/L account.`);
  }
  return { entries, errors };
}

/** Stable per-entry key the agent records locally the moment Sage saves it. */
export function entryKey(jobId: string, index: number): string {
  return `${jobId}:${index}`;
}

export type AgentResult = { i: number; ok: boolean; error?: string };

/** Merge a new report into stored results (latest wins per index) and derive the job status. */
export function mergeResults(
  prev: AgentResult[],
  incoming: AgentResult[],
  entryCount: number,
): { results: AgentResult[]; status: "posted" | "partial" | "error"; posted: number } {
  const map = new Map<number, AgentResult>();
  for (const r of prev) map.set(r.i, r);
  for (const r of incoming) {
    if (!Number.isInteger(r.i) || r.i < 0 || r.i >= entryCount) continue;
    if (map.get(r.i)?.ok) continue; // a posted entry never flips back
    map.set(r.i, { i: r.i, ok: !!r.ok, ...(r.ok ? {} : { error: String(r.error ?? "Unknown error").slice(0, 500) }) });
  }
  const results = [...map.values()].sort((a, b) => a.i - b.i);
  const posted = results.filter((r) => r.ok).length;
  const status = posted === entryCount ? "posted" : posted > 0 ? "partial" : "error";
  return { results, status, posted };
}

/**
 * Plain-English fix for an agent error (the in-app help the owner sees). Keys
 * on the agent's friendly messages and Sage exception names.
 */
export function agentFixHint(error: string): string {
  const e = error.toLowerCase();
  if (e.includes("pending") || e.includes("not granted") || e.includes("authorization"))
    return "In Sage: File → Close Company, then reopen the company as a Sage administrator. A prompt for “Greenway Sage Agent” appears — choose “Always Allow Access”. Then click “Check Sage access” in the agent. Each NEW agent version needs this once.";
  if (e.includes("denied") || e.includes("inadequatepermission") || e.includes("sdk data access"))
    return "In Sage: Maintain → Users → Set Up Security → your user → SDK Data Access = Full. Also Options → Global → Sage Partners = Medium.";
  if (e.includes("application id") || e.includes("applicationidentifier"))
    return "The Sage application ID in the agent's settings is missing or rejected. Paste the exact ID Sage emailed you (sdk.50us@sage.com) into the agent's Settings.";
  if (e.includes("account") && e.includes("not found"))
    return "That G/L account ID does not exist in Sage. Fix it in Mappings (tab 4) or add the account in Sage (Maintain → Chart of Accounts), then Retry the batch.";
  if (e.includes("customer") && e.includes("not found"))
    return "That Customer ID does not exist in Sage. Create it in Sage (Maintain → Customers/Prospects) or fix the Customer ID in Mappings, then Retry.";
  if (e.includes("total mismatch") || e.includes("sales tax"))
    return "Sage calculated a different receipt total — usually Sage adding its own sales tax on top of our tax lines. In Sage, open that customer and set its Sales Tax Code to blank/exempt (our file already carries the tax lines), then Retry.";
  if (e.includes("period") || e.includes("closed") || e.includes("fiscal"))
    return "The date is in a closed or out-of-range Sage period. In Sage check Tasks → System → Change Accounting Period / Fiscal Years, or post with a date in the open years.";
  if (e.includes("locked") || e.includes("in use") || e.includes("exclusive") || e.includes("license"))
    return "Sage is busy (single-user task, record open, or no free license). Close that window/task in Sage; the agent retries automatically.";
  if (e.includes("validation") || e.includes("rejected the data"))
    return "Sage rejected the entry's data. Open the Sage sample check (tab 2) and compare with your own export; ask the Import Doctor with this exact message.";
  return "Ask the Import Doctor (tab 8) with this exact message, or open the agent's log (tray icon → Open log) and paste the last lines.";
}

export function __runSageAgentCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => {
    if (!c) throw new Error(`sage-agent-core: ${m}`);
    n += 1;
  };
  ok(toIsoDate("3/5/25") === "2025-03-05", "M/D/YY");
  ok(toIsoDate("03/05/2025") === "2025-03-05", "MM/DD/YYYY");
  ok(toIsoDate("2025-03-05") === "2025-03-05" && toIsoDate("13/1/25") === null, "iso + bad month");
  const gj = `Date,Reference,Number of Distributions,G/L Account,Description,Amount,Recur Number,Recur Frequency
3/5/25,BK1,2,70000,"Lowes, Inc",25.00,0,0
3/5/25,BK1,2,10200,"Lowes, Inc",-25.00,0,0
3/6/25,BK2,2,70000,x,10.00,0,0
3/6/25,BK2,2,10200,x,-9.00,0,0`;
  const j = parseAgentEntries("journal", gj);
  ok(j.entries.length === 2, "journal grouped by date+ref");
  ok((j.entries[0] as AgentJournalEntry).lines[0].description === "Lowes, Inc", "quoted comma kept");
  ok(j.errors.length === 1 && j.errors[0].includes("off by 1.00"), "unbalanced flagged");
  const old = `Date,Reference,Transaction Number,G/L Account ID,Description,Amount
2025-03-05,SALES,1,10100,Cash,100.00
2025-03-05,SALES,1,40000,Sales,-100.00
2025-03-05,SALES,2,10100,Cash,5.00
2025-03-05,SALES,2,40000,Sales,-5.00`;
  ok(parseAgentEntries("journal", old).entries.length === 2, "transaction number splits entries");
  const rc = `Customer ID,Reference,Date,Payment Method,Cash Account,Sales Tax ID,Number of Distributions,Quantity,Description,G/L Account,Unit Price,Tax Type,Amount
01-CAN,3/5/2025,3/5/25,Cash,10100,WA,2,0.00,STATE SALES TAX,23000,0.00,0,-6.50
01-CAN,3/5/2025,3/5/25,Cash,10100,WA,2,10.00,SALES,40000,10.00,1,-100.00
07-CAN,3/5/2025,3/5/25,Cash,50000,,1,0.00,COGS,12000,0.00,0,-40.00`;
  const r = parseAgentEntries("receipts", rc);
  ok(r.entries.length === 2 && r.errors.length === 0, "receipts grouped per customer");
  const e0 = r.entries[0] as AgentReceiptEntry;
  ok(e0.total === 106.5 && e0.lines[1].sdkAmount === 100 && e0.lines[1].taxType === 1, "receipt signs flipped, total");
  ok(e0.reference === "3/5/2025" && e0.cashAccount === "10100", "receipt header fields");
  const m1 = mergeResults([], [{ i: 0, ok: true }, { i: 1, ok: false, error: "x" }], 2);
  ok(m1.status === "partial" && m1.posted === 1, "partial");
  const m2 = mergeResults(m1.results, [{ i: 0, ok: false, error: "dup" }, { i: 1, ok: true }, { i: 9, ok: true }], 2);
  ok(m2.status === "posted" && m2.results.length === 2, "posted never flips; out of range ignored");
  ok(agentFixHint("Authorization was not granted in time").includes("Always Allow"), "auth hint");
  ok(agentFixHint("Sage account \"99999\" was not found").includes("Mappings"), "account hint");
  ok(agentSource("bank-receipts")?.kind === "receipts" && agentSource("nope") === null, "sources");
  return n;
}
