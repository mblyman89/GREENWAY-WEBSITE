/**
 * src/lib/pos/scan-log-store.ts  (register-scan-fixes A + B)
 *
 * Server reads for Back office -> Inventory -> Register scans.
 *
 *  - readScansForDay: one Pacific business day of pos_scan_events, paged
 *    (rule 18: scoped by day, never the whole table; a hard memory ceiling
 *    is reported, not silently accepted).
 *  - readDuplicateBarcodes: every lot code / CCRS id that sits on lots of two
 *    or more product cards (the same rule the register index uses).
 *
 * Every DB error is read and explained (rule 15), never swallowed into an
 * empty list that looks like "nothing failed today".
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";
import { pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import {
  explainScanLogDbError,
  groupDuplicateBarcodes,
  type DupLotRow,
  type DuplicateBarcodeGroup,
  type ScanLogRow,
} from "@/lib/pos/scan-log-core";

/** A day of scans is a few thousand rows at most; this is a memory ceiling. */
export const SCAN_DAY_MAX_ROWS = 20_000;

export type ScanDayRow = ScanLogRow & {
  id: string;
  screen: string;
  source: string;
  product_key: string | null;
  candidate_count: number | null;
};

export type ScanDayRead =
  | { ok: true; rows: ScanDayRow[]; partial: boolean }
  | { ok: false; error: string };

export async function readScansForDay(ymd: string): Promise<ScanDayRead> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return { ok: false, error: "Pick a day (YYYY-MM-DD)." };
  const admin = createSupabaseAdminClient();
  const start = pacificWallTimeToUtcISO(ymd, "start");
  const end = pacificWallTimeToUtcISO(ymd, "end");
  let firstError: string | null = null;
  const { rows, verdict } = await pagedAllChecked<ScanDayRow>(
    async (from, to) => {
      const { data, error } = await admin
        .from("pos_scan_events")
        .select("id, code, raw_code, result, reason, product_name, product_key, scanned_at, staff_id, device_id, screen, source, candidate_count")
        .gte("scanned_at", start)
        .lte("scanned_at", end)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) {
        firstError ??= explainScanLogDbError(error);
        return { rows: [], ok: false };
      }
      return { rows: (data as unknown as ScanDayRow[] | null) ?? [], ok: true };
    },
    { maxRows: SCAN_DAY_MAX_ROWS },
  );
  if (firstError && rows.length === 0) return { ok: false, error: firstError };
  rows.sort((a, b) => b.scanned_at.localeCompare(a.scanned_at));
  return { ok: true, rows, partial: !verdict.complete };
}

export type DuplicateRead =
  | { ok: true; groups: DuplicateBarcodeGroup[]; partial: boolean }
  | { ok: false; error: string };

export async function readDuplicateBarcodes(): Promise<DuplicateRead> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  let firstError: string | null = null;
  const { rows, verdict } = await pagedAllChecked<DupLotRow>(async (from, to) => {
    const { data, error } = await admin
      .from("inventory_lots")
      .select("id, lot_code, ccrs_inventory_external_id, pos_product_key, product_name, status, on_hand_qty")
      .not("pos_product_key", "is", null)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) {
      firstError ??= `Could not read the inventory lots (${error.code ?? "error"}): ${error.message ?? ""}`.trim();
      return { rows: [], ok: false };
    }
    return { rows: (data as unknown as DupLotRow[] | null) ?? [], ok: true };
  });
  if (firstError && rows.length === 0) return { ok: false, error: firstError };
  return { ok: true, groups: groupDuplicateBarcodes(rows), partial: !verdict.complete };
}

/**
 * Retention (rule 18): keep 180 days of register scans. Called once a night by
 * /api/cron/platform-health. Idempotent (rule 12): the function deletes at
 * most 20,000 old rows per call and never touches the last 90 days. The DB
 * error is read and returned, never thrown into the health check.
 */
export async function pruneScanEvents(keepDays = 180): Promise<{ ok: true; deleted: number } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("pos_scan_events_prune", { p_keep_days: keepDays });
  if (error) return { ok: false, error: explainScanLogDbError(error) };
  return { ok: true, deleted: Number(data ?? 0) };
}
