import "server-only";

/**
 * src/lib/accounting/vendor-payment-service.ts   (BK15, bible D-36)
 * Recorded vendor payments (vendor_manifest_payments) carried
 * into the books as DRAFTS (rule 3). Idempotent by vendor-pay:<id>.
 * Refuses unless the manifest's bill (manifest:<number>) is already drafted or
 * posted, so AP is never paid down for a payable the books never raised. An
 * accessory invoice (GW-053) works the same way; its bill is nc-invoice:<id>.
 */

import { chunkedIn } from "@/lib/supabase/chunked-in";
import { mustRead, orRefuse } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { submitJournal } from "@/lib/accounting/posting-service";
import { booksStartIso, practiceEntries } from "@/lib/accounting/books-start";
import { accessoryBillRef } from "@/lib/accounting/accessory-bill-core";
import { planVendorPayment, vendorPaymentSourceRef } from "@/lib/accounting/vendor-payment-journal-core";

export type VendorPaymentRow = {
  id: string;
  paidDate: string;
  amountCents: number;
  method: string;
  vendorName: string;
  manifestNumber: string;
  billInBooks: boolean;
  paymentInBooks: boolean;
};

type Raw = { id: string; created_at: string; amount_minor_units: number; payment_method: string | null; vendor_name: string | null; manifest_number: string | null; manifest_id: string | null; noncannabis_invoice_id: string | null };

const billRefOf = (r: Raw): string => (r.noncannabis_invoice_id ? accessoryBillRef(r.noncannabis_invoice_id) : `manifest:${(r.manifest_number ?? "").trim()}`);

function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

async function refsInBooks(refs: string[]): Promise<Set<string>> {
  const admin = createSupabaseAdminClient();
  const rows = await chunkedIn<string, { source_ref: string }>(refs, async (chunk, from, to) =>
    mustRead("which bills and payments are in the books", await admin.from("gl_journals").select("id, source_ref").in("source_ref", chunk).in("status", ["draft", "posted"]).order("id").range(from, to)) ?? []);
  const have = new Set(rows.map((r) => r.source_ref));
  // GW-134: a 2026 bill paid in 2027 is owed inside the opening balance.
  for (const p of await practiceEntries(admin, refs.filter((r) => !have.has(r)))) have.add(p.source_ref);
  return have;
}

export async function listVendorPaymentsForBooks(limit = 60): Promise<VendorPaymentRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const data = mustRead("the vendor payments", await createSupabaseAdminClient()
    .from("vendor_manifest_payments")
    .select("id, created_at, amount_minor_units, payment_method, vendor_name, manifest_number, manifest_id, noncannabis_invoice_id")
    .gte("created_at", await booksStartIso())
    .order("created_at", { ascending: false })
    .limit(limit));
  const raw = (data as Raw[] | null) ?? [];
  const billRefs = raw.map(billRefOf);
  const payRefs = raw.map((r) => vendorPaymentSourceRef(r.id));
  const inBooks = await refsInBooks([...billRefs, ...payRefs]);
  return raw.map((r, i) => ({
    id: r.id,
    paidDate: dayOf(r.created_at),
    amountCents: Number(r.amount_minor_units) || 0,
    method: r.payment_method ?? "ach",
    vendorName: r.vendor_name ?? "",
    manifestNumber: (r.manifest_number ?? "").trim(),
    billInBooks: inBooks.has(billRefs[i]),
    paymentInBooks: inBooks.has(payRefs[i]),
  }));
}

export async function draftVendorPayment(paymentId: string): Promise<{ ok: boolean; message: string }> {
  return orRefuse(() => draftPayment(paymentId));
}

async function draftPayment(paymentId: string): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase isn't configured." };
  const data = mustRead("the vendor payments", await createSupabaseAdminClient()
    .from("vendor_manifest_payments")
    .select("id, created_at, amount_minor_units, payment_method, vendor_name, manifest_number, manifest_id, noncannabis_invoice_id")
    .eq("id", paymentId)
    .maybeSingle());
  const r = data as Raw | null;
  if (!r || (!r.manifest_id && !r.noncannabis_invoice_id)) return { ok: false, message: "That payment could not be read." };
  const invoice = r.noncannabis_invoice_id !== null && r.noncannabis_invoice_id !== undefined;
  const manifestNumber = (r.manifest_number ?? "").trim();
  if (!manifestNumber) return { ok: false, message: "That payment has no manifest or invoice number, so its bill cannot be found in the books." };
  const bill = await refsInBooks([billRefOf(r)]);
  if (!bill.size) return { ok: false, message: invoice ? `The bill for invoice ${manifestNumber} is not in the books yet. The morning job drafts it. Books Health says what is stopping it.` : `The bill for manifest ${manifestNumber} is not in the books yet. Finalize the manifest (it drafts the bill) before booking its payment.` };
  const planned = planVendorPayment({ id: r.id, paidDate: dayOf(r.created_at), amountCents: Number(r.amount_minor_units) || 0, method: r.payment_method ?? "ach", vendorName: r.vendor_name ?? "", manifestNumber, invoiceBillKey: invoice ? billRefOf(r) : null });
  if (!planned.ok) return { ok: false, message: planned.message };
  const p = planned.plan;
  const res = await submitJournal({ entityCode: p.entityCode, journalDate: p.journalDate, sourceKind: p.sourceKind, sourceRef: p.sourceRef, memo: p.memo, lines: p.lines });
  if (!res.ok) return { ok: false, message: res.message };
  return { ok: true, message: `${p.memo}: ${res.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
}
