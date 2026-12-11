/**
 * src/lib/noncannabis/report-facts-core.ts  (PURE: no I/O)
 *
 * Owner, verbatim: "we have non cannabis sales, merch sales, and atm fee
 * revenue, but they do not show up in the reports nor do they show up in the
 * taxes owed to the state from those sales/ fees."
 *
 * ROOT CAUSE (measured in the code, not guessed): every report classifies a
 * sold line through loadLatestMenuFacts (src/lib/menu/latest-menu-facts.ts),
 * which reads menu_items ONLY. Store-sold Other Inventory lines are keyed
 * `nc-<uuid>` (pos-catalog-core NC_KEY_PREFIX) and keypad lines
 * `pos-custom-<merch|accessories>` (custom-sale-core). Neither key is ever in
 * menu_items, so the category came back "" and isCannabisCategory("") is TRUE
 * ("unknown -> cannabis, to be safe"). Result: glass, accessories and in-store
 * apparel were reported as CANNABIS - backed out at the 46.3% divisor,
 * charged a phantom 37% excise, and listed as "Uncategorized".
 *
 * FIX: synthesize a facts row for those keys from the noncannabis_products
 * catalog, in the ONE shared loader, so every consumer (tax, sales, COGS,
 * Sage exports, disposition, benchmark) classifies them identically. The
 * category is ncRegisterCategory() - the same "merch" / "accessories" the
 * register already snapshots on the line - which are non-cannabis in both
 * tax_category_rules and the NON_CANNABIS_FALLBACK set.
 */
import { CUSTOM_PRODUCT_PREFIX, CUSTOM_SALE_CATEGORIES } from "@/lib/pos/custom-sale-core";
import { ncIdFromKey, ncProductKey, ncRegisterCategory } from "@/lib/noncannabis/pos-catalog-core";

/** Same shape as LatestMenuFactsRow (kept structural so this file stays pure). */
export type NcFactsRow = {
  source_item_id: string;
  category: string | null;
  pos_inventory_type: string | null;
  pos_inventory_category: string | null;
  vendor_name: string | null;
  brand_name: string | null;
};

/** The catalog columns this needs (noncannabis_products, migration 0076). */
export type NcCatalogFacts = { id: string; type: string | null; brand: string | null };

/** Label shown as the "type" in reports for every Other Inventory line. */
export const NC_REPORT_GROUP = "Other Inventory";

/** "rolling-papers" -> "Rolling Papers". */
export function ncTypeLabel(type: string | null | undefined): string {
  const t = (type ?? "").trim();
  if (!t) return NC_REPORT_GROUP;
  return t
    .replace(/[-_]+/g, " ")
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** True for a keypad key "pos-custom-merch" / "pos-custom-accessories". */
export function customCategoryFromKey(key: string | null | undefined): string | null {
  if (typeof key !== "string" || !key.startsWith(CUSTOM_PRODUCT_PREFIX)) return null;
  const c = key.slice(CUSTOM_PRODUCT_PREFIX.length).trim().toLowerCase();
  return (CUSTOM_SALE_CATEGORIES as readonly string[]).includes(c) ? c : null;
}

/** Keys from a list that the menu can never answer (nc ids to read). */
export function ncIdsFromKeys(keys: Iterable<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const k of keys) {
    const id = ncIdFromKey(k ?? null);
    if (id) out.add(id);
  }
  return [...out];
}

/** One catalog item -> a facts row keyed exactly like the order line. */
export function ncFactsRow(item: NcCatalogFacts): NcFactsRow {
  return {
    source_item_id: ncProductKey(item.id),
    category: ncRegisterCategory(item.type),
    pos_inventory_type: ncTypeLabel(item.type),
    pos_inventory_category: NC_REPORT_GROUP,
    vendor_name: null,
    brand_name: item.brand?.trim() || null,
  };
}

/** A keypad key -> a facts row (no catalog behind it). */
export function customFactsRow(key: string): NcFactsRow | null {
  const c = customCategoryFromKey(key);
  if (!c) return null;
  return {
    source_item_id: key,
    category: c,
    pos_inventory_type: c === "merch" ? "Merch (keypad)" : "Accessories (keypad)",
    pos_inventory_category: NC_REPORT_GROUP,
    vendor_name: null,
    brand_name: null,
  };
}

/** Every keypad key (used when a caller asks for "all keys"). */
export function allCustomKeys(): string[] {
  return CUSTOM_SALE_CATEGORIES.map((c) => `${CUSTOM_PRODUCT_PREFIX}${c}`);
}

export function __runNcReportFactsTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => {
    n++;
    if (!c) throw new Error(`nc report facts: ${m}`);
  };
  const id = "11111111-2222-4333-8444-555555555555";
  const r = ncFactsRow({ id, type: "rolling-papers", brand: " Raw " });
  ok(r.source_item_id === `nc-${id}`, "keyed like the order line");
  ok(r.category === "accessories", "glass/accessory -> accessories");
  ok(r.pos_inventory_type === "Rolling Papers", "readable type");
  ok(r.brand_name === "Raw", "brand trimmed");
  ok(ncFactsRow({ id, type: "apparel", brand: null }).category === "merch", "apparel -> merch");
  ok(ncIdsFromKeys([`nc-${id}`, "flower-a", null, `NC-${id}`]).length === 1, "only real nc keys");
  ok(customFactsRow("pos-custom-merch")?.category === "merch", "keypad merch");
  ok(customFactsRow("pos-custom-flower") === null, "keypad never cannabis");
  ok(customFactsRow("flower-a") === null, "menu keys untouched");
  ok(allCustomKeys().length === CUSTOM_SALE_CATEGORIES.length, "all keypad keys");
  return n;
}
