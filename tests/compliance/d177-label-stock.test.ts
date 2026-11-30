/**
 * D177 S1 / D288 — Label Studio stock catalogue + printer fit.
 *
 * D288 (owner): the label printer is now a Brother QL-1110NWBC; the Rollo is
 * decommissioned. The catalogue lists Brother DK rolls (continuous and
 * die-cut), each citing where it was verified; the QL-1110NWB feeds labels up
 * to 4.09″ wide at 300 dpi (brother-usa.com/p/thermal-printers-labelers/QL1110NWB).
 */
import { describe, it, expect } from "vitest";
import {
  BROTHER_QL1110NWB,
  LABEL_STOCK,
  __runLabelStockTests,
  checkStockFit,
  continuousStock,
  customStock,
  inToDots,
  printerById,
  stockById,
  stockForPicker,
} from "@/lib/printing/label-stock-core";

describe("label-stock-core (D177 S1 / D288)", () => {
  it("pure self-tests pass", () => {
    const r = __runLabelStockTests();
    expect(r.failed).toBe(0);
    expect(r.passed).toBeGreaterThan(150);
  });

  it("every catalogue entry cites an https source and no Rollo stock is left", () => {
    for (const s of LABEL_STOCK) expect(s.sourceUrl).toMatch(/^https:\/\//);
    expect(LABEL_STOCK.some((s) => /rollo/.test(s.id))).toBe(false);
    expect(stockById("rollo-4x6")).toBeNull();
    expect(printerById("rollo-x1040").id).toBe("brother-ql1110nwb");
  });

  it("the everyday DK-2205 2.4in continuous roll and common die-cuts fit with no block", () => {
    for (const id of ["dk-2205", "dk-1209", "dk-1201", "dk-1241"]) {
      expect(checkStockFit(stockById(id)!, BROTHER_QL1110NWB).severity).not.toBe("block");
    }
  });

  it("continuous rolls take any length and round-trip by id", () => {
    const base = stockById("dk-2205")!;
    expect(base.form).toBe("continuous");
    const s = continuousStock(base, 2.5);
    expect(s.id).toBe("dk-2205-l2.5");
    expect(stockById(s.id)?.feedIn).toBe(2.5);
  });

  it("nothing wider than 4.09in passes on the Brother", () => {
    for (const s of LABEL_STOCK) {
      const total = s.acrossIn * (s.across ?? 1);
      if (total > 4.1) expect(checkStockFit(s, BROTHER_QL1110NWB).severity).toBe("block");
    }
  });

  it("blocked stock is listed after printable stock in the picker", () => {
    const sev = stockForPicker(BROTHER_QL1110NWB).map((p) => p.fit.severity);
    const firstBlock = sev.indexOf("block");
    if (firstBlock >= 0) expect(sev.slice(firstBlock).every((s) => s === "block")).toBe(true);
  });

  it("custom sizes are bounded and round-trip by id", () => {
    expect(customStock(0.1, 1).ok).toBe(false);
    const c = customStock(3.5, 1.75);
    expect(c.ok).toBe(true);
    if (c.ok) expect(stockById(c.stock.id)?.acrossIn).toBe(3.5);
  });

  it("a 2.4in roll is 720 dots wide at 300 dpi", () => {
    expect(inToDots(2.4, 300)).toBe(720);
  });
});
