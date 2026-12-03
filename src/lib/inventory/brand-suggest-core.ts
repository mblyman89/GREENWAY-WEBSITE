/**
 * src/lib/inventory/brand-suggest-core.ts  (VB S2)
 *
 * WHY THIS EXISTS. The owner (verbatim): "intelligence based on the name, the
 * vendor and brand is always in the name of the product" and "the system
 * should know this easily too by the product name being something different
 * than the name on the manifest. For example, clarity farms just dropped off
 * clarity branded products, and "rove" branded products."
 *
 * The live catalogue backs this up (docs/VENDOR-BRAND-CONNECTIVITY.md 4.3):
 * unbranded lots read "Pagoda - ...", "Ooowee - ...", "Rove - RV ...". Mixed
 * in are product-type prefixes that are NOT brands ("Packaged Flower - ...",
 * "Pre - ...", "3.5g - ...", single letters).
 *
 * WHAT IT DOES. Plain data in, suggestion groups out. It NEVER writes
 * (standing rule 3: AI/heuristics draft, a person confirms). Each group says
 * WHY, so the person can judge it:
 *
 *   1. "existing": the first words of the product name ARE an existing brand
 *      or a remembered brand alias, by brandKey() (the one brand identity
 *      the codebase uses). Word-boundary only: "Rove RV Cart" matches the brand
 *      "Rove", while "Roverson OG" does not. When two brands share the key, the
 *      vendor's own brand wins; otherwise the group is left out (never a guess).
 *   2. "new": several products share a leading " - " segment that no brand
 *      has, and the segment is not product-type/size noise. Suggests
 *      creating that brand.
 *   3. "vendor": the leftover unbranded lots, offered the vendor's own brand
 *      (its remembered default, or the brand whose name is the vendor's name).
 *      "A vendor does not have a brand unless explicitly stated by them. The
 *      vendor is the brand in that case."
 *
 * Only lots whose CURRENT brand differs from the suggestion are listed, so a
 * Rove lot filed under Clarity Farms IS suggested (with "currently Clarity
 * Farms"), while a lot already on Rove is not.
 */
import { brandKey } from "@/lib/promotions/brand-match-core";

export type SuggestLot = {
  id: string;
  productName: string | null;
  brandId: string | null;
};

export type SuggestBrand = { id: string; display_name: string | null; vendor_id: string | null };
export type SuggestAlias = { brand_id: string; source_name: string };

export type BrandSuggestion = {
  kind: "existing" | "new" | "vendor";
  /** Stable key for the UI (checkbox group id). */
  key: string;
  /** The brand name to assign (existing display name, or the new name). */
  brandName: string;
  /** Existing brand id; null for kind "new". */
  brandId: string | null;
  lotIds: string[];
  /** Lots in the group that currently carry ANOTHER brand (they would change). */
  rebrandCount: number;
  /** Plain-language reason shown next to the group. */
  reason: string;
};

/** Words that describe the product, not who made it. */
const STOP = new Set(
  [
    "packaged", "flower", "flowers", "pre", "preroll", "prerolls", "pre-roll", "pre-rolls", "roll", "rolls", "joint", "joints",
    "infused", "cart", "carts", "cartridge", "cartridges", "vape", "vapes", "disposable", "aio", "all", "in", "one", "live",
    "resin", "rosin", "cured", "cold", "cure", "badder", "batter", "budder", "sauce", "shatter", "wax", "crumble", "diamonds",
    "dab", "dabs", "concentrate", "concentrates", "extract", "edible", "edibles", "gummy", "gummies", "chocolate", "drink",
    "beverage", "tincture", "topical", "capsule", "capsules", "lot", "collection", "collections", "pack", "pk", "kit",
    "bulk", "shake", "trim", "smalls", "popcorn", "indica", "sativa", "hybrid", "cbd", "thc", "the", "and", "of", "a", "with",
    "new", "sample", "samples", "misc", "other", "unknown", "n/a", "na", "tbd",
  ].map((w) => w.toLowerCase()),
);

const SIZE = /^(\d+(\.\d+)?|\d+(\.\d+)?(g|gr|gram|grams|mg|ml|oz|pk|pack|ct|x)|\d+\/\d+(oz)?|[xX]\d+)$/i;

function words(s: string): string[] {
  return s
    .replace(/[\u2013\u2014]/g, "-")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/** True when the phrase is only product-type words and sizes (not a brand). */
export function isNoisePrefix(phrase: string): boolean {
  const ws = words(phrase).map((w) => w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9'/-]+$/g, ""));
  const real = ws.filter((w) => w !== "" && w !== "-");
  if (real.length === 0) return true;
  if (brandKey(phrase).replace(/[0-9]/g, "").length < 3) return true; // "J", "M", "3.5g", "IB"
  return real.every((w) => STOP.has(w) || SIZE.test(w));
}

/** The leading " - " / " | " segment of a product name, or null when there is none. */
export function leadingSegment(name: string | null | undefined): string | null {
  const n = String(name ?? "").replace(/[\u2013\u2014]/g, "-").trim();
  const m = n.match(/^(.+?)\s+[-|:]\s+\S/);
  if (!m) return null;
  const seg = m[1].trim();
  return seg === "" ? null : seg;
}

/**
 * Which existing brand the product name starts with (1 to 4 leading words,
 * longest first, compared by brandKey against brand names and aliases).
 */
export function brandFromName(
  name: string | null | undefined,
  index: ReadonlyMap<string, readonly SuggestBrand[]>,
  vendorId: string | null,
): { brand: SuggestBrand; phrase: string } | null {
  const n = String(name ?? "").replace(/[\u2013\u2014]/g, "-").trim();
  if (!n) return null;
  const ws = words(n.replace(/\s+[-|:]\s+/g, " \u0000 "));
  const lead: string[] = [];
  for (const w of ws) {
    if (w === "\u0000") break; // never cross the " - " separator
    lead.push(w);
    if (lead.length === 4) break;
  }
  for (let k = lead.length; k >= 1; k--) {
    const phrase = lead.slice(0, k).join(" ");
    const key = brandKey(phrase);
    if (key.length < 2) continue;
    const hits = index.get(key);
    if (!hits || hits.length === 0) continue;
    const distinct = [...new Map(hits.map((b) => [b.id, b])).values()];
    if (distinct.length === 1) return { brand: distinct[0], phrase };
    const own = vendorId ? distinct.filter((b) => b.vendor_id === vendorId) : [];
    if (own.length === 1) return { brand: own[0], phrase };
    return null; // two different brands share the key: a person decides
  }
  return null;
}

/** brandKey -> brands, from display names and remembered aliases. */
export function buildBrandIndex(brands: readonly SuggestBrand[], aliases: readonly SuggestAlias[]): Map<string, SuggestBrand[]> {
  const byId = new Map(brands.map((b) => [b.id, b]));
  const idx = new Map<string, SuggestBrand[]>();
  const add = (key: string, b: SuggestBrand) => {
    if (!key) return;
    const list = idx.get(key) ?? [];
    if (!list.some((x) => x.id === b.id)) list.push(b);
    idx.set(key, list);
  };
  for (const b of brands) add(brandKey(b.display_name), b);
  for (const a of aliases) {
    const b = byId.get(a.brand_id);
    if (b) add(brandKey(a.source_name), b);
  }
  return idx;
}

export function suggestBrands(input: {
  lots: readonly SuggestLot[];
  vendorId: string | null;
  vendorName: string | null;
  /** The vendor's remembered default brand id, if any. */
  vendorDefaultBrandId?: string | null;
  brands: readonly SuggestBrand[];
  aliases?: readonly SuggestAlias[];
  /** A "new brand" group needs at least this many products (default 2). */
  minNew?: number;
}): BrandSuggestion[] {
  const index = buildBrandIndex(input.brands, input.aliases ?? []);
  const byId = new Map(input.brands.map((b) => [b.id, b]));
  const minNew = Math.max(1, input.minNew ?? 2);
  type ExistingGroup = { brand: SuggestBrand; lots: SuggestLot[]; phrases: Map<string, number> };
  type FreshGroup = { name: string; lots: SuggestLot[] };
  const existing = new Map<string, ExistingGroup>();
  const fresh = new Map<string, FreshGroup>();
  const left: SuggestLot[] = [];

  for (const lot of input.lots) {
    const hit = brandFromName(lot.productName, index, input.vendorId);
    if (hit) {
      if (lot.brandId === hit.brand.id) continue; // already right
      const g = existing.get(hit.brand.id) ?? ({ brand: hit.brand, lots: [], phrases: new Map<string, number>() } as ExistingGroup);
      g.lots.push(lot);
      g.phrases.set(hit.phrase, (g.phrases.get(hit.phrase) ?? 0) + 1);
      existing.set(hit.brand.id, g);
      continue;
    }
    const seg = leadingSegment(lot.productName);
    if (seg && !isNoisePrefix(seg)) {
      const key = brandKey(seg);
      const g = fresh.get(key) ?? ({ name: seg, lots: [] } as FreshGroup);
      g.lots.push(lot);
      fresh.set(key, g);
      continue;
    }
    if (!lot.brandId) left.push(lot);
  }

  const out: BrandSuggestion[] = [];
  const otherBrandCount = (lots: readonly SuggestLot[], target: string | null) => lots.filter((l) => l.brandId && l.brandId !== target).length;

  for (const g of existing.values()) {
    const top = [...g.phrases.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    const n = g.lots.length;
    const name = g.brand.display_name ?? top;
    const home = input.vendorId && g.brand.vendor_id && g.brand.vendor_id !== input.vendorId ? " (this brand lives on another vendor's page; that is allowed)" : "";
    out.push({
      kind: "existing",
      key: `existing:${g.brand.id}`,
      brandName: name,
      brandId: g.brand.id,
      lotIds: g.lots.map((l) => l.id),
      rebrandCount: otherBrandCount(g.lots, g.brand.id),
      reason: `${n} product${n === 1 ? "" : "s"} start with "${top}", which is the brand ${name}${home}.`,
    });
  }

  for (const [key, g] of fresh) {
    if (g.lots.length < minNew) {
      for (const l of g.lots) if (!l.brandId) left.push(l);
      continue;
    }
    // Most common spelling wins the display name.
    const spell = new Map<string, number>();
    for (const l of g.lots) {
      const s = leadingSegment(l.productName) ?? g.name;
      spell.set(s, (spell.get(s) ?? 0) + 1);
    }
    const name = [...spell.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    const n = g.lots.length;
    out.push({
      kind: "new",
      key: `new:${key}`,
      brandName: name,
      brandId: null,
      lotIds: g.lots.map((l) => l.id),
      rebrandCount: otherBrandCount(g.lots, null),
      reason: `${n} products start with "${name} - " and no brand by that name exists yet. Create it?`,
    });
  }

  if (left.length > 0) {
    let vb: SuggestBrand | null = input.vendorDefaultBrandId ? byId.get(input.vendorDefaultBrandId) ?? null : null;
    let why = "the vendor's remembered default brand";
    if (!vb && input.vendorName) {
      const vk = brandKey(input.vendorName);
      const own = input.brands.filter((b) => brandKey(b.display_name) === vk && (!input.vendorId || b.vendor_id === input.vendorId || b.vendor_id === null));
      if (own.length === 1) {
        vb = own[0];
        why = "the brand with the vendor's own name";
      }
    }
    const n = left.length;
    out.push({
      kind: "vendor",
      key: vb ? `vendor:${vb.id}` : "vendor:new",
      brandName: vb?.display_name ?? (input.vendorName ?? "").trim(),
      brandId: vb?.id ?? null,
      lotIds: left.map((l) => l.id),
      rebrandCount: 0,
      reason: vb
        ? `${n} product${n === 1 ? "" : "s"} have no brand and nothing in the name points to one. Use ${why}, ${vb.display_name}? (A vendor is its own brand unless it says otherwise.)`
        : `${n} product${n === 1 ? "" : "s"} have no brand and nothing in the name points to one. Create a brand named after the vendor? (A vendor is its own brand unless it says otherwise.)`,
    });
  }

  const rank = { existing: 0, new: 1, vendor: 2 } as const;
  return out.filter((s) => s.brandName.trim() !== "").sort((a, b) => rank[a.kind] - rank[b.kind] || b.lotIds.length - a.lotIds.length || a.brandName.localeCompare(b.brandName));
}

export function __runBrandSuggestCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`brand-suggest-core FAIL: ${name}`);
    }
  };
  // Noise
  ok("noise: Packaged Flower", isNoisePrefix("Packaged Flower"));
  ok("noise: Pre", isNoisePrefix("Pre"));
  ok("noise: 3.5g", isNoisePrefix("3.5g"));
  ok("noise: 2pk Pre-roll", isNoisePrefix("2pk Pre-roll"));
  ok("noise: single letter", isNoisePrefix("J"));
  ok("noise: Live Resin Vape Cartridge", isNoisePrefix("Live Resin Vape Cartridge"));
  ok("noise: Cold Cure Rosin Badder", isNoisePrefix("Cold Cure Rosin Badder"));
  ok("brand: Pagoda", !isNoisePrefix("Pagoda"));
  ok("brand: Bacon's Blunts", !isNoisePrefix("Bacon's Blunts"));
  ok("brand: BLAZE Gummy", !isNoisePrefix("BLAZE Gummy"));
  // Segment
  ok("segment dash", leadingSegment("Rove - RV Cart 1g") === "Rove");
  ok("segment en dash", leadingSegment("Ooowee \u2013 Gummies 10pk") === "Ooowee");
  ok("segment none", leadingSegment("Blue Dream 3.5g") === null);
  ok("segment hyphenated word is not a separator", leadingSegment("Pre-roll Blue Dream") === null);

  const C = "v-clarity";
  const brands: SuggestBrand[] = [
    { id: "b-clarity", display_name: "Clarity Farms", vendor_id: C },
    { id: "b-rove", display_name: "Rove", vendor_id: "v-rove" },
    { id: "b-ht1", display_name: "High Tide", vendor_id: "v1" },
    { id: "b-ht2", display_name: "HighTide", vendor_id: "v2" },
    { id: "b-ib", display_name: "Incredibulk", vendor_id: C },
  ];
  const aliases: SuggestAlias[] = [{ brand_id: "b-ib", source_name: "IB" }];
  const idx = buildBrandIndex(brands, aliases);
  ok("name: Rove prefix", brandFromName("Rove - RV Cart 1g", idx, C)?.brand.id === "b-rove");
  ok("name: word boundary", brandFromName("Roverson OG 3.5g", idx, C) === null);
  ok("name: multi-word brand", brandFromName("Clarity Farms Blue Dream", idx, C)?.brand.id === "b-clarity");
  ok("name: alias", brandFromName("IB CART 1g", idx, C)?.brand.id === "b-ib");
  ok("name: ambiguous refused", brandFromName("High Tide - Gummies", idx, "v9") === null);
  ok("name: ambiguous own vendor wins", brandFromName("High Tide - Gummies", idx, "v2")?.brand.id === "b-ht2");

  const lots: SuggestLot[] = [
    { id: "l1", productName: "Rove - RV Cart Blue Dream 1g", brandId: "b-clarity" },
    { id: "l2", productName: "Rove - RV Disposable 0.5g", brandId: null },
    { id: "l3", productName: "Rove - RV Cart OG 1g", brandId: "b-rove" },
    { id: "l4", productName: "Tasty Terps - Gummies 10pk", brandId: null },
    { id: "l5", productName: "Tasty Terps - Chews", brandId: null },
    { id: "l6", productName: "Packaged Flower - Blue Dream", brandId: null },
    { id: "l7", productName: "O' Geez - Lemon", brandId: null },
    { id: "l8", productName: "Blue Dream 3.5g", brandId: "b-clarity" },
  ];
  const s = suggestBrands({ lots, vendorId: C, vendorName: "Clarity Farms", brands, aliases });
  const rove = s.find((g) => g.brandId === "b-rove");
  ok("Rove group: l1 + l2, not the one already on Rove", !!rove && rove.lotIds.join() === "l1,l2" && rove.rebrandCount === 1 && rove.kind === "existing");
  ok("Rove reason names the cross-vendor home", !!rove && rove.reason.includes("another vendor"));
  const tt = s.find((g) => g.kind === "new");
  ok("new brand Tasty Terps (2)", !!tt && tt.brandName === "Tasty Terps" && tt.lotIds.join() === "l4,l5");
  const v = s.find((g) => g.kind === "vendor");
  ok("vendor fallback: noise + single unknown, unbranded only", !!v && v.brandId === "b-clarity" && [...v.lotIds].sort().join() === "l6,l7");
  ok("already-branded leftover not offered", !s.some((g) => g.lotIds.includes("l8")));
  ok("order: existing first", s[0].kind === "existing");
  const s2 = suggestBrands({ lots: [{ id: "x", productName: "Mystery", brandId: null }], vendorId: "vz", vendorName: "Zed Co", brands, minNew: 2 });
  ok("vendor fallback creates vendor-named brand", s2.length === 1 && s2[0].brandId === null && s2[0].brandName === "Zed Co");
  const s3 = suggestBrands({ lots: [{ id: "x", productName: "Mystery", brandId: null }], vendorId: C, vendorName: "Anything", vendorDefaultBrandId: "b-ib", brands });
  ok("vendor default brand preferred", s3[0].brandId === "b-ib" && s3[0].reason.includes("remembered default"));
  ok("empty input", suggestBrands({ lots: [], vendorId: C, vendorName: "X", brands }).length === 0);
  return { passed, failed };
}
