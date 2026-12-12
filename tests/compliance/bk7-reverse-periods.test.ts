/** BK7 (G-01/G-02): reversal and period close reach the database doors. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SVC = readFileSync("src/lib/accounting/period-service.ts", "utf8");
const ACT = readFileSync("src/app/admin/books/periods/actions.ts", "utf8");
const NAV = readFileSync("src/components/admin/admin-nav-data.ts", "utf8");

describe("BK7 doors", () => {
  it("calls the three 0172 functions through the session (RLS) client", () => {
    expect(SVC).toContain('rpc("gl_reverse_journal"');
    expect(SVC).toContain('rpc("gl_close_period"');
    expect(SVC).toContain('rpc("gl_reopen_period"');
    expect(SVC).toContain("createBooksClient");
    expect(SVC).not.toContain("createSupabaseAdminClient");
  });
  it("looks up the journal per set of books (journal_no is unique per entity)", () => {
    expect(SVC).toContain('.eq("entity_id"');
  });
  it("every action gates on books access first and audits", () => {
    for (const fn of ["closePeriodAction", "reopenPeriodAction", "reverseJournalAction"]) {
      const body = ACT.slice(ACT.indexOf(`export async function ${fn}`));
      const gate = body.indexOf("await requireBooksAccess()");
      expect(gate).toBeGreaterThan(-1);
      expect(gate).toBeLessThan(body.indexOf("await recordAudit("));
    }
  });
  it("is in the Accounting nav", () => {
    expect(NAV).toContain('href: "/admin/books/periods"');
  });
});
