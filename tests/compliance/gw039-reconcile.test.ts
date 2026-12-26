/** GW-039 / GW-113: every bank and card statement can be compared and signed off. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { __runBankReconcileTests, recView, type RecRow } from "@/lib/accounting/bank-reconcile-core";

const read = (p: string) => readFileSync(p, "utf8");
const sql = read("supabase/migrations/0405_reconcile_by_month_end.sql");
const row: RecRow = { id: "r", accountId: "a", periodEnd: "2027-01-31", closingCents: 5, ledgerCents: 5, inBankCents: 0, inBooksCents: 0, differenceCents: 0, unrecorded: 0, signedOffAt: null };

describe("GW-039 reconcile", () => {
  it("passes its own rules", () => expect(() => __runBankReconcileTests()).not.toThrow());

  it("offers Sign off only for what the database would accept", () => {
    expect(recView(row, false, true).canSign).toBe(true);
    for (const bad of [{ unrecorded: 1 }, { differenceCents: 1 }, { signedOffAt: "2027-02-01" }]) expect(recView({ ...row, ...bad }, false, true).canSign).toBe(false);
    for (const code of ["GL_BANK_UNRECORDED_ITEMS", "GL_BANK_DOES_NOT_TIE", "GL_BANK_ALREADY_SIGNED_OFF", "GL_BANK_CHANGED"]) expect(sql).toContain(code);
  });

  it("is owner only, on the screen, in the actions and in the database", () => {
    const actions = read("src/app/admin/books/bank/actions.ts");
    for (const name of ["runReconcileAction", "signOffReconcileAction"]) {
      const body = actions.slice(actions.indexOf(`export async function ${name}`));
      expect(body.slice(0, 160)).toContain("await requireBooksAccess()");
    }
    const service = read("src/lib/accounting/bank-reconcile-service.ts");
    expect(service).toContain("createBooksClient()");
    expect(service).not.toContain("createSupabaseAdminClient");
    expect(sql.match(/is_owner\(\)/g)!.length).toBeGreaterThanOrEqual(5);
  });

  it("the tab is there and Books Health links to it", () => {
    expect(read("src/app/admin/books/bank/page.tsx")).toContain('key: "reconcile"');
    expect(read("src/lib/accounting/books-health-core.ts")).toContain("/admin/books/bank?tab=reconcile");
  });
});
