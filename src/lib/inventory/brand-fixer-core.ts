/**
 * src/lib/inventory/brand-fixer-core.ts  (VB S3)
 *
 * Pure view logic for the "Vendors & brands" fixer page
 * (/admin/inventory/brands): parse the URL filters, filter and sort one
 * vendor's lots, group the brand counts, build links. No I/O.
 */
import { brandKey } from "@/lib/promotions/brand-match-core";

export const BRAND_FIXER_PATH = "/admin/inventory/brands";
export const BRAND_FIXER_PAGE_SIZE = 300;

export type FixerShow = "missing" | "all" | "brand";
export type FixerFilter = {
  vendorId: string | null;
  show: FixerShow;
  /** Brand id when show = "brand". */
  brandId: string | null;
  onHandOnly: boolean;
  q: string;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f-]{36}$/i;

export function parseFixerFilter(sp: Raw): FixerFilter {
  const v = one(sp.vendor).trim();
  const vendorId = v === "none" || UUID.test(v) ? v : null;
  const b = one(sp.brand).trim();
  const showRaw = one(sp.show).trim();
  const show: FixerShow = showRaw === "all" ? "all" : showRaw === "brand" && UUID.test(b) ? "brand" : "missing";
  const stock = one(sp.stock).trim();
  const page = Math.max(1, Math.min(1000, Number.parseInt(one(sp.page), 10) || 1));
  return { vendorId, show, brandId: show === "brand" ? b : null, onHandOnly: stock !== "all", q: one(sp.q).trim().slice(0, 80), page };
}

export function fixerHref(f: Partial<FixerFilter> & { msg?: string; err?: string }): string {
  const p = new URLSearchParams();
  if (f.vendorId) p.set("vendor", f.vendorId);
  if (f.show && f.show !== "missing") p.set("show", f.show);
  if (f.show === "brand" && f.brandId) p.set("brand", f.brandId);
  if (f.onHandOnly === false) p.set("stock", "all");
  if (f.q) p.set("q", f.q);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  if (f.msg) p.set("msg", f.msg);
  if (f.err) p.set("err", f.err);
  const s = p.toString();
  return s ? `${BRAND_FIXER_PATH}?${s}` : BRAND_FIXER_PATH;
}

export type FixerRowIn = { id: string; productName: string | null; brandId: string | null; onHand: number; status: string };

/** Which lots the table shows, in name order. */
export function filterFixerLots<T extends FixerRowIn>(lots: readonly T[], f: FixerFilter): T[] {
  const q = brandKey(f.q);
  const out = lots.filter((l) => {
    if (f.onHandOnly && !(l.onHand > 0)) return false;
    if (f.show === "missing" && l.brandId) return false;
    if (f.show === "brand" && l.brandId !== f.brandId) return false;
    if (q && !brandKey(l.productName).includes(q)) return false;
    return true;
  });
  return out.sort((a, b) => (a.productName ?? "").localeCompare(b.productName ?? "") || a.id.localeCompare(b.id));
}

/** Brand counts for the vendor (on hand lots), "no brand" first, then by count. */
export function brandCounts(lots: readonly FixerRowIn[], names: ReadonlyMap<string, string>, onHandOnly: boolean): { brandId: string | null; name: string; count: number }[] {
  const m = new Map<string | null, number>();
  for (const l of lots) {
    if (onHandOnly && !(l.onHand > 0)) continue;
    m.set(l.brandId, (m.get(l.brandId) ?? 0) + 1);
  }
  return [...m.entries()]
    .map(([brandId, count]) => ({ brandId, name: brandId ? names.get(brandId) ?? "Unknown brand" : "No brand", count }))
    .sort((a, b) => (a.brandId === null ? -1 : b.brandId === null ? 1 : b.count - a.count || a.name.localeCompare(b.name)));
}

/** Parse the brand choice on the assign form: an existing id, a new name, or "clear". */
export function parseBrandChoice(form: { brand_id?: unknown; new_brand?: unknown }):
  | { kind: "existing"; id: string }
  | { kind: "new"; name: string }
  | { kind: "clear" }
  | { kind: "error"; error: string } {
  const id = String(form.brand_id ?? "").trim();
  const name = String(form.new_brand ?? "").replace(/\s+/g, " ").trim();
  if (name) {
    if (name.length > 80) return { kind: "error", error: "That brand name is too long (80 characters at most)." };
    if (!brandKey(name)) return { kind: "error", error: "That brand name has no letters or numbers." };
    return { kind: "new", name };
  }
  if (id === "__clear__") return { kind: "clear" };
  if (UUID.test(id)) return { kind: "existing", id };
  return { kind: "error", error: "Pick a brand (or type a new one) first." };
}

/**
 * VB S6 (R1, R4): the "products without a brand" health line on the
 * inventory page. On-hand lots only (what the register can sell). A lot with
 * no vendor counts separately, it needs the owner (vendor is owner-only).
 * The worst vendor is linked straight into the fixer.
 */
export function missingBrandSummary(
  lots: readonly { brand_id?: string | null; vendor_id?: string | null; on_hand_qty?: number | string | null }[],
): { missing: number; noVendor: number; topVendorId: string | null; topVendorCount: number } {
  let missing = 0;
  let noVendor = 0;
  const per = new Map<string, number>();
  for (const l of lots) {
    if (!(Number(l.on_hand_qty ?? 0) > 0)) continue;
    if (!l.vendor_id) noVendor += 1;
    if (l.brand_id) continue;
    missing += 1;
    if (l.vendor_id) per.set(l.vendor_id, (per.get(l.vendor_id) ?? 0) + 1);
  }
  let topVendorId: string | null = null;
  let topVendorCount = 0;
  for (const [v, n] of per) if (n > topVendorCount || (n === topVendorCount && topVendorId !== null && v < topVendorId)) [topVendorId, topVendorCount] = [v, n];
  return { missing, noVendor, topVendorId, topVendorCount };
}

/**
 * VB S6: where a product row links. A key with a PUBLISHED card opens the
 * product page; any other key opens Product onboarding narrowed to it (the
 * product page 404s for unpublished keys, fix-link contract rule 4). An
 * unknown live set (read failed) or no key: no link.
 */
export function productLinkFor(key: string | null, live: ReadonlySet<string> | null): { href: string; label: string } | null {
  const k = (key ?? "").trim();
  if (!k || !live) return null;
  if (live.has(k)) return { href: `/admin/products/${encodeURIComponent(k)}`, label: "Product page" };
  return { href: `/admin/inventory/drafts?status=draft&q=${encodeURIComponent(k)}`, label: "Onboarding" };
}

// VB S7: vendor picker ------------------------------------------------------

export type PickerSort = "stock" | "missing" | "name";
export type PickerRow = { id: string; name: string; onHand: number; brands: number; missing: number; href: string };

/**
 * Rows the vendor picker shows. Vendors with stock on hand come first and are
 * the only ones shown unless `showAll`; the search folds case and punctuation.
 */
export function pickerRows(rows: readonly PickerRow[], opts: { q: string; sort: PickerSort; showAll: boolean }): PickerRow[] {
  const q = brandKey(opts.q);
  const out = rows.filter((r) => (opts.showAll || r.onHand > 0) && (!q || brandKey(r.name).includes(q)));
  const byName = (a: PickerRow, b: PickerRow) => a.name.localeCompare(b.name);
  out.sort((a, b) => {
    if (opts.sort === "name") return byName(a, b);
    // Stocked vendors always lead, even in "show all".
    if ((a.onHand > 0) !== (b.onHand > 0)) return a.onHand > 0 ? -1 : 1;
    if (opts.sort === "missing") return b.missing - a.missing || b.onHand - a.onHand || byName(a, b);
    return b.onHand - a.onHand || byName(a, b);
  });
  return out;
}

export function __runBrandFixerCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`brand-fixer-core FAIL: ${name}`);
    }
  };
  const U = "00000000-0000-0000-0000-000000000001";
  const f0 = parseFixerFilter({});
  ok("defaults", f0.vendorId === null && f0.show === "missing" && f0.onHandOnly && f0.page === 1);
  const f1 = parseFixerFilter({ vendor: U, show: "brand", brand: U, stock: "all", q: " rove ", page: "3" });
  ok("parse all", f1.vendorId === U && f1.show === "brand" && f1.brandId === U && !f1.onHandOnly && f1.q === "rove" && f1.page === 3);
  ok("brand show needs id", parseFixerFilter({ show: "brand", brand: "x" }).show === "missing");
  ok("junk vendor dropped", parseFixerFilter({ vendor: "'; drop" }).vendorId === null);
  ok("none vendor kept", parseFixerFilter({ vendor: "none" }).vendorId === "none");
  ok("href round trip", fixerHref(f1) === `${BRAND_FIXER_PATH}?vendor=${U}&show=brand&brand=${U}&stock=all&q=rove&page=3`);
  ok("href bare", fixerHref({}) === BRAND_FIXER_PATH);
  const lots = [
    { id: "2", productName: "Rove - Cart", brandId: null, onHand: 3, status: "active" },
    { id: "1", productName: "Blue Dream", brandId: "b1", onHand: 1, status: "active" },
    { id: "3", productName: "Rove - Old", brandId: null, onHand: 0, status: "sold_out" },
  ];
  ok("missing + on hand", filterFixerLots(lots, { ...f0 }).map((l) => l.id).join() === "2");
  ok("all stock", filterFixerLots(lots, { ...f0, onHandOnly: false }).map((l) => l.id).join() === "2,3");
  ok("brand", filterFixerLots(lots, { ...f0, show: "brand", brandId: "b1" }).map((l) => l.id).join() === "1");
  ok("search squeezed", filterFixerLots(lots, { ...f0, show: "all", onHandOnly: false, q: "ROVE-" }).length === 2);
  const c = brandCounts(lots, new Map([["b1", "Clarity"]]), true);
  ok("counts no-brand first", c[0].brandId === null && c[0].count === 1 && c[1].name === "Clarity");
  ok("choice existing", parseBrandChoice({ brand_id: U }).kind === "existing");
  ok("choice new wins", (() => { const r = parseBrandChoice({ brand_id: U, new_brand: "  Rove  " }); return r.kind === "new" && r.name === "Rove"; })());
  ok("choice clear", parseBrandChoice({ brand_id: "__clear__" }).kind === "clear");
  ok("choice none", parseBrandChoice({}).kind === "error");
  ok("choice punctuation", parseBrandChoice({ new_brand: "--" }).kind === "error");
  const ms = missingBrandSummary([
    { brand_id: null, vendor_id: "a", on_hand_qty: 2 },
    { brand_id: null, vendor_id: "a", on_hand_qty: "1" },
    { brand_id: null, vendor_id: "b", on_hand_qty: 1 },
    { brand_id: null, vendor_id: "b", on_hand_qty: 0 },
    { brand_id: "x", vendor_id: null, on_hand_qty: 3 },
    { brand_id: null, vendor_id: null, on_hand_qty: 1 },
  ]);
  ok("missing counts on-hand unbranded lots only", ms.missing === 4);
  ok("no-vendor on-hand lots are counted separately", ms.noVendor === 2);
  ok("the worst vendor is picked for the fix link", ms.topVendorId === "a" && ms.topVendorCount === 2);
  ok("a live key opens the product page", productLinkFor("K 1", new Set(["K 1"]))?.href === "/admin/products/K%201");
  ok("a key that is not live opens onboarding", productLinkFor("K2", new Set())?.href === "/admin/inventory/drafts?status=draft&q=K2");
  ok("no key or an unknown live set: no link", productLinkFor(null, new Set()) === null && productLinkFor("K", null) === null);
  const pr: PickerRow[] = [
    { id: "a", name: "Zeta", onHand: 5, brands: 1, missing: 0, href: "" },
    { id: "b", name: "Alpha", onHand: 0, brands: 0, missing: 0, href: "" },
    { id: "c", name: "Clarity Farms", onHand: 50, brands: 2, missing: 9, href: "" },
    { id: "d", name: "Mid", onHand: 5, brands: 1, missing: 3, href: "" },
  ];
  ok("picker hides vendors with no stock by default", pickerRows(pr, { q: "", sort: "stock", showAll: false }).map((r) => r.id).join() === "c,d,a");
  ok("picker show-all keeps stocked vendors first", pickerRows(pr, { q: "", sort: "missing", showAll: true }).map((r) => r.id).join() === "c,d,a,b");
  ok("picker A-Z sorts by name only", pickerRows(pr, { q: "", sort: "name", showAll: true }).map((r) => r.id).join() === "b,c,d,a");
  ok("picker search folds case and spaces", pickerRows(pr, { q: "clarity-FARMS", sort: "stock", showAll: false }).map((r) => r.id).join() === "c");
  ok("nothing missing: zeros", missingBrandSummary([{ brand_id: "x", vendor_id: "a", on_hand_qty: 1 }]).missing === 0);
  return { passed, failed };
}
