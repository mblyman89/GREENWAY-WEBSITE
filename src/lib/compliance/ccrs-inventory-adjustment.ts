/**
 * src/lib/compliance/ccrs-inventory-adjustment.ts  (Run 6 / Slice 30)
 *
 * DB-backed builder for the WSLCB CCRS **InventoryAdjustment.csv**. The pure
 * mapping + file-format logic lives in ./ccrs-inventory-adjustment-core (so it
 * can be unit-tested with tsx); this module only adds the Supabase read.
 *
 * CSV-upload only (no API). The file depends on existing Inventory records:
 * each row references an Inventory.ExternalIdentifier already on file. Positive
 * `receive` deltas are reported via Inventory.csv and excluded here.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { ADMIN_PAGED_CONCURRENCY, chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import { getCcrsLicenseSettings } from "@/lib/compliance/ccrs-sales";
import {
  buildAdjustmentFile,
  makeAdjustmentFileName,
  mapAdjustmentRow,
  type AdjustmentSourceRow,
} from "@/lib/compliance/ccrs-inventory-adjustment-core";
import {
  CCRS_COLUMNS,
  CCRS_FREE_TEXT_COLUMNS,
  freeTextRewriteMessage,
  unencodableMessage,
  withholdUnencodableRows,
} from "@/lib/compliance/ccrs-batch-core";

export {
  CCRS_ADJUSTMENT_REASONS,
  ADJUSTMENT_COLUMNS,
  mapAdjustmentReason,
  isReportableAdjustment,
  mapAdjustmentRow,
  buildAdjustmentFile,
  makeAdjustmentFileName,
} from "@/lib/compliance/ccrs-inventory-adjustment-core";
export type {
  CcrsAdjustmentReason,
  AdjustmentSourceRow,
  AdjustmentMapResult,
} from "@/lib/compliance/ccrs-inventory-adjustment-core";

export type CcrsAdjustmentBuildResult = {
  csv: string;
  fileName: string;
  recordCount: number;
  skipped: number;
  warnings: string[];
  licenseNumber: string;
};

/**
 * Build the InventoryAdjustment.csv for adjustments created in [fromISO, toISO].
 * Joins each adjustment to its lot for the external identifier.
 */
export async function buildCcrsInventoryAdjustmentCsv(
  fromISO: string,
  toISO: string,
  /** GW-068: `ADJ-<id>` records earlier weeks held back, to try again. */
  lateIds: readonly string[] = [],
): Promise<CcrsAdjustmentBuildResult> {
  const license = await getCcrsLicenseSettings();
  const result: CcrsAdjustmentBuildResult = {
    csv: "",
    fileName: makeAdjustmentFileName(license.licenseNumber),
    recordCount: 0,
    skipped: 0,
    warnings: [],
    licenseNumber: license.licenseNumber,
  };

  if (!license.licenseNumber) {
    result.warnings.push("License number is not set — set it on the Compliance tab before uploading.");
  }

  if (!isSupabaseServiceConfigured) {
    result.csv = buildAdjustmentFile([], license);
    return result;
  }

  const admin = createSupabaseAdminClient();
  // R74 S39: paged. One read stopped at PostgREST's 1,000-row cap, so a week
  // with more adjustments silently dropped the rest from the file.
  let error: { message: string } | null = null;
  const data = await pagedAll<unknown>(async (from, to) => {
    if (error) return [];
    const r = await admin
      .from("inventory_adjustments")
      .select(
        "id, qty_delta, reason, note, created_at, lot:inventory_lots(id, lot_code, pos_product_key, ccrs_inventory_external_id)",
      )
      .gte("created_at", fromISO)
      .lte("created_at", toISO)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
    if (r.error) error = r.error;
    return (r.data as unknown[] | null) ?? [];
  }, { concurrency: ADMIN_PAGED_CONCURRENCY });

  const loadErr = error as { message: string } | null; // assigned inside the pager
  if (loadErr) {
    result.warnings.push(`Could not load adjustments: ${loadErr.message}`);
    result.csv = buildAdjustmentFile([], license);
    return result;
  }

  const late = [...new Set(lateIds.map((x) => /^ADJ-([0-9a-f-]{36})$/i.exec(x)?.[1]).filter((x): x is string => !!x))];
  if (late.length > 0) {
    const have = new Set((data as { id: string }[]).map((r) => r.id));
    const more = await chunkedIn<string, { id: string }>(late, async (chunk, from, to) => {
      const r = await admin
        .from("inventory_adjustments")
        .select("id, qty_delta, reason, note, created_at, lot:inventory_lots(id, lot_code, pos_product_key, ccrs_inventory_external_id)")
        .in("id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (r.error) throw new Error(`CCRS InventoryAdjustment.csv: late adjustments could not be read: ${r.error.message}`);
      return (r.data as unknown as { id: string }[] | null) ?? [];
    });
    data.push(...more.filter((r) => !have.has(r.id)));
  }

  const rows: string[][] = [];
  for (const raw of (data ?? []) as unknown as AdjustmentSourceRow[]) {
    const lotRel = (raw as { lot: unknown }).lot;
    const lot = Array.isArray(lotRel) ? (lotRel[0] ?? null) : (lotRel ?? null);
    const mapped = mapAdjustmentRow({ ...raw, lot: lot as AdjustmentSourceRow["lot"] }, license);
    if (mapped.row) {
      rows.push(mapped.row);
    } else {
      result.skipped += 1;
      if (mapped.skipReason && !mapped.skipReason.includes("not reportable")) {
        result.warnings.push(mapped.skipReason);
      }
    }
  }

  // S-09 E38 / S-09b E42-E44: CCRS splits every row on every comma. The
  // free-text AdjustmentDetail is rewritten (`,`→`;`, `"`→`'`, reported); a
  // line break, or a comma/quote anywhere else, withholds the row.
  const e38 = withholdUnencodableRows(
    rows,
    CCRS_COLUMNS.InventoryAdjustment,
    (r, i) => {
      const ext = CCRS_COLUMNS.InventoryAdjustment.indexOf("ExternalIdentifier");
      return r[ext] || `row ${i + 1}`;
    },
    CCRS_FREE_TEXT_COLUMNS.InventoryAdjustment,
  );
  if (e38.rewritten.length > 0) {
    result.warnings.push(freeTextRewriteMessage("InventoryAdjustment", e38.rewritten));
  }
  if (e38.withheld.length > 0) {
    result.skipped += e38.withheld.length;
    result.warnings.push(unencodableMessage("InventoryAdjustment", e38.withheld));
  }

  result.recordCount = e38.rows.length;
  result.csv = buildAdjustmentFile(e38.rows, license);
  if (e38.rows.length === 0) {
    result.warnings.push("No reportable adjustments found in the selected range.");
  }
  return result;
}
