/**
 * GW-067. Sales tax follows the day of the sale. 9.3% through 12/31/2026,
 * 9.4% from 1/1/2027, on or off line, with nobody changing a setting.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import * as ts from "typescript";

import { extractTaxes } from "@/lib/accounting/sale-journal-core";
import { splitRefund } from "@/lib/accounting/refund-journal-core";
import { computeOrderTotals, taxInclusiveDivisor } from "@/lib/orders/order-pricing-core";
import {
  __pinSaleDayForTests,
  currentSaleDay,
  salesTaxRangeText,
  salesTaxRatesAt,
  salesTaxRatesOn,
  salesTaxRatesToday,
  salesTaxStepDays,
} from "@/lib/tax/sales-tax-schedule-core";

const SRC = join(process.cwd(), "src");
function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(n) && !/\.(test|d)\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

describe("GW-067: the change happens at midnight Pacific", () => {
  it("one minute apart, two rates", () => {
    expect(salesTaxRatesAt("2027-01-01T07:59:00Z").combinedBps).toBe(930); // 11:59 pm 12/31
    expect(salesTaxRatesAt("2027-01-01T08:00:00Z").combinedBps).toBe(940); // 12:00 am 1/1
  });

  it("$100.00 of cannabis, both sides of the change", () => {
    expect(extractTaxes(10_000, true, "2026-12-31")).toEqual({ revenueCents: 6_835, exciseCents: 2_529, salesTaxCents: 636 });
    const after = extractTaxes(10_000, true, "2027-01-01");
    expect(after.exciseCents).toBe(2_527);
    expect(after.salesTaxCents).toBe(642);
    expect(after.revenueCents + after.exciseCents + after.salesTaxCents).toBe(10_000);
  });

  it("the shelf price does not move, only the split inside it", () => {
    const line = [{ category: "flower", quantity: 1, unitPriceMinorUnits: 3_500, regularPriceMinorUnits: 3_500 }];
    const a = computeOrderTotals(line, "2026-12-31");
    const b = computeOrderTotals(line, "2027-01-01");
    expect(b.totalMinorUnits).toBe(a.totalMinorUnits);
    expect(b.estimatedTaxMinorUnits).toBeGreaterThan(a.estimatedTaxMinorUnits);
  });

  it("a January refund of a December sale gives back the tax December collected", () => {
    const lines = [{ categorySlug: "flower", paidCents: 10_000 }];
    __pinSaleDayForTests("2027-01-03");
    const dec = splitRefund(lines, "2026-12-30");
    const jan = splitRefund(lines, "2027-01-02");
    expect(dec.salesTaxCents).toBe(636);
    expect(jan.salesTaxCents).toBe(642);
  });

  it("'today' moves by itself, and a report across the change names both rates", () => {
    __pinSaleDayForTests("2026-12-31");
    expect(salesTaxRatesToday().combinedBps).toBe(930);
    __pinSaleDayForTests("2027-01-01");
    expect(currentSaleDay()).toBe("2027-01-01");
    expect(salesTaxRatesToday().combinedBps).toBe(940);
    expect(salesTaxRangeText("2026-12-01", "2027-01-31", "combinedBps")).toContain("9.4%");
    expect(salesTaxRangeText("2026-12-01", "2026-12-31", "combinedBps")).toBe("9.3%");
    expect(salesTaxStepDays()).toContain("2027-01-01");
  });

  it("a missing or odd day is an error, never a guess", () => {
    for (const bad of ["", "1/1/2027", "2027-1-1"]) expect(() => salesTaxRatesOn(bad)).toThrow();
    expect(taxInclusiveDivisor("merch", "2027-01-01")).toBeCloseTo(1.094, 10);
  });
});

describe("GW-067: nothing in the live code has its own copy of the rate", () => {
  const RATE = new Set(["930", "940", "0.093", "0.094", "1.093", "1.094", "1.463", "1.464", "14630", "14640", "10930", "10940", "0.463", "0.464"]);
  /** Not a sales tax rate. Each entry says why. */
  const OK: Record<string, string> = {
    "lib/accounting/tax-rate-verification-core.ts": "the registry itself: the one place the rates are written",
  };
  // A number literal inside a self-test (__run…Tests) or a fixture is an answer, not a rule.
  const inTest = (n: ts.Node): boolean => {
    for (let p: ts.Node | undefined = n; p; p = p.parent) {
      if ((ts.isFunctionDeclaration(p) || ts.isVariableDeclaration(p)) && p.name && /^(__|FIXTURE|TEST)/.test(p.name.getText())) return true;
    }
    return false;
  };

  it("no 9.3% or 9.4% in any form outside the registry", () => {
    const found: string[] = [];
    let pins = 0;
    for (const f of files(SRC)) {
      const text = readFileSync(f, "utf8");
      const rel = relative(SRC, f);
      if (text.includes("__pinSaleDayForTests") && rel !== "lib/tax/sales-tax-schedule-core.ts") pins += 1;
      if (OK[rel] || !/930|940|\.09[34]|1\.46[34]|0\.46[34]|146[34]0/.test(text)) continue;
      const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const walk = (n: ts.Node): void => {
        if (ts.isNumericLiteral(n) && RATE.has(n.getText().replace(/_/g, "")) && !inTest(n)) {
          found.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText()}`);
        }
        ts.forEachChild(n, walk);
      };
      walk(sf);
    }
    expect(found).toEqual([]);
    expect(pins).toBe(0);
  }, 120_000);
});
