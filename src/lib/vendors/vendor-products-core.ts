/**
 * src/lib/vendors/vendor-products-core.ts  (VB S4)
 *
 * Pure helpers for the "Products" section at the top of a vendor's page
 * (owner, R1 + R8): every product from this vendor, grouped by brand, with a
 * search, a brand filter, a missing-brand count and paging. No I/O.
 */
import { brandKey } from "@/lib/promotions/brand-match-core";

export const VENDOR_PRODUCTS_PAGE_SIZE = 100;

export type VendorProductRow = {
  id: string;
  productName: string | null;
  brandId: string | null;
  onHand: number;
  status: string;
  posProductKey: string | null;
};

export type VendorProductsFilter = {
  q: string;
  /** "" = every brand, "none" = no brand, else a brand id. */
  brand: string;
  onHandOnly: boolean;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f-]{36}$/i;

/** Reads pq / pbrand / pstock / ppage (prefixed so they never clash with the page's other params). */
export function parseVendorProductsFilter(sp: Raw): VendorProductsFilter {
  const b = one(sp.pbrand).trim();
  return {
    q: one(sp.pq).trim().slice(0, 80),
    brand: b === "none" || UUID.test(b) ? b : "",
    onHandOnly: one(sp.pstock).trim() !== "all",
    page: Math.max(1, Math.min(1000, Number.parseInt(one(sp.ppage), 10) || 1)),
  };
}

export function vendorProductsHref(vendorId: string, f: Partial<VendorProductsFilter>): string {
  const p = new URLSearchParams();
  if (f.q) p.set("pq", f.q);
  if (f.brand) p.set("pbrand", f.brand);
  if (f.onHandOnly === false) p.set("pstock", "all");
  if (f.page && f.page > 1) p.set("ppage", String(f.page));
  const s = p.toString();
  return `/admin/vendors/${vendorId}${s ? `?${s}` : ""}#products`;
}

export type BrandGroupCount = { brandId: string | null; name: string; count: number; onHand: number };

/** Brand chips: "No brand" first (when any), then by product count. Counts follow onHandOnly. */
export function vendorBrandGroups(rows: readonly VendorProductRow[], names: ReadonlyMap<string, string>, onHandOnly: boolean, alsoBrands: readonly string[] = []): BrandGroupCount[] {
  const m = new Map<string | null, { count: number; onHand: number }>();
  for (const id of alsoBrands) m.set(id, { count: 0, onHand: 0 });
  for (const r of rows) {
    if (onHandOnly && !(r.onHand > 0)) continue;
    const g = m.get(r.brandId) ?? { count: 0, onHand: 0 };
    g.count += 1;
    g.onHand += r.onHand > 0 ? r.onHand : 0;
    m.set(r.brandId, g);
  }
  return [...m.entries()]
    .map(([brandId, g]) => ({ brandId, name: brandId ? names.get(brandId) ?? "Brand on another vendor" : "No brand", count: g.count, onHand: g.onHand }))
    .sort((a, b) => (a.brandId === null ? -1 : b.brandId === null ? 1 : b.count - a.count || a.name.localeCompare(b.name)));
}

/** Filter + sort (brand name, then product name) + page. */
export function filterVendorProducts<T extends VendorProductRow>(
  rows: readonly T[],
  f: VendorProductsFilter,
  names: ReadonlyMap<string, string>,
  pageSize = VENDOR_PRODUCTS_PAGE_SIZE,
): { rows: T[]; total: number; pages: number; page: number } {
  const q = brandKey(f.q);
  const hit = rows.filter((r) => {
    if (f.onHandOnly && !(r.onHand > 0)) return false;
    if (f.brand === "none" && r.brandId) return false;
    if (f.brand && f.brand !== "none" && r.brandId !== f.brand) return false;
    if (q && !brandKey(r.productName).includes(q) && !brandKey(r.brandId ? names.get(r.brandId) : "").includes(q)) return false;
    return true;
  });
  const bn = (r: T) => (r.brandId ? names.get(r.brandId) ?? "~" : "");
  hit.sort((a, b) => bn(a).localeCompare(bn(b)) || (a.productName ?? "").localeCompare(b.productName ?? "") || a.id.localeCompare(b.id));
  const pages = Math.max(1, Math.ceil(hit.length / pageSize));
  const page = Math.min(f.page, pages);
  return { rows: hit.slice((page - 1) * pageSize, page * pageSize), total: hit.length, pages, page };
}

export function __runVendorProductsCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error("  FAIL vendor-products-core:", m);
    }
  };
  const A = "11111111-1111-1111-1111-111111111111";
  const B = "22222222-2222-2222-2222-222222222222";
  const names = new Map([[A, "Clarity Farms"], [B, "Rove"]]);
  const rows: VendorProductRow[] = [
    { id: "1", productName: "Rove - Cart 1g", brandId: B, onHand: 3, status: "active", posProductKey: "k1" },
    { id: "2", productName: "Blue Dream 3.5g", brandId: A, onHand: 5, status: "active", posProductKey: "k2" },
    { id: "3", productName: "Mystery Pre-roll", brandId: null, onHand: 2, status: "active", posProductKey: null },
    { id: "4", productName: "Old Flower", brandId: A, onHand: 0, status: "depleted", posProductKey: "k4" },
  ];

  const f0 = parseVendorProductsFilter({});
  ok(f0.q === "" && f0.brand === "" && f0.onHandOnly && f0.page === 1, "defaults: on hand only, page 1");
  ok(parseVendorProductsFilter({ pbrand: "bogus" }).brand === "", "a junk brand is ignored");
  ok(parseVendorProductsFilter({ pbrand: "none" }).brand === "none", "none is kept");
  ok(parseVendorProductsFilter({ pstock: "all", ppage: "3" }).onHandOnly === false, "pstock=all shows sold-out too");
  ok(parseVendorProductsFilter({ ppage: "99999" }).page === 1000, "the page is clamped");

  ok(vendorProductsHref("v1", {}) === "/admin/vendors/v1#products", "a bare href");
  ok(vendorProductsHref("v1", { brand: "none", onHandOnly: false, page: 2 }) === "/admin/vendors/v1?pbrand=none&pstock=all&ppage=2#products", "an href keeps filters");

  const g = vendorBrandGroups(rows, names, true);
  ok(g[0].brandId === null && g[0].count === 1, "No brand comes first");
  ok(g.find((x) => x.brandId === A)?.count === 1, "a sold-out lot is not counted when on hand only");
  ok(vendorBrandGroups(rows, names, false).find((x) => x.brandId === A)?.count === 2, "all lots are counted otherwise");
  ok(vendorBrandGroups([], names, true, [A]).length === 1, "a brand with no products still shows (count 0)");
  ok(vendorBrandGroups([{ ...rows[0], brandId: "33333333-3333-3333-3333-333333333333" }], names, true)[0].name === "Brand on another vendor", "an unknown brand id is labelled");

  const r1 = filterVendorProducts(rows, f0, names);
  ok(r1.total === 3 && r1.rows[0].id === "3", "on-hand rows; no-brand first");
  ok(filterVendorProducts(rows, { ...f0, brand: "none" }, names).total === 1, "brand=none");
  ok(filterVendorProducts(rows, { ...f0, brand: B }, names).rows[0].id === "1", "brand filter");
  ok(filterVendorProducts(rows, { ...f0, q: "rove" }, names).total === 1, "search on the product name");
  ok(filterVendorProducts(rows, { ...f0, q: "clarity" }, names).total === 1, "search on the brand name");
  const paged = filterVendorProducts(rows, { ...f0, onHandOnly: false, page: 9 }, names, 2);
  ok(paged.pages === 2 && paged.page === 2 && paged.rows.length === 2, "paging clamps to the last page");

  return { passed, failed };
}
