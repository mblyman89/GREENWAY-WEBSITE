/**
 * MP1 — Sage Bridge Mappings tab brain (PURE, no I/O).
 *
 *  • buildCategoryRows: EVERY category the system knows (Types registry +
 *    live menu facts + saved map rows) as one list, each with its current
 *    bucket (saved map / identity) or an EMPTY box, plus a suggestion that is
 *    shown but never saved on its own.
 *  • suggestBucket: keyword suggestion, preferring an owner-added detailed
 *    bucket whose key/label matches the category.
 *  • checkAccount / suggestChartAccount: every mapped G/L id checked against
 *    the uploaded Sage chart (exists, active, account type fits).
 *  • mappingReadiness: one scoreboard over the whole Sage setup (chart,
 *    store accounts, buckets, categories, banks, employees, payroll accounts,
 *    vendors, tax agencies) with a link to the tab that fixes each item.
 *  • parseCategoryMapForm: bulk save parser (blank = leave as is).
 */
import { normalizeBucketKey, isValidBucketKey, isStandardSageBucket } from "@/lib/accounting/sage-exports-core";

export type ChartRow = { account_id: string; description: string; account_type: string | null; inactive: boolean };
export type BucketDef = { bucket: string; label: string; isCannabis: boolean };

const norm = (s: string) => s.trim().toLowerCase();

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

/** Keyword → standard bucket, first match wins (order matters: specific first). */
const BUCKET_WORDS: readonly [RegExp, string][] = [
  [/topical|lotion|balm|salve|bath|transdermal/, "topical"],
  [/tincture|beverage|drink|soda|shot|edible[-_ ]?liquid|liquid/, "liquid"],
  [/edible|gummy|gummies|chocolate|candy|chew|mint|capsule|baked/, "edible"],
  [/pre[-_ ]?roll|blunt|joint/, "preroll"],
  [/cartridge|cart\b|vape|disposable|concentrate|rso|rosin|resin|wax|shatter|badder|budder|hash|kief|dab|distillate|sauce|diamond/, "concentrate"],
  [/flower|bud|popcorn|shake|trim|moon ?rock|caviar|infused[-_ ]?flower/, "flower"],
  [/accessor|merch|paraphernalia|glass|pipe|lighter|battery|batteries|rolling|paper|wrap|apparel|gear|grinder|device|non[-_ ]?cannabis/, "non_cannabis"],
];

/** Suggest a bucket key for a category, or "" when nothing fits. Never saved automatically. */
export function suggestBucket(category: string, buckets: readonly BucketDef[]): string {
  const c = norm(category);
  if (!c) return "";
  const keys = new Set(buckets.map((b) => b.bucket));
  const slug = normalizeBucketKey(c);
  // 1) an owner-added detailed bucket whose key or label matches exactly
  for (const b of buckets) if (b.bucket === slug || normalizeBucketKey(b.label) === slug) return b.bucket;
  // 2) a detailed bucket whose key appears inside the category ("live resin cartridge" → cartridge)
  const detailed = buckets.filter((b) => !isStandardSageBucket(b.bucket) && b.bucket.length >= 4 && slug.includes(b.bucket)).sort((a, b) => b.bucket.length - a.bucket.length);
  if (detailed[0]) return detailed[0].bucket;
  // 3) keyword → standard bucket (only if that bucket is configured)
  for (const [re, key] of BUCKET_WORDS) if (re.test(c) && keys.has(key)) return key;
  return "";
}

export type CategoryRow = {
  source: string; // normalized key saved in sage_category_map
  label: string;
  inRegistry: boolean;
  live: boolean; // on the current menu (latest facts)
  products: number;
  bucket: string; // effective bucket ("" = not mapped)
  via: "map" | "identity" | "none";
  suggested: string; // "" when no suggestion or already mapped
  staleBucket: boolean; // saved map points at a bucket that no longer exists
};

/** One row per category in the system. Unmapped rows come first, then by label. */
export function buildCategoryRows(input: {
  registry: readonly { value: string; label: string }[];
  live: readonly { category: string; products: number }[];
  map: ReadonlyMap<string, string>;
  buckets: readonly BucketDef[];
}): CategoryRow[] {
  const keys = new Set(input.buckets.map((b) => b.bucket));
  const rows = new Map<string, CategoryRow>();
  const ensure = (raw: string, label: string): CategoryRow | null => {
    const k = norm(raw);
    if (!k) return null;
    let r = rows.get(k);
    if (!r) {
      r = { source: k, label: label.trim() || raw.trim(), inRegistry: false, live: false, products: 0, bucket: "", via: "none", suggested: "", staleBucket: false };
      rows.set(k, r);
    }
    return r;
  };
  for (const g of input.registry) { const r = ensure(g.value, g.label); if (r) { r.inRegistry = true; r.label = g.label.trim() || r.label; } }
  for (const l of input.live) { const r = ensure(l.category, l.category); if (r) { r.live = true; r.products += l.products; } }
  for (const k of input.map.keys()) ensure(k, k);
  for (const r of rows.values()) {
    const saved = input.map.get(r.source);
    const slug = normalizeBucketKey(r.source);
    if (saved) { r.bucket = saved; r.via = "map"; r.staleBucket = !keys.has(saved); }
    else if (slug && keys.has(slug)) { r.bucket = slug; r.via = "identity"; }
    if (!r.bucket || r.staleBucket) r.suggested = suggestBucket(r.label || r.source, input.buckets) || suggestBucket(r.source, input.buckets);
  }
  const unmapped = (r: CategoryRow) => (!r.bucket || r.staleBucket ? 0 : 1);
  return [...rows.values()].sort((a, b) => unmapped(a) - unmapped(b) || Number(b.live) - Number(a.live) || a.label.localeCompare(b.label));
}

/** Select value that removes a saved map row (the category falls back to identity / unmapped). */
export const CLEAR_MAPPING = "__clear";

/** Bulk form: field `cat.<source>` = bucket key. Blank fields are skipped (leave as is). */
export function parseCategoryMapForm(
  get: (name: string) => string,
  sources: readonly string[],
  validBuckets: ReadonlySet<string>,
): { ok: true; rows: { source: string; bucket: string }[]; clears: string[] } | { ok: false; errors: string[] } {
  const rows: { source: string; bucket: string }[] = [];
  const clears: string[] = [];
  const errors: string[] = [];
  for (const src of sources) {
    const v = get(`cat.${src}`).trim();
    if (!v) continue;
    if (v === CLEAR_MAPPING) { clears.push(norm(src)); continue; }
    if (!isValidBucketKey(v) || !validBuckets.has(v)) { errors.push(`"${src}": "${v}" is not one of your Sage buckets.`); continue; }
    rows.push({ source: norm(src), bucket: v });
  }
  return errors.length ? { ok: false, errors } : { ok: true, rows, clears };
}

// ---------------------------------------------------------------------------
// G/L account checks against the uploaded Sage chart
// ---------------------------------------------------------------------------

export type AccountKind = "income" | "cogs" | "inventory" | "cash" | "ap" | "liability" | "asset_or_expense" | "any";
const KIND_RE: Record<AccountKind, RegExp> = {
  income: /income/i,
  cogs: /cost of sales/i,
  inventory: /inventory/i,
  cash: /^cash$|cash/i,
  ap: /accounts payable/i,
  liability: /liabilit|payable/i,
  asset_or_expense: /inventory|cost of sales|expense|asset/i,
  any: /./,
};
const KIND_LABEL: Record<AccountKind, string> = {
  income: "Income", cogs: "Cost of Sales", inventory: "Inventory", cash: "Cash", ap: "Accounts Payable",
  liability: "a liability", asset_or_expense: "Inventory, Cost of Sales or Expense", any: "any",
};

export type AccountCheck = { state: "empty" | "ok" | "nochart" | "missing" | "inactive" | "type"; text: string };

export function checkAccount(chart: readonly ChartRow[], id: string, kind: AccountKind): AccountCheck {
  const t = id.trim();
  if (!t) return { state: "empty", text: "Not set" };
  if (chart.length === 0) return { state: "nochart", text: "Upload your chart (tab 2) to check" };
  const a = chart.find((x) => x.account_id.toLowerCase() === t.toLowerCase());
  if (!a) return { state: "missing", text: `${t} is not in your Sage chart` };
  if (a.inactive) return { state: "inactive", text: `${t} is inactive in Sage` };
  if (a.account_type && !KIND_RE[kind].test(a.account_type)) return { state: "type", text: `${a.description || t} is ${a.account_type}; expected ${KIND_LABEL[kind]}` };
  return { state: "ok", text: a.description || t };
}

/** Best active chart account of the right type whose description contains a word (earlier words score higher). */
export function suggestChartAccount(chart: readonly ChartRow[], kind: AccountKind, words: readonly string[]): string {
  let best: { id: string; score: number } | null = null;
  for (const a of chart) {
    if (a.inactive || !a.account_type || !KIND_RE[kind].test(a.account_type)) continue;
    const d = a.description.toLowerCase();
    let score = 0;
    words.forEach((w, i) => { if (d.includes(w.toLowerCase())) score = Math.max(score, 100 - i * 10); });
    if (score === 0) continue;
    if (!best || score > best.score || (score === best.score && a.account_id < best.id)) best = { id: a.account_id, score };
  }
  return best?.id ?? "";
}

// ---------------------------------------------------------------------------
// Readiness scoreboard
// ---------------------------------------------------------------------------

export type ReadyItem = { key: string; label: string; status: "ok" | "warn" | "missing"; detail: string; href: string };

export function mappingReadiness(f: {
  chartCount: number;
  storeAccounts: { label: string; check: AccountCheck }[];
  bucketChecks: { bucket: string; checks: AccountCheck[]; customersSet: boolean }[];
  categories: readonly CategoryRow[];
  banks: { total: number; mapped: number };
  employees: { total: number; mapped: number; withPayrollAccounts: number };
  expenseVendors: { total: number; mapped: number };
  taxAgencies: { excise: string; stateTax: string; localTax: string };
}): { items: ReadyItem[]; score: number } {
  const items: ReadyItem[] = [];
  const bad = (c: AccountCheck) => c.state === "empty" || c.state === "missing" || c.state === "inactive";
  items.push(f.chartCount > 0
    ? { key: "chart", label: "Sage chart uploaded", status: "ok", detail: `${f.chartCount} accounts`, href: "?tab=chart" }
    : { key: "chart", label: "Sage chart uploaded", status: "missing", detail: "Upload CHART.CSV so every account below can be checked and suggested", href: "?tab=chart" });
  const storeBad = f.storeAccounts.filter((s) => bad(s.check));
  const storeType = f.storeAccounts.filter((s) => s.check.state === "type");
  items.push({ key: "store", label: "Store-wide accounts", status: storeBad.length ? "missing" : storeType.length ? "warn" : "ok",
    detail: storeBad.length ? `Fix: ${storeBad.map((s) => s.label).join(", ")}` : storeType.length ? `Check type: ${storeType.map((s) => s.label).join(", ")}` : `${f.storeAccounts.length} set`, href: "#store" });
  const bBad = f.bucketChecks.filter((b) => b.checks.some(bad) || !b.customersSet);
  const bType = f.bucketChecks.filter((b) => b.checks.some((c) => c.state === "type"));
  items.push({ key: "buckets", label: "Category buckets (customers + G/L trio)", status: f.bucketChecks.length === 0 || bBad.length ? "missing" : bType.length ? "warn" : "ok",
    detail: f.bucketChecks.length === 0 ? "No buckets (apply 0091)" : bBad.length ? `Fix: ${bBad.map((b) => b.bucket).join(", ")}` : bType.length ? `Check type: ${bType.map((b) => b.bucket).join(", ")}` : `${f.bucketChecks.length} complete`, href: "#buckets" });
  const unm = f.categories.filter((c) => !c.bucket || c.staleBucket);
  const unmLive = unm.filter((c) => c.live);
  items.push({ key: "categories", label: "Every category mapped to a bucket", status: unmLive.length ? "missing" : unm.length ? "warn" : "ok",
    detail: unm.length ? `${unm.length} empty (${unmLive.length} on the live menu)` : `${f.categories.length} mapped`, href: "#categories" });
  const ratio = (label: string, key: string, m: number, t: number, href: string, what: string) =>
    items.push({ key, label, status: t === 0 ? "warn" : m >= t ? "ok" : m === 0 ? "missing" : "warn", detail: t === 0 ? `None yet` : `${m} of ${t} ${what}`, href });
  ratio("Bank → Sage cash account", "banks", f.banks.mapped, f.banks.total, "?tab=setup", "banks mapped");
  ratio("Employees → Sage Employee ID", "employees", f.employees.mapped, f.employees.total, "?tab=setup", "employees linked");
  ratio("Employee payroll accounts (4b)", "payroll", f.employees.withPayrollAccounts, f.employees.total, "?tab=payroll", "employees saved");
  ratio("Expense vendors → Sage Vendor ID", "vendors", f.expenseVendors.mapped, f.expenseVendors.total, "?tab=setup", "vendors linked");
  const tax = [f.taxAgencies.excise, f.taxAgencies.stateTax, f.taxAgencies.localTax].filter((x) => x.trim()).length;
  items.push({ key: "tax", label: "Tax agency IDs", status: tax === 3 ? "ok" : "missing", detail: `${tax} of 3 set`, href: "?tab=setup" });
  const score = Math.round((items.reduce((n, i) => n + (i.status === "ok" ? 1 : i.status === "warn" ? 0.5 : 0), 0) / items.length) * 100);
  return { items, score };
}

// ---------------------------------------------------------------------------
// Self-tests
// ---------------------------------------------------------------------------

export function __runSageMappingsCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL sage-mappings-core: " + m); n++; };
  const std: BucketDef[] = ["concentrate", "edible", "flower", "liquid", "non_cannabis", "preroll", "topical"].map((b) => ({ bucket: b, label: b.toUpperCase(), isCannabis: b !== "non_cannabis" }));
  ok(suggestBucket("infused-preroll-pack", std) === "preroll", "preroll pack");
  ok(suggestBucket("edible-liquid", std) === "liquid", "liquid edible");
  ok(suggestBucket("edible-solid", std) === "edible", "solid edible");
  ok(suggestBucket("disposable-cartridge", std) === "concentrate", "cart → concentrate");
  ok(suggestBucket("popcorn-bud", std) === "flower", "popcorn");
  ok(suggestBucket("paraphernalia", std) === "non_cannabis", "paraphernalia");
  ok(suggestBucket("mystery", std) === "", "no guess");
  const withCart = [...std, { bucket: "cartridge", label: "CARTRIDGES", isCannabis: true }];
  ok(suggestBucket("disposable-cartridge", withCart) === "cartridge", "detailed bucket wins");
  ok(suggestBucket("Cartridges", withCart) === "cartridge", "label match");
  const rows = buildCategoryRows({
    registry: [{ value: "flower", label: "Flower" }, { value: "edible-solid", label: "Edible (Solid)" }, { value: "rso", label: "RSO" }],
    live: [{ category: "Edible-Solid", products: 4 }, { category: "Gizmo", products: 1 }],
    map: new Map([["edible-solid", "edible"], ["old", "gone"]]),
    buckets: std,
  });
  const by = (s: string) => rows.find((r) => r.source === s)!;
  ok(rows.length === 5, "union of registry + live + map");
  ok(by("flower").via === "identity" && by("flower").bucket === "flower", "identity");
  ok(by("edible-solid").via === "map" && by("edible-solid").live && by("edible-solid").products === 4, "map + live merge");
  ok(by("rso").bucket === "" && by("rso").suggested === "concentrate", "empty box + suggestion");
  ok(by("old").staleBucket && by("old").suggested === "", "stale bucket flagged");
  ok(rows[0].bucket === "" || rows[0].staleBucket, "unmapped first");
  ok(rows.findIndex((r) => r.source === "gizmo") < rows.findIndex((r) => r.source === "rso"), "live unmapped before non-live");
  const keys = new Set(std.map((b) => b.bucket));
  const p = parseCategoryMapForm((k) => ({ "cat.rso": "concentrate", "cat.gizmo": "" } as Record<string, string>)[k] ?? "", ["rso", "gizmo"], keys);
  ok(p.ok && p.rows.length === 1 && p.rows[0].bucket === "concentrate", "parse skips blank");
  const bad = parseCategoryMapForm((k) => (k === "cat.rso" ? "nope" : ""), ["rso"], keys);
  ok(!bad.ok, "parse refuses unknown bucket");
  const cl = parseCategoryMapForm((k) => (k === "cat.old" ? CLEAR_MAPPING : ""), ["old"], keys);
  ok(cl.ok && cl.clears[0] === "old" && cl.rows.length === 0, "parse clears");
  const chart: ChartRow[] = [
    { account_id: "40000", description: "Sales - Flower", account_type: "Income", inactive: false },
    { account_id: "50000", description: "COGS Flower", account_type: "Cost of Sales", inactive: false },
    { account_id: "10000", description: "Cash on Hand", account_type: "Cash", inactive: false },
    { account_id: "10100", description: "Old cash", account_type: "Cash", inactive: true },
  ];
  ok(checkAccount(chart, "", "income").state === "empty", "empty");
  ok(checkAccount([], "x", "income").state === "nochart", "no chart");
  ok(checkAccount(chart, "40000", "income").state === "ok", "ok");
  ok(checkAccount(chart, "99999", "income").state === "missing", "missing");
  ok(checkAccount(chart, "10100", "cash").state === "inactive", "inactive");
  ok(checkAccount(chart, "50000", "income").state === "type", "type mismatch");
  ok(suggestChartAccount(chart, "cash", ["cash on hand"]) === "10000", "suggest skips inactive");
  ok(suggestChartAccount(chart, "income", ["nothing"]) === "", "no suggestion");
  const r = mappingReadiness({
    chartCount: 4,
    storeAccounts: [{ label: "Cash on hand", check: { state: "ok", text: "" } }],
    bucketChecks: [{ bucket: "flower", checks: [{ state: "ok", text: "" }], customersSet: true }],
    categories: rows,
    banks: { total: 2, mapped: 2 }, employees: { total: 3, mapped: 1, withPayrollAccounts: 0 }, expenseVendors: { total: 0, mapped: 0 },
    taxAgencies: { excise: "WA_LCB01", stateTax: "WA_DOR01", localTax: "" },
  });
  const it = (k: string) => r.items.find((i) => i.key === k)!;
  ok(it("categories").status === "missing", "live unmapped → missing");
  ok(it("employees").status === "warn" && it("payroll").status === "missing", "ratios");
  ok(it("tax").status === "missing" && it("banks").status === "ok", "tax + banks");
  ok(r.score > 0 && r.score < 100, "score");
  return n;
}
