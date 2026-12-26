import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return { createSupabaseAdminClient: () => new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch }) };
});

import { booksStartDay, booksStartIso, practiceEntries } from "@/lib/accounting/books-start";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { __runYearEndStepTests } from "@/lib/accounting/year-end-step-core";

const read = (p: string) => readFileSync(p, "utf8");

beforeEach(() => {
  st.db = new FakePostgrest();
  st.db.tables.set("gl_conversion_config", [{ id: 1, cutover_date: "2027-01-01" }]);
  st.db.tables.set("gl_practice_archive", [
    { id: "a", kind: "entry", status: "posted", source_ref: "order:1#cogs", lines: [{ journal_id: "a", account_code: "60100", amount_cents: 500, description: null }] },
    { id: "b", kind: "entry", status: "reversed", source_ref: "order:2#cogs", lines: [] },
    { id: "c", kind: "bank_match", status: "live", source_ref: "order:3#cogs", lines: [] },
  ]);
});

describe("GW-134 the first day of the books", () => {
  it("is read from the setting, at the store's midnight", async () => {
    expect(await booksStartDay()).toBe("2027-01-01");
    expect(await booksStartIso()).toBe("2027-01-01T08:00:00.000Z");
  });
  it("throws when it is missing or cannot be read, never 'no limit'", async () => {
    st.db.tables.set("gl_conversion_config", []);
    await expect(booksStartDay()).rejects.toThrow(/not set/);
    st.db.before = () => ({ status: 500, body: { message: "down" } });
    await expect(booksStartDay()).rejects.toThrow();
  });
  it("finds only standing practice entries", async () => {
    const db = createSupabaseAdminClient();
    const got = await practiceEntries(db, ["order:1#cogs", "order:2#cogs", "order:3#cogs"]);
    expect(got.map((g) => g.id)).toEqual(["a"]);
    expect(await practiceEntries(db, [])).toEqual([]);
  });
});

describe("GW-134 nothing asks for a practice month by a fixed date", () => {
  for (const f of ["unbooked-sales-store", "refund-catch-up-service", "vendor-payment-service", "purchase-books-service", "cash-moves-service", "bank-deposit-door-service"]) {
    it(f, () => {
      const s = read(`src/lib/accounting/${f}.ts`);
      expect(s).toMatch(/booksStart(Day|Iso)\(/);
      expect(s).not.toMatch(/BOOKS_CUTOVER|CUTOVER_DATE|"2026-11-01/);
    });
  }
  it("the button is owner only, asks for the words, and is recorded", () => {
    const fn = read("src/app/admin/books/conversion/actions.ts").split("export async function yearEndStepAction")[1];
    expect(fn.indexOf("requireBooksAccess(")).toBeLessThan(fn.indexOf("runYearEndStep("));
    expect(fn).toContain('action: "books.year_end.step"');
  });
  it("core", () => expect(__runYearEndStepTests().passed).toBe(12));
});
