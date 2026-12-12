import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { freightSourceRef, planFreightBill } from "@/lib/accounting/freight-bill-core";

const read = (p: string) => readFileSync(p, "utf8");
const base = { reference: "M-77", carrier: "Fast Freight", billDate: "2026-11-20", amountCents: 4500 };

describe("BK16 freight-in", () => {
  it("owed: Dr 60800 cogs_direct / Cr 30000, balanced, ref by reference+carrier", () => {
    const r = planFreightBill(base);
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.sourceKind).toBe("purchase");
    expect(r.plan.sourceRef).toBe("freight:m-77:fast-freight");
    expect(r.plan.lines.map((l) => [l.accountCode, l.amountCents, l.costClass])).toEqual([
      ["60800", 4500, "cogs_direct"],
      ["30000", -4500, "none"],
    ]);
  });
  it("already paid: credits the bank instead", () => {
    const r = planFreightBill({ ...base, paidFrom: "bank" });
    expect(r.ok && r.plan.lines[1].accountCode).toBe("10200");
  });
  it("refuses missing reference, carrier, pre-cutover and zero", () => {
    const codes = [
      planFreightBill({ ...base, reference: " " }),
      planFreightBill({ ...base, carrier: "" }),
      planFreightBill({ ...base, billDate: "2026-10-01" }),
      planFreightBill({ ...base, amountCents: 0 }),
    ].map((r) => (r.ok ? "" : r.code));
    expect(codes).toEqual(["NO_REFERENCE", "NO_CARRIER", "BEFORE_CUTOVER", "BAD_AMOUNT"]);
    expect(freightSourceRef(" M 77 ", "A&B")).toBe("freight:m-77:a-b");
  });
});

describe("BK16 wiring", () => {
  it("retry re-uses the one bill door; freight drafts via submitJournal; no autoPost", () => {
    const s = read("src/lib/accounting/purchase-books-service.ts");
    expect(s).toContain("postManifestVendorBill(");
    expect(s).toContain("submitJournal(");
    expect(s).toContain("withoutMigrationManifests");
    expect(s).not.toContain("autoPost");
  });
  it("page gated, actions audited", () => {
    expect(read("src/app/admin/books/purchases/page.tsx")).toContain("requireBooksAccess()");
    const a = read("src/app/admin/books/purchases/actions.ts");
    expect(a.match(/requireBooksAccess\(\)/g)?.length).toBe(2);
    expect(a.match(/recordAudit\(/g)?.length).toBe(2);
  });
});
