/**
 * tests/compliance/register-scan-card-names.test.ts  (register-scan-fixes E)
 *
 * Published menu cards whose name describes a different product than their
 * lots are LISTED (read-only, scoped to the published version, paged) with a
 * proposed name from the lots. Nothing is renamed automatically.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkCardName, findNameMismatches } from "@/lib/menu/menu-name-mismatch-core";

const read = (p: string) => readFileSync(p, "utf8");

describe("register-scan-fixes E: menu card names", () => {
  it("a different flavor is listed with the lot's name proposed", () => {
    const r = checkCardName({ id: "c", name: "BLAZE Gummy Zero Sugar Green Apple", brandName: "BLAZE" }, [{ id: "l", productName: "BLAZE Gummy Watermelon 100mg" }]);
    expect(r?.kind).toBe("mismatch");
    expect(r?.proposedName).toBe("BLAZE Gummy Watermelon 100mg");
  });

  it("strain shortening and size-only differences are not listed", () => {
    expect(checkCardName({ id: "c", name: "Apricot Haze", brandName: "Rove" }, [{ id: "l", productName: "Rove - Apricot Haze Live Resin Cartridge 1g" }])).toBeNull();
    expect(checkCardName({ id: "c", name: "SPR - Sour Diesel -7g" }, [{ id: "l", productName: "SPR - Sour Diesel 3.5g" }])).toBeNull();
  });

  it("lots that disagree get no proposed name", () => {
    const rows = findNameMismatches([{ id: "c", name: "Gelato" }], new Map([["c", [{ id: "a", productName: "Runtz 1g" }, { id: "b", productName: "Zkittlez 1g" }]]]));
    expect(rows).toHaveLength(1);
    expect(rows[0].proposedName).toBeNull();
  });

  it("the store is read-only and scoped to the published version", () => {
    const s = read("src/lib/menu/menu-name-mismatch-store.ts");
    expect(s).toContain('.eq("menu_version_id", versionId)');
    expect(s).toContain('.eq("status", "published")');
    expect(s).toContain(".range(from, to)");
    expect(s).not.toMatch(/\.update\(|\.insert\(|\.upsert\(|\.delete\(|\.rpc\(/);
  });

  it("the Card names tab is on Register scans", () => {
    const p = read("src/app/admin/inventory/scans/page.tsx");
    expect(p).toContain('{ id: "names", label: "Card names" }');
    expect(p).toContain('data-testid="scans-names"');
  });
});
