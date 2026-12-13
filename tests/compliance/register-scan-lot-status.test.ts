/**
 * tests/compliance/register-scan-lot-status.test.ts  (register-scan-fixes D)
 *
 * A lot's Active / Sold out status follows its quantity. Writers that set the
 * quantity directly (inventory audit post, customer-return restock) now flip
 * it, compare-and-set and audited; the Lot check tab lists mismatches and the
 * owner's one-time SQL fix uses the same rule. Statuses outside the pair
 * (quarantine, recalled, destroyed) are never touched.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkLots, expectedLotStatus } from "@/lib/inventory/lot-count-check-core";

const read = (p: string) => readFileSync(p, "utf8");

describe("register-scan-fixes D: lot status follows quantity", () => {
  it("the rule flips only Active<->Sold out on the side of zero", () => {
    expect(expectedLotStatus("active", 0)).toBe("sold_out");
    expect(expectedLotStatus("active", -1)).toBe("sold_out");
    expect(expectedLotStatus("sold_out", 3)).toBe("active");
    expect(expectedLotStatus("active", 3)).toBeNull();
    expect(expectedLotStatus("sold_out", 0)).toBeNull();
    expect(expectedLotStatus("quarantine", 0)).toBeNull();
    expect(expectedLotStatus("destroyed", 5)).toBeNull();
    expect(expectedLotStatus("recalled", 5)).toBeNull();
  });

  it("checkLots lists the mismatches first", () => {
    const r = checkLots([
      { id: "a", lotCode: "A", productName: "Alpha", status: "sold_out", onHand: 2, received: 10, isSample: false },
      { id: "b", lotCode: "B", productName: "Beta", status: "active", onHand: 0, received: 10, isSample: false },
      { id: "c", lotCode: "C", productName: "Gamma", status: "active", onHand: 4, received: 10, isSample: false },
    ]);
    expect(r.counts.status_mismatch).toBe(2);
    expect(r.rows[0].kind).toBe("status_mismatch");
  });

  it("the sync is compare-and-set, audited, and never touches a quantity", () => {
    const s = read("src/lib/inventory/lot-count-check-store.ts");
    expect(s).toContain('.eq("status", r.status)');
    expect(s).toContain('q.lte("on_hand_qty", 0)');
    expect(s).toContain('q.gt("on_hand_qty", 0)');
    expect(s).toContain("inventory_lot.status_synced_to_quantity");
    expect(s).not.toMatch(/update\(\{[^}]*on_hand_qty/);
  });

  it("the inventory audit post syncs from the callers, never inside the owner-session store", () => {
    expect(read("src/app/admin/inventory/audits/actions.ts")).toContain("syncStatusesAfterAuditPost(sessionId");
    expect(read("src/lib/inventory/full-count-store.ts")).toContain("syncStatusesAfterAuditPost(s.id");
    expect(read("src/lib/inventory/inventory-audit-store.ts")).not.toMatch(/lot-count-check-store|syncLotStatuses/);
  });

  it("a customer-return restock syncs; a Destroy return does not", () => {
    const d = read("src/lib/inventory/disposition.ts");
    expect(d).toContain('if (!isDestroy) await syncLotStatusesQuietly(admin, [lotId], actorId, "customer return restock")');
  });

  it("the Fix statuses button is gated and audited; the SQL fix uses the same rule", () => {
    const a = read("src/app/admin/inventory/scans/actions.ts");
    expect(a).toContain('requirePermission("inventory.manage")');
    expect(a).toContain("inventory_lot.status_fix_run");
    expect(read("src/app/admin/inventory/scans/page.tsx")).toContain('data-testid="lotcheck-fix-button"');
    const sql = read("docs/sql/lot-status-fix.sql");
    expect(sql).toContain("(l.status = 'active' and l.on_hand_qty <= 0)");
    expect(sql).toContain("(l.status = 'sold_out' and l.on_hand_qty > 0)");
    expect(sql).toContain("inventory_lot.status_synced_to_quantity");
  });
});
