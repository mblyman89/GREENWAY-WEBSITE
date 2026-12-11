/**
 * src/lib/accounting/sage-history-core.ts  (SH1) — pure.
 *
 * Learns from the Sage history Michael uploaded on tab 2 so the hub can SUGGEST (never write):
 *   · which bank (Plaid account) is which Sage cash account — by matching his Sage Payments and
 *     Receipts to the bank lines we hold (same amount, within a few days);
 *   · bank rules (merchant → Sage vendor + G/L) from the same matches;
 *   · each employee's payroll account IDs from the Sage Employee List (the Employee / Company
 *     Fields he already set up in Sage);
 *   · his pay levels (regular / overtime / sick) for time tickets;
 *   · CPA-style balance checks from a trial balance / GL summary.
 * The owner inspects and approves every suggestion on the hub.
 */
import { splitCsvLine, parseCentsCell } from "@/lib/accounting/sage-helper-core";
import { merchantKeyOf, type BankDirection } from "@/lib/accounting/sage-bridge-core";
import type { SavedAccount } from "@/lib/accounting/sage-payroll-accounts-core";

const normH = (h: string) => h.toLowerCase().replace(/\s+/g, " ").trim();

function table(text: string): { head: string[]; rows: string[][] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return { head: [], rows: [] };
  return { head: splitCsvLine(lines[0]).map(normH), rows: lines.slice(1).map((l) => splitCsvLine(l)) };
}

/** "1/2/26" → "2026-01-02"; "" when not a date. */
export function mdyToIso(v: string): string {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return "";
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

const cents = (v: string): number => {
  const c = parseCentsCell(v ?? "");
  return c === null ? 0 : Number(c);
};

// ---------------------------------------------------------------------------
// 1 · Sage transactions (Payments + Receipts exports) → one entry per transaction
// ---------------------------------------------------------------------------
export type SageTxn = { date: string; cents: number; direction: BankDirection; cashAccount: string; gl: string; vendorId: string; customerId: string; ref: string };

/** Payments (money out) or Receipts (money in) export → transactions with their main G/L line. */
export function sageTxnsFromExport(kind: "payments" | "receipts", text: string): SageTxn[] {
  const { head, rows } = table(text);
  const c = (n: string) => head.indexOf(normH(n));
  const iDate = c("Date"), iCash = c("Cash Account"), iGl = c("G/L Account"), iAmt = c("Amount");
  const iPer = c("Transaction Period"), iNum = c("Transaction Number");
  const iParty = kind === "payments" ? c("Vendor ID") : c("Customer ID");
  const iRef = kind === "payments" ? c("Check Number") : c("Reference");
  if (iDate < 0 || iCash < 0 || iGl < 0 || iAmt < 0) return [];
  const groups = new Map<string, string[][]>();
  rows.forEach((r, n) => {
    const key = iPer >= 0 && iNum >= 0 && (r[iNum] ?? "").trim() ? `${r[iPer]}|${r[iNum]}` : `${r[iDate]}|${r[iRef] ?? ""}|${r[iParty] ?? ""}|${n}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  });
  const out: SageTxn[] = [];
  for (const ls of groups.values()) {
    const date = mdyToIso(ls[0][iDate] ?? "");
    if (!date) continue;
    const total = Math.abs(ls.reduce((s, r) => s + cents(r[iAmt] ?? ""), 0));
    if (total === 0) continue;
    const main = [...ls].sort((a, b) => Math.abs(cents(b[iAmt] ?? "")) - Math.abs(cents(a[iAmt] ?? "")))[0];
    const party = (ls[0][iParty] ?? "").trim();
    out.push({
      date, cents: total, direction: kind === "payments" ? "out" : "in",
      cashAccount: (ls[0][iCash] ?? "").trim(), gl: (main[iGl] ?? "").trim(),
      vendorId: kind === "payments" ? party : "", customerId: kind === "receipts" ? party : "", ref: (ls[0][iRef] ?? "").trim(),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2 · Match Sage transactions to bank lines → cash-account + bank-rule proposals
// ---------------------------------------------------------------------------
export type BankLine = { accountId: string; date: string; amountCents: number; merchant: string | null; name: string | null }; // Plaid: + = money out
export type CashProposal = { accountId: string; sageCash: string; matches: number; share: number };
export type RuleProposal = { merchantKey: string; direction: BankDirection; sageVendorId: string; gl: string; times: number; share: number; example: string };

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

export function matchHistory(txns: readonly SageTxn[], lines: readonly BankLine[], maxDays = 4): { matched: number; total: number; cash: CashProposal[]; rules: RuleProposal[] } {
  const byAmt = new Map<string, BankLine[]>();
  for (const l of lines) {
    const dir: BankDirection = l.amountCents < 0 ? "in" : "out";
    const k = `${dir}|${Math.abs(l.amountCents)}`;
    byAmt.set(k, [...(byAmt.get(k) ?? []), l]);
  }
  const used = new Set<BankLine>();
  const pairs: { t: SageTxn; l: BankLine }[] = [];
  for (const t of [...txns].sort((a, b) => a.date.localeCompare(b.date))) {
    const cands = (byAmt.get(`${t.direction}|${t.cents}`) ?? []).filter((l) => !used.has(l) && dayDiff(l.date, t.date) <= maxDays);
    if (cands.length === 0) continue;
    const best = cands.sort((a, b) => dayDiff(a.date, t.date) - dayDiff(b.date, t.date))[0];
    used.add(best);
    pairs.push({ t, l: best });
  }
  // Which Sage cash account is each bank?
  const cashCount = new Map<string, Map<string, number>>();
  for (const { t, l } of pairs) {
    if (!t.cashAccount) continue;
    const m = cashCount.get(l.accountId) ?? new Map<string, number>();
    m.set(t.cashAccount, (m.get(t.cashAccount) ?? 0) + 1);
    cashCount.set(l.accountId, m);
  }
  const cash: CashProposal[] = [];
  for (const [accountId, m] of cashCount) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    const [sageCash, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n >= 3 && n / total >= 0.6) cash.push({ accountId, sageCash, matches: n, share: Math.round((n / total) * 100) });
  }
  // Bank rules: merchant → most common vendor + G/L. Check numbers are unique, so never a rule.
  const ruleCount = new Map<string, Map<string, { n: number; ex: string }>>();
  for (const { t, l } of pairs) {
    const key = merchantKeyOf(l.merchant, l.name);
    if (!key || /^CHECK \d+$/.test(key) || /^\d+$/.test(key)) continue;
    const rk = `${key}|${t.direction}`;
    const m = ruleCount.get(rk) ?? new Map<string, { n: number; ex: string }>();
    const v = `${t.vendorId}|${t.gl}`;
    const cur = m.get(v) ?? { n: 0, ex: l.merchant || l.name || key };
    m.set(v, { n: cur.n + 1, ex: cur.ex });
    ruleCount.set(rk, m);
  }
  const rules: RuleProposal[] = [];
  for (const [rk, m] of ruleCount) {
    const [merchantKey, direction] = rk.split("|") as [string, BankDirection];
    const total = [...m.values()].reduce((a, b) => a + b.n, 0);
    const [v, { n, ex }] = [...m.entries()].sort((a, b) => b[1].n - a[1].n)[0];
    const [sageVendorId, gl] = v.split("|");
    if (!gl) continue;
    rules.push({ merchantKey, direction, sageVendorId, gl, times: n, share: Math.round((n / total) * 100), example: ex });
  }
  rules.sort((a, b) => b.times - a.times || a.merchantKey.localeCompare(b.merchantKey));
  return { matched: pairs.length, total: txns.length, cash, rules };
}

// ---------------------------------------------------------------------------
// 3 · Employee List → payroll account IDs per employee (Sage Employee / Company Fields)
// ---------------------------------------------------------------------------
const EE_KEYS: [RegExp, string][] = [[/^(fit|fed)/, "fed_income"], [/fica|soc|^ss/, "soc_sec"], [/medi/, "medicare"], [/pfl|pfml/, "wa_pfml"], [/ltc|cares/, "wa_cares"], [/l&i|lni|l & i/, "lni_ee"], [/dch|garn|child|levy/, "garnish"], [/loan|adv/, "advance"]];
const ER_KEYS: [RegExp, string][] = [[/fica|soc|^ss/, "soc_sec_er"], [/medi/, "medicare_er"], [/futa/, "futa_er"], [/sui|suta|esd/, "sui_er"], [/pfl|pfml/, "pfml_er"], [/l&i|lni|l & i/, "lni_er"]];

export type SagePayrollEmployee = { id: string; name: string; inactive: boolean; accounts: SavedAccount[]; otherFields: string[]; rates: number[] };

export function payrollFromEmployeeList(text: string): SagePayrollEmployee[] {
  const { head, rows } = table(text);
  const c = (n: string) => head.indexOf(normH(n));
  const iId = c("Employee ID"), iF = c("Employee First Name"), iL = c("Employee Last Name"), iIn = c("Inactive"), iGross = c("Pay Info-Account ID 1");
  if (iId < 0) return [];
  const out: SagePayrollEmployee[] = [];
  for (const r of rows) {
    const id = (r[iId] ?? "").trim();
    if (!id) continue;
    const accounts: SavedAccount[] = [];
    const otherFields: string[] = [];
    const have = new Set<string>();
    const gross = iGross >= 0 ? (r[iGross] ?? "").trim() : "";
    if (gross) { accounts.push({ side: "employee", field_key: "gross", liability_account: null, expense_account: gross }); have.add("employee.gross"); }
    for (let n = 1; n <= 40; n++) {
      const name = (r[c(`EmpEE Fld${n}-Calc Name`)] ?? "").trim();
      const acct = (r[c(`EmpEE Fld${n}-Account ID`)] ?? "").trim();
      if (!name) continue;
      const key = EE_KEYS.find(([re]) => re.test(name.toLowerCase()))?.[1];
      if (!key || !acct) { if (!otherFields.includes(name)) otherFields.push(name); continue; }
      if (have.has(`employee.${key}`)) continue;
      have.add(`employee.${key}`);
      accounts.push({ side: "employee", field_key: key, liability_account: acct, expense_account: null });
    }
    for (let n = 1; n <= 40; n++) {
      const name = (r[c(`EmpER Fld${n}-Calc Name`)] ?? "").trim();
      const liab = (r[c(`EmpER Fld${n}-Liab Acct ID`)] ?? "").trim();
      const exp = (r[c(`EmpER Fld${n}-Exp Acct ID`)] ?? "").trim();
      if (!name) continue;
      const key = ER_KEYS.find(([re]) => re.test(name.toLowerCase()))?.[1];
      if (!key || (!liab && !exp)) { if (!otherFields.includes(name)) otherFields.push(name); continue; }
      if (have.has(`employer.${key}`)) continue;
      have.add(`employer.${key}`);
      accounts.push({ side: "employer", field_key: key, liability_account: liab || null, expense_account: exp || null });
    }
    const rates: number[] = [];
    for (let n = 1; n <= 20; n++) { const i = c(`Pay Info-Rate/Amount ${n}`); rates.push(i >= 0 ? cents(r[i] ?? "") / 100 : 0); }
    const name = `${(r[iF] ?? "").trim()} ${(r[iL] ?? "").trim()}`.trim() || id;
    out.push({ id, name, inactive: iIn >= 0 && /^(true|yes|1)$/i.test((r[iIn] ?? "").trim()), accounts, otherFields, rates });
  }
  return out;
}

/** What each pay level means, read from the rates (level n vs level 1). */
export function payLevelSummary(emps: readonly SagePayrollEmployee[]): string | null {
  const act = emps.filter((e) => !e.inactive && e.rates[0] > 0);
  if (act.length === 0) return null;
  const ratio = (lvl: number) => {
    const rs = act.map((e) => (e.rates[lvl - 1] > 0 ? Math.round((e.rates[lvl - 1] / e.rates[0]) * 100) / 100 : 0));
    const top = [...new Set(rs)].map((x) => [x, rs.filter((y) => y === x).length] as const).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : 0;
  };
  const parts = [`level 1 = regular rate (${act.length} active employees)`];
  for (const lvl of [2, 3, 4]) {
    const r = ratio(lvl);
    if (r === 1.5) parts.push(`level ${lvl} = overtime (1.5×)`);
    else if (r === 1) parts.push(`level ${lvl} = same as regular (sick / holiday)`);
    else if (r > 0) parts.push(`level ${lvl} = ${r}× regular`);
  }
  return parts.join(", ");
}

// ---------------------------------------------------------------------------
// 4 · CPA-style checks from a trial balance / GL summary (signed balances)
// ---------------------------------------------------------------------------
export type BalanceRow = { id: string; description: string; cents: number };

/** Working Trial Balance ("Current Bal") or GL Account Summary ("Ending Balance") → balances. */
export function balancesFromReport(text: string): BalanceRow[] {
  const { head, rows } = table(text);
  const iId = head.findIndex((h) => ["account id", "account number", "account no"].includes(h));
  const iDesc = head.indexOf("account description");
  const iBal = ["current bal", "ending balance", "end bal", "balance"].map((h) => head.indexOf(h)).find((i) => i >= 0) ?? -1;
  if (iId < 0 || iBal < 0) return [];
  return rows
    .map((r) => ({ id: (r[iId] ?? "").trim(), description: (r[iDesc] ?? "").trim(), cents: cents(r[iBal] ?? "") }))
    .filter((r) => r.id && !/^total/i.test(r.id));
}

const $ = (c: number) => `${c < 0 ? "−" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function balanceFindings(rows: readonly BalanceRow[], chart: readonly { account_id: string; account_type: string | null }[]): string[] {
  if (rows.length === 0) return [];
  const type = new Map(chart.map((a) => [a.account_id.toLowerCase(), a.account_type ?? ""]));
  const out: string[] = [];
  const sum = rows.reduce((s, r) => s + r.cents, 0);
  out.push(sum === 0 ? `OK Every balance nets to $0.00 (${rows.length} accounts).` : `CHECK Balances net to ${$(sum)}, not $0.00. Sage's own report shows this total, so the books were out of balance before this period. Run Sage → File → Data Verification, then ask your CPA to find the entry (often a beginning balance).`);
  for (const r of rows) {
    const t = type.get(r.id.toLowerCase()) ?? "";
    if (/beginning balance equity/i.test(r.description) && r.cents !== 0) out.push(`CHECK ${r.id} Beginning Balance Equity holds ${$(r.cents)}. A CPA moves it to the real accounts (owner equity, loans) so it reads $0.00.`);
    else if (/^(cash|accounts receivable|inventory)$/i.test(t) && r.cents < 0) out.push(`CHECK ${r.id} ${r.description} (${t}) is negative: ${$(r.cents)}. An asset cannot be below zero; usually a posting to the wrong side or a missing deposit.`);
    else if (/payable|liabilit/i.test(t) && r.cents > 0) out.push(`CHECK ${r.id} ${r.description} (${t}) has a debit balance: ${$(r.cents)}. Usually an overpayment or a payment coded here without its bill.`);
  }
  return out.slice(0, 25);
}

export function __runSageHistoryCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL sage-history-core: " + m); n++; };
  ok(mdyToIso("1/2/26") === "2026-01-02" && mdyToIso("12/31/2025") === "2025-12-31" && mdyToIso("x") === "", "dates");
  const pay = [
    "Vendor ID,Check Number,Date,Cash Account,G/L Account,Amount,Transaction Period,Transaction Number",
    "07-PSE,ACH,1/5/26,10005-GRNWY,81001-LYMAN,100.00,29,1",
    "07-PSE,ACH,2/5/26,10005-GRNWY,81001-LYMAN,120.50,29,2",
    "03-GOOG,ACH,2/9/26,10005-GRNWY,70007-GRNWY,30.00,29,3",
    "03-GOOG,ACH,2/9/26,10005-GRNWY,70008-GRNWY,5.00,29,3",
    "01-X,6001,3/1/26,10005-GRNWY,30000-GRNWY,999.00,29,4",
  ].join("\n");
  const t = sageTxnsFromExport("payments", pay);
  ok(t.length === 4 && t[2].cents === 3500 && t[2].gl === "70007-GRNWY", "grouped by transaction, main G/L");
  const rec = sageTxnsFromExport("receipts", "Customer ID,Reference,Date,Cash Account,G/L Account,Amount,Transaction Period,Transaction Number\n05-CASH DEPOSIT,D1,1/7/26,10005-GRNWY,10000-GRNWY,-500.00,29,9\n");
  ok(rec.length === 1 && rec[0].direction === "in" && rec[0].cents === 50000, "receipts money in");
  const lines: BankLine[] = [
    { accountId: "A", date: "2026-01-06", amountCents: 10000, merchant: "Puget Sound Energy", name: null },
    { accountId: "A", date: "2026-02-04", amountCents: 12050, merchant: "Puget Sound Energy", name: null },
    { accountId: "A", date: "2026-02-10", amountCents: 3500, merchant: "Google", name: null },
    { accountId: "A", date: "2026-03-02", amountCents: 99900, merchant: null, name: "CHECK 6001" },
    { accountId: "A", date: "2026-01-07", amountCents: -50000, merchant: null, name: "DEPOSIT" },
    { accountId: "B", date: "2026-01-05", amountCents: 10001, merchant: "Other", name: null },
  ];
  const m = matchHistory([...t, ...rec], lines);
  ok(m.matched === 5 && m.total === 5, "all matched once");
  ok(m.cash.length === 1 && m.cash[0].accountId === "A" && m.cash[0].sageCash === "10005-GRNWY", "cash account inferred");
  const pse = m.rules.find((r) => r.merchantKey === "PUGET SOUND ENERGY");
  ok(!!pse && pse.times === 2 && pse.gl === "81001-LYMAN" && pse.sageVendorId === "07-PSE", "rule learned");
  ok(!m.rules.some((r) => r.merchantKey.startsWith("CHECK")), "check numbers never become rules");
  ok(m.rules.some((r) => r.merchantKey === "DEPOSIT" && r.direction === "in" && r.gl === "10000-GRNWY"), "money-in rule");
  ok(matchHistory(t, lines.slice(5), 4).cash.length === 0, "too few matches → no cash proposal");
  const emp = [
    "Employee ID,Employee First Name,Employee Last Name,Inactive,Pay Info-Account ID 1,Pay Info-Rate/Amount 1,Pay Info-Rate/Amount 2,Pay Info-Rate/Amount 3,EmpEE Fld2-Account ID,EmpEE Fld2-Calc Name,EmpEE Fld3-Account ID,EmpEE Fld3-Calc Name,EmpEE Fld5-Account ID,EmpEE Fld5-Calc Name,EmpER Fld1-Liab Acct ID,EmpER Fld1-Exp Acct ID,EmpER Fld1-Calc Name,EmpER Fld4-Liab Acct ID,EmpER Fld4-Exp Acct ID,EmpER Fld4-Calc Name",
    "ANN,ANN,LEE,FALSE,72000-G,20.00,30.00,20.00,33000-G,FIT,33001-G,FICA EE,,SICKTIME,33001-G,72003-G,FICA ER,33004-G,72006-G,WASUI ER",
    "OLD,OLD,ONE,TRUE,71000-G,0,0,0,,,,,,,,,,,,",
  ].join("\n");
  const pe = payrollFromEmployeeList(emp);
  ok(pe.length === 2 && pe[0].name === "ANN LEE" && pe[1].inactive, "employees parsed");
  const acc = (k: string) => pe[0].accounts.find((a) => a.field_key === k);
  ok(acc("gross")?.expense_account === "72000-G" && acc("fed_income")?.liability_account === "33000-G" && acc("soc_sec")?.liability_account === "33001-G", "employee fields");
  ok(acc("soc_sec_er")?.expense_account === "72003-G" && acc("sui_er")?.liability_account === "33004-G", "company fields");
  ok(pe[0].otherFields.includes("SICKTIME"), "unmapped Sage fields listed");
  ok(/level 2 = overtime/.test(payLevelSummary(pe) ?? "") && /level 3 = same as regular/.test(payLevelSummary(pe) ?? ""), "pay levels");
  const tb = balancesFromReport("Account ID,Account Description,Current Bal\n10000,CASH,100.00\n12000,ATM CASH,-50.00\n30000,AP,25.00\n39999,Beginning Balance Equity,-75.00\nTotal:,,0.00\n");
  ok(tb.length === 4, "total row skipped");
  const f = balanceFindings(tb, [{ account_id: "10000", account_type: "Cash" }, { account_id: "12000", account_type: "Cash" }, { account_id: "30000", account_type: "Accounts Payable" }]);
  ok(f[0].startsWith("OK"), "nets to zero");
  ok(f.some((x) => /12000.*negative/.test(x)) && f.some((x) => /30000.*debit balance/.test(x)) && f.some((x) => /39999 Beginning Balance Equity/.test(x)), "cpa checks");
  ok(balanceFindings(balancesFromReport("Account Number,Account Description,Ending Balance\n1,A,(10.00)\n"), [])[0].startsWith("CHECK"), "out of balance flagged");
  return n;
}
