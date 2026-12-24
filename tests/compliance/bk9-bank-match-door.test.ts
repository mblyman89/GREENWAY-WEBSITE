import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/books-client", () => ({ createBooksClient: async () => ({}) }));
import { eventKindForSourceRef } from "@/lib/accounting/bank-match-service";

const svc = readFileSync("src/lib/accounting/bank-match-service.ts", "utf8");
const act = readFileSync("src/app/admin/books/bank/actions.ts", "utf8");
const page = readFileSync("src/app/admin/books/bank/page.tsx", "utf8");

describe("BK9 bank match doors", () => {
  it("deterministic source refs map to the Plaid line and event", () => {
    expect(eventKindForSourceRef("deposit-clear:abc")).toEqual({ txn: "abc", kind: "deposit_of_sales" });
    expect(eventKindForSourceRef("card-payment:xyz")).toEqual({ txn: "xyz", kind: "vendor_payment" });
    expect(eventKindForSourceRef("txn_123")).toEqual({ txn: "txn_123", kind: "vendor_payment" });
    expect(eventKindForSourceRef("cash-withdrawal:w1")).toEqual({ txn: "w1", kind: "own_transfer" });
  });
  it("never guesses: till-close, seal-bag, order refs are not bank lines", () => {
    expect(eventKindForSourceRef("till-close:042c")).toBeNull();
    expect(eventKindForSourceRef("order:1#cogs")).toBeNull();
    expect(eventKindForSourceRef("")).toBeNull();
  });
  it("goes through the session client and the two SQL doors", () => {
    expect(svc).toContain('rpc("gl_post_bank_match"');
    expect(svc).toContain('rpc("gl_unmatch_bank_row"');
    expect(svc).toContain("createBooksClient");
    expect(svc).not.toContain("createSupabaseAdminClient");
    expect(svc).toContain('.eq("status", "posted")');
  });
  it("actions gate before auditing; page wires all three forms", () => {
    for (const n of ["autoMatchBankAction", "matchBankLineAction", "unmatchBankLineAction"]) {
      const body = act.slice(act.indexOf(`export async function ${n}`));
      expect(body.indexOf("requireBooksAccess()")).toBeLessThan(body.indexOf("recordAudit("));
      expect(page).toContain(`action={${n}}`);
    }
  });
});
