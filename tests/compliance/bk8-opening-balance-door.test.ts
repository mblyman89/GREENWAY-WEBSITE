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
    for (const name of ["stageOpeningRowAction", "excludeOpeningRowAction", "deleteOpeningRowAction", "blessOpeningBalancesAction", "closeOpeningEquityAction", "approveOpeningInventoryAction"]) {
      const body = act.slice(act.indexOf(`export async function ${name}`));
      const end = body.indexOf("\nexport async function", 10);
      const fn = end > 0 ? body.slice(0, end) : body;
      expect(fn.indexOf("requireBooksAccess()")).toBeGreaterThan(0);
      expect(fn.indexOf("requireBooksAccess()")).toBeLessThan(fn.indexOf("recordAudit("));
    }
    expect(act).toContain('!== "POST"');
  });
  it("GW-134: refuses to post on top of the rehearsal, before the database is asked", () => {
    const fn = svc.slice(svc.indexOf("export async function blessOpeningBalances"));
    expect(fn.indexOf("readOpeningBlockers(")).toBeGreaterThan(0);
    expect(fn.indexOf("readOpeningBlockers(")).toBeLessThan(fn.indexOf('rpc("gl_bless'));
    expect(page).toContain("openingBlockers.length > 0");
  });
  it("the conversion page wires the forms", () => {
    expect(page).toContain("action={stageOpeningRowAction}");
    expect(page).toContain("action={blessOpeningBalancesAction}");
    expect(page).toContain("action={closeOpeningEquityAction}");
  });
});

// BA-2. Owner, verbatim: "Can you build it so I can just approve the beginning
// inventory balances and they move into the correct places in the books?"
describe("BA-2 opening inventory approval door", () => {
  it("is wired on the conversion page behind a typed APPROVE", () => {
    expect(page).toContain("action={approveOpeningInventoryAction}");
    expect(act).toContain('!== "APPROVE"');
    expect(act).toContain("approveOpeningInventory(entity, session.userId)");
  });
  it("stages and never posts: bless stays the only journal door", () => {
    const fn = svc.slice(svc.indexOf("export async function approveOpeningInventory"));
    expect(fn).toContain('status: "staged"');
    expect(fn).not.toContain("rpc(");
    expect(fn).not.toContain("gl_submit_journal");
    expect(fn).toContain("worksheetPosted");
  });
  it("replaces only its own snapshot rows, and only unposted ones", () => {
    expect(svc).toContain('.eq("evidence_kind", "inventory_count")');
    expect(svc).toContain("`${SNAPSHOT_REF_PREFIX}%`");
    expect(svc).toContain('.delete().in("id", stale).in("status", ["staged", "excluded"])');
    // Insert happens BEFORE the old rows are removed.
    const fn = svc.slice(svc.indexOf("export async function approveOpeningInventory"));
    expect(fn.indexOf(".insert(rows)")).toBeGreaterThan(0);
    expect(fn.indexOf(".insert(rows)")).toBeLessThan(fn.indexOf(".delete().in(\"id\", stale)"));
  });
  it("refuses while any shelf item cannot be valued (nothing silently left off)", () => {
    const fn = svc.slice(svc.indexOf("export async function approveOpeningInventory"));
    expect(fn).toContain("plan.dropped.length > 0");
  });
  it("files lots with the SAME mappers receiving and sales use", () => {
    expect(svc).toContain('import { mapLotCategory } from "@/lib/accounting/receipt-category-core"');
    expect(svc).toContain('import { ncRegisterCategory } from "@/lib/noncannabis/pos-catalog-core"');
  });
  it("the page no longer guesses account types locally", () => {
    expect(page).not.toContain("function inferAccountType");
    expect(page).toContain("accountTypeForCode(r.account_code)");
  });
});

