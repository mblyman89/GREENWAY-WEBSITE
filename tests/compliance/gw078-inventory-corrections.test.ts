import { beforeEach, describe, expect, it, vi } from "vitest";

/** GW-078 / GW-094: the day's corrections, read from fake tables and drafted once. */
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let failTable: string | null = null;
const submitted: Row[] = [];

function from(table: string) {
  let rows = tables[table] ?? [];
  const q = {
    select: () => q,
    order: () => q,
    eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
    neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), q),
    gte: (c: string, v: string) => ((rows = rows.filter((r) => Date.parse(String(r[c])) >= Date.parse(v))), q),
    lte: (c: string, v: string) => ((rows = rows.filter((r) => Date.parse(String(r[c])) <= Date.parse(v))), q),
    like: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]).startsWith(v.replace("%", "")))), q),
    in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    range: async (a: number, b: number) => (failTable === table ? { data: null, error: { message: "timeout" } } : { data: rows.slice(a, b + 1), error: null }),
  };
  return q;
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from }) }));
vi.mock("@/lib/accounting/posting-service", () => ({
  submitJournal: async (j: Row) => {
    const dup = (tables.gl_journals ?? []).some((r) => r.source_ref === j.sourceRef);
    if (!dup) {
      submitted.push(j);
      (tables.gl_journals ??= []).push({ id: "j", source_ref: j.sourceRef });
    }
    return { ok: true, outcome: dup ? "duplicate" : "created", journalId: "j" };
  },
}));

import { draftCorrectionsForDay, readCorrectionDaysWithoutEntry, readOpenTopUps } from "@/lib/accounting/inventory-corrections-service";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

const db = { from } as unknown as ReturnType<typeof createSupabaseAdminClient>;
const adj = (id: string, reason: string, qty: number, at: string, note: string | null = null): Row => ({ id, lot_id: "L", qty_delta: qty, reason, note, created_at: at });

beforeEach(() => {
  submitted.length = 0;
  failTable = null;
  tables = {
    gl_conversion_config: [{ id: 1, cutover_date: "2027-01-01" }],
    inventory_lots: [{ id: "L", lot_code: "A1", product_name: "Test flower", unit_cost_minor_units: 500, category: "flower", inventory_type: null, pos_product_key: "k", last_counted_at: null, vendors: { display_name: "Vendor A" } }],
    inventory_adjustments: [
      adj("a1", "shrink", -2, "2027-01-06T07:30:00Z"), // 11:30 pm on 1/5 Pacific
      adj("a2", "destruction", -1, "2027-01-05T20:00:00Z"),
      adj("a3", "return", 1, "2027-01-05T20:00:00Z"),
      adj("a4", "shrink", -5, "2027-01-06T08:30:00Z"), // 1/6 Pacific
    ],
    customer_returns: [{ id: "r1", adjustment_id: "a3", destruction_event_id: "d1" }],
    destruction_events: [{ id: "d1", adjustment_id: "a2" }],
    inventory_audit_postings: [],
    vendor_returns: [],
    gl_journals: [],
  };
});

describe("GW-078 inventory corrections reach the ledger", () => {
  it("drafts the Pacific day's shrink once, and leaves a destroyed return alone", async () => {
    expect(await readCorrectionDaysWithoutEntry(db, "2027-01-06")).toEqual(["2027-01-05"]);
    expect((await draftCorrectionsForDay("2027-01-05", db, "2027-01-06")).kind).toBe("drafted");
    const j = submitted[0] as { sourceRef: string; autoPost?: boolean; lines: { accountCode: string; amountCents: number }[] };
    expect(j.sourceRef).toBe("inventory-corrections:2027-01-05");
    expect(j.autoPost).toBeUndefined();
    expect(j.lines.find((l) => l.accountCode === "60810")!.amountCents).toBe(1000);
    expect(j.lines).toHaveLength(2);
    expect((await draftCorrectionsForDay("2027-01-05", db, "2027-01-06")).kind).toBe("duplicate");
    expect(submitted).toHaveLength(1);
    expect(await readCorrectionDaysWithoutEntry(db, "2027-01-06")).toEqual([]);
  });
  it("never drafts a day that is still running, or 2026", async () => {
    expect((await draftCorrectionsForDay("2027-01-06", db, "2027-01-06")).kind).toBe("refused");
    expect(await readCorrectionDaysWithoutEntry(db, "2026-12-31")).toEqual([]);
    expect(submitted).toHaveLength(0);
  });
  it.each(["inventory_adjustments", "inventory_lots", "customer_returns", "destruction_events"])("a failed read of %s stops it", async (t) => {
    failTable = t;
    await expect(draftCorrectionsForDay("2027-01-05", db, "2027-01-06")).rejects.toThrow();
    expect(submitted).toHaveLength(0);
  });
});

describe("GW-094 units added for a sale", () => {
  it("stays open until the lot is counted", async () => {
    tables.inventory_adjustments = [adj("t", "count", 1, "2027-01-05T20:00:00Z", "Auto top-up (D261): sale x sold 1 more than on hand; recount this lot.")];
    const open = await readOpenTopUps("2027-01-01T08:00:00Z", db);
    expect(open).toMatchObject([{ vendor: "Vendor A", productKey: "k", units: 1, cents: 500 }]);
    tables.inventory_lots![0]!.last_counted_at = "2027-01-06T00:00:00Z";
    expect(await readOpenTopUps("2027-01-01T08:00:00Z", db)).toEqual([]);
  });
});
