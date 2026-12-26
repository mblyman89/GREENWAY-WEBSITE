/**
 * src/lib/pos/sync-store.ts  (POS Slice B4)
 *
 * SERVER-ONLY ingest for the register's offline event queue. The device
 * flushes its append-only queue here (via POST /api/pos/sync); every event is
 * recorded in `pos_sale_events` (client_uuid UNIQUE = the idempotency key,
 * POS_FRONTEND_RESEARCH §4.2) and then PROCESSED:
 *
 *   sale                  → materialize an order (server-priced snapshot) and
 *                           re-run the FULL shared completion gate (B1). A
 *                           sale that passed on-device but fails server-side
 *                           (e.g. limits crossed by a concurrent register)
 *                           becomes an EXCEPTION for manager review — never
 *                           silently dropped, never completed.
 *   punch                 → intent-asserting replay through the timeclock
 *                           store (Seam 4; stale intents skip or except).
 *   no_sale               → recorded + audited (drawer opened without a sale).
 *   manual_id_verification→ recorded as the audit event the B3 manual gate
 *                           requires; sales reference its client UUID.
 *
 * Device auth: `X-POS-Device-Id` + `X-POS-Device-Key` headers. The key is
 * verified against pos_devices.provision_hash (same scrypt discipline as
 * clock PINs — plaintext never stored). Fails closed: unknown/revoked device
 * or bad key ⇒ 401; migration 0120 not applied ⇒ clear 503-style refusal.
 */
import "server-only";
import { resolveExceptionVerdict } from "./exception-resolve-core";
import { clientUuidMatchesReceipt } from "./returns-core";
import { ncIdFromKey, ncProductKey } from "@/lib/noncannabis/pos-catalog-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { verifyPin } from "@/lib/security/pin-hash";
import { isOwnerEmployeeId } from "@/lib/staffing/store";
import { recordAudit } from "@/lib/auth/audit";
import { runCompletionGate } from "@/lib/orders/completion-gate";
import { alertOwnerOnce } from "@/lib/notifications/alert-owner-once";
import { publicSiteOrigin } from "@/lib/site/site-domain-core";
import { setOrderStatus, getOrder } from "@/lib/orders/orders-store";
import { registerPickedUpNote } from "@/lib/pos/pickup-progress-core";
import { shouldWriteDeviceHeartbeat } from "@/lib/pos/device-heartbeat-core";
import { pushLeaflyPickedUp, scheduleAfterResponse } from "@/lib/pos/pickup-leafly-close";
import { isMarketplaceOrigin, toOrderOrigin } from "@/lib/orders/order-origin-core";
import { openWorkPunch, toggleClock, onClockAfter } from "@/lib/staffing/store";
import { judgeOfflineAuth, offlineKeyId, validateOfflineAuthPayload, type OfflineAuthPayload } from "./offline-unlock-core";
import { getOfflinePolicy } from "./offline-unlock-store";
import { applyOfflineReversal } from "./offline-reversal-store";
import { applyOfflineTill } from "./offline-till-store";
import {
  validateSalePayload,
  validatePunchPayload,
  validateNoSalePayload,
  sortEventsForReplay,
  isUuid,
  type PosEventEnvelope,
  type PosSalePayload,
  type PosPunchPayload,
  type PosNoSalePayload,
} from "./sale-event-core";
import type { RejectedReport } from "./rejected-report-core";
import {
  checkClockDrift,
  checkDrawerSessionForSale,
  checkEnvelopeForDevice,
  checkManualIdMathAtSync,
  resolvePunchIntent,
  validateManualIdEventPayload,
  type DrawerSessionForSale,
  type PosSyncAck,
  type ManualIdEventPayload,
} from "./sync-core";
import { validateCardCapture, type PosCardCapture } from "./medical-pos-core";
import {
  classifyPendingRetry,
  buildOrderExistsReason,
  DUPLICATE_RETRY_STALE_MS,
  SWEEP_STALE_MS,
  SWEEP_BATCH_LIMIT,
} from "./pending-recovery-core";
import {
  buildMenuPriceIndex,
  checkPriceDrift,
  summarizePriceDrift,
  type MenuPriceRow,
} from "./price-drift-core";
import { getPublishedVersion } from "./menu-version";
import { loadPromoSchedule } from "@/lib/promotions/discount-engine";
import { promoDayMismatch, summarizePromoMismatch, PROMO_MISMATCH_AUDIT_ACTION } from "./register-promo-day-core";
// SLICE 28 — special discounts (employee/industry/veteran): the pure rules +
// percent math the register used, re-run server-side, plus the settings and
// the migration-0133 use ledger.
import { applySpecialDiscount, friendsFamilyCapReached } from "@/lib/discounts/special-discount-core";
import { openEmployeeLoan } from "@/lib/pos/employee-loan-store";
import { LOAN_ACK_TEXT } from "@/lib/pos/employee-loan-core";
import { countFriendsFamilyUses, getSpecialDiscountSettings, recordSpecialDiscountUse } from "@/lib/discounts/special-discount-store";
import { checkSpecialDiscountAtRegister, specialNoStackFloor } from "./special-discount-sale-core";
import {
  planCartAdjustReplay,
  REPLAY_RESOLUTION_NOTE,
  STRANDED_UUID_REASON,
  validateCartAdjustPayload,
  type CartAdjustExceptionRow,
  type CartAdjustPayload,
} from "./cart-adjust-core";
import { findAuthorizationByUpid, attachCardToOrder } from "@/lib/medical/sale-store";
import { toRecognitionCard, getMedTaxSettings } from "@/lib/medical/store";
import { authorizationValidityAt } from "@/lib/medical/medical-authorization-core";
import { maxRewardOffMinor, redemptionReward, rewardShortLabel } from "@/lib/loyalty/loyalty-reward-core";
import { issueOfflineRedemption } from "@/lib/loyalty/loyalty-store";
import {
  AUTO_RETRY_BATCH_LIMIT,
  lineLoyaltyMinor,
  lineUnitGrams,
  canFinishExpiredSale,
  replayCompletedAtIso,
  retryDecision,
  specialRateVerdict,
  type RetryActor,
  type RetryMode,
} from "./exception-retry-core";

// ---------------------------------------------------------------------------
// Schema guard (migration 0120 applied manually by the owner)
// ---------------------------------------------------------------------------

function isMissingSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    /relation .* does not exist|column .* does not exist|Could not find the table|could not find .* column/i.test(
      error.message ?? "",
    )
  );
}

const MIGRATION_HINT =
  "POS tables are not available yet — apply supabase/migrations/0120_pos_foundation.sql first.";

// ---------------------------------------------------------------------------
// Device authentication
// ---------------------------------------------------------------------------

export type PosDevice = {
  id: string;
  name: string;
  register_id: string | null;
  status: "active" | "revoked";
  provision_hash: string | null;
};

/** Auth row: PosDevice plus the heartbeat stamp used by the write throttle. */
type PosDeviceAuthRow = PosDevice & { last_seen_at: string | null };

export type DeviceAuthResult =
  | { ok: true; device: PosDevice }
  | { ok: false; status: 401 | 503; error: string };

/**
 * Authenticate a device by id + provisioning key. Fails CLOSED: a device row
 * without a provision_hash cannot authenticate (a manager must finish
 * provisioning first).
 */
export async function authenticateDevice(deviceId: string, deviceKey: string): Promise<DeviceAuthResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, status: 503, error: "Database not configured." };
  if (!isUuid(deviceId) || !deviceKey) {
    return { ok: false, status: 401, error: "Missing or malformed device credentials." };
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("pos_devices")
    .select("id, name, register_id, status, provision_hash, last_seen_at")
    .eq("id", deviceId)
    .maybeSingle<PosDeviceAuthRow>();
  if (error) {
    return { ok: false, status: 503, error: isMissingSchemaError(error) ? MIGRATION_HINT : error.message };
  }
  if (!data || data.status !== "active") {
    return { ok: false, status: 401, error: "Unknown or revoked device." };
  }
  if (!data.provision_hash || !verifyPin(deviceKey, data.provision_hash)) {
    return { ok: false, status: 401, error: "Device key rejected." };
  }
  // Best-effort heartbeat; never blocks ingest. USAGE-3: throttled by
  // device-heartbeat-core so an idle register's 15 s interrupt poll no longer
  // issues one UPDATE per call (the stamp is only ever read at minute
  // resolution).
  const { last_seen_at, ...device } = data;
  if (shouldWriteDeviceHeartbeat({ lastSeenAt: last_seen_at, nowMs: Date.now() })) {
    await admin
      .from("pos_devices")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", device.id)
      .then(() => {}, () => {});
  }
  return { ok: true, device };
}

/**
 * GW-027 — persist the device's self-reported rejected-row summary onto its
 * pos_devices row so the back office can see "N rejected rows on-device".
 * Best-effort by design: rejected rows never enter the ledger, so this
 * visibility write must NEVER block or fail a flush (and it tolerates
 * migration 0132 being unapplied — the missing-column error is swallowed).
 */
export async function recordDeviceRejectedReport(
  deviceId: string,
  report: RejectedReport,
): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  const admin = createSupabaseAdminClient();
  await admin
    .from("pos_devices")
    .update({
      rejected_count: report.count,
      rejected_note: report.note,
      rejected_reported_at: new Date().toISOString(),
    })
    .eq("id", deviceId)
    .then(() => {}, () => {});
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------

type LedgerRow = {
  id: string;
  status: "pending" | "processed" | "exception";
  order_id: string | null;
  exception_reason: string | null;
};

/** LedgerRow + the fields the GW-023 recovery decision needs. */
type LedgerRetryRow = LedgerRow & {
  received_at: string | null;
  recovery_attempts: number;
};

/**
 * Ingest a batch of envelopes from an authenticated device. Returns one ACK
 * per envelope (by clientUuid). Envelopes are replayed in true offline order
 * (device sequence) so punches/sales land chronologically.
 */
export async function ingestPosEvents(
  device: PosDevice,
  rawEnvelopes: Partial<PosEventEnvelope>[],
): Promise<{ ok: true; acks: PosSyncAck[] } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const acks: PosSyncAck[] = [];

  // Validate + bind every envelope first; only valid ones enter the ledger.
  const valid: PosEventEnvelope[] = [];
  for (const raw of rawEnvelopes) {
    const check = checkEnvelopeForDevice(raw, { deviceId: device.id, registerId: device.register_id });
    if (!check.ok) {
      acks.push({
        clientUuid: typeof raw.clientUuid === "string" ? raw.clientUuid : "(invalid)",
        status: "rejected",
        reason: check.reason,
      });
      continue;
    }
    valid.push(raw as PosEventEnvelope);
  }

  for (const envelope of sortEventsForReplay(valid)) {
    const ack = await ingestOne(admin, device, envelope);
    // null = "wait": the event's earlier copy is still mid-processing on
    // another invocation. No ack ⇒ the device keeps the row queued and
    // retries next flush (applyAcks leaves un-acked rows in `remaining`).
    if (ack) acks.push(ack);
  }

  // Best-effort sync stamp.
  await admin
    .from("pos_devices")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("id", device.id)
    .then(() => {}, () => {});

  return { ok: true, acks };
}

/** Load the ledger row a retried clientUuid points at, tolerating pre-0128
 * databases (recovery_attempts column missing ⇒ retry the select without it,
 * defaulting attempts to 0 — recovery still works, only the cap is unenforced
 * until the owner runs the migration). */
async function loadLedgerRetryRow(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  clientUuid: string,
): Promise<LedgerRetryRow | null> {
  const { data, error } = await admin
    .from("pos_sale_events")
    .select("id, status, order_id, exception_reason, received_at, recovery_attempts")
    .eq("client_uuid", clientUuid)
    .maybeSingle<LedgerRetryRow>();
  if (!error && data) return { ...data, recovery_attempts: data.recovery_attempts ?? 0 };
  if (error && (error.code === "42703" || /recovery_attempts/i.test(error.message ?? ""))) {
    const { data: legacy } = await admin
      .from("pos_sale_events")
      .select("id, status, order_id, exception_reason, received_at")
      .eq("client_uuid", clientUuid)
      .maybeSingle<Omit<LedgerRetryRow, "recovery_attempts">>();
    return legacy ? { ...legacy, recovery_attempts: 0 } : null;
  }
  return null;
}

/** Best-effort attempt-counter bump; pre-0128 databases no-op silently. */
async function bumpRecoveryAttempts(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  ledgerId: string,
  current: number,
): Promise<void> {
  await admin
    .from("pos_sale_events")
    .update({ recovery_attempts: current + 1 })
    .eq("id", ledgerId)
    .then(() => {}, () => {});
}

async function ingestOne(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  device: PosDevice,
  envelope: PosEventEnvelope,
): Promise<PosSyncAck | null> {
  // ── 1. Insert-once into the ledger (client_uuid UNIQUE = idempotency) ──
  const { data: inserted, error: insertError } = await admin
    .from("pos_sale_events")
    .insert({
      client_uuid: envelope.clientUuid,
      device_id: envelope.deviceId,
      register_id: envelope.registerId,
      employee_id: envelope.employeeId,
      sequence: envelope.sequence,
      occurred_at: envelope.occurredAt,
      event_type: envelope.eventType,
      payload: envelope.payload,
    })
    .select("id, status, order_id, exception_reason")
    .maybeSingle<LedgerRow>();

  if (insertError) {
    // Unique violation ⇒ this exact event was accepted before: return its
    // recorded outcome so a retried flush converges without double-posting.
    if (insertError.code === "23505") {
      const existing = await loadLedgerRetryRow(admin, envelope.clientUuid);
      if (existing) {
        if (existing.status === "exception") {
          return {
            clientUuid: envelope.clientUuid,
            status: "exception",
            reason: existing.exception_reason ?? undefined,
            orderId: existing.order_id ?? undefined,
          };
        }
        if (existing.status === "processed") {
          return {
            clientUuid: envelope.clientUuid,
            status: "duplicate",
            orderId: existing.order_id ?? undefined,
          };
        }
        // GW-023 — the row is still `pending`: a previous invocation died
        // mid-processing. This used to be acked "duplicate" (durable!), so
        // the register deleted its ONLY copy of an unfinished sale. Now:
        //   wait      → return NO ack (the device keeps the row queued and
        //               simply retries next flush — applyAcks semantics),
        //   escalate  → manager exception (order already exists / attempts
        //               exhausted — never a blind re-run, never silent),
        //   reprocess → re-run the chain on the EXISTING ledger row.
        const decision = classifyPendingRetry({
          receivedAtIso: existing.received_at,
          nowMs: Date.now(),
          staleAfterMs: DUPLICATE_RETRY_STALE_MS,
          recoveryAttempts: existing.recovery_attempts,
          orderId: existing.order_id,
        });
        if (decision.action === "wait") return null;
        if (decision.action === "escalate") {
          return markException(admin, existing.id, envelope.clientUuid, decision.reason);
        }
        await bumpRecoveryAttempts(admin, existing.id, existing.recovery_attempts);
        await recordAudit({
          actorId: null,
          actorEmail: `pos-device:${device.id}`,
          action: "register.sync_recovery",
          entityType: "register",
          entityId: envelope.registerId,
          after: {
            clientUuid: envelope.clientUuid,
            eventType: envelope.eventType,
            trigger: "device_retry",
            attempt: existing.recovery_attempts + 1,
            receivedAt: existing.received_at,
          },
        });
        return processEnvelope(admin, device, envelope, existing.id);
      }
    }
    if (isMissingSchemaError(insertError)) {
      return { clientUuid: envelope.clientUuid, status: "rejected", reason: MIGRATION_HINT };
    }
    // A medical_card_capture rejected by the 0120 CHECK constraint means
    // migration 0121 hasn't been applied yet — say so precisely.
    if (insertError.code === "23514" && envelope.eventType === "medical_card_capture") {
      return {
        clientUuid: envelope.clientUuid,
        status: "rejected",
        reason:
          "Medical card-capture events are not accepted yet — apply supabase/migrations/0121_pos_medical.sql first.",
      };
    }
    if (insertError.code === "23514" && envelope.eventType === "offline_auth") {
      return {
        clientUuid: envelope.clientUuid,
        status: "rejected",
        reason: "Offline PIN audit events are not accepted yet — apply supabase/migrations/0339_pos_offline_auth.sql first.",
      };
    }
    if (insertError.code === "23514" && envelope.eventType === "till_action") {
      return {
        clientUuid: envelope.clientUuid,
        status: "rejected",
        reason: "Offline drawer actions are not accepted yet — apply supabase/migrations/0340_pos_offline_till.sql first.",
      };
    }
    if (insertError.code === "23514" && envelope.eventType === "reversal") {
      return {
        clientUuid: envelope.clientUuid,
        status: "rejected",
        reason: "Offline voids and returns are not accepted yet — apply supabase/migrations/0341_pos_offline_reversal.sql first.",
      };
    }
    if (insertError.code === "23514" && envelope.eventType === "cart_adjustment") {
      return {
        clientUuid: envelope.clientUuid,
        status: "rejected",
        reason: "Cart adjustments are not accepted yet — apply supabase/migrations/0301_pos_cart_adjustments.sql first.",
      };
    }
    // FK violations (unknown employee/register) are rejections — the event
    // never became a ledger fact, the device keeps it visible.
    return { clientUuid: envelope.clientUuid, status: "rejected", reason: insertError.message };
  }
  if (!inserted) {
    return { clientUuid: envelope.clientUuid, status: "rejected", reason: "Ledger insert returned no row." };
  }

  return processEnvelope(admin, device, envelope, inserted.id);
}

/**
 * The drift check + per-type processing chain, shared by the fresh-insert
 * path, the duplicate-retry recovery path, and the sweeper (GW-023). Always
 * runs against an EXISTING ledger row and always ends in a durable outcome
 * (processed / exception) unless the invocation itself dies — in which case
 * the recovery paths pick the row up again.
 */
async function processEnvelope(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  device: PosDevice,
  envelope: PosEventEnvelope,
  ledgerId: string,
  replay: ReplayOptions = {},
): Promise<PosSyncAck> {
  // AN-3(d): device clock drift.
  // A FUTURE occurredAt (beyond tolerance) poisons the sales-hours gate and
  // the business-day ledger, so the event is preserved as an EXCEPTION for
  // manager review instead of being processed as if the clock were right.
  // Lateness is never drift — offline queues legitimately flush days later.
  const drift = checkClockDrift(envelope.occurredAt, Date.now());
  if (drift.drifted) {
    return await markException(admin, ledgerId, envelope.clientUuid, drift.reason);
  }

  // Process by type.
  try {
    switch (envelope.eventType) {
      case "sale":
        return await processSale(admin, device, envelope, ledgerId, replay);
      case "punch":
        return await processPunch(admin, envelope, ledgerId);
      case "no_sale":
        return await processNoSale(admin, envelope, ledgerId);
      case "manual_id_verification":
        return await processManualId(admin, envelope, ledgerId);
      case "medical_card_capture":
        return await processCardCapture(admin, envelope, ledgerId);
      case "cart_adjustment":
        return await processCartAdjustment(admin, envelope, ledgerId);
      case "offline_auth":
        return await processOfflineAuth(admin, envelope, ledgerId);
      case "till_action": {
        // D170 O1 — a drawer action done offline (offline-till-store).
        const outcome = await applyOfflineTill(admin, envelope);
        if (!outcome.ok) return await markException(admin, ledgerId, envelope.clientUuid, outcome.reason);
        await markProcessed(admin, ledgerId);
        return { clientUuid: envelope.clientUuid, status: "processed" };
      }
      case "reversal": {
        // D170 O2/O3 — a void or return done offline (offline-reversal-store).
        const outcome = await applyOfflineReversal(admin, envelope);
        if (!outcome.ok) return await markException(admin, ledgerId, envelope.clientUuid, outcome.reason);
        await markProcessed(admin, ledgerId);
        return { clientUuid: envelope.clientUuid, status: "processed" };
      }
      default:
        return await markException(admin, ledgerId, envelope.clientUuid, "Unknown event type.");
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unexpected processing error.";
    return await markException(admin, ledgerId, envelope.clientUuid, reason);
  }
}

// ---------------------------------------------------------------------------
// Outcome helpers
// ---------------------------------------------------------------------------

async function markProcessed(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  ledgerId: string,
  patch: { order_id?: string } = {},
): Promise<void> {
  await admin
    .from("pos_sale_events")
    .update({ status: "processed", processed_at: new Date().toISOString(), ...patch })
    .eq("id", ledgerId);
}

/**
 * GW-075: a sale the customer already paid for is not in the books while it
 * is parked, so the owner hears about it straight away, once per sale.
 * Best-effort: a failed alert never changes what happened to the sale.
 */
async function alertParkedPaidSale(admin: ReturnType<typeof createSupabaseAdminClient>, ledgerId: string, clientUuid: string, reason: string): Promise<void> {
  try {
    const { data, error } = await admin.from("pos_sale_events").select("event_type").eq("id", ledgerId).maybeSingle();
    if (error || (data as { event_type?: string } | null)?.event_type !== "sale") return;
    await alertOwnerOnce(
      admin,
      `pos-parked:${clientUuid}`,
      "A paid register sale did not finish",
      `A sale rung on a register is waiting on the Exceptions page and is not in your sales, taxes or books yet. Why: ${reason}`,
      `${publicSiteOrigin(process.env)}/admin/registers/exceptions`,
      "Open the Exceptions page",
    );
  } catch {
    /* the parked sale still shows on the Exceptions page */
  }
}

async function markException(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  ledgerId: string,
  clientUuid: string,
  reason: string,
  patch: { order_id?: string } = {},
): Promise<PosSyncAck> {
  await admin
    .from("pos_sale_events")
    .update({ status: "exception", exception_reason: reason.slice(0, 1000), ...patch })
    .eq("id", ledgerId);
  await alertParkedPaidSale(admin, ledgerId, clientUuid, reason);
  return { clientUuid, status: "exception", reason, ...(patch.order_id ? { orderId: patch.order_id } : {}) };
}

// ---------------------------------------------------------------------------
// sale — materialize an order + re-run the shared completion gate (B1)
// ---------------------------------------------------------------------------

/**
 * D178 — how a sale is being (re)processed. Empty for a normal sync.
 * `acceptAsRung` is set ONLY by the owner's "Record as rung" button: the
 * receipt is the truth for a special-discount rate that changed after the
 * register applied it. Legal gates are never relaxed by any option.
 */
export type ReplayOptions = {
  acceptAsRung?: boolean;
  /** Who pressed the button / which job retried (audit + order trail). */
  actorLabel?: string;
};

async function processSale(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  device: PosDevice,
  envelope: PosEventEnvelope,
  ledgerId: string,
  replay: ReplayOptions = {},
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<PosSalePayload>;
  const check = validateSalePayload(payload, {
    approverIsOwner: await isOwnerEmployeeId(payload.specialDiscount?.approvedByEmployeeId ?? null),
  });
  if (!check.ok) {
    return markException(admin, ledgerId, envelope.clientUuid, `Invalid sale payload: ${check.errors.join(" ")}`);
  }
  const sale = payload as PosSalePayload;

  // Register round S4 — two-person discount adjust: the approver can NEVER be
  // the cashier ringing the sale (owner: "If employee a wants to override on
  // their register, the pin used needs to be employee b").
  // Owner master PIN: the owner may approve his own discount adjust.
  const sellerIsOwner = await isOwnerEmployeeId(envelope.employeeId);
  for (const l of sale.lines) {
    if (l.override?.kind === "discount_adjust" && l.override.approvedByEmployeeId === envelope.employeeId && !sellerIsOwner) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        "Discount adjust refused: approved by the same employee who rang the sale (a second employee is required).",
      );
    }
  }

  // AN-3(c) — the drawer session must be REAL: it must exist, belong to the
  // register this device is bound to, and its open interval must contain the
  // sale's occurredAt (a late offline flush is fine; a sale claiming to
  // predate the open or postdate the close is not). Today only the UUID
  // shape was checked — a fabricated or foreign session id would have joined
  // the day's cash story unchallenged.
  {
    const { data: sessionRow, error: sessionError } = await admin
      .from("drawer_sessions")
      .select("id, register_id, opened_at, closed_at")
      .eq("id", sale.drawerSessionId)
      .maybeSingle<DrawerSessionForSale>();
    if (sessionError) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `Drawer session lookup failed: ${sessionError.message}.`,
      );
    }
    const sessionCheck = checkDrawerSessionForSale(sessionRow, envelope.registerId, envelope.occurredAt);
    if (!sessionCheck.ok) {
      return markException(admin, ledgerId, envelope.clientUuid, sessionCheck.reason);
    }
  }

  // Manual ID verifies must reference an ALREADY-SYNCED audit event from the
  // same device (the queue is flushed in order, so it precedes the sale).
  if (sale.idVerification.method === "manual") {
    const { data: audit } = await admin
      .from("pos_sale_events")
      .select("id, status")
      .eq("client_uuid", sale.idVerification.manualEventUuid!)
      .eq("event_type", "manual_id_verification")
      .maybeSingle<{ id: string; status: string }>();
    if (!audit) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        "Sale references a manual ID verification event that has not been synced — flush order violated or the audit event was rejected.",
      );
    }
    // AN-3(b): the verification must have PASSED ingest. An excepted
    // verification (age/expiry math failed at sync) grants nothing — the
    // sale that leaned on it needs the same manager review.
    if (audit.status !== "processed") {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        "Sale references a manual ID verification event that FAILED server-side re-checks (see its exception). The sale cannot rely on it.",
      );
    }
  }

  // POS B8 — medical sale: resolve the captured card BEFORE materializing the
  // order, so a bad card never creates an order at all. Three checks:
  //  1. the medical_card_capture audit event was synced first (flush order),
  //  2. the UPID resolves to an ACTIVE back-office authorization row (the
  //     durable card the gate re-validates — DOH 608-048 intake enforced),
  //  3. that row is VALID today (authorizationValidityAt — same source of
  //     truth as the completion gate; catches revocations since the download).
  // The resolved row is attached to the order AFTER insert and BEFORE the
  // gate, so the gate's medCtx / medical limits / WAC 090(2) ledger all fire.
  let medicalAuth: { id: string; customer_id: string } | null = null;
  if (sale.medical) {
    const { data: cardEvent } = await admin
      .from("pos_sale_events")
      .select("id")
      .eq("client_uuid", sale.medical.cardEventUuid)
      .eq("event_type", "medical_card_capture")
      .maybeSingle<{ id: string }>();
    if (!cardEvent) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        "Medical sale references a card-capture event that has not been synced — flush order violated or the capture event was rejected.",
      );
    }
    const auth = await findAuthorizationByUpid(sale.medical.card.upid);
    if (!auth) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `Medical sale: no ACTIVE recognition card with UPID "${sale.medical.card.upid}" exists in the back office. Intake the patient's card (Admin → Medical) before ringing medical sales, then resolve this exception.`,
      );
    }
    const validity = authorizationValidityAt(toRecognitionCard(auth), new Date());
    if (!validity.valid) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `Medical sale: the recognition card for UPID "${sale.medical.card.upid}" is not valid: ${validity.reason ?? "unknown reason"}. Fix the card on the patient's profile, then resolve this exception.`,
      );
    }
    medicalAuth = { id: auth.id, customer_id: auth.customer_id };
    // Phase 0.1 (F-01-14) — tax may only come off when the STORE is really
    // endorsed. A device in medical TEST MODE simulates the endorsement; if its
    // sale removed tax while the durable setting says "not endorsed", the
    // completion gate would write no WAC 314-55-090(2) record and the store
    // would under-collect. Refuse it as an exception for a manager to resolve.
    if (sale.medical.medicalSavingsMinor > 0) {
      const medSettings = await getMedTaxSettings();
      if (!medSettings.medicallyEndorsed) {
        return markException(
          admin,
          ledgerId,
          envelope.clientUuid,
          `Medical sale removed ${sale.medical.medicalSavingsMinor} cents of tax, but the store is not medically endorsed (medical test mode was probably on). Refused: tax cannot be exempted without the endorsement and the WAC 314-55-090(2) record. Turn test mode off and ring the sale again at full tax.`,
        );
      }
    }
  }

  // POS B14 — loyalty member attach: the customerId came from the server's
  // own /api/pos/member lookup, so it MUST resolve. A dangling id is an
  // exception (customer deleted/merged since the attach), never a silent
  // recreational-anonymous completion — that would quietly lose the
  // customer's points. When the sale is ALSO medical, the recognition card's
  // customer is authoritative; a mismatch is an exception because points
  // would otherwise land on the wrong person.
  // GW-075: the customer has paid and left. A points problem is written on the
  // sale and the owner is told; it never stops the sale from being recorded.
  const paidProblems: string[] = [];
  let loyaltyCustomerId: string | null = null;
  if (sale.loyalty) {
    const { data: customer } = await admin
      .from("customers")
      .select("id")
      .eq("id", sale.loyalty.customerId)
      .maybeSingle<{ id: string }>();
    const otherPerson = Boolean(customer && medicalAuth && medicalAuth.customer_id !== customer.id);
    if (!customer) {
      paidProblems.push(`The member "${sale.loyalty.memberLabel}" was deleted or merged after the register attached them, so this sale earned no points.`);
    } else if (otherPerson) {
      paidProblems.push(`The member "${sale.loyalty.memberLabel}" is not the person on the recognition card, so no points were given to them.`);
    }
    if (customer && !otherPerson) loyaltyCustomerId = customer.id;
  }

  // Task AM-B — loyalty redemption applied at the register: resolve the
  // redemption row BEFORE materializing the order, so a bad code never
  // creates an order at all. The row must exist, match the code the device
  // saw, still be 'issued' (the atomic claim happens after the order
  // exists), and be worth at least what the device applied. The reduced
  // prices already live in the lines (validateSalePayload proved the
  // per-line reductions sum to appliedMinor).
  let redemptionRow: { id: string; code: string; account_id: string; value_minor: number } | null = null;
  if (sale.loyaltyRedemption) {
    const off = `$${(sale.loyaltyRedemption.appliedMinor / 100).toFixed(2)}`;
    let problem: string | null = null;
    // D170 O15b — a reward the register minted OFFLINE from its saved member
    // book has no row yet: issue it now with the device's exact id + code,
    // but ONLY if the member's LIVE balance still covers it (the same rule
    // as an online redemption). Then the normal checks below run unchanged.
    if (sale.loyaltyRedemption.offlineIssued && loyaltyCustomerId) {
      const minted = await issueOfflineRedemption({
        redemptionId: sale.loyaltyRedemption.redemptionId,
        code: sale.loyaltyRedemption.code,
        customerId: loyaltyCustomerId,
        points: sale.loyaltyRedemption.offlineIssued.rewardPoints,
        actorId: null,
      });
      if (!minted.ok) problem = `Offline reward ${sale.loyaltyRedemption.code} could not be taken from the member's points: ${minted.error}`;
    }
    const { data: row } = await admin
      .from("loyalty_redemptions")
      .select("id, code, status, value_minor, account_id, points")
      .eq("id", sale.loyaltyRedemption.redemptionId)
      .maybeSingle<{ id: string; code: string; status: string; value_minor: number; account_id: string; points: number }>();
    if (problem === null) {
      if (!row) problem = `Loyalty code ${sale.loyaltyRedemption.code} does not exist.`;
      else if (row.code !== sale.loyaltyRedemption.code) problem = `Loyalty code mismatch: the register saw ${sale.loyaltyRedemption.code}, the record holds ${row.code}.`;
      else if (row.status !== "issued") problem = `Loyalty code ${row.code} is ${row.status}: it was used, cancelled or expired after the register applied it.`;
    }
    if (problem === null && row) {
      // D137: a reward row (150 / 300 pts) is a PERCENT, so the ceiling is the
      // percent of the regular prices; the old fixed-value check stays only for
      // a code from the retired $0.10-per-point program.
      const rowReward = redemptionReward({ points: row.points });
      const ceiling = rowReward ? maxRewardOffMinor(sale.lines, rowReward) : row.value_minor;
      if (sale.loyaltyRedemption.appliedMinor > ceiling) problem = `Loyalty code ${row.code}${rowReward ? ` (${rewardShortLabel(rowReward)})` : ""} allows at most $${(ceiling / 100).toFixed(2)} off this sale.`;
      else redemptionRow = { id: row.id, code: row.code, account_id: row.account_id, value_minor: row.value_minor };
    }
    if (problem) paidProblems.push(`${problem} The customer already got ${off} off, so the sale is recorded at what they paid and no points were taken.`);
  }

  // SLICE 28 — special discount (employee/industry/veteran) applied at the
  // register: re-run EVERY rule server-side before materializing the order,
  // so a stale cached bundle, a tampered payload, or a rate the owner changed
  // mid-flight can never make an off-book discount stick.
  //  1. no stacking — a special discount and a loyalty redemption share the
  //     "reduce the unit price" lane; the register enforces it, so both at
  //     once means corruption;
  //  2. the program must be ENABLED right now and the applied rate must be
  //     the owner's CURRENT saved rate (basis points, exact match);
  //  3. per line, the reduction can never exceed the program's cut of the
  //     pre-discount price (floors only ever make it smaller);
  //  4. the program's people-rules re-run with the ENVELOPE's cashier +
  //     register (employee program: buyer + a DIFFERENT approver, and never
  //     on the register the buyer is logged into; industry: company name;
  //     veteran: military-ID confirmation);
  //  5. employee program: the buyer and the approver must BOTH resolve to
  //     ACTIVE employees (the PIN was verified online by /api/pos/witness
  //     moments before enqueue — this catches deactivations since).
  if (sale.specialDiscount) {
    const sd = sale.specialDiscount;
    if (sale.loyaltyRedemption) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        "A sale cannot carry BOTH a loyalty redemption and a special discount — re-ring with one or the other, then resolve this exception.",
      );
    }
    const settings = await getSpecialDiscountSettings();
    const program = settings.find((s) => s.kind === sd.kind);
    if (!program || !program.enabled) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `The ${sd.kind} discount program is turned OFF — the register applied it from a stale menu. Refresh the register's menu, re-ring the sale, then resolve this exception.`,
      );
    }
    // D178 — the receipt is the truth. A LOWER applied rate (the customer
    // got less off than allowed) is recorded as rung with an audit flag; a
    // HIGHER one only when the owner presses "Record as rung".
    const rate = specialRateVerdict(sd.percentBps, program.percentBps, replay.acceptAsRung === true);
    if (rate.kind === "refuse") {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `The ${sd.kind} discount rate changed (register applied ${sd.percentBps} bps; the saved rate is ${program.percentBps} bps). The register gave MORE off than today's setting allows, so only the owner can record it as rung (Exceptions → Record as rung).`,
      );
    }
    if (rate.kind === "as_rung") {
      await recordAudit({
        actorId: null,
        actorEmail: `pos-device:${device.id}`,
        action: "register.special_rate_as_rung",
        entityType: "register",
        entityId: envelope.registerId,
        after: {
          clientUuid: envelope.clientUuid,
          kind: sd.kind,
          appliedBps: rate.appliedBps,
          savedBps: rate.savedBps,
          why: rate.why,
          by: replay.actorLabel ?? "sync",
        },
      });
    }
    for (const [i, l] of sale.lines.entries()) {
      if (!l.specialDiscountMinor) continue;
      const preDiscountUnit = l.unitPriceMinor + l.specialDiscountMinor;
      const maxCut = applySpecialDiscount(preDiscountUnit, sd.percentBps).discountMinor;
      // No stacking: the charged price may never sit below the program's
      // percent off the REGULAR price (best deal wins, never compounded).
      if (l.unitPriceMinor < specialNoStackFloor(l.regularPriceMinor, sd.percentBps)) {
        return markException(
          admin,
          ledgerId,
          envelope.clientUuid,
          `Line ${i + 1} ("${l.productName}") stacked the ${sd.kind} discount on top of another deal (charged ${l.unitPriceMinor}¢, the best single deal is ${specialNoStackFloor(l.regularPriceMinor, sd.percentBps)}¢) — refused.`,
        );
      }
      if (l.specialDiscountMinor > maxCut) {
        return markException(
          admin,
          ledgerId,
          envelope.clientUuid,
          `Line ${i + 1} ("${l.productName}") took ${l.specialDiscountMinor}¢ per unit off, more than the ${sd.kind} program's ${sd.percentBps} bps allows (${maxCut}¢) — refused.`,
        );
      }
    }
    const ruleError = checkSpecialDiscountAtRegister({
      kind: sd.kind,
      cashierEmployeeId: envelope.employeeId,
      registerId: envelope.registerId,
      beneficiaryEmployeeId: sd.beneficiaryEmployeeId ?? null,
      approvedByEmployeeId: sd.approvedByEmployeeId ?? null,
      companyName: sd.companyName ?? null,
      militaryIdChecked: sd.militaryIdChecked,
      customerId: sd.customerId ?? null,
      // Owner master PIN: verified on the server, never trusted from the iPad.
      approverIsOwner: await isOwnerEmployeeId(sd.approvedByEmployeeId ?? null),
    });
    if (ruleError) {
      return markException(admin, ledgerId, envelope.clientUuid, `Special discount refused: ${ruleError}`);
    }
    if (sd.kind === "friends_family") {
      // The sponsor must still be an ACTIVE employee, and the guest's
      // rolling-30-day cap (owner setting) is re-counted from the ledger.
      const { data: sp } = await admin
        .from("employees")
        .select("id, active")
        .eq("id", sd.approvedByEmployeeId!)
        .maybeSingle<{ id: string; active: boolean }>();
      if (!sp || !sp.active) {
        return markException(
          admin,
          ledgerId,
          envelope.clientUuid,
          `Friends & family: the sponsoring employee (${sd.approvedByEmployeeId}) is not an active employee — refused.`,
        );
      }
      const used = await countFriendsFamilyUses(sd.customerId!, {
        at: new Date(envelope.occurredAt),
        excludeClientUuid: envelope.clientUuid,
      });
      if (used != null && friendsFamilyCapReached(used, program.usesPer30dCap)) {
        return markException(
          admin,
          ledgerId,
          envelope.clientUuid,
          `Friends & family: this guest already used ${used} of ${program.usesPer30dCap} allowed in the last 30 days — refused. Re-ring at regular price (or raise the cap in Settings → Special discounts), then resolve this exception.`,
        );
      }
    }
    if (sd.kind === "employee") {
      const ids = [sd.beneficiaryEmployeeId!, sd.approvedByEmployeeId!];
      const { data: empRows, error: empError } = await admin
        .from("employees")
        .select("id, active")
        .in("id", ids);
      if (empError) {
        return markException(
          admin,
          ledgerId,
          envelope.clientUuid,
          `Employee discount: staff lookup failed (${empError.message}).`,
        );
      }
      for (const [label, id] of [
        ["buying employee", sd.beneficiaryEmployeeId!],
        ["approving employee", sd.approvedByEmployeeId!],
      ] as const) {
        const row = (empRows ?? []).find((r) => r.id === id);
        if (!row || !row.active) {
          return markException(
            admin,
            ledgerId,
            envelope.clientUuid,
            `Employee discount: the ${label} (${id}) is not an active employee — refused.`,
          );
        }
      }
    }
  }
  // Register S5 — refuse a pay-later sale when the loan ledger (0302) is
  // missing, so product can never leave the store untracked.
  if (sale.paymentMethod === "employee_tab") {
    const { error: loanTableError } = await admin.from("employee_product_loans").select("id").limit(1);
    if (loanTableError) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `Employee tab refused: the loan ledger is unavailable (${loanTableError.message}). Apply migration 0302, then resolve this exception.`,
      );
    }
  }

  // Employee name for the customer-facing snapshot (orders require a name).
  const { data: emp } = await admin
    .from("employees")
    .select("full_name")
    .eq("id", envelope.employeeId)
    .maybeSingle<{ full_name: string }>();
  const employeeName = emp?.full_name ?? "Register";

  // Materialize the order (walk-in snapshot; money in minor units).
  // GW-023: pos_client_uuid (migration 0128) is the DB-enforced guarantee
  // that ONE register event can never materialize TWO orders — a recovery
  // re-run racing a not-quite-dead original, or a crash that left the ledger
  // row unstamped, hits the unique index instead of double-selling. Pre-0128
  // databases retry without the column (same behavior as before this fix).
  const orderInsertRow = (withClientUuid: boolean, withOptional: boolean) => ({
    status: "ready", // in-store sale: picked, bagged, paid — gate decides "completed"
    // D226: a register sale says so. Without this every walk-in sale took the
    // column default 'greenway' and the Online Orders board listed it as a
    // website order (1,376 of 1,388 rows in Nov 2026). 'register' has been an
    // allowed origin since 0226 (orders_origin_check) and order-origin-core
    // already treats it as "not announced, not a pickup, not a marketplace".
    // Sent on the retry too: it is not one of the optional columns.
    origin: "register",
    customer_first_name: "Walk-in",
    customer_last_name: null,
    subtotal_minor_units: sale.subtotalMinor,
    estimated_tax_minor_units: sale.taxMinor,
    savings_minor_units: Math.max(
      0,
      sale.lines.reduce((s, l) => s + (l.regularPriceMinor - l.unitPriceMinor) * l.quantity, 0),
    ),
    total_minor_units: sale.totalMinor,
    item_count: sale.lines.reduce((s, l) => s + l.quantity, 0),
    staff_note: `POS sale — ${device.name} — rung by ${employeeName}. Event ${envelope.clientUuid}.`,
    // SLICE 23 — snapshot the fun name the receipt actually printed.
    //
    // Owner: "as for the fun receipt overlay for printed receipts, I think we
    // should draw from the same pool."
    //
    // Walk-in and website sales converge on THIS table, so orders.display_name
    // (0147: nullable, NON-unique, names recycle) is the one home for the
    // name in both channels. Snapshotting it here is what lets a reprint show
    // the SAME name the customer was handed rather than drawing a fresh one
    // and contradicting the slip in their hand.
    //
    // Spread in ONLY when the sale actually carries one, so an offline sale,
    // an empty pool, or a pre-Slice-23 queued sale produces a payload row that
    // is byte-identical to what it was before this slice — and prints the real
    // receipt number, which is the owner's stated fallback.
    // `withOptional` gates it for the SAME reason `withClientUuid` gates
    // pos_client_uuid: the retry below must be able to shed every column a
    // not-yet-migrated database might not have. Shedding it costs only the
    // reprint's memory of the name (the printed slip already has it), whereas
    // failing the insert would cost the SALE.
    ...(withOptional && typeof sale.displayName === "string" && sale.displayName.trim() !== ""
      ? { display_name: sale.displayName.trim() }
      : {}),
    ...(withClientUuid ? { pos_client_uuid: envelope.clientUuid } : {}),
  });
  let { data: order, error: orderError } = await admin
    .from("orders")
    .insert(orderInsertRow(true, true))
    .select("id, order_number")
    .single<{ id: string; order_number: string }>();
  if (
    orderError &&
    (orderError.code === "PGRST204" ||
      orderError.code === "42703" ||
      /pos_client_uuid/i.test(orderError.message ?? "") ||
      /display_name/i.test(orderError.message ?? "")) &&
    orderError.code !== "23505"
  ) {
    // A column this row referenced does not exist on this database: migration
    // 0128 (pos_client_uuid) or 0147 (display_name) has not been applied. Both
    // are OPTIONAL enrichments — one is a duplicate guard, the other is a
    // cosmetic name — so the retry sheds both and materializes the order
    // anyway. A missing migration must never cost a customer their sale.
    ({ data: order, error: orderError } = await admin
      .from("orders")
      .insert(orderInsertRow(false, false))
      .select("id, order_number")
      .single<{ id: string; order_number: string }>());
  }
  if (orderError?.code === "23505" && /pos_client_uuid/i.test(orderError.message ?? "")) {
    // An order for this exact register event ALREADY exists (a previous
    // attempt crashed after materializing it). Never build a second one —
    // stamp the ledger row with the existing order and hand it to a manager.
    const { data: existingOrder } = await admin
      .from("orders")
      .select("id, order_number")
      .eq("pos_client_uuid", envelope.clientUuid)
      .maybeSingle<{ id: string; order_number: string }>();
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      buildOrderExistsReason(existingOrder?.id ?? envelope.clientUuid, existingOrder?.order_number ?? null),
      existingOrder ? { order_id: existingOrder.id } : {},
    );
  }
  if (orderError || !order) {
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      `Order insert failed: ${orderError?.message ?? "no row returned"}.`,
    );
  }

  // GW-023: stamp the ledger row with the order IMMEDIATELY, not only at the
  // end. If the function dies anywhere in the rest of this chain, the
  // breadcrumb makes the recovery classifier escalate ("order exists — human
  // eyes") instead of ever re-running over a half-built order. Best-effort:
  // a failed stamp just means the 0128 unique index is the (absolute) net.
  await admin
    .from("pos_sale_events")
    .update({ order_id: order.id })
    .eq("id", ledgerId)
    .then(() => {}, () => {});

  const buildLineRows = (withUnitGrams: boolean) =>
    sale.lines.map((l) => ({
      order_id: order.id,
      product_id: l.productId || null,
      // POS B20: exact variant identity from the register (null on pre-B20
      // queued sales) — powers the B19 exact-variant decrement and gives the
      // CCRS Sale.csv resolver its most precise input.
      variant_id: l.variantId?.trim() || null,
      product_name: l.productName,
      brand: null,
      variant_label: null,
      category: l.category,
      quantity: l.quantity,
      price_minor_units: l.unitPriceMinor,
      regular_price_minor_units: l.regularPriceMinor,
      // Task AM-B — per-UNIT loyalty reduction snapshot (migration 0116).
      // D178: EVERY row carries the SAME keys. PostgREST bulk-inserts with
      // the union of all rows' keys and sends NULL for a key a row lacks, so
      // spreading this column only onto the discounted lines nulled it on
      // the others and the NOT NULL column refused the whole sale (the stuck
      // $40.90 loyalty sale of 2026-11-03). See uniformLineKeys().
      loyalty_discount_minor_units: lineLoyaltyMinor(redemptionRow !== null, l.loyaltyDiscountMinor),
      // AN-1 — per-UNIT grams snapshot (migration 0122). The completion gate
      // prefers this over the category default; null = unknown weight.
      ...(withUnitGrams ? { unit_grams: lineUnitGrams(l.unitGrams) } : {}),
    }));
  let { error: linesError } = await admin.from("order_lines").insert(buildLineRows(true));
  if (
    linesError &&
    (linesError.code === "PGRST204" ||
      linesError.code === "42703" ||
      /unit_grams/i.test(linesError.message ?? ""))
  ) {
    // Migration 0122 not applied yet — retry without the weight snapshot
    // (the gate falls back to category defaults, exactly the pre-AN-1 math).
    ({ error: linesError } = await admin.from("order_lines").insert(buildLineRows(false)));
  }
  if (linesError) {
    await admin.from("orders").delete().eq("id", order.id); // never strand a header
    return markException(admin, ledgerId, envelope.clientUuid, `Order lines insert failed: ${linesError.message}.`);
  }

  await admin.from("order_events").insert({
    order_id: order.id,
    event_type: "placed",
    to_status: "ready",
    actor_label: `POS · ${employeeName}`,
    note: `Register sale synced from ${device.name} (event ${envelope.clientUuid}). Payment: ${sale.paymentMethod}.${sale.medical ? " MEDICAL sale (recognition card attached)." : ""}`,
  });

  // POS B24 — audit every manager price override that rode this sale. The
  // approver's PIN was verified by /api/pos/approve moments before enqueue;
  // validateSalePayload already enforced the block's shape (markdown-only,
  // reason, approver employees.id). One audit row per overridden line keeps
  // the trail queryable by manager, product, and order.
  for (const l of sale.lines) {
    if (!l.override) continue;
    await recordAudit({
      actorId: null,
      actorEmail: `pos-device:${device.id}`,
      action: l.override.kind === "discount_adjust" ? "register.discount_adjust" : "register.price_override",
      entityType: "order",
      entityId: order.id,
      after: {
        productId: l.productId,
        productName: l.productName,
        variantId: l.variantId ?? null,
        quantity: l.quantity,
        originalUnitPriceMinor: l.override.originalUnitPriceMinor,
        overriddenUnitPriceMinor: l.unitPriceMinor,
        reason: l.override.reason,
        approvedByEmployeeId: l.override.approvedByEmployeeId,
        kind: l.override.kind ?? "price_override",
        soldByEmployeeId: envelope.employeeId,
        clientUuid: envelope.clientUuid,
        occurredAt: envelope.occurredAt,
      },
    });
  }

  // POS B8 — attach the resolved recognition card BEFORE the gate runs, so
  // the gate re-validates the card, evaluates the 3× MEDICAL limits (WAC
  // 314-55-095(2)(d)), and writes the WAC 314-55-090(2) exempt-sale ledger
  // rows from the repriced lines. Attach failure is an exception, never a
  // silent recreational completion — that would misreport a medical sale.
  if (medicalAuth) {
    const attached = await attachCardToOrder(order.id, medicalAuth);
    if (!attached.ok) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `Medical sale: could not attach the recognition card to the order (${attached.error ?? "unknown error"}).`,
        { order_id: order.id },
      );
    }
  } else if (loyaltyCustomerId) {
    // POS B14 — link the member BEFORE the gate/completion so the EXISTING
    // completion accrual (setOrderStatus → accrueForOrder) earns the points.
    // Medical sales skip this branch: attachCardToOrder already wrote the
    // card holder's customer_id (verified same person above).
    const { error: linkError } = await admin
      .from("orders")
      .update({ customer_id: loyaltyCustomerId })
      .eq("id", order.id);
    if (linkError) {
      return markException(
        admin,
        ledgerId,
        envelope.clientUuid,
        `Loyalty sale: could not link the member to the order (${linkError.message}).`,
        { order_id: order.id },
      );
    }
  }

  // Task AM-B — ATOMIC CLAIM of the register-applied redemption, exactly the
  // back-office discipline (loyalty-sale-store): conditional on status still
  // being 'issued' so two syncs (or a register + the back office) presenting
  // the same code can't both win. Then the migration-0116 header columns —
  // the completion gate's checkLoyaltyCodeForCompletion re-verifies the row
  // is consumed by THIS order before the sale may complete.
  if (redemptionRow && sale.loyaltyRedemption) {
    const { data: claimed } = await admin
      .from("loyalty_redemptions")
      .update({ status: "redeemed", redeemed_at: new Date().toISOString(), redeemed_order_id: order.id })
      .eq("id", redemptionRow.id)
      .eq("status", "issued")
      .select("id");
    let points: string | null = null;
    if (!claimed || claimed.length === 0) {
      points = `Loyalty code ${redemptionRow.code} was used on another sale at the same moment, so it was not taken again.`;
    } else {
      const { error: loyaltyHeaderError } = await admin
        .from("orders")
        .update({
          loyalty_kind: "code",
          loyalty_redemption_id: redemptionRow.id,
          loyalty_code: redemptionRow.code,
          loyalty_discount_minor_units: sale.loyaltyRedemption.appliedMinor,
        })
        .eq("id", order.id);
      if (loyaltyHeaderError) {
        // Give the code back: never strand a used code on a sale that can't show it.
        await admin
          .from("loyalty_redemptions")
          .update({ status: "issued", redeemed_at: null, redeemed_order_id: null })
          .eq("id", redemptionRow.id)
          .eq("status", "redeemed")
          .eq("redeemed_order_id", order.id);
        points = `Loyalty code ${redemptionRow.code} could not be written on the order (${loyaltyHeaderError.message}).`;
      }
    }
    if (points) {
      paidProblems.push(`${points} The customer already got $${(sale.loyaltyRedemption.appliedMinor / 100).toFixed(2)} off, so the sale is recorded at what they paid.`);
      await admin.from("order_lines").update({ loyalty_discount_minor_units: 0 }).eq("order_id", order.id);
    } else {
      await admin.from("order_events").insert({
        order_id: order.id,
        event_type: "note",
        note: `Loyalty code ${redemptionRow.code} applied at the register ($${(sale.loyaltyRedemption.appliedMinor / 100).toFixed(2)} off).`,
        actor_label: `POS · ${employeeName}`,
      });
    }
  }

  // ── The compliance gate (B1): the IDENTICAL 8-step sequence the back
  //    office runs. POS sync NEVER carries an override — an over-limit sale
  //    that slipped through on-device lands in the exception queue.
  const refusal = await runCompletionGate({
    orderId: order.id,
    actorId: null,
    overridePermitted: false,
    overrideReason: null,
    // AN-3(a): grade the sales-hours gate on when the sale OCCURRED, not
    // when the queue flushed — a legal 11 PM sale syncing at 2 AM must pass;
    // an illegal 2 AM sale syncing at noon must be refused. The clock-drift
    // check upstream already excepted any future-stamped envelope, so this
    // instant cannot be gamed forward.
    hoursAt: envelope.occurredAt,
    // Fix Phase 1.6b (G-24, D36): the register asked the budtender to
    // acknowledge any expired (non-edible) item; the gate records it on the
    // order. GW-075: expired edibles, tinctures, capsules and RSO are kept off
    // the register menu; one already paid for is recorded and the owner is told.
    expiredWarningMode: "record",
    expiredWarningAcknowledged: sale.expiredWarningAck === true,
    onPaidProblem: (p) => paidProblems.push(p),
  });
  if (refusal) {
    await recordAudit({
      actorId: null,
      actorEmail: `pos-device:${device.id}`,
      action: "order.completion_blocked",
      entityType: "order",
      entityId: order.id,
      after: { reason: refusal, source: "pos_sync", clientUuid: envelope.clientUuid },
    });
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      `Completion gate refused the synced sale: ${refusal}`,
      { order_id: order.id },
    );
  }

  const completed = await setOrderStatus(order.id, "completed", {
    actorLabel: `POS · ${employeeName}`,
    note: replay.actorLabel
      ? `Completed via POS sync (${device.name}), replayed from Exceptions by ${replay.actorLabel}${replay.acceptAsRung ? " (recorded as rung)" : ""}.`
      : `Completed via POS sync (${device.name}).`,
    // D178 — filed under the day the money moved, not the day it synced.
    completedAtIso: replayCompletedAtIso(envelope.occurredAt, Date.now()),
  });
  if (!completed.ok) {
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      `Order passed the gate but the status write failed${completed.refusal ? `: ${completed.refusal}` : "."}`,
      { order_id: order.id },
    );
  }

  // GW-075: the sale is in the books. Anything a rule would have refused
  // before payment is written on the order and sent to the owner now.
  if (paidProblems.length > 0) {
    const text = paidProblems.join(" ");
    const { error: noteError } = await admin.from("order_events").insert({
      order_id: order.id,
      event_type: "note",
      note: `Needs the owner's eyes: ${text}`.slice(0, 2000),
      actor_label: `POS · ${employeeName}`,
    });
    await recordAudit({
      actorId: null,
      actorEmail: `pos-device:${device.id}`,
      action: "pos.paid_sale_problem",
      entityType: "order",
      entityId: order.id,
      after: { problems: paidProblems, clientUuid: envelope.clientUuid, ...(noteError ? { noteError: noteError.message } : {}) },
    });
    await alertOwnerOnce(
      admin,
      `pos-paid-problem:${envelope.clientUuid}`,
      "A finished sale needs your eyes",
      `The customer paid, so the sale is recorded. ${text}`,
      `${publicSiteOrigin(process.env)}/admin/orders`,
      "Open Orders",
    ).catch(() => "error");
  }

  // Register S5 — employee pay-later: open the product loan (idempotent by
  // client_uuid). The preflight above proved the table exists; a failure
  // here leaves a loud audit row for the manager.
  if (sale.paymentMethod === "employee_tab" && sale.employeeTab) {
    const loanError = await openEmployeeLoan({
      clientUuid: envelope.clientUuid,
      orderId: order.id,
      employeeId: sale.employeeTab.employeeId,
      cashierId: envelope.employeeId,
      witnessId: sale.specialDiscount?.approvedByEmployeeId ?? null,
      registerId: envelope.registerId,
      amountMinor: sale.totalMinor,
      ackText: LOAN_ACK_TEXT,
      takenAtIso: envelope.occurredAt,
    });
    await recordAudit({
      actorId: null,
      actorEmail: `pos-device:${device.id}`,
      action: loanError ? "register.employee_tab_record_failed" : "register.employee_tab",
      entityType: "order",
      entityId: order.id,
      after: {
        employeeId: sale.employeeTab.employeeId,
        amountMinor: sale.totalMinor,
        witnessId: sale.specialDiscount?.approvedByEmployeeId ?? null,
        ...(loanError ? { error: loanError } : {}),
      },
    });
  }

  // SLICE 28 — the sale completed with a special discount on it: write the
  // migration-0133 use ledger row (who gave it, who got it, cents saved) and
  // the audit trail. Idempotent by client_uuid — a sync retry can never
  // double-count a discount. Best-effort by design: a completed, paid-for
  // sale must never be undone by a bookkeeping hiccup — a failed write
  // leaves a loud audit row for the manager instead.
  if (sale.specialDiscount) {
    const sd = sale.specialDiscount;
    const recorded = await recordSpecialDiscountUse({
      kind: sd.kind,
      cashierEmployeeId: envelope.employeeId,
      registerId: envelope.registerId,
      beneficiaryEmployeeId: sd.beneficiaryEmployeeId ?? null,
      approvedByEmployeeId: sd.approvedByEmployeeId ?? null,
      companyName: sd.companyName ?? null,
      militaryIdChecked: sd.militaryIdChecked === true,
      customerId: sd.customerId ?? null,
      subtotalMinor: sale.subtotalMinor,
      discountMinor: sd.appliedMinor,
      clientUuid: envelope.clientUuid,
      orderId: order.id,
    });
    await recordAudit({
      actorId: null,
      actorEmail: `pos-device:${device.id}`,
      action: recorded.ok ? "register.special_discount" : "register.special_discount_record_failed",
      entityType: "order",
      entityId: order.id,
      after: {
        kind: sd.kind,
        percentBps: sd.percentBps,
        appliedMinor: sd.appliedMinor,
        beneficiaryEmployeeId: sd.beneficiaryEmployeeId ?? null,
        approvedByEmployeeId: sd.approvedByEmployeeId ?? null,
        companyName: sd.companyName ?? null,
        militaryIdChecked: sd.militaryIdChecked === true,
        soldByEmployeeId: envelope.employeeId,
        clientUuid: envelope.clientUuid,
        occurredAt: envelope.occurredAt,
        ...(recorded.ok ? {} : { error: recorded.error ?? "unknown" }),
      },
    });
    await admin.from("order_events").insert({
      order_id: order.id,
      event_type: "note",
      note: `Special discount (${sd.kind}) applied at the register ($${(sd.appliedMinor / 100).toFixed(2)} off).`,
      actor_label: `POS · ${employeeName}`,
    });
  }

  // AM-D2 — supersede the SOURCE website order NOW (on completion), not on
  // load. When this register sale was started by loading a website pickup
  // order, that order stayed ACTIVE while the budtender rang the sale — so an
  // abandoned/locked-out load never lost the order. The register sale has now
  // completed and materialized its OWN order (the sale of record), so we
  // cancel the website order with the loud timeline note here: the two can
  // never both fulfill, and this is the only moment the website order should
  // disappear from the pickup queue. Best-effort by design: a completed,
  // paid-for sale must never be undone by a supersede hiccup — if the cancel
  // fails we leave a loud audit row so the manager can close the order by hand.
  if (sale.sourceOrderId && sale.sourceOrderId !== order.id) {
    // ── SLICE L-14: release the register claim ────────────────────────────
    //
    // The sale is finished, so this till is no longer holding the order and a
    // later Leafly cancellation must not be treated as a mid-sale collision.
    //
    // Best-effort and wrapped separately from the supersede below, because a
    // completed, paid-for sale must never be undone by a lock that would not
    // clear. An unreleased claim is self-correcting anyway: it is a lease and
    // goes stale on its own, so the worst case is one cancellation escalated
    // to a human within the next ten minutes -- the safe direction.
    try {
      const { releaseLeaflyOrderClaim } = await import("@/lib/leafly/register-claim-server");
      await releaseLeaflyOrderClaim(sale.sourceOrderId);
    } catch {
      // Never let a lock release touch a completed sale.
    }

    try {
      const source = await getOrder(sale.sourceOrderId);
      const ACTIVE = new Set(["new", "acknowledged", "preparing", "ready"]);
      if (source && ACTIVE.has(source.status)) {
        // SLICE L-37 - this IS the customer picking the order up. The note
        // says so (the dashboard, the order page and the customer's own
        // confirmation page read it and show "Picked up"), but the status
        // stays the NON-REVENUE close: the register order above is the sale
        // of record, and a second "completed" order would double the revenue,
        // the excise, CCRS, the ledger, the stock decrement and the points.
        // See pickup-progress-core.ts.
        const superseded = await setOrderStatus(source.id, "cancelled", {
          actorLabel: `POS · ${employeeName}`,
          note: registerPickedUpNote({
            deviceName: device.name,
            employeeName,
            registerOrderNumber: order.order_number,
          }),
        });
        if (superseded.ok) {
          await recordAudit({
            actorId: null,
            actorEmail: `pos-device:${device.id}`,
            action: "order.picked_up_at_register",
            entityType: "order",
            entityId: source.id,
            after: {
              orderNumber: source.order_number,
              origin: source.origin ?? null,
              registerOrderId: order.id,
              registerOrderNumber: order.order_number,
              employee: employeeName,
              clientUuid: envelope.clientUuid,
            },
          });
          // Tell Leafly the shopper has their bag. AFTER the local close, on
          // purpose: Leafly's own close path would otherwise flip our copy to
          // "completed" and count the sale twice. Scheduled after the response
          // so a slow Leafly never holds up the register's sync.
          if (isMarketplaceOrigin(toOrderOrigin(source.origin))) {
            scheduleAfterResponse(() =>
              pushLeaflyPickedUp({ localOrderId: source.id, deviceLabel: `pos-device:${device.id}` }),
            );
          }
        }
        if (!superseded.ok) {
          await recordAudit({
            actorId: null,
            actorEmail: `pos-device:${device.id}`,
            action: "order.supersede_on_complete_failed",
            entityType: "order",
            entityId: source.id,
            after: {
              reason: superseded.refusal ?? "unknown",
              registerOrderId: order.id,
              clientUuid: envelope.clientUuid,
            },
          });
        }
      } else if (source) {
        // D170 O14 — the order was already closed when this sale arrived
        // (cancelled online, or picked up on another register) — typically
        // an offline hand-off from the saved pickup book. The sale stands:
        // the customer paid for real goods and the completion gate passed.
        // The manager is told, so a refund or a Leafly note can follow.
        await recordAudit({
          actorId: null,
          actorEmail: `pos-device:${device.id}`,
          action: "order.pickup_closed_before_sync",
          entityType: "order",
          entityId: source.id,
          after: {
            orderNumber: source.order_number,
            statusAtSync: source.status,
            origin: source.origin ?? null,
            registerOrderId: order.id,
            registerOrderNumber: order.order_number,
            employee: employeeName,
            clientUuid: envelope.clientUuid,
            occurredAt: envelope.occurredAt,
          },
        });
      }
    } catch {
      // Never let a source-order lookup/cancel failure touch the completed sale.
    }
  }

  // AN-5 — price-drift NOTICE (never blocks): compare the device's
  // pre-discount menu snapshots (regularPriceMinor — overrides/promos/
  // loyalty only ever touch unitPriceMinor) against the CURRENT published
  // menu. Drift means the register priced from a stale bundle; the sale
  // stands (the customer paid the displayed price, and excepting it would
  // strip its money from the X/Z report), but a durable audit row tells the
  // manager which register needs a menu refresh. Best-effort by design.
  try {
    const drift = await detectSalePriceDrift(admin, sale.lines);
    if (drift.length > 0) {
      await recordAudit({
        actorId: null,
        actorEmail: `pos-device:${device.id}`,
        action: "register.price_drift",
        entityType: "order",
        entityId: order.id,
        after: {
          clientUuid: envelope.clientUuid,
          occurredAt: envelope.occurredAt,
          summary: summarizePriceDrift(drift),
          findings: drift,
        },
      });
    }
  } catch {
    // A drift-check failure must never affect an already-completed sale.
  }

  // D133 — promo-DAY NOTICE (never blocks): the 11/2 incident had a register
  // apply Sunday's 3-for-2 on Monday morning from a bundle cached overnight.
  // Re-check every promo line against the rules that were ACTUALLY running
  // at the sale's own Pacific time. Mismatches are audited for the manager;
  // the sale stands (the customer paid the displayed price).
  try {
    const promoLines = sale.lines.filter((l) => typeof l.promoRuleId === "string" && l.promoRuleId);
    if (promoLines.length > 0 || sale.promoDayKey) {
      const { schedule, activeNow } = await loadPromoSchedule(new Date(envelope.occurredAt));
      const ruleTitles: Record<string, string> = {};
      for (const s of schedule.rules) ruleTitles[s.rule.id] = s.rule.title;
      const findings = promoDayMismatch({
        occurredAt: envelope.occurredAt,
        promoDayKey: sale.promoDayKey ?? null,
        lines: sale.lines.map((l) => ({ productName: l.productName, promoRuleId: l.promoRuleId ?? null })),
        activeRuleIds: activeNow.map((r) => r.id),
        ruleTitles,
      });
      if (findings.length > 0) {
        await recordAudit({
          actorId: null,
          actorEmail: `pos-device:${device.id}`,
          action: PROMO_MISMATCH_AUDIT_ACTION,
          entityType: "order",
          entityId: order.id,
          after: {
            clientUuid: envelope.clientUuid,
            occurredAt: envelope.occurredAt,
            summary: summarizePromoMismatch(findings),
            findings,
          },
        });
      }
    }
  } catch {
    // A promo-check failure must never affect an already-completed sale.
  }

  await markProcessed(admin, ledgerId, { order_id: order.id });
  return { clientUuid: envelope.clientUuid, status: "processed", orderId: order.id };
}

/**
 * AN-5 helper: build the published-menu price index for JUST the products a
 * sale touched and run the pure drift check. Returns [] when there is no
 * published version (nothing to compare against — never a false positive).
 */
async function detectSalePriceDrift(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  lines: PosSalePayload["lines"],
): Promise<ReturnType<typeof checkPriceDrift>> {
  const productKeys = [...new Set(lines.map((l) => l.productId).filter(Boolean))];
  if (productKeys.length === 0) return [];
  const version = await getPublishedVersion();
  if (!version) return [];
  const { data: itemRows } = await admin
    .from("menu_items")
    .select("id, source_item_id")
    .eq("menu_version_id", version.id)
    .in("source_item_id", productKeys);
  const items = (itemRows as { id: string; source_item_id: string }[] | null) ?? [];
  const priceRows: MenuPriceRow[] = [];
  if (items.length > 0) {
    const { data: variantRows } = await admin
      .from("menu_variants")
      .select("menu_item_id, source_variant_id, price_minor_units")
      .in("menu_item_id", items.map((i) => i.id));
    const bySourceKey = new Map(items.map((i) => [i.id, i.source_item_id]));
    for (const v of (variantRows as { menu_item_id: string; source_variant_id: string; price_minor_units: number }[] | null) ?? []) {
      const productId = bySourceKey.get(v.menu_item_id);
      if (!productId) continue;
      priceRows.push({ productId, variantId: v.source_variant_id, priceMinor: v.price_minor_units });
    }
  }
  // Phase 4 (G-29) — Other Inventory (`nc-<id>`) lines are never on the
  // published cannabis menu. Compare them against the live catalog price
  // instead, so they are not flagged "delisted" on every sale.
  const ncIds = productKeys.map((k) => ncIdFromKey(k)).filter((v): v is string => !!v);
  if (ncIds.length > 0) {
    const { data: ncRows } = await admin
      .from("noncannabis_products")
      .select("id, price_minor_units")
      .in("id", ncIds);
    for (const r of (ncRows as { id: string; price_minor_units: number }[] | null) ?? []) {
      const key = ncProductKey(r.id);
      priceRows.push({ productId: key, variantId: key, priceMinor: Number(r.price_minor_units) || 0 });
    }
  }
  return checkPriceDrift(
    lines.map((l) => ({
      productId: l.productId,
      productName: l.productName,
      variantId: l.variantId ?? null,
      regularPriceMinor: l.regularPriceMinor,
    })),
    buildMenuPriceIndex(priceRows),
  );
}

// ---------------------------------------------------------------------------
// punch — intent-asserting replay (Seam 4)
// ---------------------------------------------------------------------------

async function processPunch(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  envelope: PosEventEnvelope,
  ledgerId: string,
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<PosPunchPayload>;
  const check = validatePunchPayload(payload);
  if (!check.ok) {
    return markException(admin, ledgerId, envelope.clientUuid, `Invalid punch payload: ${check.errors.join(" ")}`);
  }
  const intent = (payload as PosPunchPayload).intent;
  // D211: openWorkPunch is WORK punches only. Someone on a lunch / other break
  // has no open work punch, so an offline "in" resolves to clock_in and
  // toggleClock ends the break (back on the clock); an offline "out" while on a
  // break becomes an exception for a manager (come back first, then clock out).
  const open = await openWorkPunch(envelope.employeeId);
  const resolution = resolvePunchIntent(intent, !!open);

  switch (resolution.action) {
    case "skip":
      await markProcessed(admin, ledgerId);
      return { clientUuid: envelope.clientUuid, status: "processed", punchAction: "skip" };
    case "exception":
      return markException(admin, ledgerId, envelope.clientUuid, resolution.reason);
    case "clock_in":
    case "clock_out": {
      const result = await toggleClock(envelope.employeeId, "register", "not_asked");
      if (!result.ok) {
        return markException(admin, ledgerId, envelope.clientUuid, `Punch replay failed: ${result.error}`);
      }
      await markProcessed(admin, ledgerId);
      return {
        clientUuid: envelope.clientUuid,
        status: "processed",
        punchAction: onClockAfter(result.action) ? "clock_in" : "clock_out",
      };
    }
  }
}

// ---------------------------------------------------------------------------
// cart_adjustment — minus / remove / cancel tracker (Register round S3, 0301)
// ---------------------------------------------------------------------------

async function processCartAdjustment(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  envelope: PosEventEnvelope,
  ledgerId: string,
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<CartAdjustPayload>;
  const check = validateCartAdjustPayload(payload);
  if (!check.ok) {
    return markException(admin, ledgerId, envelope.clientUuid, `Invalid cart adjustment: ${check.errors.join(" ")}`);
  }
  const error = await insertCartAdjustment(admin, {
    clientUuid: envelope.clientUuid,
    registerId: envelope.registerId,
    employeeId: envelope.employeeId,
    occurredAt: envelope.occurredAt,
    payload: payload as CartAdjustPayload,
  });
  if (error) {
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      isMissingSchemaError(error)
        ? "Cart adjustments need supabase/migrations/0301_pos_cart_adjustments.sql applied."
        : `Cart adjustment not recorded: ${error.message}`,
    );
  }
  await markProcessed(admin, ledgerId);
  return { clientUuid: envelope.clientUuid, status: "processed" };
}

/**
 * The ONE write into pos_cart_adjustments, shared by sync and the R-CART-1
 * replay. Idempotent on client_uuid (a re-run is a no-op). The uuid column
 * variant_id keeps only a real UUID; the menu id stays in the ledger payload
 * and product_name carries what staff read.
 */
async function insertCartAdjustment(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: { clientUuid: string; registerId: string; employeeId: string; occurredAt: string; payload: CartAdjustPayload },
): Promise<{ code?: string; message: string } | null> {
  const p = row.payload;
  const { error } = await admin.from("pos_cart_adjustments").upsert(
    {
      client_uuid: row.clientUuid,
      register_id: row.registerId,
      employee_id: row.employeeId,
      action: p.action,
      variant_id: p.variantId && isUuid(p.variantId) ? p.variantId : null,
      product_name: p.productName ? String(p.productName).slice(0, 300) : null,
      units_removed: p.unitsRemoved,
      value_minor: p.valueMinor,
      line_count: Number.isInteger(p.lineCount) ? p.lineCount : null,
      occurred_at: row.occurredAt,
    },
    { onConflict: "client_uuid", ignoreDuplicates: true },
  );
  return error ?? null;
}

export type CartAdjustReplayResult =
  | { ok: true; recorded: number; left: { clientUuid: string; why: string }[]; failed: { clientUuid: string; why: string }[] }
  | { ok: false; error: string };

/**
 * R-CART-1 — record the cart adjustments the old UUID rule stranded in the
 * exception queue, then resolve each with REPLAY_RESOLUTION_NOTE. Only rows
 * planCartAdjustReplay picks (exact old reason, still open, valid today).
 * Per row: insert (idempotent on client_uuid) FIRST, then resolve with a
 * compare-and-set on `resolved_at is null`, so a double click or two
 * managers at once can neither double-record nor overwrite a note. A row
 * whose insert fails stays open with the plain reason.
 */
export async function replayStrandedCartAdjustments(resolvedBy: string): Promise<CartAdjustReplayResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("pos_sale_events")
    .select("id, client_uuid, register_id, employee_id, occurred_at, event_type, status, resolved_at, exception_reason, payload")
    .eq("event_type", "cart_adjustment")
    .eq("status", "exception")
    .is("resolved_at", null)
    .eq("exception_reason", STRANDED_UUID_REASON)
    .order("occurred_at", { ascending: true })
    // Under the 1000-row API cap on purpose (SLICE 5C). Rows past 500 stay
    // open and the button records them on the next press.
    .limit(500);
  if (error) {
    return { ok: false, error: isMissingSchemaError(error) ? MIGRATION_HINT : `Could not read the exception queue: ${error.message}` };
  }
  type Raw = {
    id: string; client_uuid: string; register_id: string; employee_id: string; occurred_at: string;
    event_type: string; status: string; resolved_at: string | null; exception_reason: string | null; payload: unknown;
  };
  const raws = (data as Raw[] | null) ?? [];
  const byId = new Map(raws.map((r) => [r.id, r]));
  const plan = planCartAdjustReplay(
    raws.map((r): CartAdjustExceptionRow => ({
      id: r.id, clientUuid: r.client_uuid, eventType: r.event_type, status: r.status,
      resolvedAt: r.resolved_at, exceptionReason: r.exception_reason, payload: r.payload,
    })),
  );
  const failed: { clientUuid: string; why: string }[] = [];
  let recorded = 0;
  for (const item of plan.record) {
    const raw = byId.get(item.id)!;
    const insertError = await insertCartAdjustment(admin, {
      clientUuid: raw.client_uuid,
      registerId: raw.register_id,
      employeeId: raw.employee_id,
      occurredAt: raw.occurred_at,
      payload: item.payload,
    });
    if (insertError) {
      failed.push({
        clientUuid: raw.client_uuid,
        why: isMissingSchemaError(insertError)
          ? "Cart adjustments need supabase/migrations/0301_pos_cart_adjustments.sql applied."
          : `Not recorded: ${insertError.message}`,
      });
      continue;
    }
    const { data: resolvedRows, error: resolveError } = await admin
      .from("pos_sale_events")
      .update({ resolved_by: resolvedBy, resolved_at: new Date().toISOString(), resolution_note: REPLAY_RESOLUTION_NOTE })
      .eq("id", raw.id)
      .eq("status", "exception")
      .is("resolved_at", null)
      .select("id");
    if (resolveError) {
      failed.push({ clientUuid: raw.client_uuid, why: `Recorded, but could not mark resolved: ${resolveError.message}` });
      continue;
    }
    // Zero rows = someone resolved it a moment ago; the insert was a no-op
    // or a correct first write either way, so it is not counted twice.
    if ((resolvedRows as unknown[] | null)?.length) recorded += 1;
  }
  return {
    ok: true,
    recorded,
    left: plan.leave.map((l) => ({ clientUuid: l.clientUuid, why: l.why })),
    failed,
  };
}

// ---------------------------------------------------------------------------
// offline_auth — a PIN verified on the iPad with no server (D161, 0339)
// ---------------------------------------------------------------------------

async function processOfflineAuth(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  envelope: PosEventEnvelope,
  ledgerId: string,
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<OfflineAuthPayload>;
  const check = validateOfflineAuthPayload(payload);
  if (!check.ok) {
    return markException(admin, ledgerId, envelope.clientUuid, `Invalid offline PIN audit: ${check.errors.join(" ")}`);
  }
  const { data: emp } = await admin
    .from("employees")
    .select("id, full_name, staff_id, job_role, active")
    .eq("id", envelope.employeeId)
    .maybeSingle();
  const row = emp as { id: string; full_name: string; staff_id: string | null; job_role: string; active: boolean } | null;
  const policy = await getOfflinePolicy();
  const verdict = judgeOfflineAuth({
    payload: payload as OfflineAuthPayload,
    employee: row ? { active: row.active === true, jobRole: row.job_role } : null,
    currentKeyId: offlineKeyId(policy.epoch),
  });
  await recordAudit({
    actorId: row?.staff_id ?? null,
    actorEmail: row?.full_name ?? `pos-device:${envelope.deviceId}`,
    action: verdict.ok ? verdict.action : "register.offline_auth_flagged",
    entityType: "register",
    entityId: envelope.registerId,
    after: {
      ...(payload as OfflineAuthPayload),
      employeeId: envelope.employeeId,
      deviceId: envelope.deviceId,
      clientUuid: envelope.clientUuid,
      occurredAt: envelope.occurredAt,
      ...(verdict.ok ? {} : { flagged: verdict.reason }),
    },
  });
  if (!verdict.ok) return markException(admin, ledgerId, envelope.clientUuid, verdict.reason);
  await markProcessed(admin, ledgerId);
  return { clientUuid: envelope.clientUuid, status: "processed" };
}

// ---------------------------------------------------------------------------
// no_sale — drawer opened without a sale (audited)
// ---------------------------------------------------------------------------

async function processNoSale(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  envelope: PosEventEnvelope,
  ledgerId: string,
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<PosNoSalePayload>;
  const check = validateNoSalePayload(payload);
  if (!check.ok) {
    return markException(admin, ledgerId, envelope.clientUuid, `Invalid no-sale payload: ${check.errors.join(" ")}`);
  }
  await recordAudit({
    actorId: null,
    actorEmail: `pos-device:${envelope.deviceId}`,
    action: "register.no_sale",
    entityType: "register",
    entityId: envelope.registerId,
    after: {
      reason: (payload as PosNoSalePayload).reason,
      approvedByEmployeeId: (payload as PosNoSalePayload).approvedByEmployeeId,
      employeeId: envelope.employeeId,
      clientUuid: envelope.clientUuid,
      occurredAt: envelope.occurredAt,
    },
  });
  await markProcessed(admin, ledgerId);
  return { clientUuid: envelope.clientUuid, status: "processed" };
}

// ---------------------------------------------------------------------------
// manual_id_verification — the audit record the B3 manual gate requires
// ---------------------------------------------------------------------------

async function processManualId(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  envelope: PosEventEnvelope,
  ledgerId: string,
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<ManualIdEventPayload>;
  const check = validateManualIdEventPayload(payload);
  if (!check.ok) {
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      `Invalid manual ID verification payload: ${check.errors.join(" ")}`,
    );
  }
  // AN-3(b) — re-run the AGE and EXPIRY math server-side, against the
  // EVENT's own date (the verification happened then, possibly offline days
  // ago). validateManualIdEventPayload proved the shape; this proves the
  // substance — a tampered device or corrupted queue row cannot smuggle an
  // underage or expired-document verification into the audit trail. Sales
  // referencing an excepted verification are themselves refused below.
  const math = checkManualIdMathAtSync(
    payload as Pick<ManualIdEventPayload, "dateOfBirth" | "expirationDate" | "visualOver40">,
    envelope.occurredAt.slice(0, 10),
  );
  if (!math.ok) {
    return markException(admin, ledgerId, envelope.clientUuid, math.errors.join(" "));
  }
  await recordAudit({
    actorId: null,
    actorEmail: `pos-device:${envelope.deviceId}`,
    action: "register.manual_id_verification",
    entityType: "register",
    entityId: envelope.registerId,
    after: {
      idType: payload.idType,
      dateOfBirth: payload.dateOfBirth,
      expirationDate: payload.expirationDate,
      reason: payload.reason,
      // House policy: over-40 visual verifications are flagged in the audit
      // trail (DOB-only entry; validity checked in hand, no expiry recorded).
      visualOver40: payload.visualOver40 === true,
      employeeId: envelope.employeeId,
      clientUuid: envelope.clientUuid,
      occurredAt: envelope.occurredAt,
    },
  });
  await markProcessed(admin, ledgerId);
  return { clientUuid: envelope.clientUuid, status: "processed" };
}

// ---------------------------------------------------------------------------
// medical_card_capture — the audit record every medical sale references (B8)
// ---------------------------------------------------------------------------

async function processCardCapture(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  envelope: PosEventEnvelope,
  ledgerId: string,
): Promise<PosSyncAck> {
  const payload = envelope.payload as Partial<PosCardCapture>;
  // Validate against the DEVICE's wall-clock date (the capture happened
  // then, possibly offline days ago) — the SALE re-validates against the
  // durable authorization row at its own ingest.
  const capturedYmd = envelope.occurredAt.slice(0, 10);
  const check = validateCardCapture(payload, capturedYmd);
  if (!check.ok) {
    return markException(
      admin,
      ledgerId,
      envelope.clientUuid,
      `Invalid medical card capture: ${check.errors.join(" ")}`,
    );
  }
  await recordAudit({
    actorId: null,
    actorEmail: `pos-device:${envelope.deviceId}`,
    action: "register.medical_card_capture",
    entityType: "register",
    entityId: envelope.registerId,
    after: {
      upid: check.card.upid,
      effectiveOn: check.card.effectiveOn,
      expiresOn: check.card.expiresOn,
      holderType: check.card.holderType,
      mcrVerified: check.card.mcrVerified,
      employeeId: envelope.employeeId,
      clientUuid: envelope.clientUuid,
      occurredAt: envelope.occurredAt,
    },
  });
  await markProcessed(admin, ledgerId);
  return { clientUuid: envelope.clientUuid, status: "processed" };
}

// ---------------------------------------------------------------------------
// GW-023 sweeper — the safety net for stranded `pending` rows
// ---------------------------------------------------------------------------

type SweepRow = {
  id: string;
  client_uuid: string;
  device_id: string;
  register_id: string;
  employee_id: string;
  sequence: number;
  occurred_at: string;
  received_at: string | null;
  event_type: string;
  payload: Record<string, unknown>;
  order_id: string | null;
  recovery_attempts: number | null;
};

export type SweepResult = {
  scanned: number;
  reprocessed: number;
  escalated: number;
  /** Outcomes per row, for the cron's JSON response / logs. */
  details: { clientUuid: string; outcome: string }[];
};

/**
 * Find `pending` ledger rows older than SWEEP_STALE_MS and heal them: re-run
 * processing when it is provably safe (no order materialized, attempts
 * remain), escalate to the manager exception queue otherwise. Runs from the
 * daily cron — the register's own retry path usually beats it, so this is
 * the net under the net (a register that never comes back online, a deleted
 * queue, an iPad in a drawer).
 *
 * Tolerates pre-0128 databases (recovery_attempts missing) and never throws:
 * a sweep failure must not break the cron's reminder work.
 */
export async function sweepStalePendingEvents(): Promise<SweepResult> {
  const result: SweepResult = { scanned: 0, reprocessed: 0, escalated: 0, details: [] };
  if (!isSupabaseServiceConfigured) return result;
  try {
    const admin = createSupabaseAdminClient();
    const cutoffIso = new Date(Date.now() - SWEEP_STALE_MS).toISOString();
    const selectWith = (withAttempts: boolean) =>
      admin
        .from("pos_sale_events")
        .select(
          "id, client_uuid, device_id, register_id, employee_id, sequence, occurred_at, received_at, event_type, payload, order_id" +
            (withAttempts ? ", recovery_attempts" : ""),
        )
        .eq("status", "pending")
        .lt("received_at", cutoffIso)
        .order("received_at", { ascending: true })
        .limit(SWEEP_BATCH_LIMIT);
    let { data: rows, error } = await selectWith(true);
    if (error && (error.code === "42703" || /recovery_attempts/i.test(error.message ?? ""))) {
      ({ data: rows, error } = await selectWith(false));
    }
    if (error || !rows) return result;

    for (const raw of rows as unknown as SweepRow[]) {
      result.scanned += 1;
      const attempts = raw.recovery_attempts ?? 0;
      const decision = classifyPendingRetry({
        receivedAtIso: raw.received_at,
        nowMs: Date.now(),
        staleAfterMs: SWEEP_STALE_MS,
        recoveryAttempts: attempts,
        orderId: raw.order_id,
      });
      if (decision.action === "wait") {
        // Can't happen (the query itself filtered on staleness) — skip safely.
        result.details.push({ clientUuid: raw.client_uuid, outcome: "wait" });
        continue;
      }
      if (decision.action === "escalate") {
        await markException(admin, raw.id, raw.client_uuid, decision.reason);
        result.escalated += 1;
        result.details.push({ clientUuid: raw.client_uuid, outcome: `escalated:${decision.kind}` });
        continue;
      }
      // Reprocess: rebuild the envelope and run the exact same chain the
      // sync route runs. The device row is needed for processSale's
      // staff-note snapshot; a revoked/deleted device does not erase the
      // FACT of the sale — recovery proceeds with a placeholder name.
      const { data: deviceRow } = await admin
        .from("pos_devices")
        .select("id, name, register_id, status, provision_hash")
        .eq("id", raw.device_id)
        .maybeSingle<PosDevice>();
      const device: PosDevice =
        deviceRow ?? {
          id: raw.device_id,
          name: "(retired device)",
          register_id: raw.register_id,
          status: "active",
          provision_hash: null,
        };
      const envelope: PosEventEnvelope = {
        clientUuid: raw.client_uuid,
        deviceId: raw.device_id,
        registerId: raw.register_id,
        employeeId: raw.employee_id,
        sequence: raw.sequence,
        occurredAt: raw.occurred_at,
        eventType: raw.event_type as PosEventEnvelope["eventType"],
        payload: raw.payload ?? {},
      };
      await bumpRecoveryAttempts(admin, raw.id, attempts);
      await recordAudit({
        actorId: null,
        actorEmail: "cron:pos-sweeper",
        action: "register.sync_recovery",
        entityType: "register",
        entityId: raw.register_id,
        after: {
          clientUuid: raw.client_uuid,
          eventType: raw.event_type,
          trigger: "sweeper",
          attempt: attempts + 1,
          receivedAt: raw.received_at,
        },
      });
      const ack = await processEnvelope(admin, device, envelope, raw.id);
      if (ack.status === "processed") result.reprocessed += 1;
      else result.escalated += 1;
      result.details.push({ clientUuid: raw.client_uuid, outcome: ack.status });
    }
    return result;
  } catch {
    return result;
  }
}

// ---------------------------------------------------------------------------
// Exception queue reads (manager review UI)
// ---------------------------------------------------------------------------

export type PosExceptionRow = {
  id: string;
  client_uuid: string;
  device_id: string;
  register_id: string;
  employee_id: string;
  event_type: string;
  occurred_at: string;
  received_at: string;
  exception_reason: string | null;
  order_id: string | null;
  /** Full validated envelope payload — managers inspect it before resolving. */
  payload: Record<string, unknown> | null;
};

/**
 * AN-6: lightweight snapshot of the unresolved exception queue — exact count
 * plus the oldest occurred_at — for the daily reminder and the admin-nav
 * badge. Best-effort: unconfigured or failing DB reports an empty queue
 * (never blocks a page render or the reminder cron).
 */
export async function posExceptionSnapshot(): Promise<{
  count: number;
  oldestOccurredAt: string | null;
}> {
  if (!isSupabaseServiceConfigured) return { count: 0, oldestOccurredAt: null };
  try {
    const admin = createSupabaseAdminClient();
    const { data, error, count } = await admin
      .from("pos_sale_events")
      .select("occurred_at", { count: "exact" })
      .eq("status", "exception")
      .is("resolved_at", null)
      .order("occurred_at", { ascending: true })
      .limit(1);
    if (error) return { count: 0, oldestOccurredAt: null };
    const oldest = (data as { occurred_at: string | null }[] | null)?.[0]?.occurred_at ?? null;
    return { count: count ?? 0, oldestOccurredAt: oldest };
  } catch {
    return { count: 0, oldestOccurredAt: null };
  }
}

export async function listPosExceptions(limit = 100): Promise<PosExceptionRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("pos_sale_events")
    .select(
      "id, client_uuid, device_id, register_id, employee_id, event_type, occurred_at, received_at, exception_reason, order_id, payload",
    )
    .eq("status", "exception")
    .is("resolved_at", null)
    .order("occurred_at", { ascending: true })
    .limit(limit);
  if (error) return [];
  return (data as PosExceptionRow[] | null) ?? [];
}

export type PosResolvedExceptionRow = PosExceptionRow & {
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
};

/** Recently resolved exceptions — the manager's paper trail. */
export async function listResolvedPosExceptions(limit = 25): Promise<PosResolvedExceptionRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("pos_sale_events")
    .select(
      "id, client_uuid, device_id, register_id, employee_id, event_type, occurred_at, received_at, exception_reason, order_id, payload, resolved_by, resolved_at, resolution_note",
    )
    .eq("status", "exception")
    .not("resolved_at", "is", null)
    .order("resolved_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data as PosResolvedExceptionRow[] | null) ?? [];
}

/** Manager resolution: mark an exception reviewed with a written note. */
export async function resolvePosException(
  id: string,
  opts: { resolvedBy: string; note: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const note = opts.note.trim();
  if (note.length < 5) return { ok: false, error: "A resolution note (at least 5 characters) is required." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("pos_sale_events")
    .update({ resolved_by: opts.resolvedBy, resolved_at: new Date().toISOString(), resolution_note: note })
    .eq("id", id)
    .eq("status", "exception");
  if (error) return { ok: false, error: isMissingSchemaError(error) ? MIGRATION_HINT : error.message };
  return { ok: true };
}

/**
 * D204c: resolve an exception with the rule for its type. A refused SALE is
 * closed only by a re-ring (a processed sale with that receipt number, made
 * at or after the refused one, on the same register within 2 days) or by a
 * written "no sale" reason. Other types keep the plain note.
 */
export async function resolvePosExceptionChecked(
  id: string,
  opts: { resolvedBy: string; kind: unknown; receipt: unknown; note: unknown },
): Promise<{ ok: true; kind: string; rerungClientUuid?: string } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const { data: row, error: readErr } = await admin
    .from("pos_sale_events")
    .select("id, event_type, register_id, occurred_at, status")
    .eq("id", id)
    .maybeSingle<{ id: string; event_type: string; register_id: string; occurred_at: string; status: string }>();
  if (readErr) return { ok: false, error: readErr.message };
  if (!row || row.status !== "exception") return { ok: false, error: "That exception is no longer open. Reload the page." };
  const verdict = resolveExceptionVerdict({ eventType: row.event_type, kind: opts.kind, receipt: opts.receipt, note: opts.note });
  if (!verdict.ok) return { ok: false, error: verdict.error };
  let rerungClientUuid: string | undefined;
  if (verdict.kind === "rerung") {
    const until = new Date(Date.parse(row.occurred_at) + 2 * 86_400_000).toISOString();
    const { data: cands, error: candErr } = await admin
      .from("pos_sale_events")
      .select("client_uuid, occurred_at")
      .eq("event_type", "sale")
      .eq("status", "processed")
      .eq("register_id", row.register_id)
      .gte("occurred_at", row.occurred_at)
      .lte("occurred_at", until)
      .order("occurred_at", { ascending: true })
      .limit(900);
    if (candErr) return { ok: false, error: candErr.message };
    const hit = ((cands as { client_uuid: string }[] | null) ?? []).find((c) => clientUuidMatchesReceipt(c.client_uuid, verdict.receipt));
    if (!hit) {
      return {
        ok: false,
        error: `No recorded sale with receipt ${verdict.receipt} on this register after the refused sale. Check the number, or ring the sale first.`,
      };
    }
    rerungClientUuid = hit.client_uuid;
  }
  const res = await resolvePosException(id, { resolvedBy: opts.resolvedBy, note: verdict.note });
  if (!res.ok) return res;
  return { ok: true, kind: verdict.kind, ...(rerungClientUuid ? { rerungClientUuid } : {}) };
}

// ---------------------------------------------------------------------------
// D178 — Sales always land: retry / record-as-rung from the Exceptions queue
// ---------------------------------------------------------------------------

type RetryLedgerRow = SweepRow & {
  status: string;
  exception_reason: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
};

export type RetryExceptionResult =
  | { ok: true; status: "processed"; orderId: string | null }
  | { ok: false; error: string; stillException?: boolean };

async function loadReplayDevice(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  deviceId: string,
  registerId: string,
): Promise<PosDevice> {
  const { data: deviceRow } = await admin
    .from("pos_devices")
    .select("id, name, register_id, status, provision_hash")
    .eq("id", deviceId)
    .maybeSingle<PosDevice>();
  // A revoked/deleted device does not erase the FACT of the sale.
  return deviceRow ?? { id: deviceId, name: "(retired device)", register_id: registerId, status: "active", provision_hash: null };
}

function envelopeFromRow(raw: SweepRow): PosEventEnvelope {
  return {
    clientUuid: raw.client_uuid,
    deviceId: raw.device_id,
    registerId: raw.register_id,
    employeeId: raw.employee_id,
    sequence: raw.sequence,
    occurredAt: raw.occurred_at,
    eventType: raw.event_type as PosEventEnvelope["eventType"],
    payload: raw.payload ?? {},
  };
}

/**
 * Re-run ONE exception through the exact sync chain. The row is CLAIMED by
 * compare-and-swap (status exception → pending, only while no order exists),
 * so two presses, or a press racing the cron, can never both run it; the
 * 0128 unique index on orders.pos_client_uuid is the absolute net under that.
 * A failure lands back on Exceptions with the NEW reason (the old reason is
 * kept in the audit row). Legal gates are never relaxed — see
 * exception-retry-core.retryDecision.
 */
export async function retryPosException(
  id: string,
  opts: { mode: RetryMode; actor: RetryActor; actorId: string | null; actorLabel: string },
): Promise<RetryExceptionResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const { data: raw, error } = await admin
    .from("pos_sale_events")
    .select(
      "id, client_uuid, device_id, register_id, employee_id, sequence, occurred_at, received_at, event_type, payload, order_id, recovery_attempts, status, exception_reason, resolved_at, resolution_note",
    )
    .eq("id", id)
    .maybeSingle<RetryLedgerRow>();
  if (error) return { ok: false, error: isMissingSchemaError(error) ? MIGRATION_HINT : error.message };
  if (!raw) return { ok: false, error: "That exception no longer exists." };

  const decision = retryDecision(
    {
      status: raw.status,
      eventType: raw.event_type,
      orderId: raw.order_id,
      exceptionReason: raw.exception_reason,
      resolvedAt: raw.resolved_at,
      recoveryAttempts: raw.recovery_attempts ?? 0,
    },
    opts.mode,
    opts.actor,
  );
  if (!decision.ok) return { ok: false, error: decision.reason };

  // Claim (compare-and-swap). Losing the race is not an error to a person:
  // somebody else is already recording it.
  const { data: claimed } = await admin
    .from("pos_sale_events")
    // A reviewed-but-never-rung row re-opens while it runs, so a refusal
    // shows on the open queue again (the old note is kept in the audit row).
    .update({
      status: "pending",
      recovery_attempts: (raw.recovery_attempts ?? 0) + 1,
      resolved_at: null,
      resolved_by: null,
      resolution_note: null,
    })
    .eq("id", id)
    .eq("status", "exception")
    .is("order_id", null)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (!claimed) return { ok: false, error: "Someone else is already retrying this sale. Reload in a minute." };

  await recordAudit({
    actorId: opts.actorId,
    actorEmail: opts.actor === "cron" ? "cron:exception-retry" : null,
    action: opts.mode === "record_as_rung" ? "pos.exception_record_as_rung" : "pos.exception_retry",
    entityType: "pos_sale_event",
    entityId: id,
    before: { status: "exception", reason: raw.exception_reason, resolvedAt: raw.resolved_at, note: raw.resolution_note },
    after: { clientUuid: raw.client_uuid, mode: opts.mode, actor: opts.actor, by: opts.actorLabel, kind: decision.cls.kind },
  });

  const device = await loadReplayDevice(admin, raw.device_id, raw.register_id);
  const ack = await processEnvelope(admin, device, envelopeFromRow(raw), raw.id, {
    acceptAsRung: opts.mode === "record_as_rung",
    actorLabel: opts.actorLabel,
  });
  if (ack.status !== "processed") {
    return { ok: false, stillException: true, error: ack.reason ?? "The sale was refused again." };
  }
  const note =
    opts.mode === "record_as_rung"
      ? `Recorded as rung by ${opts.actorLabel} (the receipt is the truth). Earlier reason: ${raw.exception_reason ?? "(none)"}`
      : `Retried by ${opts.actorLabel} and recorded. Earlier reason: ${raw.exception_reason ?? "(none)"}`;
  await admin
    .from("pos_sale_events")
    .update({
      resolved_by: opts.actorId,
      resolved_at: new Date().toISOString(),
      resolution_note: note.slice(0, 1000),
    })
    .eq("id", id)
    .then(() => {}, () => {});
  return { ok: true, status: "processed", orderId: ack.orderId ?? null };
}

/**
 * GW-075: finish a paid sale that was parked because it held expired stock.
 * The order is already built, so nothing is rung twice: the same gate runs
 * (recalls, hours, limits and medical rules still refuse), the order completes
 * on the day the money moved, and the expired note stays on the order.
 */
export async function finishExpiredParkedSale(id: string, by: { actorId: string; actorLabel: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const { data: raw, error } = await admin
    .from("pos_sale_events")
    .select("id, event_type, order_id, status, exception_reason, client_uuid, register_id, employee_id, occurred_at, payload")
    .eq("id", id)
    .maybeSingle<{ id: string; event_type: string; order_id: string | null; status: string; exception_reason: string | null; client_uuid: string; register_id: string; employee_id: string; occurred_at: string; payload: unknown }>();
  if (error) return { ok: false, error: error.message };
  if (!raw?.order_id || !canFinishExpiredSale({ status: raw.status, eventType: raw.event_type, orderId: raw.order_id, exceptionReason: raw.exception_reason })) {
    return { ok: false, error: "This one can't be finished here. Reload the page and read its reason." };
  }
  const order = await getOrder(raw.order_id);
  if (!order) return { ok: false, error: "The order for this sale could not be read. Try again in a minute." };
  if (order.status === "cancelled" || order.status === "no_show") return { ok: false, error: "The order was cancelled, so there is nothing to finish." };
  const problems: string[] = [];
  if (order.status !== "completed") {
    const refusal = await runCompletionGate({
      orderId: order.id,
      actorId: by.actorId,
      overridePermitted: false,
      overrideReason: null,
      hoursAt: raw.occurred_at,
      expiredWarningMode: "record",
      expiredWarningAcknowledged: true,
      onPaidProblem: (p) => problems.push(p),
    });
    if (refusal) return { ok: false, error: refusal };
    const done = await setOrderStatus(order.id, "completed", {
      actorId: by.actorId,
      actorLabel: by.actorLabel,
      note: `Paid register sale finished from Exceptions by ${by.actorLabel}. ${problems.join(" ")}`.trim().slice(0, 1500),
      completedAtIso: replayCompletedAtIso(raw.occurred_at, Date.now()),
    });
    if (!done.ok) return { ok: false, error: done.refusal ?? "The order could not be completed. Try again in a minute." };
  }
  const sale = raw.payload as PosSalePayload;
  if (sale?.specialDiscount) {
    const sd = sale.specialDiscount;
    const recorded = await recordSpecialDiscountUse({
      kind: sd.kind,
      cashierEmployeeId: raw.employee_id,
      registerId: raw.register_id,
      beneficiaryEmployeeId: sd.beneficiaryEmployeeId ?? null,
      approvedByEmployeeId: sd.approvedByEmployeeId ?? null,
      companyName: sd.companyName ?? null,
      militaryIdChecked: sd.militaryIdChecked === true,
      customerId: sd.customerId ?? null,
      subtotalMinor: sale.subtotalMinor,
      discountMinor: sd.appliedMinor,
      clientUuid: raw.client_uuid,
      orderId: order.id,
    });
    if (!recorded.ok) problems.push("The special discount could not be added to its log.");
  }
  await markProcessed(admin, id, { order_id: order.id });
  const { error: noteError } = await admin
    .from("pos_sale_events")
    .update({ resolved_by: by.actorId, resolved_at: new Date().toISOString(), resolution_note: `Paid sale finished by ${by.actorLabel}. Earlier reason: ${raw.exception_reason ?? "(none)"}`.slice(0, 1000) })
    .eq("id", id);
  await recordAudit({
    actorId: by.actorId,
    actorEmail: null,
    action: "pos.paid_sale_finished",
    entityType: "order",
    entityId: order.id,
    before: { status: order.status, reason: raw.exception_reason },
    after: { problems, clientUuid: raw.client_uuid, ...(noteError ? { noteError: noteError.message } : {}) },
  });
  return { ok: true };
}

export type AutoRetryResult = {
  ok: boolean;
  scanned: number;
  recorded: number;
  stillOpen: number;
  details: { id: string; outcome: string }[];
  error?: string;
};

/**
 * The cron's half of "sales always land": every unresolved exception the
 * pure core calls a SYSTEM FAULT (or a harmless lower discount rate) is
 * retried, at most AUTO_RETRY_MAX_ATTEMPTS times each. A quiet tick is one
 * indexed read and writes nothing. Never throws.
 */
export async function runExceptionAutoRetry(): Promise<AutoRetryResult> {
  const out: AutoRetryResult = { ok: true, scanned: 0, recorded: 0, stillOpen: 0, details: [] };
  if (!isSupabaseServiceConfigured) return out;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("pos_sale_events")
      .select("id, event_type, order_id, exception_reason, resolved_at, recovery_attempts, status")
      .eq("status", "exception")
      .is("resolved_at", null)
      .is("order_id", null)
      .order("occurred_at", { ascending: true })
      .limit(200);
    if (error) return { ...out, ok: false, error: error.message };
    type Row = {
      id: string;
      event_type: string;
      order_id: string | null;
      exception_reason: string | null;
      resolved_at: string | null;
      recovery_attempts: number | null;
      status: string;
    };
    const eligible = ((data as Row[] | null) ?? []).filter(
      (r) =>
        retryDecision(
          {
            status: r.status,
            eventType: r.event_type,
            orderId: r.order_id,
            exceptionReason: r.exception_reason,
            resolvedAt: r.resolved_at,
            recoveryAttempts: r.recovery_attempts ?? 0,
          },
          "retry",
          "cron",
        ).ok,
    );
    for (const r of eligible.slice(0, AUTO_RETRY_BATCH_LIMIT)) {
      out.scanned += 1;
      const res = await retryPosException(r.id, {
        mode: "retry",
        actor: "cron",
        actorId: null,
        actorLabel: "the automatic retry",
      });
      if (res.ok) out.recorded += 1;
      else out.stillOpen += 1;
      out.details.push({ id: r.id, outcome: res.ok ? "recorded" : `open: ${res.error.slice(0, 160)}` });
    }
    return out;
  } catch (e) {
    return { ...out, ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
