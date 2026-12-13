/**
 * src/lib/pos/scan-log-core.ts  (register-scan-fixes A: log every register scan)
 *
 * Owner (2026-12-13, verbatim): "logging failed/ all scans so we know when one
 * failed or is not in the system etc".
 *
 * PURE: no I/O, no React, tiny imports (the packaged register app carries it).
 *
 *   1. scanEventFromResolution  - a ScanResolution (or a Fix & sell / price
 *      lookup outcome) -> one event row. Ordinary NAME searches typed into the
 *      search box are NOT scans: a search-box miss is logged only when the
 *      text looks like a package code (looksLikePackageCode).
 *   2. A small, bounded queue on the iPad (gw-pos-scan-log). A scan is never
 *      blocked or slowed by logging: enqueue is synchronous and in memory, the
 *      flush happens later in the background, offline is fine, and when the
 *      queue is full the OLDEST events are dropped (a counter says how many).
 *   3. validateScanEventBatch - the server's gate for POST /api/pos/scan-events.
 *   4. summarizeFailedScans - the back-office list: failed codes grouped, with
 *      a plain-English next step.
 *
 * Self-tested below; registered in scripts/compliance/run-pure-selftests.ts.
 */

import { normalizeBarcode, type ScanResolution } from "@/lib/pos/scan-to-cart-core";

export const SCAN_LOG_STORAGE_KEY = "gw-pos-scan-log";
export const SCAN_LOG_VERSION = 1;
/** Events kept on the iPad waiting to send (about 2 busy days offline). */
export const SCAN_LOG_MAX_QUEUE = 500;
/** Events per POST. The server refuses more. */
export const SCAN_LOG_BATCH_MAX = 100;
export const SCAN_RAW_MAX = 200;
export const SCAN_REASON_MAX = 300;
export const SCAN_NAME_MAX = 200;

export type ScanScreen = "sale" | "price_lookup";
export type ScanSource = "search_enter" | "wedge";
export type ScanResult = "added" | "pick" | "duplicate" | "refused" | "not_found" | "fix_and_sell";

export const SCAN_SCREENS: readonly ScanScreen[] = ["sale", "price_lookup"];
export const SCAN_SOURCES: readonly ScanSource[] = ["search_enter", "wedge"];
export const SCAN_RESULTS: readonly ScanResult[] = ["added", "pick", "duplicate", "refused", "not_found", "fix_and_sell"];

export type ScanEvent = {
  clientEventId: string;
  /** ISO time on the device (the queue may send it much later). */
  scannedAt: string;
  screen: ScanScreen;
  source: ScanSource;
  rawCode: string;
  code: string;
  result: ScanResult;
  reason: string | null;
  productKey: string | null;
  variantId: string | null;
  productName: string | null;
  candidateCount: number | null;
  staffId: string | null;
};

export type ScanContext = {
  id: string;
  nowIso: string;
  screen: ScanScreen;
  source: ScanSource;
  staffId?: string | null;
  /** search_enter only: true when the typed text looks like a package code. */
  packageShaped?: boolean;
};

const clip = (v: string | null | undefined, n: number): string | null => {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t.slice(0, n) : null;
};

/**
 * One scan -> one event, or null when it should not be logged (an ordinary
 * name search that found no barcode, or an empty scan).
 */
export function scanEventFromResolution(resolution: ScanResolution, raw: string, ctx: ScanContext): ScanEvent | null {
  const rawCode = clip(raw, SCAN_RAW_MAX);
  if (!rawCode) return null;
  const code = clip(normalizeBarcode(rawCode), SCAN_RAW_MAX);
  if (!code) return null;
  const base = {
    clientEventId: ctx.id,
    scannedAt: ctx.nowIso,
    screen: ctx.screen,
    source: ctx.source,
    rawCode,
    code,
    staffId: ctx.staffId ?? null,
  };
  switch (resolution.status) {
    case "add":
      return {
        ...base,
        result: "added",
        reason: null,
        productKey: clip(resolution.product.productId, 200),
        variantId: clip(resolution.product.variantId, 200),
        productName: clip(nameWithSize(resolution.product.name, resolution.product.variantLabel), SCAN_NAME_MAX),
        candidateCount: 1,
      };
    case "pick":
      return {
        ...base,
        result: resolution.reason === "duplicate" ? "duplicate" : "pick",
        reason: resolution.reason ?? null,
        productKey: clip(resolution.productId, 200),
        variantId: null,
        productName: clip(resolution.candidates[0]?.name ?? null, SCAN_NAME_MAX),
        candidateCount: resolution.candidates.length,
      };
    case "refused":
      return { ...base, result: "refused", reason: clip(resolution.message, SCAN_REASON_MAX), productKey: null, variantId: null, productName: null, candidateCount: 0 };
    default:
      // A search-box miss that is just a product name is a search, not a scan.
      if (ctx.source === "search_enter" && !ctx.packageShaped) return null;
      return { ...base, result: "not_found", reason: null, productKey: null, variantId: null, productName: null, candidateCount: 0 };
  }
}

/** The register rang a missed code from its lot (Fix & sell). */
export function fixAndSellEvent(raw: string, ctx: ScanContext, productName: string | null): ScanEvent | null {
  const rawCode = clip(raw, SCAN_RAW_MAX);
  const code = rawCode ? clip(normalizeBarcode(rawCode), SCAN_RAW_MAX) : null;
  if (!rawCode || !code) return null;
  return {
    clientEventId: ctx.id,
    scannedAt: ctx.nowIso,
    screen: ctx.screen,
    source: ctx.source,
    rawCode,
    code,
    result: "fix_and_sell",
    reason: "Rung from its lot; on the Fix later list",
    productKey: null,
    variantId: null,
    productName: clip(productName, SCAN_NAME_MAX),
    candidateCount: null,
    staffId: ctx.staffId ?? null,
  };
}

function nameWithSize(name: string, size: string | null | undefined): string {
  return size ? `${name} \u00b7 ${size}` : name;
}

// ---------------------------------------------------------------------------
// The iPad queue
// ---------------------------------------------------------------------------

export type ScanLogQueue = { v: number; events: ScanEvent[]; dropped: number };

export function emptyScanLogQueue(): ScanLogQueue {
  return { v: SCAN_LOG_VERSION, events: [], dropped: 0 };
}

/** Parse stored text; anything unreadable becomes an empty queue (never throws). */
export function parseScanLogQueue(raw: string | null | undefined): ScanLogQueue {
  if (!raw) return emptyScanLogQueue();
  try {
    const o = JSON.parse(raw) as { v?: unknown; events?: unknown; dropped?: unknown };
    if (!o || o.v !== SCAN_LOG_VERSION || !Array.isArray(o.events)) return emptyScanLogQueue();
    const events = o.events.filter((e): e is ScanEvent => validateScanEvent(e).ok);
    const dropped = typeof o.dropped === "number" && o.dropped >= 0 ? Math.floor(o.dropped) : 0;
    return { v: SCAN_LOG_VERSION, events: events.slice(-SCAN_LOG_MAX_QUEUE), dropped };
  } catch {
    return emptyScanLogQueue();
  }
}

/** Add one event; when full, the OLDEST events go and are counted. */
export function enqueueScanEvent(q: ScanLogQueue, ev: ScanEvent): ScanLogQueue {
  if (q.events.some((e) => e.clientEventId === ev.clientEventId)) return q;
  const events = [...q.events, ev];
  const over = Math.max(0, events.length - SCAN_LOG_MAX_QUEUE);
  return { v: SCAN_LOG_VERSION, events: events.slice(over), dropped: q.dropped + over };
}

/** The next batch to send, oldest first. */
export function nextScanBatch(q: ScanLogQueue, max = SCAN_LOG_BATCH_MAX): ScanEvent[] {
  return q.events.slice(0, Math.max(0, Math.min(max, SCAN_LOG_BATCH_MAX)));
}

/** Remove events the server has stored (or refused for good). */
export function settleScanBatch(q: ScanLogQueue, ids: readonly string[]): ScanLogQueue {
  const gone = new Set(ids);
  return { v: SCAN_LOG_VERSION, events: q.events.filter((e) => !gone.has(e.clientEventId)), dropped: q.dropped };
}

// ---------------------------------------------------------------------------
// Server gate
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

const nullableText = (v: unknown, max: number): boolean => v == null || (typeof v === "string" && v.length <= max);

export function validateScanEvent(e: unknown): { ok: true } | { ok: false; error: string } {
  if (!e || typeof e !== "object") return { ok: false, error: "not an object" };
  const x = e as Record<string, unknown>;
  if (!isUuid(x.clientEventId)) return { ok: false, error: "clientEventId must be a uuid" };
  if (typeof x.scannedAt !== "string" || Number.isNaN(Date.parse(x.scannedAt))) return { ok: false, error: "scannedAt must be a time" };
  if (!SCAN_SCREENS.includes(x.screen as ScanScreen)) return { ok: false, error: "unknown screen" };
  if (!SCAN_SOURCES.includes(x.source as ScanSource)) return { ok: false, error: "unknown source" };
  if (!SCAN_RESULTS.includes(x.result as ScanResult)) return { ok: false, error: "unknown result" };
  for (const k of ["rawCode", "code"] as const) {
    const v = x[k];
    if (typeof v !== "string" || v.length < 1 || v.length > SCAN_RAW_MAX) return { ok: false, error: `${k} must be 1-${SCAN_RAW_MAX} characters` };
  }
  if (!nullableText(x.reason, SCAN_REASON_MAX)) return { ok: false, error: "reason too long" };
  if (!nullableText(x.productName, SCAN_NAME_MAX)) return { ok: false, error: "productName too long" };
  if (!nullableText(x.productKey, 200) || !nullableText(x.variantId, 200)) return { ok: false, error: "product ids too long" };
  if (x.staffId != null && !isUuid(x.staffId)) return { ok: false, error: "staffId must be a uuid" };
  const c = x.candidateCount;
  if (c != null && (typeof c !== "number" || !Number.isInteger(c) || c < 0 || c > 1000)) return { ok: false, error: "candidateCount out of range" };
  return { ok: true };
}

export type ScanEventRow = {
  client_event_id: string;
  scanned_at: string;
  device_id: string;
  register_id: string | null;
  staff_id: string | null;
  screen: ScanScreen;
  source: ScanSource;
  raw_code: string;
  code: string;
  result: ScanResult;
  reason: string | null;
  product_key: string | null;
  variant_id: string | null;
  product_name: string | null;
  candidate_count: number | null;
};

/**
 * Split a POSTed batch into rows to insert and ids to drop (invalid events are
 * dropped, not retried: resending them would never succeed). The device id and
 * register come from the authenticated device, never from the body. A device
 * clock more than a day in the future is clamped to the server time.
 */
export function validateScanEventBatch(
  body: unknown,
  device: { deviceId: string; registerId: string | null },
  nowMs: number,
): { ok: true; rows: ScanEventRow[]; rejected: { id: string | null; error: string }[] } | { ok: false; error: string } {
  const events = (body as { events?: unknown } | null)?.events;
  if (!Array.isArray(events)) return { ok: false, error: "Body must be { events: [...] }." };
  if (events.length > SCAN_LOG_BATCH_MAX) return { ok: false, error: `At most ${SCAN_LOG_BATCH_MAX} scans per request.` };
  const rows: ScanEventRow[] = [];
  const rejected: { id: string | null; error: string }[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    const v = validateScanEvent(e);
    const id = isUuid((e as { clientEventId?: unknown })?.clientEventId) ? (e as { clientEventId: string }).clientEventId : null;
    if (!v.ok) {
      rejected.push({ id, error: v.error });
      continue;
    }
    const x = e as ScanEvent;
    if (seen.has(x.clientEventId)) continue;
    seen.add(x.clientEventId);
    const t = Date.parse(x.scannedAt);
    const scannedAt = t > nowMs + 86_400_000 ? new Date(nowMs).toISOString() : new Date(t).toISOString();
    rows.push({
      client_event_id: x.clientEventId,
      scanned_at: scannedAt,
      device_id: device.deviceId,
      register_id: device.registerId,
      staff_id: x.staffId ?? null,
      screen: x.screen,
      source: x.source,
      raw_code: x.rawCode,
      code: x.code,
      result: x.result,
      reason: x.reason ?? null,
      product_key: x.productKey ?? null,
      variant_id: x.variantId ?? null,
      product_name: x.productName ?? null,
      candidate_count: x.candidateCount ?? null,
    });
  }
  return { ok: true, rows, rejected };
}

/**
 * Rule 15: say what a database refusal means, in plain words, with the fix.
 * Codes from kindForDbCode (platform-errors-core): 42501 = a grant is missing;
 * 42P01 / PGRST205 = the table is missing (0387 not applied).
 */
export function explainScanLogDbError(error: { code?: string | null; message?: string | null } | null | undefined): string {
  const code = String(error?.code ?? "");
  if (code === "42501") return "The server is not allowed to write the scan log (permission denied). Run supabase/migrations/0387_pos_scan_events.sql in the Supabase SQL editor.";
  if (code === "42P01" || code === "PGRST205") return "The scan log table is missing. Run supabase/migrations/0387_pos_scan_events.sql in the Supabase SQL editor.";
  if (code === "42883" || code === "PGRST202") return "The scan log prune function is missing. Run supabase/migrations/0387_pos_scan_events.sql in the Supabase SQL editor.";
  return `The scan log could not be saved: ${String(error?.message ?? "unknown error").slice(0, 160)}`;
}

// ---------------------------------------------------------------------------
// Back office summary
// ---------------------------------------------------------------------------

export type ScanLogRow = {
  code: string;
  raw_code: string;
  result: ScanResult;
  reason: string | null;
  product_name: string | null;
  scanned_at: string;
  staff_id: string | null;
  device_id: string | null;
};

export type FailedScanGroup = {
  code: string;
  rawCode: string;
  result: ScanResult;
  count: number;
  firstSeen: string;
  lastSeen: string;
  lastProductName: string | null;
  lastReason: string | null;
  /** Did a later scan of the same code succeed? (then it is probably fixed) */
  fixedSince: boolean;
  nextStep: string;
};

/** The plain-English next step for a failed / doubtful scan. */
export function scanNextStep(result: ScanResult, reason: string | null): string {
  switch (result) {
    case "not_found":
      return "Not in the system. If it is a real package, receive it through Inventory \u2192 Receiving (its manifest). If the code looks wrong, the label may be a UBI or a vendor code: scan the lot-code label instead.";
    case "refused":
      return reason && /expired/i.test(reason)
        ? "The package's size is on the register but refused (expired). Check the expiry date on the lot."
        : "The package's size is not on the register (recalled, unpriced or removed). Price or relink the size on the product card.";
    case "duplicate":
      return "This barcode is on more than one product. Open Duplicates below and merge the two cards, or relink the lot to the right card.";
    case "pick":
      return reason === "unknown_size"
        ? "The lot is not linked to a size. Open the lot and answer \u201cWhich size is this lot?\u201d once."
        : "The cashier was asked to pick a size.";
    case "fix_and_sell":
      return "Sold from its lot with Fix & sell. Finish it on the Fix later list.";
    default:
      return "";
  }
}

const FAILED: ReadonlySet<ScanResult> = new Set<ScanResult>(["not_found", "refused", "duplicate", "fix_and_sell"]);

export function isFailedScan(result: ScanResult, reason: string | null): boolean {
  return FAILED.has(result) || (result === "pick" && reason === "unknown_size");
}

/**
 * Group scans by code (newest first). `rows` may hold successes too: a code
 * whose LATEST scan was added is shown as fixed since.
 */
export function summarizeFailedScans(rows: readonly ScanLogRow[]): FailedScanGroup[] {
  const by = new Map<string, ScanLogRow[]>();
  for (const r of rows) {
    const list = by.get(r.code) ?? [];
    list.push(r);
    by.set(r.code, list);
  }
  const out: FailedScanGroup[] = [];
  for (const [code, list] of by) {
    const sorted = [...list].sort((a, b) => a.scanned_at.localeCompare(b.scanned_at));
    const failed = sorted.filter((r) => isFailedScan(r.result, r.reason));
    if (failed.length === 0) continue;
    const lastFail = failed[failed.length - 1];
    const fixedSince = sorted.some((r) => r.result === "added" && r.scanned_at > lastFail.scanned_at);
    out.push({
      code,
      rawCode: lastFail.raw_code,
      result: lastFail.result,
      count: failed.length,
      firstSeen: failed[0].scanned_at,
      lastSeen: lastFail.scanned_at,
      lastProductName: [...failed].reverse().find((r) => r.product_name)?.product_name ?? null,
      lastReason: lastFail.reason,
      fixedSince,
      nextStep: scanNextStep(lastFail.result, lastFail.reason),
    });
  }
  return out.sort((a, b) => Number(a.fixedSince) - Number(b.fixedSince) || b.lastSeen.localeCompare(a.lastSeen));
}

export const SCAN_RESULT_LABEL: Record<ScanResult, string> = {
  added: "Added",
  pick: "Asked for size",
  duplicate: "Duplicate barcode",
  refused: "Refused",
  not_found: "Not in system",
  fix_and_sell: "Fix & sell",
};

// ---------------------------------------------------------------------------
// Duplicate barcodes (B): one code on two or more product cards
// ---------------------------------------------------------------------------

/** One inventory lot, as the duplicate finder reads it (snake_case DB row). */
export type DupLotRow = {
  id: string;
  lot_code: string | null;
  ccrs_inventory_external_id: string | null;
  pos_product_key: string | null;
  product_name: string | null;
  status: string | null;
  on_hand_qty: number | null;
};

export type DuplicateBarcodeCard = {
  productKey: string;
  productName: string | null;
  lotIds: string[];
  liveLots: number;
};

export type DuplicateBarcodeGroup = {
  code: string;
  cards: DuplicateBarcodeCard[];
  liveLots: number;
};

/**
 * Same rule as `buildBarcodeIndex`: codes are normalized (trim, lowercase),
 * codes under 4 characters are ignored, and a code is a duplicate when it is
 * on lots of two or more DIFFERENT product keys. Lots without a product key
 * are skipped (the register cannot sell them through the index either).
 * Sorted: most live lots first, then code.
 */
export function groupDuplicateBarcodes(lots: readonly DupLotRow[]): DuplicateBarcodeGroup[] {
  const byCode = new Map<string, Map<string, DuplicateBarcodeCard>>();
  for (const lot of lots) {
    const key = (lot.pos_product_key ?? "").trim();
    if (!key) continue;
    const seen = new Set<string>();
    for (const raw of [lot.lot_code, lot.ccrs_inventory_external_id]) {
      const code = normalizeBarcode(raw ?? "");
      if (code.length < 4 || seen.has(code)) continue;
      seen.add(code);
      const cards = byCode.get(code) ?? new Map<string, DuplicateBarcodeCard>();
      const card = cards.get(key) ?? { productKey: key, productName: null, lotIds: [], liveLots: 0 };
      if (!card.productName && lot.product_name) card.productName = lot.product_name;
      card.lotIds.push(lot.id);
      if (Number(lot.on_hand_qty ?? 0) > 0) card.liveLots += 1;
      cards.set(key, card);
      byCode.set(code, cards);
    }
  }
  const out: DuplicateBarcodeGroup[] = [];
  for (const [code, cards] of byCode) {
    if (cards.size < 2) continue;
    const list = [...cards.values()].sort((a, b) => b.liveLots - a.liveLots || a.productKey.localeCompare(b.productKey));
    out.push({ code, cards: list, liveLots: list.reduce((s, c) => s + c.liveLots, 0) });
  }
  return out.sort((a, b) => b.liveLots - a.liveLots || a.code.localeCompare(b.code));
}

// ---------------------------------------------------------------------------
// Self-tests
// ---------------------------------------------------------------------------

export function __runScanLogCoreTests(): void {
  const ok = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL: ${msg}`);
    console.log(`PASS: ${msg}`);
  };
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const ctx = (n: number, over: Partial<ScanContext> = {}): ScanContext => ({ id: id(n), nowIso: "2026-12-13T20:00:00.000Z", screen: "sale", source: "wedge", staffId: id(900), ...over });
  const prod = { productId: "pos-1", variantId: "v-1", name: "Blue Dream", brand: null, category: "flower", categories: ["flower"], variantLabel: "3.5g", regularPriceMinor: 2500, costMinorUnits: null, inventoryStatus: "in-stock" } as unknown as Parameters<typeof scanEventFromResolution>[0] extends { product: infer P } ? P : never;

  const a = scanEventFromResolution({ status: "add", product: prod }, " WA123.IN \r\n", ctx(1));
  ok(a?.result === "added" && a.code === "wa123.in" && a.rawCode === "WA123.IN" && a.productName === "Blue Dream \u00b7 3.5g", "add -> added, code normalized, name with size");
  const d = scanEventFromResolution({ status: "pick", productId: "pos-1", candidates: [prod, prod], reason: "duplicate" }, "gf4342", ctx(2));
  ok(d?.result === "duplicate" && d.candidateCount === 2, "duplicate pick -> duplicate");
  const p = scanEventFromResolution({ status: "pick", productId: "pos-1", candidates: [prod], reason: "unknown_size" }, "gf4343", ctx(3));
  ok(p?.result === "pick" && p.reason === "unknown_size", "size pick -> pick with reason");
  const r = scanEventFromResolution({ status: "refused", message: "x".repeat(400) }, "gf4344", ctx(4));
  ok(r?.result === "refused" && r.reason?.length === SCAN_REASON_MAX, "refused -> reason clipped");
  ok(scanEventFromResolution({ status: "none" }, "blue dream", ctx(5, { source: "search_enter", packageShaped: false })) === null, "a name search is NOT logged");
  ok(scanEventFromResolution({ status: "none" }, "07825682877", ctx(6, { source: "search_enter", packageShaped: true }))?.result === "not_found", "a package-shaped search miss IS logged");
  ok(scanEventFromResolution({ status: "none" }, "anything", ctx(7))?.result === "not_found", "a wedge miss is always logged");
  ok(scanEventFromResolution({ status: "none" }, "   ", ctx(8)) === null, "an empty scan is not logged");
  ok(scanEventFromResolution({ status: "none" }, "9".repeat(500), ctx(9))?.rawCode.length === SCAN_RAW_MAX, "raw code capped");
  ok(fixAndSellEvent("GF1", ctx(10), "Lot X")?.result === "fix_and_sell", "fix & sell event");

  // queue
  let q = emptyScanLogQueue();
  for (let i = 0; i < SCAN_LOG_MAX_QUEUE + 5; i++) q = enqueueScanEvent(q, { ...(a as ScanEvent), clientEventId: id(1000 + i) });
  ok(q.events.length === SCAN_LOG_MAX_QUEUE && q.dropped === 5 && q.events[0].clientEventId === id(1005), "full queue drops the OLDEST and counts them");
  ok(enqueueScanEvent(q, q.events[3]) === q, "same event twice is kept once");
  const b = nextScanBatch(q);
  ok(b.length === SCAN_LOG_BATCH_MAX, "batch capped");
  const q2 = settleScanBatch(q, b.map((e) => e.clientEventId));
  ok(q2.events.length === SCAN_LOG_MAX_QUEUE - SCAN_LOG_BATCH_MAX && q2.dropped === 5, "settled events leave the queue");
  const round = parseScanLogQueue(JSON.stringify(q2));
  ok(round.events.length === q2.events.length && round.dropped === 5, "queue survives a save and load");
  ok(parseScanLogQueue("{bad").events.length === 0 && parseScanLogQueue(JSON.stringify({ v: 99, events: [] })).events.length === 0, "unreadable queue -> empty, never throws");
  ok(parseScanLogQueue(JSON.stringify({ v: 1, events: [a, { junk: 1 }], dropped: 0 })).events.length === 1, "junk events are dropped on load");

  // server gate
  const dev = { deviceId: id(500), registerId: null };
  const now = Date.parse("2026-12-13T20:00:00.000Z");
  ok(!validateScanEventBatch({}, dev, now).ok, "batch must be { events }");
  ok(!validateScanEventBatch({ events: new Array(SCAN_LOG_BATCH_MAX + 1).fill(a) }, dev, now).ok, "batch over the cap refused");
  const future = { ...(a as ScanEvent), clientEventId: id(2), scannedAt: "2027-12-13T20:00:00.000Z" };
  const bad = { ...(a as ScanEvent), clientEventId: id(3), result: "guess" };
  const v = validateScanEventBatch({ events: [a, a, future, bad, { x: 1 }] }, dev, now);
  ok(v.ok && v.rows.length === 2 && v.rejected.length === 2, "valid rows kept, duplicates collapsed, invalid rejected");
  ok(v.ok && v.rows[0].device_id === id(500) && v.rows[1].scanned_at === "2026-12-13T20:00:00.000Z", "device id from auth; future clock clamped");
  ok(v.ok && v.rejected[0].id === id(3) && v.rejected[1].id === null, "rejected ids reported so the iPad drops them");
  ok(!validateScanEvent({ ...(a as ScanEvent), staffId: "nope" }).ok, "staff id must be a uuid");
  ok(explainScanLogDbError({ code: "42501" }).includes("permission denied") && explainScanLogDbError({ code: "PGRST205" }).includes("missing"), "db refusals explained with the fix");

  // summary
  const row = (code: string, result: ScanResult, at: string, extra: Partial<ScanLogRow> = {}): ScanLogRow => ({ code, raw_code: code.toUpperCase(), result, reason: null, product_name: null, scanned_at: at, staff_id: null, device_id: null, ...extra });
  const g = summarizeFailedScans([
    row("07825682877", "not_found", "2026-12-13T18:00:00Z"),
    row("07825682877", "not_found", "2026-12-13T19:00:00Z"),
    row("gf4342", "duplicate", "2026-12-13T17:00:00Z", { product_name: "MWAH 1g" }),
    row("gf4342", "added", "2026-12-13T19:30:00Z"),
    row("ok1234", "added", "2026-12-13T19:00:00Z"),
    row("gf9999", "pick", "2026-12-13T16:00:00Z", { reason: "card" }),
  ]);
  ok(g.length === 2, "only failed codes are listed (a card pick is not a failure)");
  ok(g[0].code === "07825682877" && g[0].count === 2 && g[0].firstSeen < g[0].lastSeen && g[0].nextStep.includes("Receiving"), "not-found group: count, first/last seen, receive next step");
  ok(g[1].code === "gf4342" && g[1].fixedSince && g[1].lastProductName === "MWAH 1g", "a later successful scan marks it fixed since, listed last");
  ok(scanNextStep("refused", "Expired on 12/01").includes("expiry") && scanNextStep("duplicate", null).includes("more than one product"), "next steps read plainly");

  const lot = (id: string, code: string | null, key: string | null, qty = 1, ccrs: string | null = null): DupLotRow => ({
    id, lot_code: code, ccrs_inventory_external_id: ccrs, pos_product_key: key, product_name: `P ${key}`, status: "active", on_hand_qty: qty,
  });
  const dups = groupDuplicateBarcodes([
    lot("l1", " GF4342 ", "k1", 2),
    lot("l2", "gf4342", "k2", 0),
    lot("l3", "gf4342", "k1", 1),
    lot("l4", "abc", "k1"),
    lot("l5", "abc", "k2"),
    lot("l6", "same1234", "k3", 1, "SAME1234"),
    lot("l7", "zz99999", null),
    lot("l8", "zz99999", "k4"),
    lot("l9", null, "k5", 1, "18825"),
    lot("l10", "18825", "k6", 0),
  ]);
  ok(dups.length === 2, "two duplicate codes (short codes, keyless lots and one lot's own two ids do not count)");
  ok(dups[0].code === "gf4342" && dups[0].cards.length === 2 && dups[0].cards[0].productKey === "k1" && dups[0].cards[0].lotIds.length === 2 && dups[0].liveLots === 2, "codes are normalized and grouped per card, live lots counted");
  ok(dups[1].code === "18825" && dups[1].cards.length === 2, "a CCRS id that equals another card's lot code is a duplicate");

  console.log("scan-log-core self-tests passed");
}
