import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const svc = read("src/lib/accounting/opening-balance-service.ts");
const act = read("src/app/admin/books/conversion/actions.ts");
const page = read("src/app/admin/books/conversion/page.tsx");

describe("BK8 opening balance doors", () => {
  it("calls both security-definer functions through the session client", () => {
    expect(svc).toContain('rpc("gl_bless_opening_balances"');
    expect(svc).toContain('rpc("gl_close_opening_balance_equity"');
    expect(svc).toContain("createBooksClient");
    expect(svc).not.toContain("createSupabaseAdminClient");
  });
  it("stages rows as 'staged' and only deletes unposted rows", () => {
    expect(svc).toContain('status: "staged"');
    expect(svc).toContain('.in("status", ["staged", "excluded"])');
    expect(svc).not.toMatch(/status:\s*"posted"/);
  });
  it("every action gates before it audits, and posting needs typed POST", () => {
    for (const name of ["stageOpeningRowAction", "excludeOpeningRowAction", "deleteOpeningRowAction", "blessOpeningBalancesAction", "closeOpeningEquityAction"]) {
      const body = act.slice(act.indexOf(`export async function ${name}`));
      const end = body.indexOf("\nexport async function", 10);
      const fn = end > 0 ? body.slice(0, end) : body;
      expect(fn.indexOf("requireBooksAccess()")).toBeGreaterThan(0);
      expect(fn.indexOf("requireBooksAccess()")).toBeLessThan(fn.indexOf("recordAudit("));
    }
    expect(act).toContain('!== "POST"');
  });
  it("the conversion page wires the forms", () => {
    expect(page).toContain("action={stageOpeningRowAction}");
    expect(page).toContain("action={blessOpeningBalancesAction}");
    expect(page).toContain("action={closeOpeningEquityAction}");
  });
});
