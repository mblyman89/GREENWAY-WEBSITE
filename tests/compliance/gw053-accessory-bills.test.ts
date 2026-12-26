import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

/** GW-053: buying accessories adds to 20200, and paying clears what is owed. */
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let failTable: string | null = null;

function from(table: string) {
  let rows = tables[table] ?? [];
  const answer = () => (failTable === table ? { data: null, error: { message: "timeout" } } : { data: rows, error: null });
  const q = {
    select: () => q,
    order: () => q,
    eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
    gte: (c: string, v: string) => ((rows = rows.filter((r) => Date.parse(String(r[c])) >= Date.parse(v))), q),
    like: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]).startsWith(v.replace("%", "")))), q),
    in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
    maybeSingle: async () => ({ ...answer(), data: failTable === table ? null : rows[0] ?? null }),
    limit: async () => answer(),
    range: async (a: number, b: number) => ({ ...answer(), data: failTable === table ? null : rows.slice(a, b + 1) }),
  };
  return q;
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from }) }));
type Posted = { sourceRef: string; memo: string; journalDate: string; lines: { accountCode: string; amountCents: number; description: string }[] };
const books: Posted[] = [];
vi.mock("@/lib/accounting/posting-service", () => ({
  submitJournal: async (j: Posted & { autoPost?: boolean }) => {
    expect(j.autoPost).toBeUndefined();
    const dup = books.some((b) => b.sourceRef === j.sourceRef);
    if (!dup) {
      books.push(j);
      tables.gl_journals!.push({ id: j.sourceRef, source_ref: j.sourceRef, status: "draft" });
    }
    return { ok: true, outcome: dup ? "duplicate" : "created", journalId: "j" };
  },
}));

import { draftAccessoryBill, readAccessoryGaps } from "@/lib/accounting/accessory-bill-service";
import { draftVendorPayment, listVendorPaymentsForBooks } from "@/lib/accounting/vendor-payment-service";
import { buildOpenBills, type ApLine } from "@/lib/accounting/reports/ap-core";
import { payeeFor } from "@/lib/accounting/reports/history-core";
import { isBankClearingMethod } from "@/lib/payments/vendor-reconcile-core";

const balance = (code: string) => books.flatMap((b) => b.lines).filter((l) => l.accountCode === code).reduce((s, l) => s + l.amountCents, 0);
const apLines = (): ApLine[] => books.flatMap((b, i) => b.lines.filter((l) => l.accountCode === "30000").map((l) => ({ source_ref: b.sourceRef, memo: b.memo, journal_date: b.journalDate, journal_no: i + 1, description: l.description, debit_cents: Math.max(l.amountCents, 0), credit_cents: Math.max(-l.amountCents, 0) }) as ApLine));

beforeEach(() => {
  books.length = 0;
  failTable = null;
  tables = {
    gl_conversion_config: [{ id: 1, cutover_date: "2027-01-01" }],
    gl_practice_archive: [],
    gl_journals: [],
    noncannabis_products: [{ id: "p1", type: "pipe" }],
    noncannabis_invoices: [
      { id: "i1", invoice_number: "GG 1", vendor_name: "Glass Guy", invoice_date: "2027-01-05", total_minor_units: 3000, created_at: "2027-01-06T07:30:00Z" },
      { id: "old", invoice_number: "GG 0", vendor_name: "Glass Guy", invoice_date: "2026-12-01", total_minor_units: 900, created_at: "2026-12-02T20:00:00Z" },
    ],
    noncannabis_invoice_lines: [{ id: "l1", invoice_id: "i1", product_id: "p1", description: "Spoon", qty: 10, unit_cost_minor_units: 300 }],
    noncannabis_adjustments: [{ id: "a1", reason: "received", qty_delta: 10, note: "Vendor invoice #GG 1 (Glass Guy)", created_at: "2027-01-06T07:30:00Z" }],
    vendor_manifest_payments: [{ id: "pay1", created_at: "2027-01-08T20:00:00Z", amount_minor_units: 3000, payment_method: "card", vendor_name: "Glass Guy", manifest_number: "GG 1", manifest_id: null, noncannabis_invoice_id: "i1" }],
  };
});

describe("GW-053 accessory purchases reach the ledger", () => {
  it("ten at $3.00 add $30.00; selling one leaves $27.00; a second save writes nothing", async () => {
    expect((await readAccessoryGaps()).invoices.map((i) => i.id)).toEqual(["i1"]); // December is inside the opening inventory
    expect((await draftAccessoryBill("i1")).kind).toBe("drafted");
    expect(balance("20200")).toBe(3000);
    expect(books[0]!.journalDate).toBe("2027-01-05");
    books.push({ sourceRef: "order:1", memo: "Sale", journalDate: "2027-01-06", lines: [{ accountCode: "60200", amountCents: 300, description: "" }, { accountCode: "20200", amountCents: -300, description: "" }] });
    expect(balance("20200")).toBe(2700);
    expect((await draftAccessoryBill("i1")).kind).toBe("duplicate");
    expect((await readAccessoryGaps()).invoices).toEqual([]);
  });
  it("a payment waits for the bill, then goes on the shop card and clears what is owed", async () => {
    expect((await draftVendorPayment("pay1")).message).toContain("The bill for invoice GG 1 is not in the books yet");
    await draftAccessoryBill("i1");
    const owed = buildOpenBills(apLines(), "2027-01-31");
    expect(owed.docs.map((d) => [d.vendor, d.ref, d.openCents])).toEqual([["Glass Guy", "GG 1", 3000]]);
    expect((await listVendorPaymentsForBooks())[0]).toMatchObject({ billInBooks: true, paymentInBooks: false });
    expect((await draftVendorPayment("pay1")).ok).toBe(true);
    expect(balance("33000")).toBe(-3000);
    expect(balance("10200")).toBe(0);
    const paid = buildOpenBills(apLines().reverse(), "2027-01-31");
    expect([paid.docs.length, paid.ledgerBalanceCents, paid.ties]).toEqual([0, 0, true]);
    expect(payeeFor({ memo: books[1]!.memo, ref: books[1]!.sourceRef } as Parameters<typeof payeeFor>[0], [])).toEqual({ payee: "Glass Guy", method: "Shop card" });
    expect(isBankClearingMethod("card")).toBe(false);
  });
  it("a failed read is reported, never an empty list", async () => {
    failTable = "noncannabis_invoice_lines";
    expect((await draftAccessoryBill("i1")).kind).toBe("failed");
    failTable = "noncannabis_adjustments";
    await expect(readAccessoryGaps()).rejects.toThrow();
  });
  it("stock marked Received by hand is counted as having no invoice", async () => {
    tables.noncannabis_adjustments!.push({ id: "a2", reason: "received", qty_delta: 4, note: null, created_at: "2027-01-07T20:00:00Z" });
    const gaps = await readAccessoryGaps();
    expect(gaps.byHand).toEqual({ units: 4, lines: 1 });
  });
  it("saving an invoice drafts its bill and says so when it could not", () => {
    const a = readFileSync("src/app/admin/inventory/noncannabis/actions.ts", "utf8");
    expect(a.indexOf("draftAccessoryBill(res.id)")).toBeGreaterThan(a.indexOf("await createNonCannabisInvoice("));
    expect(a).toContain("its bill is not in the books yet");
  });
});
