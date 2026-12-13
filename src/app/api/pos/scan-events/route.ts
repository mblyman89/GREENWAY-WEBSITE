/**
 * POST /api/pos/scan-events  (register-scan-fixes A: log every register scan)
 *
 * Owner (2026-12-13, verbatim): "logging failed/ all scans so we know when one
 * failed or is not in the system etc".
 *
 * The register queues each scan on the iPad (gw-pos-scan-log, scan-log-core)
 * and posts them here in batches of at most 100 when it is online. Logging
 * never blocks a scan: if this route is down, the iPad keeps the queue.
 *
 * Device-authenticated like every /api/pos/* endpoint; the device id and
 * register come from the authenticated device, never from the body.
 * Idempotent: rows are inserted with the device's client_event_id and a
 * retried batch is ignored on that UNIQUE key (ON CONFLICT DO NOTHING, which
 * needs no UPDATE grant: the table is append-only, 0387).
 *
 * Answers { stored, ids, rejected }: `ids` are every event the iPad may drop
 * (stored, already stored, or invalid for good). On a database refusal the
 * answer is 503 with the plain meaning and fix (rule 15) and the iPad keeps
 * the batch to retry later.
 */

import { NextResponse, type NextRequest } from "next/server";
import { authenticateDevice } from "@/lib/pos/sync-store";
import { posPreflightResponse, withPosCors } from "@/lib/pos/cors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { explainScanLogDbError, validateScanEventBatch } from "@/lib/pos/scan-log-core";
import { kindForDbCode } from "@/lib/platform/platform-errors-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLE = "pos_scan_events";

async function handlePost(req: NextRequest): Promise<NextResponse> {
  const deviceId = req.headers.get("x-pos-device-id") ?? "";
  const deviceKey = req.headers.get("x-pos-device-key") ?? "";
  const auth = await authenticateDevice(deviceId, deviceKey);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!isSupabaseServiceConfigured) {
    return NextResponse.json({ error: "The server database is not configured." }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const batch = validateScanEventBatch(body, { deviceId: auth.device.id, registerId: auth.device.register_id ?? null }, Date.now());
  if (!batch.ok) return NextResponse.json({ error: batch.error }, { status: 400 });

  const rejectedIds = batch.rejected.map((r) => r.id).filter((id): id is string => !!id);
  if (batch.rows.length === 0) {
    return NextResponse.json({ stored: 0, ids: rejectedIds, rejected: batch.rejected });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from(TABLE)
    .upsert(batch.rows, { onConflict: "client_event_id", ignoreDuplicates: true });
  if (error) {
    const kind = kindForDbCode(error.code);
    console.error(`[pos/scan-events] insert failed (${kind ?? "db_error"} ${error.code ?? ""}): ${error.message}`);
    return NextResponse.json({ error: explainScanLogDbError(error), kind }, { status: 503 });
  }
  return NextResponse.json(
    { stored: batch.rows.length, ids: [...batch.rows.map((r) => r.client_event_id), ...rejectedIds], rejected: batch.rejected },
    { headers: { "cache-control": "no-store" } },
  );
}

/** CORS preflight for the packaged register app (capacitor://localhost). */
export async function OPTIONS(req: NextRequest): Promise<NextResponse> {
  return posPreflightResponse(req);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    return withPosCors(req, await handlePost(req));
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return withPosCors(req, NextResponse.json({ error: `Scan log failed: ${message.slice(0, 140)}` }, { status: 500 }));
  }
}
