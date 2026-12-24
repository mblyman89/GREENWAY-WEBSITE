import { describe, it, expect } from "vitest";
import { adminNav } from "@/components/admin/admin-nav-data";
import { subgroupHeaderAt } from "@/components/admin/admin-nav-core";

// P3 (bible 16 §16.4): the Accounting dropdown is grouped into Sage-style modules.
const acc = adminNav.filter((i) => i.group === "Accounting");

describe("P3 — Accounting modules", () => {
  it("every Accounting item belongs to a module", () => {
    expect(acc.every((i) => typeof i.subgroup === "string")).toBe(true);
  });
  it("modules appear once each, in the planned order (daily work first, setup/help last)", () => {
    const headers = acc.map((_, i) => subgroupHeaderAt(acc, i)).filter(Boolean);
    expect(headers).toEqual([
      "Daily work",
      "Banking & Cash",
      "Vendors & Purchases",
      "Inventory, Assets & Loans",
      "General Ledger",
      "Reports",
      "Payroll (live 2027)",
      "Taxes & Filings",
      "Setup & Help",
    ]);
  });
  it("no href was lost or duplicated", () => {
    const hrefs = acc.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toContain("/admin/books/drafts");
    expect(hrefs).toContain("/admin/books/learn");
  });
  it("the home page is first, then the queue (Waiting to Post)", () => {
    expect(acc[0].href).toBe("/admin/books");
    expect(acc[1].href).toBe("/admin/books/drafts");
  });
});
