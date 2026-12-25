import { describe, it, expect } from "vitest";
import {
  TAX_RATE_REGISTRY,
  checkTaxRates,
  expectedRate,
  formatRate,
  parseDorAddressRates,
  compareDorLookup,
  rateForPeriod,
} from "@/lib/accounting/tax-rate-verification-core";

const LIVE = { excise: 3700, state_sales: 650, local_sales: 280, bo_retailing: 4710, bo_service: 15000 };
const NEW = { ...LIVE, local_sales: 290, bo_retailing: 5000 };

describe("BA-9 registry", () => {
  it("every rate has an official https source", () => {
    for (const r of TAX_RATE_REGISTRY)
      for (const s of r.schedule) expect(s.source.url).toMatch(/^https:\/\/(app\.leg\.wa\.gov|dor\.wa\.gov|webgis\.dor\.wa\.gov)\//);
  });
  it("knows the 1/1/2027 changes", () => {
    const local = TAX_RATE_REGISTRY.find((r) => r.key === "local_sales")!;
    expect(expectedRate(local, "2026-12-31").value).toBe(280);
    expect(expectedRate(local, "2027-01-01").value).toBe(290);
    const bo = TAX_RATE_REGISTRY.find((r) => r.key === "bo_retailing")!;
    expect(expectedRate(bo, "2027-01-01").value).toBe(5000);
  });
  it("formats", () => {
    expect(formatRate(290, "bps")).toBe("2.9%");
    expect(formatRate(3700, "bps")).toBe("37%");
    expect(formatRate(4710, "millionths")).toBe("0.004710");
  });
});

describe("BA-9 checkTaxRates", () => {
  it("today (12/24/2026): warns of the B&O change the owner types; sales tax changes by itself", () => {
    const r = checkTaxRates(LIVE, "2026-12-24");
    expect(r.level).toBe("warning");
    expect(r.checks.filter((c) => c.level === "warning").map((c) => c.key).sort()).toEqual(["bo_retailing"]);
    const local = r.checks.find((c) => c.key === "local_sales")!;
    expect(local.level).toBe("ok");
    expect(JSON.stringify(local)).toContain("nothing to change");
  });
  it("well before a change: green", () => {
    expect(checkTaxRates(LIVE, "2026-11-15").level).toBe("ok");
  });
  it("1/1/2027 and the rate in use is still the old one: critical, goes to the developer", () => {
    const r = checkTaxRates(LIVE, "2027-01-01");
    expect(r.level).toBe("critical");
    const c = r.checks.find((x) => x.key === "local_sales")!;
    expect(c.level).toBe("critical");
    expect(c.steps.join(" ")).toMatch(/developer/i);
  });
  it("1/1/2027 updated: green", () => {
    expect(checkTaxRates(NEW, "2027-01-02").level).toBe("ok");
  });
  it("updated too early: critical (December would be over-taxed)", () => {
    expect(checkTaxRates(NEW, "2026-12-24").checks.find((c) => c.key === "local_sales")!.level).toBe("critical");
  });
  it("overdue re-verification is a warning", () => {
    const r = checkTaxRates(NEW, "2027-06-01");
    expect(r.problems).toHaveLength(1);
    expect(r.level).toBe("warning");
  });
});

describe("BA-9 DOR lookup", () => {
  const XML = `<?xml version="1.0" encoding="utf-8"?><response loccode="1802" localrate=".028" rate=".093" code="2" xmlns=""><addressline code="1802" street="GEIGER RD SE" househigh="4851" houselow="4851" evenodd="O" state="WA" zip="98367" plus4="9350" period="Q42026" rta="N" ptba="Kitsap PTBA" cez="" /><rate name="PORT ORCHARD" code="1802" staterate=".065" localrate=".028" /></response>`;
  it("parses the live response", () => {
    expect(parseDorAddressRates(XML)).toEqual({ locCode: "1802", stateBps: 650, localBps: 280, period: "Q42026" });
  });
  it("rejects a no-match", () => {
    expect(parseDorAddressRates(`<response code="4"><rate code="" staterate="" localrate="" /></response>`)).toBeNull();
    expect(parseDorAddressRates("")).toBeNull();
  });
  it("compares", () => {
    const live = parseDorAddressRates(XML)!;
    expect(compareDorLookup(live, LIVE)).toEqual([]);
    expect(compareDorLookup({ ...live, localBps: 290, period: "Q12027" }, LIVE)[0]).toContain("2.9%");
  });
});

describe("BA-9 rateForPeriod", () => {
  it("December accrued after the owner typed 0.005 still uses 0.00471", () => {
    const r = rateForPeriod("bo_retailing", 5000, "2026-12-31");
    expect(r.value).toBe(4710);
    expect(r.adjusted).toBe(true);
  });
  it("January uses 0.005", () => {
    expect(rateForPeriod("bo_retailing", 5000, "2027-01-31")).toMatchObject({ value: 5000, adjusted: false });
  });
  it("an unknown owner-entered rate is trusted", () => {
    expect(rateForPeriod("bo_retailing", 4800, "2026-12-31")).toMatchObject({ value: 4800, adjusted: false });
  });
});
