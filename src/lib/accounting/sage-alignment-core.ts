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
import { isStandardSageBucket } from "@/lib/accounting/sage-exports-core";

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
  custItems.push({ status: known?.has("TRANSFER") ? "ok" : known ? "do" : "verify", text: `${known?.has("TRANSFER") ? "Customer TRANSFER exists" : "Add customer TRANSFER"} (used for cash moved between your own accounts).` });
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
  return n;
}
