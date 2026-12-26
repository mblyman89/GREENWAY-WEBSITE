import "server-only";

/**
 * src/lib/accounting/purchase-books-service.ts   (BK16, bible D-34 / D-49)
 *
 * 1. Freight-in: submits freight-bill-core's plan as a DRAFT (rule 3).
 * 2. Unbilled manifests: accepted deliveries whose bill (manifest:<number>) is
 *    not in the books (the one-shot bill at finalize was refused, e.g. lots had
 *    no cost on the CCRS CSV path, or a category spelling was unknown). Once the
 *    cost / category is fixed on the manifest, "Retry bill" re-runs the SAME
 *    door finalize uses (postManifestVendorBill), so there is no second bill path.
 *    Cultivera migration stock is excluded (paid before the switch).
 */

import { chunkedIn } from "@/lib/supabase/chunked-in";
import { mustRead, orRefuse } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { submitJournal } from "@/lib/accounting/posting-service";
import { booksStartIso } from "@/lib/accounting/books-start";
import { planFreightBill, type FreightBillInput } from "@/lib/accounting/freight-bill-core";
import { postManifestVendorBill } from "@/lib/accounting/vendor-bill-service";
import { NOT_MIGRATION_OR, PAYLOAD_KIND_SELECT, withoutMigrationManifests } from "@/lib/accounting/migration-stock-core";
import { pacificToday } from "@/lib/reports/timezone";
import { billDateForAccepted } from "@/lib/accounting/vendor-bill-core";

export type UnbilledManifest = { id: string; manifestNumber: string; vendor: string; acceptedAt: string | null; lastRefusal: string | null };

export async function draftFreightBill(input: FreightBillInput): Promise<{ ok: boolean; message: string }> {
  const planned = planFreightBill(input);
  if (!planned.ok) return { ok: false, message: planned.message };
  const p = planned.plan;
  const r = await submitJournal({ entityCode: p.entityCode, journalDate: p.journalDate, sourceKind: p.sourceKind, sourceRef: p.sourceRef, memo: p.memo, lines: p.lines });
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: `${p.memo}: ${r.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
}

type ManifestRow = { id: string; manifest_number: string | null; vendor_label: string | null; accepted_at: string | null; payload_kind?: string | null };

export async function listUnbilledManifests(limit = 200): Promise<UnbilledManifest[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const data = mustRead("the deliveries", await admin
    .from("inbound_manifests")
    .select(`id, manifest_number, vendor_label, accepted_at, ${PAYLOAD_KIND_SELECT}`)
    .in("status", ["accepted", "partially_accepted"])
    .or(NOT_MIGRATION_OR)
    .gte("accepted_at", await booksStartIso(admin))
    .order("accepted_at", { ascending: false })
    .limit(limit));
  const rows = withoutMigrationManifests((data as ManifestRow[] | null) ?? []);
  const numbered = rows.filter((r) => (r.manifest_number ?? "").trim() !== "");
  if (numbered.length === 0) return [];
  const refs = numbered.map((r) => `manifest:${(r.manifest_number ?? "").trim()}`);
  const js = await chunkedIn<string, { source_ref: string }>(refs, async (chunk, from, to) =>
    mustRead("which bills are in the books", await admin.from("gl_journals").select("id, source_ref").in("source_ref", chunk).in("status", ["draft", "posted"]).order("id").range(from, to)) ?? []);
  const billed = new Set(js.map((j) => j.source_ref));
  const open = numbered.filter((_, i) => !billed.has(refs[i]));
  if (open.length === 0) return [];
  const ev = mustRead("the delivery notes", await admin
    .from("manifest_events")
    .select("manifest_id, note, created_at")
    .in("manifest_id", open.map((r) => r.id))
    .eq("event_type", "vendor_bill_refused")
    .order("created_at", { ascending: false }));
  const last = new Map<string, string>();
  for (const e of (ev as { manifest_id: string; note: string | null }[] | null) ?? []) if (!last.has(e.manifest_id)) last.set(e.manifest_id, e.note ?? "");
  return open.map((r) => ({ id: r.id, manifestNumber: (r.manifest_number ?? "").trim(), vendor: r.vendor_label ?? "", acceptedAt: r.accepted_at, lastRefusal: last.get(r.id) ?? null }));
}

export async function retryManifestBill(manifestId: string): Promise<{ ok: boolean; message: string }> {
  return orRefuse(() => retryBill(manifestId));
}

async function retryBill(manifestId: string): Promise<{ ok: boolean; message: string }> {
  if (!manifestId) return { ok: false, message: "That manifest could not be read." };
  // BA-4c: the bill belongs on the day the delivery was accepted (the day the
  // payable arose), not the day someone pressed Retry. A retry on 12/14 for a
  // delivery accepted 11/03 used to land the payable a month late.
  let billDate = pacificToday();
  if (isSupabaseServiceConfigured) {
    const data = mustRead("the deliveries", await createSupabaseAdminClient().from("inbound_manifests").select("accepted_at").eq("id", manifestId).maybeSingle());
    const acc = (data as { accepted_at: string | null } | null)?.accepted_at ?? null;
    billDate = billDateForAccepted(acc, billDate);
  }
  const r = await postManifestVendorBill(manifestId, billDate);
  return { ok: r.ok, message: r.message };
}
