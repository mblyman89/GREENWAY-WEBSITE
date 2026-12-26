import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const migs = readdirSync("supabase/migrations").filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();

describe("GW-072: no staff-wide write rule comes back", () => {
  it("no migration after 0394 gives every staff login write access", () => {
    for (const f of migs.filter((m) => m > "0394")) {
      const sql = read(`supabase/migrations/${f}`).replace(/--[^\n]*/g, "");
      for (const p of sql.match(/create policy[\s\S]*?;/gi) ?? []) {
        if (/for\s+select/i.test(p)) continue;
        expect(p, f).not.toMatch(/is_staff\(\)|auth\.role\(\)\s*=\s*'authenticated'/i);
      }
      expect(sql, f).not.toMatch(/grant\s+all[^;]*\bto\b[^;]*\b(anon|authenticated)\b/i);
      expect(sql, f).not.toMatch(/grant[^;]*(insert|update|delete|truncate)[^;]*\bto\b[^;]*\banon\b/i);
    }
  });

  it("the app writes with a person's login only to the four tables 0394 leaves open", () => {
    const allowed = new Set(["gl_opening_balances", "gl_payroll_allocations", "inventory_audit_sessions", "inventory_audit_lines"]);
    const files = readdirSync("src/lib", { recursive: true }).map(String).filter((f) => f.endsWith(".ts"));
    const seen = new Set<string>();
    for (const f of files) {
      const src = read(`src/lib/${f}`).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      if (!src.includes("createBooksClient(") || src.includes("createSupabaseAdminClient(")) continue;
      for (const m of src.matchAll(/\.from\("([a-z_]+)"\)\s*\.(insert|update|upsert|delete)\(/g)) {
        expect(allowed.has(m[1]), `${f} writes ${m[1]}`).toBe(true);
        seen.add(m[1]);
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

describe("GW-109: a reversed entry stops counting as done", () => {
  it("the bank, ATM and payroll readers skip reversed entries", () => {
    expect(read("src/lib/accounting/bank-expense-service.ts")).toMatch(/\.in\("source_ref", chunk\)[\s\S]{0,120}\.neq\("status", "reversed"\)/);
    expect(read("src/lib/accounting/reports/atm-activity-store.ts")).toMatch(/atm-settle:%"\)\s*\.neq\("status", "reversed"\)/);
    expect(read("src/lib/payroll/pay-run-sick-store.ts")).toContain("loadRunsInBooks(");
    expect(read("src/lib/payroll/runs-in-books-core.ts")).toContain('entry !== "reversed"');
    expect(read("src/lib/payroll/pay-run-persist-store.ts")).toMatch(/stands = [^\n]*!== "reversed"/);
  });
});
