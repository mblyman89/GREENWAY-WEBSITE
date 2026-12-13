/**
 * GL-PAGING FIX (2026-12-13) — the general ledger read must page past the
 * Data API's 1,000-row cap and must never return a partial ledger.
 *
 * Measured before the fix: production edge logs showed `content-range: 0-999/*`
 * on every whole-ledger `gl_general_ledger` read, while the greenway ledger held
 * ~49k reportable lines in 63 accounts — statements saw only the first 2.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type Page = { data: unknown[] | null; error: unknown };
let total = 0;
let failAt: number | null = null;
const calls: Array<[number, number]> = [];

function row(i: number) {
  return { journal_date: "2026-11-01", journal_no: i, account_code: String(10000 + Math.floor(i / 700)), debit_cents: 1, credit_cents: 0 };
}

vi.mock("@/lib/supabase/books-client", () => ({
  createBooksClient: async () => ({
    rpc: (fn: string) => {
      expect(fn).toBe("gl_general_ledger");
      return {
        range: async (from: number, to: number): Promise<Page> => {
          calls.push([from, to]);
          if (failAt !== null && from === failAt) return { data: null, error: { message: "boom", code: "57014" } };
          // The server caps every response at 1,000 rows, exactly like PostgREST.
          const end = Math.min(to, from + 999, total - 1);
          const data = [];
          for (let i = from; i <= end; i++) data.push(row(i));
          return { data, error: null };
        },
      };
    },
  }),
}));

import { getGeneralLedgerToDate, getGeneralLedger, LEDGER_PAGE_SIZE } from "@/lib/accounting/ledger-store";

beforeEach(() => {
  calls.length = 0;
  failAt = null;
});

describe("general ledger read pages past the 1,000-row cap", () => {
  it("page size never exceeds the server cap", () => {
    expect(LEDGER_PAGE_SIZE).toBeLessThanOrEqual(1000);
  });

  it("reads all 48,973 lines (the production count), not the first 1,000", async () => {
    total = 48_973;
    const r = await getGeneralLedgerToDate("greenway", null, "2026-12-31");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.length).toBe(48_973);
      expect(new Set(r.data.map((x) => x.journal_no)).size).toBe(48_973); // no overlap, no gap
    }
  });

  it("an exact multiple of the page size still terminates and is complete", async () => {
    total = 3000;
    const r = await getGeneralLedger("greenway", null, "2026-11-01", "2026-11-30");
    expect(r.ok && r.data.length).toBe(3000);
  });

  it("a small ledger is one page", async () => {
    total = 12;
    const r = await getGeneralLedgerToDate("greenway");
    expect(r.ok && r.data.length).toBe(12);
  });

  it("ANY failed page refuses the whole read — a partial ledger never reaches a statement", async () => {
    total = 20_000;
    failAt = 7000;
    const r = await getGeneralLedgerToDate("greenway", null, "2026-12-31");
    expect(r.ok).toBe(false);
  });
});
