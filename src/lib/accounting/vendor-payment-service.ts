import "server-only";

/**
 * src/lib/accounting/vendor-payment-service.ts   (BK15, bible D-36)
 * Recorded vendor payments (vendor_manifest_payments, manifest rows) carried
 * into the books as DRAFTS (rule 3). Idempotent by vendor-pay:<id>.
 * Refuses unless the manifest's bill (manifest:<number>) is already drafted or
 * posted, so AP is never paid down for a payable the books never raised.
 */

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { submitJournal } from "@/lib/accounting/posting-service";
import { BOOKS_CUTOVER, planVendorPayment, vendorPaymentSourceRef } from "@/lib/accounting/vendor-payment-journal-core";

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

type Raw = { id: string; created_at: string; amount_minor_units: number; payment_method: string | null; vendor_name: string | null; manifest_number: string | null; manifest_id: string | null };

function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

async function refsInBooks(refs: string[]): Promise<Set<string>> {
  if (refs.length === 0) return new Set();
  const { data } = await createSupabaseAdminClient().from("gl_journals").select("source_ref").in("source_ref", refs).in("status", ["draft", "posted"]);
  return new Set(((data as { source_ref: string }[] | null) ?? []).map((r) => r.source_ref));
}

export async function listVendorPaymentsForBooks(limit = 60): Promise<VendorPaymentRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const { data } = await createSupabaseAdminClient()
    .from("vendor_manifest_payments")
    .select("id, created_at, amount_minor_units, payment_method, vendor_name, manifest_number, manifest_id")
    .not("manifest_id", "is", null)
    .gte("created_at", `${BOOKS_CUTOVER}T08:00:00Z`)
    .order("created_at", { ascending: false })
    .limit(limit);
  const raw = (data as Raw[] | null) ?? [];
  const billRefs = raw.map((r) => `manifest:${(r.manifest_number ?? "").trim()}`);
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
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase isn't configured." };
  const { data } = await createSupabaseAdminClient()
    .from("vendor_manifest_payments")
    .select("id, created_at, amount_minor_units, payment_method, vendor_name, manifest_number, manifest_id")
    .eq("id", paymentId)
    .maybeSingle();
  const r = data as Raw | null;
  if (!r || !r.manifest_id) return { ok: false, message: "That manifest payment could not be read." };
  const manifestNumber = (r.manifest_number ?? "").trim();
  if (!manifestNumber) return { ok: false, message: "That payment has no manifest number, so its bill cannot be found in the books." };
  const bill = await refsInBooks([`manifest:${manifestNumber}`]);
  if (!bill.size) return { ok: false, message: `The bill for manifest ${manifestNumber} is not in the books yet. Finalize the manifest (it drafts the bill) before booking its payment.` };
  const planned = planVendorPayment({ id: r.id, paidDate: dayOf(r.created_at), amountCents: Number(r.amount_minor_units) || 0, method: r.payment_method ?? "ach", vendorName: r.vendor_name ?? "", manifestNumber });
  if (!planned.ok) return { ok: false, message: planned.message };
  const p = planned.plan;
  const res = await submitJournal({ entityCode: p.entityCode, journalDate: p.journalDate, sourceKind: p.sourceKind, sourceRef: p.sourceRef, memo: p.memo, lines: p.lines });
  if (!res.ok) return { ok: false, message: res.message };
  return { ok: true, message: `${p.memo}: ${res.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
}
