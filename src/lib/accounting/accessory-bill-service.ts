import "server-only";
/**
 * src/lib/accounting/accessory-bill-service.ts   (GW-053)
 *
 * Drafts the bill for an accessory invoice. Saving the invoice calls it; the
 * morning job calls it for any that have none; Books Health lists those. A
 * second call writes nothing (one reference per invoice). Never posts by itself.
 */
import { ACCESSORY_BILL_PREFIX, accessoryBillRef, isReceivedByHand, planAccessoryBill, type AccessoryInvoice } from "@/lib/accounting/accessory-bill-core";
import { booksStartDay } from "@/lib/accounting/books-start";
import { submitJournal } from "@/lib/accounting/posting-service";
import { pacificDayKey, pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type Header = { id: string; invoice_number: string; vendor_name: string; invoice_date: string; total_minor_units: number | string; created_at: string };

async function readInvoice(admin: Admin, id: string): Promise<AccessoryInvoice | null> {
  const h = mustRead("the invoice", await admin.from("noncannabis_invoices").select("id, invoice_number, vendor_name, invoice_date, total_minor_units, created_at").eq("id", id).maybeSingle()) as Header | null;
  if (!h) return null;
  type L = { product_id: string | null; description: string; qty: number; unit_cost_minor_units: number | string };
  const lines = await pagedAll<L>(async (a, b) => (mustRead("the invoice lines", await admin.from("noncannabis_invoice_lines").select("id, product_id, description, qty, unit_cost_minor_units").eq("invoice_id", id).order("id").range(a, b)) as L[] | null) ?? []);
  const ids = [...new Set(lines.map((l) => l.product_id).filter((v): v is string => !!v))];
  const types = new Map((await chunkedIn<string, { id: string; type: string | null }>(ids, async (c, a, b) =>
    (mustRead("the products on the invoice", await admin.from("noncannabis_products").select("id, type").in("id", c).order("id").range(a, b)) as { id: string; type: string | null }[] | null) ?? [])).map((p) => [p.id, p.type ?? "other"]));
  return {
    id: h.id,
    invoiceNumber: h.invoice_number,
    vendorName: h.vendor_name,
    invoiceDate: String(h.invoice_date).slice(0, 10),
    enteredDay: pacificDayKey(new Date(h.created_at)),
    totalCents: Number(h.total_minor_units),
    lines: lines.map((l) => ({ description: l.description, qty: Number(l.qty), unitCostCents: Number(l.unit_cost_minor_units), productType: l.product_id ? types.get(l.product_id) ?? null : null })),
  };
}

export type AccessoryDraft = { kind: "drafted" | "duplicate" | "nothing" | "refused" | "failed"; message: string };

export async function draftAccessoryBill(invoiceId: string, admin: Admin = createSupabaseAdminClient()): Promise<AccessoryDraft> {
  try {
    const inv = await readInvoice(admin, invoiceId);
    if (!inv) return { kind: "refused", message: "That invoice could not be found." };
    const p = planAccessoryBill(inv, await booksStartDay(admin));
    if (p.kind !== "bill") return p;
    const r = await submitJournal({ ...p.plan, lines: p.plan.lines.map((l) => ({ ...l })) }, admin);
    if (!r.ok) return { kind: "failed", message: r.message };
    return r.outcome === "duplicate"
      ? { kind: "duplicate", message: "Its bill is already in the books." }
      : { kind: "drafted", message: "Its bill is a draft on Waiting to Post." };
  } catch (e) {
    return { kind: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

export type AccessoryGaps = { invoices: { id: string; label: string; cents: number }[]; byHand: { units: number; lines: number } };

/** Invoices entered since the books began that have no entry of any status, and stock received with no invoice. Throws when a read fails. */
export async function readAccessoryGaps(admin: Admin = createSupabaseAdminClient()): Promise<AccessoryGaps> {
  const since = pacificWallTimeToUtcISO(await booksStartDay(admin), "start");
  type Adj = { qty_delta: number; reason: string; note: string | null };
  const [heads, refs, adj] = await Promise.all([
    pagedAll<Header>(async (a, b) => (mustRead("the accessory invoices", await admin.from("noncannabis_invoices").select("id, invoice_number, vendor_name, invoice_date, total_minor_units, created_at").gte("created_at", since).order("id").range(a, b)) as Header[] | null) ?? []),
    pagedAll<{ source_ref: string | null }>(async (a, b) => (mustRead("the accessory bills", await admin.from("gl_journals").select("id, source_ref").like("source_ref", `${ACCESSORY_BILL_PREFIX}%`).order("id").range(a, b)) as { source_ref: string | null }[] | null) ?? []),
    pagedAll<Adj>(async (a, b) => (mustRead("accessory stock received", await admin.from("noncannabis_adjustments").select("id, qty_delta, reason, note").eq("reason", "received").gte("created_at", since).order("id").range(a, b)) as Adj[] | null) ?? []),
  ]);
  const have = new Set(refs.map((r) => r.source_ref));
  const hand = adj.filter((a) => isReceivedByHand({ reason: a.reason, note: a.note, qtyDelta: Number(a.qty_delta) }));
  return {
    invoices: heads.filter((h) => Number(h.total_minor_units) !== 0 && !have.has(accessoryBillRef(h.id))).map((h) => ({ id: h.id, label: `${h.vendor_name} ${h.invoice_number}`, cents: Number(h.total_minor_units) })),
    byHand: { lines: hand.length, units: hand.reduce((s, a) => s + Number(a.qty_delta), 0) },
  };
}
