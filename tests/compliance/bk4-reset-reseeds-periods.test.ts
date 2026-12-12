import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// BK4 / bible A-02: a factory reset must leave the books able to post.
describe("BK4 · factory reset re-seeds the accounting periods", () => {
  const service = readFileSync("src/lib/admin/reset-service.ts", "utf8");
  const action = readFileSync("src/app/admin/settings/actions.ts", "utf8");

  it("re-opens this fiscal year and next through gl_open_fiscal_year", () => {
    expect(service).toContain('rpc("gl_open_fiscal_year", { p_fiscal_year: y })');
    expect(service).toContain("const years = [year, year + 1];");
  });

  it("runs after the reset and after the audit (which expects the periods gone), and reports failure", () => {
    const run = action.indexOf("await runFactoryReset(");
    const audit = action.indexOf("await auditFactoryReset()");
    const reseed = action.indexOf("await reseedFiscalPeriods()");
    expect(run).toBeGreaterThan(0);
    expect(audit).toBeGreaterThan(run);
    expect(reseed).toBeGreaterThan(audit);
    expect(action).toContain('problem: "PERIODS_NOT_RESEEDED"');
  });
});
