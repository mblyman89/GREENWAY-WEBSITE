/**
 * tests/compliance/ba4c-credit-aware-match.test.ts  (BA-4c)
 *
 * Owner, verbatim: "the total invoice is 2974.70, however, there is one line
 * item that is a credit, for 299.70, reducing the invoice total to 2675. we
 * paid 2675 for the invoice ... make sure line item credits and such get
 * special treatment or are included and not missed."
 *
 * The figures below are the REAL manifests in the database (12/2026).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { billDateForAccepted, creditAwareMatchInput, threeWayMatch } from "@/lib/accounting/vendor-bill-core";
import { INFERRED_CREDIT_LABEL, inferredCreditOf } from "@/lib/inventory/invoice-adjustments-core";

const m = (x: Parameters<typeof creditAwareMatchInput>[0]) => {
  const { note, ...input } = creditAwareMatchInput(x);
  return { r: threeWayMatch(input), note };
};

describe("1. a documented credit no longer breaks the three-way match", () => {
  it("Bellevue 01M624SC4JCCB917: lines $2,974.70, printed credit -$299.70, printed total $2,675.00 -> matched", () => {
    const { r, note } = m({ linesCents: 297470, billCreditCents: -29970, inferredCreditCents: 0, printedTotalCents: 267500, goodsReceived: false });
    expect(r.matched).toBe(true);
    expect(r.worstGapCents).toBe(0);
    expect(note).toBeNull();
  });
  it("the old gross-vs-net comparison was the defect (it reported a $299.70 gap)", () => {
    expect(threeWayMatch({ orderedCents: 297470, receivedCents: null, invoicedCents: 267500, toleranceCents: 0 }).worstGapCents).toBe(29970);
  });
  it("a credit added by hand on Vendor payments matches the printed total after it", () => {
    expect(m({ linesCents: 297470, billCreditCents: -29970, inferredCreditCents: 0, printedTotalCents: 267500, goodsReceived: true }).r.matched).toBe(true);
  });
  it("Alki -$0.05 and Two Heads -$0.41 inferred rounding credits match", () => {
    expect(m({ linesCents: 164205, billCreditCents: -5, inferredCreditCents: -5, printedTotalCents: 164200, goodsReceived: false }).r.matched).toBe(true);
    expect(m({ linesCents: 170530, billCreditCents: -41, inferredCreditCents: -41, printedTotalCents: 170489, goodsReceived: false }).r.matched).toBe(true);
  });
});

describe("2. anything not documented still goes to a human", () => {
  it("Sungrown: a $40.00 credit only INFERRED from the total is a draft, with a note", () => {
    const { r, note } = m({ linesCents: 52600, billCreditCents: -4000, inferredCreditCents: -4000, printedTotalCents: 48600, goodsReceived: false });
    expect(r.matched).toBe(false);
    expect(note).toMatch(/inferred/);
  });
  it("Fire Bros: the invoice prints $79.98 MORE than the lines -> draft with a note", () => {
    const { r, note } = m({ linesCents: 744925, billCreditCents: 0, inferredCreditCents: 0, printedTotalCents: 752923, goodsReceived: false });
    expect(r.matched).toBe(false);
    expect(r.worstGapCents).toBe(7998);
    expect(note).toMatch(/prints \$7,529\.23/);
  });
  it("a printed total of $0 is not evidence (Translucency) -> a person checks it (GW-095)", () => {
    expect(m({ linesCents: 145782, billCreditCents: 0, inferredCreditCents: 0, printedTotalCents: 0, goodsReceived: false }).r.matched).toBe(false);
  });
  it("no printed total is never compared with the bill itself (GW-095)", () => {
    const { note, ...input } = creditAwareMatchInput({ linesCents: 100000, billCreditCents: 0, inferredCreditCents: 0, printedTotalCents: null, goodsReceived: true });
    expect(input).toEqual({ orderedCents: null, receivedCents: null, invoicedCents: 100000, toleranceCents: 0 });
    expect(note).toMatch(/not checked against it/);
  });
});

describe("3. helpers + wiring", () => {
  it("inferredCreditOf only counts inferred credits", () => {
    expect(inferredCreditOf([{ kind: "credit", label: "Discount: Credit", amountMinor: -29970 }])).toBe(0);
    expect(inferredCreditOf([{ kind: "credit", label: INFERRED_CREDIT_LABEL, amountMinor: -41 }])).toBe(-41);
    expect(inferredCreditOf(null)).toBe(0);
  });
  it("a retried bill is dated the Pacific day the delivery was accepted", () => {
    expect(billDateForAccepted("2026-11-03T19:30:55.606Z", "2026-12-14")).toBe("2026-11-03");
    expect(billDateForAccepted("2026-11-04T06:30:00Z", "2026-12-14")).toBe("2026-11-03");
    expect(billDateForAccepted(null, "2026-12-14")).toBe("2026-12-14");
  });
  it("the bill service uses the credit-aware match and Retry uses the accept date", () => {
    const root = path.resolve(__dirname, "../..");
    const svc = readFileSync(path.join(root, "src/lib/accounting/vendor-bill-service.ts"), "utf8");
    expect(svc).toMatch(/creditAwareMatchInput\(/);
    expect(svc).not.toMatch(/orderedCents: translated\.totalCents/);
    const retry = readFileSync(path.join(root, "src/lib/accounting/purchase-books-service.ts"), "utf8");
    expect(retry).toMatch(/billDateForAccepted\(/);
  });
});

describe("4. the Receiving table says what the credit is", () => {
  it("shows inferred credits and a printed total that disagrees", () => {
    const t = readFileSync(path.resolve(__dirname, "../..", "src/components/admin/inventory/EmailIntakeTable.tsx"), "utf8");
    expect(t).toMatch(/invoice-credit-note/);
    expect(t).toMatch(/inferred - check invoice/);
    expect(t).toMatch(/invoice-printed-mismatch/);
  });
});
