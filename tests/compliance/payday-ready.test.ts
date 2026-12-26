import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { __runPaydayReadyCoreTests } from "@/lib/payroll/payday-ready-core";

const src = (p: string) => readFileSync(p, "utf8");

describe("GW-104: ready for payday", () => {
  it("the rules hold", () => expect(__runPaydayReadyCoreTests().failed).toBe(0));
  it("the store only reads, and checks every read", () => {
    const s = src("src/lib/payroll/payday-ready-store.ts");
    expect(s).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    for (const r of ["people", "pay", "w4s", "openings"]) expect(s).toContain(`if (!${r}.ok) return`);
    for (const r of ["next", "first", "policy"]) expect(s).toContain(`if (${r}.error) return`);
  });
  it("no bank or Social Security number leaves the store", () => {
    const s = src("src/lib/payroll/payday-ready-store.ts");
    expect(s).toContain("hasSsn: Boolean(p.ssn_last_four)");
    expect(s).toContain("hasBank: Boolean(p.bank_routing && p.bank_account_number)");
    expect(src("src/app/admin/books/pay-run/PaydayReadyCard.tsx")).not.toMatch(/bank_|ssn_|hasSsn/);
  });
  it("the pay run page shows it behind the owner's door", () => {
    const s = src("src/app/admin/books/pay-run/page.tsx");
    expect(s.indexOf("await requireBooksAccess()")).toBeLessThan(s.indexOf("loadNextPaydayReady()"));
  });
});
