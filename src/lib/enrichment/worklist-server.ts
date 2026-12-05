/**
 * D244 E-1 — the reads behind the vendor-first, on-hand-first worklist.
 *
 * Read-only, named columns, bounded. Every read is best-effort: on failure it
 * returns null and the page falls back (vendor filter off / no quantity
 * column) and SAYS so, instead of showing a silently short list.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { chunkedIn, MENU_READ_CONCURRENCY, pagedAllChecked } from "@/lib/supabase/chunked-in";
import type { QtyLot, VendorLookups } from "./worklist-core";

export type WorklistVendorData = VendorLookups & { labels: Map<string, string> };

const low = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

/** Vendors, vendor aliases and brands (3 small reads, in parallel). */
export async function readWorklistVendorData(): Promise<WorklistVendorData | null> {
  if (!isSupabaseServiceConfigured) return null;
  try {
    const admin = createSupabaseAdminClient();
    // VB S8: PostgREST caps every response at 1,000 rows, so `.range(0, 4999)`
    // returned only vendors 1-1,000 (A to "LTDN"). Every card from a vendor
    // past that line (41 stocked vendors, 842 on-hand lots) had no "known"
    // vendor and fell into "No vendor on file" in the copilot and worklist.
    // Paged + checked now; a short read returns null (the page says so).
    type VRow = { id: string; display_name: string };
    type ARow = { id: string; vendor_id: string; source_name: string };
    type BRow = { id: string; display_name: string; vendor_id: string | null };
    const [vr, ar, br] = await Promise.all([
      pagedAllChecked<VRow>(async (from, to) => {
        const { data, error } = await admin.from("vendors").select("id, display_name").order("id", { ascending: true }).range(from, to);
        return error ? { rows: [], ok: false } : { rows: (data as VRow[] | null) ?? [], ok: true };
      }),
      pagedAllChecked<ARow>(async (from, to) => {
        const { data, error } = await admin.from("vendor_aliases").select("id, vendor_id, source_name").order("id", { ascending: true }).range(from, to);
        return error ? { rows: [], ok: false } : { rows: (data as ARow[] | null) ?? [], ok: true };
      }),
      pagedAllChecked<BRow>(async (from, to) => {
        const { data, error } = await admin.from("brands").select("id, display_name, vendor_id").order("id", { ascending: true }).range(from, to);
        return error ? { rows: [], ok: false } : { rows: (data as BRow[] | null) ?? [], ok: true };
      }),
    ]);
    if (!vr.verdict.complete) {
      console.error("[worklist] vendor read incomplete:", vr.verdict.message);
      return null;
    }
    // Same name-collision rule as before: the alphabetically first vendor wins a shared name.
    const v = { data: [...vr.rows].sort((x, y) => (x.display_name ?? "").localeCompare(y.display_name ?? "")) };
    const a = { data: ar.rows };
    const b = { data: br.rows };
    const labels = new Map<string, string>();
    const vendorByName = new Map<string, string>();
    for (const row of (v.data as { id: string; display_name: string }[] | null) ?? []) {
      const id = low(row.id);
      if (!id) continue;
      labels.set(id, row.display_name);
      const n = low(row.display_name);
      if (n && !vendorByName.has(n)) vendorByName.set(n, id);
    }
    for (const row of (a.data as { vendor_id: string; source_name: string }[] | null) ?? []) {
      const n = low(row.source_name);
      if (n && !vendorByName.has(n)) vendorByName.set(n, low(row.vendor_id));
    }
    const brandVendor = new Map<string, string>();
    for (const row of (b.data as { display_name: string; vendor_id: string | null }[] | null) ?? []) {
      const n = low(row.display_name);
      const vid = low(row.vendor_id);
      if (n && vid && !brandVendor.has(n)) brandVendor.set(n, vid);
    }
    return { known: new Set(labels.keys()), labels, brandVendor, vendorByName };
  } catch (err) {
    console.error("[worklist] vendor data threw:", err);
    return null;
  }
}

/** inventory_lots on-hand quantity for the given lot keys (null on failure). */
export async function readOnHandLots(lotKeys: readonly string[]): Promise<QtyLot[] | null> {
  if (!isSupabaseServiceConfigured) return null;
  if (lotKeys.length === 0) return [];
  try {
    const admin = createSupabaseAdminClient();
    let failed = false;
    const rows = await chunkedIn<string, QtyLot & { id: string }>(
      lotKeys,
      async (chunk, from, to) => {
        if (failed) return [];
        const { data, error } = await admin
          .from("inventory_lots")
          .select("id, pos_product_key, on_hand_qty")
          .in("pos_product_key", chunk)
          .gt("on_hand_qty", 0)
          .order("id", { ascending: true })
          .range(from, to);
        if (error) {
          failed = true;
          console.error("[worklist] on-hand read failed:", error.message);
          return [];
        }
        return (data as unknown as (QtyLot & { id: string })[] | null) ?? [];
      },
      { concurrency: MENU_READ_CONCURRENCY },
    );
    return failed ? null : rows;
  } catch (err) {
    console.error("[worklist] on-hand read threw:", err);
    return null;
  }
}
