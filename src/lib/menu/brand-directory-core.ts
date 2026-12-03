/**
 * src/lib/menu/brand-directory-core.ts  (VB S5)
 *
 * The owner (R11, R12, R13): "The vendors page on the customer facing
 * website ... the logo should be the brand logo, with the vendor logo used as
 * a fall back. A vendor does not have a brand unless explicitly stated by
 * them. The vendor is the brand in that case." And the Rove example: Clarity
 * Farms delivered Clarity AND Rove products; Rove must show as Rove.
 *
 * So the public directory (/vendor-delivery and the homepage "Shop by Brand")
 * groups live menu items by the SAME label the product card shows
 * (card-brand-core cardLabelFor: brand, else vendor). One vendor with three
 * brands gives three cards; a vendor with no brand is its own card.
 * Spellings of one brand ("Fire Bros" / "FIREBROS") fold together by
 * brandKey(), the name shown is the most common spelling.
 *
 * Logo / blurb ladder per card: the brand's own profile (brands table) →
 * the vendor's profile (the vendor that supplies most of that brand's
 * items, matched exactly like SLICE 97's enrichVendorDirectory) → null
 * (placeholder). Each card links to the menu filtered to exactly those items.
 *
 * NO I/O; self-tests registered in scripts/compliance/run-pure-selftests.ts.
 */
import { cardLabelFor } from "@/lib/menu/card-brand-core";
import { brandKey } from "@/lib/promotions/brand-match-core";
import {
  enrichVendorDirectory,
  vendorSlug,
  type VendorDirectoryEntry,
  type VendorProfileSource,
} from "@/lib/menu/vendor-directory-core";

export type BrandDirectoryEntry = VendorDirectoryEntry & {
  /** The menu link that shows exactly this card's products. */
  href: string;
  /** "brand" when the card is a real brand, "vendor" when the vendor is the brand. */
  source: "brand" | "vendor";
  /** The vendor that supplies most of these items (logo / blurb fallback). */
  vendorName: string | null;
};

export type BrandSourceItem = {
  brand?: string | null;
  vendor?: string | null;
  hidden?: boolean;
};

export type BrandProfileSource = {
  display_name: string;
  logoUrl?: string | null;
  about?: string | null;
  mission_statement?: string | null;
  product_philosophy?: string | null;
};

const ws = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

function top(m: Map<string, number>): string | null {
  let best: string | null = null;
  let n = -1;
  for (const [k, c] of m) if (c > n || (c === n && best !== null && k.localeCompare(best) < 0)) [best, n] = [k, c];
  return best;
}

/** Menu link for a card. The menu's brand facet matches item.brand exactly and
 *  its vendor facet item.vendor exactly, so list every spelling seen. */
export function brandDirectoryHref(source: "brand" | "vendor", values: readonly string[]): string {
  const clean = [...new Set(values.map(ws).filter((v) => v && !v.includes(",")))].sort((a, b) => a.localeCompare(b));
  if (clean.length === 0) return "/menu";
  return `/menu?${source === "brand" ? "brands" : "vendors"}=${encodeURIComponent(clean.join(","))}`;
}

export function buildBrandDirectory(items: readonly BrandSourceItem[]): BrandDirectoryEntry[] {
  type G = { names: Map<string, number>; brands: Map<string, number>; vendorsFallback: Map<string, number>; vendors: Map<string, number>; count: number };
  const groups = new Map<string, G>();
  for (const it of items) {
    if (it.hidden) continue;
    const brand = ws(it.brand);
    const vendor = ws(it.vendor);
    const { label, source } = cardLabelFor(brand, vendor);
    if (!label) continue;
    const key = brandKey(label);
    if (!key) continue;
    const g = groups.get(key) ?? { names: new Map(), brands: new Map(), vendorsFallback: new Map(), vendors: new Map(), count: 0 };
    g.count += 1;
    g.names.set(label, (g.names.get(label) ?? 0) + 1);
    if (source === "brand") g.brands.set(brand, (g.brands.get(brand) ?? 0) + 1);
    else g.vendorsFallback.set(vendor, (g.vendorsFallback.get(vendor) ?? 0) + 1);
    if (vendor) g.vendors.set(vendor, (g.vendors.get(vendor) ?? 0) + 1);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      const name = top(g.names) ?? "";
      // A card is a BRAND card when most of its items carry the brand. Mixed
      // cards (some items branded "Ceres", some only vendor "Ceres") link by the
      // majority facet; the fixer page is where the minority gets a brand.
      const brandItems = [...g.brands.values()].reduce((a, b) => a + b, 0);
      const source: "brand" | "vendor" = brandItems >= g.count - brandItems ? "brand" : "vendor";
      const href = brandDirectoryHref(source, [...(source === "brand" ? g.brands : g.vendorsFallback).keys()]);
      return { name, slug: vendorSlug(name), productCount: g.count, href, source, vendorName: top(g.vendors) };
    })
    .filter((e) => e.name && e.slug)
    .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
}

/** Brand profile first, vendor profile as the fallback (field by field: a brand
 *  with a logo but no blurb borrows the vendor's blurb, and vice versa). */
export function enrichBrandDirectory(
  entries: readonly BrandDirectoryEntry[],
  brands: readonly BrandProfileSource[],
  vendors: readonly VendorProfileSource[],
): BrandDirectoryEntry[] {
  const byKey = new Map<string, BrandProfileSource>();
  for (const b of brands) {
    const k = brandKey(b.display_name);
    if (!k) continue;
    const prev = byKey.get(k);
    // Several brand rows can share a key (one per vendor); prefer one with a logo.
    if (!prev || (!prev.logoUrl && b.logoUrl)) byKey.set(k, b);
  }
  const vendorFallback = enrichVendorDirectory(
    entries.map((e) => ({ name: e.vendorName ?? e.name, slug: e.slug, productCount: e.productCount })),
    vendors,
  );
  return entries.map((e, i) => {
    const b = byKey.get(brandKey(e.name));
    const v = vendorFallback[i];
    const brandBlurb = b ? ws(b.mission_statement) || ws(b.about) || ws(b.product_philosophy) : "";
    return {
      ...e,
      logoUrl: (b?.logoUrl ?? null) || v.logoUrl || null,
      description: brandBlurb || v.description || null,
    };
  });
}

export function __runBrandDirectoryCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error("  FAIL brand-directory-core:", m);
    }
  };
  const items: BrandSourceItem[] = [
    { brand: "Clarity Farms", vendor: "Clarity Farms" },
    { brand: "Clarity Farms", vendor: "Clarity Farms" },
    { brand: "Rove", vendor: "Clarity Farms" },
    { brand: "Fire Bros", vendor: "Fire Bros." },
    { brand: "FIREBROS", vendor: "Fire Bros." },
    { brand: "Fire Bros", vendor: "Fire Bros." },
    { brand: "", vendor: "Pastime Brands" },
    { brand: null, vendor: "Pastime Brands" },
    { brand: "Hidden Co", vendor: "X", hidden: true },
    { brand: "", vendor: "" },
  ];
  const dir = buildBrandDirectory(items);
  const by = new Map(dir.map((d) => [d.name, d]));
  ok(by.has("Rove") && by.get("Rove")!.productCount === 1, "Rove gets its own card although Clarity Farms supplied it");
  ok(by.get("Rove")!.vendorName === "Clarity Farms", "Rove remembers its supplying vendor for the logo fallback");
  ok(by.get("Clarity Farms")!.productCount === 2, "Clarity Farms keeps only its own products");
  ok(by.get("Fire Bros")!.productCount === 3 && !by.has("FIREBROS"), "spellings fold by brandKey; the common spelling wins");
  const fireHref = decodeURIComponent(by.get("Fire Bros")!.href);
  ok(fireHref.startsWith("/menu?brands=") && fireHref.includes("FIREBROS") && fireHref.includes("Fire Bros"), "the link lists every spelling (menu brand facet is exact)");
  ok(by.get("Pastime Brands")!.source === "vendor" && by.get("Pastime Brands")!.href === "/menu?vendors=Pastime%20Brands", "no brand: the vendor IS the brand, linked by vendor");
  ok(!by.has("Hidden Co") && dir.length === 4, "hidden and blank items are skipped");
  ok(dir[0].name === "Fire Bros", "sorted by product count");
  ok(brandDirectoryHref("brand", ["A, B"]) === "/menu", "a spelling with a comma is never put in a list param");

  const mixed = buildBrandDirectory([{ brand: "Ceres", vendor: "CERES" }, { brand: "Ceres", vendor: "CERES" }, { brand: "", vendor: "Ceres" }]);
  ok(mixed.length === 1 && mixed[0].source === "brand" && mixed[0].productCount === 3, "a vendor-fallback item joins the same-named brand card");

  const vendors: VendorProfileSource[] = [{ display_name: "Clarity Farms", logoUrl: "https://x/clarity.png", about: "Clarity about" }, { display_name: "Pastime Brands", logoUrl: "https://x/pastime.png" }];
  const brands: BrandProfileSource[] = [
    { display_name: "Rove", logoUrl: "https://x/rove.png", mission_statement: "Rove mission" },
    { display_name: "fire bros", logoUrl: null, about: "Fire about" },
    { display_name: "FireBros", logoUrl: "https://x/fire.png" },
  ];
  const en = new Map(enrichBrandDirectory(dir, brands, vendors).map((d) => [d.name, d]));
  ok(en.get("Rove")!.logoUrl === "https://x/rove.png" && en.get("Rove")!.description === "Rove mission", "a brand logo + blurb beat the vendor's");
  ok(en.get("Clarity Farms")!.logoUrl === "https://x/clarity.png", "no brand logo: the vendor logo is the fallback");
  ok(en.get("Pastime Brands")!.logoUrl === "https://x/pastime.png", "a vendor-as-brand card uses the vendor logo");
  ok(en.get("Fire Bros")!.logoUrl === "https://x/fire.png", "of two brand rows with one key, the one with a logo wins");
  const none = enrichBrandDirectory(buildBrandDirectory([{ brand: "Nobody", vendor: "Unknown Co" }]), [], []);
  ok(none[0].logoUrl === null && none[0].description === null, "nothing matched: placeholder (nulls)");
  const roveNoLogo = enrichBrandDirectory(dir, [{ display_name: "Rove", about: "R" }], vendors).find((d) => d.name === "Rove")!;
  ok(roveNoLogo.logoUrl === "https://x/clarity.png" && roveNoLogo.description === "R", "field by field: brand blurb, vendor logo");
  return { passed, failed };
}
