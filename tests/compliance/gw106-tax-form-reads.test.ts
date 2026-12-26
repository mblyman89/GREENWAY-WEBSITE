import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fail = vi.hoisted(() => ({ table: "" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      const row = table === "license_settings" ? { license_number: "1", trade_name: "T", location_address: "A", city: "C", contact_email: "e@example.com" } : null;
      const out = () => (table === fail.table ? { data: null, error: { message: "boom" } } : { data: row ?? [], error: null });
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "or", "gte", "lt", "lte", "in", "is", "order", "range", "limit", "not", "insert"]) q[m] = () => q;
      q.maybeSingle = async () => (table === fail.table ? { data: null, error: { message: "boom" } } : { data: row, error: null });
      q.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(out()).then(res, rej);
      return q;
    },
  }),
}));

import { buildLiq1295Xlsx, computeExciseReturnForMonth, logExciseReturnBatch } from "@/lib/compliance/excise-return";
import { readCannabisCategorySet } from "@/lib/reports/tax";

const src = (p: string) => readFileSync(p, "utf8");
beforeEach(() => void (fail.table = ""));

describe("GW-106: no tax form from numbers that failed to load", () => {
  it("a month that loads and has no sales still makes a form", async () => {
    const d = await computeExciseReturnForMonth(1, 2027);
    expect(d.warnings.join()).toContain("No cannabis sales found");
    expect((await buildLiq1295Xlsx(d)).length).toBeGreaterThan(1000);
  });
  it.each(["orders", "medical_exempt_sales", "license_settings"])("no form when %s fails, and it never says no sales", async (table) => {
    fail.table = table;
    const d = await computeExciseReturnForMonth(1, 2027);
    expect(d.warnings.some((w) => w.startsWith("Could not load"))).toBe(true);
    expect(d.warnings.join()).not.toContain("No cannabis sales found");
    await expect(buildLiq1295Xlsx(d)).rejects.toThrow("No form was made");
  });
  it("a failed category list throws for a tax form", async () => {
    fail.table = "tax_category_rules";
    await expect(readCannabisCategorySet()).rejects.toThrow("boom");
    for (const f of ["src/lib/reports/wa-tax.ts", "src/lib/compliance/ccrs-sales.ts", "src/lib/compliance/excise-return.ts"]) expect(src(f), f).not.toContain("getCannabisCategorySet");
  });
  it("a record that was not saved is reported", async () => {
    const d = await computeExciseReturnForMonth(1, 2027);
    fail.table = "excise_return_batches";
    expect(await logExciseReturnBatch(d, "f.xlsx", null)).toEqual({ ok: false, message: "boom" });
    expect(src("src/app/admin/reports/excise/actions.ts")).toContain("do not send it again");
  });
});
