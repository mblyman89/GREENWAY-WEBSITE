import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { planVendorPayment, vendorPaymentSourceRef } from "@/lib/accounting/vendor-payment-journal-core";

const read = (p: string) => readFileSync(p, "utf8");
const pay = { id: "vp1", paidDate: "2026-11-20", amountCents: 125050, method: "ach", vendorName: "Grow Co", manifestNumber: "M-77" };

describe("BK15 vendor payment journal", () => {
  it("ACH: Dr 30000 / Cr 10200, balanced, 'none' class, ref by payment id", () => {
    const r = planVendorPayment(pay);
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.sourceKind).toBe("purchase");
    expect(r.plan.entityCode).toBe("greenway");
    expect(r.plan.sourceRef).toBe("vendor-pay:vp1");
    expect(r.plan.lines.map((l) => [l.accountCode, l.amountCents, l.costClass])).toEqual([
      ["30000", 125050, "none"],
      ["10200", -125050, "none"],
    ]);
  });
  it("cash payments come out of the vault (10100)", () => {
    const r = planVendorPayment({ ...pay, method: "cash" });
    expect(r.ok && r.plan.lines[1].accountCode).toBe("10100");
  });
  it("refuses pre-cutover, zero and missing ids", () => {
    const a = planVendorPayment({ ...pay, paidDate: "2026-10-30" });
    expect(a.ok ? "" : a.code).toBe("BEFORE_CUTOVER");
    const b = planVendorPayment({ ...pay, amountCents: 0 });
    expect(b.ok ? "" : b.code).toBe("BAD_AMOUNT");
    const c = planVendorPayment({ ...pay, id: "" });
    expect(c.ok ? "" : c.code).toBe("NO_PAYMENT");
    expect(vendorPaymentSourceRef("x")).toBe("vendor-pay:x");
  });
});

describe("BK15 wiring", () => {
  it("the service refuses unless the manifest bill is in the books, and drafts via submitJournal", () => {
    const s = read("src/lib/accounting/vendor-payment-service.ts");
    expect(s).toContain("manifest:${(r.manifest_number");
    expect(s).toContain("refsInBooks([billRefOf(r)])");
    expect(s).toContain("is not in the books yet");
    expect(s).toContain("submitJournal(");
    expect(s).not.toContain("autoPost");
  });
  it("the page is gated and the action audits", () => {
    expect(read("src/app/admin/books/vendor-payments/page.tsx")).toContain("requireBooksAccess()");
    const a = read("src/app/admin/books/vendor-payments/actions.ts");
    expect(a).toContain("requireBooksAccess()");
    expect(a).toContain("recordAudit(");
  });
});
