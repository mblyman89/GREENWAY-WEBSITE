import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { planAssetAcquisition, planDepreciation } from "@/lib/accounting/fixed-asset-journal-core";
import { depreciationForYearCents } from "@/lib/accounting/fixed-assets-core";

const read = (p: string) => readFileSync(p, "utf8");
const sum = (ls: { amountCents: number }[]) => ls.reduce((s, l) => s + l.amountCents, 0);

const acq = { entityCode: "greenway" as const, assetTag: "safe 2026", description: "Vault safe", propertyClass: "furniture_fixtures_equipment", costCents: 450000, acquiredOn: "2026-11-15", paidFrom: "bank" as const };

describe("BK13 acquisition", () => {
  it("Dr 21600 / Cr 10200, tag-keyed ref, balance-sheet lines carry no cost class", () => {
    const r = planAssetAcquisition(acq);
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.sourceRef).toBe("fa-acq:greenway:SAFE-2026");
    expect(r.plan.sourceKind).toBe("purchase");
    expect(r.plan.lines.map((l) => [l.accountCode, l.amountCents, l.costClass])).toEqual([["21600", 450000, "none"], ["10200", -450000, "none"]]);
  });
  it("on account credits 30000; land goes to 21100", () => {
    const r = planAssetAcquisition({ ...acq, paidFrom: "payable", propertyClass: "land" });
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.lines.map((l) => l.accountCode)).toEqual(["21100", "30000"]);
  });
  it("refuses bad input", () => {
    expect(planAssetAcquisition({ ...acq, assetTag: "" }).ok).toBe(false);
    expect(planAssetAcquisition({ ...acq, propertyClass: "boat" }).ok).toBe(false);
    expect(planAssetAcquisition({ ...acq, costCents: 0 }).ok).toBe(false);
    expect(planAssetAcquisition({ ...acq, acquiredOn: "2026-13-01" }).ok).toBe(false);
  });
});

const bldg = { entityCode: "landholding" as const, assetTag: "BLDG", description: "Store building", propertyClass: "nonresidential_real", basisCents: 39000000, placedInServiceYear: 2026, placedInServiceMonth: 11, taxYear: 2027 };

describe("BK13 depreciation", () => {
  it("computes 39-year real property from the core table, Dr 78010 / Cr 21900, dated 12-31", () => {
    const r = planDepreciation(bldg);
    if (!r.ok) throw new Error(r.message);
    const expected = depreciationForYearCents({ ...bldg, propertyClass: "nonresidential_real", depreciableBasisCents: bldg.basisCents }, 2027);
    expect(expected).toBeGreaterThan(0);
    expect(r.computed).toBe(true);
    expect(r.plan.journalDate).toBe("2027-12-31");
    expect(r.plan.sourceRef).toBe("depr:landholding:BLDG:2027");
    expect(r.plan.lines.map((l) => [l.accountCode, l.amountCents, l.costClass])).toEqual([["78010", expected, "separate_business"], ["21900", -expected, "none"]]);
    expect(sum(r.plan.lines)).toBe(0);
  });
  it("cannabis entity's depreciation is 280E nondeductible", () => {
    const r = planDepreciation({ ...bldg, entityCode: "greenway" });
    if (!r.ok) throw new Error(r.message);
    expect(r.plan.lines[0]!.costClass).toBe("nondeductible_280e");
  });
  it("a class without a verified table needs the owner's figure and never guesses", () => {
    const fx = { ...bldg, propertyClass: "furniture_fixtures_equipment" };
    const no = planDepreciation(fx);
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.code).toBe("NEEDS_OWNER_AMOUNT");
    const yes = planDepreciation({ ...fx, ownerAmountCents: 64305 });
    if (!yes.ok) throw new Error(yes.message);
    expect(yes.computed).toBe(false);
    expect(yes.plan.lines[0]!.amountCents).toBe(64305);
  });
  it("land is never depreciated; pre-2026 years refused", () => {
    expect(planDepreciation({ ...bldg, propertyClass: "land", ownerAmountCents: 100 }).ok).toBe(false);
    expect(planDepreciation({ ...bldg, taxYear: 2025 }).ok).toBe(false);
  });
});

describe("BK13 wiring", () => {
  it("is gated, audited, drafts only, in the nav", () => {
    const svc = read("src/lib/accounting/fixed-asset-service.ts");
    expect(svc).toContain("submitCompanyPlan(");
    expect(svc).not.toMatch(/autoPost/);
    const act = read("src/app/admin/books/fixed-assets/actions.ts");
    expect(act.match(/requireBooksAccess\(\)/g)?.length).toBe(2);
    expect(act.match(/recordAudit\(/g)?.length).toBe(2);
    expect(read("src/components/admin/admin-nav-data.ts")).toContain('"/admin/books/fixed-assets"');
  });
});
