import { describe, expect, it } from "vitest";
import { summariseBillRefusal } from "@/lib/accounting/bill-refusal-summary-core";

const lotPara = (lot: string) =>
  ` lot ${lot}: "EndProduct" is not a product category the books recognise. Nothing was posted, because each category has its own inventory account and three of them are non-cannabis — putting this in the wrong one would change the tax you owe, not just the label. Add "EndProduct" to the category table in receipt-category-core.ts, mapped to whichever of the 21 product lines it belongs to, then receive the delivery again. Nothing is lost by waiting.`;

describe("books-overhaul: vendor-bill refusal summary", () => {
  it("collapses a 37-lot category refusal to one line", () => {
    const note =
      "BILL_CATEGORY_REFUSED: Nothing was recorded. 37 lot(s) on this delivery have a product category the books do not recognise, and each category has its own inventory account — three of them are non-cannabis, so guessing would change the tax you owe." +
      Array.from({ length: 37 }, (_, i) => lotPara(`L${i}`)).join("");
    expect(note.length).toBeGreaterThan(15000);
    const s = summariseBillRefusal(note);
    expect(s).toMatchObject({ code: "BILL_CATEGORY_REFUSED", lots: 37, categories: ["EndProduct"], noBillDue: false });
    expect(s.headline.length).toBeLessThan(120);
  });

  it("free-sample deliveries are not problems", () => {
    const s = summariseBillRefusal("BILL_NO_BILLABLE_LOTS: No payable was recorded, and that is correct. All 6 lot(s) on this delivery are free trade samples (a, b), so nothing is owed to the vendor.");
    expect(s.noBillDue).toBe(true);
    expect(s.headline).toContain("No bill due");
  });

  it("blank and unknown codes stay honest", () => {
    expect(summariseBillRefusal(null).code).toBeNull();
    const s = summariseBillRefusal("BILL_COST_MISSING: Lot X has no unit cost. Enter it on the manifest.");
    expect(s.code).toBe("BILL_COST_MISSING");
    expect(s.headline).toBe("Lot X has no unit cost.");
  });
});
