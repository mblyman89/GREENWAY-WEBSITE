/**
 * src/lib/accounting/sage-payroll-accounts-core.ts   (PS3) — pure.
 *
 * PER-EMPLOYEE SAGE PAYROLL ACCOUNTS, the way Sage 50 does it.
 * Maintain Employees has two windows:
 *   - Employee Fields: one G/L account per field the employee pays (Gross = the wage
 *     account; withholdings = the liability each is held in).
 *   - Company Fields: the employer's share - a liability AND an expense account each.
 * This lists those fields for a Washington employer, and suggests an account ID for
 * each from the owner's uploaded Sage chart (sage_accounts), using the account type
 * Sage exported plus words in the description. Suggestions only: nothing is saved
 * until the owner clicks save, and our own ledger keeps using the labor roles (0188).
 */

export type PayrollSide = "employee" | "employer";
export type PayrollFieldDef = {
  readonly key: string;
  readonly side: PayrollSide;
  /** Sage's default field name, as shown in Maintain Default Payroll Fields. */
  readonly sageName: string;
  readonly label: string;
  /** Employee-side fields hold ONE account (liability, or the wage expense for gross). */
  readonly needsLiability: boolean;
  readonly needsExpense: boolean;
  /** Description words that point at the right account, strongest first. */
  readonly liabilityWords: readonly string[];
  readonly expenseWords: readonly string[];
};

const L = (key: string, sageName: string, label: string, words: string[]): PayrollFieldDef =>
  ({ key, side: "employee", sageName, label, needsLiability: true, needsExpense: false, liabilityWords: words, expenseWords: [] });
const ER = (key: string, sageName: string, label: string, liab: string[], exp: string[]): PayrollFieldDef =>
  ({ key, side: "employer", sageName, label, needsLiability: true, needsExpense: true, liabilityWords: liab, expenseWords: exp });

export const PAYROLL_FIELDS: readonly PayrollFieldDef[] = [
  { key: "gross", side: "employee", sageName: "Gross", label: "Gross wages (where this person's pay is expensed)", needsLiability: false, needsExpense: true, liabilityWords: [], expenseWords: ["wage", "salar", "payroll", "labor"] },
  L("fed_income", "Fed_Income", "Federal income tax withheld", ["federal", "fit", "withh", "payroll tax"]),
  L("soc_sec", "Soc_Sec", "Social Security withheld", ["fica", "social", "soc sec", "payroll tax"]),
  L("medicare", "Medicare", "Medicare withheld", ["medicare", "fica", "payroll tax"]),
  L("wa_pfml", "WA_PFML", "WA Paid Family & Medical Leave withheld", ["pfml", "paid leave", "family", "state payroll", "payroll tax"]),
  L("wa_cares", "WA_Cares", "WA Cares (long-term care) withheld", ["wa cares", "ltc", "long term", "long-term", "state payroll", "payroll tax"]),
  L("lni_ee", "L&I_EE", "L&I employee share withheld", ["l&i", "l & i", "labor and industr", "industrial", "workers comp", "state payroll"]),
  L("garnish", "Garnish", "Garnishments withheld", ["garnish", "child support", "levy"]),
  L("advance", "Advance", "Employee advance repaid", ["advance", "employee receivable", "loan"]),
  ER("soc_sec_er", "Soc_Sec_ER", "Social Security (employer)", ["fica", "social", "soc sec", "payroll tax"], ["payroll tax", "fica", "social", "employer tax"]),
  ER("medicare_er", "Medicare_ER", "Medicare (employer)", ["medicare", "fica", "payroll tax"], ["payroll tax", "medicare", "fica", "employer tax"]),
  ER("futa_er", "FUTA_ER", "Federal unemployment (FUTA)", ["futa", "federal unemploy", "payroll tax"], ["futa", "unemploy", "payroll tax"]),
  ER("sui_er", "SUI_ER", "WA unemployment (ESD)", ["sui", "suta", "esd", "state unemploy", "unemploy", "payroll tax"], ["sui", "suta", "esd", "unemploy", "payroll tax"]),
  ER("pfml_er", "WA_PFML_ER", "WA Paid Leave employer share", ["pfml", "paid leave", "state payroll", "payroll tax"], ["pfml", "paid leave", "payroll tax"]),
  ER("lni_er", "L&I_ER", "L&I employer share", ["l&i", "l & i", "labor and industr", "industrial", "workers comp", "state payroll"], ["l&i", "workers comp", "industrial", "insurance", "payroll tax"]),
];

export const isPayrollFieldKey = (side: PayrollSide, key: string) => PAYROLL_FIELDS.some((f) => f.side === side && f.key === key);

export type ChartRow = { account_id: string; description: string; account_type: string | null; inactive: boolean };
export type CostLean = "cogs" | "expense";

const isLiability = (t: string | null) => /liabilit|payable/i.test(t ?? "");
const isCogs = (t: string | null) => /cost of sales/i.test(t ?? "");
const isExpense = (t: string | null) => /^expenses?$/i.test((t ?? "").trim());

function wordScore(desc: string, words: readonly string[]): number {
  const d = desc.toLowerCase();
  let best = 0;
  words.forEach((w, i) => { if (d.includes(w)) best = Math.max(best, 100 - i * 10); });
  return best;
}

/** Best account for one slot, or null when nothing in the chart plausibly fits. */
export function suggestAccount(chart: readonly ChartRow[], field: PayrollFieldDef, slot: "liability" | "expense", lean: CostLean): string | null {
  const words = slot === "liability" ? field.liabilityWords : field.expenseWords;
  let best: { id: string; score: number } | null = null;
  for (const a of chart) {
    if (a.inactive) continue;
    let typeOk: boolean;
    if (slot === "liability") typeOk = field.key === "advance" ? !isLiability(a.account_type) : isLiability(a.account_type) || a.account_type === null;
    else if (field.key === "gross") typeOk = lean === "cogs" ? isCogs(a.account_type) : isExpense(a.account_type) || a.account_type === null;
    else typeOk = isExpense(a.account_type) || a.account_type === null;
    if (!typeOk) continue;
    const score = wordScore(a.description, words) + (a.account_type ? 5 : 0);
    if (score < 50) continue;
    if (!best || score > best.score || (score === best.score && a.account_id < best.id)) best = { id: a.account_id, score };
  }
  return best?.id ?? null;
}

export type SavedAccount = { side: PayrollSide; field_key: string; liability_account: string | null; expense_account: string | null };
export type PlanRow = {
  field: PayrollFieldDef;
  liability: string; expense: string;
  liabilitySuggested: boolean; expenseSuggested: boolean;
};

/** Saved values win; otherwise the suggestion is pre-filled and flagged. */
export function planAccounts(chart: readonly ChartRow[], saved: readonly SavedAccount[], lean: CostLean): PlanRow[] {
  return PAYROLL_FIELDS.map((field) => {
    const s = saved.find((x) => x.side === field.side && x.field_key === field.key);
    const sl = field.needsLiability ? suggestAccount(chart, field, "liability", lean) : null;
    const se = field.needsExpense ? suggestAccount(chart, field, "expense", lean) : null;
    return {
      field,
      liability: s?.liability_account ?? sl ?? "",
      expense: s?.expense_account ?? se ?? "",
      liabilitySuggested: !s?.liability_account && !!sl,
      expenseSuggested: !s?.expense_account && !!se,
    };
  });
}

/** Risk note for the wage account choice vs the person's labor role (owner decides; never blocks). */
export function grossRiskNote(chart: readonly ChartRow[], grossAccount: string, role: { neverInventoriable: boolean; costClass: string } | null): { level: "ok" | "caution" | "high"; text: string } | null {
  const a = chart.find((x) => x.account_id === grossAccount);
  if (!a || !isCogs(a.account_type)) return null;
  if (!role) return { level: "caution", text: "Wages go to a Cost of Sales account, but this person has no labor role on file. Under §280E only acquisition labor (receiving, collecting product) can be inventory; add their role on Payroll setup so the split is documented." };
  if (role.neverInventoriable) return { level: "high", text: "High risk: this person's labor role (selling/admin) can never be cost of goods sold under §280E (Patients Mutual, 151 T.C. 176). An examiner samples these first. Keep it only if you accept that risk." };
  if (role.costClass === "cogs_allocable") return { level: "caution", text: "Allowed for acquisition labor, but only the documented share. If this person also sells, Sage cannot split one paycheck; consider an expense account here and a journal entry for the documented COGS share." };
  return { level: "ok", text: "Matches this person's labor role." };
}

export type AccountsForm = { side: PayrollSide; field_key: string; liability_account: string | null; expense_account: string | null }[];

/** Parse the posted form. Unknown IDs are refused when a chart is loaded. */
export function parseAccountsForm(get: (name: string) => string, chartIds: ReadonlySet<string>): { ok: true; rows: AccountsForm } | { ok: false; errors: string[] } {
  const rows: AccountsForm = [];
  const errors: string[] = [];
  const check = (v: string, what: string): string | null => {
    const t = v.trim();
    if (t === "") return null;
    if (t.length > 15) { errors.push(`${what}: "${t}" is longer than Sage's 15 characters.`); return null; }
    if (chartIds.size > 0 && !chartIds.has(t)) { errors.push(`${what}: "${t}" is not in your uploaded Sage chart.`); return null; }
    return t;
  };
  for (const f of PAYROLL_FIELDS) {
    const liab = f.needsLiability ? check(get(`${f.side}.${f.key}.liability`), `${f.sageName} liability`) : null;
    const exp = f.needsExpense ? check(get(`${f.side}.${f.key}.expense`), `${f.sageName} expense`) : null;
    rows.push({ side: f.side, field_key: f.key, liability_account: liab, expense_account: exp });
  }
  return errors.length ? { ok: false, errors } : { ok: true, rows };
}

export function __runSagePayrollAccountsCoreTests(): number {
  let n = 0;
  const ok = (c: unknown, m: string) => { if (!c) throw new Error(`sage-payroll-accounts-core: ${m}`); n++; };
  const chart: ChartRow[] = [
    { account_id: "23400", description: "Federal Payroll Taxes Payable", account_type: "Other Current Liabilities", inactive: false },
    { account_id: "23500", description: "FICA Payable", account_type: "Other Current Liabilities", inactive: false },
    { account_id: "23700", description: "SUI / ESD Payable", account_type: "Other Current Liabilities", inactive: false },
    { account_id: "23800", description: "L&I Payable", account_type: "Other Current Liabilities", inactive: false },
    { account_id: "23900", description: "PFML Payable", account_type: "Other Current Liabilities", inactive: false },
    { account_id: "50500", description: "Labor - Receiving", account_type: "Cost of Sales", inactive: false },
    { account_id: "72000", description: "Wages Expense", account_type: "Expenses", inactive: false },
    { account_id: "72500", description: "Payroll Tax Expense", account_type: "Expenses", inactive: false },
    { account_id: "72600", description: "Old wages", account_type: "Expenses", inactive: true },
    { account_id: "14000", description: "Employee Advances", account_type: "Other Current Assets", inactive: false },
  ];
  const f = (side: PayrollSide, k: string) => PAYROLL_FIELDS.find((x) => x.side === side && x.key === k)!;
  ok(suggestAccount(chart, f("employee", "gross"), "expense", "expense") === "72000", "gross -> wages expense");
  ok(suggestAccount(chart, f("employee", "gross"), "expense", "cogs") === "50500", "gross (cogs lean) -> cost of sales labor");
  ok(suggestAccount(chart, f("employee", "soc_sec"), "liability", "expense") === "23500", "soc sec -> FICA payable");
  ok(suggestAccount(chart, f("employee", "fed_income"), "liability", "expense") === "23400", "FIT -> federal payable");
  ok(suggestAccount(chart, f("employer", "sui_er"), "liability", "expense") === "23700", "SUI -> ESD payable");
  ok(suggestAccount(chart, f("employer", "sui_er"), "expense", "expense") === "72500", "SUI expense -> payroll tax expense");
  ok(suggestAccount(chart, f("employer", "lni_er"), "liability", "expense") === "23800", "L&I");
  ok(suggestAccount(chart, f("employee", "advance"), "liability", "expense") === "14000", "advance -> receivable (asset)");
  ok(suggestAccount(chart, f("employee", "garnish"), "liability", "expense") === null, "no garnish account -> no guess");
  const plan = planAccounts(chart, [{ side: "employee", field_key: "gross", liability_account: null, expense_account: "50500" }], "expense");
  const g = plan.find((p) => p.field.key === "gross")!;
  ok(g.expense === "50500" && !g.expenseSuggested, "saved wins over suggestion");
  ok(plan.find((p) => p.field.key === "soc_sec")!.liabilitySuggested, "suggestion flagged");
  ok(grossRiskNote(chart, "50500", { neverInventoriable: true, costClass: "nondeductible_280e" })!.level === "high", "selling role in COGS is high risk");
  ok(grossRiskNote(chart, "72000", { neverInventoriable: true, costClass: "nondeductible_280e" }) === null, "expense account has no note");
  ok(grossRiskNote(chart, "50500", null)!.level === "caution", "no role -> caution");
  const ids = new Set(chart.map((c) => c.account_id));
  const bad = parseAccountsForm((k) => (k === "employee.gross.expense" ? "99999" : ""), ids);
  ok(!bad.ok, "unknown account refused when chart loaded");
  const good = parseAccountsForm((k) => (k === "employer.sui_er.liability" ? " 23700 " : ""), ids);
  ok(good.ok && good.rows.find((r) => r.field_key === "sui_er")!.liability_account === "23700", "trimmed and kept");
  ok(parseAccountsForm((k) => (k === "employee.gross.expense" ? "ANY" : ""), new Set()).ok, "no chart -> any ID accepted");
  ok(PAYROLL_FIELDS.filter((x) => x.side === "employer").every((x) => x.needsExpense && x.needsLiability), "employer fields need both");
  return n;
}
