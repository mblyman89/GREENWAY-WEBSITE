/**
 * tests/compliance/gw095-invoice-total.test.tsx  (GW-095)
 * The total printed on the invoice is typed by a person and checked against
 * the lines before a delivery is finalized. The figures are the real
 * deliveries named in the finding.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { creditAwareMatchInput, threeWayMatch } from "@/lib/accounting/vendor-bill-core";
import { INFERRED_CREDIT_LABEL } from "@/lib/inventory/invoice-adjustments-core";
import { __runInvoiceTotalCheckTests, checkInvoiceTotal, type InvoiceTotalFacts } from "@/lib/inventory/invoice-total-check-core";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ manifest: {} as Record<string, unknown>, lots: [] as Record<string, unknown>[], events: [] as Record<string, unknown>[], failEvents: false, failLots: false }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      let update: Row | null = null;
      const eqs: [string, unknown][] = [];
      const result = () => {
        if (table === "manifest_events") {
          if (db.failEvents) return { data: null, error: { message: "down" } };
          return { data: db.events.filter((e) => eqs.every(([k, v]) => e[k] === v)).map((_, i) => ({ id: String(i) })), error: null };
        }
        if (table === "inventory_lots") return db.failLots ? { data: null, error: { message: "down" } } : { data: db.lots, error: null };
        if (update) {
          Object.assign(db.manifest, update);
          return { data: [{ id: "m-1" }], error: null };
        }
        return { data: [{ ...db.manifest }], error: null };
      };
      const q = {
        select: () => q,
        limit: () => q,
        eq: (k: string, v: unknown) => (eqs.push([k, v]), q),
        update: (u: Row) => ((update = u), q),
        maybeSingle: async () => {
          const r = result();
          return { data: r.data?.[0] ?? null, error: r.error };
        },
        insert: async (e: Row) => {
          if (db.failEvents) return { error: { message: "down" } };
          db.events.push(e);
          return { error: null };
        },
        then: (f: (r: unknown) => unknown) => Promise.resolve(result()).then(f),
      };
      return q;
    },
  }),
}));

const lot = (qty: number, cost: number | null, o: Row = {}) => ({ received_qty: qty, unit_cost_minor_units: cost, status: "quarantine", disposition: null, is_sample: false, ...o });
const store = () => import("@/lib/inventory/invoice-adjustments-store");

beforeEach(() => {
  db.manifest = { id: "m-1", invoice_total_minor: null, invoice_adjustments: [], invoice_adjustments_minor: 0, invoice_manual_adjustments: [], payload_kind: null };
  db.lots = [];
  db.events = [];
  db.failEvents = false;
  db.failLots = false;
});

describe("1. the check", () => {
  it("self-tests pass", () => expect(__runInvoiceTotalCheckTests().failed).toBe(0));
  it("Fire Bros: $79.98 more than the lines has to be ticked", () => {
    const facts: InvoiceTotalFacts = { linesMinor: 744925, creditMinor: 0, unpriced: 0, billedLines: 9, printedTotalMinor: null, migrationStock: false };
    expect(checkInvoiceTotal({ facts, typed: "7,529.23", confirmed: false })).toEqual({ ok: false, code: "invoice_total_differs" });
    const v = checkInvoiceTotal({ facts, typed: "7,529.23", confirmed: true });
    expect(v.ok && v.difference).toContain("$79.98 more");
  });
});

describe("2. no total read is never a match", () => {
  it.each([null, 0])("printed total %s leaves a draft with a note", (printedTotalCents) => {
    const { note, ...input } = creditAwareMatchInput({ linesCents: 240660, billCreditCents: 0, inferredCreditCents: 0, printedTotalCents, goodsReceived: true });
    expect(threeWayMatch(input).matched).toBe(false);
    expect(note).toMatch(/No total was read/);
  });
});

describe("3. what the lines come to", () => {
  it("leaves out samples and refused lines, takes off real credits, not guessed ones", async () => {
    db.lots = [lot(10, 1000), lot(5, 200, { disposition: "rejected_at_dock" }), lot(1, 999, { is_sample: true }), lot(2, 50, { status: "rejected" })];
    db.manifest.invoice_adjustments = [
      { kind: "credit", label: "Discount: Credit", amountMinor: -300 },
      { kind: "credit", label: INFERRED_CREDIT_LABEL, amountMinor: -40 },
    ];
    db.manifest.invoice_adjustments_minor = -340;
    db.manifest.invoice_manual_adjustments = [{ id: "a", kind: "credit", amountMinor: -100, reason: "short", by: null, at: "t" }];
    const r = await (await store()).loadInvoiceTotalFacts("m-1");
    expect(r).toEqual({ ok: true, facts: { linesMinor: 10000, creditMinor: -400, unpriced: 0, billedLines: 1, printedTotalMinor: null, migrationStock: false } });
  });
  it("a failed read is an error, not zero", async () => {
    db.failLots = true;
    expect((await (await store()).loadInvoiceTotalFacts("m-1")).ok).toBe(false);
  });
});

describe("4. the typed total is kept", () => {
  const facts: InvoiceTotalFacts = { linesMinor: 145782, creditMinor: 0, unpriced: 0, billedLines: 1, printedTotalMinor: 0, migrationStock: false };
  it("saves it, says so on the timeline, and a re-read does not replace it", async () => {
    db.manifest.invoice_total_minor = 0;
    db.lots = [lot(1, 145782)];
    const s = await store();
    expect(await s.saveTypedInvoiceTotal("m-1", 145782, facts, null, "u-1")).toEqual({ ok: true });
    expect(db.manifest.invoice_total_minor).toBe(145782);
    expect(String(db.events[0].note)).toContain("the system had read $0.00");
    await s.recordInvoiceAdjustments("m-1", [{ role: "invoice", label: "i.pdf", layerText: "Item 1 5.00 5.00 Invoice Total: 1,200.00" }], null);
    expect(db.manifest.invoice_total_minor).toBe(145782);
  });
  it("without a typed total a re-read still saves what it reads", async () => {
    db.lots = [lot(1, 120000)];
    await (await store()).recordInvoiceAdjustments("m-1", [{ role: "invoice", label: "i.pdf", layerText: "Item 1 5.00 5.00 Invoice Total: 1,200.00" }], null);
    expect(db.manifest.invoice_total_minor).toBe(120000);
  });
  it("a credit guessed from a misread total goes when the right total is typed", async () => {
    db.manifest.invoice_adjustments = [{ kind: "credit", label: INFERRED_CREDIT_LABEL, amountMinor: -5000 }];
    db.manifest.invoice_adjustments_minor = -5000;
    await (await store()).saveTypedInvoiceTotal("m-1", 145782, facts, null, "u-1");
    expect(db.manifest.invoice_adjustments).toEqual([]);
    expect(db.manifest.invoice_adjustments_minor).toBe(0);
  });
  it("a timeline that cannot be written is a failed save", async () => {
    db.failEvents = true;
    expect((await (await store()).saveTypedInvoiceTotal("m-1", 145782, facts, null, "u-1")).ok).toBe(false);
  });
});

describe("5. the screen and the server", () => {
  const read = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");
  it("the box is required, starts with a total that was really read, and shows a difference", async () => {
    const { InvoiceTotalField } = await import("@/components/admin/inventory/InvoiceTotalField");
    const facts: InvoiceTotalFacts = { linesMinor: 319890, creditMinor: 0, unpriced: 0, billedLines: 4, printedTotalMinor: 319917, migrationStock: false };
    const html = renderToStaticMarkup(<InvoiceTotalField facts={facts} />);
    expect(html).toContain('value="3199.17"');
    expect(html).toContain("$0.27 more");
    expect(html).toContain('name="invoice_total_differs"');
    const zero = renderToStaticMarkup(<InvoiceTotalField facts={{ ...facts, printedTotalMinor: 0 }} />);
    expect(zero).toContain('value=""');
    expect(zero).not.toContain("invoice_total_differs");
  });
  it("the server checks before any line or status is touched", () => {
    const a = read("src/app/admin/inventory/intake/actions.ts");
    const f = a.slice(a.indexOf("export async function finalizeManifestAction"));
    expect(f.indexOf("checkInvoiceTotal(")).toBeGreaterThan(0);
    expect(f.indexOf("checkInvoiceTotal(")).toBeLessThan(f.indexOf("await markArrivedOnFinalize("));
    expect(f.indexOf("saveTypedInvoiceTotal(")).toBeLessThan(f.indexOf("await finalizeManifestDispositions("));
  });
});
