/**
 * books-overhaul (owner, 2026-12-13: "There are 5 purchases that are blocked
 * due to the books not knowing what endproduct is").
 *
 * Fixture = every lot (178) on the five manifests listed under "Deliveries with
 * no bill in the books" on /admin/books/purchases, read-only from prod on
 * 2026-12-13. The refusal notes on those manifests pre-date D160; with D160
 * 177 of 178 already map. The last one is the legacy WA inventory type
 * "Non-Solvent based Concentrate" (Grow Op Farms WA413287.TRCHWA, Panda Rosin).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { inventoryTypeSlug, mapLotCategory } from "@/lib/accounting/receipt-category-core";

type Lot = { manifest: string; category: string | null; inventory_type: string | null; product_name: string | null };
const lots: Lot[] = JSON.parse(readFileSync("tests/compliance/fixtures/books-overhaul-blocked-lots.json", "utf8"));

describe("books-overhaul: the 5 blocked purchases now map", () => {
  it("fixture is the real 178 lots across 5 manifests", () => {
    expect(lots.length).toBe(178);
    expect(new Set(lots.map((l) => l.manifest)).size).toBe(5);
  });

  it("every lot maps to a cannabis inventory account (no refusals left)", () => {
    const refused = lots.filter((l) => mapLotCategory(l).kind !== "mapped");
    expect(refused).toEqual([]);
    for (const l of lots) {
      const m = mapLotCategory(l);
      if (m.kind === "mapped") expect(["accessories", "paraphernalia", "merch"]).not.toContain(m.slug);
    }
  });

  it("legacy concentrate types file as concentrate (and by product name)", () => {
    expect(mapLotCategory({ category: "EndProduct", inventory_type: "Non-Solvent based Concentrate", product_name: "Chronberry Crunch LR Panda Rosin" })).toMatchObject({ kind: "mapped", slug: "concentrate" });
    expect(inventoryTypeSlug("Hydrocarbon Concentrate", "Live Resin Cart 1g")).toBe("cartridge");
    expect(inventoryTypeSlug("CO2 Concentrate", "Shatter 1g")).toBe("concentrate");
  });
});
