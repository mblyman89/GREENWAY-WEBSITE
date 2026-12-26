import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { __runSageOpeningMapCoreTests, buildSageOpeningMap } from "@/lib/accounting/sage-opening-map-core";

const src = (p: string) => readFileSync(p, "utf8");
const seed = src("supabase/migrations/0173_chart_of_accounts.sql");

describe("I-02: Sage accounts to opening balances", () => {
  it("passes its self-tests", () => expect(__runSageOpeningMapCoreTests()).toBeGreaterThanOrEqual(14));
  it("never pre-fills Sage's own figure", () => {
    const s = src("src/app/admin/books/conversion/sage-opening-section.tsx");
    expect(s).not.toMatch(/defaultValue=\{[^}]*(sageCents|cents)/i);
    expect(s).toContain('name="amount" required');
  });
  it("only reads: rows are staged by the existing guarded door", () => {
    expect(src("src/lib/accounting/sage-opening-map.ts")).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
  });
  it("carries nothing the reviewed map says to retire or rebuild", () => {
    for (const id of ["20009-GRNWY", "20000-GRNWY", "11001-GRNWY", "42000-OTHER"]) {
      expect(seed).toContain(id);
      const m = buildSageOpeningMap("greenway", [{ account_id: id, description: "x", amount_cents: 100 }]);
      expect(m.targets).toEqual([]);
    }
  });
});
