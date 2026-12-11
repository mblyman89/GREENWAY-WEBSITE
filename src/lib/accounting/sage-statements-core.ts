/**
 * src/lib/accounting/sage-statements-core.ts  (UX5) — pure.
 *
 * First-pass checks on Sage financial statements and payroll forms exported to CSV/Excel-as-CSV
 * (Reports & Forms → Financial Statements / Payroll). Sage report layouts vary, so this reads rows
 * by LABEL ("Total Assets", "Net Income"…) and takes the last money cell on that row (the current
 * period / year-to-date column is normally the rightmost). Findings go to the upload list and the
 * assistant, which writes the actual advice. It never guesses: missing rows are reported as INFO.
 */
import { splitCsvLine, parseCentsCell, centsToDollarString } from "@/lib/accounting/sage-helper-core";

type Row = { label: string; cents: bigint | null };

function rowsOf(text: string): Row[] {
  const out: Row[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = splitCsvLine(line).map((x) => x.trim());
    const label = c.find((x) => /[a-z]/i.test(x) && parseCentsCell(x) === null) ?? "";
    let cents: bigint | null = null;
    for (let i = c.length - 1; i >= 0; i--) {
      if (!c[i] || /%$/.test(c[i])) continue;
      const v = parseCentsCell(c[i]);
      if (v !== null) { cents = v; break; }
    }
    if (label) out.push({ label: label.toLowerCase().replace(/\s+/g, " "), cents });
  }
  return out;
}

const find = (rows: Row[], ...pats: RegExp[]) => {
  for (const p of pats) { const r = rows.find((x) => p.test(x.label) && x.cents !== null); if (r) return r.cents; }
  return null;
};
const $ = (c: bigint) => centsToDollarString(c);
const abs = (c: bigint) => (c < BigInt(0) ? -c : c);

export function analyzeStatement(kind: string, text: string): string[] | null {
  const rows = rowsOf(text);
  if (kind.startsWith("fs_") && rows.length === 0) return ["CHECK No readable rows. Export the statement from Sage as Excel or CSV (PDF can only be stored)."];
  if (kind === "fs_balance_sheet") {
    const out: string[] = [];
    const assets = find(rows, /^total assets/);
    const le = find(rows, /^total liabilities (and|&) (capital|equity)/, /^total liabilities and owner/);
    if (assets === null || le === null) out.push("INFO Could not find both “Total Assets” and “Total Liabilities & Capital” rows; ask the assistant to review it.");
    else if (assets === le) out.push(`OK Balances: total assets ${$(assets)} = liabilities + capital.`);
    else out.push(`CHECK Out of balance by ${$(assets - le)} (assets ${$(assets)} vs liabilities + capital ${$(le)}).`);
    const bbe = find(rows, /beginning balance equity/);
    if (bbe !== null && bbe !== BigInt(0)) out.push(`CHECK Beginning Balance Equity still holds ${$(bbe)}. A beginning balance is missing or wrong; move it to the right account.`);
    for (const r of rows) {
      if (r.cents === null || r.cents >= BigInt(0) || /^total|depreciation|draw|distribution|net (income|loss)|retained/.test(r.label)) continue;
      if (/cash|checking|savings|bank|inventory|payable|accrued|withh/.test(r.label)) out.push(`CHECK “${r.label}” is negative (${$(r.cents)}). Usually a posting to the wrong side or account.`);
    }
    for (const r of rows) if (r.cents && /suspense|undeposited|ask my accountant|uncategor/.test(r.label)) out.push(`CHECK “${r.label}” has ${$(r.cents)} left at period end. Clear it into the right accounts.`);
    return out.slice(0, 12);
  }
  if (kind === "fs_income_statement") {
    const out: string[] = [];
    const rev = find(rows, /^total (revenues?|income|sales)/, /^net sales/);
    const cogs = find(rows, /^total cost of (sales|goods sold)/, /^cost of (sales|goods sold)/);
    const gp = find(rows, /^gross profit/);
    const ni = find(rows, /^net (income|loss|profit)/);
    if (rev !== null) out.push(`INFO Revenue ${$(rev)}.`);
    if (rev && cogs !== null && rev !== BigInt(0)) {
      const pct = Number((cogs * BigInt(10000)) / rev) / 100;
      out.push(`INFO COGS ${$(cogs)} = ${pct.toFixed(1)}% of revenue; gross margin ${(100 - pct).toFixed(1)}%.`);
      if (pct < 30 || pct > 75) out.push("CHECK COGS percent looks unusual for a cannabis retailer (often 45–60%). Check inventory adjustments and that purchases were imported.");
      if (gp !== null && abs(rev - cogs - gp) > BigInt(100)) out.push(`CHECK Revenue − COGS (${$(rev - cogs)}) does not equal Gross Profit (${$(gp)}).`);
    } else out.push("INFO Could not find both a revenue total and a cost of sales total.");
    if (ni !== null) out.push(`INFO Net income ${$(ni)}.`);
    for (const r of rows) if (r.cents && rev && /misc|other expense|uncategor/.test(r.label) && abs(r.cents) * BigInt(50) > abs(rev)) out.push(`CHECK “${r.label}” is ${$(r.cents)} (over 2% of revenue). Split it into real accounts.`);
    for (const r of rows) if (r.cents && /draw|distribution/.test(r.label)) out.push(`CHECK “${r.label}” is on the income statement. Owner draws belong in equity, not expenses.`);
    return out.slice(0, 12);
  }
  if (kind === "fs_cash_flow") {
    const end = find(rows, /^cash (balance )?at end|^ending cash/);
    return [rows.length ? `INFO ${rows.length} rows read.` : "CHECK No rows read.", ...(end !== null ? [`INFO Ending cash ${$(end)}. It should equal the cash accounts on the balance sheet.`] : [])];
  }
  if (kind.startsWith("form_")) {
    const out = [`INFO ${rows.length} labeled rows read. The assistant compares totals across the payroll register, 941 and W-2 when they are uploaded.`];
    const gross = find(rows, /^(total )?gross( pay| wages)?$/, /total gross/, /wages, tips/);
    const fed = find(rows, /fed(eral)? (income )?(tax )?withh|^fit\b|federal income tax/);
    const ss = find(rows, /social security|soc sec|^fica ss/);
    const med = find(rows, /medicare|^fica med/);
    if (gross !== null) out.push(`INFO Gross wages ${$(gross)}.`);
    if (fed !== null) out.push(`INFO Federal income tax withheld ${$(fed)}.`);
    if (gross !== null && ss !== null) {
      const want = (abs(gross) * BigInt(62)) / BigInt(1000);
      if (abs(abs(ss) - want) * BigInt(100) > want * BigInt(5) && abs(abs(ss) - want * BigInt(2)) * BigInt(100) > want * BigInt(5)) out.push(`CHECK Social Security ${$(ss)} is not about 6.2% (or 12.4% combined) of gross ${$(gross)}. Check exempt deductions or the wage base.`);
      else out.push("OK Social Security is about 6.2% of gross (or 12.4% combined).");
    }
    if (gross !== null && med !== null) {
      const want = (abs(gross) * BigInt(145)) / BigInt(10000);
      if (abs(abs(med) - want) * BigInt(100) > want * BigInt(5) && abs(abs(med) - want * BigInt(2)) * BigInt(100) > want * BigInt(5)) out.push(`CHECK Medicare ${$(med)} is not about 1.45% (or 2.9% combined) of gross.`);
      else out.push("OK Medicare is about 1.45% of gross (or 2.9% combined).");
    }
    return out;
  }
  return null;
}

export function __runSageStatementsCoreTests(): number {
  let n = 0;
  const ok = (c: unknown, m: string) => { if (!c) throw new Error(`sage-statements-core: ${m}`); n++; };
  const bs = "Greenway,,\nCash - Checking,,\"-1,200.00\"\nInventory,,\"5,000.00\"\nTotal Assets,,\"3,800.00\"\nBeginning Balance Equity,,250.00\nTotal Liabilities & Capital,,\"3,800.00\"\n";
  const a = analyzeStatement("fs_balance_sheet", bs)!;
  ok(a.some((l) => l.startsWith("OK Balances")), "balanced");
  ok(a.some((l) => l.includes("Beginning Balance Equity")), "BBE flagged");
  ok(a.some((l) => l.includes("cash - checking") && l.startsWith("CHECK")), "negative cash flagged");
  ok(analyzeStatement("fs_balance_sheet", "Total Assets,10.00\nTotal Liabilities and Capital,9.00\n")!.some((l) => l.includes("Out of balance by")), "out of balance");
  const is = analyzeStatement("fs_income_statement", "Total Revenues,\"10,000.00\",100%\nTotal Cost of Sales,\"5,000.00\",50%\nGross Profit,\"5,000.00\"\nMiscellaneous Expense,500.00\nOwner Draws,100.00\nNet Income,\"4,400.00\"\n")!;
  ok(is.some((l) => l.includes("50.0% of revenue")), "cogs pct, ignores % column");
  ok(is.some((l) => l.includes("miscellaneous expense")), "misc flagged");
  ok(is.some((l) => l.includes("draws belong in equity")), "draws flagged");
  ok(!is.some((l) => l.includes("does not equal Gross Profit")), "gp ties");
  const f = analyzeStatement("form_941", "Gross wages,\"10,000.00\"\nSocial Security,\"1,240.00\"\nMedicare,100.00\n")!;
  ok(f.some((l) => l.startsWith("OK Social Security")), "ss combined ok");
  ok(f.some((l) => l.startsWith("CHECK Medicare")), "medicare off");
  ok(analyzeStatement("gl_export", "x") === null, "other kinds untouched");
  return n;
}
