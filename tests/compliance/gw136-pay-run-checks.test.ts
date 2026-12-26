/**
 * GW-136 to GW-139: what may be paid, checked where it is wired and not only in
 * the pure core. A rule nobody calls protects nobody.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { __runPayRunChecksTests } from "@/lib/payroll/pay-run-checks-core";
import { WAGE_ORDER_KINDS_PRICED } from "@/lib/payroll/garnishment-store";
import { LONGEST_PUNCH_MINUTES } from "@/lib/payroll/timesheet-core";

const src = (p: string) => readFileSync(p, "utf8");

describe("pay run checks", () => {
  it("the pure rules hold", () => {
    expect(__runPayRunChecksTests()).toBeGreaterThanOrEqual(22);
  });

  it("GW-139: every order kind the form offers can be priced", () => {
    const form = src("src/components/admin/books/WageOrderEntryForm.tsx");
    const offered = [...form.matchAll(/\{ value: "([a-z_]+)", label:/g)].map((m) => m[1]);
    const orderKinds = offered.filter((k) => /support|creditor|debt|loan|levy/.test(k));
    expect(orderKinds.length).toBeGreaterThanOrEqual(7);
    for (const kind of orderKinds) expect(WAGE_ORDER_KINDS_PRICED).toContain(kind);
  });

  it("GW-137, 138, 139: the pay run asks each question and turns a bad answer into a stop", () => {
    const run = src("src/lib/payroll/pay-run-store.ts");
    expect(run).toMatch(/w4s\.unreadable\.includes\(id\)[\s\S]{0,80}inputRefusals\.push/);
    expect(run).toMatch(/belowMinimumWage\(\{[\s\S]{0,500}if \(under !== null\) inputRefusals\.push/);
    expect(run).toMatch(/stopsByEmployeeId\.get\(id\)[\s\S]{0,40}inputRefusals\.push/);
  });

  it("GW-136: both ways a manager changes hours ask the pay period first", () => {
    const store = src("src/lib/staffing/store.ts");
    for (const fn of ["updatePunchTimes", "createManualPunch"]) {
      const body = store.slice(store.indexOf(`function ${fn}`));
      const asks = body.indexOf("openHoursForEdit(");
      const writes = Math.min(...[".update({", ".insert({"].map((w) => body.indexOf(w)).filter((i) => i > 0));
      expect(asks).toBeGreaterThan(0);
      expect(asks).toBeLessThan(writes);
    }
  });

  it("GW-105: a punch longer than 16 hours is not paid", () => {
    expect(LONGEST_PUNCH_MINUTES).toBe(16 * 60);
  });
});
