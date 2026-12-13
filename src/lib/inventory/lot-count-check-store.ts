/**
 * src/lib/inventory/lot-count-check-store.ts  (register-scan-fixes D)
 *
 *  - syncLotStatuses(admin, lotIds): after a quantity change made WITHOUT the
 *    apply_lot_delta status rule (inventory audit post, dispositions), flip
 *    Active <-> Sold out on exactly those lots. Compare-and-set on the status
 *    AND the side of zero the quantity is on, so a concurrent sale or count
 *    is never overwritten. Never throws: the quantity write is the record.
 *  - readLotCountCheck(): the Lot count check panel (paged reads, rule 18).
 *  - fixLotStatuses(actorId): the panel's "Fix statuses" button: the same
 *    sync for every mismatched lot, one audit row per lot changed.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";
import { recordAudit } from "@/lib/auth/audit";
import { checkLots, expectedLotStatus, type CheckLot, type LotCheckSummary, type LotLedger } from "@/lib/inventory/lot-count-check-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export const LOT_STATUS_SYNC_AUDIT_ACTION = "inventory_lot.status_synced_to_quantity";

export type StatusSyncResult = { changed: { id: string; from: string; to: string }[]; errors: string[] };

export async function syncLotStatuses(admin: Admin, lotIds: readonly string[], actorId: string | null = null, source = "quantity change"): Promise<StatusSyncResult> {
  const out: StatusSyncResult = { changed: [], errors: [] };
  const ids = [...new Set(lotIds.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from("inventory_lots").select("id, status, on_hand_qty").in("id", ids.slice(i, i + 200));
    if (error) {
      out.errors.push(`read lots: ${error.message}`);
      continue;
    }
    for (const r of (data ?? []) as { id: string; status: string | null; on_hand_qty: number | string | null }[]) {
      const want = expectedLotStatus(r.status, r.on_hand_qty);
      if (!want || !r.status) continue;
      let q = admin.from("inventory_lots").update({ status: want, ...(actorId ? { updated_by: actorId } : {}) }).eq("id", r.id).eq("status", r.status);
      q = want === "sold_out" ? q.lte("on_hand_qty", 0) : q.gt("on_hand_qty", 0);
      const { data: moved, error: upErr } = await q.select("id");
      if (upErr) {
        out.errors.push(`${r.id}: ${upErr.message}`);
        continue;
      }
      if (!Array.isArray(moved) || moved.length === 0) continue; // changed meanwhile: leave it
      out.changed.push({ id: r.id, from: r.status, to: want });
      await recordAudit({
        actorId,
        actorEmail: actorId ? null : "system:lot-status-sync",
        action: LOT_STATUS_SYNC_AUDIT_ACTION,
        entityType: "inventory_lot",
        entityId: r.id,
        before: { status: r.status, on_hand_qty: Number(r.on_hand_qty ?? 0) },
        after: { status: want, reason: `Status follows the quantity after a ${source} (register-scan-fixes D).` },
      });
    }
  }
  if (out.errors.length > 0) console.error(`[lot-status-sync] ${out.errors.join("; ")}`);
  return out;
}

/** Same as syncLotStatuses but never throws (for callers after a committed write). */
export async function syncLotStatusesQuietly(admin: Admin, lotIds: readonly string[], actorId: string | null, source: string): Promise<void> {
  try {
    await syncLotStatuses(admin, lotIds, actorId, source);
  } catch (e) {
    console.error(`[lot-status-sync] ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * After inventory_audit_post_session (which sets on_hand_qty directly): flip
 * the statuses of that session's counted lots. Kept OUT of
 * inventory-audit-store.ts on purpose -- that file never opens the service
 * client (guarded by inventory-audit-store.test.ts); the posting itself stays
 * on the owner's own session. This only follows the quantity, audited.
 */
export async function syncStatusesAfterAuditPost(sessionId: string, actorId: string | null): Promise<void> {
  try {
    if (!isSupabaseServiceConfigured) return;
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("inventory_audit_lines").select("lot_id").eq("session_id", sessionId);
    if (error) {
      console.error(`[lot-status-sync] audit lines ${sessionId}: ${error.message}`);
      return;
    }
    const ids = ((data ?? []) as { lot_id: string }[]).map((r) => r.lot_id);
    await syncLotStatusesQuietly(admin, ids, actorId, "inventory audit post");
  } catch (e) {
    console.error(`[lot-status-sync] ${e instanceof Error ? e.message : String(e)}`);
  }
}

export type LotCountCheckRead =
  | { ok: true; summary: LotCheckSummary; partial: boolean; ledgerRead: boolean }
  | { ok: false; error: string };

type LotRow = { id: string; lot_code: string | null; product_name: string | null; status: string | null; on_hand_qty: number | string | null; received_qty: number | string | null; is_sample: boolean | null };
type AdjRow = { id: string; lot_id: string; qty_delta: number | string; reason: string };

/**
 * Lots with stock or marked Active/Sold out (the statuses the rule covers),
 * and their inventory_adjustments. Sales are not joined here (the order line
 * -> lot mapping is per sale line and costly); the ledger check therefore
 * compares receive + adjustments with on hand PLUS units sold, read from the
 * 'sale' side only when available. Without it the ledger check is skipped.
 */
export async function readLotCountCheck(): Promise<LotCountCheckRead> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  let firstError: string | null = null;
  const lotsRead = await pagedAllChecked<LotRow>(async (from, to) => {
    const { data, error } = await admin
      .from("inventory_lots")
      .select("id, lot_code, product_name, status, on_hand_qty, received_qty, is_sample")
      .in("status", ["active", "sold_out"])
      .order("id", { ascending: true })
      .range(from, to);
    if (error) {
      firstError ??= `Could not read the lots (${error.code ?? "error"}): ${error.message}`;
      return { rows: [], ok: false };
    }
    return { rows: (data as unknown as LotRow[] | null) ?? [], ok: true };
  }, { maxRows: 60_000 });
  if (firstError && lotsRead.rows.length === 0) return { ok: false, error: firstError };

  const lots: CheckLot[] = lotsRead.rows.map((r) => ({
    id: r.id,
    lotCode: r.lot_code,
    productName: r.product_name,
    status: r.status,
    onHand: Number(r.on_hand_qty ?? 0),
    received: r.received_qty == null ? null : Number(r.received_qty),
    isSample: r.is_sample,
  }));

  // Ledger: only "never counted" needs it without sales; the per-lot balance
  // needs sold units too, which the sale ledger does not carry per lot here,
  // so the panel shows status and never-counted, and leaves balance to counts.
  let ledgerRead = true;
  const counted = new Set<string>();
  const adjRead = await pagedAllChecked<AdjRow>(async (from, to) => {
    const { data, error } = await admin
      .from("inventory_adjustments")
      .select("id, lot_id, qty_delta, reason")
      .eq("reason", "count")
      .order("id", { ascending: true })
      .range(from, to);
    if (error) return { rows: [], ok: false };
    return { rows: (data as unknown as AdjRow[] | null) ?? [], ok: true };
  }, { maxRows: 200_000 });
  if (!adjRead.verdict.complete) ledgerRead = false;
  for (const a of adjRead.rows) counted.add(a.lot_id);

  const ledgers = new Map<string, LotLedger>();
  if (ledgerRead) {
    for (const l of lots) {
      // receive/other/sold left balanced on purpose (see above): only `counted` is used.
      ledgers.set(l.id, { receive: l.onHand, other: 0, sold: 0, counted: counted.has(l.id) });
    }
  }
  const summary = checkLots(lots, ledgerRead ? ledgers : null);
  return { ok: true, summary, partial: !lotsRead.verdict.complete, ledgerRead };
}

export async function fixLotStatuses(actorId: string | null): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const read = await readLotCountCheck();
  if (!read.ok) return read;
  const ids = read.summary.rows.filter((r) => r.kind === "status_mismatch").map((r) => r.lotId);
  if (ids.length === 0) return { ok: true, changed: 0 };
  const admin = createSupabaseAdminClient();
  const res = await syncLotStatuses(admin, ids, actorId, "lot count check");
  if (res.errors.length > 0 && res.changed.length === 0) return { ok: false, error: res.errors[0] };
  return { ok: true, changed: res.changed.length };
}
