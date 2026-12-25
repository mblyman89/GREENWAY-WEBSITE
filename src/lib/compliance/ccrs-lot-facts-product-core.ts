/**
 * src/lib/compliance/ccrs-lot-facts-product-core.ts (GW-068)
 *
 * PURE. A lot we received and sold must be reported even when nobody has made
 * a shop card for it yet, or the card is hidden. CCRS wants the Product before
 * the Inventory row that names it ("Invalid Product" [G L0579]; the name must
 * match "in the same format and spelling as previously submitted"
 * [G L0580-L0583]) and the Inventory before the Sale ("Invalid
 * InventoryExternalIdentifier" [G L1302-L1304]). The batch took Products only
 * from VISIBLE cards, so 235 received lots and every sale of them were held
 * for seven weeks.
 *
 * The received lot already holds the facts a Product row needs, from the
 * vendor's transfer: name, LCB inventory type, strain and unit weight. This
 * core writes a menu-item-shaped row from those facts. It never guesses:
 *   - only lots we ACCEPTED, with a received day (a load refused at the dock
 *     or a sample nobody accepted was never our inventory);
 *   - no name or no LCB type -> no row, the lot stays held, with the reason;
 *   - lots under one product key that disagree on the LCB type -> no row;
 *   - a missing strain stays missing (E64 then holds the lot).
 */

export type LotFacts = {
  id: string;
  lot_code: string | null;
  pos_product_key: string | null;
  product_name: string | null;
  strain_name?: string | null;
  strain_type?: string | null;
  inventory_type?: string | null;
  category?: string | null;
  disposition?: string | null;
  received_on: string | null;
};

/** The columns of a menu item the CCRS builders read, filled from the lot. */
export type LotProduct = {
  id: null;
  source_item_id: string;
  name: string;
  strain_name: string | null;
  strain_type: string | null;
  pos_inventory_type: string;
  pos_inventory_category: string | null;
  description: string;
  brand_name: null;
  vendor_name: null;
  category: null;
  total_thc_json: null;
  total_cbd_json: null;
  compounds_json: null;
};

export type LotProductSkip = { key: string; label: string; reason: string };

const t = (v: string | null | undefined): string => (v ?? "").trim();

/**
 * One product row per lot key that names no card. `skipKeys` are keys a human
 * decision already keeps out (more than one card).
 */
export function productsFromLotFacts(
  lots: readonly LotFacts[],
  itemKeys: ReadonlySet<string>,
  skipKeys: ReadonlySet<string> = new Set(),
): { items: LotProduct[]; skipped: LotProductSkip[] } {
  const byKey = new Map<string, LotFacts[]>();
  for (const l of lots) {
    const key = t(l.pos_product_key);
    if (!key || itemKeys.has(key) || skipKeys.has(key)) continue;
    if (l.disposition !== "accepted" || !t(l.received_on)) continue;
    byKey.set(key, [...(byKey.get(key) ?? []), l]);
  }
  const items: LotProduct[] = [];
  const skipped: LotProductSkip[] = [];
  for (const key of [...byKey.keys()].sort()) {
    // Oldest received first, then id: the same lot is used batch after batch.
    const group = byKey
      .get(key)!
      .sort((a, b) => t(a.received_on).localeCompare(t(b.received_on)) || a.id.localeCompare(b.id));
    const label = t(group[0].lot_code) || key;
    const named = group.find((l) => t(l.product_name) !== "");
    const types = [...new Set(group.map((l) => t(l.inventory_type)).filter(Boolean))];
    if (!named) {
      skipped.push({ key, label, reason: "the lot has no product name" });
      continue;
    }
    if (types.length !== 1) {
      skipped.push({
        key,
        label,
        reason: types.length === 0 ? "the lot has no LCB inventory type" : `its lots carry different LCB types (${types.sort().join(", ")})`,
      });
      continue;
    }
    const strained = group.find((l) => t(l.strain_name) !== "");
    const name = t(named.product_name);
    items.push({
      id: null,
      source_item_id: key,
      name,
      strain_name: strained ? t(strained.strain_name) : null,
      strain_type: strained ? t(strained.strain_type) || null : null,
      pos_inventory_type: types[0],
      pos_inventory_category: t(named.category) || null,
      description: name,
      brand_name: null,
      vendor_name: null,
      category: null,
      total_thc_json: null,
      total_cbd_json: null,
      compounds_json: null,
    });
  }
  return { items, skipped };
}

/** The owner's note in the batch: what was reported from the lot itself. */
export function lotFactsMessage(n: number): string {
  return `${n} product(s) have no shop card yet, or a hidden one. Their product row was written from the received lot itself (name, LCB type, strain and weight from the vendor's transfer), so the lots and their sales are reported. Making the card later does not change what CCRS holds.`;
}

export function __runCcrsLotFactsProductTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`ccrs-lot-facts-product: ${m}`);
    }
  };
  const lot = (o: Partial<LotFacts>): LotFacts => ({
    id: "a",
    lot_code: "L1",
    pos_product_key: "K1",
    product_name: "Dark Chocolate 300mg",
    strain_name: "Mixed",
    strain_type: "hybrid",
    inventory_type: "Solid Edible",
    category: "EndProduct",
    disposition: "accepted",
    received_on: "2026-11-03",
    ...o,
  });
  const run = (ls: LotFacts[], keys: string[] = [], skip: string[] = []) => productsFromLotFacts(ls, new Set(keys), new Set(skip));
  const one = run([lot({})]);
  ok(one.items.length === 1 && one.items[0].source_item_id === "K1" && one.items[0].pos_inventory_type === "Solid Edible", "a received lot with no card gets a product row");
  ok(one.items[0]?.strain_name === "Mixed" && one.items[0]?.description === "Dark Chocolate 300mg", "facts come from the lot");
  ok(run([lot({})], ["K1"]).items.length === 0, "a key with a card keeps the card");
  ok(run([lot({})], [], ["K1"]).items.length === 0, "an ambiguous key is not decided here");
  ok(run([lot({ disposition: "rejected_at_dock" })]).items.length === 0, "a load refused at the dock is not ours");
  ok(run([lot({ disposition: null })]).items.length === 0, "a lot nobody accepted is not reported");
  ok(run([lot({ received_on: null })]).items.length === 0, "no received day, no row");
  const noType = run([lot({ inventory_type: " " })]);
  ok(noType.items.length === 0 && noType.skipped[0]?.reason === "the lot has no LCB inventory type", "a missing type is never guessed");
  ok(run([lot({ product_name: null })]).skipped[0]?.reason === "the lot has no product name", "a missing name is never guessed");
  const mixed = run([lot({}), lot({ id: "b", inventory_type: "Liquid Edible" })]);
  ok(mixed.items.length === 0 && /different LCB types/.test(mixed.skipped[0]?.reason ?? ""), "disagreeing types are held");
  ok(run([lot({ strain_name: null })]).items[0]?.strain_name === null, "a missing strain stays missing");
  const two = [lot({ id: "b", received_on: "2026-11-09", product_name: "Later name" }), lot({ id: "a" })];
  ok(run(two).items[0]?.name === "Dark Chocolate 300mg" && run([...two].reverse()).items[0]?.name === "Dark Chocolate 300mg", "oldest lot names the product, in any order");
  return { passed, failed };
}
