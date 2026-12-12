import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { factoryResetUnlocked } from "@/lib/accounting/factory-reset-core";

// BK5 / standing rule 19: Greenway is live; the factory reset stays locked and hidden.
describe("BK5 · the factory reset is locked", () => {
  it("only an explicit 'on' unlocks it", () => {
    expect(factoryResetUnlocked(undefined)).toBe(false);
    expect(factoryResetUnlocked("")).toBe(false);
    expect(factoryResetUnlocked("true")).toBe(false);
    expect(factoryResetUnlocked("1")).toBe(false);
    expect(factoryResetUnlocked(" ON ")).toBe(true);
  });
  it("the action refuses before it reads the form or calls the database", () => {
    const a = readFileSync("src/app/admin/settings/actions.ts", "utf8");
    const start = a.indexOf("export async function resetOperationalDataAction");
    const lock = a.indexOf("factoryResetUnlocked(process.env.FACTORY_RESET_UNLOCK)", start);
    expect(lock).toBeGreaterThan(start);
    expect(lock).toBeLessThan(a.indexOf("evaluateResetRequest(", start));
    expect(lock).toBeLessThan(a.indexOf("await runFactoryReset(", start));
  });
  it("the page shows the lock, and Settings no longer links to it", () => {
    const page = readFileSync("src/app/admin/settings/reset/page.tsx", "utf8");
    expect(page).toContain("factoryResetUnlocked(process.env.FACTORY_RESET_UNLOCK)");
    expect(readFileSync("src/app/admin/settings/page.tsx", "utf8")).not.toContain('href: "/admin/settings/reset"');
  });
  it("0385 revokes the deleting functions from public, anon and authenticated (the app's role)", () => {
    const sql = readFileSync("supabase/migrations/0385_lock_factory_reset.sql", "utf8");
    expect(sql).toContain("revoke execute on function public.gl_factory_reset(text, boolean) from public, anon, authenticated;");
    expect(sql).toContain("revoke execute on function public.reset_operational_data(boolean) from public, anon, authenticated;");
    expect(sql).not.toMatch(/\b(delete|truncate|drop)\b/i);
  });
});
