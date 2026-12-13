/**
 * tests/compliance/register-scan-log.test.ts  (register-scan-fixes A + B)
 *
 * Vitest mirror of scan-log-core: what the register logs, the offline queue,
 * the server-side batch validation, the Failed summary and the duplicate
 * barcode grouping. Plus wiring checks: the route, the migration grants, the
 * retention call and the factory-reset rule.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SCAN_LOG_MAX_QUEUE,
  __runScanLogCoreTests,
  emptyScanLogQueue,
  enqueueScanEvent,
  groupDuplicateBarcodes,
  scanEventFromResolution,
  settleScanBatch,
  summarizeFailedScans,
  validateScanEventBatch,
  type ScanEvent,
} from "@/lib/pos/scan-log-core";

const read = (p: string) => readFileSync(p, "utf8");
const UUID = "11111111-1111-4111-8111-111111111111";
const ctx = { id: UUID, screen: "sale" as const, source: "wedge" as const, staffId: null, packageShaped: true, nowIso: "2026-12-13T19:00:00.000Z" };

describe("scan-log-core", () => {
  it("self-tests pass", () => {
    expect(() => __runScanLogCoreTests()).not.toThrow();
  });

  it("a not-found scan is logged with its raw code", () => {
    const ev = scanEventFromResolution({ status: "none" }, " 07825682877\r\n", ctx);
    expect(ev?.result).toBe("not_found");
    expect(ev?.code).toBe("07825682877");
  });

  it("the queue never grows past its cap and counts what it dropped", () => {
    let q = emptyScanLogQueue();
    const base = scanEventFromResolution({ status: "none" }, "abcd1234", ctx) as ScanEvent;
    for (let i = 0; i < SCAN_LOG_MAX_QUEUE + 3; i++) q = enqueueScanEvent(q, { ...base, clientEventId: `${i}` });
    expect(q.events.length).toBe(SCAN_LOG_MAX_QUEUE);
    expect(q.dropped).toBe(3);
    expect(settleScanBatch(q, ["3", "4"]).events.length).toBe(SCAN_LOG_MAX_QUEUE - 2);
  });

  it("the server rejects a batch that is not a list", () => {
    expect(validateScanEventBatch({ events: "x" }, { deviceId: UUID, registerId: null }, Date.now()).ok).toBe(false);
  });

  it("failed scans are grouped by code; a later success marks it fixed", () => {
    const row = (code: string, result: "not_found" | "added", at: string) => ({ code, raw_code: code, result, reason: null, product_name: null, scanned_at: at, staff_id: null, device_id: null });
    const g = summarizeFailedScans([row("x1234", "not_found", "2026-12-13T18:00:00Z"), row("x1234", "added", "2026-12-13T19:00:00Z")]);
    expect(g).toHaveLength(1);
    expect(g[0].fixedSince).toBe(true);
  });

  it("duplicate barcodes: same rule as the register index", () => {
    const lot = (id: string, code: string, key: string) => ({ id, lot_code: code, ccrs_inventory_external_id: null, pos_product_key: key, product_name: key, status: "active", on_hand_qty: 1 });
    const g = groupDuplicateBarcodes([lot("1", "GF4342", "a"), lot("2", "gf4342 ", "b"), lot("3", "abc", "a"), lot("4", "abc", "b")]);
    expect(g.map((x) => x.code)).toEqual(["gf4342"]);
    expect(g[0].cards.map((c) => c.productKey)).toEqual(["a", "b"]);
  });
});

describe("register scan log wiring", () => {
  it("migration 0387 states its grants in full and keeps the log append-only", () => {
    const sql = read("supabase/migrations/0387_pos_scan_events.sql");
    expect(sql).toMatch(/revoke all on (table )?public\.pos_scan_events from public, anon, authenticated/i);
    expect(sql).toMatch(/grant select, insert on (table )?public\.pos_scan_events to service_role/i);
    expect(sql).toMatch(/revoke update, delete, truncate on (table )?public\.pos_scan_events from service_role/i);
    expect(sql).toMatch(/enable row level security/i);
  });

  it("the device route upserts idempotently on client_event_id and reads its DB error", () => {
    const route = read("src/app/api/pos/scan-events/route.ts");
    expect(route).toContain("authenticateDevice");
    expect(route).toContain('onConflict: "client_event_id"');
    expect(route).toContain("explainScanLogDbError");
  });

  it("the nightly cron prunes the log (rule 18 retention)", () => {
    expect(read("src/app/api/cron/platform-health/route.ts")).toContain("pruneScanEvents");
    expect(read("src/lib/pos/scan-log-store.ts")).toContain('rpc("pos_scan_events_prune"');
  });

  it("factory reset KEEPs pos_scan_events (rule 19)", () => {
    expect(read("src/lib/accounting/factory-reset-core.ts")).toMatch(/pos_scan_events/);
  });

  it("the register logs scans and flushes them on the outbox timer", () => {
    expect(read("src/app/(site)/pos/SaleFlow.tsx")).toContain("logScan(");
    expect(read("src/app/(site)/pos/RegisterShell.tsx")).toContain("flushScanLog(");
  });

  it("the back office page is gated by inventory.manage and linked from Inventory", () => {
    expect(read("src/app/admin/inventory/scans/page.tsx")).toContain('requirePermission("inventory.manage")');
    expect(read("src/app/admin/inventory/page.tsx")).toContain('href="/admin/inventory/scans"');
  });
});
