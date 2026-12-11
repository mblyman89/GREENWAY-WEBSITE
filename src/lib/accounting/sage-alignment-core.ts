/**
 * AL1 — Sage alignment plan (PURE, no I/O).
 *
 * Compares what the uploaded Sage files PROVE exists in Sage (chart, vendor list, employee list,
 * the customers used in a Receive Money sample, the fields in a payroll register) with what the
 * back office is set up to send, and returns a step-by-step to-do list grouped by the Sage screen
 * where each step is done. Nothing here guesses: when no upload proves a thing exists, the step
 * says "verify" instead of "add".
 *
 * Also proposes MORE DETAIL: live menu categories that currently share a broad bucket can get
 * their own bucket, with the next free account IDs in the owner's own numbering.
 */
import { splitCsvLine } from "@/lib/accounting/sage-helper-core";
import { PAYROLL_FIELDS } from "@/lib/accounting/sage-payroll-accounts-core";
import { isStandardSageBucket, GJ_IMPORT_HEADER } from "@/lib/accounting/sage-exports-core";
import { TIME_HEADER } from "@/lib/accounting/sage-bridge-core";

export type ChartRow = { account_id: string; description: string; account_type: string | null; inactive: boolean };
export type Bucket = { bucket: string; label: string; salesCustomerId: string; cogsCustomerId: string; glSales: string; glCogs: string; glInventory: string; isCannabis: boolean };
export type StepItem = { status: "do" | "verify" | "ok"; text: string };
export type PlanStep = { key: string; title: string; where: string; why: string; items: StepItem[] };

export type AlignmentInput = {
  uploads: { chart: boolean; vendorList: boolean; employeeList: boolean; receiptsSample: boolean; payrollRegister: boolean };
  chart: readonly ChartRow[];
  sageVendorIds: readonly string[] | null; // null = no vendor list uploaded
  sageEmployeeIds: readonly string[] | null;
  sampleCustomerIds: readonly string[] | null; // customers seen in an uploaded Receive Money sample
  payrollHeaders: readonly string[] | null; // headers of an uploaded payroll register (CSV)
  buckets: readonly Bucket[];
  storeAccounts: readonly { label: string; id: string; type: string }[]; // type = expected Sage account type
  taxAgencies: { excise: string; stateTax: string; localTax: string; taxIdCannabis: string; taxIdOther: string };
  vendors: readonly { name: string; sageId: string | null; kind: string }[];
  employees: readonly { name: string; sageId: string | null }[];
  payrollAccountIds: readonly string[]; // every account ID saved on tab 4b
  banks: readonly { label: string; cash: string | null }[];
  categories: readonly { label: string; source: string; bucket: string; live: boolean; products: number }[];
  /** SH1: evidence from the rest of the uploads (all optional). */
  history?: {
    gjHeaders: readonly string[] | null; // General Journal export header (even with no entries)
    timeHeaders: readonly string[] | null; // Time Tickets export header
    timeUsed: boolean; // the time export had rows
    activityItem: string; // tab 3 setting
    payLevels: string | null; // e.g. "level 1 = regular …"
    receiptMethods: readonly string[] | null; // Payment Method values in the Receive Money sample
    balanceFindings: readonly string[]; // CHECK lines from trial balance / GL summary / balance sheet
  };
  /** SP1: credit cards, employee/vendor completeness, forms and the go-live audit (all optional). */
  extra?: {
    cards: readonly { label: string; mask: string; cash: string | null; balanceCents: number | null; lines: number }[];
    chartBalances: readonly { id: string; cents: number }[]; // Sage ending balances (trial balance / GL summary)
    employeeSync: { fills: number; people: number; diffs: readonly string[]; sageMissing: readonly string[]; notInSage: readonly string[] } | null;
    vendors3Plus: { total: number; unlinked: number } | null;
    forms: { uploaded: readonly string[]; crossCheck: readonly string[] };
    audit: readonly { label: string; ok: boolean; fix: string }[];
  };
};

const up = (s: string) => s.trim().toUpperCase();
const normH = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Customer IDs used in a Receive Money sample (column "Customer ID"). */
export function customerIdsFromSample(text: string): string[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = splitCsvLine(lines[0]).map(normH);
  const i = head.indexOf("customerid");
  if (i < 0) return [];
  const out = new Set<string>();
  for (const l of lines.slice(1)) { const v = (splitCsvLine(l)[i] ?? "").trim(); if (v) out.add(v); }
  return [...out];
}

/** First row (headers) of a CSV. */
export function csvHeaders(text: string): string[] {
  const first = text.replace(/^\uFEFF/, "").split(/\r?\n/).find((l) => l.trim());
  return first ? splitCsvLine(first).map((h) => h.trim()).filter(Boolean) : [];
}

/** Next unused ID after `from` in the same numbering (50006-GRNWY → 50007-GRNWY), skipping `used`. */
export function nextFreeId(from: string, used: ReadonlySet<string>): string {
  const m = /^(\d+)(.*)$/.exec(from.trim());
  if (!m) return "";
  const width = m[1].length;
  let n = Number(m[1]);
  for (let k = 0; k < 500; k++) {
    n += 1;
    const id = `${String(n).padStart(width, "0")}${m[2]}`;
    if (!used.has(id.toLowerCase())) return id;
  }
  return "";
}

/** Highest ID in a series (by leading number), used as the start for new detailed accounts. */
function highest(ids: readonly string[]): string {
  return [...ids].filter((x) => /^\d/.test(x)).sort((a, b) => Number(/^\d+/.exec(b)![0]) - Number(/^\d+/.exec(a)![0]))[0] ?? "";
}

const customerId = (prefix: "01" | "07", label: string) => `${prefix}-${up(label).replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()}`.slice(0, 20);

export function buildAlignmentPlan(f: AlignmentInput): { steps: PlanStep[]; counts: { do: number; verify: number; ok: number } } {
  const steps: PlanStep[] = [];
  const chartBy = new Map(f.chart.map((a) => [a.account_id.toLowerCase(), a]));
  const used = new Set(f.chart.map((a) => a.account_id.toLowerCase()));

  // 0 · Evidence
  const missingUploads = [
    !f.uploads.chart && "Chart of Accounts (CHART.CSV) as “Sage Chart of Accounts”",
    !f.uploads.vendorList && "Vendor List as “Sage Vendor List”",
    !f.uploads.employeeList && "Employee List as “Sage Employee List”",
    !f.uploads.receiptsSample && "a Receive Money export as “Sage sample export — Receive Money” (shows which customers exist)",
    !f.uploads.payrollRegister && "a Payroll Register as CSV (shows which payroll fields exist)",
  ].filter((x): x is string => !!x);
  steps.push({
    key: "uploads", title: "Give the advisor the full picture", where: "Back office → Sage Bridge → tab 2 (From Sage)",
    why: "Every step below is checked against your uploads. Without a file, the step can only say “verify”.",
    items: missingUploads.length ? missingUploads.map((t) => ({ status: "do" as const, text: `Upload ${t}.` })) : [{ status: "ok", text: "All five Sage files are uploaded." }],
  });

  steps.push({ key: "backup", title: "Back up Sage first", where: "Sage → File → Back Up", why: "Every change below is reversible only from a backup.", items: [{ status: "do", text: "Make a backup and do the steps on it first if you prefer to test." }] });

  // 1 · Chart of accounts
  const chartItems: StepItem[] = [];
  const need = new Map<string, { label: string; type: string }>();
  for (const s of f.storeAccounts) if (s.id.trim()) need.set(s.id.trim(), { label: s.label, type: s.type });
  for (const b of f.buckets) {
    if (b.glSales) need.set(b.glSales, { label: `${b.label} sales`, type: "Income" });
    if (b.glCogs) need.set(b.glCogs, { label: `${b.label} cost of sales`, type: "Cost of Sales" });
    if (b.glInventory) need.set(b.glInventory, { label: `${b.label} inventory`, type: "Inventory" });
  }
  for (const b of f.banks) if (b.cash) need.set(b.cash, { label: `${b.label} (bank)`, type: "Cash" });
  for (const id of f.payrollAccountIds) if (id && !need.has(id)) need.set(id, { label: "payroll account (tab 4b)", type: "the type you chose" });
  for (const [id, n] of need) {
    const a = chartBy.get(id.toLowerCase());
    if (!f.uploads.chart) chartItems.push({ status: "verify", text: `${id} — ${n.label} (${n.type})` });
    else if (!a) chartItems.push({ status: "do", text: `Add ${id} “${n.label}”, Account Type ${n.type}.` });
    else if (a.inactive) chartItems.push({ status: "do", text: `Re-activate ${id} (${a.description}); it is used for ${n.label}.` });
  }
  if (f.uploads.chart && chartItems.length === 0) chartItems.push({ status: "ok", text: `All ${need.size} accounts the back office uses exist and are active.` });
  steps.push({ key: "chart", title: "Accounts the back office posts to", where: "Sage → Maintain → Chart of Accounts", why: "An import fails on any account ID Sage does not have, or one marked inactive.", items: chartItems });

  // 2 · Customers (sales by category)
  const custItems: StepItem[] = [];
  const known = f.sampleCustomerIds ? new Set(f.sampleCustomerIds.map(up)) : null;
  for (const b of f.buckets) {
    for (const [cid, what] of [[b.salesCustomerId, "sales"], [b.cogsCustomerId, "cost of sales"]] as const) {
      if (!cid) { custItems.push({ status: "do", text: `${b.label}: no ${what} customer set. Fill it on Mappings → Sage category buckets, then add it in Sage.` }); continue; }
      if (known && known.has(up(cid))) continue;
      custItems.push({ status: known ? "do" : "verify", text: `${known ? "Add" : "Make sure you have"} customer ${cid} (${b.label} ${what}).` });
    }
  }
  const own05 = f.sampleCustomerIds?.filter((c) => /^05-/.test(c)) ?? [];
  if (!known?.has("TRANSFER") && own05.length) custItems.push({ status: "verify", text: `Cash moves: you already use ${own05.slice(0, 4).join(", ")}. Type one of them in the \u201cSage Customer ID for cash moves\u201d box on tab 7 instead of creating TRANSFER.` });
  else custItems.push({ status: known?.has("TRANSFER") ? "ok" : known ? "do" : "verify", text: `${known?.has("TRANSFER") ? "Customer TRANSFER exists" : "Add customer TRANSFER"} (used for cash moved between your own accounts).` });
  steps.push({ key: "customers", title: "Customers that carry each category", where: "Sage → Maintain → Customers/Prospects", why: "Daily sales import as Receive Money per category customer (01-…); cost of sales as 07-… .", items: custItems });

  // 3 · Sales taxes
  steps.push({
    key: "tax", title: "Sales tax agencies and codes", where: "Sage → Maintain → Sales Taxes → Sales Tax Agencies / Sales Tax Codes",
    why: "Receipts carry a Sales Tax ID; Sage refuses an ID it does not know. These cannot be read from an upload, so check them.",
    items: [
      { status: "verify", text: `Agencies exist: ${[f.taxAgencies.excise, f.taxAgencies.stateTax, f.taxAgencies.localTax].filter(Boolean).join(", ") || "(none set on tab 3)"}.` },
      { status: "verify", text: `Sales Tax Codes exist (8 characters or fewer): ${[f.taxAgencies.taxIdCannabis, f.taxAgencies.taxIdOther].filter(Boolean).join(", ") || "(none set on Mappings)"}.` },
    ],
  });

  // 4 · Vendors
  const vItems: StepItem[] = [];
  const sv = f.sageVendorIds ? new Set(f.sageVendorIds.map(up)) : null;
  for (const v of f.vendors) {
    if (!v.sageId) { if (v.kind !== "cannabis") vItems.push({ status: "do", text: `${v.name}: give it a Sage Vendor ID (tab 3), add it in Sage if it is not there.` }); continue; }
    if (sv && !sv.has(up(v.sageId))) vItems.push({ status: "do", text: `Add vendor ${v.sageId} (${v.name}).` });
  }
  if (!sv) vItems.push({ status: "verify", text: "Upload the Vendor List to check every linked Sage Vendor ID." });
  if (vItems.length === 0) vItems.push({ status: "ok", text: "Every linked vendor exists in Sage." });
  steps.push({ key: "vendors", title: "Vendors", where: "Sage → Maintain → Vendors", why: "Purchases and bill payments import against a Vendor ID.", items: vItems.slice(0, 40) });

  // 5 · Employees + payroll fields
  const eItems: StepItem[] = [];
  const se = f.sageEmployeeIds ? new Set(f.sageEmployeeIds.map(up)) : null;
  for (const e of f.employees) {
    if (!e.sageId) eItems.push({ status: "do", text: `${e.name}: add in Sage (or link the existing one on tab 3), then save the Sage Employee ID.` });
    else if (se && !se.has(up(e.sageId))) eItems.push({ status: "do", text: `Add employee ${e.sageId} (${e.name}).` });
  }
  if (!se) eItems.push({ status: "verify", text: "Upload the Employee List to check every linked Sage Employee ID." });
  const heads = f.payrollHeaders?.map(normH) ?? null;
  for (const p of PAYROLL_FIELDS) {
    if (p.key === "gross" || p.key === "advance" || p.key === "garnish") continue;
    const seen = heads ? heads.some((h) => h.includes(normH(p.sageName))) : false;
    if (!seen) eItems.push({ status: heads ? "do" : "verify", text: `Payroll field ${p.sageName} (${p.label}) in Maintain → Default Payroll Fields.` });
  }
  if (eItems.length === 0) eItems.push({ status: "ok", text: "Every employee and payroll field is in place." });
  eItems.push({ status: "verify", text: "For each employee, type the account IDs from tab 4b into Maintain → Employees → Employee Fields / Company Fields." });
  steps.push({ key: "employees", title: "Employees and payroll fields", where: "Sage → Maintain → Employees & Sales Reps / Default Payroll Fields", why: "Time tickets import by Employee ID; Washington payroll needs the PFML, WA Cares and L&I fields.", items: eItems });

  // 6 · Back office side
  const unmapped = f.categories.filter((c) => !c.bucket && c.live);
  const bo: StepItem[] = [];
  if (unmapped.length) bo.push({ status: "do", text: `Map ${unmapped.length} live categor${unmapped.length === 1 ? "y" : "ies"} to a bucket on tab 4 · Mappings: ${unmapped.slice(0, 8).map((c) => c.label).join(", ")}${unmapped.length > 8 ? "…" : ""}.` });
  const noCash = f.banks.filter((b) => !b.cash);
  if (noCash.length) bo.push({ status: "do", text: `Set the Sage cash account for ${noCash.map((b) => b.label).join(", ")} on tab 3.` });
  if (bo.length === 0) bo.push({ status: "ok", text: "The back office side is complete." });
  steps.push({ key: "backoffice", title: "Finish the back office side", where: "Back office → Sage Bridge", why: "Sage can only receive what the back office knows where to send.", items: bo });

  // SH1 · General Journal, time tickets, payment methods, CPA clean-up
  const h = f.history;
  if (h) {
    const missingOf = (heads: readonly string[] | null, ours: string) => heads ? ours.split(",").filter((x) => !heads.map(normH).includes(normH(x))) : null;
    const gjMissing = missingOf(h.gjHeaders, GJ_IMPORT_HEADER);
    const gj: StepItem[] = [];
    if (gjMissing === null) gj.push({ status: "verify", text: "Export File \u2192 Select Import/Export \u2192 General Ledger \u2192 General Journal (any dates, even with no entries) and upload it as \u201cSage sample export \u2014 General Journal\u201d; the header row proves the template." });
    else if (gjMissing.length) gj.push({ status: "do", text: `In the General Journal import template, Fields tab, tick (Show): ${gjMissing.join(", ")}.` });
    else gj.push({ status: "ok", text: "Your General Journal template has every field we send. Having no entries this year is fine." });
    gj.push({ status: "verify", text: "Import template Options tab: tick \u201cFirst row contains headings\u201d. Each entry's rows share a Date and Reference and add up to 0.00 (debits positive, credits negative); we build them that way." });
    gj.push({ status: "verify", text: "What we send as General Journal: bank lines you code without a Sage vendor (tab 5), and stock adjustments. A CPA also uses it for month-end entries: depreciation, loan interest/principal splits, owner draws, and moving Beginning Balance Equity to the right accounts." });
    steps.push({ key: "gj", title: "General Journal imports", where: "Sage \u2192 File \u2192 Select Import/Export \u2192 General Ledger \u2192 General Journal", why: "The General Journal carries every entry that is not a sale, bill or check. Sage maps columns by position, so the template must match our file.", items: gj });

    const tMissing = missingOf(h.timeHeaders, TIME_HEADER);
    const tt: StepItem[] = [];
    tt.push({ status: "verify", text: "Time & Billing needs Sage 50 Premium Accounting or higher (Tasks \u2192 Time/Expense \u2192 Time Tickets). If that menu is missing, tickets cannot be imported; type hours into Payroll Entry from tab 7 instead." });
    tt.push({ status: h.activityItem ? "ok" : "do", text: h.activityItem ? `Activity item ${h.activityItem} is set on tab 3; make sure it exists in Sage with Item Class \u201cActivity item\u201d.` : "Sage \u2192 Maintain \u2192 Inventory Items: add item ID HOURS, Item Class \u201cActivity item\u201d, description \u201cHours worked\u201d, billing rate 0. Then type HOURS as the time-ticket item on tab 3." });
    tt.push({ status: "do", text: "Sage \u2192 Maintain \u2192 Employees \u2192 Pay Info: for each hourly employee set Pay Method to \u201cHourly \u2013 Time Ticket Hours\u201d. With any other method Payroll Entry ignores the tickets." });
    tt.push({ status: "verify", text: `Pay level: we send level 1.${h.payLevels ? ` Your Sage: ${h.payLevels}.` : ""} Overtime stays a Payroll Entry decision (level 2).` });
    if (tMissing === null) tt.push({ status: "verify", text: "Upload a Time Tickets export (any dates) so the template can be checked." });
    else if (tMissing.length) tt.push({ status: "do", text: `In the Time Tickets import template, tick (Show): ${tMissing.join(", ")}.` });
    else tt.push({ status: "ok", text: `Your Time Tickets template has every field we send${h.timeUsed ? "" : " (no tickets yet, which is expected)"}.` });
    tt.push({ status: "verify", text: "Every employee in the export needs a Sage Employee ID saved on tab 3 (Recorded by uses the same ID)." });
    steps.push({ key: "time", title: "Time tickets (first time)", where: "Sage \u2192 Maintain \u2192 Inventory Items / Employees, then File \u2192 Select Import/Export \u2192 Time/Expense", why: "Our time clock already has every punch. Time tickets carry those hours into Sage Payroll Entry so nobody retypes them.", items: tt });

    const pm: StepItem[] = [];
    const methods = h.receiptMethods?.map(up) ?? null;
    for (const m of ["Cash", "Check", "Transfer"]) {
      if (methods && methods.includes(up(m))) continue;
      pm.push({ status: methods ? "do" : "verify", text: `Add Receipt payment method \u201c${m}\u201d (Maintain \u2192 Default Information \u2192 Customer Defaults \u2192 Payment Methods).` });
    }
    pm.push({ status: "verify", text: "Vendor payment methods Check, Electronic and Cash exist (your Payments export already uses them)." });
    if (pm.length === 1 && methods) pm.unshift({ status: "ok", text: "Every receipt payment method we send already exists." });
    steps.push({ key: "methods", title: "Payment methods", where: "Sage \u2192 Maintain \u2192 Default Information \u2192 Customer / Vendor Defaults \u2192 Payment Methods", why: "An import row with a payment method Sage does not know is rejected.", items: pm });

    if (h.balanceFindings.length) steps.push({ key: "cpa", title: "Clean-up a CPA would do first", where: "Sage \u2192 General Journal (with your CPA)", why: "These come from your uploaded Trial Balance / GL summary / Balance Sheet. Fixing them makes Sage's statements trustworthy before more detail flows in.", items: h.balanceFindings.slice(0, 12).map((t) => ({ status: "do" as const, text: t.replace(/^CHECK\s+/, "") })) });
  }

  // SP1 · Credit cards, people, vendors, forms, go-live audit
  const x = f.extra;
  if (x) {
    const cc: StepItem[] = [];
    const liab = f.chart.filter((a) => !a.inactive && /credit card|master ?card|visa|amex|card/i.test(a.description));
    const okType = (a: ChartRow | undefined) => !!a && /other current liab|credit card/i.test(a.account_type ?? "");
    const cardTaken = new Set(used);
    for (const c of x.cards) {
      const a = c.cash ? chartBy.get(c.cash.toLowerCase()) : undefined;
      const owed = c.balanceCents !== null ? `$${(c.balanceCents / 100).toFixed(2)}` : "unknown";
      if (!c.cash) {
        const words = (c.label.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !["card", "credit", "preferred", "anywhere"].includes(w));
        const guess = liab.find((l) => okType(l) && words.some((w) => l.description.toLowerCase().includes(w)) && !x.cards.some((o) => o.cash?.toLowerCase() === l.account_id.toLowerCase()));
        const newId = nextFreeId(highest(f.chart.filter((r) => /^37\d{3}/.test(r.account_id)).map((r) => r.account_id)) || "37009-GRNWY", cardTaken);
        if (newId) cardTaken.add(newId.toLowerCase());
        const name = c.label.replace(/[®\u00a0]/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 30);
        cc.push({ status: "do", text: `${c.label} ••${c.mask} (${c.lines} bank lines, owes ${owed}): give it its own Sage account.${guess ? ` If ${guess.account_id} “${guess.description}” is this card, use it.` : ""} Otherwise in Sage → Maintain → Chart of Accounts add ${newId || "a new 37xxx ID"} “${name}”, Account Type “Other Current Liabilities”. Then type that ID as this card's account on tab 3 (bank cash accounts).` });
      } else if (!a) cc.push({ status: "do", text: `${c.label}: account ${c.cash} is not in your Sage chart. Add it (Other Current Liabilities) or fix the ID on tab 3.` });
      else if (!okType(a)) cc.push({ status: "do", text: `${c.label} posts to ${a.account_id} “${a.description}”, Account Type ${a.account_type}. Change the Account Type to “Other Current Liabilities” in Sage (Maintain → Chart of Accounts). A card set up as Accounts Payable mixes with your vendor bills and breaks the Aged Payables report.` });
      else {
        cc.push({ status: "ok", text: `${c.label} → ${a.account_id} “${a.description}”.` });
        const bal = x.chartBalances.find((b) => b.id.toLowerCase() === a.account_id.toLowerCase());
        if (bal && c.balanceCents !== null && Math.abs(Math.abs(bal.cents) - c.balanceCents) > 100) cc.push({ status: "do", text: `${a.account_id} shows $${(Math.abs(bal.cents) / 100).toFixed(2)} in Sage but the card owes ${owed} today (Plaid). After the card lines are imported, reconcile it (Tasks → Account Reconciliation) against the latest statement; post any gap with your CPA.` });
      }
    }
    for (const a of f.chart.filter((r) => !r.inactive && /credit card|master ?card/i.test(r.description) && /accounts payable/i.test(r.account_type ?? ""))) {
      if (!x.cards.some((c) => c.cash?.toLowerCase() === a.account_id.toLowerCase())) cc.push({ status: "verify", text: `${a.account_id} “${a.description}” is typed Accounts Payable. Cards are Other Current Liabilities; if it is a personal card, keep it out of Greenway's books (move it to the owner's own file or mark it inactive once it is zero).` });
    }
    if (x.cards.length) {
      cc.push({ status: "verify", text: "How each card line goes to Sage (built for you): a purchase on the card = DR the expense, CR the card account (General Journal). A refund = the reverse. Paying the card from checking = DR card, CR checking, sent once even though both accounts show it." });
      cc.push({ status: "verify", text: "Interest and annual fees: code them on tab 5 to an Interest Expense / Bank Charges account, never to the card itself. Personal purchases on a business card: code them to Owner Withdrawals (41000-GRNWY), not an expense." });
      cc.push({ status: "verify", text: "Starting point: post the card's balance on the day before the first line we send (DR Beginning Balance Equity / CR the card) so Sage starts from the true balance. Your CPA can confirm the date." });
      steps.push({ key: "cards", title: "Credit cards (set up once)", where: "Sage → Maintain → Chart of Accounts, then back office tab 3 and tab 5", why: "A credit card is money you owe, so in Sage it is a liability account. Every card purchase is an expense paid with that debt, and every payment from checking reduces it. Set up this way, the card balance in Sage matches the statement.", items: cc });
    }

    if (x.employeeSync) {
      const es: StepItem[] = [];
      const e = x.employeeSync;
      if (e.fills) es.push({ status: "do", text: `${e.fills} blank detail${e.fills === 1 ? "" : "s"} for ${e.people} employee${e.people === 1 ? "" : "s"} can be filled from Sage in one click: tab 3 → “Employee details from Sage”.` });
      for (const d of e.diffs.slice(0, 15)) es.push({ status: "do", text: d });
      for (const d of e.sageMissing.slice(0, 10)) es.push({ status: "do", text: `In Sage (Maintain → Employees): ${d}` });
      for (const n of e.notInSage.slice(0, 10)) es.push({ status: "do", text: `${n} is active here but not in your Sage Employee List. Add them in Sage (same name, Employee ID), re-export the list and upload it.` });
      if (es.length === 0) es.push({ status: "ok", text: "Every employee matches between Sage and the back office." });
      steps.push({ key: "people", title: "Employee details in sync", where: "Back office tab 3 + Sage → Maintain → Employees", why: "W-2s, W-4 withholding and time tickets all depend on the same person looking the same in both places.", items: es });
    }

    if (x.vendors3Plus) {
      const v = x.vendors3Plus;
      steps.push({ key: "vendors3", title: "Business vendors (03- and above)", where: "Back office tab 3 → Sage lists", why: "Bank lines are coded to a vendor; a vendor with its Sage ID goes to Sage as a Payment instead of a journal line.", items: [v.unlinked ? { status: "do", text: `${v.unlinked} of ${v.total} active 03-and-above Sage vendors are not in the back office yet. Tab 3 → “Add all 03-and-above vendors” adds them with their Sage ID, address and phone in one click.` } : { status: "ok", text: `All ${v.total} active 03-and-above vendors are linked.` }] });
    }

    const fm: StepItem[] = [];
    const want: [string, string][] = [["form_941", "Form 941 for each quarter (Reports & Forms → Forms → Federal Payroll Forms)"], ["form_w2", "W-2 / W-3 for last year"], ["form_payroll_register", "Payroll Register for the same period"]];
    for (const [k, label] of want) if (!x.forms.uploaded.includes(k)) fm.push({ status: "verify", text: `Upload ${label} on tab 2 (PDF is fine; it is read).` });
    for (const l of x.forms.crossCheck) fm.push({ status: l.startsWith("OK") ? "ok" : "do", text: l.replace(/^OK\s+/, "") });
    if (fm.length) steps.push({ key: "forms", title: "Payroll forms agree with each other", where: "Back office tab 2", why: "Gross wages and withholding on the payroll register, the 941s and the W-3 must agree; a gap means a check was changed after filing.", items: fm });

    if (x.audit.length) steps.push({ key: "golive", title: "Ready to send? (go-live audit)", where: "Back office → Sage Bridge", why: "Every item must be green before the first file goes to Sage. Each red item says where to fix it.", items: x.audit.map((a) => ({ status: a.ok ? "ok" as const : "do" as const, text: a.ok ? a.label : `${a.label} — ${a.fix}` })) });
  }

  // 7 · More detail (optional)
  const detail: StepItem[] = [];
  const salesSeries = highest(f.buckets.map((b) => b.glSales).filter(Boolean));
  const cogsSeries = highest(f.buckets.map((b) => b.glCogs).filter(Boolean));
  const invSeries = highest(f.buckets.map((b) => b.glInventory).filter(Boolean));
  const taken = new Set(used);
  for (const b of f.buckets) { for (const x of [b.glSales, b.glCogs, b.glInventory]) if (x) taken.add(x.toLowerCase()); }
  let s = salesSeries, c = cogsSeries, i = invSeries;
  const bucketKeys = new Set(f.buckets.map((b) => b.bucket));
  const byBucket = new Map<string, typeof f.categories[number][]>();
  for (const cat of f.categories) if (cat.bucket && cat.live && isStandardSageBucket(cat.bucket) && cat.bucket !== "non_cannabis") byBucket.set(cat.bucket, [...(byBucket.get(cat.bucket) ?? []), cat]);
  for (const [bucket, cats] of byBucket) {
    if (cats.length < 2) continue;
    for (const cat of cats.sort((a, b) => b.products - a.products)) {
      if (normH(cat.label) === normH(bucket) || bucketKeys.has(cat.source.replace(/[^a-z0-9]+/g, "_"))) continue;
      s = s ? nextFreeId(s, taken) : ""; c = c ? nextFreeId(c, taken) : ""; i = i ? nextFreeId(i, taken) : "";
      [s, c, i].forEach((x) => x && taken.add(x.toLowerCase()));
      detail.push({ status: "do", text: `${cat.label} (${cat.products} products, now inside ${up(bucket)}): in Sage add accounts ${s || "sales…"} “${cat.label} sales” (Income), ${c || "cogs…"} “${cat.label} cost of sales” (Cost of Sales), ${i || "inv…"} “${cat.label} inventory” (Inventory) and customers ${customerId("01", cat.label)} / ${customerId("07", cat.label)}; then add it as a new bucket on tab 4 and map the category to it.` });
      if (detail.length >= 15) break;
    }
    if (detail.length >= 15) break;
  }
  if (detail.length === 0) detail.push({ status: "ok", text: "Every live category already has its own bucket, or shares one with nothing else." });
  steps.push({ key: "detail", title: "Optional: send more detail to Sage", where: "Sage → Maintain → Chart of Accounts + Customers, then back office tab 4", why: "Each category that gets its own bucket shows as its own sales, cost of sales and inventory line in Sage. The IDs follow your own numbering and skip IDs already in your chart. Do these only after every step above is complete.", items: detail });

  const all = steps.flatMap((x) => x.items);
  return { steps, counts: { do: all.filter((x) => x.status === "do").length, verify: all.filter((x) => x.status === "verify").length, ok: all.filter((x) => x.status === "ok").length } };
}

/** Plain-text version for the advisor chat context. */
export function planAsText(steps: readonly PlanStep[]): string {
  return steps.map((s, n) => [`${n + 1}. ${s.title} — ${s.where}`, ...s.items.map((i) => `   [${i.status.toUpperCase()}] ${i.text}`)].join("\n")).join("\n");
}

export function __runSageAlignmentCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL sage-alignment-core: " + m); n++; };
  ok(nextFreeId("50006-GRNWY", new Set(["50007-grnwy"])) === "50008-GRNWY", "skip used");
  ok(nextFreeId("0099", new Set()) === "0100", "width kept");
  ok(nextFreeId("ABC", new Set()) === "", "non numeric");
  ok(customerIdsFromSample("Customer ID,Amount\n01-FLOWER,5\n01-FLOWER,6\n07-FLOWER,1\n").length === 2, "customers deduped");
  ok(csvHeaders("\uFEFFA, B ,C\n1,2,3").join("|") === "A|B|C", "headers");
  const flower: Bucket = { bucket: "flower", label: "FLOWER", salesCustomerId: "01-FLOWER", cogsCustomerId: "07-FLOWER", glSales: "50002-GRNWY", glCogs: "60002-GRNWY", glInventory: "20002-GRNWY", isCannabis: true };
  const conc: Bucket = { ...flower, bucket: "concentrate", label: "CONCENTRATE", salesCustomerId: "01-CONCENTRATE", cogsCustomerId: "", glSales: "50000-GRNWY", glCogs: "60000-GRNWY", glInventory: "20000-GRNWY" };
  const base: AlignmentInput = {
    uploads: { chart: true, vendorList: true, employeeList: false, receiptsSample: true, payrollRegister: true },
    chart: [
      { account_id: "50002-GRNWY", description: "Flower sales", account_type: "Income", inactive: false },
      { account_id: "60002-GRNWY", description: "Flower cogs", account_type: "Cost of Sales", inactive: true },
      { account_id: "50000-GRNWY", description: "Conc sales", account_type: "Income", inactive: false },
      { account_id: "50003-GRNWY", description: "Taken", account_type: "Income", inactive: false },
    ],
    sageVendorIds: ["03-LOWES"], sageEmployeeIds: null, sampleCustomerIds: ["01-FLOWER", "07-FLOWER"],
    payrollHeaders: ["Employee ID", "Fed_Income", "Soc_Sec", "Medicare", "WA_PFML"],
    buckets: [flower, conc], storeAccounts: [{ label: "Cash on hand", id: "10000-GRNWY", type: "Cash" }],
    taxAgencies: { excise: "WA_LCB01", stateTax: "WA_DOR01", localTax: "", taxIdCannabis: "WACANN", taxIdOther: "" },
    vendors: [{ name: "Lowes", sageId: "03-LOWES", kind: "business" }, { name: "Rent Co", sageId: null, kind: "business" }, { name: "Grower", sageId: null, kind: "cannabis" }, { name: "PSE", sageId: "03-PSE", kind: "business" }],
    employees: [{ name: "Ann", sageId: null }, { name: "Bob", sageId: "BOB" }],
    payrollAccountIds: ["23400"], banks: [{ label: "Checking", cash: null }],
    categories: [
      { label: "Cartridge", source: "cartridge", bucket: "concentrate", live: true, products: 30 },
      { label: "RSO", source: "rso", bucket: "concentrate", live: true, products: 5 },
      { label: "Flower", source: "flower", bucket: "flower", live: true, products: 90 },
      { label: "Gizmo", source: "gizmo", bucket: "", live: true, products: 2 },
    ],
  };
  const r = buildAlignmentPlan(base);
  const step = (k: string) => r.steps.find((x) => x.key === k)!;
  const has = (k: string, re: RegExp) => step(k).items.some((i) => re.test(i.text));
  ok(has("uploads", /Employee List/) && !has("uploads", /Vendor List as/), "missing uploads only");
  ok(has("chart", /Re-activate 60002-GRNWY/) && has("chart", /Add 10000-GRNWY/) && has("chart", /Add 23400/), "chart add/reactivate");
  ok(!has("chart", /50002-GRNWY/), "existing account not listed");
  ok(has("customers", /01-CONCENTRATE/) && has("customers", /no cost of sales customer/) && !has("customers", /Add customer 01-FLOWER/), "customers");
  ok(has("customers", /Add customer TRANSFER/), "transfer");
  ok(has("vendors", /Rent Co/) && !has("vendors", /Grower/) && has("vendors", /Add vendor 03-PSE/), "vendors");
  ok(step("employees").items.some((i) => i.status === "verify" && /Employee List/.test(i.text)) && has("employees", /Ann/), "employees verify w/o list");
  ok(has("employees", /WA_Cares/) && !has("employees", /Payroll field WA_PFML /), "payroll fields from register headers");
  ok(has("backoffice", /Gizmo/) && has("backoffice", /Checking/), "back office");
  ok(has("detail", /Cartridge .*50004-GRNWY.*60003-GRNWY.*20003-GRNWY.*01-CARTRIDGE/), "detail proposal skips taken IDs");
  ok(has("detail", /RSO .*50005-GRNWY/), "second proposal continues numbering");
  const noChart = buildAlignmentPlan({ ...base, uploads: { ...base.uploads, chart: false }, sampleCustomerIds: null });
  ok(noChart.steps.find((x) => x.key === "chart")!.items.every((i) => i.status === "verify"), "no chart → verify");
  ok(noChart.steps.find((x) => x.key === "customers")!.items.every((i) => i.status !== "do" || /no cost of sales/.test(i.text)), "no sample → verify");
  ok(r.counts.do > 0 && r.counts.verify > 0, "counts");
  ok(/\[DO\]/.test(planAsText(r.steps)), "text");
  // SH1: history-driven steps
  const hx = buildAlignmentPlan({ ...base, sampleCustomerIds: ["01-FLOWER", "05-CASH DEPOSIT"], history: { gjHeaders: ["Date", "Reference", "Number of Distributions", "G/L Account", "Description", "Amount", "Recur Number", "Recur Frequency"], timeHeaders: ["Employee/Vendor", "Ticket Date"], timeUsed: false, activityItem: "", payLevels: "level 1 = regular rate", receiptMethods: ["Cash", "Check"], balanceFindings: ["CHECK 12000 ATM CASH is negative"] } });
  const hs = (k: string, re: RegExp) => !!hx.steps.find((x) => x.key === k)?.items.some((i) => re.test(i.text));
  ok(hs("gj", /every field we send/) && hs("time", /add item ID HOURS/) && hs("time", /tick \(Show\): .*Activity Item ID/), "gj ok, time setup");
  ok(hs("methods", /Transfer/) && !hs("methods", /\u201cCash\u201d \(/), "only missing receipt methods");
  ok(hs("cpa", /^12000 ATM CASH/) && hs("customers", /05-CASH DEPOSIT/), "cpa + own cash-move customer");
  ok(!r.steps.some((x) => x.key === "gj"), "no history → no new steps");
  // SP1: credit cards, people, vendors, forms, go-live audit
  const card = (cash: string | null) => ({ label: "Citi Diamond Preferred Card", mask: "7977", cash, balanceCents: 816459, lines: 511 });
  const cx = (cards: ReturnType<typeof card>[], chartAdd: ChartRow[] = []) => buildAlignmentPlan({ ...base, chart: [...base.chart, ...chartAdd], extra: {
    cards, chartBalances: [{ id: "37009-GRNWY", cents: -2458840 }],
    employeeSync: { fills: 12, people: 4, diffs: ["Hourly rate: back office $18.75, Sage $22.00."], sageMissing: ["Zach: e-mail"], notInSage: ["New Hire"] },
    vendors3Plus: { total: 200, unlinked: 180 }, forms: { uploaded: ["form_payroll_register"], crossCheck: ["Gross wages differ: A vs B"] },
    audit: [{ label: "Chart of accounts loaded", ok: true, fix: "" }, { label: "Bank cash accounts", ok: false, fix: "tab 3" }],
  } });
  const cs = (p: ReturnType<typeof buildAlignmentPlan>, k: string, re: RegExp) => !!p.steps.find((x) => x.key === k)?.items.some((i) => re.test(i.text));
  const ap: ChartRow = { account_id: "37000-OTHER", description: "CITI CREDIT CARD", account_type: "Accounts Payable", inactive: false };
  const ocl: ChartRow = { account_id: "37009-GRNWY", description: "CITI MASTER CARD", account_type: "Other Current Liabilities", inactive: false };
  const c1 = cx([card(null)], [ap, ocl]);
  ok(cs(c1, "cards", /37010-GRNWY .*Other Current Liabilities/) && cs(c1, "cards", /If 37009-GRNWY/), "unmapped card → new liability id + reuse hint");
  ok(cs(c1, "cards", /37000-OTHER .*typed Accounts Payable/), "card typed AP flagged");
  ok(cs(cx([card("37000-OTHER")], [ap]), "cards", /Change the Account Type/), "mapped to AP account → fix type");
  ok(cs(cx([card("37009-GRNWY")], [ocl]), "cards", /reconcile it/), "balance gap → reconcile");
  ok(cs(c1, "people", /12 blank details/) && cs(c1, "people", /New Hire is active here/) && cs(c1, "vendors3", /180 of 200/), "people + vendors");
  ok(cs(c1, "forms", /Form 941/) && !cs(c1, "forms", /Payroll Register for/) && cs(c1, "golive", /Bank cash accounts — tab 3/), "forms + audit");
  return n;
}
