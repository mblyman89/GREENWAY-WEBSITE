/** GW-093: product waiting to be destroyed is counted, shown and quick to record. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { __runDestructionQueueTests } from "@/lib/inventory/destruction-queue-core";
import { dispositionErrorMessage } from "@/lib/inventory/disposition-messages-core";

const src = (p: string) => readFileSync(p, "utf8");

describe("GW-093 destructions waiting", () => {
  it("the rules pass their own tests", () => {
    expect(__runDestructionQueueTests()).toEqual({ passed: 14, failed: 0 });
  });
  it("the home page counts them, and a failed read is said out loud", () => {
    const home = src("src/app/admin/page.tsx");
    expect(home).toMatch(/destructionReminder\(summarizeDestructionQueue\(openDestructions\.rows/);
    expect(home).toMatch(/: openDestructions\.error,/);
  });
  it("the page reads every open one, not just the newest 50", () => {
    const page = src("src/app/admin/inventory/disposition/page.tsx");
    expect(page).toContain("listOpenDestructionEvents()");
    expect(page).toContain("destructionNextStep(d, nowMs)");
  });
  it("a group runs the same record check first, then each item on its own, never a recall", () => {
    const all = src("src/app/admin/inventory/disposition/actions.ts");
    const fn = all.slice(all.indexOf("export async function completeDestructionAction"), all.indexOf("export async function cancelDestructionAction"));
    expect(fn.indexOf("evaluateDestructionRecord(")).toBeLessThan(fn.indexOf("for (const eventId of ids)"));
    expect(fn.indexOf("canRecordTogether(event")).toBeLessThan(fn.indexOf("await completeDestruction("));
    expect(fn).toContain("entityId: eventId");
    expect(dispositionErrorMessage("destroy_none")).toMatch(/Tick at least one/);
  });
  it("the shared record fields use the date they are given", () => {
    const page = src("src/app/admin/inventory/disposition/page.tsx");
    const fn = page.slice(page.indexOf("function DestructionRecordFields"), page.indexOf("export default"));
    expect(fn).toContain("defaultValue={today}");
    expect(fn).not.toContain("pacificToday");
  });
});
