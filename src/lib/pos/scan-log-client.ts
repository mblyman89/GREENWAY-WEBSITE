/**
 * src/lib/pos/scan-log-client.ts  (register-scan-fixes A)
 *
 * The register's side of the scan log. Two calls:
 *   logScan(event)          synchronous, in memory + background save; NEVER
 *                           throws and never waits, so a scan is never slowed.
 *   flushScanLog(creds)     sends up to 100 queued scans to /api/pos/scan-events
 *                           (RegisterShell runs it on the outbox timer while
 *                           online). On any failure the queue is kept.
 * Pure rules live in scan-log-core.ts. Tiny on purpose: the packaged register
 * app carries this file.
 */

import { posStorageGet, posStorageSet } from "@/lib/pos/pos-storage";
import { posFetch } from "@/lib/pos/pos-fetch";
import {
  SCAN_LOG_STORAGE_KEY,
  enqueueScanEvent,
  nextScanBatch,
  parseScanLogQueue,
  settleScanBatch,
  type ScanEvent,
} from "@/lib/pos/scan-log-core";

export const SCAN_EVENTS_ENDPOINT = "/api/pos/scan-events";

/** Queue one scan. Swallows every error: logging must never break a sale. */
export function logScan(ev: ScanEvent | null): void {
  if (!ev) return;
  try {
    const q = enqueueScanEvent(parseScanLogQueue(posStorageGet(SCAN_LOG_STORAGE_KEY)), ev);
    posStorageSet(SCAN_LOG_STORAGE_KEY, JSON.stringify(q));
  } catch {
    // diagnostics only
  }
}

/** A fresh event id (falls back when randomUUID is unavailable). */
export function newScanEventId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    const h = (n: number) => Math.floor(Math.random() * 16 ** n).toString(16).padStart(n, "0");
    return `${h(8)}-${h(4)}-4${h(3)}-8${h(3)}-${h(12)}`;
  }
}

let flushing = false;

/** Send one batch. Returns how many the server took (0 when nothing / failed). */
export async function flushScanLog(creds: { deviceId: string; deviceKey: string } | null): Promise<number> {
  if (!creds || flushing) return 0;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return 0;
  const batch = nextScanBatch(parseScanLogQueue(posStorageGet(SCAN_LOG_STORAGE_KEY)));
  if (batch.length === 0) return 0;
  flushing = true;
  try {
    const res = await posFetch(SCAN_EVENTS_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pos-device-id": creds.deviceId,
        "x-pos-device-key": creds.deviceKey,
      },
      body: JSON.stringify({ events: batch }),
    });
    const body = (await res.json().catch(() => null)) as { ids?: unknown; stored?: unknown } | null;
    let drop: string[] = [];
    if (res.ok && Array.isArray(body?.ids)) drop = body.ids.filter((x): x is string => typeof x === "string");
    // 400 = the batch itself is malformed and can never succeed: drop it.
    else if (res.status === 400) drop = batch.map((e) => e.clientEventId);
    if (drop.length > 0) {
      // Re-read: scans made while the request was in flight must survive.
      const now = parseScanLogQueue(posStorageGet(SCAN_LOG_STORAGE_KEY));
      posStorageSet(SCAN_LOG_STORAGE_KEY, JSON.stringify(settleScanBatch(now, drop)));
    }
    return typeof body?.stored === "number" ? body.stored : 0;
  } catch {
    return 0; // offline / server down: keep the queue, try next tick
  } finally {
    flushing = false;
  }
}
