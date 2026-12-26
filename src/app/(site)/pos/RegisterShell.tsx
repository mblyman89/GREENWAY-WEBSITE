"use client";

/**
 * RegisterShell (POS Slice B5) — the on-device register app shell.
 *
 * Screens:
 *   setup  — one-time device provisioning (device id + key from the back
 *            office; verified with an empty heartbeat flush, then stored).
 *   locked — the PIN lock screen. Whoever unlocks owns the session
 *            (research §6.1). Clock in/out lives here too.
 *   home   — the unlocked register: identity strip, drawer status, offline
 *            queue health, manual sync, and the sale entry point (Slice B6).
 *
 * Offline-first: every fact is enqueued locally (append-only, client-UUID
 * idempotent) and flushed to /api/pos/sync whenever online. Durable ACKs
 * (processed/duplicate/exception) clear queue rows; rejected rows are kept
 * and surfaced. The shell AUTO-LOCKS after every completed sale and after
 * an idle timeout so no sale can ride on someone else's PIN.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildEnvelope,
  applyAcks,
  nextFlushBatch,
  serializeQueue,
  parseQueue,
  highestSequence,
  queueDepthWarning,
  storageFailureAlert,
  type QueuedPosEvent,
} from "@/lib/pos/register-client-core";
import type { PosSyncAck } from "@/lib/pos/sync-core";
import type { PosEventType } from "@/lib/pos/sale-event-core";
import type { PosCartEntry, PosMenuBundle, PosMenuProduct } from "@/lib/pos/sale-flow-core";
import {
  buildNoSaleSlipHtml,
  buildPosReceiptHtml,
  buildRefundReceiptHtml,
  receiptNumber,
  type PosReceiptInput,
} from "@/lib/pos/receipt-core";
import {
  detectPrintEnvironment,
  discoverPrinters,
  forgetPairedPrinter,
  getPairedPrinter,
  getPairedPrinterIdentifier,
  openCashDrawer,
  printReceipt,
  setPairedPrinterIdentifier,
} from "@/lib/pos/star-printer";
import {
  describePairing,
  STAR_DISCOVERY_SECONDS,
  type StarPairing,
  type StarPrintJob,
} from "@/lib/pos/star-printer-core";
import {
  buildTestSlipHtml,
  choosePrinter,
  describeAmbiguity,
  pairingScreenState,
  type DiscoveredPrinter,
} from "@/lib/pos/printer-pairing-core";
import { normalizePosReceiptConfig, receiptAddressLines } from "@/lib/pos/receipt-config-core";
import { DENOM_FIELDS, EMPTY_DENOMS, denomTotalMinor, formatCents, type DenomCounts } from "@/lib/registers/cash";
import { emptyGroupWarnings } from "@/lib/registers/close-count-check-core";
import { countGapHelp } from "@/lib/registers/count-gap-core";
import { tipsToMinor } from "@/lib/pos/till-core";
import {
  buildDrawerCloseSlipHtml,
  drawerRef,
  fallbackCloseSlipInfo,
  parseCloseSlipInfo,
  type DrawerCloseSlipInfo,
} from "@/lib/registers/drawer-close-slip-core";
import { floatCheck, splitTipPool, tipPoolSentence, DEFAULT_TIP_POOL_PEOPLE, MAX_TIP_POOL_PEOPLE } from "@/lib/registers/shift-end-core";
import { punchSuccessMessage, shouldQueueOffline } from "@/lib/pos/clock-core";
import { lowStockCount } from "@/lib/pos/low-stock-core";
import { applyLocalStockFlag } from "@/lib/pos/stock-flag-core";
// register-sell-everything-fix-later: a Fix & sell line joins the cached menu.
import { addFixLaterProduct, decideFixAndSell, fixAndSellMessage } from "@/lib/pos/register-fix-later-core";
import {
  findFixLots,
  fixIndexAgeNote,
  fixIndexDue,
  fixIndexFromResponse,
  fixLotFromRow,
  parseFixIndex,
  type FixIndex,
} from "@/lib/pos/fix-index-core";
import {
  applyQueueRead,
  markHandedOver,
  offlineQueue,
  packFromResponse,
  packsToFetch,
  parsePickupBook,
  pickupBookAgeNote,
  withPack,
  type PickupBook,
} from "@/lib/pos/pickup-offline-core";
import { parseDayTally, provisionalDaySummary, tallyEvent } from "@/lib/pos/day-tally-core";
import { interpretSignupFormResponse, interpretSignupResponse } from "@/lib/pos/register-loyalty-signup-core";
import { THEME_KEY, parseTheme, themeToggleLabel, toggleTheme, type PosTheme } from "@/lib/pos/theme-core";
import {
  MEDICAL_TESTMODE_KEY,
  parseMedicalTestMode,
  serializeMedicalTestMode,
  toggleMedicalTestMode,
  medicalTestModeToggleLabel,
  applyMedicalTestMode,
  medicalTestModeBannerActive,
  medicalTestModeOffered,
  medicalTestModeMustTurnOff,
} from "@/lib/pos/medical-testmode-core";
import { checkSetupCredentials } from "@/lib/pos/device-setup-core";
// Register rotation slice — when the back office revokes or re-keys this iPad,
// the register notices (exact 401 device-auth answers only), stops selling at
// the next safe moment, and offers a re-pair that needs a NEW key minted by a
// staffing.manage user. Floor staff have no unpair button anywhere.
import {
  classifyDeviceAuthFailure,
  pairingProblemBanner,
  pairingProblemMessage,
  planRepair,
  refreshedPairing,
  PAIRING_HEARTBEAT_MS,
  type PairingProblem,
} from "@/lib/pos/device-pairing-core";
// SLICE L-14 — the blocking cancellation modal. A Leafly order can be
// cancelled from outside the building while a till has it open; this is the
// interrupt that stops the handover.
import {
  RegisterInterruptModal,
  type RegisterInterruptView,
  type CancelDisposition,
} from "./RegisterInterruptModal";
import {
  hydrateSecureStore,
  loadPairing,
  savePairing,
  secureStoreWriteAlert,
} from "@/lib/pos/pos-secure-store";
// AB-1: every register request goes through posFetch so the SAME code works
// in the browser PWA (relative, same-origin) and in the packaged iPad app
// (absolute, pointed at the real server). See lib/pos/api-base-core.
import { configurePosApiBase, posFetch } from "@/lib/pos/pos-fetch";
// register-scan-fixes A: queued register scans ride the outbox timer.
import { flushScanLog } from "@/lib/pos/scan-log-client";
// SLICE L-48 - "Change items" on a Leafly order, from the pickup queue.
import { RegisterCartEditor } from "./RegisterCartEditor";
// Phase 1.1 — every register read/write goes through the storage seam instead
// of window.localStorage, so the SAME code runs on the browser PWA (localStorage
// backend, byte-identical behavior) and in the packaged iPad app (durable
// encrypted native storage). Rules live in lib/pos/pos-storage-core.
import {
  hydratePosStorage,
  posStorageGet,
  posStorageReadiness,
  posStorageRemove,
  posStorageSet,
} from "@/lib/pos/pos-storage";
import { detectRegisterPlatform, shouldRegisterServiceWorker } from "@/lib/pos/register-host-core";
import { normalizeRegisterSwitches, WEB_REGISTERS_OFF_MESSAGE } from "@/lib/pos/register-switches-core";
import { isBuildStale, isPosCacheName, shouldAutoApplyUpdate } from "@/lib/pos/sw-core";
import { buildRejectedReport } from "@/lib/pos/rejected-report-core";
import {
  VERSION_CHECK_KEY,
  parseVersionCheck,
  registerVersionVerdict,
  sanitizeFingerprint,
  serializeVersionCheck,
  type RegisterVersionVerdict,
} from "@/lib/pos/register-fingerprint-core";
import {
  DEFAULT_LOCKDOWN_POLICY,
  guidedAccessGate,
  normalizeLockdownPolicy,
  type IpadLockdownPolicy,
  type NativeStatus,
} from "@/lib/pos/ipad-setup-core";
import { readNativeStatus, setKeepAwake } from "@/lib/pos/greenway-device";
// D161 — offline PIN unlock (owner: "we cant ring a sale if we cant get past
// the pin unlock page"). Decisions in offline-unlock-core; WebCrypto + vault
// in offline-unlock.
import {
  cachedDrawerFor,
  offlineApprovalReady,
  offlineFallbackAllowed,
  offlineHealthOf,
  offlineReadiness,
  offlineReasonFor,
  OFFLINE_ROSTER_REFRESH_MS,
  ONLINE_UNLOCK_TIMEOUT_MS,
  type OfflineAuthPayload,
  type OfflineReadiness,
  type OfflineApprovalPurpose,
  type OfflineReason,
  type OfflineRecord,
} from "@/lib/pos/offline-unlock-core";
import {
  armOfflineFromOnline,
  eraseOfflineVault,
  loadOfflineVault,
  noteOfflineClock,
  noteOfflineDrawer,
  refreshOfflineRoster,
  verifyOfflinePin,
} from "@/lib/pos/offline-unlock";
import { VOID_REASON_PRESETS, buildVoidSlipHtml } from "@/lib/pos/void-sale-core";
import {
  addSaleToBook,
  entryFromSalePayload,
  findBookSale,
  markReturned,
  markVoided,
  offlineLineBlock,
  offlineReturnCheck,
  offlineVoidRefundMinor,
  offlineVoidCheck,
  parseSaleBook,
  validateReversalPayload,
  type PosReversalPayload,
  type SaleBookEntry,
} from "@/lib/pos/offline-reversal-core";
import { outageWarning } from "@/lib/pos/outage-resilience-core";
import {
  offlineTillMessage,
  validateTillPayload,
  type OfflineTillPin,
  type PosTillPayload,
} from "@/lib/pos/offline-till-core";
import {
  atmDropSuccessMessage,
  atmWitnessCheck,
  normalizeAtmDropSettings,
  parseTwentiesInput,
  type AtmDropSettings,
} from "@/lib/registers/atm-drop-core";
import { DROP_BILL_FIELDS, DROP_HOW_TO, dropBillsWords, parseDropBills, type DropBillKey } from "@/lib/registers/drop-bills-core";
import { CUSTOMER_RETURN_REASONS } from "@/lib/inventory/disposition-core";
import type { PickupQueueEntry } from "@/lib/pos/pickup-core";
import {
  exactPickupMatch,
  pickupMatchesSearch,
  REGISTER_CANCEL_REASONS,
  type PickupDetailLine,
} from "@/lib/pos/pickup-detail-core";
import {
  nextRegisterStep,
  pickupSteps,
  registerAdvanceLabel,
  type RegisterAdvanceTarget,
} from "@/lib/pos/pickup-progress-core";
import { useSocketScanner } from "@/lib/pos/use-socket-scanner";
import { emptyWedgeState, wedgeKey, type WedgeState } from "@/lib/pos/wedge-scan-core";
import {
  matchReceiptName,
  parseReturnLookupInput,
  receiptCodeFromScan,
  returnLookupHint,
  RETURN_INPUT_MAX_CHARS,
} from "@/lib/pos/return-scan-core";
import type { MemberHistory } from "@/lib/pos/member-history-core";
import {
  statusLabel,
  historyRequestPath,
  readHistoryResponse,
  HISTORY_WINDOW_DAYS,
  HISTORY_SEARCH_DEBOUNCE_MS,
  type TransactionRow,
} from "@/lib/pos/transaction-history-core";
import {
  normalizePosReturnPolicy,
  returnPolicyShortLabel,
  returnPolicySummary,
  WALK_IN_SALE_LABEL,
} from "@/lib/pos/return-policy-core";
import type { PosLoyaltyGrant } from "@/lib/pos/register-loyalty-core";
import { buildDayReportSlipHtml, type DaySummary, type DrawerDaySummary, type RefundSummary } from "@/lib/pos/day-report-core";
import { medalFor } from "@/lib/pos/leaderboard-core";
import {
  LAST_RECEIPT_KEY,
  HELD_SALE_KEY,
  ageLabel,
  holdFromCart,
  noSaleBlockReason,
  parseHeldSale,
  parseLastReceipt,
  rebuildHeldCart,
  serializeHeldSale,
  serializeLastReceipt,
  startSaleBlockReason,
  type HeldSale,
} from "@/lib/pos/register-polish-core";
import {
  ACTIVE_SALE_KEY,
  evaluateResume,
  parseActiveSale,
  serializeActiveSale,
  snapshotFromSale,
  type ActiveSaleSnapshot,
  type ResumableVerdict,
} from "@/lib/pos/active-sale-resume-core";
import type { PosCardCapture } from "@/lib/pos/medical-pos-core";
import { pacificDayKey } from "@/lib/reports/timezone";
import { PriceLookupScreen, SaleFlow, type PosMemberHit } from "./SaleFlow";
import { RegisterBreakModal } from "./RegisterBreakModal";
import { RegisterLunchDue, RegisterMealQuestion } from "./RegisterMeal";
import { breakReasonLabel, type BreakRequest } from "@/lib/staffing/break-clock-core";
import { parseProductDetailsResponse, type ProductDetailsFn } from "@/lib/pos/product-detail-view-core";
// D170 O11 — lot details saved on the iPad so the info card works offline.
import {
  cachedLotDetails,
  lotDetailsKey,
  LOT_DETAILS_WARM_INTERVAL_MS,
  nextLotDetailsToWarm,
  parseLotDetailsCache,
  putLotDetails,
  serializeLotDetailsCache,
} from "@/lib/pos/lot-details-cache-core";
import { priceLookupUnavailableReason } from "@/lib/pos/price-lookup-core";
import {
  OUTBOX_ENDPOINT,
  addToOutbox,
  classifyOutboxAttempt,
  dismissOutboxFailed,
  dueOutboxEntries,
  emptyOutbox,
  outboxStatusLine,
  parseOutbox,
  settleOutboxEntry,
  type Outbox,
  type OutboxKind,
} from "@/lib/pos/deferred-outbox-core";
import {
  MEMBER_BOOK_MAX_PAGES,
  adjustBookPoints,
  bookRow,
  offlineRewardGrant,
  bookHistorySummary,
  matchFromBook,
  memberBookDue,
  parseBookPage,
  parseMemberBook,
  searchMemberBook,
  type BookRow,
  type BookTier,
  type MemberBook,
} from "@/lib/pos/member-book-core";
import { rebuildOrderCart, type LoadedOrderLine } from "@/lib/pos/order-to-cart-core";
import { menuRefreshFailureMessage } from "@/lib/pos/pos-menu-transport-core";
import { rulesForSale, shouldAutoRefreshMenu } from "@/lib/pos/register-promo-day-core";

// D241 — host platform never changes while the page is open.
const noopSubscribe = () => () => {};

// ---------------------------------------------------------------------------
// Local storage keys (device-scoped; every durable fact lives server-side)
// ---------------------------------------------------------------------------

// The device pairing key is no longer named here: Phase 1.2 moved that value
// out of general storage and into `pos-secure-store`, which owns the literal
// (`WEB_PAIRING_KEY`) so the browser build keeps reading exactly what it always
// saved. The shell reaches it through loadPairing()/savePairing() only.
const LS_QUEUE = "gw-pos-queue"; // serialized offline queue
const LS_SEQ = "gw-pos-seq"; // last used sequence (monotonic)
const LS_MENU = "gw-pos-menu"; // cached PosMenuBundle (offline sales use the last download)
const LS_MEMBER_BOOK = "gw-pos-member-book"; // D170 O15: encrypted member book for offline loyalty
const LS_FIX_INDEX = "gw-pos-fix-index"; // D170 O9: encrypted lot index so Fix & sell works offline
const LS_PICKUP_BOOK = "gw-pos-pickup-book"; // D170 O14: encrypted pickup orders for offline hand-off
const LS_SALE_BOOK = "gw-pos-sale-book"; // D170 O2/O3: this iPad's recent sales, for offline voids and returns
const LS_DAY_TALLY = "gw-pos-day-tally"; // D170 O6: today's sale totals for a provisional offline X
const LS_OUTBOX = "gw-pos-outbox"; // D170 O7/O8: stock flags + emailed receipts waiting to send
// B17 — LAST_RECEIPT_KEY ("gw-pos-last-receipt") and HELD_SALE_KEY
// ("gw-pos-held-sale") are defined in register-polish-core next to their
// serialize/parse validators so the key and the shape can never drift apart.

const IDLE_LOCK_MS = 2 * 60 * 1000; // auto-lock after 2 minutes of inactivity

/**
 * SLICE 10 — print a slip without leaving the register.
 *
 * Every one of these paths used to set `window.location.href` to a
 * `starpassprnt://` URL, which made iOS switch to Star's PassPRNT app and then
 * try to navigate back. The owner's instruction was that the budtender must
 * never be thrown out of the app, so they now go through the StarXpand bridge,
 * which prints over Bluetooth in-process and only falls back to the app switch
 * when there is genuinely no native path.
 *
 * `openDrawer` is passed through UNCHANGED at every call site — the drawer
 * rules (reprints and reports never pop it; voids, refunds, pickups and
 * no-sales do) are deliberate and audited, so this helper does not get an
 * opinion about them.
 *
 * Returns a message to show, or null when everything worked silently. Printing
 * never blocks: the sale, void or refund is already recorded before this runs.
 */
async function printSlip(
  html: string,
  openDrawer: boolean,
  jobKind: StarPrintJob["jobKind"],
): Promise<string | null> {
  const outcome = await printReceipt({ html, openDrawer, jobKind }, getPairedPrinterIdentifier());
  if (outcome.ok) return outcome.usedFallback ? outcome.message : null;
  return outcome.drawerMayBeShut
    ? `${outcome.message} The drawer did not open.`
    : outcome.message;
}

type DeviceCreds = { deviceId: string; deviceKey: string; name: string; registerId: string | null };

type UnlockedEmployee = {
  id: string;
  fullName: string;
  jobRole: string;
  clockedIn: boolean;
  /**
   * D211 — on a lunch / other break: off the clock (clockedIn is false) but the
   * drawer is still theirs. The clock button becomes "Back from break".
   */
  onBreak?: boolean;
  breakReason?: string | null;
  /** GW-105 — when to say a lunch is due. */
  mealWarnAt?: string | null;
  /** Slice 6 — SAW username ONLY (shown at the medical-verify step). May be null. */
  sawUsername?: string | null;
  /**
   * Fix Phase 6 (G-61, owner D84): open drawers this employee counted in, and
   * the words to show if they try to clock out. The server refuses the
   * clock-out too (toggleClock); this only stops a punch that would fail.
   */
  openDrawerSessionIds?: string[];
  clockOutBlockedMessage?: string | null;
};
type DrawerInfo = { sessionId: string; openedAt: string | null; businessDay: string } | null;

/** D170 O2/O3 — what the void and returns modals use with no server. */
type OfflineReversalApi = {
  find: (receipt: string) => SaleBookEntry | null;
  policy: () => ReturnType<typeof normalizePosReturnPolicy>;
  submit: (
    pin: string,
    reason: OfflineReason,
    payload: Omit<PosReversalPayload, "approver" | "offlineReason" | "drawerSessionId">,
    sale: SaleBookEntry,
  ) => Promise<{ ok: true; html: string } | { ok: false; error: string }>;
};

type Screen = "setup" | "locked" | "home";

/**
 * Read this register's pairing.
 *
 * Phase 1.2: the pairing is the one value that identifies this till to the
 * server, so it now goes through `pos-secure-store` (the keychain on the
 * packaged iPad app, unchanged localStorage in the browser) instead of the
 * general storage seam. `loadPairing()` also validates the SHAPE of what it
 * finds, so a half-written credential sends the register to the setup screen
 * rather than letting it post sales with a key the server will reject.
 */
function loadCreds(): DeviceCreds | null {
  return loadPairing();
}

export function RegisterShell({
  buildVersion,
  apiBase,
  appFingerprint,
}: {
  buildVersion?: string;
  /**
   * D143 — the source fingerprint this register was BUILT from
   * (register-app/vite.config.ts bakes it into the iPad app; the browser
   * register passes the server's own). Compared with /api/pos/version's
   * fingerprint to show, in bold on the lock screen, whether this iPad runs
   * the newest version. Null = built without one ("cannot verify").
   */
  appFingerprint?: string | null;
  /**
   * AB-1 — where register requests are sent.
   *
   * EMPTY/absent (the browser PWA, and the default) means "same origin",
   * which is byte-for-byte the behavior this shell has always had. The
   * packaged iPad app passes an absolute https origin, because inside the app
   * a relative "/api/pos/..." would resolve to the app bundle instead of the
   * server. Validated by api-base-core; an invalid value safely falls back to
   * same-origin rather than leaving the register unable to talk at all.
   */
  apiBase?: string;
}) {
  // Configure BEFORE the first render finishes so no request can ever be built
  // with the wrong base. This is idempotent and cheap (a URL parse), and it is
  // deliberately NOT in an effect: effects run after paint, and the boot
  // sequence fires requests immediately.
  const apiBaseResult = useMemo(() => configurePosApiBase(apiBase), [apiBase]);

  const [screen, setScreen] = useState<Screen | "loading">("loading");
  const [creds, setCreds] = useState<DeviceCreds | null>(null);
  const [employee, setEmployee] = useState<UnlockedEmployee | null>(null);
  // D211 — the lunch / other break picker (opened from MORE).
  const [breakOpen, setBreakOpen] = useState(false);
  const [breakBusy, setBreakBusy] = useState(false);
  const [breakError, setBreakError] = useState<string | null>(null);
  // GW-105 — the server asked about the meal; `send` clocks out with the answer.
  const [mealAsk, setMealAsk] = useState<{ send: (answer: "yes" | "no") => void } | null>(null);
  const [drawer, setDrawer] = useState<DrawerInfo>(null);
  const [queue, setQueue] = useState<QueuedPosEvent[]>([]);
  const [rejected, setRejected] = useState<QueuedPosEvent[]>([]);
  const [online, setOnline] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  // GW-001 — persistent storage-failure alert. Separate from `banner` so a
  // routine sync message can never overwrite/dismiss a "storage is full"
  // warning; it clears itself only when a persist write SUCCEEDS again.
  const [storageAlert, setStorageAlert] = useState<string | null>(null);
  // Register rotation slice — set when the server definitively refuses this
  // iPad's pairing (revoked / key replaced / malformed). Cleared by any later
  // successful device-authenticated answer, so it can never stick by mistake.
  const [pairingProblem, setPairingProblem] = useState<PairingProblem | null>(null);
  // Bumped by the re-pair screen's "Check again" to re-run the heartbeat now.
  const [pairingRecheck, setPairingRecheck] = useState(0);
  const [saleActive, setSaleActive] = useState(false);
  const [menuBundle, setMenuBundle] = useState<PosMenuBundle | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  // D170 O12: a slow clock for the long-outage warnings (once a minute).
  const [outageNow, setOutageNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setOutageNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  // D133: signature of the deals active right now (day + rule ids), the
  // instant it was taken, and the stale-bundle warning (if any).
  const [promoClock, setPromoClock] = useState<{ sig: string; at: number; warning: string | null }>({
    sig: "",
    at: 0,
    warning: null,
  });
  // R74 S43: latest bundle for callbacks (failure banner, order-load retry).
  const menuBundleRef = useRef<PosMenuBundle | null>(null);
  // B17 — the last frozen receipt snapshot (survives the post-sale auto-lock)
  // and the parked sale, both hydrated from localStorage at boot.
  const [lastReceipt, setLastReceipt] = useState<PosReceiptInput | null>(null);
  // Owner D152 (2026-11-03): the last DRAWER CLOSED slip this iPad printed,
  // kept in memory so MORE can reprint it if the paper jammed or got lost.
  // It holds no money (D153), so keeping it costs nothing.
  const [lastCloseSlip, setLastCloseSlip] = useState<DrawerCloseSlipInfo | null>(null);
  const [heldSale, setHeldSale] = useState<HeldSale | null>(null);
  // B17 — the cart a resumed hold seeds into the next SaleFlow mount.
  const [resumeCart, setResumeCart] = useState<PosCartEntry[] | null>(null);
  // AM-D — a website order loaded into the next sale: cart lines rebuilt
  // against the CURRENT bundle + the order's linked customer pre-attached.
  // Separate from resumeCart on purpose: completing a RESUMED sale consumes
  // the parked hold, and a loaded order must never do that.
  const [loadedCart, setLoadedCart] = useState<PosCartEntry[] | null>(null);
  const [loadedMember, setLoadedMember] = useState<PosMemberHit | null>(null);
  // AM-D2 — when a sale was started by loading a website pickup order, the
  // source order's id. Carried into the sale so the sync supersedes the
  // website order ONLY on completion (never on load). Survives lock/resume.
  const [loadedOrderId, setLoadedOrderId] = useState<string | null>(null);
  // SESSION RESUME — the re-validated parked sale to seed the NEXT SaleFlow
  // mount PAST the age gate (verdict + cart lines + medical card + member).
  // Set only on unlock when a stored snapshot passes re-validation; cleared
  // once consumed (or on start-fresh / cancel / complete).
  const [resumeSnapshot, setResumeSnapshot] = useState<ActiveSaleSnapshot | null>(null);
  // SESSION RESUME — the LIVE resumable state reported up by SaleFlow's
  // onSnapshot. A ref (not state) so reading it inside lock() never needs a
  // re-render and never goes stale between renders.
  /**
   * SLICE 14 — latched the instant a sale is rung up, cleared when a NEW sale
   * begins. While true, parkActiveSale refuses to write a snapshot, so the
   * post-sale idle auto-lock cannot resurrect the finished customer's cart and
   * verdict on the next unlock.
   *
   * Deliberately a ref, not state: parkActiveSale runs from the pagehide and
   * visibilitychange handlers where a re-render is not guaranteed, and a stale
   * closure over a state value would reintroduce the exact bug.
   */
  const saleCompletedRef = useRef(false);
  const activeSaleRef = useRef<{
    verdict: ResumableVerdict | null;
    cart: PosCartEntry[];
    medicalCard: PosCardCapture | null;
    member: PosMemberHit | null;
  } | null>(null);
  // B17 — no-sale modal visibility (manager PIN approval happens inside).
  const [noSaleOpen, setNoSaleOpen] = useState(false);
  // B21 — register-side till action in progress (count-in / drop / blind close).
  // Slice 31 adds "swap": the manager-approved change trade with the safe.
  const [tillMode, setTillMode] = useState<"open" | "drop" | "close" | "swap" | null>(null);
  // Fix Phase 6 (G-62, owner D85): this register's standard float (from the
  // unlock), for the count-in warning. null = unknown, no warning.
  const [standardFloatMinor, setStandardFloatMinor] = useState<number | null>(null);
  // D161 — offline unlock readiness for the lock-screen chip (recomputed on a
  // timer and after every roster refresh; the vault itself is in the keychain).
  const [offlineReady, setOfflineReady] = useState<OfflineReadiness | null>(null);
  const [offlineTick, setOfflineTick] = useState(0);
  const [offlineApprovalOk, setOfflineApprovalOk] = useState(false);
  // B22 — X/Z day report modal (manager PIN inside).
  const [dayReportOpen, setDayReportOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false); // B27
  const [returnsOpen, setReturnsOpen] = useState(false); // AM-C
  // D198d - a receipt code scanned on the home screen; ReturnsModal opens with
  // it already looked up. Null = opened by hand from the menu / home button.
  const [returnsPrefill, setReturnsPrefill] = useState<string | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false); // B34
  const [printerSetupOpen, setPrinterSetupOpen] = useState(false); // SLICE 11
  /**
   * SLICE 11 — the one-line printer status under the MORE menu item.
   *
   * Held in state, not read inline during render: reading device storage while
   * rendering would differ between the server pass and the first client pass.
   * It is seeded on mount and refreshed when the setup screen closes, which are
   * the only moments the pairing can change.
   */
  const [printerNote, setPrinterNote] = useState<string>(
    "Choose which printer this till prints to",
  );
  const [pickupOpen, setPickupOpen] = useState(false); // B28
  // B28 — live count of website pickup orders (polled while unlocked+online).
  const [pickupCount, setPickupCount] = useState<number | null>(null);
  // B30 — whether the server's email provider is configured (checked once
  // after creds bind; null = unknown). Gates the email-receipt option.
  const [emailReceiptReady, setEmailReceiptReady] = useState<boolean | null>(null);
  // B44 — per-device display mode (localStorage, like favorites). Dark is
  // the default; hydrated in the boot effect below.
  const [theme, setTheme] = useState<PosTheme>("dark");
  // Slice 5 — per-device MEDICAL TEST MODE (localStorage, like theme). When
  // ON, the cached/loaded menu bundle's medical.endorsed is forced true so the
  // owner can rehearse a tax-free medical sale before DOH actually endorses the
  // store. Fully reversible, never touches the server/DB, defaults OFF, and a
  // loud banner shows whenever it is active. Hydrated in the boot effect below.
  const [medicalTestMode, setMedicalTestMode] = useState<boolean>(false);
  // AN-0 — a new build's service worker parked in the "waiting" state
  // (null = up to date). Surfaced on the home screen; AN-1 additionally
  // auto-applies it on the LOCK screen (no cashier mid-sale there).
  const [updateWaiting, setUpdateWaiting] = useState<ServiceWorker | null>(null);
  // AN-1 — the server's CURRENT deploy version, polled while locked. Null
  // until the first successful probe; compared to our baked-in buildVersion
  // via isBuildStale (dev on either side never reads as stale).
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  // D143 — the live server's register fingerprint (null until the first
  // probe answers) and the last time it CONFIRMED this app is the newest
  // (persisted under gw-pos-version-check, only for this exact fingerprint).
  const [serverFingerprint, setServerFingerprint] = useState<string | null>(null);
  const [versionConfirmedAt, setVersionConfirmedAt] = useState<number | null>(null);
  // D145/D146 — the iPad's own status (native app only; null in a browser)
  // and the owner's lockdown policy (delivered on every heartbeat).
  const [nativeStatus, setNativeStatus] = useState<NativeStatus | null>(null);
  // D241 — is this copy running in a web browser (not the iPad app)? Read
  // after mount (window), same rule the service worker uses.
  // D241 — the host never changes while the page is open, so a no-op subscribe
  // is enough; the server snapshot is "not web" (nothing is gated before mount).
  const isWebRegister = useSyncExternalStore(
    noopSubscribe,
    () => detectRegisterPlatform(window.location) === "web",
    () => false,
  );
  const [lockdownPolicy, setLockdownPolicy] = useState<IpadLockdownPolicy>(DEFAULT_LOCKDOWN_POLICY);
  const seqRef = useRef(0);
  const queueRef = useRef<QueuedPosEvent[]>([]);
  // GW-027 — mirror of the rejected list for flush() (same pattern as
  // queueRef), plus the last count actually REPORTED to the server so a
  // change (new rejection, or rows restored from storage on boot) triggers
  // a report even when the outgoing queue is empty.
  const rejectedRef = useRef<QueuedPosEvent[]>([]);
  const lastReportedRejectedRef = useRef<number | null>(null);
  const flushingRef = useRef(false);
  // D170 O7/O8 — the send-later outbox (stock flags, emailed receipts made
  // offline). Storage is the source of truth; the state only drives the
  // home-screen status line.
  const [outbox, setOutbox] = useState<Outbox>(() => emptyOutbox());
  const outboxFlushingRef = useRef(false);
  // D170 O15 — the member book (encrypted store). Kept in a ref: it is large
  // and nothing renders from it directly.
  const memberBookRef = useRef<MemberBook | null>(null);
  // D170 O15b — rewards minted offline this session: redemptionId → whose
  // points and how many, so Remove gives them back locally (the server never
  // saw them).
  const offlineGrantsRef = useRef(new Map<string, { customerId: string; points: number }>());
  const memberBookBusyRef = useRef(false);
  // D170 O9 — the Fix & sell lot index (encrypted store), kept in a ref.
  const fixIndexRef = useRef<FixIndex | null>(null);
  const fixIndexBusyRef = useRef(false);
  // D170 O14 — the pickup book (encrypted store): the queue as last read and
  // a read-only pack per order, so waiting orders can be handed over offline.
  const pickupBookRef = useRef<PickupBook | null>(null);
  const pickupPacksBusyRef = useRef(false);
  /** Orders the saved book can show offline (null = no book saved yet). */
  const [offlinePickupCount, setOfflinePickupCount] = useState<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // SESSION RESUME — the unlocked employee's display name, mirrored to a ref so
  // the stable lock() callback can stamp it onto a parked snapshot without a
  // dependency on employee (which would re-arm the idle timer every render).
  const employeeNameRef = useRef<string>("");
  // AM-D2 — mirror the loaded source order id to a ref so parkActiveSale can
  // stamp it onto a parked snapshot without re-arming the idle timer.
  const loadedOrderIdRef = useRef<string | null>(null);

  // ── boot: restore creds + queue ──
  // Mount-time hydration from the storage seam (an external store). The
  // one-time setState burst here is intentional: SSR cannot read device
  // storage, the component renders a "loading" screen until this runs, and
  // reading it in a useState initializer would cause a hydration mismatch.
  //
  // PHASE 1.1 — these setState calls now happen inside the hydrate callback
  // rather than synchronously in the effect body, so the
  // react-hooks/set-state-in-effect rule no longer applies and its
  // suppression has been removed (eslint flagged the directive as unused,
  // which is exactly the signal that the async boot landed correctly).
  useEffect(() => {
    // Guards the async hydration below: if the register unmounts while the
    // durable store is still being read, the late resolve must not setState
    // on a dead tree.
    let cancelled = false;
    // POS B11 — register the tiny shell service worker so the Home-Screen
    // app boots offline. Scoped to "/pos" so it never collides with the
    // admin push worker (push-sw.js at scope "/"): a controlled /pos page
    // still routes ALL of its fetches — including /_next/static assets —
    // through this worker, and it never intercepts /api/* (see
    // public/pos-sw.js). Best-effort: registration failure (private mode,
    // old iPadOS) leaves the register fully online-only.
    // AN-0 — the worker is now versioned per deploy (served by
    // /pos-sw.js/route.ts with the commit SHA in its cache names). After
    // registering, watch for a WAITING worker: that's a new build parked
    // behind the running one (it no longer auto-activates — sw-core removed
    // install-time skipWaiting so an update can never land mid-sale). The
    // home screen offers it as an "Update available" banner; accepting posts
    // SKIP_WAITING and the controllerchange listener below reloads once.
    // CAPACITOR PHASE 0.3 — the packaged iPad app must NOT do any of this.
    // /pos-sw.js is a Next.js route, so inside the app bundle it does not
    // exist and 404s on every launch; and on Android's https://localhost a
    // worker WOULD install and could serve a cached shell in front of an
    // App-Store-installed update. The register would then be running code the
    // owner believes was replaced. shouldRegisterServiceWorker() is false only
    // for the two Capacitor origins, so the browser PWA is untouched.
    if ("serviceWorker" in navigator && shouldRegisterServiceWorker(window.location)) {
      navigator.serviceWorker
        .register("/pos-sw.js", { scope: "/pos" })
        .then((reg) => {
          if (reg.waiting) setUpdateWaiting(reg.waiting);
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              // "installed" WITH an active controller = an update is parked
              // (first-ever install has no controller and needs no banner).
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                setUpdateWaiting(reg.waiting);
              }
            });
          });
          // Belt-and-braces: also ask the browser to check for a new worker
          // now (it otherwise checks on navigation, which a standalone PWA
          // that never navigates may not trigger for a long time).
          reg.update().catch(() => {});
        })
        .catch(() => {});
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        // The waiting worker took over (we posted SKIP_WAITING) — reload once
        // so the shell + assets come from the new build's caches.
        window.location.reload();
      });
    }
    // PHASE 1.1 — fill the storage mirror BEFORE reading a single value.
    //
    // The reads below are synchronous (they always were), but the durable
    // backend underneath the seam is asynchronous on the packaged iPad app.
    // Reading before hydration finishes would look exactly like "nothing
    // saved" — and for the queue that means "no pending sales", which would
    // start a fresh queue and orphan real money. So the whole boot body waits
    // for the mirror. On the browser PWA the localStorage backend resolves in
    // the same tick, so this is a no-op there and the register behaves exactly
    // as it always has.
    // The secure store is hydrated ALONGSIDE the general one, and both must
    // finish before anything reads. `loadCreds()` below reads the pairing
    // synchronously out of the secure mirror; running it early would look
    // exactly like "this register was never set up" and would drop a working
    // till onto the setup screen mid-shift.
    void Promise.all([hydratePosStorage(), hydrateSecureStore()]).then(([verdict]) => {
      if (cancelled) return;
      bootFromStorage(verdict);
    });
    /** Everything that reads storage. Runs once the mirror is filled. */
    function bootFromStorage(verdict: ReturnType<typeof posStorageReadiness>) {
    const c = loadCreds();
    const parsed = parseQueue(posStorageGet(LS_QUEUE));
    const seqStored = Number(posStorageGet(LS_SEQ) ?? "0");
    seqRef.current = highestSequence(parsed.queue, Number.isFinite(seqStored) ? seqStored : 0);
    setQueue(parsed.queue.filter((r) => !r.rejectedReason));
    setRejected(parsed.queue.filter((r) => !!r.rejectedReason));
    if (parsed.droppedRows > 0) {
      setBanner(`${parsed.droppedRows} corrupted queue row(s) were dropped on startup — check recent activity in the back office.`);
    }
    setCreds(c);
    setScreen(c ? "locked" : "setup");
    setOnline(navigator.onLine);
    // B17 — last receipt + held sale survive restarts; validators return
    // null on any corruption so a bad blob can never garbage-print.
    setLastReceipt(parseLastReceipt(posStorageGet(LAST_RECEIPT_KEY)));
    setHeldSale(parseHeldSale(posStorageGet(HELD_SALE_KEY)));
    // B44 — per-device display mode (parseTheme degrades corruption to dark).
    setTheme(parseTheme(posStorageGet(THEME_KEY)));
    // SLICE 11 — the MORE-menu printer line. Read here, with every other
    // storage read, because the pairing lives on this device and SSR cannot
    // see it; reading it during render would be a hydration mismatch.
    setPrinterNote(describePairing(getPairedPrinter()));
    // Slice 5 — per-device medical test mode (parseMedicalTestMode fails safe
    // to OFF on any corruption, so a bad blob can never silently drop real tax).
    setMedicalTestMode(parseMedicalTestMode(posStorageGet(MEDICAL_TESTMODE_KEY)));
    // D170 O7/O8 — anything that was waiting to send survives a restart.
    setOutbox(parseOutbox(posStorageGet(LS_OUTBOX)));
    // D170 O15 — the saved member book (null = not downloaded yet).
    memberBookRef.current = parseMemberBook(posStorageGet(LS_MEMBER_BOOK));
    // D170 O9 — the saved Fix & sell lot index (null = not downloaded yet).
    fixIndexRef.current = parseFixIndex(posStorageGet(LS_FIX_INDEX));
    // D170 O14 — the saved pickup book (null = not saved yet).
    {
      const pb = parsePickupBook(posStorageGet(LS_PICKUP_BOOK));
      pickupBookRef.current = pb;
      setOfflinePickupCount(pb ? offlineQueue(pb).length : null);
    }
    // D143 — the last confirmed "newest version" for THIS build (a rebuilt
    // app never inherits the old build's green).
    setVersionConfirmedAt(parseVersionCheck(posStorageGet(VERSION_CHECK_KEY), appFingerprint));
    // Cached menu bundle (offline sales use the last download until refresh).
    try {
      const rawMenu = posStorageGet(LS_MENU);
      if (rawMenu) {
        const cached = JSON.parse(rawMenu) as PosMenuBundle;
        if (cached && Array.isArray(cached.products)) {
          setMenuBundle(cached);
          menuBundleRef.current = cached;
          // Slice A-06 (OD-40): the owner hid register test mode on
          // /admin/medical ⇒ a stored ON flag is switched OFF (the persist
          // effect then stores "off"). No cached bundle ⇒ the first download decides.
          if (medicalTestModeMustTurnOff(cached, true)) setMedicalTestMode(false);
        }
      }
    } catch {
      // Corrupted cache — the online refresh replaces it.
    }
    // PHASE 1.1 — if a value the register cannot do without was unreadable,
    // say so in plain English. readinessVerdict decides whether that is
    // merely informational (a preference) or a stop-selling condition (the
    // queue or the pairing); the banner is the same one the shell already
    // uses for dropped queue rows.
    if (verdict.message) setBanner(verdict.message);
    }
    return () => {
      cancelled = true;
    };
    // appFingerprint is a build-time constant (Vite define / server env); boot runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── B44: apply + persist the display mode ──
  // The attribute lives on <html> so the ONE globals.css override block
  // (html[data-pos-theme="light"]) re-tints every --pos-* token at once.
  // Removed on unmount so navigating away never leaves the attribute behind.
  useEffect(() => {
    document.documentElement.setAttribute("data-pos-theme", theme);
    // PHASE 1.1 — do NOT persist while the register is still loading. The
    // durable store is read asynchronously now, so this effect fires once with
    // the DEFAULT theme before the saved one has arrived. Writing here would
    // overwrite the budtender's saved choice with "dark" and then read that
    // back — the setting would silently reset on every launch. The same guard
    // the queue effect below already uses. (The attribute above is still
    // applied immediately so the screen never flashes the wrong palette.)
    if (screen === "loading") return;
    try {
      posStorageSet(THEME_KEY, theme);
    } catch {
      // Best-effort — a full disk just means the choice doesn't survive restart.
    }
    return () => {
      document.documentElement.removeAttribute("data-pos-theme");
    };
  }, [theme, screen]);

  // ── Slice 5: persist the per-device medical test-mode flag ──
  useEffect(() => {
    // PHASE 1.1 — same guard as the theme effect above. Persisting the default
    // OFF before the saved value has been read would silently clear medical
    // test mode on every launch, which is worse than a cosmetic reset: a
    // register the owner believes is in test mode would be ringing REAL sales.
    if (screen === "loading") return;
    try {
      posStorageSet(MEDICAL_TESTMODE_KEY, serializeMedicalTestMode(medicalTestMode));
    } catch {
      // Best-effort — a full disk just means the choice doesn't survive restart.
    }
  }, [medicalTestMode, screen]);

  // ── AN-1: lock-screen update pump ──
  // The owner's real pain: an installed iPad register NEVER picked up a new
  // deploy — restarting Safari/the iPad, clearing cache, rotating the key all
  // failed, because a standalone PWA that never navigates may not re-check
  // its service worker for a very long time. The lock screen is the safe
  // moment to fix that (no cashier is mid-sale), so while LOCKED we:
  //   1. ask the registration to check for a new worker (reg.update()), and
  //   2. probe /api/pos/version (unauthenticated, no-store) so the register
  //      KNOWS when its running build is stale even if the SW check stalls.
  // Repeats every 60s while locked; stops the moment the register unlocks.
  useEffect(() => {
    if (screen !== "locked") return;
    let cancelled = false;
    const check = () => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .getRegistration("/pos")
          .then((reg) => reg?.update().catch(() => {}))
          .catch(() => {});
      }
      posFetch("/api/pos/version", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { version?: unknown; fingerprint?: unknown } | null) => {
          if (!cancelled && body && typeof body.version === "string") {
            setServerVersion(body.version);
          }
          // D143 — the fingerprint verdict. A match is remembered (with the
          // time) so the green banner survives an outage or an offline restart.
          const serverFp = body ? sanitizeFingerprint(body.fingerprint) : null;
          if (!cancelled && serverFp) {
            setServerFingerprint(serverFp);
            const mine = sanitizeFingerprint(appFingerprint);
            if (mine && mine === serverFp) {
              const at = Date.now();
              setVersionConfirmedAt(at);
              try {
                posStorageSet(VERSION_CHECK_KEY, serializeVersionCheck(mine, at));
              } catch {
                // Preference only.
              }
            } else {
              setVersionConfirmedAt(null);
            }
          }
        })
        .catch(() => {
          // Offline / unreachable — staleness simply stays unknown.
        });
    };
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [screen, appFingerprint]);

  // ── D145/D146: the iPad's own status + keep-awake ──
  // Native app only (readNativeStatus answers null in a browser). Read every
  // 60 s so the back office sees Guided Access / Low Power / charging, and
  // apply the owner's keep-awake policy each time (iOS can reset it).
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      if (lockdownPolicy.keepAwake) await setKeepAwake(true);
      const st = await readNativeStatus();
      if (!cancelled) setNativeStatus(st);
    };
    void poll();
    const t = setInterval(() => void poll(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [lockdownPolicy.keepAwake]);

  // AN-1 — auto-apply a parked worker while LOCKED. shouldAutoApplyUpdate is
  // lock-screen-only by contract (sw-core self-tested): locked means no sale
  // in progress, and a held sale survives the reload in localStorage (B17).
  // The controllerchange listener registered at boot performs the one reload.
  useEffect(() => {
    if (updateWaiting && shouldAutoApplyUpdate(screen, true)) {
      updateWaiting.postMessage({ type: "SKIP_WAITING" });
    }
  }, [screen, updateWaiting]);

  // AN-1 — the escape hatch the owner asked for: one tap that GUARANTEES the
  // next boot is the server's current build. Unregisters the /pos worker,
  // deletes every gw-pos-* cache (isPosCacheName — the admin push worker is
  // never touched), then reloads; the reload re-registers a fresh worker at
  // boot. Best-effort at every step so a partial failure still reloads.
  const forceRefresh = useCallback(() => {
    void (async () => {
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration("/pos");
          if (reg) await reg.unregister();
        }
      } catch {
        // Keep going — the cache sweep + reload still help.
      }
      try {
        if (typeof caches !== "undefined") {
          const names = await caches.keys();
          await Promise.all(names.filter((n) => isPosCacheName(n)).map((n) => caches.delete(n)));
        }
      } catch {
        // Best-effort.
      }
      window.location.reload();
    })();
  }, []);

  // ── persist queue on change (and mirror into the ref flush() reads) ──
  // GW-001 — setItem THROWS on quota exhaustion (long offline stretch, iOS
  // storage pressure, Safari private mode); an uncaught throw here unmounts
  // the React tree and white-screens the register on EVERY queue change. The
  // in-memory queue must keep serving; the human gets a persistent alert
  // because a restart would lose whatever could not be saved.
  useEffect(() => {
    queueRef.current = queue;
    rejectedRef.current = rejected;
    if (screen === "loading") return;
    try {
      posStorageSet(LS_QUEUE, serializeQueue([...queue, ...rejected]));
      posStorageSet(LS_SEQ, String(seqRef.current));
      // Synchronizing FROM an external system (localStorage write outcome)
      // INTO React state — the allowed direction; the functional form makes
      // the success path a no-op render unless an alert is actually cleared.
      /* eslint-disable-next-line react-hooks/set-state-in-effect */
      setStorageAlert((prev) => (prev === storageFailureAlert("queue") ? null : prev));
    } catch {
      setStorageAlert(storageFailureAlert("queue"));
    }
  }, [queue, rejected, screen]);

  // ── persist device credentials (GW-001) ──
  // ONE guarded write path for the device pairing. GW-001: the provisioning
  // write was the third unguarded setItem in this file — quota exhaustion
  // must never unmount the shell; the alert warns the pairing won't survive
  // a restart.
  const persistCreds = useCallback((c: DeviceCreds) => {
    // Phase 1.2 — the pairing goes to the secure store, which validates it,
    // never logs it, and (on the packaged app) keeps it in the iPad keychain
    // pinned to this device only. It reports failure by return value rather
    // than by throwing, so provisioning can never unmount the shell.
    if (!savePairing(c)) {
      setStorageAlert(storageFailureAlert("device"));
      return;
    }
    const alert = secureStoreWriteAlert();
    setStorageAlert((prev) => (alert ?? (prev === storageFailureAlert("device") ? null : prev)));
  }, []);

  // ── enqueue + flush ──
  const enqueue = useCallback(
    (eventType: PosEventType, payload: Record<string, unknown>, employeeId: string): string | null => {
      if (!creds?.registerId) return null;
      const clientUuid = crypto.randomUUID();
      const { envelope, nextSequence } = buildEnvelope({
        clientUuid,
        deviceId: creds.deviceId,
        registerId: creds.registerId,
        employeeId,
        lastSequence: seqRef.current,
        eventType,
        payload,
        nowIso: new Date().toISOString(),
      });
      seqRef.current = nextSequence;
      setQueue((q) => [...q, envelope]);
      // D170 O6 — every sale and no-sale also lands in today's tally, so a
      // manager can print a provisional X with no internet. Best-effort:
      // the queue above is the record; the tally is a convenience.
      if (eventType === "sale" || eventType === "no_sale") {
        try {
          const next = tallyEvent(parseDayTally(posStorageGet(LS_DAY_TALLY)), {
            day: pacificDayKey(new Date()),
            registerId: creds.registerId,
            eventType,
            clientUuid,
            payload,
          });
          posStorageSet(LS_DAY_TALLY, JSON.stringify(next));
        } catch {
          // Never let the tally touch a sale.
        }
      }
      // D170 O2/O3 — every sale also lands in this iPad's sale book, so a
      // same-day void or a return of it works with no internet. Best-effort.
      if (eventType === "sale") {
        try {
          const entry = entryFromSalePayload(clientUuid, envelope.occurredAt, payload);
          if (entry) {
            const next = addSaleToBook(
              parseSaleBook(posStorageGet(LS_SALE_BOOK)),
              creds.registerId,
              entry,
              normalizePosReturnPolicy(menuBundleRef.current?.returnPolicy),
              Date.now(),
            );
            posStorageSet(LS_SALE_BOOK, JSON.stringify(next));
          }
        } catch {
          // Never let the book touch a sale.
        }
      }
      return clientUuid;
    },
    [creds],
  );

  // D161 — manager approval with the PIN checked on this iPad (server not
  // reachable). Only a fresh manager/lead record can match; the approval is
  // queued as an offline_auth event the server re-judges at sync (still a
  // manager? still active?). The caller queues the approved action itself.
  const approveOffline = useCallback(
    async (
      pin: string,
      purpose: OfflineApprovalPurpose,
      reason: OfflineReason,
    ): Promise<{ ok: true; approver: { id: string; fullName: string } } | { ok: false; error: string }> => {
      if (!offlineApprovalReady(loadOfflineVault(), Date.now())) {
        return { ok: false, error: "Offline — no manager or lead is set up to approve on this iPad. Approval needs a connection." };
      }
      const v = await verifyOfflinePin(pin, { requireApprover: true });
      if (!v.ok) return { ok: false, error: `Offline approval: ${v.message}` };
      enqueue(
        "offline_auth",
        offlineAuthPayload("approval", reason, v.record, v.vault.rosterAt, v.vault.keyId, { purpose }),
        v.record.employeeId,
      );
      // The approver's PIN use is its own audit row; the approved action
      // (no_sale / override) carries the approver id. Nothing about the PIN is queued.
      return { ok: true, approver: { id: v.record.employeeId, fullName: v.record.fullName } };
    },
    [enqueue],
  );

  // D170 O2/O3 — voids and returns with no server, from this iPad's own sale
  // book. A manager/lead PIN is checked here (D161 vault), the reversal is
  // queued (re-run by the real void/return machinery at sync, as of now),
  // the book is marked so nothing is refunded twice, and the slip prints.
  const offlineReversal: OfflineReversalApi = {
    find: (receipt: string) => findBookSale(parseSaleBook(posStorageGet(LS_SALE_BOOK)), receipt),
    policy: () => normalizePosReturnPolicy(menuBundleRef.current?.returnPolicy),
    submit: async (pin, reason, payload, sale) => {
      const appr = await approveOffline(pin, payload.kind === "void" ? "void" : "return", reason);
      if (!appr.ok) return { ok: false, error: appr.error };
      const full: PosReversalPayload = {
        ...payload,
        approver: { employeeId: appr.approver.id, fullName: appr.approver.fullName },
        offlineReason: reason,
        drawerSessionId: drawer?.sessionId ?? null,
      };
      const v = validateReversalPayload(full);
      if (!v.ok) return { ok: false, error: v.errors.join(" ") };
      const queued = enqueue("reversal", full as unknown as Record<string, unknown>, employee?.id ?? appr.approver.id);
      if (!queued) return { ok: false, error: "This iPad is not paired to a register, so nothing was recorded." };
      const book = parseSaleBook(posStorageGet(LS_SALE_BOOK));
      if (book) {
        const next = full.kind === "void" ? markVoided(book, sale.id) : markReturned(book, sale.id, full.line!.index, full.line!.quantity);
        posStorageSet(LS_SALE_BOOK, JSON.stringify(next));
      }
      const rc = menuBundleRef.current ? normalizePosReceiptConfig(menuBundleRef.current.receipt) : null;
      const nowIso = new Date().toISOString();
      const html =
        full.kind === "void"
          ? buildVoidSlipHtml({
              receiptNumber: receiptNumber(sale.id),
              orderNumber: "OFFLINE \u2014 syncs later",
              voidedAtIso: nowIso,
              reason: full.reason ?? "",
              approvedByName: appr.approver.fullName,
              processedByName: full.processedByName,
              refundMinor: full.refundMinor,
              ...(sale.tab ? { tabMinor: sale.totalMinor } : {}),
              lines: sale.lines.map((l) => ({ productName: l.productName, quantity: l.quantity })),
              headerText: rc?.headerText ?? null,
              addressLines: rc ? receiptAddressLines(rc) : [],
            })
          : buildRefundReceiptHtml({
              originalSaleClientUuid: sale.id,
              refundedAtIso: nowIso,
              headerText: rc?.headerText ?? null,
              footerText: rc?.footerText ?? null,
              addressLines: rc ? receiptAddressLines(rc) : [],
              memberLabel: sale.memberLabel ?? WALK_IN_SALE_LABEL,
              lines: [{ productName: full.line!.productName, quantity: full.line!.quantity, refundMinor: full.refundMinor }],
              refundTotalMinor: full.refundMinor,
              disposition: full.disposition ?? "restock",
              reason: full.returnReason ?? "other",
              processedBy: full.processedByName,
              pointsClawed: 0,
            });
      void flush();
      return { ok: true, html };
    },
  };

  // D145 — what this register tells the back office about itself on every
  // heartbeat and flush. A ref so the stable callbacks always read fresh values.
  const healthRef = useRef<() => Record<string, unknown>>(() => ({}));
  useEffect(() => {
    healthRef.current = () => {
      const pendingRows = queueRef.current;
      let oldest: string | null = null;
      for (const r of pendingRows) if (r.queuedAt && (!oldest || r.queuedAt < oldest)) oldest = r.queuedAt;
      let storageOk: boolean | null = null;
      try {
        storageOk = posStorageReadiness().mayRing;
      } catch {
        storageOk = null;
      }
      return {
        fingerprint: appFingerprint ?? null,
        buildVersion: buildVersion ?? null,
        pending: pendingRows.length,
        oldestPendingAt: oldest,
        rejected: rejectedRef.current.length,
        menuFetchedAt: menuBundle?.fetchedAt ?? null,
        storageOk,
        native: nativeStatus,
        // D161 — offline unlock readiness (counts + timestamps only, no secrets).
        offline: offlineHealthOf(loadOfflineVault(), Date.now()),
      };
    };
  });

  const flush = useCallback(async () => {
    if (flushingRef.current || !creds) return;
    flushingRef.current = true;
    try {
      // queueRef mirrors the queue state (kept in sync by the persist effect),
      // so flush() always reads the freshest rows without impure setState tricks.
      const toSend = nextFlushBatch(queueRef.current);
      // GW-027 — every flush also reports the on-device REJECTED rows
      // ({ count, note }) so the back office can see "N rejected rows held on
      // this register" without the rows ever existing server-side. When the
      // queue is empty we still send an empty-batch heartbeat IF the count
      // changed since the last successful report (new rejection, or rows
      // restored from storage on boot) — otherwise skip as before.
      const rejectedReport = buildRejectedReport(rejectedRef.current);
      if (toSend.length === 0 && rejectedReport.count === (lastReportedRejectedRef.current ?? 0)) return;
      const res = await posFetch("/api/pos/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pos-device-id": creds.deviceId,
          "x-pos-device-key": creds.deviceKey,
        },
        body: JSON.stringify({ events: toSend, rejectedReport, health: healthRef.current() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        // Register rotation slice — a definitive device-auth refusal flips
        // the register into its re-pair state (nothing is erased; the queue
        // stays). Any other 401 keeps the old banner behaviour.
        const problem = classifyDeviceAuthFailure(res.status, body?.error);
        if (problem) setPairingProblem(problem);
        else if (res.status === 401) setBanner(body?.error ?? "Device credentials rejected — see a manager.");
        return;
      }
      setPairingProblem(null);
      const { acks, device } = (await res.json()) as {
        acks: PosSyncAck[];
        device?: { name: string; registerId: string | null };
      };
      // GW-002 — self-heal the stored binding on every successful flush: if
      // the server says this device now belongs to a different register,
      // persist the correction immediately (guarded write) so a restart can
      // never resurrect a stale registerId.
      // Register rotation slice — the same self-heal now also picks up a
      // back-office RENAME (refreshedPairing, pure).
      const healed = refreshedPairing(creds, device);
      if (healed) {
        persistCreds(healed);
        setCreds(healed);
      }
      // GW-003 — React updaters must be PURE (React may invoke an updater
      // more than once, and does deliberately in dev Strict Mode); the old
      // code called setRejected/setBanner INSIDE setQueue's updater, so a
      // double-invocation appended the same rejected rows twice — and the
      // persist effect then wrote the duplicates to gw-pos-queue. Fix:
      //  * rejected rows are computed ONCE, outside any updater, from
      //    queueRef.current — exact, because a rejected ack can only match a
      //    row from toSend, which was read from queueRef at flush start, and
      //    nothing else removes rows mid-flight (flushingRef bars concurrent
      //    flushes; enqueues only APPEND);
      //  * setQueue keeps a FUNCTIONAL updater over the freshest state (a
      //    sale enqueued during the fetch await must survive), but the
      //    updater is now PURE — applyAcks is deterministic, so React
      //    re-invoking it is idempotent and there is no side effect to run
      //    twice.
      const rejectedNow = applyAcks(queueRef.current, acks).rejected;
      setQueue((q) => applyAcks(q, acks).remaining);
      if (rejectedNow.length > 0) {
        setRejected((r) => [...r, ...rejectedNow]);
        setBanner(
          `${rejectedNow.length} event(s) were rejected by the server and kept for review: ${rejectedNow[0].rejectedReason ?? ""}`,
        );
      }
      // GW-027 — the server accepted this flush, so the rejected count we
      // sent is now on record; only re-report when it changes again.
      lastReportedRejectedRef.current = rejectedReport.count;
      setLastSyncAt(new Date().toISOString());
    } catch {
      // Network hiccup — queue stays; the interval retries.
    } finally {
      flushingRef.current = false;
    }
  }, [creds, persistCreds]);

  // ── online/offline listeners (reconnect triggers an immediate flush) ──
  useEffect(() => {
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [flush]);

  // ── background flush loop ──
  useEffect(() => {
    if (!creds) return;
    const id = setInterval(() => {
      if (navigator.onLine) void flush();
    }, 15_000);
    return () => clearInterval(id);
  }, [creds, flush]);

  // ── Register rotation slice: pairing heartbeat ──
  // flush() only talks to the server when there is something to send, so an
  // idle register on the lock screen would never learn it was revoked. This
  // sends the same empty-batch heartbeat the setup screen uses to verify a
  // key (server-side last_seen writes are already throttled) once at boot and
  // then every PAIRING_HEARTBEAT_MS while online. Its answer:
  //   - 401 with an exact device-auth error → re-pair state;
  //   - 200 → clears any problem and self-heals name + register binding;
  //   - anything else (offline, 5xx, wrong server) → ignored.
  useEffect(() => {
    if (!creds || !online) return;
    let cancelled = false;
    const check = async () => {
      try {
        const res = await posFetch("/api/pos/sync", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-pos-device-id": creds.deviceId,
            "x-pos-device-key": creds.deviceKey,
          },
          body: JSON.stringify({ events: [], health: healthRef.current() }),
        });
        const body = (await res.json().catch(() => null)) as
          | { device?: { name?: unknown; registerId?: unknown }; error?: unknown; lockdown?: unknown }
          | null;
        if (cancelled) return;
        if (!res.ok) {
          const problem = classifyDeviceAuthFailure(res.status, body?.error);
          if (problem) setPairingProblem(problem);
          return;
        }
        setPairingProblem(null);
        // D146 — the owner's lockdown policy rides every heartbeat answer.
        if (body && body.lockdown) setLockdownPolicy(normalizeLockdownPolicy(body.lockdown));
        const healed = refreshedPairing(creds, body?.device);
        if (healed) {
          persistCreds(healed);
          setCreds(healed);
        }
      } catch {
        // Offline / unreachable — not a verdict on the pairing.
      }
    };
    const t0 = setTimeout(() => void check(), 0);
    const t1 = setInterval(() => void check(), PAIRING_HEARTBEAT_MS);
    return () => {
      cancelled = true;
      clearTimeout(t0);
      clearInterval(t1);
    };
  }, [creds, online, persistCreds, pairingRecheck]);

  // ── D161: offline unlock roster refresh ──
  // Every OFFLINE_ROSTER_REFRESH_MS while online (and at boot / reconnect),
  // ask who may still unlock this iPad offline. Only a POSITIVE answer changes
  // the vault (purges fired employees, changed PINs, an owner reset); a
  // network error or 5xx leaves it untouched so a flaky connection can never
  // lock the counter out. A definitive pairing refusal erases the vault: a
  // revoked iPad must not unlock offline either.
  useEffect(() => {
    if (!creds || !online) return;
    let cancelled = false;
    const run = async () => {
      const r = await refreshOfflineRoster(creds);
      if (cancelled) return;
      if (r.kind === "ok") {
        if (r.reason && r.removed > 0) setBanner(r.reason);
      } else if (r.kind === "refused" && classifyDeviceAuthFailure(r.status, r.error)) {
        await eraseOfflineVault();
      }
      setOfflineTick((n) => n + 1);
    };
    const t0 = setTimeout(() => void run(), 1_500);
    const t1 = setInterval(() => void run(), OFFLINE_ROSTER_REFRESH_MS);
    return () => {
      cancelled = true;
      clearTimeout(t0);
      clearInterval(t1);
    };
  }, [creds, online]);

  // Lock-screen readiness chip + the home screen's offline-approval flag:
  // recomputed every minute (records expire by time) and after anything that
  // changes the vault (roster refresh, screen change, going offline).
  useEffect(() => {
    if (screen !== "locked" && screen !== "home") return;
    const compute = () => {
      const v = loadOfflineVault();
      const now = Date.now();
      setOfflineReady(offlineReadiness(v, now));
      setOfflineApprovalOk(offlineApprovalReady(v, now));
    };
    const t0 = setTimeout(compute, 0);
    const t1 = setInterval(compute, 60_000);
    return () => {
      clearTimeout(t0);
      clearInterval(t1);
    };
  }, [screen, offlineTick, online]);

  // ── menu bundle: refresh when online, cache for offline sales ──
  const refreshMenu = useCallback(async (): Promise<PosMenuBundle | false> => {
    if (!creds || menuLoading) return false;
    setMenuLoading(true);
    try {
      const res = await posFetch("/api/pos/menu", {
        headers: {
          "x-pos-device-id": creds.deviceId,
          "x-pos-device-key": creds.deviceKey,
        },
      });
      if (!res.ok) {
        // R74 S43: never fail silently - a stale cache looked like "the
        // Cultivera products are not sellable" and emptied loaded orders.
        setBanner(menuRefreshFailureMessage(res.status, menuBundleRef.current?.products.length ?? null));
        return false;
      }
      const bundle = (await res.json()) as PosMenuBundle;
      if (!bundle || !Array.isArray(bundle.products)) {
        setBanner(menuRefreshFailureMessage(res.status, menuBundleRef.current?.products.length ?? null));
        return false;
      }
      setMenuBundle(bundle);
      menuBundleRef.current = bundle;
      // Slice A-06 (OD-40): every fresh menu carries the owner's switch. If
      // test mode is hidden (or the store is now really endorsed), a register
      // that had it ON switches it OFF here; the persist effect stores "off".
      // Owner: "so that real sales cant be rung in as a test medical sale."
      if (medicalTestModeMustTurnOff(bundle, true)) setMedicalTestMode(false);
      try {
        posStorageSet(LS_MENU, JSON.stringify(bundle));
      } catch {
        // Cache write failure is non-fatal — the in-memory bundle still works.
      }
      return bundle;
    } catch {
      // Offline — the cached bundle (loaded below) covers the sale. Say so.
      setBanner(menuRefreshFailureMessage(null, menuBundleRef.current?.products.length ?? null));
      return false;
    } finally {
      setMenuLoading(false);
    }
  }, [creds, menuLoading]);

  // ── D133: promo clock + automatic menu refresh ──
  // Every 30 s: re-pick the deals for the current Pacific moment (only a
  // CHANGE in the active set re-prices anything), and download a fresh menu
  // when the Pacific day changed or the bundle is older than 10 minutes -
  // never mid-sale, never offline, never while a download is running.
  const refreshMenuRef = useRef(refreshMenu);
  const promoGateRef = useRef({ online, saleActive, menuLoading });
  useEffect(() => {
    refreshMenuRef.current = refreshMenu;
    promoGateRef.current = { online, saleActive, menuLoading };
  }, [refreshMenu, online, saleActive, menuLoading]);
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const bundle = menuBundleRef.current;
      if (bundle) {
        const picked = rulesForSale(bundle, now);
        const sig = `${picked.dayKey}|${picked.source}|${picked.rules.map((r) => r.id).join(",")}`;
        setPromoClock((prev) => (prev.sig === sig ? prev : { sig, at: now.getTime(), warning: picked.warning }));
      }
      const gate = promoGateRef.current;
      const why = shouldAutoRefreshMenu({
        fetchedAt: bundle?.fetchedAt ?? null,
        now,
        online: gate.online,
        saleActive: gate.saleActive,
        busy: gate.menuLoading,
      });
      if (why === "day_changed" || why === "periodic") void refreshMenuRef.current();
    };
    const t0 = setTimeout(tick, 0);
    const t1 = setInterval(tick, 30_000);
    return () => {
      clearTimeout(t0);
      clearInterval(t1);
    };
  }, [menuBundle]);

  // Refresh the bundle from the server once creds exist (cached copy was
  // hydrated in the boot effect; offline sales use it until this succeeds).
  // The setState inside refreshMenu is a busy-flag around a network fetch
  // (external system), deferred to a microtask so the effect body stays pure.
  useEffect(() => {
    if (!creds) return;
    const t = setTimeout(() => void refreshMenu(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creds]);

  // ── D170 O7/O8: send-later outbox ──
  // Every change re-reads storage first (never a stale copy), applies one pure
  // step, writes it back and mirrors it into state for the status line.
  const updateOutbox = useCallback((step: (box: Outbox) => Outbox): Outbox => {
    const next = step(parseOutbox(posStorageGet(LS_OUTBOX)));
    try {
      posStorageSet(LS_OUTBOX, JSON.stringify(next));
    } catch {
      // A failed write surfaces through the storage write alert.
    }
    setOutbox(next);
    return next;
  }, []);

  const queueForLater = useCallback(
    (kind: OutboxKind, body: Record<string, unknown>, label: string): { ok: true } | { ok: false; error: string } => {
      const current = parseOutbox(posStorageGet(LS_OUTBOX));
      const added = addToOutbox(current, { id: crypto.randomUUID(), kind, body, label }, Date.now());
      if (!added.ok) return { ok: false, error: added.error };
      updateOutbox(() => added.box);
      return { ok: true };
    },
    [updateOutbox],
  );

  const flushOutbox = useCallback(async () => {
    if (!creds || outboxFlushingRef.current || !navigator.onLine) return;
    outboxFlushingRef.current = true;
    try {
      const due = dueOutboxEntries(parseOutbox(posStorageGet(LS_OUTBOX)), Date.now());
      for (const entry of due) {
        let attempt;
        try {
          const res = await posFetch(OUTBOX_ENDPOINT[entry.kind], {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-pos-device-id": creds.deviceId,
              "x-pos-device-key": creds.deviceKey,
            },
            body: JSON.stringify(entry.body),
          });
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          attempt = classifyOutboxAttempt({ threw: false, status: res.status, error: body?.error ?? null });
        } catch {
          attempt = classifyOutboxAttempt({ threw: true, status: null });
        }
        updateOutbox((box) => settleOutboxEntry(box, entry.id, attempt, Date.now()));
        if (attempt.kind === "retry") break; // the connection is shaky — try the rest later
      }
    } finally {
      outboxFlushingRef.current = false;
    }
  }, [creds, updateOutbox]);

  useEffect(() => {
    if (!creds || !online) return;
    const t = setTimeout(() => void flushOutbox(), 0);
    const id = setInterval(() => {
      void flushOutbox();
      void flushScanLog(creds);
    }, 20_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, [creds, online, flushOutbox]);

  // ── D170 O15: member book download (online, every 30 min) ──
  // Pages are collected in memory and swapped in only when the LAST page
  // arrives, so a dropped connection keeps the previous copy whole.
  const refreshMemberBook = useCallback(async () => {
    if (!creds || memberBookBusyRef.current || !navigator.onLine) return;
    if (!memberBookDue(memberBookRef.current, Date.now())) return;
    memberBookBusyRef.current = true;
    try {
      const rows: BookRow[] = [];
      let tiers: BookTier[] = [];
      let after = "";
      for (let page = 0; page < MEMBER_BOOK_MAX_PAGES; page++) {
        const res = await posFetch(`/api/pos/member-book${after ? `?after=${encodeURIComponent(after)}` : ""}`, {
          headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
        });
        if (!res.ok) return;
        const parsed = parseBookPage(await res.json().catch(() => null));
        if (!parsed) return;
        if (parsed.tiers) tiers = parsed.tiers;
        rows.push(...parsed.rows);
        if (!parsed.next) {
          const book: MemberBook = { v: 1, at: Date.now(), tiers, rows };
          memberBookRef.current = book;
          try {
            posStorageSet(LS_MEMBER_BOOK, JSON.stringify(book));
          } catch {
            // The in-memory copy still serves this session.
          }
          return;
        }
        after = parsed.next;
      }
    } catch {
      // Network hiccup — keep the old copy; the next tick retries.
    } finally {
      memberBookBusyRef.current = false;
    }
  }, [creds]);

  useEffect(() => {
    if (!creds || !online) return;
    const t = setTimeout(() => void refreshMemberBook(), 4_000);
    const id = setInterval(() => void refreshMemberBook(), 5 * 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, [creds, online, refreshMemberBook]);

  // ── D170 O9: Fix & sell lot index download (online, every 30 min) ──
  // One response; saved only when it parses whole, so a failed download
  // keeps the previous copy.
  const refreshFixIndex = useCallback(async () => {
    if (!creds || fixIndexBusyRef.current || !navigator.onLine) return;
    if (!fixIndexDue(fixIndexRef.current, Date.now())) return;
    fixIndexBusyRef.current = true;
    try {
      const res = await posFetch("/api/pos/fix-index", {
        headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
      });
      if (!res.ok) return;
      const idx = fixIndexFromResponse(await res.json().catch(() => null), Date.now());
      if (!idx) return;
      fixIndexRef.current = idx;
      try {
        posStorageSet(LS_FIX_INDEX, JSON.stringify(idx));
      } catch {
        // The in-memory copy still serves this session.
      }
    } catch {
      // Network hiccup — keep the old copy; the next tick retries.
    } finally {
      fixIndexBusyRef.current = false;
    }
  }, [creds]);

  useEffect(() => {
    if (!creds || !online) return;
    const t = setTimeout(() => void refreshFixIndex(), 9_000);
    const id = setInterval(() => void refreshFixIndex(), 5 * 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, [creds, online, refreshFixIndex]);

  // ── B30: one-time email-provider capability check (device-authed). When
  //    the provider isn't configured the email-receipt option never renders —
  //    no dead buttons at the counter. Deferred like the menu refresh.
  useEffect(() => {
    if (!creds) return;
    let cancelled = false;
    const check = async () => {
      try {
        const res = await posFetch("/api/pos/email-receipt", {
          headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
        });
        const body = (await res.json().catch(() => null)) as { configured?: boolean } | null;
        if (!cancelled) setEmailReceiptReady(res.ok && body?.configured === true);
      } catch {
        // D170 O7 — an outage must not hide the email option that was working
        // a minute ago (offline emails now wait in the outbox). Only an
        // unknown answer becomes "no"; reconnecting asks again.
        if (!cancelled) setEmailReceiptReady((prev) => prev ?? false);
      }
    };
    const t = setTimeout(() => void check(), 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [creds, online]);

  // ── D170 O14: the saved pickup book ──
  const savePickupBook = useCallback((book: PickupBook) => {
    pickupBookRef.current = book;
    setOfflinePickupCount(offlineQueue(book).length);
    try {
      posStorageSet(LS_PICKUP_BOOK, JSON.stringify(book));
    } catch {
      // The in-memory copy still serves this session.
    }
  }, []);

  const refreshPickupPacks = useCallback(async () => {
    if (!creds || pickupPacksBusyRef.current || !navigator.onLine) return;
    const ids = packsToFetch(pickupBookRef.current, Date.now());
    if (ids.length === 0) return;
    pickupPacksBusyRef.current = true;
    try {
      for (const orderId of ids) {
        const res = await posFetch("/api/pos/pickup", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-pos-device-id": creds.deviceId,
            "x-pos-device-key": creds.deviceKey,
          },
          body: JSON.stringify({ orderId, pack: true }),
        });
        if (res.status >= 500) break; // the server is struggling — next round
        const pack = packFromResponse(await res.json().catch(() => null), Date.now());
        const book = pickupBookRef.current;
        if (pack && book) savePickupBook(withPack(book, pack));
      }
    } catch {
      // Network hiccup — keep what was saved; the next poll retries.
    } finally {
      pickupPacksBusyRef.current = false;
    }
  }, [creds, savePickupBook]);

  // ── B28: pickup-queue badge poll (unlocked + online only; 45s cadence).
  //    The badge itself is gated on `online` at render time, so no state
  //    reset is needed here when connectivity drops.
  useEffect(() => {
    if (screen !== "home" || !creds || !online) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await posFetch("/api/pos/pickup", {
          headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
        });
        const body = (await res.json().catch(() => null)) as { queue?: unknown[] } | null;
        if (!cancelled) setPickupCount(res.ok && Array.isArray(body?.queue) ? body.queue.length : null);
        // D170 O14 — the same read refreshes the saved pickup book, then
        // tops up the per-order packs a few at a time.
        if (res.ok && Array.isArray(body?.queue)) {
          const next = applyQueueRead(pickupBookRef.current, body.queue, Date.now());
          if (next) savePickupBook(next);
          void refreshPickupPacks();
        }
      } catch {
        if (!cancelled) setPickupCount(null);
      }
    };
    const t0 = setTimeout(() => void poll(), 0);
    const t = setInterval(() => void poll(), 45_000);
    return () => {
      cancelled = true;
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [screen, creds, online, savePickupBook, refreshPickupPacks]);

  // ── SLICE L-14: the blocking interrupt channel ────────────────────────
  //
  // Leafly can cancel an order from outside the building at any moment,
  // INCLUDING while this register has it open in a sale. The enterprise
  // standard says such an event may inform the counter but must never act on
  // it, so this polls for interrupts and shows a modal; it never reaches into
  // the cart.
  //
  // DELIBERATELY NOT gated on `screen === "home"`, unlike the pickup count
  // above. The whole point is to reach a cashier who is MID-SALE — gating it
  // on the idle screen would guarantee it only ever appeared when it no longer
  // mattered.
  //
  // Faster than the 45s pickup poll (15s) because this one is racing a
  // handover: every extra second is a second in which regulated product can
  // cross the counter for an order that no longer exists.
  //
  // USAGE-3: paused while LOCKED (and only then). lock() parks any sale
  // before showing the lock screen, so nobody can be mid-sale, and the
  // interrupt modal is not even rendered on that screen (the component
  // returns <LockScreen> first) — every poll there was an authenticated
  // round-trip whose answer could not be shown. Unlocking re-arms the effect
  // with an IMMEDIATE poll (i0), so a cancel that landed overnight is on
  // screen faster than before, not slower. The gate is `locked`, deliberately
  // NOT `home`/`saleActive`: the test below forbids those.
  const [interrupt, setInterrupt] = useState<RegisterInterruptView | null>(null);
  const registerLocked = screen === "locked";

  useEffect(() => {
    if (!creds || !online || registerLocked) return;
    let cancelled = false;
    const pollInterrupts = async () => {
      try {
        const res = await posFetch("/api/pos/interrupts", {
          headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as
          | { interrupts?: RegisterInterruptView[] }
          | null;
        const next = Array.isArray(body?.interrupts) ? body.interrupts[0] ?? null : null;
        if (cancelled) return;
        // Only ever REPLACE a null. If a modal is already on screen, leaving it
        // alone matters: swapping the object under someone's finger mid-tap
        // would record a decision against a different interrupt than the one
        // they read.
        setInterrupt((current) => current ?? next);
      } catch {
        // Silent. A register that cannot reach the interrupt channel must keep
        // selling; the staff note and the back-office board still carry the
        // warning.
      }
    };
    const i0 = setTimeout(() => void pollInterrupts(), 0);
    const i1 = setInterval(() => void pollInterrupts(), 15_000);
    return () => {
      cancelled = true;
      clearTimeout(i0);
      clearInterval(i1);
    };
  }, [creds, online, registerLocked]);

  // D181 (S4) — "Cash should be dropped if over 2k in sales for their
  // register." The server works out this drawer's undropped cash; the home
  // screen shows a banner (loud when a drop is due). Read-only, never blocks
  // a sale, silent when offline (the back office shows the same alert).
  const [dropDue, setDropDue] = useState<{ state: string; sentence: string } | null>(null);
  const hasDrawer = !!drawer;
  useEffect(() => {
    if (!creds || !online || registerLocked || !hasDrawer) {
      const c = setTimeout(() => setDropDue(null), 0);
      return () => clearTimeout(c);
    }
    let cancelled = false;
    const pollDrop = async () => {
      try {
        const res = await posFetch("/api/pos/drop-status", {
          headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as { drop?: { state?: string; sentence?: string } | null } | null;
        if (cancelled) return;
        const d = body?.drop;
        setDropDue(d && (d.state === "due" || d.state === "soon") && d.sentence ? { state: d.state, sentence: d.sentence } : null);
      } catch {
        // Silent: a register that cannot reach this keeps selling.
      }
    };
    const t0 = setTimeout(() => void pollDrop(), 0);
    const t1 = setInterval(() => void pollDrop(), 60_000);
    return () => {
      cancelled = true;
      clearTimeout(t0);
      clearInterval(t1);
    };
  }, [creds, online, registerLocked, hasDrawer]);

  // SLICE 14 — release the "already completed" latch whenever a NEW sale
  // begins. Done centrally here rather than at each of the four
  // setSaleActive(true) call sites (fresh start, resume, hold resume, website
  // order): a future fifth entry point would otherwise inherit a latched flag
  // and silently lose session-resume, turning a bug fix into a different bug.
  useEffect(() => {
    if (saleActive) saleCompletedRef.current = false;
  }, [saleActive]);

  // Mirror the employee name to a ref for the stable lock() callback.
  useEffect(() => {
    employeeNameRef.current = employee?.fullName ?? "";
  }, [employee]);

  // Mirror the loaded source order id to a ref for parkActiveSale.
  useEffect(() => {
    loadedOrderIdRef.current = loadedOrderId;
  }, [loadedOrderId]);

  // ── park the in-progress sale to localStorage ──
  // SESSION RESUME — snapshot the live sale so it survives a lock, a lost tab,
  // or an iOS background/suspend/discard. snapshotFromSale keeps ANY sale that
  // is past the age gate (a valid verdict) — INCLUDING a verified customer with
  // an EMPTY cart (the check-in-at-the-door workflow: scan the ID, then browse;
  // if the screen locks or iOS backgrounds the tab before anything is rung up,
  // the customer must NOT have to rescan). Prices are NEVER stored — only the
  // re-validated verdict + variant ids + counts + medical card + member.
  // Returns true when a snapshot was written, false when nothing was worth
  // parking (pre-gate sale) and any stale snapshot was cleared. Never throws.
  const parkActiveSale = useCallback((): boolean => {
    try {
      // SLICE 14 defence 2 of 3 — a sale that has already been rung up is
      // NEVER parkable, whatever the ref happens to hold. onComplete sets this
      // flag before calling lock(); the idle timer, the pagehide handler and
      // the visibilitychange handler all funnel through here, so this one
      // check covers every path that could otherwise resurrect a finished
      // customer. Belt and braces with defence 1 (SaleFlow reporting null):
      // either alone fixes the reported bug, and both together mean a future
      // refactor of one cannot silently reintroduce it.
      if (saleCompletedRef.current) {
        posStorageRemove(ACTIVE_SALE_KEY);
        return false;
      }
      const live = activeSaleRef.current;
      const snap = live
        ? snapshotFromSale({
            verdict: live.verdict,
            lines: live.cart.map((e) => ({ variantId: e.product.variantId, quantity: e.quantity })),
            medicalCard: live.medicalCard,
            member: live.member,
            savedByName: employeeNameRef.current,
            nowIso: new Date().toISOString(),
            sourceOrderId: loadedOrderIdRef.current,
          })
        : null;
      if (snap) {
        posStorageSet(ACTIVE_SALE_KEY, serializeActiveSale(snap));
        return true;
      }
      posStorageRemove(ACTIVE_SALE_KEY);
      return false;
    } catch {
      // Storage full / unavailable — the sale simply won't resume; the ID gate
      // re-runs on unlock, which is the safe default.
      return false;
    }
  }, []);

  // ── auto-lock on idle ──
  const lock = useCallback(() => {
    // Park first (persist), THEN tear the session down and show the lock screen.
    parkActiveSale();
    activeSaleRef.current = null;
    setEmployee(null);
    setSaleActive(false);
    setResumeCart(null);
    setResumeSnapshot(null);
    // SLICE 14 defence 3 of 3 — clear the WEBSITE-ORDER cart too.
    // lock() already cleared resumeCart/resumeSnapshot, but loadedCart and
    // loadedMember were left behind, and the SaleFlow props fall back through
    // `resumedCart ?? resumeCart ?? loadedCart`. That let a pickup order's
    // cart (and its customer) survive a lock and reappear for the NEXT person
    // in line. Found by code reading during slice 13 recon, not reported from
    // the counter — but it is the same defect family as the bug the owner did
    // hit, and leaving it would be knowingly shipping a landmine.
    setLoadedCart(null);
    setLoadedMember(null);
    // AM-D2 — the source order id was already captured into the parked
    // snapshot by parkActiveSale; clear the live pointer with the session so
    // it is restored ONLY when the parked sale is resumed.
    setLoadedOrderId(null);
    setNoSaleOpen(false);
    setPickupOpen(false);
    setScreen("locked");
  }, [parkActiveSale]);

  const touchIdle = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(lock, IDLE_LOCK_MS);
  }, [lock]);

  useEffect(() => {
    if (screen !== "home") return;
    touchIdle();
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, touchIdle));
    return () => {
      events.forEach((e) => window.removeEventListener(e, touchIdle));
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [screen, touchIdle]);

  // ── HARDEN: park on tab hide / page unload (iOS background/suspend/discard) ──
  // The idle timer only fires while JS is running. When iOS backgrounds the PWA
  // (home button, app switcher, screen lock) or discards the tab under memory
  // pressure, the timer may never fire and a plain reload/pull-to-refresh tears
  // the page down with no lock() call — so the live sale was lost. We PERSIST
  // the snapshot the moment the page is hidden or being unloaded, WITHOUT
  // tearing down the live session: if the tab merely came back it keeps running
  // intact, and if it was discarded the fresh boot's unlock reads the snapshot
  // and resumes. `pagehide` is the reliable "page is going away" signal on iOS
  // Safari (where `beforeunload` is unreliable); `visibilitychange`→hidden
  // covers the background/app-switch case that never unloads.
  useEffect(() => {
    if (screen !== "home") return;
    const onHidden = () => {
      if (document.visibilityState === "hidden") parkActiveSale();
    };
    const onPageHide = () => {
      parkActiveSale();
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [screen, parkActiveSale]);

  // ── screen renders ──
  const pendingCount = queue.length;
  // GW-001 — the message shown on lock/home screens. Priority: a storage
  // FAILURE (data at risk NOW) beats the depth early-warning, which beats the
  // routine banner. Alerts are computed, not stored in `banner`, so a sync
  // message can never dismiss them; they clear only when the condition does.
  // AB-1 — a misconfigured server address outranks every other alert: the
  // register fell back to same-origin, which works in the browser but means a
  // packaged app is pointed at the wrong place. Staff must see it, and it must
  // not be dismissible by a routine sync message.
  const persistentAlert =
    (apiBaseResult.ok ? null : apiBaseResult.error) ??
    // Register rotation slice — a dead pairing outranks routine alerts and is
    // not dismissible: mid-sale the cashier must see it, but is never thrown
    // out of the sale (the re-pair screen takes over at the next lock).
    (pairingProblem ? pairingProblemBanner(pairingProblem) : null) ??
    storageAlert ??
    queueDepthWarning(pendingCount);
  // D133: an old cached bundle (no schedule) on a later day applies no deal;
  // say so instead of quietly charging full price or yesterday's deal.
  // D170 O12: on a long outage, say how old the saved menu is and warn a day
  // before offline PIN unlock stops. Lowest priority: never hides a message.
  const outageLine = useMemo(() => {
    if (online) return null;
    const v = loadOfflineVault();
    return outageWarning(
      { fetchedAt: menuBundle?.fetchedAt ?? null, online, nowMs: outageNow },
      v
        ? { online, enabled: v.policy.enabled, maxOfflineHours: v.policy.maxOfflineHours, rosterAt: v.rosterAt, serverTimeMs: v.serverTimeMs, nowMs: outageNow }
        : null,
    );
  }, [online, menuBundle?.fetchedAt, outageNow]);
  const shownBanner = persistentAlert ?? promoClock.warning ?? banner ?? outageLine;

  // Slice 5 — the bundle SaleFlow/rebuilds price against. When medical test
  // mode is ON, force medical.endorsed=true so the owner can rehearse the
  // tax-free flow; OFF (default) returns the real server bundle untouched. The
  // override never fabricates a medical config that the server didn't ship.
  //
  // D133 — the deals are chosen HERE, for the register's own Pacific day
  // (rulesForSale over the bundle's promoSchedule), and re-chosen by the
  // promo clock below. A bundle cached overnight therefore prices Monday with
  // Monday's deals, never Sunday's (the 2026-11-02 incident).
  const effectiveBundle = useMemo(() => {
    if (!menuBundle) return null;
    const at = new Date(promoClock.at || Date.parse(menuBundle.fetchedAt) || 0);
    const picked = rulesForSale(menuBundle, at);
    return applyMedicalTestMode(
      { ...menuBundle, rules: picked.rules, promoDayKey: picked.dayKey },
      medicalTestMode,
    );
    // promoClock.sig changes exactly when the active deal set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuBundle, medicalTestMode, promoClock.sig]);
  const medicalTestModeBanner = medicalTestModeBannerActive(menuBundle, medicalTestMode);
  // Slice A-06 (OD-40): the owner's /admin/medical switch decides whether this
  // register may offer test mode at all (bundle.medical.testModeAllowed).
  const medicalTestModeAvailable = medicalTestModeOffered(menuBundle);

  // Lot details for the info card (owner: "every detail available, vendor
  // lot number, everything"). Device-authenticated, best-effort. D170 O11:
  // every answer is saved on this iPad (gw-pos-lot-details, bounded) and the
  // idle warmer below fills it for in-stock products, so OFFLINE the card shows
  // the saved copy with its age instead of "needs a connection". A saved copy
  // is never shown as live. Shared by the sale screen AND the lock-screen lookup.
  const deviceId = creds?.deviceId ?? "";
  const deviceKey = creds?.deviceKey ?? "";
  const LOT_DETAILS_KEY = "gw-pos-lot-details";
  const fetchLotDetailsOnline = useCallback(
    async (productId: string, variantId: string) => {
      if (!deviceId || !deviceKey || !navigator.onLine) return null;
      try {
        const res = await posFetch(
          `/api/pos/product-details?productId=${encodeURIComponent(productId)}&variantId=${encodeURIComponent(variantId)}`,
          { headers: { "x-pos-device-id": deviceId, "x-pos-device-key": deviceKey } },
        );
        if (!res.ok) return null;
        const d = parseProductDetailsResponse(await res.json().catch(() => null));
        if (d) {
          try {
            const next = putLotDetails(parseLotDetailsCache(posStorageGet(LOT_DETAILS_KEY)), lotDetailsKey(productId, variantId), d, Date.now());
            posStorageSet(LOT_DETAILS_KEY, serializeLotDetailsCache(next));
          } catch {
            // Saving for offline is best-effort; the live answer still shows.
          }
        }
        return d;
      } catch {
        return null;
      }
    },
    [deviceId, deviceKey],
  );
  const fetchProductDetails = useCallback<ProductDetailsFn>(
    async (productId, variantId) => {
      const live = await fetchLotDetailsOnline(productId, variantId);
      if (live) return live;
      // Offline / server down: the copy saved on this iPad, labelled with its age.
      return cachedLotDetails(parseLotDetailsCache(posStorageGet(LOT_DETAILS_KEY)), lotDetailsKey(productId, variantId), Date.now());
    },
    [fetchLotDetailsOnline],
  );
  // D170 O11 — idle warmer: while online and on the home or lock screen, fetch
  // one in-stock product's lot details every few seconds until each has a
  // copy (then refresh copies older than a day). Never during a sale.
  const warmProducts = useMemo(
    () =>
      (menuBundle?.products ?? []).map((p) => ({
        productId: p.productId,
        variantId: p.variantId,
        inStock: p.inventoryStatus !== "unavailable",
      })),
    [menuBundle],
  );
  useEffect(() => {
    if (!online || !deviceId || !deviceKey || (screen !== "home" && screen !== "locked") || warmProducts.length === 0) return;
    let cancelled = false;
    let busy = false;
    const t = setInterval(() => {
      if (cancelled || busy) return;
      const next = nextLotDetailsToWarm(warmProducts, parseLotDetailsCache(posStorageGet(LOT_DETAILS_KEY)), Date.now());
      if (!next) return;
      busy = true;
      void fetchLotDetailsOnline(next.productId, next.variantId).finally(() => {
        busy = false;
      });
    }, LOT_DETAILS_WARM_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [online, deviceId, deviceKey, screen, warmProducts, fetchLotDetailsOnline]);
  const fetchProductImage = useCallback(
    async (productId: string): Promise<{ url: string; isFallback: boolean } | null> => {
      // POS B42 — the info card's photo, ONLINE-ONLY and best-effort.
      if (!deviceId || !deviceKey || !navigator.onLine) return null;
      try {
        const res = await posFetch(`/api/pos/product-image?productId=${encodeURIComponent(productId)}`, {
          headers: { "x-pos-device-id": deviceId, "x-pos-device-key": deviceKey },
        });
        const body = (await res.json().catch(() => null)) as { image?: { url: string; isFallback: boolean } | null } | null;
        return res.ok ? (body?.image ?? null) : null;
      } catch {
        return null;
      }
    },
    [deviceId, deviceKey],
  );

  if (screen === "loading") {
    return (
      <main className="pos-shell flex min-h-screen flex-col items-center justify-center gap-4 pt-[env(safe-area-inset-top)]">
        {/* Plain <img>, NOT next/image: the /pos service worker caches /pos/*
            cache-first so the wordmark renders on OFFLINE boot; the
            /_next/image optimizer endpoint is never cached. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pos/wordmark.png" alt="Greenway Marijuana" className="pos-wordmark h-10 w-auto opacity-90" />
        <p className="text-sm text-[var(--pos-text-faint)]">Loading register…</p>
      </main>
    );
  }

  if (screen === "setup" || !creds) {
    return (
      <SetupScreen
        onProvisioned={(c) => {
          persistCreds(c);
          setCreds(c);
          setScreen("locked");
        }}
      />
    );
  }

  // Register rotation slice — the iPad's pairing was revoked or re-keyed in
  // the back office. Takes over the LOCK screen only (never a live sale): no
  // PIN can unlock a dead device anyway. Re-pairing needs a NEW id + key that
  // only a staffing.manage user can mint, so there is nothing here a floor
  // employee can use to detach a working register.
  if (screen === "locked" && pairingProblem) {
    return (
      <SetupScreen
        repair={{
          problem: pairingProblem,
          currentDeviceId: creds.deviceId,
          currentName: creds.name,
          unsyncedCount: queue.length,
          rejectedCount: rejected.length,
          online,
          onRecheck: () => setPairingRecheck((n) => n + 1),
        }}
        onProvisioned={(c) => {
          persistCreds(c);
          setCreds(c);
          setPairingProblem(null);
          // The new pairing has not reported the on-device rejected rows yet.
          lastReportedRejectedRef.current = null;
          setBanner(`Register re-paired as "${c.name}".`);
          setScreen("locked");
        }}
      />
    );
  }

  // ── unlock finish (shared by the online and the D161 offline path) ──
  const finishUnlock = (emp: UnlockedEmployee, drawerInfo: DrawerInfo, registerId: string, defaultFloatMinor: number | null) => {
    setEmployee(emp);
    setDrawer(drawerInfo);
    setStandardFloatMinor(defaultFloatMinor);
    // GW-002 — the server is the source of truth for which register
    // this device is bound to. When an unlock reveals a re-bind, the
    // corrected creds must be PERSISTED (guarded write path), not just
    // held in memory: otherwise the next restart boots the OLD register
    // id, and lock-screen punches built before the next unlock carry a
    // stale registerId the server rejects (checkEnvelopeForDevice) —
    // an employee who "clocked in" is silently not clocked in.
    if (creds && creds.registerId !== registerId) {
      const next = { ...creds, registerId };
      persistCreds(next);
      setCreds(next);
    }
    setScreen("home");
    // SESSION RESUME — if the idle auto-lock parked an in-progress sale,
    // RE-VALIDATE it (age still >= 21, ID not expired, within TTL, medical
    // card still valid) against the store's Pacific clock. On success the
    // sale resumes PAST the age gate with the same customer's cart; on any
    // doubt the snapshot is cleared and the sale starts fresh at the ID
    // gate (the safe default). The cart itself is re-priced against the
    // CURRENT bundle by SaleFlow's initialCart path (rebuildHeldCart).
    try {
      const parked = parseActiveSale(posStorageGet(ACTIVE_SALE_KEY));
      const decision = evaluateResume(parked, pacificDayKey(new Date()), Date.now());
      if (decision.resume) {
        setResumeSnapshot(decision.snapshot);
        setResumeCart(null);
        setLoadedCart(null);
        setLoadedMember(null);
        // AM-D2 — a resumed sale that was loaded from a website order must
        // still finalize THAT order on completion, so restore its id.
        setLoadedOrderId(decision.snapshot.sourceOrderId);
        setSaleActive(true);
      } else {
        posStorageRemove(ACTIVE_SALE_KEY);
        setResumeSnapshot(null);
        if (parked) {
          setBanner(decision.reason);
        }
      }
    } catch {
      // Unreadable storage — start fresh, no resume.
      setResumeSnapshot(null);
    }
  };

  if (screen === "locked") {
    return (
      <LockScreen
        creds={creds}
        online={online}
        pendingCount={pendingCount}
        banner={shownBanner}
        buildVersion={buildVersion ?? null}
        updateReady={!!updateWaiting || isBuildStale(buildVersion, serverVersion)}
        versionVerdict={registerVersionVerdict({
          appFingerprint,
          serverFingerprint,
          online,
          lastConfirmedAt: versionConfirmedAt,
          formatTime: (ms) => new Date(ms).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
        })}
        guidedAccessNotice={guidedAccessGate(lockdownPolicy, nativeStatus)}
        webRegistersOff={isWebRegister && !normalizeRegisterSwitches(menuBundle?.registerSwitches).webRegistersAllowed}
        onForceRefresh={forceRefresh}
        onClearBanner={() => setBanner(null)}
        lookupBundle={effectiveBundle}
        onProductImage={fetchProductImage}
        onProductDetails={fetchProductDetails}
        onUnlocked={(emp, drawerInfo, registerId, defaultFloatMinor) => {
          // D161 — remember today's drawer so an offline unlock can keep ringing.
          void noteOfflineDrawer(drawerInfo);
          void noteOfflineClock(emp.id, emp.clockedIn);
          finishUnlock(emp, drawerInfo, registerId, defaultFloatMinor);
        }}
        onUnlockedOffline={(rec, reason) => {
          // D161 — the PIN was checked on this iPad. The register id comes
          // from the stored pairing (the server bound it at the last online
          // answer); the drawer is today's cached open drawer, if any.
          if (!creds.registerId) {
            setBanner("This iPad is not bound to a register yet. Unlocking needs the internet once.");
            return;
          }
          const v = loadOfflineVault();
          const cached = cachedDrawerFor(v, pacificDayKey(new Date()));
          enqueue(
            "offline_auth",
            offlineAuthPayload("unlock", reason, rec, v?.rosterAt ?? null, v?.keyId ?? "e1"),
            rec.employeeId,
          );
          finishUnlock(
            {
              id: rec.employeeId,
              fullName: rec.fullName,
              jobRole: rec.jobRole,
              clockedIn: rec.clockedIn,
              sawUsername: rec.sawUsername,
            },
            cached,
            creds.registerId,
            standardFloatMinor,
          );
          setBanner(
            `Unlocked OFFLINE as ${rec.fullName} (PIN checked on this iPad). Sales save here and send when the internet returns.` +
              (cached ? "" : " No open drawer is known for today, and counting in a drawer needs the internet."),
          );
        }}
        onOfflinePunch={(rec, intent, reason) => {
          // D161 — offline clock from the lock screen: the PIN was checked on
          // this iPad; the punch (explicit intent) and its audit are queued.
          const v = loadOfflineVault();
          const a = enqueue("punch", { intent }, rec.employeeId);
          if (!a) return null;
          enqueue("offline_auth", offlineAuthPayload("clock", reason, rec, v?.rosterAt ?? null, v?.keyId ?? "e1", { intent }), rec.employeeId);
          void noteOfflineClock(rec.employeeId, intent === "in");
          return `${rec.fullName}: clocked ${intent} OFFLINE (PIN checked on this iPad). It sends when the internet returns. Check the time clock later.`;
        }}
        offlineReadiness={offlineReady}
        onPunched={(message) => setBanner(message)}
      />
    );
  }

  if (saleActive && employee && drawer && effectiveBundle) {
    // SESSION RESUME — rebuild the parked cart against the CURRENT bundle
    // (fresh prices; vanished/86'd lines dropped) exactly like a B17 hold, so
    // a resumed sale can never ship a stale price. The verdict + medical card
    // seed SaleFlow PAST the age gate.
    const resumedCart = resumeSnapshot
      ? rebuildHeldCart(
          { heldAtIso: resumeSnapshot.savedAtIso, heldByName: resumeSnapshot.savedByName, lines: resumeSnapshot.lines },
          effectiveBundle.products,
        ).cart
      : null;
    return (
      <SaleFlow
        bundle={effectiveBundle}
        drawerSessionId={drawer.sessionId}
        registerName={creds.name}
        employeeName={employee.fullName}
        employeeSawUsername={employee.sawUsername ?? null}
        employeeId={employee.id}
        registerId={creds.registerId ?? undefined}
        initialCart={resumedCart ?? resumeCart ?? loadedCart ?? undefined}
        initialMember={resumeSnapshot?.member ?? loadedMember ?? undefined}
        initialVerdict={resumeSnapshot?.verdict ?? undefined}
        initialMedicalCard={resumeSnapshot?.medicalCard ?? undefined}
        initialSourceOrderId={loadedOrderId ?? undefined}
        heldSale={
          // Saved-cart smart release — let the live sale notice when the
          // SAVED sale is sitting on units it needs. null when THIS sale is
          // the resumed hold (resumeCart set): it never conflicts with itself.
          resumeCart ? null : heldSale
        }
        onReleaseHold={
          heldSale && !resumeCart
            ? () => {
                // Same action as the home screen's Discard button, offered at
                // the conflict moment. Local hold only — inventory was never
                // reserved (holds store variant ids + counts, nothing more).
                try {
                  posStorageRemove(HELD_SALE_KEY);
                } catch {
                  // Best-effort.
                }
                setHeldSale(null);
              }
            : undefined
        }
        onSnapshot={(state) => {
          // SESSION RESUME — mirror the live resumable state so lock() can park
          // it. Kept in a ref (no re-render); prices are stripped to variant
          // ids + counts when parked.
          // SLICE 14 — SaleFlow reports null once the sale reaches "done", so a
          // completed sale can no longer be re-parked by the idle timer.
          activeSaleRef.current = state;
          if (state === null) {
            try {
              posStorageRemove(ACTIVE_SALE_KEY);
            } catch {
              // Best-effort.
            }
          }
        }}
        onHold={
          // One parked sale at a time (unless THIS sale is the resumed one —
          // it may be re-parked, replacing its own snapshot).
          heldSale && !resumeCart
            ? undefined
            : (cartLines) => {
                const hold = holdFromCart(cartLines, employee.fullName, new Date().toISOString());
                if (hold.lines.length === 0) return;
                try {
                  posStorageSet(HELD_SALE_KEY, serializeHeldSale(hold));
                } catch {
                  // Storage full — the in-memory hold still works this session.
                }
                // SESSION RESUME — an explicit B17 hold supersedes the
                // active-sale snapshot: the B17 hold always re-runs the ID gate
                // on resume, so drop the past-gate snapshot to avoid two
                // parked sales fighting.
                activeSaleRef.current = null;
                try {
                  posStorageRemove(ACTIVE_SALE_KEY);
                } catch {
                  // Best-effort.
                }
                setResumeSnapshot(null);
                // AM-D2 — a B17 hold re-runs the ID gate on resume and is NOT
                // tied to the source website order; drop the pointer so the
                // held sale never supersedes it (the order stays live).
                setLoadedOrderId(null);
                setHeldSale(hold);
                setResumeCart(null);
                setSaleActive(false);
                setBanner(`Sale saved (${hold.lines.reduce((s, l) => s + l.quantity, 0)} item(s)) — load it from the home screen.`);
              }
        }
        onReceiptFrozen={(frozen) => {
          // B17 — persist the frozen snapshot so "reprint last receipt"
          // survives the post-sale auto-lock (and app restarts).
          try {
            posStorageSet(LAST_RECEIPT_KEY, serializeLastReceipt(frozen));
          } catch {
            // Storage full — reprint just won't survive a restart.
          }
          setLastReceipt(frozen);
          // A completed sale consumes the hold it was resumed from.
          if (resumeCart) {
            try {
              posStorageRemove(HELD_SALE_KEY);
            } catch {
              // Best-effort.
            }
            setHeldSale(null);
          }
        }}
        onApprove={async (pin, purpose) => {
          // POS B24 — manager PIN verify for a price override: the SAME
          // /api/pos/approve endpoint the no-sale flow uses (scrypt PIN +
          // shared throttle + manager/lead role gate). The PIN never rides in
          // any queue payload — only the approver's id does.
          // D161 — when the server cannot be reached (or answers 5xx), a
          // manager/lead armed on this iPad can approve OFFLINE; that use is
          // queued as an offline_auth audit and re-judged at sync.
          const r = await postPinRequest("/api/pos/approve", creds, { pin });
          const body = r.body as { approver?: { id: string; fullName: string }; error?: string; offline?: unknown } | null;
          if (r.res && !offlineFallbackAllowed({ threw: false, status: r.res.status })) {
            if (!r.res.ok || !body?.approver) {
              return { ok: false as const, error: body?.error ?? "Approval failed." };
            }
            void armOfflineFromOnline(pin, body.offline, null);
            return { ok: true as const, approver: body.approver };
          }
          const reason = offlineReasonFor({ online: navigator.onLine, threw: r.threw, aborted: r.aborted, status: r.res?.status ?? null });
          // D170 — the scan-required unlock (B41) uses this same approval, so
          // it works offline too, audited with its own purpose.
          const off = await approveOffline(pin, purpose ?? "price_override", reason);
          return off.ok ? { ok: true as const, approver: off.approver } : { ok: false as const, error: off.error };
        }}
        onOrderName={async (sourceOrderId) => {
          // SLICE 23 — draw ONE fun name from the shared pool for the receipt
          // this sale is about to print.
          //
          // Owner: "we rarely go without internet, and if we do, the fall back
          // can be to just use the real receipt number instead of the
          // overlay."
          //
          // EVERY failure path returns null, and null is not an error — it is
          // that fallback. So there is no error string to build and nothing to
          // show the cashier: offline, a down server, a 500, a stale endpoint
          // on an un-deployed build, malformed JSON, all of them mean the
          // receipt prints the real number and the sale proceeds untouched.
          //
          // The offline check is first because it saves a guaranteed-doomed
          // round trip on the one path where speed actually matters: the
          // customer is at the counter with cash in hand.
          if (!navigator.onLine) return null;
          try {
            const res = await posFetch("/api/pos/order-name", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-pos-device-id": creds.deviceId,
                "x-pos-device-key": creds.deviceKey,
              },
              // SLICE 26 — when this sale was started from a website pickup
              // order, send that order's id so the server hands back the name
              // the customer ALREADY saw on the confirmation screen and in
              // their email, instead of drawing a fresh one that contradicts
              // it. Omitted for walk-ins, which draw as they always have.
              body: JSON.stringify(sourceOrderId ? { sourceOrderId } : {}),
            });
            if (!res.ok) return null;
            const body = (await res.json().catch(() => null)) as { name?: string | null } | null;
            return typeof body?.name === "string" && body.name.trim() !== "" ? body.name.trim() : null;
          } catch {
            return null;
          }
        }}
        onWitness={async (pin, opts) => {
          // SLICE 28 — employee-identity PIN check for the EMPLOYEE purchase
          // program: /api/pos/witness (scrypt + shared throttle, NO role
          // gate — any active employee counts). The PIN never rides in any
          // queue payload — only the employee's id does.
          // D170 O4 — with no server (offline, a throw/timeout, or a 5xx)
          // the PIN is checked on this iPad against the offline verifier
          // vault, the same rules apply as far as the iPad can know them
          // (a second person is never the cashier and must be clocked in by
          // the last known state), and the use is queued as an offline_auth
          // "witness" event. The sale carries both ids and is re-judged at
          // sync (active employees, F&F 30-day cap re-counted from the ledger).
          const witnessOffline = async (reason: OfflineReason) => {
            const v = await verifyOfflinePin(pin);
            if (!v.ok) {
              return { ok: false as const, error: `Could not reach the server, and the offline PIN check said: ${v.message}` };
            }
            if (opts?.secondPersonFor) {
              if (v.record.employeeId === opts.secondPersonFor) {
                return { ok: false as const, error: "That's your own PIN — a second employee on duty must approve." };
              }
              if (!v.record.clockedIn) {
                return { ok: false as const, error: `${v.record.fullName} is not clocked in on this iPad's last record — the approver must be on duty.` };
              }
            }
            enqueue("offline_auth", offlineAuthPayload("witness", reason, v.record, v.vault.rosterAt, v.vault.keyId), v.record.employeeId);
            return {
              ok: true as const,
              employee: { id: v.record.employeeId, fullName: v.record.fullName },
              // Offline the 30-day count is unknown here; sync re-counts it.
              ...(opts?.friendsFamilyCustomerId ? { friendsFamily: { usedLast30d: null, cap: null } } : {}),
            };
          };
          if (!navigator.onLine) return witnessOffline("offline");
          try {
            const res = await posFetch("/api/pos/witness", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-pos-device-id": creds.deviceId,
                "x-pos-device-key": creds.deviceKey,
              },
              body: JSON.stringify({
                pin,
                ...(opts?.friendsFamilyCustomerId ? { friendsFamilyCustomerId: opts.friendsFamilyCustomerId } : {}),
                ...(opts?.secondPersonFor ? { secondPersonFor: opts.secondPersonFor } : {}),
              }),
            });
            if (res.status >= 500) return witnessOffline("server_error");
            const body = (await res.json().catch(() => null)) as
              | {
                  employee?: { id: string; fullName: string; isOwner?: boolean };
                  friendsFamily?: { usedLast30d: number | null; cap: number | null };
                  error?: string;
                }
              | null;
            if (!res.ok || !body?.employee) {
              return { ok: false as const, error: body?.error ?? "PIN check failed." };
            }
            return {
              ok: true as const,
              employee: body.employee,
              ...(body.friendsFamily ? { friendsFamily: body.friendsFamily } : {}),
            };
          } catch {
            return witnessOffline(navigator.onLine ? "network" : "offline");
          }
        }}
        onStockFlag={async (productId, reason) => {
          // POS B43 — Toast-style "86 it". ONLINE-ONLY (an offline register
          // can't change the shared menu). On success the item leaves this
          // device's cached bundle immediately — the same exclusion the next
          // menu download would apply — and every other register drops it on
          // its next refresh.
          // D170 O8 — offline (or the server unreachable) the item leaves THIS
          // iPad's menu at once and the flag waits in the send-later outbox;
          // the other registers drop it once it is delivered.
          const hideLocally = () =>
            setMenuBundle((prev) => {
              if (!prev) return prev;
              const next = applyLocalStockFlag(prev, productId);
              try {
                posStorageSet(LS_MENU, JSON.stringify(next));
              } catch {
                // Cache write failure is non-fatal — the in-memory bundle still works.
              }
              return next;
            });
          const flagLater = () => {
            const name = menuBundle?.products.find((p) => p.productId === productId)?.name ?? "item";
            const q = queueForLater("stock_flag", { productId, reason, flaggedByName: employee?.fullName ?? "" }, `Out of stock: ${name}`);
            if (!q.ok) return { ok: false as const, error: q.error };
            hideLocally();
            return { ok: true as const };
          };
          if (!navigator.onLine) return flagLater();
          try {
            const res = await posFetch("/api/pos/stock-flag", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-pos-device-id": creds.deviceId,
                "x-pos-device-key": creds.deviceKey,
              },
              body: JSON.stringify({ productId, reason, flaggedByName: employee?.fullName ?? "" }),
            });
            if (res.status >= 500) return flagLater();
            const body = (await res.json().catch(() => null)) as { flagged?: boolean; error?: string } | null;
            if (!res.ok || !body?.flagged) {
              return { ok: false as const, error: body?.error ?? "Could not flag the item — try again." };
            }
            hideLocally();
            return { ok: true as const };
          } catch {
            return flagLater();
          }
        }}
        onFixAndSell={async (code) => {
          // register-sell-everything-fix-later — the owner: "let the system
          // fix it for me so it can be sold, then set that item aside so I
          // can fix it properly". Online the server reads the lot, refuses
          // only a recall / failed lab / destruction / expired edible, and
          // lists the lot on the back office Fix later page.
          // D170 O9 — offline (or the server unreachable / 5xx) the SAME
          // pure decideFixAndSell runs on the saved lot index, and the fix is
          // queued in the send-later outbox to /api/pos/fix-and-sell, which
          // writes the Fix later audit row when the internet returns.
          const addToMenu = (product: PosMenuProduct) => {
            setMenuBundle((prev) => {
              if (!prev) return prev;
              const next = addFixLaterProduct(prev, product, code);
              try {
                posStorageSet(LS_MENU, JSON.stringify(next));
              } catch {
                // Cache write failure is non-fatal — the in-memory bundle still works.
              }
              return next;
            });
          };
          const fixOffline = () => {
            const idx = fixIndexRef.current;
            if (!idx) {
              return {
                ok: false as const,
                error: "Offline — this iPad has not saved the lot list yet, so it cannot Fix & sell. It downloads it the next time it is online.",
              };
            }
            const decision = decideFixAndSell(findFixLots(idx, code).map(fixLotFromRow), code);
            if (!decision.ok) {
              return { ok: false as const, error: `${decision.message} (${fixIndexAgeNote(idx, Date.now())})` };
            }
            const q = queueForLater(
              "fix_and_sell",
              { code, employeeName: employee?.fullName ?? "" },
              `Fix & sell: ${decision.product.name}`.slice(0, 160),
            );
            if (!q.ok) return { ok: false as const, error: q.error };
            addToMenu(decision.product);
            return {
              ok: true as const,
              product: decision.product,
              message: `${fixAndSellMessage(decision.product)} ${fixIndexAgeNote(idx, Date.now())}`,
            };
          };
          if (!navigator.onLine) return fixOffline();
          try {
            const res = await posFetch("/api/pos/fix-and-sell", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-pos-device-id": creds.deviceId,
                "x-pos-device-key": creds.deviceKey,
              },
              body: JSON.stringify({ code, employeeName: employee?.fullName ?? "" }),
            });
            if (res.status >= 500) return fixOffline();
            const body = (await res.json().catch(() => null)) as
              | { fixed?: boolean; product?: PosMenuProduct; message?: string; error?: string }
              | null;
            if (!res.ok || !body?.fixed || !body.product) {
              return { ok: false as const, error: body?.error ?? "Could not fix that package — try again." };
            }
            const product = body.product;
            addToMenu(product);
            return { ok: true as const, product, message: body.message ?? `Fixed: ${product.name}` };
          } catch {
            return fixOffline();
          }
        }}
        onLoyalty={async (req) => {
          // Task AM-B — loyalty redemption at the register. Online the server
          // holds the live balance and the legal price floors.
          // D170 O15b — offline (or the server unreachable) a POINTS reward is
          // priced right here with the server's own pure pricing, from the
          // balance in the encrypted member book and the menu's costs. The
          // sale carries an offline marker and the server issues the reward
          // at sync only if the live balance still covers it. A brought code
          // still needs the server (codes live there).
          const saveBookPoints = (customerId: string, delta: number) => {
            const book = memberBookRef.current;
            if (!book) return;
            const next = adjustBookPoints(book, customerId, delta);
            memberBookRef.current = next;
            try {
              posStorageSet(LS_MEMBER_BOOK, JSON.stringify(next));
            } catch {
              // Non-fatal — the in-memory copy is already adjusted.
            }
          };
          const offline = () => {
            if (req.action === "release") {
              const held = offlineGrantsRef.current.get(req.redemptionId);
              if (held) {
                offlineGrantsRef.current.delete(req.redemptionId);
                saveBookPoints(held.customerId, held.points);
              }
              return { ok: true as const, grant: { redemptionId: "", code: "", valueMinor: 0, appliedMinor: 0, pointsSpent: 0, source: "points" as const, perVariant: {} } };
            }
            if (req.action === "apply-code") {
              return { ok: false as const, error: "Offline — a reward code the customer brought needs a connection to check. Use their points instead, or reconnect." };
            }
            const row = bookRow(memberBookRef.current, req.customerId);
            if (!row) {
              return { ok: false as const, error: "Offline, and this member is not in the saved member book yet. Ring the sale without the reward, or reconnect." };
            }
            const costs = new Map((menuBundle?.products ?? []).map((p) => [p.variantId, p.costMinorUnits]));
            const made = offlineRewardGrant({
              balancePoints: row.bp,
              rewardPoints: req.rewardPoints,
              lines: req.lines.map((l) => ({ ...l, costMinorUnits: l.variantId ? (costs.get(l.variantId) ?? null) : null })),
              neverDiscountKeys: [],
              redemptionId: crypto.randomUUID(),
            });
            if (!made.ok) return { ok: false as const, error: made.error };
            offlineGrantsRef.current.set(made.grant.redemptionId, { customerId: req.customerId, points: made.grant.pointsSpent });
            saveBookPoints(req.customerId, -made.grant.pointsSpent);
            return { ok: true as const, grant: made.grant };
          };
          if (!navigator.onLine) return offline();
          if (req.action === "release" && offlineGrantsRef.current.has(req.redemptionId)) return offline();
          try {
            const res = await posFetch("/api/pos/loyalty", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-pos-device-id": creds.deviceId,
                "x-pos-device-key": creds.deviceKey,
              },
              body: JSON.stringify(req),
            });
            if (res.status >= 500 && req.action === "redeem-points") return offline();
            const body = (await res.json().catch(() => null)) as
              | (Partial<PosLoyaltyGrant> & { error?: string; released?: boolean })
              | null;
            if (req.action === "release") {
              // Best-effort cleanup — the caller never blocks on it.
              return { ok: true as const, grant: { redemptionId: "", code: "", valueMinor: 0, appliedMinor: 0, pointsSpent: 0, source: "points" as const, perVariant: {} } };
            }
            if (
              !res.ok ||
              !body ||
              typeof body.redemptionId !== "string" ||
              typeof body.code !== "string" ||
              !Number.isInteger(body.appliedMinor) ||
              !body.perVariant ||
              typeof body.perVariant !== "object"
            ) {
              return { ok: false as const, error: body?.error ?? "Loyalty request failed — try again." };
            }
            return {
              ok: true as const,
              grant: {
                redemptionId: body.redemptionId,
                code: body.code,
                valueMinor: body.valueMinor ?? 0,
                appliedMinor: body.appliedMinor as number,
                pointsSpent: body.pointsSpent ?? 0,
                source: body.source === "code" ? ("code" as const) : ("points" as const),
                perVariant: body.perVariant as Record<string, number>,
              },
            };
          } catch {
            if (req.action === "redeem-points") return offline();
            return { ok: false as const, error: "Could not reach the server — try again." };
          }
        }}
        onProductImage={fetchProductImage}
        onProductDetails={fetchProductDetails}
        onMemberLookup={async (q) => {
          // POS B14 — member lookup. D170 O15: offline (or the server
          // unreachable) it searches the encrypted member book saved on this
          // iPad with the server's own search rules, and says how old it is.
          const fromBook = () => {
            const book = memberBookRef.current;
            if (!book) {
              return { ok: false as const, error: "Offline, and the member book has not been saved on this iPad yet. Ring the sale without the member, or reconnect." };
            }
            const found = searchMemberBook(book, q, Date.now());
            return { ok: true as const, members: found.members, note: found.note };
          };
          if (!navigator.onLine) return fromBook();
          try {
            const res = await posFetch(`/api/pos/member?q=${encodeURIComponent(q)}`, {
              headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
            });
            const body = (await res.json().catch(() => null)) as
              | {
                  members?: { customerId: string; label: string; points: number; tierName: string | null; fullName?: string; detail?: string }[];
                  note?: string | null;
                  error?: string;
                }
              | null;
            if (res.status >= 500) return fromBook();
            if (!res.ok || !body?.members) {
              return { ok: false as const, error: body?.error ?? "Lookup failed — try again." };
            }
            // G-75: full name + detail line are shown in the results only.
            return { ok: true as const, members: body.members, note: body.note ?? null };
          } catch {
            return fromBook();
          }
        }}
        onLoyaltySignup={{
          // register-loyalty-signup: sign a new loyalty customer up from the
          // sale. ONLINE-ONLY like the member lookup (no customer book is
          // cached on the iPad). The sheet re-sends the same request id on a
          // retry, so a dropped reply never makes a second account.
          load: async () => {
            if (!navigator.onLine) {
              return { ok: false as const, error: "Offline: reconnect to sign up a loyalty customer, or ring the sale without one." };
            }
            try {
              const res = await posFetch("/api/pos/loyalty-signup", {
                headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
              });
              return interpretSignupFormResponse(res.status, await res.json().catch(() => null));
            } catch {
              return { ok: false as const, error: "Could not reach the server. Try again." };
            }
          },
          submit: async (body) => {
            if (!navigator.onLine) {
              return { kind: "error" as const, error: "Offline: nothing was saved. Reconnect and tap Sign up again.", fields: {} };
            }
            try {
              const res = await posFetch("/api/pos/loyalty-signup", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-pos-device-id": creds.deviceId,
                  "x-pos-device-key": creds.deviceKey,
                },
                body: JSON.stringify(body),
              });
              return interpretSignupResponse(res.status, await res.json().catch(() => null));
            } catch {
              return {
                kind: "error" as const,
                error: "Could not reach the server. Tap Sign up again: it is safe, it will not make a second account.",
                fields: {},
              };
            }
          },
        }}
        onMemberMatch={async (identity) => {
          // AO-3 — scan auto-attach: parsed name + DOB (already in hand from
          // the physical card) go to the server-side matcher; an unambiguous
          // single match returns the same privacy-lean hit as manual lookup.
          // Best-effort: any failure = no attach, nothing else. D170 O15:
          // offline the same one-match-only rule runs on the saved book.
          const fromBook = () => (memberBookRef.current ? matchFromBook(memberBookRef.current, identity) : null);
          if (!navigator.onLine) return fromBook();
          try {
            const res = await posFetch("/api/pos/member-match", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-pos-device-id": creds.deviceId,
                "x-pos-device-key": creds.deviceKey,
              },
              body: JSON.stringify(identity),
            });
            const body = (await res.json().catch(() => null)) as
              | { member?: { customerId: string; label: string; points: number; tierName: string | null } | null }
              | null;
            if (res.status >= 500) return fromBook();
            return res.ok ? (body?.member ?? null) : null;
          } catch {
            return fromBook();
          }
        }}
        onEmailReceipt={
          emailReceiptReady
            ? async (email, receipt) => {
                // POS B30 — opt-in digital receipt. ONLINE-ONLY (an email
                // can't leave an offline device; paper always works).
                // D170 O7 — offline, the email waits in the send-later outbox
                // and goes out when the internet returns (paper still works).
                const emailLater = () => {
                  const no = receiptNumber(receipt.saleClientUuid);
                  // The label never carries the address (it is shown on the home screen).
                  const q = queueForLater("email_receipt", { email, receipt }, `Emailed receipt ${no}`);
                  if (!q.ok) return { ok: false as const, error: q.error };
                  return { ok: true as const, receiptNumber: no, queued: true };
                };
                if (!navigator.onLine) return emailLater();
                try {
                  const res = await posFetch("/api/pos/email-receipt", {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "x-pos-device-id": creds.deviceId,
                      "x-pos-device-key": creds.deviceKey,
                    },
                    body: JSON.stringify({ email, receipt }),
                  });
                  if (res.status >= 500 && res.status !== 502) return emailLater();
                  const body = (await res.json().catch(() => null)) as
                    | { sent?: boolean; receiptNumber?: string; error?: string }
                    | null;
                  if (!res.ok || !body?.sent) {
                    return { ok: false as const, error: body?.error ?? "Email failed — offer the paper receipt." };
                  }
                  return { ok: true as const, receiptNumber: body.receiptNumber ?? "" };
                } catch {
                  return emailLater();
                }
              }
            : undefined
        }
        onMemberHistory={async (customerId) => {
          // POS B29 — privacy-budgeted purchase history for the attached
          // member ("the usual?"). D170 O7: offline, the saved summary from
          // the member book (last purchase, total spent, points) instead.
          const fromBook = () => {
            const line = memberBookRef.current ? bookHistorySummary(memberBookRef.current, customerId, Date.now()) : null;
            return { ok: false as const, error: line ?? "Offline — the purchase list needs a connection." };
          };
          if (!navigator.onLine) return fromBook();
          try {
            const res = await posFetch(`/api/pos/member-history?customerId=${encodeURIComponent(customerId)}`, {
              headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
            });
            const body = (await res.json().catch(() => null)) as
              | { history?: MemberHistory; error?: string }
              | null;
            if (res.status >= 500) return fromBook();
            if (!res.ok || !body?.history) {
              return { ok: false as const, error: body?.error ?? "Could not load history." };
            }
            return { ok: true as const, history: body.history };
          } catch {
            return fromBook();
          }
        }}
        onEnqueue={(eventType, payload) => {
          const uuid = enqueue(eventType, payload, employee.id);
          void flush();
          return uuid ?? "";
        }}
        onComplete={() => {
          // Owner decision: the register locks after EVERY sale so the next
          // sale is PIN-attributed to whoever actually rings it.
          setBanner(null);
          // SESSION RESUME — a COMPLETED sale must never be re-parked by lock();
          // clear the live ref + stored snapshot first.
          // SLICE 14 — latch it, so nothing downstream can re-park this sale.
          saleCompletedRef.current = true;
          activeSaleRef.current = null;
          try {
            posStorageRemove(ACTIVE_SALE_KEY);
          } catch {
            // Best-effort.
          }
          setResumeSnapshot(null);
          // AM-D2 — the sale completed; its source order (if any) is superseded
          // by the sync. Drop the local pointer so the next sale is clean.
          // D170 O14 — hide it from the saved pickup book until the server
          // stops listing it (the sync closes it), so an offline hand-off is
          // never offered twice on this iPad.
          if (loadedOrderIdRef.current && pickupBookRef.current) {
            savePickupBook(markHandedOver(pickupBookRef.current, loadedOrderIdRef.current));
          }
          setLoadedOrderId(null);
          lock();
          void flush();
        }}
        onCancel={() => {
          // A cancelled resume leaves the hold parked (nothing was sold).
          // AM-D2 — a cancelled LOADED sale never completed, so its source
          // website order was NEVER superseded (that only happens on the sync's
          // completion): the order simply stays live in the pickup queue,
          // exactly what the owner wants (no lost order, no lost revenue).
          // SESSION RESUME — a cancelled sale is abandoned: drop any parked
          // snapshot so an explicit cancel is never silently resumed.
          activeSaleRef.current = null;
          try {
            posStorageRemove(ACTIVE_SALE_KEY);
          } catch {
            // Best-effort.
          }
          setResumeSnapshot(null);
          setResumeCart(null);
          setLoadedCart(null);
          setLoadedMember(null);
          setLoadedOrderId(null);
          setSaleActive(false);
        }}
      />
    );
  }

  return (
    <>
      <HomeScreen
        creds={creds}
        employee={employee!}
        drawer={drawer}
        online={online}
        pendingCount={pendingCount}
        rejectedCount={rejected.length}
        outbox={outbox}
        onDismissOutboxFailed={(id) => updateOutbox((box) => dismissOutboxFailed(box, id))}
        lastSyncAt={lastSyncAt}
        banner={shownBanner}
        menuReady={!!menuBundle}
        menuFetchedAt={menuBundle?.fetchedAt ?? null}
        lowStock={menuBundle ? lowStockCount(menuBundle.products) : 0}
        lastReceipt={lastReceipt}
        lastCloseSlip={lastCloseSlip}
        heldSale={heldSale}
        onStartSale={() => {
          // SESSION RESUME — a deliberate fresh start clears any parked sale so
          // the ID gate runs for the new customer.
          activeSaleRef.current = null;
          try {
            posStorageRemove(ACTIVE_SALE_KEY);
          } catch {
            // Best-effort.
          }
          setResumeSnapshot(null);
          setResumeCart(null);
          setLoadedCart(null);
          setLoadedMember(null);
          setSaleActive(true);
        }}
        onResumeHold={
          heldSale && effectiveBundle
            ? () => {
                // Rebuild against the CURRENT bundle: fresh prices, and
                // vanished/out-of-stock lines are dropped + reported.
                const rebuilt = rebuildHeldCart(heldSale, effectiveBundle.products);
                if (rebuilt.cart.length === 0) {
                  try {
                    posStorageRemove(HELD_SALE_KEY);
                  } catch {
                    // Best-effort.
                  }
                  setHeldSale(null);
                  setBanner("The held items are no longer sellable — the hold was cleared.");
                  return;
                }
                if (rebuilt.dropped.length > 0) {
                  setBanner(`Restored the held cart, but dropped: ${rebuilt.dropped.join(", ")}.`);
                }
                // SESSION RESUME — a B17 hold resume is a DIFFERENT customer's
                // parked cart and must re-run the ID gate: clear any past-gate
                // snapshot so it can't leak the previous customer's verdict.
                activeSaleRef.current = null;
                try {
                  posStorageRemove(ACTIVE_SALE_KEY);
                } catch {
                  // Best-effort.
                }
                setResumeSnapshot(null);
                setResumeCart(rebuilt.cart);
                setSaleActive(true);
              }
            : undefined
        }
        onDiscardHold={
          heldSale
            ? () => {
                try {
                  posStorageRemove(HELD_SALE_KEY);
                } catch {
                  // Best-effort.
                }
                setHeldSale(null);
                setBanner("Saved sale discarded.");
              }
            : undefined
        }
        onReprintLast={
          lastReceipt
            ? () => {
                const html = buildPosReceiptHtml(lastReceipt);
                // Reprint NEVER pops the drawer — no cash moves on a reprint.
                void printSlip(html, false, "reprint").then((msg) => {
                  if (msg) setBanner(msg);
                });
              }
            : undefined
        }
        onReprintCloseSlip={
          lastCloseSlip
            ? () => {
                // Owner D152: never pops the drawer.
                void printSlip(buildDrawerCloseSlipHtml(lastCloseSlip, { reprint: true }), false, "drawer_close").then((msg) => {
                  if (msg) setBanner(`The drawer close slip did not print: ${msg}`);
                });
              }
            : undefined
        }
        onNoSale={() => setNoSaleOpen(true)}
        onTill={(mode) => setTillMode(mode)}
        dropDue={dropDue}
        onDayReport={() => setDayReportOpen(true)}
        onVoidSale={() => setVoidOpen(true)}
        onReturnSale={() => {
          setReturnsPrefill(null);
          setReturnsOpen(true);
        }}
        // D198d - "i can not scan a receipt qr code to find the transaction".
        // A receipt scan on the home screen (wedge OR Socket SDK) opens the
        // Return screen with that sale already looked up. Stands down while
        // any other window is open so a scan never lands behind a modal.
        receiptScanEnabled={
          !returnsOpen && !noSaleOpen && !dayReportOpen && !voidOpen && !pickupOpen && !tillMode &&
          !printerSetupOpen && !leaderboardOpen && !interrupt
        }
        onReceiptScan={(code) => {
          setReturnsPrefill(code);
          setReturnsOpen(true);
        }}
        returnPolicyLabel={returnPolicyShortLabel(normalizePosReturnPolicy(menuBundle?.returnPolicy))}
        onLeaderboard={online ? () => setLeaderboardOpen(true) : undefined}
        onPrinterSetup={() => setPrinterSetupOpen(true)}
        printerMenuNote={printerNote}
        pickupCount={online ? pickupCount : offlinePickupCount}
        onPickupQueue={drawer && (online || offlinePickupCount !== null) ? () => setPickupOpen(true) : undefined}
        themeLabel={themeToggleLabel(theme)}
        onToggleTheme={() => setTheme((t) => toggleTheme(t))}
        medicalTestMode={medicalTestMode}
        medicalTestModeLabel={medicalTestModeToggleLabel(medicalTestMode)}
        medicalTestModeBanner={medicalTestModeBanner}
        medicalTestModeAvailable={medicalTestModeAvailable}
        onToggleMedicalTestMode={() => setMedicalTestMode((m) => toggleMedicalTestMode(m))}
        buildVersion={buildVersion ?? null}
        onApplyUpdate={
          // AN-0 — offered ONLY here on the home screen (a sale in progress
          // renders SaleFlow instead, and a held sale means a cart is parked
          // — never yank the app out from under either).
          updateWaiting && !heldSale
            ? () => {
                updateWaiting.postMessage({ type: "SKIP_WAITING" });
                // controllerchange (registered at boot) reloads the shell.
              }
            : undefined
        }
        onRefreshMenu={() => void refreshMenu()}
        onClearBanner={() => setBanner(null)}
        onLock={lock}
        onSyncNow={() => void flush()}
        offlineApprovalOk={offlineApprovalOk}
        onBreak={() => {
          if (!employee || !employee.clockedIn) return;
          setBreakError(null);
          setBreakOpen(true);
        }}
        onPunch={() => {
          if (!employee) return;
          // D211 — on a break, the same button means "Back from break".
          const intent = employee.clockedIn ? "out" : employee.onBreak ? "back" : "in";
          // Owner D124: ask the server directly and show its real answer.
          // The D84 rule (no clock-out while you own an open drawer) is
          // enforced by the server (toggleClock); its words are shown here,
          // never hidden in the sync queue. Only a network failure falls back
          // to the offline queue.
          const send = async (meal: "yes" | "no" | null) => {
            let answered = false;
            try {
              const res = await posFetch("/api/pos/clock", {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-pos-device-id": creds.deviceId,
                  "x-pos-device-key": creds.deviceKey,
                },
                body: JSON.stringify({ employeeId: employee.id, intent, meal }),
              });
              const b = (await res.json().catch(() => null)) as
                | { ok?: boolean; action?: "in" | "out" | "break_start" | "break_end"; at?: string | null; message?: string; error?: string; needMeal?: boolean; mealWarnAt?: string | null; employee?: { clockedIn: boolean; onBreak?: boolean; breakReason?: string | null } }
                | null;
              answered = b !== null;
              if (b?.ok && b.employee) {
                setEmployee((cur) =>
                  cur && cur.id === employee.id
                    ? { ...cur, clockedIn: b.employee!.clockedIn, onBreak: !!b.employee!.onBreak, breakReason: b.employee!.breakReason ?? null, mealWarnAt: b.mealWarnAt ?? null }
                    : cur,
                );
                void noteOfflineClock(employee.id, b.employee.clockedIn);
                setBanner(
                  (b.action === "in" || b.action === "out") && b.at
                    ? punchSuccessMessage(employee.fullName, b.action, b.at)
                    : (b.message ?? "Done."),
                );
                return;
              }
              if (b?.needMeal) {
                setMealAsk({ send: (answer) => void send(answer) });
                return;
              }
              if (answered) {
                setBanner(`${employee.fullName}: NOT clocked ${intent}. ${b?.error ?? "The server refused the punch."}`);
                return;
              }
            } catch {
              // fall through to the offline queue
            }
            if (shouldQueueOffline(answered, navigator.onLine)) {
              // D211 — offline "back from break" queues as an explicit "in";
              // the server ends the open break (toggleClock → endBreak).
              const qIntent = intent === "back" ? "in" : intent;
              enqueue("punch", { intent: qIntent }, employee.id);
              void noteOfflineClock(employee.id, qIntent === "in");
              setEmployee((cur) => (cur && cur.id === employee.id ? { ...cur, clockedIn: !employee.clockedIn, onBreak: false, breakReason: null } : cur));
              setBanner(
                `${employee.fullName}: no connection. Clock-${intent} saved on this register and will send when it reconnects. Check the back office time clock later.`,
              );
              void flush();
            }
          };
          void send(null);
        }}
      />
      {mealAsk ? (
        <RegisterMealQuestion
          onCancel={() => setMealAsk(null)}
          onAnswer={(answer) => {
            setMealAsk(null);
            mealAsk.send(answer);
          }}
        />
      ) : null}
      {/* D211 — clock out for lunch / other WITHOUT closing the drawer. The
          server records a break punch (no D84 guard); on success the register
          locks so nobody sells on the cashier's drawer while they are away.
          Breaks need the server: offline, the cashier is told to try again. */}
      {breakOpen && employee ? (
        <RegisterBreakModal
          name={employee.fullName}
          busy={breakBusy}
          error={breakError}
          onCancel={() => {
            if (breakBusy) return;
            setBreakOpen(false);
            setBreakError(null);
          }}
          onConfirm={(req: BreakRequest) => {
            if (breakBusy) return;
            setBreakBusy(true);
            setBreakError(null);
            void (async () => {
              try {
                const res = await posFetch("/api/pos/clock", {
                  method: "POST",
                  headers: {
                    "content-type": "application/json",
                    "x-pos-device-id": creds.deviceId,
                    "x-pos-device-key": creds.deviceKey,
                  },
                  body: JSON.stringify({ employeeId: employee.id, intent: "break", reason: req.reason, note: req.note }),
                });
                const b = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string } | null;
                if (b?.ok) {
                  setBreakOpen(false);
                  lock();
                  setBanner(b.message ?? `${employee.fullName}: on break.`);
                  return;
                }
                setBreakError(b?.error ?? "The server refused the break. You are still clocked in.");
              } catch {
                setBreakError("No connection. A break needs the internet — you are still clocked in. Try again in a moment.");
              } finally {
                setBreakBusy(false);
              }
            })();
          }}
        />
      ) : null}
      {/* SLICE L-14 — the blocking cancellation modal. Rendered FIRST among the
          modals and at a higher z-index than the sale flow, because it is the
          one message in this app that must never be worked around: by the time
          it appears, a cashier may be seconds from handing over product for an
          order Leafly has already cancelled. It has no close button by design. */}
      {interrupt ? (
        <RegisterInterruptModal
          interrupt={interrupt}
          employeeName={employee?.fullName ?? ""}
          onSubmit={async (rowId, disposition) => {
            if (!creds) return "This register is not set up.";
            try {
              const res = await posFetch("/api/pos/interrupts", {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-pos-device-id": creds.deviceId,
                  "x-pos-device-key": creds.deviceKey,
                },
                body: JSON.stringify({
                  rowId,
                  disposition,
                  employeeName: employee?.fullName ?? "",
                }),
              });
              if (!res.ok) {
                const body = (await res.json().catch(() => null)) as { error?: string } | null;
                return body?.error ?? `Could not record the decision (${res.status}).`;
              }
              return null;
            } catch {
              return "No connection — the decision was not recorded.";
            }
          }}
          onResolved={(disposition: CancelDisposition) => {
            setInterrupt(null);
            // The banner is what remains on screen after the modal closes, so
            // it has to carry the instruction the cashier now has to act on.
            setBanner(
              disposition === "void"
                ? "Leafly cancelled that order. Void this sale and restock anything already bagged."
                : "Leafly cancelled that order. Ring it up as a normal walk-in sale — it is no longer a Leafly order.",
            );
          }}
        />
      ) : null}
      {noSaleOpen && employee ? (
        <NoSaleModal
          creds={creds}
          employeeName={employee.fullName}
          onOfflineApprove={(pin, reason) => approveOffline(pin, "no_sale", reason)}
          onClose={() => setNoSaleOpen(false)}
          onApproved={(reason, approver) => {
            // Queue the audited no_sale event (validated + audited at sync),
            // then print the slip — PassPRNT's drawer kick fires AFTER the
            // print, so the drawer only ever opens behind this paper record.
            enqueue("no_sale", { reason, approvedByEmployeeId: approver.id }, employee.id);
            void flush();
            setNoSaleOpen(false);
            const bundleReceipt = menuBundle ? normalizePosReceiptConfig(menuBundle.receipt) : null;
            const html = buildNoSaleSlipHtml({
              registerLabel: creds.name,
              openedAtIso: new Date().toISOString(),
              reason,
              openedByName: employee.fullName,
              approvedByName: approver.fullName,
              headerText: bundleReceipt?.headerText ?? null,
              addressLines: bundleReceipt ? receiptAddressLines(bundleReceipt) : [],
            });
            void printSlip(html, true, "no_sale").then((msg) => {
              if (msg) setBanner(msg);
            });
          }}
        />
      ) : null}
      {dayReportOpen && employee ? (
        <DayReportModal
          creds={creds}
          receiptConfig={menuBundle ? normalizePosReceiptConfig(menuBundle.receipt) : null}
          unsentCount={queue.filter((e) => !e.rejectedReason).length}
          approveOffline={(pin, reason) => approveOffline(pin, "day_report", reason)}
          onClose={() => setDayReportOpen(false)}
        />
      ) : null}
      {leaderboardOpen ? (
        <LeaderboardModal creds={creds} onClose={() => setLeaderboardOpen(false)} />
      ) : null}
      {printerSetupOpen ? (
        <PrinterSetupModal
          deviceLabel={creds.name}
          onClose={() => {
            setPrinterSetupOpen(false);
            // Re-read the pairing: it may have just been set or forgotten.
            setPrinterNote(describePairing(getPairedPrinter()));
          }}
          onBanner={(msg) => setBanner(msg)}
        />
      ) : null}
      {voidOpen && employee ? (
        <VoidSaleModal
          creds={creds}
          employeeName={employee.fullName}
          offline={offlineReversal}
          onClose={() => setVoidOpen(false)}
          onVoided={(slipHtml, message) => {
            setVoidOpen(false);
            setBanner(message);
            // Print the void slip; the drawer POPS — the cash goes back out.
            void printSlip(slipHtml, true, "refund").then((msg) => {
              if (msg) setBanner(msg);
            });
          }}
        />
      ) : null}
      {returnsOpen && employee ? (
        <ReturnsModal
          creds={creds}
          initialReceipt={returnsPrefill}
          offline={offlineReversal}
          policyText={returnPolicySummary(normalizePosReturnPolicy(menuBundle?.returnPolicy))}
          employeeName={employee.fullName}
          onClose={() => {
            setReturnsOpen(false);
            setReturnsPrefill(null);
          }}
          onReturned={(receiptHtml, message) => {
            setReturnsOpen(false);
            setReturnsPrefill(null);
            setBanner(message);
            // Print the refund receipt; the drawer POPS — the refund cash goes out.
            void printSlip(receiptHtml, true, "refund").then((msg) => {
              if (msg) setBanner(msg);
            });
          }}
        />
      ) : null}
      {pickupOpen && employee && drawer ? (
        <PickupQueueModal
          creds={creds}
          employee={employee}
          getBook={() => pickupBookRef.current}
          onClose={() => setPickupOpen(false)}
          onCancelled={(queueLength) => {
            // SLICE L-36 - the modal re-read the queue after the cancel; its
            // length is the truth for the home-screen badge.
            if (typeof queueLength === "number") setPickupCount(queueLength);
          }}
          onLoaded={async (loaded) => {
            // AM-D2 — the order is NOT superseded on load; it stays active and
            // is only cancelled when THIS sale completes (sync-store). Rebuild
            // its lines against the CURRENT bundle (fresh prices, live promos;
            // vanished/out-of-stock dropped + reported) and open the sale with
            // the linked customer pre-attached. The ID gate still runs first.
            setPickupOpen(false);
            setPickupCount((c) => (typeof c === "number" && c > 0 ? c - 1 : c));
            if (!effectiveBundle) {
              setBanner(`Order ${loaded.orderNumber} was loaded but the menu isn't ready — refresh the menu and ring the items manually.`);
              return;
            }
            let rebuilt = rebuildOrderCart(loaded.lines, effectiveBundle.products);
            // R74 S43: a line missing from the menu usually means this
            // register's saved menu is old (e.g. it predates the Cultivera
            // import). Pull a fresh menu ONCE and rebuild before dropping.
            if (rebuilt.dropped.some((d) => d.endsWith("(no longer on the menu)"))) {
              const fresh = await refreshMenu();
              if (fresh) rebuilt = rebuildOrderCart(loaded.lines, applyMedicalTestMode(fresh, medicalTestMode).products);
            }
            const parts: string[] = [
              // SLICE L-12 - name the marketplace IN the banner.
              //
              // The badge is on the queue tile and on the detail pane, but
              // both of those disappear the instant the modal closes, and
              // what remains on screen is this banner over an open sale. If
              // the origin is not in this sentence, it is nowhere - and this
              // sale is exactly the one the owner asked about: "what happens
              // when leafly cancels an order already loaded into a register
              // sale". A cashier who never knew it was a Leafly order cannot
              // make sense of the cancellation notice when it arrives.
              loaded.isMarketplace && (loaded.originLabel ?? "").trim() !== ""
                ? `${loaded.originLabel} order ${loaded.orderNumber} (${loaded.customerLabel}) loaded into this sale.`
                : `Order ${loaded.orderNumber} (${loaded.customerLabel}) loaded into this sale.`,
            ];
            if (rebuilt.dropped.length > 0) parts.push(`Dropped: ${rebuilt.dropped.join(", ")}.`);
            if (loaded.customerNote) parts.push(`Customer note: ${loaded.customerNote}`);
            setBanner(parts.join(" "));
            // SESSION RESUME — a loaded website order re-runs the ID gate; clear
            // any past-gate snapshot so it can't skip verification for a
            // different customer.
            activeSaleRef.current = null;
            try {
              posStorageRemove(ACTIVE_SALE_KEY);
            } catch {
              // Best-effort.
            }
            setResumeSnapshot(null);
            setResumeCart(null);
            setLoadedCart(rebuilt.cart.length > 0 ? rebuilt.cart : null);
            setLoadedMember(loaded.member);
            // AM-D2 — carry the source order id so the sync supersedes it only
            // when THIS register sale completes (never on load).
            setLoadedOrderId(loaded.orderId);
            setSaleActive(true);
          }}
        />
      ) : null}
      {tillMode && employee ? (
        <TillModal
          creds={creds}
          mode={tillMode}
          employeeName={employee.fullName}
          standardFloatMinor={standardFloatMinor}
          drawerSessionId={drawer?.sessionId ?? null}
          atmDrop={normalizeAtmDropSettings(menuBundle?.atmDrop)}
          swapApprovalRequired={normalizeRegisterSwitches(menuBundle?.registerSwitches).swapApprovalRequired}
          queueOffline={(payload, actorId) => enqueue("till_action", payload as unknown as Record<string, unknown>, actorId)}
          onClose={() => setTillMode(null)}
          onDone={(mode, drawerInfo, message, actorEmployeeId, closeSlipRaw) => {
            setTillMode(null);
            if (mode === "close") {
              // Owner D151–D153 (2026-11-03): print the DRAWER CLOSED slip to
              // leave with the till, so the second counter knows whose till
              // it is. No amounts on it (the close is blind). The drawer was
              // already opened for the count, so this never pops it. Printing
              // never blocks: the close is already saved.
              const slip =
                parseCloseSlipInfo(closeSlipRaw) ??
                fallbackCloseSlipInfo({
                  sessionId: drawer?.sessionId ?? null,
                  registerName: creds.name,
                  closedByName: employee.fullName,
                  businessDay: drawer?.businessDay ?? null,
                  openedAt: drawer?.openedAt ?? null,
                  closedAt: new Date().toISOString(),
                });
              setLastCloseSlip(slip);
              void printSlip(buildDrawerCloseSlipHtml(slip), false, "drawer_close").then((msg) => {
                if (msg) {
                  setBanner(
                    `${message} The drawer close slip did not print: ${msg} Reprint it from MORE ▸ Reprint drawer close slip.`,
                  );
                }
              });
            }
            if (mode === "open") setDrawer(drawerInfo);
            if (mode === "close") setDrawer(null);
            // D161 — keep the offline cache's drawer in step.
            if (mode === "open") void noteOfflineDrawer(drawerInfo);
            if (mode === "close") void noteOfflineDrawer(null);
            // Fix Phase 6 (G-61, owner D84): keep the clock-out guard current.
            // Count-in under THIS employee's PIN adds the drawer; a close
            // removes it (whoever closed it). Closing does NOT clock out.
            const closedId = mode === "close" ? (drawer?.sessionId ?? null) : null;
            const openedId = mode === "open" && drawerInfo && actorEmployeeId === employee.id ? drawerInfo.sessionId : null;
            if (closedId || openedId) {
              const ids = (employee.openDrawerSessionIds ?? []).filter((x) => x !== closedId);
              if (openedId && !ids.includes(openedId)) ids.push(openedId);
              setEmployee({ ...employee, openDrawerSessionIds: ids, clockOutBlockedMessage: ids.length > 0 ? employee.clockOutBlockedMessage : null });
            }
            setBanner(message);
          }}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Setup screen — one-time device provisioning
// ---------------------------------------------------------------------------

/** Present when the screen is RE-pairing a register whose pairing died. */
type RepairContext = {
  problem: PairingProblem;
  currentDeviceId: string;
  currentName: string;
  unsyncedCount: number;
  rejectedCount: number;
  online: boolean;
  onRecheck: () => void;
};

function SetupScreen({
  onProvisioned,
  repair,
}: {
  onProvisioned: (c: DeviceCreds) => void;
  repair?: RepairContext;
}) {
  // Re-pair: a key-only problem keeps the SAME device id (rotate/reactivate),
  // so it is pre-filled; a retired device usually gets a new one.
  const [deviceId, setDeviceId] = useState(
    repair && repair.problem === "key_rejected" ? repair.currentDeviceId : "",
  );
  const [deviceKey, setDeviceKey] = useState("");
  // Re-pair starts COLLAPSED behind an explicit button so a passer-by sees a
  // plain "call a manager" screen, not an inviting form.
  const [formOpen, setFormOpen] = useState(!repair);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    // B25 — shape-check BEFORE the network call. The device id is a UUID and
    // the key is a 32-char random string; a swap (the exact field mix-up that
    // blocked first provisioning) is detected and corrected here, and a
    // malformed id gets a human explanation instead of the server's terse 401.
    const checked = checkSetupCredentials(deviceId, deviceKey);
    if (checked.swapped) {
      setDeviceId(checked.deviceId);
      setDeviceKey(checked.deviceKey);
      setNotice("The id and key were in each other's fields — swapped them back for you.");
    }
    if (checked.problem) {
      setError(checked.problem);
      setBusy(false);
      return;
    }
    // Register rotation slice — never strand unsynced sales: they can only
    // sync under the device id that rang them (checkEnvelopeForDevice).
    if (repair) {
      const plan = planRepair({
        currentDeviceId: repair.currentDeviceId,
        nextDeviceId: checked.deviceId,
        unsyncedCount: repair.unsyncedCount,
      });
      if (!plan.ok) {
        setError(plan.problem);
        setBusy(false);
        return;
      }
    }
    try {
      const res = await posFetch("/api/pos/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pos-device-id": checked.deviceId,
          "x-pos-device-key": checked.deviceKey,
        },
        body: JSON.stringify({ events: [] }),
      });
      const body = (await res.json().catch(() => null)) as
        | { device?: { name: string; registerId: string | null }; error?: string }
        | null;
      if (!res.ok || !body?.device) {
        // B26 — a shape-valid key the server still refuses means the key
        // doesn't match this device row's hash: a stale key (rotated since
        // it was copied) or credentials from a different device row.
        const raw = body?.error ?? "Verification failed — check the id and key.";
        setError(
          raw === "Device key rejected."
            ? "Device key rejected — the key doesn't match this device id. The key is CASE-SENSITIVE and " +
                "only the NEWEST key works (rotating invalidates all older ones). In Admin → Registers → " +
                "POS devices: rotate the key on the SAME device row as this id, then copy BOTH values " +
                "shown together and paste them here without retyping."
            : raw,
        );
        return;
      }
      onProvisioned({
        deviceId: checked.deviceId,
        deviceKey: checked.deviceKey,
        name: body.device.name,
        registerId: body.device.registerId,
      });
    } catch {
      setError("Could not reach the server — connect to the internet for first-time setup.");
    } finally {
      setBusy(false);
    }
  };

  const repairMsg = repair ? pairingProblemMessage(repair.problem) : null;

  return (
    <main className="pos-shell flex min-h-screen flex-col items-center justify-center p-6 pt-[max(1.5rem,env(safe-area-inset-top))]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/pos/wordmark.png" alt="Greenway Marijuana" className="pos-wordmark mb-6 h-9 w-auto opacity-90" />
      <div className="w-full max-w-md rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-8 shadow-[var(--pos-shadow)]">
        {repair && repairMsg ? (
          <>
            <h1 className="text-xl font-semibold">{repairMsg.title}</h1>
            <p className="mt-1 text-xs text-[var(--pos-text-faint)]">Saved pairing: {repair.currentName}</p>
            <p className="mt-3 text-sm text-[var(--pos-text-muted)]">{repairMsg.detail}</p>
            {repair.unsyncedCount > 0 ? (
              <p className="mt-3 rounded-lg bg-[var(--pos-warn-soft)] px-3 py-2 text-sm text-[var(--pos-warn)]">
                {repair.unsyncedCount} unsynced event{repair.unsyncedCount === 1 ? " is" : "s are"} saved on this iPad and
                will be kept. They can only sync under the old device: in the back office use &ldquo;Reactivate with new
                key&rdquo; on the old device row, and enter that id + new key here.
              </p>
            ) : null}
            {repair.rejectedCount > 0 ? (
              <p className="mt-3 text-xs text-[var(--pos-text-muted)]">
                {repair.rejectedCount} rejected event{repair.rejectedCount === 1 ? "" : "s"} held for review stay on this iPad.
              </p>
            ) : null}
            <p className="mt-3 text-sm text-[var(--pos-text-muted)]">
              Only a manager can fix this. In the back office open Register Activity → POS devices, then either
              provision a new device or reactivate this one, and enter the device id + key shown there.
            </p>
            {!formOpen ? (
              <div className="mt-6 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(true)}
                  className="pos-tile w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-bold text-[var(--pos-accent-ink)]"
                >
                  Re-pair this register (manager)
                </button>
                <button
                  type="button"
                  onClick={repair.onRecheck}
                  disabled={!repair.online}
                  className="pos-tile w-full rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] py-3 text-sm font-semibold disabled:opacity-40"
                >
                  {repair.online ? "Check again" : "Offline — reconnect to check"}
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Register setup</h1>
            <p className="mt-2 text-sm text-[var(--pos-text-muted)]">
              A manager provisions this iPad in the back office (Register Activity → POS devices) and
              enters the device id + one-time key here. The key is stored only on this device.
            </p>
          </>
        )}
        {formOpen ? (
        <>
        {/* B26 — autoCapitalize/autoCorrect OFF: the key is case-sensitive
            base64url and iOS silently capitalizes the first letter and
            autocorrects typed keys, which the server then (correctly)
            rejects. spellCheck alone does not stop either behavior. */}
        <label className="mt-6 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">Device id</label>
        <input
          className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-3 font-mono text-sm"
          value={deviceId}
          onChange={(e) => setDeviceId(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">Device key</label>
        <input
          className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-3 font-mono text-sm"
          value={deviceKey}
          onChange={(e) => setDeviceKey(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        {notice ? <p className="mt-4 rounded-lg bg-[var(--pos-info-soft)] px-3 py-2 text-sm text-[var(--pos-info)]">{notice}</p> : null}
        {error ? <p className="mt-4 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">{error}</p> : null}
        <button
          type="button"
          onClick={() => void verify()}
          disabled={busy || !deviceId.trim() || !deviceKey.trim()}
          className="pos-tile mt-6 w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-bold text-[var(--pos-accent-ink)] disabled:opacity-40"
        >
          {busy ? "Verifying…" : "Verify & save"}
        </button>
        {repair ? (
          <button
            type="button"
            onClick={() => {
              setFormOpen(false);
              setError(null);
              setNotice(null);
              setDeviceKey("");
            }}
            className="pos-tile mt-3 w-full rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] py-2.5 text-sm"
          >
            Cancel
          </button>
        ) : null}
        </>
        ) : null}
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// D161 — offline PIN helpers
// ---------------------------------------------------------------------------

/** The audit payload queued with every offline PIN use (re-judged at sync). */
function offlineAuthPayload(
  kind: OfflineAuthPayload["kind"],
  reason: OfflineReason,
  rec: OfflineRecord,
  rosterAt: string | null,
  keyId: string,
  extra: { purpose?: OfflineAuthPayload["purpose"]; intent?: OfflineAuthPayload["intent"] } = {},
): Record<string, unknown> {
  const p: OfflineAuthPayload = { kind, reason, armedAt: rec.armedAt, rosterAt, keyId, ...extra };
  return p as unknown as Record<string, unknown>;
}

/**
 * POST to a PIN endpoint with a hard timeout, reporting HOW it failed so the
 * caller can apply offlineFallbackAllowed (throw/timeout/5xx → offline check;
 * a 4xx "no" is final). The timeout matters: a captive Wi-Fi or a dead
 * gateway can hang a request for a minute while a customer waits.
 */
async function postPinRequest(
  path: string,
  creds: DeviceCreds,
  payload: Record<string, unknown>,
): Promise<{ res: Response | null; body: unknown; threw: boolean; aborted: boolean }> {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), ONLINE_UNLOCK_TIMEOUT_MS) : null;
  try {
    const res = await posFetch(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pos-device-id": creds.deviceId,
        "x-pos-device-key": creds.deviceKey,
      },
      body: JSON.stringify(payload),
      signal: ctl?.signal,
    });
    const body = (await res.json().catch(() => null)) as unknown;
    return { res, body, threw: false, aborted: false };
  } catch {
    return { res: null, body: null, threw: true, aborted: !!ctl?.signal.aborted };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Small lock-screen line: can this iPad be unlocked without the internet? */
function OfflineReadyChip({ readiness }: { readiness: OfflineReadiness | null }) {
  if (!readiness) return null;
  const tone =
    readiness.state === "ready"
      ? "border-[var(--pos-accent-border)] text-[var(--pos-accent)]"
      : readiness.state === "off"
        ? "border-[var(--pos-border)] text-[var(--pos-text-muted)]"
        : "border-[var(--pos-warn)] text-[var(--pos-warn)]";
  return (
    <p data-testid="offline-ready-chip" className={`mb-3 max-w-md rounded-full border px-3 py-1 text-center text-xs font-semibold ${tone}`}>
      {readiness.state === "ready" ? "🔐 " : "⚠️ "}
      {readiness.text}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Lock screen — PIN pad + clock in/out
// ---------------------------------------------------------------------------

function LockScreen({
  creds,
  online,
  pendingCount,
  banner,
  buildVersion,
  updateReady,
  versionVerdict,
  guidedAccessNotice,
  webRegistersOff,
  onForceRefresh,
  onClearBanner,
  onUnlocked,
  onUnlockedOffline,
  onOfflinePunch,
  offlineReadiness: offlineReady,
  onPunched,
  lookupBundle,
  onProductImage,
  onProductDetails,
}: {
  creds: DeviceCreds;
  online: boolean;
  pendingCount: number;
  banner: string | null;
  buildVersion: string | null;
  updateReady: boolean;
  /** D143 — the bold "am I on the newest version?" answer. */
  versionVerdict: RegisterVersionVerdict;
  /** D146 — owner policy: Guided Access off on the native app. */
  guidedAccessNotice: ReturnType<typeof guidedAccessGate>;
  /**
   * D241 — this is a browser register and the cached owner setting says
   * browser registers are off. Online, the server decides (always fresh);
   * offline, this blocks the on-device unlock.
   */
  webRegistersOff: boolean;
  onForceRefresh: () => void;
  onClearBanner: () => void;
  /** The cached menu bundle the price lookup browses (null = not downloaded yet). */
  lookupBundle: PosMenuBundle | null;
  onProductImage?: (productId: string) => Promise<{ url: string; isFallback: boolean } | null>;
  onProductDetails?: ProductDetailsFn;
  onUnlocked: (emp: UnlockedEmployee, drawer: DrawerInfo, registerId: string, defaultFloatMinor: number | null) => void;
  /** Owner D124: the server's answer to a lock-screen clock in / out. */
  onPunched: (message: string) => void;
  /** D161 — the PIN matched an armed record on this iPad (server unreachable). */
  onUnlockedOffline: (rec: OfflineRecord, reason: OfflineReason) => void;
  /** D161 — queue an offline clock punch; returns the message, or null if it could not queue. */
  onOfflinePunch: (rec: OfflineRecord, intent: "in" | "out", reason: OfflineReason) => string | null;
  /** D161 — the lock-screen chip ("Offline unlock ready: 9 people"). */
  offlineReadiness: OfflineReadiness | null;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"unlock" | "clock">("unlock");
  // Lock-screen price lookup: read-only full-screen browse, no PIN.
  const [lookupOpen, setLookupOpen] = useState(false);
  const lookupBlocked = priceLookupUnavailableReason(lookupBundle);
  const closeLookup = useCallback(() => setLookupOpen(false), []);

  // Owner D124 / Q-E-6 ("Anyone can clock in and out on a locked register"):
  // the clock pad goes straight to /api/pos/clock with the PIN. No unlock
  // step, so nothing about unlocking can get in the way of a clock-out, and
  // the server's real answer (success or the exact refusal) is shown here.
  const [clockNotice, setClockNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // D161 — offline clock: the PIN was checked on this iPad. The punch is
  // queued with an EXPLICIT intent (the replay asserts it, never toggles).
  const [offlineClockFor, setOfflineClockFor] = useState<{ rec: OfflineRecord; reason: OfflineReason } | null>(null);
  // GW-105 — the PIN is held only while the meal question is on the screen.
  const [mealPin, setMealPin] = useState<string | null>(null);
  const submitClock = async (meal: "yes" | "no" | null = null, again: string | null = null) => {
    if ((again ?? pin).length < 4 || busy) return;
    setBusy(true);
    setError(null);
    setClockNotice(null);
    setOfflineClockFor(null);
    const typed = again ?? pin;
    try {
      const r = await postPinRequest("/api/pos/clock", creds, { pin: typed, meal });
      const b = r.body as
        | { ok?: boolean; action?: "in" | "out" | "break_start" | "break_end"; at?: string | null; message?: string; error?: string; needMeal?: boolean; employee?: { fullName: string; clockedIn?: boolean }; offline?: unknown }
        | null;
      if (r.res && !offlineFallbackAllowed({ threw: false, status: r.res.status })) {
        setPin("");
        if (b?.ok) {
          // D161 — a PIN-proven punch also arms offline unlock.
          void armOfflineFromOnline(typed, b.offline, typeof b.employee?.clockedIn === "boolean" ? b.employee.clockedIn : null);
          const text =
            (b.action === "in" || b.action === "out") && b.at && b.employee
              ? punchSuccessMessage(b.employee.fullName, b.action, b.at)
              : (b.message ?? "Done."); // D211 — a PIN punch while on break ends the break (server words)
          setClockNotice({ ok: true, text });
          onPunched(text);
          setMode("unlock");
          return;
        }
        if (b?.needMeal) {
          setMealPin(typed);
          return;
        }
        const who = b?.employee?.fullName ? `${b.employee.fullName}: ` : "";
        setClockNotice({ ok: false, text: `${who}NOT clocked in or out. ${b?.error ?? "The server refused the punch."}` });
        return;
      }
      // Server unreachable / timed out / 5xx → check the PIN on this iPad.
      const reason = offlineReasonFor({ online, threw: r.threw, aborted: r.aborted, status: r.res?.status ?? null });
      const v = await verifyOfflinePin(typed);
      setPin("");
      if (!v.ok) {
        setClockNotice({
          ok: false,
          text: `Could not reach the server, and the offline PIN check said: ${v.message} Nothing was recorded.`,
        });
        return;
      }
      setOfflineClockFor({ rec: v.record, reason });
    } finally {
      setBusy(false);
    }
  };
  const confirmOfflineClock = (intent: "in" | "out") => {
    const pending = offlineClockFor;
    setOfflineClockFor(null);
    if (!pending) return;
    const msg = onOfflinePunch(pending.rec, intent, pending.reason);
    if (!msg) {
      setClockNotice({ ok: false, text: "This iPad is not bound to a register yet, so the punch could not be saved. Nothing was recorded." });
      return;
    }
    setClockNotice({ ok: true, text: msg });
    onPunched(msg);
    setMode("unlock");
  };

  const submit = async () => {
    if (pin.length < 4 || busy) return;
    if (mode === "clock") return submitClock();
    // D146 — owner policy "block": no unlock while the iPad is not pinned to
    // the register. Clock in/out and price lookup still work.
    if (guidedAccessNotice.show && guidedAccessNotice.block) {
      setError(guidedAccessNotice.detail);
      setPin("");
      return;
    }
    setBusy(true);
    setError(null);
    setClockNotice(null);
    const typed = pin;
    try {
      const r = await postPinRequest("/api/pos/unlock", creds, { pin: typed });
      const body = r.body as
        | {
            employee?: UnlockedEmployee;
            register?: { id: string; defaultFloatMinor?: number | null };
            drawer?: DrawerInfo;
            error?: string;
            offline?: unknown;
          }
        | null;
      if (r.res && !offlineFallbackAllowed({ threw: false, status: r.res.status })) {
        // The server ANSWERED. A "no" (wrong PIN, throttled, handbook, not
        // bound) is final — the offline check is never a second chance.
        if (!r.res.ok || !body?.employee || !body.register) {
          setError(body?.error ?? "Unlock failed.");
          setPin("");
          return;
        }
        // D161 — arm this person for offline unlock (PIN → verifier on this
        // iPad; the PIN itself is never stored). Never blocks the unlock.
        void armOfflineFromOnline(typed, body.offline, body.employee.clockedIn);
        onUnlocked(body.employee, body.drawer ?? null, body.register.id, body.register.defaultFloatMinor ?? null);
        setPin("");
        return;
      }
      // D161 — no answer (offline, timeout, network) or a 5xx: check the PIN
      // on this iPad against the armed list.
      const reason = offlineReasonFor({ online, threw: r.threw, aborted: r.aborted, status: r.res?.status ?? null });
      // D241 — browser registers off (cached owner setting): no offline unlock here.
      if (webRegistersOff) {
        setPin("");
        setError(WEB_REGISTERS_OFF_MESSAGE);
        return;
      }
      const v = await verifyOfflinePin(typed);
      setPin("");
      if (!v.ok) {
        setError(
          reason === "server_error"
            ? `The server is having trouble. Offline check: ${v.message}`
            : reason === "timeout"
              ? `The server did not answer in time. Offline check: ${v.message}`
              : `No internet. Offline check: ${v.message}`,
        );
        return;
      }
      onUnlockedOffline(v.record, reason);
    } finally {
      setBusy(false);
    }
  };

  const press = (d: string) => {
    setError(null);
    if (d === "⌫") setPin((p) => p.slice(0, -1));
    else if (pin.length < 6) setPin((p) => p + d);
  };

  return (
    <main className="pos-shell flex min-h-screen flex-col items-center justify-center p-6 pt-[max(1.5rem,env(safe-area-inset-top))]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/pos/wordmark.png" alt="Greenway Marijuana" className="pos-wordmark mb-5 h-10 w-auto opacity-90" />
      <StatusChips online={online} pendingCount={pendingCount} name={creds.name} />
      {/* D161 — can this iPad be unlocked if the internet drops? */}
      <OfflineReadyChip readiness={offlineReady} />
      {/* D143 — owner: "Please add to the lock screen of the app something
          bold that says I am running the newest version and all is good." */}
      <VersionBanner verdict={versionVerdict} />
      {webRegistersOff ? (
        <div role="alert" className="mb-4 w-full max-w-xl rounded-2xl border-2 border-[var(--pos-danger-border)] bg-[var(--pos-danger-soft)] px-5 py-3 text-center text-[var(--pos-danger)]">
          <p className="text-base font-extrabold tracking-wide">BROWSER REGISTERS ARE TURNED OFF</p>
          <p className="mt-1 text-sm">{WEB_REGISTERS_OFF_MESSAGE} Clock in / out still works here.</p>
        </div>
      ) : null}
      {guidedAccessNotice.show ? (
        <div role="alert" className="mb-4 w-full max-w-xl rounded-2xl border-2 border-[var(--pos-danger-border)] bg-[var(--pos-danger-soft)] px-5 py-3 text-center text-[var(--pos-danger)]">
          <p className="text-base font-extrabold tracking-wide">{guidedAccessNotice.headline}</p>
          <p className="mt-1 text-sm">{guidedAccessNotice.detail}</p>
        </div>
      ) : null}
      {banner ? (
        <button type="button" onClick={onClearBanner} className="mb-4 max-w-md rounded-lg bg-[var(--pos-warn-soft)] px-4 py-2 text-sm text-[var(--pos-warn)]">
          {banner} <span className="underline">dismiss</span>
        </button>
      ) : null}
      {clockNotice ? (
        <button
          type="button"
          onClick={() => setClockNotice(null)}
          className={`mb-4 max-w-md rounded-xl px-4 py-3 text-base font-semibold ${
            clockNotice.ok
              ? "bg-[var(--pos-accent-soft)] text-[var(--pos-accent)]"
              : "bg-[var(--pos-danger-soft)] text-[var(--pos-danger)]"
          }`}
        >
          {clockNotice.ok ? "✅ " : "⚠️ "}
          {clockNotice.text} <span className="text-sm font-normal underline">ok</span>
        </button>
      ) : null}
      {mealPin ? (
        <RegisterMealQuestion
          onCancel={() => setMealPin(null)}
          onAnswer={(answer) => {
            const held = mealPin;
            setMealPin(null);
            void submitClock(answer, held);
          }}
        />
      ) : null}
      {offlineClockFor ? (
        <div role="dialog" aria-label="Offline clock" className="mb-4 w-full max-w-md rounded-2xl border-2 border-[var(--pos-warn)] bg-[var(--pos-warn-soft)] p-4 text-center">
          <p className="text-base font-bold text-[var(--pos-warn)]">
            Offline: {offlineClockFor.rec.fullName}, are you clocking in or out?
          </p>
          <p className="mt-1 text-xs text-[var(--pos-text-muted)]">
            PIN checked on this iPad. This iPad last saw you {offlineClockFor.rec.clockedIn ? "clocked IN" : "clocked OUT"}.
          </p>
          <div className="mt-3 flex justify-center gap-3">
            <button type="button" onClick={() => confirmOfflineClock("in")} className="pos-tile min-h-12 rounded-xl bg-[var(--pos-accent)] px-5 py-2 font-bold text-[var(--pos-accent-ink)]">
              Clock IN
            </button>
            <button type="button" onClick={() => confirmOfflineClock("out")} className="pos-tile min-h-12 rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-5 py-2 font-bold">
              Clock OUT
            </button>
            <button type="button" onClick={() => setOfflineClockFor(null)} className="text-sm underline">
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      <h1 className="text-2xl font-semibold">{mode === "unlock" ? "Enter PIN to unlock" : "⏱️ Enter PIN to clock in / out"}</h1>
      {mode === "clock" ? (
        <p className="mt-1 max-w-sm text-center text-xs text-[var(--pos-text-muted)]">
          Back from lunch or a break? Enter your PIN here to clock back in (owner D211). Going on a break? Unlock, then MORE → Clock out for a break.
        </p>
      ) : null}
      <div className="mt-4 flex gap-3" aria-label="PIN">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full ${i < pin.length ? "bg-[var(--pos-accent)]" : "bg-[var(--pos-surface-hover)]"}`}
          />
        ))}
      </div>
      {error ? <p className="mt-4 max-w-sm rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-center text-sm text-[var(--pos-danger)]">{error}</p> : null}
      <div className="mt-6 grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "GO"].map((k) =>
          k === "GO" ? (
            <button
              key={k}
              type="button"
              onClick={() => void submit()}
              disabled={pin.length < 4 || busy}
              className="pos-tile h-16 w-20 rounded-xl bg-[var(--pos-accent)] text-lg font-bold text-[var(--pos-accent-ink)] disabled:opacity-40"
            >
              {busy ? "…" : "GO"}
            </button>
          ) : (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className="pos-tile h-16 w-20 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] text-xl font-semibold active:bg-[var(--pos-surface-hover)]"
            >
              {k}
            </button>
          ),
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          setMode((m) => (m === "unlock" ? "clock" : "unlock"));
          setPin("");
          setError(null);
          setClockNotice(null);
        }}
        className={
          mode === "unlock"
            ? "pos-tile mt-6 min-h-12 rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-6 py-3 text-base font-bold"
            : "mt-6 text-sm text-[var(--pos-text-muted)] underline"
        }
      >
        {mode === "unlock" ? "⏱️ Clock in / Clock out" : "Back to unlock"}
      </button>
      {/* Price lookup — no PIN. Opens the menu full screen; scan a package
          to see its price and every detail. Read-only: it cannot ring a sale. */}
      <button
        type="button"
        onClick={() => {
          setPin("");
          setError(null);
          setLookupOpen(true);
        }}
        disabled={lookupBlocked !== null}
        title={lookupBlocked ?? "Scan or search any product to see its price"}
        className="pos-tile mt-5 min-h-12 rounded-xl border border-[var(--pos-accent-border)] bg-[var(--pos-accent-soft)] px-6 py-3 text-base font-bold text-[var(--pos-accent)] disabled:opacity-40"
      >
        🔍 Price lookup
      </button>
      {lookupBlocked ? <p className="mt-1 max-w-xs text-center text-xs text-[var(--pos-text-muted)]">{lookupBlocked}</p> : null}
      {lookupOpen && lookupBundle ? (
        <PriceLookupScreen
          bundle={lookupBundle}
          onProductImage={online ? onProductImage : undefined}
          onProductDetails={online ? onProductDetails : undefined}
          onClose={closeLookup}
        />
      ) : null}
      {/* AN-1 — build identity + the update/force-refresh affordance. The
          version here is the RUNNING build; when the server reports a newer
          deploy (or a worker is parked) the button turns into an explicit
          update prompt. Force refresh is always reachable as the last-resort
          escape hatch the owner asked for. */}
      <div className="mt-8 flex flex-col items-center gap-2">
        {updateReady ? (
          <button
            type="button"
            onClick={onForceRefresh}
            className="rounded-lg bg-[var(--pos-accent)] px-4 py-2 text-sm font-semibold text-[var(--pos-accent-ink)]"
          >
            Update available — tap to refresh
          </button>
        ) : (
          <button
            type="button"
            onClick={onForceRefresh}
            className="text-xs text-[var(--pos-text-muted)] underline"
          >
            Force refresh
          </button>
        )}
        <span className="text-xs text-[var(--pos-text-muted)]">v{buildVersion ?? "dev"}</span>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Home screen — unlocked register
// ---------------------------------------------------------------------------

function HomeScreen({
  creds,
  employee,
  drawer,
  online,
  pendingCount,
  rejectedCount,
  outbox,
  onDismissOutboxFailed,
  lastSyncAt,
  banner,
  menuReady,
  menuFetchedAt,
  lowStock,
  lastReceipt,
  lastCloseSlip,
  heldSale,
  onStartSale,
  onResumeHold,
  onDiscardHold,
  onReprintLast,
  onReprintCloseSlip,
  onNoSale,
  onTill,
  onDayReport,
  onVoidSale,
  onReturnSale,
  receiptScanEnabled,
  onReceiptScan,
  returnPolicyLabel,
  onLeaderboard,
  onPrinterSetup,
  printerMenuNote,
  pickupCount,
  onPickupQueue,
  themeLabel,
  onToggleTheme,
  medicalTestMode,
  medicalTestModeLabel,
  medicalTestModeBanner,
  medicalTestModeAvailable,
  onToggleMedicalTestMode,
  dropDue,
  buildVersion,
  onApplyUpdate,
  onRefreshMenu,
  onClearBanner,
  onLock,
  onSyncNow,
  onPunch,
  onBreak,
  offlineApprovalOk,
}: {
  creds: DeviceCreds;
  employee: UnlockedEmployee;
  drawer: DrawerInfo;
  online: boolean;
  pendingCount: number;
  rejectedCount: number;
  /** D170 O7/O8 — stock flags / emailed receipts waiting to send. */
  outbox: Outbox;
  onDismissOutboxFailed: (id: string) => void;
  lastSyncAt: string | null;
  banner: string | null;
  menuReady: boolean;
  menuFetchedAt: string | null;
  /** B32 — products flagged low/last-units in the downloaded menu (0 = none). */
  lowStock: number;
  /** B17 — the last frozen receipt (null until the first sale). */
  lastReceipt: PosReceiptInput | null;
  /** Owner D152 — the last drawer close slip this iPad printed (null = none yet). */
  lastCloseSlip: DrawerCloseSlipInfo | null;
  /** B17 — the parked sale (null = nothing on hold). */
  heldSale: HeldSale | null;
  onStartSale: () => void;
  /** B17 — resume the parked sale (undefined when none / menu not ready). */
  onResumeHold?: () => void;
  /** B17 — discard the parked sale. */
  onDiscardHold?: () => void;
  /** B17 — reprint the last receipt (undefined until a sale exists). */
  onReprintLast?: () => void;
  /** Owner D152 — reprint the last drawer close slip (undefined until a close). */
  onReprintCloseSlip?: () => void;
  /** B17 — open the manager-approved no-sale drawer flow. */
  onNoSale: () => void;
  /** B21 — open a register-side till action (count-in / drop / blind close / safe swap). */
  onTill: (mode: "open" | "drop" | "close" | "swap") => void;
  /** D181 — this drawer's drop reminder (null = nothing to say). */
  dropDue?: { state: string; sentence: string } | null;
  /** B22 — open the manager-gated X/Z day-report flow. */
  onDayReport: () => void;
  /** B27 — open the manager-gated same-day void flow (undefined offline). */
  onVoidSale?: () => void;
  /** AM-C — open the manager-gated counter-return flow (undefined offline). */
  onReturnSale?: () => void;
  /** D198d - true while nothing is open over the home screen (scans may act). */
  receiptScanEnabled?: boolean;
  /** D198d - a RECEIPT code was scanned on the home screen: open Return with it. */
  onReceiptScan?: (code: string) => void;
  /** Fix 6F — one-line return policy from Register Activity → Return policy. */
  returnPolicyLabel?: string;
  /** B34 — open the budtender leaderboard (undefined offline — it reads the server ledger). */
  onLeaderboard?: () => void;
  /**
   * SLICE 11 — open this iPad's receipt-printer setup.
   *
   * Always available, including OFFLINE: the pairing is Bluetooth and lives on
   * this device, so requiring a connection to fix printing would be backwards.
   */
  onPrinterSetup: () => void;
  /** SLICE 11 — one-line printer status shown under the MORE menu item. */
  printerMenuNote: string;
  /** B28 — live website-pickup count (null offline / not yet fetched). */
  pickupCount: number | null;
  /** B28 — open the pickup queue (undefined offline or with no open drawer). */
  onPickupQueue?: () => void;
  /** B44 — the display mode the toggle would SWITCH TO ("Light mode" / "Dark mode"). */
  themeLabel: string;
  /** B44 — flip this device's display mode (persists per device). */
  onToggleTheme: () => void;
  /** Slice 5 — whether medical test mode is currently ON (per device). */
  medicalTestMode: boolean;
  /** Slice 5 — the action label the toggle would perform next. */
  medicalTestModeLabel: string;
  /** Slice 5 — whether the loud "TEST MODE" banner should show. */
  medicalTestModeBanner: boolean;
  /** Slice A-06 — the owner allows test mode on registers (/admin/medical). False ⇒ the menu item is hidden. */
  medicalTestModeAvailable: boolean;
  /** Slice 5 — flip this device's medical test mode (persists per device). */
  onToggleMedicalTestMode: () => void;
  /** AN-0 — the running build's version (short commit SHA; "dev" locally). */
  buildVersion: string | null;
  /** AN-0 — apply a parked update (undefined = up to date, or a sale is held). */
  onApplyUpdate?: () => void;
  onRefreshMenu: () => void;
  onClearBanner: () => void;
  onLock: () => void;
  onSyncNow: () => void;
  onPunch: () => void;
  /** D211 — open the lunch / other break picker (no drawer close needed). */
  onBreak: () => void;
  /** D161 — a manager/lead is armed to approve offline on this iPad. */
  offlineApprovalOk: boolean;
}) {
  // AN-2 — the FIRST blocking gate (drawer → clock-in → menu), or null when
  // the sale can start. Pure + self-tested; drives BOTH disabled states and
  // the visible notice below the hero button.
  const saleBlock = startSaleBlockReason(!!drawer, employee.clockedIn, menuReady);

  // Cash-drawer feature — the audited no-sale drawer open is gated on a
  // drawer session (nothing to record it against) and connectivity (the
  // manager PIN is verified server-side). The REASON renders visibly next
  // to both open-drawer affordances; a title tooltip alone never shows on
  // the iPad's touch screen.
  // D161 — offline, a no-sale is still possible when a manager/lead is armed
  // for offline approval on this iPad (their PIN is checked here, audited).
  const noSaleBlock = noSaleBlockReason(!!drawer, online || offlineApprovalOk);
  const syncLabel = useMemo(() => {
    if (!lastSyncAt) return "never this session";
    return new Date(lastSyncAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }, [lastSyncAt]);

  // AO-2 — the MORE ▾ dropdown holds every non-primary function so the home
  // screen can lead with the one thing budtenders do all day: start a sale.
  const [moreOpen, setMoreOpen] = useState(false);

  // D198d - scan a receipt QR on the home screen to start a return. ONLY a
  // receipt code acts (receiptCodeFromScan: 8 hex or a whole sale UUID); a
  // licence or a product barcode is ignored here, so nothing else changes.
  // Two delivery paths, exactly like the cart: the Socket SDK (Application
  // Mode hands over the whole payload) and the keyboard wedge (a fast burst
  // ending in Enter with no field focused). Both read the latest props through
  // refs so the listeners bind once.
  const receiptScanOkRef = useRef(false);
  const onReceiptScanRef = useRef(onReceiptScan);
  useEffect(() => {
    receiptScanOkRef.current = !!receiptScanEnabled && !!onReceiptScan;
    onReceiptScanRef.current = onReceiptScan;
  });
  const deliverReceiptScan = useCallback((payload: string): boolean => {
    if (!receiptScanOkRef.current) return false;
    const code = receiptCodeFromScan(payload);
    if (!code) return false;
    setMoreOpen(false);
    onReceiptScanRef.current?.(code);
    return true;
  }, []);
  const homeSocket = useSocketScanner({
    enabled: !!receiptScanEnabled && !!onReceiptScan,
    onScan: (payload) => {
      deliverReceiptScan(payload);
    },
  });
  const homeSdkOwns = homeSocket.sdkOwnsScanning;
  const homeWedgeRef = useRef<WedgeState>(emptyWedgeState());
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (homeSdkOwns()) return;
      if (!receiptScanOkRef.current) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
      const r = wedgeKey(homeWedgeRef.current, e.key, performance.now());
      homeWedgeRef.current = r.state;
      if (r.scan && deliverReceiptScan(r.scan)) e.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [deliverReceiptScan, homeSdkOwns]);

  return (
    <main className="pos-shell flex min-h-screen flex-col">
      {/* AO-2 — navy chrome top bar (owner-approved mockup): brand + tabs on
          the left, who/where/status on the right. Chrome tokens keep this
          readable in BOTH themes (navy on light, near-black on dark). */}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-0 bg-[var(--pos-chrome)] px-5 pt-[env(safe-area-inset-top)] text-[var(--pos-chrome-ink)]">
        {/* Opts OUT of the light-mode recolor (.pos-wordmark-on-chrome): the top
            bar is navy in BOTH themes, so the white mark is already correct
            here and must NOT be re-inked to navy-on-navy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pos/wordmark.png" alt="Greenway Marijuana" className="pos-wordmark-on-chrome h-6 w-auto" />
        <nav className="flex items-center text-xs font-bold tracking-[0.08em]">
          <span className="border-b-2 border-[var(--pos-accent)] px-3 py-4">REGISTER</span>
          <button
            type="button"
            onClick={onPickupQueue}
            disabled={!onPickupQueue}
            title={onPickupQueue ? undefined : !drawer ? "Open a drawer first — pickup orders take cash" : "No pickup orders saved on this iPad yet — they download while online"}
            className="relative px-3 py-4 text-[var(--pos-chrome-muted)] disabled:opacity-40"
          >
            PICKUP
            {typeof pickupCount === "number" && pickupCount > 0 ? (
              <span className="absolute right-0 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--pos-accent)] px-1 text-[10px] font-extrabold text-[var(--pos-accent-ink)]">
                {pickupCount}
              </span>
            ) : null}
          </button>
          <button type="button" onClick={onDayReport} className="px-3 py-4 text-[var(--pos-chrome-muted)]">
            REPORTS
          </button>
          <div className="relative">
            <button type="button" onClick={() => setMoreOpen((o) => !o)} className="px-3 py-4 text-[var(--pos-chrome-muted)]">
              MORE {moreOpen ? "▴" : "▾"}
            </button>
            {moreOpen ? (
              <div className="absolute left-0 top-full z-30 w-72 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-2 text-[var(--pos-text)] shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onReprintLast?.();
                  }}
                  disabled={!onReprintLast}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)] disabled:opacity-40"
                >
                  🧾 Reprint last receipt
                  <span className="block text-xs font-normal text-[var(--pos-text-faint)]">
                    {lastReceipt
                      ? `Receipt ${receiptNumber(lastReceipt.saleClientUuid)} — never pops the drawer`
                      : "Available after the first sale on this device"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onReprintCloseSlip?.();
                  }}
                  disabled={!onReprintCloseSlip}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)] disabled:opacity-40"
                >
                  🧾 Reprint drawer close slip
                  <span className="block text-xs font-normal text-[var(--pos-text-faint)]">
                    {lastCloseSlip
                      ? `${lastCloseSlip.registerName}, ${lastCloseSlip.closedByName} (ref ${drawerRef(lastCloseSlip.sessionId)}) — no amounts, never pops the drawer`
                      : "Available after a drawer is closed on this device"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onNoSale();
                  }}
                  disabled={!!noSaleBlock}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)] disabled:opacity-40"
                >
                  💵 No sale — open drawer
                  <span className="block text-xs font-normal text-[var(--pos-text-faint)]">
                    {noSaleBlock ?? "Reason + manager PIN; prints an audit slip"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onVoidSale?.();
                  }}
                  disabled={!onVoidSale}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)] disabled:opacity-40"
                >
                  ↩️ Void a sale (today)
                  <span className="block text-xs font-normal text-[var(--pos-text-faint)]">Same-day only — manager PIN; restocks + returns cash</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onReturnSale?.();
                  }}
                  disabled={!onReturnSale}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)] disabled:opacity-40"
                >
                  📦 Return an item
                  <span className="block text-xs font-normal text-[var(--pos-text-faint)]">
                    {returnPolicyLabel ?? returnPolicyShortLabel(normalizePosReturnPolicy(null))}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onLeaderboard?.();
                  }}
                  disabled={!onLeaderboard}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)] disabled:opacity-40"
                >
                  🏆 Leaderboard
                </button>
                <div className="my-1 border-t border-[var(--pos-border)]" />
                {drawer ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onTill("drop");
                      }}
                      className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                    >
                      💰 Cash drop
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onTill("swap");
                      }}
                      className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                    >
                      🔁 Change swap
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onTill("close");
                      }}
                      className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                    >
                      🔐 Close drawer (blind count)
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onRefreshMenu();
                  }}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                >
                  🔄 Refresh menu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onPrinterSetup();
                  }}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                >
                  🖨 Receipt printer
                  <span className="block text-xs font-normal text-[var(--pos-text-faint)]">
                    {printerMenuNote}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onToggleTheme();
                  }}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                >
                  {themeLabel === "Light mode" ? "☀️" : "🌙"} {themeLabel}
                </button>
                {/* Slice A-06 (OD-40): shown ONLY when the owner allows it on /admin/medical. */}
                {medicalTestModeAvailable ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onToggleMedicalTestMode();
                    }}
                    title="TEST ONLY — simulates a DOH medical endorsement on THIS device so you can rehearse a tax-free medical sale. Turn OFF for real sales until the store is actually endorsed."
                    className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                  >
                    {medicalTestMode ? "🧪 " : "⚕️ "}
                    {medicalTestModeLabel}
                  </button>
                ) : null}
                <div className="my-1 border-t border-[var(--pos-border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onPunch();
                  }}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                >
                  ⏱️ {employee.clockedIn ? "Clock out" : employee.onBreak ? "Back from break" : "Clock in"}
                </button>
                {employee.clockedIn ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onBreak();
                    }}
                    title="Owner D211 — lunch or another break. Your drawer stays open and yours; the register locks behind you."
                    className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                  >
                    🍽️ Clock out for a break (lunch / other)
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onLock();
                  }}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-[var(--pos-surface-hover)]"
                >
                  🔒 Lock register
                </button>
              </div>
            ) : null}
          </div>
        </nav>
        <div className="ml-auto py-2 text-right text-[11px] leading-tight">
          <div className="font-semibold">
            {employee.fullName} ({employee.jobRole}) · {employee.clockedIn ? "clocked in" : employee.onBreak ? `on ${breakReasonLabel(employee.breakReason).toLowerCase()} break` : "NOT clocked in"}
          </div>
          <div className="text-[var(--pos-chrome-muted)]">
            <span
              className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${online ? "bg-[var(--pos-accent)]" : "bg-[var(--pos-danger-solid)]"}`}
              aria-hidden
            />
            {creds.name} · {online ? "Online" : "OFFLINE"} · {drawer ? "Drawer open" : "No drawer"}
          </div>
        </div>
      </header>

      {/* Slice 5 — loud, unmissable banner while MEDICAL TEST MODE is on, so a
          simulated endorsement can never be mistaken for the real one. */}
      {medicalTestModeBanner ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-extrabold uppercase tracking-wide"
          // Deliberately fixed colors, NOT theme tokens: this banner means a
          // simulated medical endorsement is active, and it must look identical
          // and stay readable in both the dark and light register themes.
          // White on #b45309 is 5.02:1 — passes WCAG AA.
          style={{ backgroundColor: "#b45309", color: "#fff" }}
        >
          🧪 Medical TEST MODE — endorsement is SIMULATED on this device. Turn it OFF (More ▸) before real sales.
        </div>
      ) : null}

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-6 lg:grid-cols-[1fr_330px]">
        <div className="flex flex-col">
          {employee.clockedIn ? <RegisterLunchDue warnAt={employee.mealWarnAt} /> : null}
          {/* D181 — drop reminder. Tapping opens the Cash drop flow. */}
          {dropDue && drawer ? (
            <button
              type="button"
              data-testid="pos-drop-due"
              onClick={() => onTill("drop")}
              className={`mb-4 rounded-lg border-2 px-4 py-3 text-left text-sm font-semibold ${
                dropDue.state === "due"
                  ? "border-[var(--pos-danger)] bg-[var(--pos-danger-soft)] text-[var(--pos-text)]"
                  : "border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] text-[var(--pos-warn)]"
              }`}
            >
              {dropDue.state === "due" ? "💰 " : ""}
              {dropDue.sentence}{" "}
              {/* D218: "soon" is information, not an order; only "due" asks for a drop. */}
              <span className="underline">{dropDue.state === "due" ? "Tap to start the cash drop" : "Tap only to drop early"}</span>
            </button>
          ) : null}
          {banner ? (
            <button
              type="button"
              onClick={onClearBanner}
              className="mb-4 rounded-lg border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] px-4 py-2 text-left text-sm text-[var(--pos-warn)]"
            >
              {banner} <span className="underline">dismiss</span>
            </button>
          ) : null}

          {/* AN-0 — a new build is parked behind the running one. Offered
              ONLY on the home screen (never mid-sale) and suppressed while a
              sale is held; tapping activates the waiting worker + reloads. */}
          {onApplyUpdate ? (
            <button
              type="button"
              onClick={onApplyUpdate}
              className="pos-tile mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pos-info-border)] bg-[var(--pos-info-soft)] px-4 py-2.5 text-left text-sm text-[var(--pos-info)]"
            >
              <span className="font-semibold">⬆️ Update available — a new register version is ready.</span>
              <span className="rounded-full bg-[var(--pos-info-solid)] px-3 py-1 text-xs font-bold text-white">
                Tap to refresh
              </span>
            </button>
          ) : null}

          {!drawer ? (
            <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] p-5">
              <div>
                <h2 className="text-base font-bold text-[var(--pos-warn)]">Count in your drawer to start the day</h2>
                <p className="text-sm text-[var(--pos-warn-muted)]">Sales stay locked until the starting float is counted in.</p>
              </div>
              <button
                type="button"
                onClick={() => onTill("open")}
                className="pos-tile rounded-lg bg-[var(--pos-accent)] px-5 py-3 text-sm font-bold text-[var(--pos-accent-ink)]"
              >
                Count in drawer
              </button>
            </section>
          ) : null}

          {/* AO-2 — the scan-first hero (approved mockup): one big affordance.
              Tapping it opens the ID gate with its scanner box already focused
              — a wedge scan there lands with zero extra taps. */}
          <section className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-10 text-center shadow-[var(--pos-shadow)]">
            <span className="text-5xl" aria-hidden>
              🪪
            </span>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Scan an ID to start a sale</h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--pos-text-muted)]">
              Age and expiry are verified instantly. If the customer is a loyalty member, their profile and points ride
              along to the cart.
            </p>
            <button
              type="button"
              disabled={!!saleBlock}
              onClick={onStartSale}
              title={saleBlock?.message}
              className="pos-tile mt-7 rounded-xl bg-[var(--pos-accent)] px-10 py-5 text-xl font-extrabold text-[var(--pos-accent-ink)] shadow-lg disabled:opacity-40"
            >
              Start sale — scan ID
            </button>
            {/* AN-2 — the reason the button is disabled must be VISIBLE on a
                touch screen (title tooltips never show on the iPad; the owner
                chased a "broken front end" that was really this gate). When
                the blocker is clock-in, offer the fix right here. */}
            {saleBlock ? (
              <div className="mt-4 flex max-w-md flex-col items-center gap-2 rounded-xl border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] px-4 py-3">
                <p className="text-sm font-semibold text-[var(--pos-warn)]">⚠️ {saleBlock.message}</p>
                {saleBlock.reason === "clock_in" ? (
                  <button
                    type="button"
                    onClick={onPunch}
                    className="pos-tile rounded-lg bg-[var(--pos-warn-solid)] px-5 py-2.5 text-sm font-bold text-white"
                  >
                    ⏱️ {employee.onBreak ? "Back from break now" : "Clock in now"}
                  </button>
                ) : null}
              </div>
            ) : null}
            <p className="mt-3 text-xs text-[var(--pos-text-faint)]">
              ID check → cart → cash tender · manual verification available at the gate
            </p>
            {/* D198d - returns no longer hide under MORE: one tap from home,
                and a receipt QR scanned on this screen opens it pre-filled. */}
            {onReturnSale ? (
              <button
                type="button"
                onClick={onReturnSale}
                className="pos-tile mt-5 rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-6 py-3 text-sm font-bold"
              >
                📦 Return an item — find a receipt
              </button>
            ) : null}
            <p className="mt-2 text-xs text-[var(--pos-text-faint)]">
              Or just scan the QR code on a customer&apos;s receipt to start a return.
            </p>
          </section>

          {heldSale ? (
            <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] p-4">
              <div>
                <h2 className="text-sm font-semibold text-[var(--pos-warn)]">
                  Saved sale — {heldSale.lines.reduce((s, l) => s + l.quantity, 0)} item(s)
                </h2>
                <p className="text-xs text-[var(--pos-warn-muted)]">
                  Saved by {heldSale.heldByName} {ageLabel(heldSale.heldAtIso, new Date())}. Loading re-runs the ID check
                  and reprices against the current menu.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onResumeHold}
                  disabled={!onResumeHold || !!saleBlock}
                  className="pos-tile rounded-lg bg-[var(--pos-warn-solid)] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                >
                  Load sale
                </button>
                <button
                  type="button"
                  onClick={onDiscardHold}
                  className="pos-tile rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-4 py-2 text-sm font-semibold text-[var(--pos-text-muted)]"
                >
                  Discard
                </button>
              </div>
            </section>
          ) : null}
        </div>

        {/* AO-2 — pickup orders are THE side rail (owner: the only queue). */}
        <aside className="flex flex-col rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-5">
          <h2 className="flex items-center justify-between text-sm font-extrabold">
            Pickup orders
            {typeof pickupCount === "number" ? (
              <span className="rounded-full bg-[var(--pos-accent)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--pos-accent-ink)]">
                {pickupCount}
              </span>
            ) : null}
          </h2>
          <p className="mt-2 text-sm text-[var(--pos-text-muted)]">
            {typeof pickupCount === "number"
              ? !online
                ? `Offline — ${pickupCount} saved order${pickupCount === 1 ? "" : "s"} can be handed over. New orders arrive when the internet is back.`
                : pickupCount === 0
                  ? "No website orders waiting."
                  : `${pickupCount} website order${pickupCount === 1 ? "" : "s"} waiting — ID check at handover.`
              : online
                ? "Website orders — ID check at handover."
                : "Offline — no pickup orders were saved on this iPad yet."}
          </p>
          <button
            type="button"
            onClick={onPickupQueue}
            disabled={!onPickupQueue}
            title={onPickupQueue ? undefined : !drawer ? "Open a drawer first — pickup orders take cash" : "No pickup orders saved on this iPad yet — they download while online"}
            className="pos-tile mt-4 rounded-lg bg-[var(--pos-chrome)] px-4 py-3 text-sm font-bold text-[var(--pos-chrome-ink)] disabled:opacity-40"
          >
            Open pickup queue →
          </button>

          {drawer ? (
            <div className="mt-6 border-t border-[var(--pos-border)] pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--pos-text-muted)]">Cash drawer</h3>
              <p className="mt-1.5 text-sm">
                Open for {drawer.businessDay}
                {drawer.openedAt
                  ? ` since ${new Date(drawer.openedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
                  : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onNoSale}
                  disabled={!!noSaleBlock}
                  title={noSaleBlock ?? undefined}
                  className="pos-tile rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-2 text-sm font-semibold disabled:opacity-40"
                >
                  💵 Open drawer
                </button>
                <button
                  type="button"
                  onClick={() => onTill("drop")}
                  className="pos-tile rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-2 text-sm font-semibold"
                >
                  Cash drop
                </button>
                <button
                  type="button"
                  onClick={() => onTill("swap")}
                  className="pos-tile rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-2 text-sm font-semibold"
                >
                  Change swap
                </button>
                <button
                  type="button"
                  onClick={() => onTill("close")}
                  className="pos-tile rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-2 text-sm font-semibold"
                >
                  Close (blind count)
                </button>
              </div>
              {/* The reason a disabled button is disabled must be VISIBLE on a
                  touch screen — title tooltips never show on the iPad. With a
                  drawer open the only possible block here is being offline. */}
              {noSaleBlock ? (
                <p className="mt-2 text-xs text-[var(--pos-text-faint)]">{noSaleBlock}</p>
              ) : (
                <p className="mt-2 text-xs text-[var(--pos-text-faint)]">
                  Open drawer = audited no-sale: reason + manager PIN, prints a slip.
                </p>
              )}
            </div>
          ) : null}
        </aside>
      </div>

      {/* AO-2 — slim status footer (approved mockup): sync / menu / queue at a
          glance with their one-tap actions, plus the accountability line. */}
      <footer className="border-t border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-6 py-3">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-7 gap-y-2 text-xs text-[var(--pos-text-muted)]">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${!online ? "bg-[var(--pos-danger-solid)]" : pendingCount > 0 ? "bg-[var(--pos-warn-dot)]" : "bg-[var(--pos-accent)]"}`}
              aria-hidden
            />
            SYNC: <b className="font-semibold text-[var(--pos-text)]">{pendingCount} pending</b> · last {syncLabel}
            <button type="button" onClick={onSyncNow} className="ml-1 font-semibold underline">
              Sync now
            </button>
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${menuReady ? "bg-[var(--pos-accent)]" : "bg-[var(--pos-warn-dot)]"}`} aria-hidden />
            MENU:{" "}
            <b className="font-semibold text-[var(--pos-text)]">
              {menuFetchedAt
                ? new Date(menuFetchedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
                : "not downloaded"}
            </b>
            {lowStock > 0 ? <span className="font-semibold text-[var(--pos-warn)]">· {lowStock} low</span> : null}
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${rejectedCount > 0 ? "bg-[var(--pos-danger-solid)]" : "bg-[var(--pos-accent)]"}`} aria-hidden />
            QUEUE:{" "}
            <b className={`font-semibold ${rejectedCount > 0 ? "text-[var(--pos-danger)]" : "text-[var(--pos-text)]"}`}>
              {rejectedCount > 0 ? `${rejectedCount} rejected — kept on this register; back office has been notified` : "all clear"}
            </b>
          </span>
          {outboxStatusLine(outbox) ? (
            <span className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${outbox.failed.length > 0 ? "bg-[var(--pos-danger-solid)]" : "bg-[var(--pos-warn-dot)]"}`} aria-hidden />
              SEND LATER: <b className="font-semibold text-[var(--pos-text)]">{outboxStatusLine(outbox)}</b>
            </span>
          ) : null}
        </div>
        {outbox.failed.length > 0 ? (
          <ul className="mx-auto mt-2 w-full max-w-6xl space-y-1 text-xs text-[var(--pos-danger)]">
            {outbox.failed.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-center gap-2">
                <span>
                  Could not send — {f.label}: {f.reason}
                </span>
                <button type="button" onClick={() => onDismissOutboxFailed(f.id)} className="font-semibold underline">
                  Dismiss
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mx-auto mt-2 w-full max-w-6xl text-center text-[11px] text-[var(--pos-text-faint)]">
          Every action is tied to the person whose PIN unlocked the register. Sales re-run the full compliance gate on
          the server — an offline sale that fails there goes to the manager exception queue, never silently through.
          {/* AN-0 — the running build version, so staleness is visible at a glance. */}
          {buildVersion ? <span> · v{buildVersion}</span> : null}
        </p>
      </footer>
    </main>
  );
}

// ---------------------------------------------------------------------------
// B17 — No-sale modal: reason + manager PIN approval, then slip + drawer pop
// ---------------------------------------------------------------------------

/**
 * The audited no-sale drawer open. Two humans are on the hook: the session
 * owner (whose PIN unlocked the register) types WHY, and a manager or lead
 * approves with THEIR PIN — verified server-side by /api/pos/approve (same
 * scrypt + throttle as the lock screen; role-gated). The approver's PIN
 * never rides in the queue payload — only their employees.id does, which
 * validateNoSalePayload requires and the sync audit records. ONLINE-ONLY:
 * a PIN can't be verified offline, and an unverifiable approval would be
 * theater. Reasons are preset-first (fast + consistent) with a free-text
 * option, matching how the big POS players do drawer accountability.
 */
function NoSaleModal({
  creds,
  employeeName,
  onClose,
  onApproved,
  onOfflineApprove,
}: {
  creds: DeviceCreds;
  employeeName: string;
  onClose: () => void;
  onApproved: (reason: string, approver: { id: string; fullName: string }) => void;
  /** D161 — approve with the PIN checked on this iPad when the server is unreachable. */
  onOfflineApprove: (
    pin: string,
    reason: OfflineReason,
  ) => Promise<{ ok: true; approver: { id: string; fullName: string } } | { ok: false; error: string }>;
}) {
  const PRESETS = [
    "Change for a large bill",
    "Change fund swap with the safe",
    "Stuck bill / jammed drawer",
    "Drawer count check (manager)",
  ];
  const [preset, setPreset] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reason = (preset ?? custom).trim();
  const reasonOk = reason.length >= 3 && reason.length <= 500;

  const approve = async () => {
    if (!reasonOk || pin.length < 4 || busy) return;
    setBusy(true);
    setError(null);
    const typed = pin;
    try {
      const r = await postPinRequest("/api/pos/approve", creds, { pin: typed });
      const body = r.body as { approver?: { id: string; fullName: string }; error?: string; offline?: unknown } | null;
      if (r.res && !offlineFallbackAllowed({ threw: false, status: r.res.status })) {
        if (!r.res.ok || !body?.approver) {
          setError(body?.error ?? "Approval failed.");
          setPin("");
          return;
        }
        void armOfflineFromOnline(typed, body.offline, null);
        onApproved(reason, body.approver);
        return;
      }
      // D161 — server unreachable: a manager/lead armed on this iPad may
      // approve offline (audited, re-judged at sync).
      const why = offlineReasonFor({ online: navigator.onLine, threw: r.threw, aborted: r.aborted, status: r.res?.status ?? null });
      const off = await onOfflineApprove(typed, why);
      setPin("");
      if (!off.ok) {
        setError(off.error);
        return;
      }
      onApproved(reason, off.approver);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="w-full max-w-md rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">No sale — open drawer</h2>
          <button type="button" onClick={onClose} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm">
            Cancel
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--pos-text-muted)]">
          Opened by {employeeName}. Pick a reason, then a manager or lead approves with their PIN.
          An audit slip prints and the drawer pops after the print.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setPreset(preset === p ? null : p);
                setCustom("");
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                preset === p ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <input
          className="mt-3 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-sm"
          placeholder="Or type another reason (3–500 characters)…"
          value={custom}
          maxLength={500}
          onChange={(e) => {
            setCustom(e.target.value);
            if (e.target.value) setPreset(null);
          }}
        />

        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
          Manager / lead PIN
        </label>
        <input
          className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          maxLength={6}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />

        {error ? <p className="mt-3 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">{error}</p> : null}

        <button
          type="button"
          onClick={() => void approve()}
          disabled={!reasonOk || pin.length < 4 || busy}
          className="mt-5 pos-tile w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-semibold text-[var(--pos-accent-ink)] disabled:opacity-40"
        >
          {busy ? "Verifying…" : "Approve, print slip & open drawer"}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B27 — Void sale modal: receipt lookup → reason + manager PIN → reversal
// ---------------------------------------------------------------------------

/**
 * Void a SAME-DAY sale. Two steps: (1) type the receipt number and the
 * server shows exactly what would be voided (lines + cash back) or the
 * complete list of policy failures; (2) a reason + a manager/lead PIN
 * processes the reversal server-side (/api/pos/void — lifecycle, restock,
 * loyalty clawback, audit) and hands back a void slip. The drawer POPS on
 * print: the customer's cash goes back out. ONLINE-ONLY — a void reverses
 * durable server facts; there is nothing sensible to queue offline.
 */
function VoidSaleModal({
  creds,
  employeeName,
  offline,
  onClose,
  onVoided,
}: {
  creds: DeviceCreds;
  employeeName: string;
  offline: OfflineReversalApi;
  onClose: () => void;
  onVoided: (slipHtml: string, message: string) => void;
}) {
  const PRESETS = VOID_REASON_PRESETS;
  const [receipt, setReceipt] = useState("");
  const [sale, setSale] = useState<{
    receiptNumber: string;
    orderNumber: string;
    totalMinor: number;
    /** GW-091: an unpaid staff tab: the void cancels it, no cash goes back. */
    unpaidTab?: boolean;
    lines: { productName: string; quantity: number }[];
  } | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const reason = (preset ?? custom).trim();
  const reasonOk = reason.length >= 3 && reason.length <= 500;
  // D170 O2 — the sale found in this iPad's own book (no server). Set
  // together with `sale`, so processing knows to queue instead of call.
  const [bookSale, setBookSale] = useState<{ entry: SaleBookEntry; reason: OfflineReason } | null>(null);

  const findOffline = (code: string, why: OfflineReason) => {
    const entry = offline.find(code);
    if (!entry) {
      setErrors([
        "No connection, and this sale is not in this iPad's own sales (only sales rung on this register can be voided offline). Wait for the connection, or void it from the register that rang it.",
      ]);
      setSale(null);
      return;
    }
    const verdict = offlineVoidCheck(entry, new Date().toISOString());
    if (!verdict.ok) {
      setErrors(verdict.errors);
      setSale(null);
      return;
    }
    setBookSale({ entry, reason: why });
    setSale({
      receiptNumber: receiptNumber(entry.id),
      orderNumber: "offline",
      totalMinor: entry.totalMinor,
      unpaidTab: entry.tab === true,
      lines: entry.lines.map((l) => ({ productName: l.productName, quantity: l.quantity })),
    });
  };

  const call = async (body: Record<string, unknown>) => {
    const res = await posFetch("/api/pos/void", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pos-device-id": creds.deviceId,
        "x-pos-device-key": creds.deviceKey,
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, json };
  };

  const lookup = async () => {
    if (busy || receipt.trim().length < 4) return;
    setBusy(true);
    setErrors([]);
    setBookSale(null);
    if (!navigator.onLine) {
      findOffline(receipt.trim(), "offline");
      setBusy(false);
      return;
    }
    try {
      const { ok, status, json } = await call({ receipt: receipt.trim() });
      if (status >= 500) {
        findOffline(receipt.trim(), "server_error");
        return;
      }
      if (!ok || !json?.sale) {
        const errs = Array.isArray(json?.errors) ? (json.errors as string[]) : [String(json?.error ?? "Lookup failed.")];
        setErrors(errs);
        setSale(null);
        return;
      }
      setSale(json.sale as typeof sale);
    } catch {
      findOffline(receipt.trim(), "network");
    } finally {
      setBusy(false);
    }
  };

  const voidOffline = async (entry: SaleBookEntry, why: OfflineReason) => {
    const r = await offline.submit(
      pin,
      why,
      { kind: "void", saleClientUuid: entry.id, processedByName: employeeName, refundMinor: offlineVoidRefundMinor(entry), reason },
      entry,
    );
    if (!r.ok) {
      setErrors([r.error]);
      setPin("");
      return;
    }
    onVoided(
      r.html,
      `Sale ${receiptNumber(entry.id)} voided OFFLINE \u2014 ${entry.tab ? "staff tab cancelled, give NO cash back" : `hand back ${formatCents(entry.totalMinor)} cash`}. Stock and points are reversed when the internet is back.`,
    );
  };

  const processVoid = async () => {
    if (busy || !sale || !reasonOk || pin.length < 4) return;
    setBusy(true);
    setErrors([]);
    if (bookSale) {
      try {
        await voidOffline(bookSale.entry, bookSale.reason);
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const { ok, status, json } = await call({
        receipt: sale.receiptNumber,
        reason,
        pin,
        processedByName: employeeName,
      });
      if (status >= 500) {
        const entry = offline.find(sale.receiptNumber);
        if (entry && offlineVoidCheck(entry, new Date().toISOString()).ok) {
          await voidOffline(entry, "server_error");
          return;
        }
      }
      if (!ok || !json?.slipHtml) {
        setErrors([String(json?.error ?? "Void failed.")]);
        setPin("");
        return;
      }
      const refund = Number(json.refundMinor ?? 0);
      const points = Number(json.pointsClawed ?? 0);
      onVoided(
        String(json.slipHtml),
        `Sale ${sale.receiptNumber} voided — ${Number(json.tabMinor ?? 0) > 0 ? "staff tab cancelled, give NO cash back" : `hand back $${(refund / 100).toFixed(2)} cash`}${points > 0 ? `; ${points} points reversed` : ""}.`,
      );
    } catch {
      const entry = offline.find(sale.receiptNumber);
      if (entry && offlineVoidCheck(entry, new Date().toISOString()).ok) {
        await voidOffline(entry, "network");
        return;
      }
      setErrors(["Could not reach the server — try again."]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Void a sale (today)</h2>
          <button type="button" onClick={onClose} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm">
            Cancel
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--pos-text-muted)]">
          Same-day mistakes only — the whole sale reverses: stock goes back, points come back off, and the
          customer gets their cash (a staff tab is cancelled instead). Older sales belong at the returns desk (back office).
        </p>

        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
          Receipt number
        </label>
        <div className="mt-1 flex gap-2">
          <input
            className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 font-mono text-lg uppercase"
            value={receipt}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={8}
            placeholder="8 characters"
            onChange={(e) => {
              setReceipt(e.target.value.toUpperCase());
              setSale(null);
            }}
          />
          <button
            type="button"
            onClick={() => void lookup()}
            disabled={busy || receipt.trim().length < 4}
            className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-4 py-2 text-sm font-semibold disabled:opacity-40"
          >
            {busy && !sale ? "…" : "Find"}
          </button>
        </div>

        {sale ? (
          <>
            {bookSale ? (
              <p className="mt-4 rounded-lg bg-[var(--pos-warn-soft)] px-3 py-2 text-xs text-[var(--pos-text)]">
                Offline void from this iPad&apos;s own sales. A manager or lead PIN is checked on this iPad; stock, points
                and the order are reversed when the internet is back (anything doubtful goes to Exceptions).
              </p>
            ) : null}
            <div className="mt-4 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-4">
              <p className="text-sm font-semibold">
                Order {sale.orderNumber} · {formatCents(sale.totalMinor)} {sale.unpaidTab ? "on a staff tab: NO cash back" : "cash back"}
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[var(--pos-text-muted)]">
                {sale.lines.map((l, i) => (
                  <li key={i}>
                    {l.quantity}x {l.productName}
                  </li>
                ))}
              </ul>
            </div>

            <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">Reason</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setPreset(preset === p ? null : p);
                    setCustom("");
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                    preset === p ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <input
              className="mt-2 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-sm"
              placeholder="…or type a reason"
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                if (e.target.value) setPreset(null);
              }}
            />

            <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
              Manager / lead PIN
            </label>
            <input
              className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              maxLength={6}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </>
        ) : null}

        {errors.length > 0 ? (
          <ul className="mt-3 space-y-1 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        ) : null}

        {sale ? (
          <button
            type="button"
            onClick={() => void processVoid()}
            disabled={!reasonOk || pin.length < 4 || busy}
            className="mt-5 w-full rounded-xl bg-[var(--pos-danger-solid)] py-3 text-base font-semibold text-white disabled:opacity-40"
          >
            {busy ? "Voiding…" : sale.unpaidTab ? "Void sale & cancel the tab (no cash)" : `Void sale & return ${formatCents(sale.totalMinor)}`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AM-C — Counter returns at the register: receipt-first, policy-gated,
// manager PIN, exact refund from the stored paid price, restock/destroy
// ---------------------------------------------------------------------------

/** Human labels for the compliance reason codes (values stay canonical). */
const RETURN_REASON_LABELS: Record<string, string> = {
  defective: "Defective",
  wrong_item: "Wrong item",
  adverse_reaction: "Adverse reaction",
  quality: "Quality issue",
  mislabeled: "Mislabeled",
  other: "Other",
};

type ReturnableSale = {
  receiptNumber: string;
  orderNumber: string;
  purchasedAtIso: string;
  memberLabel: string;
  daysRemaining: number;
  orderTotalMinor: number;
  lines: {
    lineId: string;
    productName: string;
    quantity: number;
    priceMinorUnits: number;
    alreadyReturned: number;
    remainingReturnable: number;
    /** Fix 6F (G-68) — set when this product type is not returnable. */
    notReturnableReason?: string | null;
  }[];
  /** Fix 6F — the policy the server judged this lookup by. */
  policySummary?: string;
  /** D205 — found by loyalty member lookup (no receipt in hand). */
  noReceipt?: boolean;
};

/** D205 — one loyalty member hit in the no-receipt finder. */
type ReturnMemberHit = { customerId: string; label: string; fullName?: string; detail?: string };
/** D205 — one of the member's sales still inside the return window. */
type ReturnMemberSale = {
  orderId: string;
  orderNumber: string;
  purchasedAtIso: string;
  totalMinor: number;
  items: string[];
  itemCount: number;
  daysRemaining: number;
};

/**
 * Return an item at the register. Same machinery as the back-office returns
 * desk (B16) — receipt lookup with the COMPLETE policy verdict, pick the
 * line + quantity, reason, restock/destroy, the two WAC 314-55-079(12)
 * attestations (original packaging + legible lot ID), then a manager/lead
 * PIN processes it server-side (/api/pos/returns → Task Q pipeline, CCRS
 * correction queue, proportional loyalty clawback) and hands back a refund
 * receipt. The drawer POPS on print: the refund cash goes out. ONLINE-ONLY.
 */
function ReturnsModal({
  creds,
  initialReceipt,
  offline,
  policyText,
  employeeName,
  onClose,
  onReturned,
}: {
  creds: DeviceCreds;
  /** D198d - a receipt code scanned on the home screen; looked up on open. */
  initialReceipt?: string | null;
  offline: OfflineReversalApi;
  /** Fix 6F — the cached policy summary; the server's lookup summary wins once a sale is found. */
  policyText: string;
  employeeName: string;
  onClose: () => void;
  onReturned: (receiptHtml: string, message: string) => void;
}) {
  const [receipt, setReceipt] = useState("");
  const [sale, setSale] = useState<ReturnableSale | null>(null);
  // SLICE 19 - the transaction history finder. `history` is null until loaded
  // so the panel can tell "not fetched yet" from "fetched, and empty".
  const [history, setHistory] = useState<TransactionRow[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  // True when the server stopped scanning before the end of the window, so
  // "nothing found" might mean "we stopped looking". Never hidden from staff.
  const [historyTruncated, setHistoryTruncated] = useState(false);
  // Fix 6F — the server's lookup window (policy window + 2); null until loaded.
  const [historyDays, setHistoryDays] = useState<number | null>(null);
  // Monotonic request id — the newest search always wins, so a slow earlier
  // response cannot overwrite it (classic out-of-order autocomplete bug).
  const historySeqRef = useRef(0);
  // SLICE 20 - which row is currently being reprinted, and the last reprint
  // note (printer trouble, or "not found"). Keyed by receipt so two rows can
  // never look busy at once.
  const [reprintBusy, setReprintBusy] = useState<string | null>(null);
  const [reprintNote, setReprintNote] = useState<string | null>(null);
  const [lineId, setLineId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [disposition, setDisposition] = useState<"restock" | "destroy" | null>(null);
  const [originalPackaging, setOriginalPackaging] = useState(false);
  const [lotIdLegible, setLotIdLegible] = useState(false);
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // D205 — no-receipt courtesy return for loyalty members (owner's policy
  // toggle). Find the member by name or phone, pick their sale inside the
  // window, then the product in hand must be scanned and match the line.
  const noReceiptAllowed = offline.policy().noReceiptMembers === true;
  const [showMember, setShowMember] = useState(false);
  const [memberQuery, setMemberQuery] = useState("");
  const [memberHits, setMemberHits] = useState<ReturnMemberHit[] | null>(null);
  const [memberNote, setMemberNote] = useState<string | null>(null);
  const [member, setMember] = useState<ReturnMemberHit | null>(null);
  const [memberSales, setMemberSales] = useState<ReturnMemberSale[] | null>(null);
  const [memberBusy, setMemberBusy] = useState(false);
  const [noReceiptOrderId, setNoReceiptOrderId] = useState<string | null>(null);
  const [productScan, setProductScan] = useState("");
  const [scanMatched, setScanMatched] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [scanBusy, setScanBusy] = useState(false);

  // D170 O3 — the sale found in this iPad's own book (no server). Its line
  // ids are "book-<index>"; processing queues instead of calling.
  const [bookSale, setBookSale] = useState<{ entry: SaleBookEntry; reason: OfflineReason } | null>(null);
  // D198d - what the box currently holds (receipt / name / empty), for the
  // Find button and the hint line. Pure + self-tested (return-scan-core).
  const receiptInput = parseReturnLookupInput(receipt);

  const findOffline = (code: string, why: OfflineReason) => {
    const entry = offline.find(code);
    if (!entry) {
      setErrors([
        "No connection, and this sale is not in this iPad's own sales (only sales rung on this register can be returned offline). Wait for the connection, or take the return at the register that rang it.",
      ]);
      return;
    }
    const policy = offline.policy();
    const verdict = offlineReturnCheck(entry, policy, new Date().toISOString());
    if (!verdict.ok) {
      setErrors(verdict.errors);
      return;
    }
    setBookSale({ entry, reason: why });
    const found: ReturnableSale = {
      receiptNumber: receiptNumber(entry.id),
      orderNumber: "offline",
      purchasedAtIso: entry.at,
      memberLabel: entry.memberLabel ?? (entry.hasMember ? "Loyalty member" : WALK_IN_SALE_LABEL),
      daysRemaining: verdict.daysRemaining,
      orderTotalMinor: entry.totalMinor,
      lines: entry.lines.map((l, i) => ({
        lineId: `book-${i}`,
        productName: l.productName,
        quantity: l.quantity,
        priceMinorUnits: l.unitPriceMinor,
        alreadyReturned: l.reversed,
        remainingReturnable: Math.max(0, l.quantity - l.reversed),
        notReturnableReason: l.quantity - l.reversed > 0 ? offlineLineBlock(policy, l, 1) : null,
      })),
    };
    setSale(found);
    const returnable = found.lines.filter((l) => l.remainingReturnable > 0 && !l.notReturnableReason);
    if (returnable.length === 1) {
      setLineId(returnable[0].lineId);
      setQuantity(1);
    }
  };

  const line = sale?.lines.find((l) => l.lineId === lineId) ?? null;
  const maxQty = line?.remainingReturnable ?? 0;
  const refundPreviewMinor = line ? line.priceMinorUnits * Math.min(quantity, maxQty) : 0;
  const noReceiptSale = !!sale?.noReceipt && !!member && !!noReceiptOrderId;
  const ready =
    !!sale && !!line && quantity >= 1 && quantity <= maxQty && !!reason && !!disposition &&
    originalPackaging && lotIdLegible && pin.length >= 4 && (!noReceiptSale || scanMatched);

  const call = async (body: Record<string, unknown>) => {
    const res = await posFetch("/api/pos/returns", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pos-device-id": creds.deviceId,
        "x-pos-device-key": creds.deviceKey,
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, json };
  };

  // SLICE 19 - load recent transactions so a return no longer depends on the
  // customer still holding the paper receipt. READ-ONLY: this finds a sale,
  // it never refunds one. Selecting a row fills the receipt box and runs the
  // SAME policy-gated lookup, so there is still exactly one refund path.
  /**
   * SLICE 20 - reprint a PAST receipt.
   *
   * The server rebuilds the slip from the envelope the register stored at the
   * time of sale (pos_sale_events.payload), so this reprints what was actually
   * charged rather than recomputing it. The drawer NEVER opens on a reprint -
   * star-printer-core refuses that combination outright.
   */
  const reprint = async (receiptCode: string) => {
    if (reprintBusy) return;
    setReprintBusy(receiptCode);
    setReprintNote(null);
    try {
      const res = await posFetch(`/api/pos/reprint?receipt=${encodeURIComponent(receiptCode)}`, {
        headers: {
          "x-pos-device-id": creds.deviceId,
          "x-pos-device-key": creds.deviceKey,
        },
      });
      const json = (await res.json().catch(() => null)) as
        | { receipt?: PosReceiptInput; error?: string }
        | null;
      if (!res.ok || !json?.receipt) {
        setReprintNote(String(json?.error ?? "Could not rebuild that receipt."));
        return;
      }
      const html = buildPosReceiptHtml(json.receipt);
      const note = await printSlip(html, false, "reprint");
      setReprintNote(note ?? `Receipt ${receiptCode} sent to the printer.`);
    } catch {
      setReprintNote("Could not reach the server - try again.");
    } finally {
      setReprintBusy(null);
    }
  };

  /**
   * Load history, optionally filtered SERVER-SIDE.
   *
   * The query goes to the database rather than being applied to whatever 50
   * rows the browser happens to be holding. Filtering in the browser meant a
   * search only covered the newest ~50 sales (about half a day here), so a
   * customer from yesterday got "Nothing matches" for a sale that was still
   * returnable.
   */
  const loadHistory = async (query = "") => {
    setHistoryBusy(true);
    setHistoryError(null);
    // Stamp this request so a slow earlier response cannot overwrite a newer
    // one (type "kush", the "ku" response landing late would otherwise win).
    const seq = ++historySeqRef.current;
    try {
      // URL building and response reading are PURE and tested — see
      // historyRequestPath / readHistoryResponse in transaction-history-core.
      const res = await posFetch(historyRequestPath(query), {
        headers: {
          "x-pos-device-id": creds.deviceId,
          "x-pos-device-key": creds.deviceKey,
        },
      });
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (seq !== historySeqRef.current) return; // a newer search already won
      if (!res.ok || !Array.isArray(json?.transactions)) {
        setHistoryError(String(json?.error ?? "Could not load recent transactions."));
        return;
      }
      const parsed = readHistoryResponse(json);
      setHistory(parsed.transactions);
      setHistoryTruncated(parsed.scanTruncated);
      setHistoryDays(parsed.windowDays);
    } catch {
      if (seq !== historySeqRef.current) return;
      setHistoryError("Could not reach the server - the receipt number still works.");
    } finally {
      if (seq === historySeqRef.current) setHistoryBusy(false);
    }
  };

  /**
   * Re-query the server as the user types, debounced.
   *
   * Only runs while the panel is open. A query below SEARCH_MIN_CHARS is not a
   * search — it re-fetches the plain newest-first list, matching the pure
   * core's rule that one keystroke must not blank the list out mid-type.
   */
  useEffect(() => {
    if (!showHistory) return;
    const handle = setTimeout(() => {
      void loadHistory(historyQuery);
    }, HISTORY_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
    // loadHistory is stable enough for this panel's lifetime; including it
    // would re-arm the timer on every render and defeat the debounce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyQuery, showHistory]);

  /**
   * D198d - find a sale by its fun receipt name. Uses the SAME server-side
   * history search the "Recent sales" panel uses (return window, newest
   * first). Exactly one exact-name match with something left to return →
   * run the normal receipt lookup on it. Several (names recycle) → open the
   * list filtered to that name so the cashier picks. Never auto-picks a
   * partial or ambiguous match.
   */
  const findByName = async (query: string) => {
    setErrors([]);
    setSale(null);
    setLineId(null);
    setBookSale(null);
    if (!navigator.onLine) {
      setErrors([
        "Offline — a receipt name can only be searched with the internet. Scan the QR on the receipt or type the 8-character number instead.",
      ]);
      return;
    }
    setBusy(true);
    let rows: TransactionRow[] = [];
    try {
      const res = await posFetch(historyRequestPath(query), {
        headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
      });
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok || !Array.isArray(json?.transactions)) {
        setErrors([String(json?.error ?? "Could not search recent sales — try again, or scan the QR on the receipt.")]);
        return;
      }
      rows = readHistoryResponse(json).transactions;
    } catch {
      setErrors(["Could not reach the server — scan the QR on the receipt or type the 8-character number."]);
      return;
    } finally {
      setBusy(false);
    }
    const verdict = matchReceiptName(rows, query);
    if (verdict.kind === "one") {
      setReceipt(verdict.row.receiptNumber);
      await lookup(verdict.row.receiptNumber);
      return;
    }
    // Several sales share the name, or only partial matches exist: show the
    // list filtered to it. The panel's debounced effect performs the search.
    setHistoryQuery(query);
    setShowHistory(true);
    setErrors([
      verdict.kind === "many"
        ? `${verdict.rows.length} recent sales are called "${query}" — tap the right one below (check the time, total and items).`
        : rows.length > 0
          ? `No sale is called exactly "${query}" — the closest matches are listed below.`
          : `No recent sale matches "${query}". Check the spelling on the receipt, or scan its QR code.`,
    ]);
  };

  // D205 — search loyalty members by name or phone (the register's own
  // member search, online only: the no-receipt list needs the server).
  const searchMembers = async () => {
    const q = memberQuery.trim();
    if (q.length < 2) {
      setMemberNote("Type at least 2 characters of the name or phone number.");
      return;
    }
    if (!navigator.onLine) {
      setMemberNote("Offline \u2014 a no-receipt return needs the internet to look up the member's purchases.");
      return;
    }
    setMemberBusy(true);
    setMemberNote(null);
    try {
      const res = await posFetch(`/api/pos/member?q=${encodeURIComponent(q)}`, {
        headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
      });
      const json = (await res.json().catch(() => null)) as { members?: ReturnMemberHit[]; note?: string | null; error?: string } | null;
      if (!res.ok || !Array.isArray(json?.members)) {
        setMemberNote(String(json?.error ?? "Member search failed \u2014 try again."));
        return;
      }
      setMemberHits(json.members);
      setMemberNote(json.members.length === 0 ? `No loyalty member matches \u201c${q}\u201d.` : (json.note ?? null));
    } catch {
      setMemberNote("Could not reach the server \u2014 try again.");
    } finally {
      setMemberBusy(false);
    }
  };

  const pickMember = async (hit: ReturnMemberHit) => {
    setMember(hit);
    setMemberSales(null);
    setMemberBusy(true);
    setMemberNote(null);
    try {
      const { ok, json } = await call({ memberSales: hit.customerId });
      if (!ok || !Array.isArray(json?.sales)) {
        setMemberNote(String(json?.error ?? "Could not load the member's purchases."));
        return;
      }
      const sales = json.sales as ReturnMemberSale[];
      setMemberSales(sales);
      if (sales.length === 0) {
        setMemberNote(
          `${hit.label} has no register purchases on their loyalty account inside the return window. Without a receipt there is nothing to return.`,
        );
      }
    } catch {
      setMemberNote("Could not reach the server \u2014 try again.");
    } finally {
      setMemberBusy(false);
    }
  };

  const openMemberSale = async (row: ReturnMemberSale) => {
    if (!member || busy) return;
    setBusy(true);
    setErrors([]);
    setSale(null);
    setLineId(null);
    setBookSale(null);
    setProductScan("");
    setScanMatched(false);
    setScanNote(null);
    try {
      const { ok, json } = await call({ customerId: member.customerId, orderId: row.orderId });
      if (!ok || !json?.sale) {
        setErrors(Array.isArray(json?.errors) ? (json.errors as string[]) : [String(json?.error ?? "Lookup failed.")]);
        return;
      }
      const found = json.sale as ReturnableSale;
      setNoReceiptOrderId(row.orderId);
      setSale(found);
      setShowMember(false);
      const returnable = found.lines.filter((l) => l.remainingReturnable > 0 && !l.notReturnableReason);
      if (returnable.length === 1) {
        setLineId(returnable[0].lineId);
        setQuantity(1);
      }
    } catch {
      setErrors(["Could not reach the server \u2014 try again."]);
    } finally {
      setBusy(false);
    }
  };

  // D205 — the product in hand must match the line being returned. The
  // server checks the code against the line's lot barcodes / CCRS ids.
  const checkProductScan = async (raw: string) => {
    const code = raw.trim();
    if (!code || !member || !noReceiptOrderId || !lineId || scanBusy) return;
    setProductScan(code);
    setScanBusy(true);
    setScanMatched(false);
    setScanNote(null);
    try {
      const { ok, json } = await call({ customerId: member.customerId, orderId: noReceiptOrderId, orderLineId: lineId, scan: code });
      if (ok && json?.scanMatched === true) {
        setScanMatched(true);
        setScanNote("\u2713 Product matches the item sold.");
      } else {
        setScanNote(String(json?.error ?? "That scan does not match the item sold."));
      }
    } catch {
      setScanNote("Could not reach the server \u2014 scan again.");
    } finally {
      setScanBusy(false);
    }
  };

  const lookup = async (override?: string) => {
    // `override` lets a history row run this exact lookup without waiting a
    // render for `setReceipt` to land. Same call, same policy, same verdict —
    // the panel is a finder, it does not get its own refund path.
    //
    // D198d - the box takes what is PRINTED on the paper: the 8-character
    // number, a scanned QR, or the fun receipt name ("receipt overlay"). A
    // name only FINDS the sale; it then runs this same receipt lookup.
    const parsed = parseReturnLookupInput(override ?? receipt);
    if (busy) return;
    if (parsed.kind === "empty" || parsed.kind === "too_short") {
      setErrors([returnLookupHint(parsed)]);
      return;
    }
    if (parsed.kind === "name") {
      await findByName(parsed.query);
      return;
    }
    const code = parsed.code;
    setReceipt(code);
    setBusy(true);
    setErrors([]);
    setSale(null);
    setLineId(null);
    setBookSale(null);
    setNoReceiptOrderId(null);
    setScanMatched(false);
    setProductScan("");
    if (!navigator.onLine) {
      findOffline(code, "offline");
      setBusy(false);
      return;
    }
    try {
      const { ok, status, json } = await call({ receipt: code });
      if (status >= 500) {
        findOffline(code, "server_error");
        return;
      }
      if (!ok || !json?.sale) {
        const errs = Array.isArray(json?.errors) ? (json.errors as string[]) : [String(json?.error ?? "Lookup failed.")];
        setErrors(errs);
        return;
      }
      const found = json.sale as ReturnableSale;
      setSale(found);
      const returnable = found.lines.filter((l) => l.remainingReturnable > 0 && !l.notReturnableReason);
      if (returnable.length === 1) {
        setLineId(returnable[0].lineId);
        setQuantity(1);
      }
    } catch {
      findOffline(code, "network");
    } finally {
      setBusy(false);
    }
  };

  // D198d - SCAN WITH THIS WINDOW OPEN. The receipt QR carries the real
  // receipt number. Before, only the box's own Enter handler could hear a
  // scan, so (a) a Socket scanner in Application Mode (the SDK hands over the
  // payload; nothing is typed) went nowhere, and (b) a wedge scan with the box
  // NOT focused was lost. Now both paths look the sale up directly. Only a
  // receipt code acts (receiptCodeFromScan) — a licence or product barcode is
  // ignored. Latest-ref pattern: listeners bind once and call today's lookup.
  const lookupRef = useRef(lookup);
  useEffect(() => {
    lookupRef.current = lookup;
  });
  // D205 — while a no-receipt sale has an item picked, a scan is the
  // PRODUCT in hand (checked against the line), not a receipt.
  const productScanRef = useRef<((raw: string) => void) | null>(null);
  useEffect(() => {
    productScanRef.current = noReceiptSale && lineId ? (raw: string) => void checkProductScan(raw) : null;
  });
  const takeReceiptScan = useCallback((payload: string): boolean => {
    if (productScanRef.current) {
      productScanRef.current(payload);
      return true;
    }
    const code = receiptCodeFromScan(payload);
    if (!code) return false;
    setReceipt(code);
    void lookupRef.current(code);
    return true;
  }, []);
  const returnsSocket = useSocketScanner({
    enabled: true,
    onScan: (payload) => {
      takeReceiptScan(payload);
    },
  });
  const returnsSdkOwns = returnsSocket.sdkOwnsScanning;
  const returnsWedgeRef = useRef<WedgeState>(emptyWedgeState());
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (returnsSdkOwns()) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      // A focused field (the receipt box, the history search, the PIN) keeps
      // its own typing; the receipt box already runs the lookup on Enter.
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
      const r = wedgeKey(returnsWedgeRef.current, e.key, performance.now());
      returnsWedgeRef.current = r.state;
      if (r.scan && takeReceiptScan(r.scan)) e.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [takeReceiptScan, returnsSdkOwns]);

  // D198d - opened by a home-screen receipt scan: look that sale up once.
  const prefillDoneRef = useRef(false);
  useEffect(() => {
    if (prefillDoneRef.current || !initialReceipt) return;
    prefillDoneRef.current = true;
    takeReceiptScan(initialReceipt);
  }, [initialReceipt, takeReceiptScan]);

  const returnOffline = async (entry: SaleBookEntry, why: OfflineReason, index: number) => {
    const bl = entry.lines[index];
    const block = bl ? offlineLineBlock(offline.policy(), bl, quantity) : "That item is not on this sale.";
    if (block || !bl || !reason || !disposition) {
      setErrors([block ?? "Pick a reason and restock or destroy."]);
      return;
    }
    const r = await offline.submit(
      pin,
      why,
      {
        kind: "return",
        saleClientUuid: entry.id,
        processedByName: employeeName,
        refundMinor: bl.unitPriceMinor * quantity,
        line: {
          index,
          productId: bl.productId,
          ...(bl.variantId ? { variantId: bl.variantId } : {}),
          productName: bl.productName,
          unitPriceMinor: bl.unitPriceMinor,
          quantity,
        },
        returnReason: reason as PosReversalPayload["returnReason"],
        ...(detail.trim() ? { detail: detail.trim() } : {}),
        disposition,
        originalPackaging,
        lotIdLegible,
      },
      entry,
    );
    if (!r.ok) {
      setErrors([r.error]);
      setPin("");
      return;
    }
    onReturned(
      r.html,
      `Return taken OFFLINE \u2014 hand back ${formatCents(bl.unitPriceMinor * quantity)} cash. Stock, points and the state report update when the internet is back.${disposition === "destroy" ? " Product goes to the quarantine bin." : ""}`,
    );
  };

  /** The book line index for the picked line, when the sale is in the book. */
  const bookIndexFor = (entry: SaleBookEntry | undefined, picked: NonNullable<typeof line>): number => {
    if (!entry) return -1;
    if (picked.lineId.startsWith("book-")) return Number(picked.lineId.slice(5));
    return entry.lines.findIndex((l) => l.productName === picked.productName && l.unitPriceMinor === picked.priceMinorUnits);
  };

  const processReturn = async () => {
    if (busy || !ready || !sale || !line) return;
    setBusy(true);
    setErrors([]);
    if (bookSale) {
      try {
        await returnOffline(bookSale.entry, bookSale.reason, bookIndexFor(bookSale.entry, line));
      } finally {
        setBusy(false);
      }
      return;
    }
    const fallback = async (why: OfflineReason): Promise<boolean> => {
      // D205 — a no-receipt return is online only (the member's purchases and
      // the scan match are checked by the server).
      if (noReceiptSale) return false;
      const entry = offline.find(sale.receiptNumber);
      const idx = entry ? bookIndexFor(entry, line) : -1;
      if (!entry || idx < 0 || !offlineReturnCheck(entry, offline.policy(), new Date().toISOString()).ok) return false;
      await returnOffline(entry, why, idx);
      return true;
    };
    try {
      const { ok, status, json } = await call({
        ...(noReceiptSale && member && noReceiptOrderId
          ? { customerId: member.customerId, orderId: noReceiptOrderId, scan: productScan }
          : { receipt: sale.receiptNumber }),
        orderLineId: line.lineId,
        quantity,
        reason,
        detail: detail.trim(),
        disposition,
        originalPackaging,
        lotIdLegible,
        pin,
        processedByName: employeeName,
      });
      if (status >= 500 && (await fallback("server_error"))) return;
      if (!ok || !json?.receiptHtml) {
        setErrors([String(json?.error ?? "Return failed.")]);
        setPin("");
        return;
      }
      const refund = Number(json.refundMinor ?? 0);
      const points = Number(json.pointsClawed ?? 0);
      onReturned(
        String(json.receiptHtml),
        `Return processed — hand back ${formatCents(refund)} cash${points > 0 ? `; ${points} points reversed` : ""}.${disposition === "destroy" ? " Product goes to the quarantine bin." : ""}`,
      );
    } catch {
      if (await fallback("network")) return;
      setErrors(["Could not reach the server — try again."]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Return an item</h2>
          <button type="button" onClick={onClose} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm">
            Cancel
          </button>
        </div>
        {bookSale ? (
          <p className="mt-2 rounded-lg bg-[var(--pos-warn-soft)] px-3 py-2 text-xs text-[var(--pos-text)]">
            Offline return from this iPad&apos;s own sales. A manager or lead PIN is checked on this iPad; stock, points
            and the state report update when the internet is back (anything doubtful goes to Exceptions).
          </p>
        ) : null}
        <p className="mt-2 text-xs text-[var(--pos-text-muted)]">
          {sale?.policySummary ?? policyText} The refund is the exact price paid on the receipt —
          nothing is typed by hand. Product must be in its original packaging with the lot ID fully legible
          (state law), or the return must be refused.
        </p>

        {/* SLICE 19 - transaction history finder.
            Industry standard (Oracle Xstore "Available Transactions";
            Lightspeed "Sales history"): date, receipt, customer, total, item
            count, status, who rang it - newest first, searchable, tap to act.
            READ-ONLY. Tapping a row fills the receipt box and runs the SAME
            policy-gated lookup, so there is still exactly one refund path. */}
        <div className="mt-4 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
              No receipt? Find the sale
            </p>
            <button
              type="button"
              onClick={() => {
                const next = !showHistory;
                setShowHistory(next);
                // Opening the panel arms the debounced effect, which performs
                // the initial load. Fetching here too would double-request.
              }}
              className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-1.5 text-sm font-semibold"
            >
              {showHistory ? "Hide" : "Recent sales"}
            </button>
          </div>

          {showHistory ? (
            <div className="mt-3">
              <input
                className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 text-sm"
                value={historyQuery}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Search name, receipt, item or staff"
                onChange={(e) => setHistoryQuery(e.target.value)}
                // Enter searches NOW instead of waiting out the debounce, and
                // is also what a scanner sends after typing a receipt code.
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  void loadHistory(historyQuery);
                }}
              />

              {historyBusy ? (
                <p className="mt-3 text-xs text-[var(--pos-text-muted)]">Loading recent sales...</p>
              ) : null}

              {historyError ? (
                <div className="mt-3 rounded-lg border border-[var(--pos-danger)] bg-[var(--pos-surface)] p-3">
                  <p className="text-xs text-[var(--pos-danger)]">{historyError}</p>
                  <button
                    type="button"
                    onClick={() => void loadHistory()}
                    className="pos-tile mt-2 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-xs font-semibold"
                  >
                    Try again
                  </button>
                </div>
              ) : null}

              {reprintNote ? (
                <p className="mt-2 text-xs text-[var(--pos-text-muted)]">{reprintNote}</p>
              ) : null}

              {/* "We stopped looking" must never be shown as "nothing exists".
                  If the scan hit its ceiling, say so and offer the receipt
                  number, which searches the window directly. */}
              {historyTruncated && !historyBusy && !historyError ? (
                <p className="mt-2 text-xs text-[var(--pos-text-muted)]">
                  Showing the newest matches only &mdash; there are more sales in this window than
                  can be scanned at once. If the sale you want is missing, use its receipt number.
                </p>
              ) : null}

              {!historyBusy && !historyError && history !== null ? (
                (() => {
                  // The SERVER already applied the query across the whole
                  // window. Filtering again here would re-introduce the exact
                  // bug we just fixed (searching only what the browser holds).
                  const shown = history;
                  const q = historyQuery.trim();
                  if (shown.length === 0) {
                    return (
                      <p className="mt-3 text-xs text-[var(--pos-text-muted)]">
                        {q
                          ? `Nothing matches “${q}” in the last ${historyDays ?? HISTORY_WINDOW_DAYS} days.`
                          : `No register sales in the last ${historyDays ?? HISTORY_WINDOW_DAYS} days.`}
                      </p>
                    );
                  }
                  return (
                    <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                      {shown.map((t) => {
                        const actionable = t.status !== "voided" && t.returnableCount > 0;
                        return (
                          <div key={t.receiptNumber + t.orderId}>
                          <button
                            type="button"
                            disabled={!actionable}
                            onClick={() => {
                              setReceipt(t.receiptNumber);
                              setSale(null);
                              setLineId(null);
                              setErrors([]);
                              setShowHistory(false);
                              // Enter return mode straight away, exactly as
                              // scanning the paper receipt would.
                              void lookup(t.receiptNumber);
                            }}
                            className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2.5 text-left text-sm disabled:opacity-40"
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="font-semibold">{t.customerLabel}</span>
                              <span className="font-mono">{formatCents(t.totalMinor)}</span>
                            </span>
                            <span className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[var(--pos-text-muted)]">
                              <span>
                                {new Date(t.occurredAtIso).toLocaleString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}
                                {t.employeeName ? ` · ${t.employeeName}` : ""}
                              </span>
                              <span className="font-mono">
                                {t.displayName ? `${t.displayName} · ` : ""}
                                {t.receiptNumber}
                              </span>
                            </span>
                            <span className="mt-0.5 block text-xs text-[var(--pos-text-muted)]">
                              {t.itemCount} item{t.itemCount === 1 ? "" : "s"}
                              {t.items.length > 0 ? ` · ${t.items.join(", ")}` : ""}
                              {t.moreCount > 0 ? ` +${t.moreCount} more` : ""}
                            </span>
                            {!actionable ? (
                              <span className="mt-1 block text-xs font-semibold text-[var(--pos-text-faint)]">
                                {statusLabel(t.status)} - nothing left to return
                              </span>
                            ) : t.status === "partially_returned" ? (
                              <span className="mt-1 block text-xs font-semibold text-[var(--pos-text-faint)]">
                                {statusLabel(t.status)} - {t.returnableCount} still returnable
                              </span>
                            ) : null}
                          </button>

                          {/* SLICE 20 - reprint is available on EVERY row,
                              including voided and fully-returned sales: a
                              customer can always ask for a copy of a receipt
                              whose sale is closed. Outside the row button so a
                              non-returnable sale can still be reprinted. */}
                          <button
                            type="button"
                            disabled={reprintBusy !== null}
                            onClick={() => void reprint(t.receiptNumber)}
                            className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                          >
                            {reprintBusy === t.receiptNumber ? "Printing…" : "🧾 Reprint receipt"}
                          </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              ) : null}
            </div>
          ) : null}
        </div>

        {/* D205 - no receipt: loyalty member lookup (owner's policy toggle). */}
        {noReceiptAllowed ? (
          <div className="mt-4 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                No receipt? Loyalty member lookup
              </p>
              <button
                type="button"
                onClick={() => setShowMember(!showMember)}
                className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-1.5 text-sm font-semibold"
              >
                {showMember ? "Hide" : "Find member"}
              </button>
            </div>
            {showMember ? (
              <div className="mt-3">
                <p className="text-xs text-[var(--pos-text-muted)]">
                  Courtesy return for loyalty members without the receipt. Only sales on their loyalty account inside the
                  return window are listed. They must have the original packaging, and you will scan the product.
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 text-sm"
                    value={memberQuery}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    placeholder="Name or phone number"
                    onChange={(e) => setMemberQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      void searchMembers();
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void searchMembers()}
                    disabled={memberBusy || memberQuery.trim().length < 2}
                    className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-4 py-2 text-sm font-semibold disabled:opacity-40"
                  >
                    {memberBusy && !member ? "\u2026" : "Search"}
                  </button>
                </div>
                {memberNote ? <p className="mt-2 text-xs text-[var(--pos-text-muted)]">{memberNote}</p> : null}
                {member === null && memberHits && memberHits.length > 0 ? (
                  <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
                    {memberHits.map((h) => (
                      <button
                        key={h.customerId}
                        type="button"
                        onClick={() => void pickMember(h)}
                        className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 text-left text-sm"
                      >
                        <span className="font-semibold">{h.fullName ?? h.label}</span>
                        {h.detail ? <span className="mt-0.5 block text-xs text-[var(--pos-text-muted)]">{h.detail}</span> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
                {member ? (
                  <div className="mt-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{member.fullName ?? member.label}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setMember(null);
                          setMemberSales(null);
                          setMemberNote(null);
                        }}
                        className="rounded-lg border border-[var(--pos-border-strong)] px-2 py-1 text-xs"
                      >
                        Change
                      </button>
                    </div>
                    {memberBusy ? <p className="mt-2 text-xs text-[var(--pos-text-muted)]">Loading purchases\u2026</p> : null}
                    {memberSales && memberSales.length > 0 ? (
                      <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                        {memberSales.map((r) => (
                          <button
                            key={r.orderId}
                            type="button"
                            disabled={busy}
                            onClick={() => void openMemberSale(r)}
                            className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 text-left text-sm disabled:opacity-40"
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="font-semibold">
                                {new Date(r.purchasedAtIso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                              </span>
                              <span className="font-mono">{formatCents(r.totalMinor)}</span>
                            </span>
                            <span className="mt-0.5 block text-xs text-[var(--pos-text-muted)]">
                              {r.orderNumber} \u00b7 {r.itemCount} item{r.itemCount === 1 ? "" : "s"}
                              {r.items.length > 0 ? ` \u00b7 ${r.items.join(", ")}` : ""} \u00b7 {r.daysRemaining} day
                              {r.daysRemaining === 1 ? "" : "s"} left
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* D198d - scan first: the QR on the receipt carries the real receipt
            number. A Socket scanner (SDK) or a keyboard-wedge scanner both
            work with this window open — nothing to tap first. */}
        <p className="mt-4 rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-2 text-sm font-semibold">
          📷 Scan the QR code on the receipt — the sale opens by itself.
        </p>
        <label
          htmlFor="pos-return-receipt"
          className="mt-3 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]"
        >
          Or type the receipt name or number
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="pos-return-receipt"
            className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-lg"
            value={receipt}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            // D198d - was an 8-char limit + forced uppercase hex, which made the
            // fun receipt name printed on the paper impossible to type.
            maxLength={RETURN_INPUT_MAX_CHARS}
            placeholder="e.g. Purple Rain  or  1A2B3C4D"
            onChange={(e) => {
              setReceipt(e.target.value);
              setSale(null);
              setLineId(null);
              if (errors.length > 0) setErrors([]);
            }}
            // A hardware receipt scanner is a KEYBOARD WEDGE: it types the
            // code and then sends Enter. That trailing Enter is the entire
            // "I am done" signal. There was no key handler here at all and no
            // wrapping <form>, so the characters landed in the box and then
            // nothing happened — which reads at the counter as "scanning is
            // broken" when in fact the scan worked perfectly and no one was
            // listening. The document-level wedge listeners in SaleFlow
            // deliberately stand down over INPUT elements (correctly, so
            // manual typing still works), so nothing else can rescue it.
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void lookup();
            }}
          />
          <button
            type="button"
            onClick={() => void lookup()}
            disabled={busy || receiptInput.kind === "empty" || receiptInput.kind === "too_short"}
            className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-4 py-2 text-sm font-semibold disabled:opacity-40"
          >
            {busy && !sale ? "…" : "Find"}
          </button>
        </div>
        {!sale ? (
          <p className="mt-1 text-xs text-[var(--pos-text-muted)]">{returnLookupHint(receiptInput)}</p>
        ) : null}

        {sale ? (
          <>
            <div className="mt-4 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-4">
              <p className="text-sm font-semibold">
                Order {sale.orderNumber} · {sale.memberLabel}
              </p>
              {noReceiptSale ? (
                <p className="mt-1 text-xs font-semibold text-[var(--pos-warn)]">
                  No receipt \u2014 loyalty member courtesy return. Scan the product to match it to the item sold.
                </p>
              ) : null}
              <p className="mt-1 text-xs text-[var(--pos-text-muted)]">
                {sale.daysRemaining} day{sale.daysRemaining === 1 ? "" : "s"} left in the return window
              </p>
            </div>

            <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
              Item being returned
            </label>
            <div className="mt-2 space-y-2">
              {sale.lines.map((l) => {
                const blocked = l.notReturnableReason ?? null;
                const selectable = l.remainingReturnable > 0 && !blocked;
                const selected = lineId === l.lineId;
                return (
                  <button
                    key={l.lineId}
                    type="button"
                    disabled={!selectable}
                    onClick={() => {
                      setLineId(selected ? null : l.lineId);
                      setQuantity(1);
                      setScanMatched(false);
                      setScanNote(null);
                      setProductScan("");
                    }}
                    className={`w-full rounded-lg px-3 py-2.5 text-left text-sm disabled:opacity-40 ${
                      selected
                        ? "bg-[var(--pos-accent)] font-semibold text-[var(--pos-accent-ink)]"
                        : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)]"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span>{l.productName}</span>
                      <span className="font-mono">{formatCents(l.priceMinorUnits)}</span>
                    </span>
                    <span className={`mt-0.5 block text-xs ${selected ? "" : "text-[var(--pos-text-muted)]"}`}>
                      {blocked
                        ? blocked
                        : selectable
                        ? `${l.remainingReturnable} of ${l.quantity} returnable${l.alreadyReturned > 0 ? ` (${l.alreadyReturned} already returned)` : ""}`
                        : "Fully returned"}
                    </span>
                  </button>
                );
              })}
            </div>

            {line && noReceiptSale ? (
              <div className="mt-4 rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] p-3">
                <p className="text-sm font-semibold">\ud83d\udcf7 Scan the product being returned</p>
                <p className="mt-1 text-xs text-[var(--pos-text-muted)]">
                  Scan the barcode on the package (or type it). It must match {line.productName} from this sale.
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    className="w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 font-mono text-sm"
                    value={productScan}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="Package barcode"
                    onChange={(e) => {
                      setProductScan(e.target.value);
                      setScanMatched(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      void checkProductScan(productScan);
                    }}
                  />
                  <button
                    type="button"
                    disabled={scanBusy || !productScan.trim()}
                    onClick={() => void checkProductScan(productScan)}
                    className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-4 py-2 text-sm font-semibold disabled:opacity-40"
                  >
                    {scanBusy ? "\u2026" : "Check"}
                  </button>
                </div>
                {scanNote ? (
                  <p className={`mt-2 text-xs font-semibold ${scanMatched ? "text-[var(--pos-accent)]" : "text-[var(--pos-danger)]"}`}>{scanNote}</p>
                ) : null}
              </div>
            ) : null}

            {line ? (
              <>
                {maxQty > 1 ? (
                  <>
                    <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                      Quantity (max {maxQty})
                    </label>
                    <div className="mt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="pos-tile h-11 w-11 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-xl font-bold"
                      >
                        −
                      </button>
                      <span className="min-w-[2ch] text-center font-mono text-xl font-semibold">{quantity}</span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                        className="pos-tile h-11 w-11 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-xl font-bold"
                      >
                        +
                      </button>
                    </div>
                  </>
                ) : null}

                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">Reason</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {CUSTOMER_RETURN_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReason(reason === r ? null : r)}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                        reason === r
                          ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]"
                          : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                      }`}
                    >
                      {RETURN_REASON_LABELS[r] ?? r}
                    </button>
                  ))}
                </div>
                <input
                  className="mt-2 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-sm"
                  placeholder="Detail (optional — required context for CCRS on 'Other')"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                />

                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  What happens to the product
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDisposition("restock")}
                    className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                      disposition === "restock"
                        ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]"
                        : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                    }`}
                  >
                    Restock — sellable
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisposition("destroy")}
                    className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                      disposition === "destroy"
                        ? "bg-[var(--pos-danger-solid)] text-white"
                        : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                    }`}
                  >
                    Destroy — quarantine
                  </button>
                </div>

                <div className="mt-4 space-y-2 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-3">
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5"
                      checked={originalPackaging}
                      onChange={(e) => setOriginalPackaging(e.target.checked)}
                    />
                    <span>Product is in its ORIGINAL packaging</span>
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5"
                      checked={lotIdLegible}
                      onChange={(e) => setLotIdLegible(e.target.checked)}
                    />
                    <span>Lot / batch ID on the package is FULLY LEGIBLE</span>
                  </label>
                  <p className="text-xs text-[var(--pos-text-faint)]">
                    Both are required by WAC 314-55-079(12) — if either fails, refuse the return.
                  </p>
                </div>

                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  Manager / lead PIN
                </label>
                <input
                  className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pin}
                  maxLength={6}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </>
            ) : null}
          </>
        ) : null}

        {errors.length > 0 ? (
          <ul className="mt-3 space-y-1 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        ) : null}

        {sale && line ? (
          <button
            type="button"
            onClick={() => void processReturn()}
            disabled={!ready || busy}
            className="mt-5 w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-semibold text-[var(--pos-accent-ink)] disabled:opacity-40"
          >
            {busy ? "Processing…" : `Process return & refund ${formatCents(refundPreviewMinor)}`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B28 / L-36 — Pickup queue modal: online orders → ID check at handover → cash →
// the SAME server completion gate every sale runs → receipt + drawer pop
// ---------------------------------------------------------------------------

type PickupDetail = {
  orderId: string;
  orderNumber: string;
  customerLabel: string;
  status: string;
  itemCount: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  customerNote: string | null;
  placedAtIso: string;
  lines: { productName: string; variantLabel: string | null; quantity: number; priceMinor: number }[];
  /**
   * SLICE L-12 - where the order came from. Optional in the TYPE because this
   * shape is parsed from a network response and an older server build (or a
   * register that has not reloaded) will not send it. The renderer treats
   * absent as "website", which is the same safe direction `toOrderOrigin`
   * takes: a missing badge, never a wrong one.
   */
  origin?: string;
  originLabel?: string;
  isMarketplace?: boolean;
  /**
   * SLICE L-36 - the full breakdown. All optional for the same reason as
   * origin: an older server build will not send them, and the pane then
   * falls back to `lines` + the single Tax figure.
   */
  displayName?: string;
  items?: PickupDetailLine[];
  regularTotalMinor?: number;
  dealDiscountMinor?: number;
  loyaltyDiscountMinor?: number;
  loyaltyLabel?: string | null;
  savingsMinor?: number;
  taxLines?: { label: string; amountMinor: number }[] | null;
  pricesExcludeTax?: boolean;
};

/**
 * ===========================================================================
 * SLICE L-12 - TELLING A LEAFLY ORDER FROM A WEBSITE ORDER, AT THE COUNTER
 * ===========================================================================
 *
 * The owner's words: "The two types need to be distinguishable from each
 * other." He said it about the REGISTER specifically, and the register was
 * the one screen where they were not.
 *
 * `orders.origin` has existed since migration 0226 and the back office shows
 * it, but `PickupQueueEntry` never copied the column across, so the last
 * screen a budtender looks at before handing over cannabis drew both kinds of
 * order as the same tile. That is the worst possible place for the ambiguity,
 * because three obligations attach to a Leafly order and all three land at
 * the counter: Leafly (not us) told the customer what to expect; Leafly can
 * cancel the order from outside the building even while it sits in an open
 * sale; and its status has to be pushed back to Leafly.
 *
 * WHY A SEPARATE BADGE FROM THE BACK OFFICE ONE
 * ---------------------------------------------
 * `OrderOriginBadge` (components/admin/orders) is a back-office component
 * styled with --admin-* tokens. The register is its own bundle with its own
 * token set (--pos-*), sized for a thumb on an iPad at arm's length, and it
 * must never import back-office code. So the PRESENTATION is separate by
 * necessity.
 *
 * The RULE is not duplicated, and that is the part house rule 11 cares
 * about. The word ("Leafly") and the classification (is this a marketplace?)
 * are both computed on the SERVER by `orderOriginLabel` / `isMarketplaceOrigin`
 * in the one pure core, and arrive here as plain strings. This component
 * chooses a colour and nothing else. Add a marketplace to
 * MARKETPLACE_ORDER_ORIGINS and this badge lights up for it without being
 * edited.
 */
function PickupOriginBadge({
  originLabel,
  isMarketplace,
}: {
  originLabel?: string;
  isMarketplace?: boolean;
}) {
  // Absent (older server build, or a pre-0226 row) means "ordinary website
  // order" - the normal case, which gets no badge. Silence is correct here:
  // a badge reading "Website" on every tile would train the eye to skip the
  // corner of the tile where the Leafly badge lives.
  const label = (originLabel ?? "").trim();
  if (label === "" || label === "Website") return null;

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[0.7rem] font-black uppercase tracking-wide ${
        isMarketplace
          ? // A marketplace order carries obligations the budtender must know
            // about, so it gets the warning family - the same colour this
            // register already uses for "read this before you continue".
            "border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] text-[var(--pos-warn)]"
          : "border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
      }`}
    >
      {label}
    </span>
  );
}

/**
 * The register's window into the online order queue (website + Leafly).
 *
 * SLICE L-36 - rebuilt at the owner's request: "The pop up window can and
 * should be much larger. It should have an easy way to search for the order
 * ... Newest orders on top, scrollable, with a way of canceling the order
 * from the register."
 *
 *   - Nearly full-screen, list on the left, the chosen order on the right.
 *   - A search / scan box that is focused the moment the modal opens. A
 *     keyboard-wedge scanner types into it; a Socket (SDK) scanner is routed
 *     into it too. Typing filters live; Enter (which every scanner sends)
 *     opens the order when the code EXACTLY matches one order's number or
 *     printed label (exactPickupMatch - an ambiguous code opens nothing).
 *   - The detail pane shows every line's brand, vendor, type and category,
 *     unit price, regular price, deal and loyalty discounts, and the tax
 *     split, all computed on the server (pickup-detail-core).
 *   - Cancel: reason + manager/lead PIN, done on the server, which cancels a
 *     Leafly order AT LEAFLY first. The Orders board and the Reports page read
 *     live, so they reflect it on their next load.
 *
 * SLICE 17 still holds: the only way to COMPLETE an order is "Start handover",
 * which loads it into a register sale and puts the customer through the REAL
 * ID gate. ONLINE-ONLY; requires an open drawer.
 */
function PickupQueueModal({
  creds,
  employee,
  getBook,
  onClose,
  onLoaded,
  onCancelled,
}: {
  creds: DeviceCreds;
  employee: UnlockedEmployee;
  /** D170 O14 — the saved pickup book (read when there is no server). */
  getBook: () => PickupBook | null;
  onClose: () => void;
  /**
   * AM-D2 — the order stays ACTIVE on load (NOT superseded); its raw lines +
   * source orderId are returned. The shell rebuilds the lines against the
   * CURRENT bundle, opens a sale with the linked customer pre-attached, and
   * carries orderId so the sync supersedes the order only on completion.
   */
  onLoaded: (loaded: {
    orderId: string;
    orderNumber: string;
    customerLabel: string;
    customerNote: string | null;
    lines: LoadedOrderLine[];
    member: PosMemberHit | null;
    /** SLICE L-12 - origin follows the order into the sale it becomes. */
    origin?: string;
    originLabel?: string;
    isMarketplace?: boolean;
  }) => void;
  /** SLICE L-36 - an order was cancelled here; the shell refreshes its badge count. */
  onCancelled: (queueLength: number | null) => void;
}) {
  const [queue, setQueue] = useState<PickupQueueEntry[] | null>(null);
  const [detail, setDetail] = useState<PickupDetail | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [cancelPin, setCancelPin] = useState("");
  // SLICE L-48 - the Change items editor is open for the selected order.
  const [cartOpen, setCartOpen] = useState(false);
  // D170 O14 — true while the queue is being served from the saved book.
  const [offlineMode, setOfflineMode] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const headers = useMemo(
    () => ({
      "content-type": "application/json",
      "x-pos-device-id": creds.deviceId,
      "x-pos-device-key": creds.deviceKey,
    }),
    [creds],
  );

  // D170 O14 — with no server (offline, a throw, or a 5xx) the queue opens
  // from the saved pickup book, with its age. Orders handed over here
  // already are hidden until the server agrees.
  const fromBook = useCallback((): PickupQueueEntry[] | null => {
    const book = getBook();
    setOfflineMode(true);
    setNotice(pickupBookAgeNote(book, Date.now()));
    const list = offlineQueue(book) as unknown as PickupQueueEntry[];
    setQueue(list);
    return book ? list : null;
  }, [getBook]);

  const loadQueue = useCallback(async (): Promise<PickupQueueEntry[] | null> => {
    if (!navigator.onLine) return fromBook();
    try {
      const res = await posFetch("/api/pos/pickup", { headers });
      if (res.status >= 500) return fromBook();
      const body = (await res.json().catch(() => null)) as { queue?: PickupQueueEntry[]; error?: string } | null;
      if (!res.ok || !Array.isArray(body?.queue)) {
        setErrors([body?.error ?? "Could not load the pickup queue."]);
        setQueue([]);
        return null;
      }
      setOfflineMode(false);
      setQueue(body.queue);
      return body.queue;
    } catch {
      return fromBook();
    }
  }, [headers, fromBook]);

  useEffect(() => {
    // Deferred a tick (same pattern as the shell's menu refresh) so the
    // effect body never sets state synchronously during mount.
    const t = setTimeout(() => {
      void loadQueue();
      searchRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [loadQueue]);

  // Newest first comes from the server (sortPickupQueue); filtering keeps it.
  const visible = useMemo(
    () => (queue ?? []).filter((q) => pickupMatchesSearch({ ...q, displayName: q.displayName ?? "" }, search)),
    [queue, search],
  );

  const openOrder = async (orderId: string) => {
    if (busy) return;
    setBusy(true);
    setErrors([]);
    setNotice(null);
    setCancelOpen(false);
    setCartOpen(false);
    setCancelPin("");
    setCancelReason("");
    // D170 O14 — the saved copy of this order, when there is no server.
    const detailFromBook = () => {
      const pack = getBook()?.packs[orderId];
      if (!pack) {
        setErrors(["Offline — this order's items were not saved on this iPad before the internet went down, so it cannot be handed over until the internet is back."]);
        return;
      }
      setOfflineMode(true);
      setDetail(pack.detail as unknown as PickupDetail);
    };
    try {
      if (offlineMode || !navigator.onLine) {
        detailFromBook();
        return;
      }
      const res = await posFetch("/api/pos/pickup", { method: "POST", headers, body: JSON.stringify({ orderId }) });
      if (res.status >= 500) {
        detailFromBook();
        return;
      }
      const body = (await res.json().catch(() => null)) as { order?: PickupDetail; error?: string } | null;
      if (!res.ok || !body?.order) {
        setErrors([body?.error ?? "Could not load the order."]);
        return;
      }
      setDetail(body.order);
    } catch {
      detailFromBook();
    } finally {
      setBusy(false);
    }
  };

  /** Enter / a scan: open the ONE order the code identifies, if exactly one. */
  const submitSearch = (raw: string) => {
    const list = (queue ?? []).map((q) => ({ ...q, displayName: q.displayName ?? "" }));
    const hit = exactPickupMatch(list, raw);
    if (hit) {
      setSearch(raw.trim());
      void openOrder(hit.orderId);
      return;
    }
    setSearch(raw.trim());
    const partial = list.filter((q) => pickupMatchesSearch(q, raw));
    if (partial.length === 0) setNotice(`No active online order matches "${raw.trim()}". It may already be picked up or cancelled.`);
    else if (partial.length > 1) setNotice(`${partial.length} orders match — tap the right one.`);
    else void openOrder(partial[0].orderId);
  };

  // Socket (SDK) scanners do not type into the box, so route their scans
  // here. A keyboard-wedge scanner needs nothing: it types into the focused
  // search box and ends with Enter.
  useSocketScanner({
    enabled: true,
    onScan: (payload) => submitSearch(payload),
  });

  // AM-D2 — load the order into a register sale: the order stays ACTIVE (NOT
  // superseded on load); the server hands back the raw lines + the source
  // orderId + the linked customer. The sync supersedes the order only when
  // this register sale completes.
  const loadIntoSale = async () => {
    if (!detail || busy) return;
    setBusy(true);
    setErrors([]);
    // D170 O14 — offline, the sale is built from the saved pack exactly as
    // an online load: it carries the order id, the ID gate runs, it is paid
    // and queued like any offline sale, and the sync closes the order only
    // if it is still active (otherwise the manager is told).
    const loadFromBook = (): boolean => {
      const pack = getBook()?.packs[detail.orderId];
      if (!pack) {
        setErrors(["Offline — this order's items were not saved on this iPad, so it cannot be loaded until the internet is back."]);
        return false;
      }
      onLoaded({ ...pack.loaded, member: pack.loaded.member as PosMemberHit | null });
      return true;
    };
    if (offlineMode || !navigator.onLine) {
      loadFromBook();
      setBusy(false);
      return;
    }
    try {
      const res = await posFetch("/api/pos/pickup", {
        method: "POST",
        headers,
        body: JSON.stringify({ orderId: detail.orderId, load: { employeeName: employee.fullName } }),
      });
      const body = (await res.json().catch(() => null)) as
        | {
            loaded?: {
              orderId: string;
              orderNumber: string;
              customerLabel: string;
              customerNote: string | null;
              lines: LoadedOrderLine[];
              member: PosMemberHit | null;
              // L-12. Optional: a register running an older bundle against a
              // newer server (or the reverse) must still be able to load an
              // order. A missing badge is a cosmetic loss; a parse failure
              // here would block a handover.
              origin?: string;
              originLabel?: string;
              isMarketplace?: boolean;
            };
            error?: string;
          }
        | null;
      if (res.status >= 500) {
        loadFromBook();
        return;
      }
      if (!res.ok || !body?.loaded) {
        setErrors([body?.error ?? "Could not load the order into a sale."]);
        return;
      }
      onLoaded(body.loaded);
    } catch {
      loadFromBook();
    } finally {
      setBusy(false);
    }
  };

  // SLICE L-36 - cancel from the register. The server re-checks the PIN's
  // role (manager/lead), the reason, and the order's state; for a Leafly
  // order it cancels at Leafly FIRST and changes nothing locally if Leafly
  // refuses. Nothing is assumed here - the queue is re-read afterwards.
  const cancelOrder = async () => {
    if (!detail || busy) return;
    if (!cancelReason) {
      setErrors(["Pick why the order is being cancelled."]);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      const res = await posFetch("/api/pos/pickup", {
        method: "POST",
        headers,
        body: JSON.stringify({
          orderId: detail.orderId,
          cancel: { pin: cancelPin, reason: cancelReason, employeeName: employee.fullName },
        }),
      });
      const body = (await res.json().catch(() => null)) as
        | { cancelled?: { orderNumber: string; displayName: string; message: string }; error?: string }
        | null;
      if (!res.ok || !body?.cancelled) {
        setErrors([body?.error ?? "The order could not be cancelled."]);
        return;
      }
      setDetail(null);
      setCancelOpen(false);
      setCancelPin("");
      setCancelReason("");
      setSearch("");
      setNotice(body.cancelled.message);
      const next = await loadQueue();
      onCancelled(next ? next.length : null);
      searchRef.current?.focus();
    } catch {
      setErrors(["Could not reach the server — the order was NOT confirmed cancelled. Check the queue before trying again."]);
    } finally {
      setBusy(false);
    }
  };

  // SLICE L-37 - Confirm / Mark ready from the register. The server moves a
  // Leafly order AT LEAFLY first and ours only as far as Leafly went; the
  // back-office Orders board refreshes itself when it sees the change. The
  // detail and the queue are re-read afterwards - nothing is assumed here.
  const advanceOrder = async (to: RegisterAdvanceTarget) => {
    if (!detail || busy) return;
    const orderId = detail.orderId;
    setBusy(true);
    setErrors([]);
    setNotice(null);
    try {
      const res = await posFetch("/api/pos/pickup", {
        method: "POST",
        headers,
        body: JSON.stringify({ orderId, advance: { to, employeeName: employee.fullName } }),
      });
      const body = (await res.json().catch(() => null)) as
        | { advanced?: { status: string; message: string }; error?: string }
        | null;
      if (!res.ok || !body?.advanced) {
        setErrors([body?.error ?? "The order could not be moved along."]);
      } else {
        setNotice(body.advanced.message);
      }
      // Re-read either way: a partial Leafly walk still moved the order.
      const [fresh, next] = await Promise.all([
        posFetch("/api/pos/pickup", { method: "POST", headers, body: JSON.stringify({ orderId }) })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null) as Promise<{ order?: PickupDetail } | null>,
        loadQueue(),
      ]);
      if (fresh?.order) setDetail(fresh.order);
      onCancelled(next ? next.length : null);
    } catch {
      setErrors(["Could not reach the server - the order was NOT confirmed moved. Tap Refresh before trying again."]);
    } finally {
      setBusy(false);
    }
  };

  const waited = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`);
  const items = detail?.items;
  const detailTitle = detail ? (detail.displayName ?? "").trim() || detail.orderNumber : "";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="flex h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] text-[var(--pos-text)]">
        {/* Header: title, search / scan, close */}
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--pos-border)] p-4">
          <h2 className="text-lg font-semibold">Online orders</h2>
          {/* No form element: this shell handles Enter explicitly (see the history
              modal). Every scanner ends its payload with Enter. */}
          <div className="flex min-w-[16rem] flex-1 items-center gap-2">
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setNotice(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitSearch(e.currentTarget.value);
                }
              }}
              inputMode="search"
              autoComplete="off"
              aria-label="Search or scan an order"
              placeholder="Scan or type the order name, GWY number, or customer…"
              className="w-full rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-4 py-3 text-base"
            />
            {search ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setNotice(null);
                  searchRef.current?.focus();
                }}
                className="pos-tile shrink-0 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-3 text-sm"
              >
                Clear
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => {
              setErrors([]);
              setNotice(null);
              void loadQueue();
            }}
            disabled={busy}
            className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-3 text-sm disabled:opacity-40"
          >
            Refresh
          </button>
          <button type="button" onClick={onClose} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-3 text-sm">
            Close
          </button>
        </div>

        {errors.length > 0 || notice ? (
          <div className="space-y-1 px-4 pt-3">
            {notice ? (
              <p className="rounded-lg bg-[var(--pos-info-soft)] px-3 py-2 text-sm text-[var(--pos-info)]">{notice}</p>
            ) : null}
            {errors.length > 0 ? (
              <ul className="space-y-1 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">
                {errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1">
          {/* LEFT: the queue, newest first, scrollable */}
          <div className="flex w-[38%] min-w-[18rem] flex-col border-r border-[var(--pos-border)]">
            <p className="px-4 pt-3 text-xs text-[var(--pos-text-muted)]">
              Newest first — from our website and from Leafly. {queue ? `${visible.length} of ${queue.length} shown.` : ""}{" "}
              Marketplace orders are badged; that customer was told what to expect by the marketplace, not by us.
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {queue === null ? (
                <p className="mt-6 text-center text-sm text-[var(--pos-text-faint)]">Loading…</p>
              ) : queue.length === 0 ? (
                <p className="mt-6 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-6 text-center text-sm text-[var(--pos-text-faint)]">
                  No online orders waiting. New orders appear here the moment they&rsquo;re placed.
                </p>
              ) : visible.length === 0 ? (
                <p className="mt-6 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-6 text-center text-sm text-[var(--pos-text-faint)]">
                  Nothing matches that search.
                </p>
              ) : (
                <ul className="space-y-2">
                  {visible.map((q) => {
                    const selected = detail?.orderId === q.orderId;
                    const name = (q.displayName ?? "").trim() || q.orderNumber;
                    return (
                      <li key={q.orderId}>
                        <button
                          type="button"
                          onClick={() => void openOrder(q.orderId)}
                          disabled={busy}
                          className={`w-full rounded-xl border p-3 text-left disabled:opacity-40 ${
                            selected
                              ? "border-[var(--pos-info-border)] bg-[var(--pos-info-soft)]"
                              : q.status === "ready"
                                ? "border-[var(--pos-accent-border)] bg-[var(--pos-accent-soft)]"
                                : "border-[var(--pos-border)] bg-[var(--pos-surface-2)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-lg font-black tracking-wide">{name}</span>
                              {/* L-12 — beside the order name: the first thing
                                  read on the tile. */}
                              <PickupOriginBadge originLabel={q.originLabel} isMarketplace={q.isMarketplace} />
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                q.status === "ready" ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                              }`}
                            >
                              {q.statusLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-sm font-semibold">
                            {q.customerLabel}
                            {name !== q.orderNumber ? <span className="font-mono font-normal text-[var(--pos-text-muted)]"> · {q.orderNumber}</span> : null}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--pos-text-muted)]">
                            {q.itemCount} item{q.itemCount === 1 ? "" : "s"} · {formatCents(q.totalMinor)} · placed {waited(q.minutesWaiting)} ago
                            {q.hasCustomerNote ? " · has a note" : ""}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* RIGHT: the chosen order in full */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {!detail ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-[var(--pos-text-faint)]">
                <p className="text-base font-semibold text-[var(--pos-text-muted)]">Scan the order slip or tap an order.</p>
                <p className="mt-1 max-w-md">
                  The printed slip shows the order name and GWY number at the top — scan it with the handheld scanner,
                  or type either one into the box above.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-center gap-2 text-2xl font-black tracking-wide">
                      <span>{detailTitle}</span>
                      {/* L-12 — repeated on the detail pane: the last screen
                          before "Start handover". */}
                      <PickupOriginBadge originLabel={detail.originLabel} isMarketplace={detail.isMarketplace} />
                    </h3>
                    <p className="mt-0.5 text-sm text-[var(--pos-text-muted)]">
                      <span className="font-semibold text-[var(--pos-text)]">{detail.customerLabel}</span> ·{" "}
                      <span className="font-mono">{detail.orderNumber}</span> · {detail.status} · placed{" "}
                      {new Date(detail.placedAtIso).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDetail(null);
                      setCancelOpen(false);
                      setCartOpen(false);
                      setErrors([]);
                      searchRef.current?.focus();
                    }}
                    className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm"
                  >
                    Deselect
                  </button>
                </div>

                <div className="mt-3 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-3">
                  {items && items.length > 0 ? (
                    <ul className="divide-y divide-[var(--pos-border)] text-sm">
                      {items.map((l, i) => {
                        const facts = [
                          l.brand ? `Brand: ${l.brand}` : null,
                          l.vendor ? `Vendor: ${l.vendor}` : null,
                          l.inventoryType ? `Type: ${l.inventoryType}` : null,
                          l.categoryLabel ? `Category: ${l.categoryLabel}` : null,
                        ].filter((x): x is string => x !== null);
                        return (
                          <li key={i} className="py-2">
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="font-semibold">
                                {l.quantity}× {l.productName}
                                {l.variantLabel ? <span className="font-normal text-[var(--pos-text-muted)]"> ({l.variantLabel})</span> : null}
                              </span>
                              <span className="shrink-0 font-mono font-semibold">{formatCents(l.lineTotalMinor)}</span>
                            </div>
                            {facts.length > 0 ? (
                              <p className="mt-0.5 text-xs text-[var(--pos-text-muted)]">{facts.join(" · ")}</p>
                            ) : null}
                            <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[var(--pos-text-muted)]">
                              {l.unitPriceMinor !== null ? <span>{formatCents(l.unitPriceMinor)} each</span> : null}
                              {l.regularUnitPriceMinor !== null ? (
                                <span className="line-through">was {formatCents(l.regularUnitPriceMinor)} each</span>
                              ) : null}
                              {l.dealDiscountMinor > 0 ? (
                                <span className="text-[var(--pos-ok)]">
                                  {l.dealLabel ? `${l.dealLabel}: ` : "Deal: "}−{formatCents(l.dealDiscountMinor)}
                                </span>
                              ) : null}
                              {l.loyaltyDiscountMinor > 0 ? (
                                <span className="text-[var(--pos-ok)]">Loyalty: −{formatCents(l.loyaltyDiscountMinor)}</span>
                              ) : null}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    // An older server build sends only `lines`.
                    <ul className="space-y-1.5 text-sm">
                      {detail.lines.map((l, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3">
                          <span>
                            {l.quantity}x {l.productName}
                            {l.variantLabel ? ` (${l.variantLabel})` : ""}
                          </span>
                          <span className="shrink-0 font-mono">{formatCents(l.priceMinor * l.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3 space-y-0.5 border-t border-[var(--pos-border)] pt-2 text-sm">
                    {typeof detail.regularTotalMinor === "number" &&
                    (detail.dealDiscountMinor ?? 0) + (detail.loyaltyDiscountMinor ?? 0) > 0 ? (
                      <>
                        <div className="flex justify-between text-[var(--pos-text-muted)]">
                          <span>Regular price</span>
                          <span className="font-mono">{formatCents(detail.regularTotalMinor)}</span>
                        </div>
                        {(detail.dealDiscountMinor ?? 0) > 0 ? (
                          <div className="flex justify-between text-[var(--pos-ok)]">
                            <span>Deals &amp; sale prices</span>
                            <span className="font-mono">−{formatCents(detail.dealDiscountMinor ?? 0)}</span>
                          </div>
                        ) : null}
                        {(detail.loyaltyDiscountMinor ?? 0) > 0 ? (
                          <div className="flex justify-between text-[var(--pos-ok)]">
                            <span>{detail.loyaltyLabel ?? "Loyalty discount"}</span>
                            <span className="font-mono">−{formatCents(detail.loyaltyDiscountMinor ?? 0)}</span>
                          </div>
                        ) : null}
                      </>
                    ) : null}
                    <div className="flex justify-between text-[var(--pos-text-muted)]">
                      <span>Subtotal{detail.pricesExcludeTax ? " (before tax)" : " (tax included)"}</span>
                      <span className="font-mono">{formatCents(detail.subtotalMinor)}</span>
                    </div>
                    {detail.taxLines && detail.taxLines.length > 0 ? (
                      detail.taxLines.map((t, i) => (
                        <div key={i} className="flex justify-between text-[var(--pos-text-muted)]">
                          <span>{t.label}</span>
                          <span className="font-mono">{formatCents(t.amountMinor)}</span>
                        </div>
                      ))
                    ) : (
                      <div className="flex justify-between text-[var(--pos-text-muted)]">
                        <span>Tax</span>
                        <span className="font-mono">{formatCents(detail.taxMinor)}</span>
                      </div>
                    )}
                    {(detail.savingsMinor ?? 0) > 0 ? (
                      <div className="flex justify-between text-[var(--pos-ok)]">
                        <span>Customer saved</span>
                        <span className="font-mono">{formatCents(detail.savingsMinor ?? 0)}</span>
                      </div>
                    ) : null}
                    <div className="mt-1 flex justify-between text-lg font-bold">
                      <span>Total due</span>
                      <span className="font-mono">{formatCents(detail.totalMinor)}</span>
                    </div>
                    {detail.pricesExcludeTax ? (
                      <p className="text-xs text-[var(--pos-text-faint)]">
                        Leafly prices are shown before tax, and the taxes are Leafly&rsquo;s own figures.
                      </p>
                    ) : null}
                  </div>
                </div>

                {detail.customerNote ? (
                  <p className="mt-3 rounded-lg bg-[var(--pos-info-soft)] px-3 py-2 text-sm text-[var(--pos-info)]">
                    Customer note: {detail.customerNote}
                  </p>
                ) : null}

                {/* SLICE L-37 — where the order is, and the next step. Picked
                    up is never a button: it happens when the sale completes. */}
                <div className="mt-3 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] p-3">
                  <ol className="grid grid-cols-4 gap-2" aria-label="Order progress">
                    {pickupSteps(detail.status).map((st) => (
                      <li
                        key={st.key}
                        className={`rounded-lg border px-2 py-2 text-center ${
                          st.state === "current"
                            ? "border-[var(--pos-accent-border)] bg-[var(--pos-accent-soft)]"
                            : st.state === "done"
                              ? "border-[var(--pos-border)] bg-[var(--pos-surface)]"
                              : "border-dashed border-[var(--pos-border-strong)] bg-transparent"
                        }`}
                      >
                        <span className="block text-sm font-semibold">
                          {st.state === "done" || st.state === "current" ? "✓ " : ""}
                          {st.label}
                        </span>
                        <span className="block text-[0.7rem] text-[var(--pos-text-muted)]">{st.hint}</span>
                      </li>
                    ))}
                  </ol>
                  {(() => {
                    const step = nextRegisterStep(detail.status);
                    return (
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => void advanceOrder("acknowledged")}
                          disabled={busy || cancelOpen || offlineMode || step !== "acknowledged"}
                          className={`pos-tile rounded-xl py-3 text-base font-semibold disabled:opacity-40 ${
                            step === "acknowledged"
                              ? "bg-[var(--pos-info-solid)] text-white"
                              : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface)]"
                          }`}
                        >
                          {busy && step === "acknowledged" ? "Working…" : registerAdvanceLabel("acknowledged")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void advanceOrder("ready")}
                          disabled={busy || cancelOpen || offlineMode || step === null}
                          className={`pos-tile rounded-xl py-3 text-base font-semibold disabled:opacity-40 ${
                            step === "ready"
                              ? "bg-[var(--pos-info-solid)] text-white"
                              : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface)]"
                          }`}
                        >
                          {busy && step === "ready" ? "Working…" : registerAdvanceLabel("ready")}
                        </button>
                      </div>
                    );
                  })()}
                  <p className="mt-1 text-xs text-[var(--pos-text-faint)]">
                    {detail.isMarketplace
                      ? `Each step is sent to ${detail.originLabel ?? "the marketplace"} too, which updates the customer. `
                      : ""}
                    Picked up is marked automatically the moment the register sale for this order completes.
                  </p>
                </div>

                {/* SLICE L-48 — Change items (Leafly "Update Order's Cart").
                    Leafly orders only: a website order is changed by loading
                    it into a sale. The server decides whether the order can
                    be changed and says why not; this only opens the editor. */}
                {detail.isMarketplace ? (
                  cartOpen ? (
                    <RegisterCartEditor
                      key={detail.orderId}
                      orderId={detail.orderId}
                      headers={headers}
                      employeeName={employee.fullName}
                      onClose={() => setCartOpen(false)}
                      onUpdated={(message) => {
                        setCartOpen(false);
                        setErrors([]);
                        setNotice(message);
                        const orderId = detail.orderId;
                        // Re-read the order and the queue: our copy was rebuilt
                        // from Leafly's answer, so the lines and total changed.
                        void Promise.all([
                          posFetch("/api/pos/pickup", { method: "POST", headers, body: JSON.stringify({ orderId }) })
                            .then((r) => (r.ok ? r.json() : null))
                            .catch(() => null) as Promise<{ order?: PickupDetail } | null>,
                          loadQueue(),
                        ]).then(([fresh, next]) => {
                          if (fresh?.order) setDetail(fresh.order);
                          onCancelled(next ? next.length : null);
                        });
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(true);
                        setCancelOpen(false);
                        setErrors([]);
                        setNotice(null);
                      }}
                      disabled={busy || cancelOpen || offlineMode}
                      className="mt-3 pos-tile w-full rounded-xl border border-[var(--pos-info-border)] bg-[var(--pos-info-soft)] py-2.5 text-sm font-semibold text-[var(--pos-info)] disabled:opacity-40"
                    >
                      ✏️ Change items (swap, add, remove, quantity)…
                    </button>
                  )
                ) : null}

                {/* SLICE 17 — ONE DOOR. Completion only through the register
                    sale and its REAL ID gate (id-scan-core). */}
                <div className="mt-3 rounded-xl border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] p-3">
                  <p className="text-sm text-[var(--pos-warn)]">
                    <strong>Scan {detail.customerLabel}&rsquo;s ID next.</strong> Starting the handover opens this order
                    as a register sale, and the register will not take payment until the ID is verified — age
                    verification happens at handover, not at checkout (WAC 314-55-150).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void loadIntoSale()}
                  disabled={busy || cancelOpen || cartOpen}
                  className="mt-3 pos-tile w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-semibold text-[var(--pos-accent-ink)] disabled:opacity-40"
                >
                  {busy && !cancelOpen ? "Opening…" : `Start handover — scan ID · ${formatCents(detail.totalMinor)}`}
                </button>
                <p className="mt-1 text-center text-xs text-[var(--pos-text-faint)]">
                  Items reprice at today&rsquo;s menu prices. The online order stays open until this sale completes,
                  so nothing is lost if the customer walks away.
                </p>
                {offlineMode ? (
                  <p data-testid="pos-pickup-offline-note" className="mt-2 rounded-lg border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] px-3 py-2 text-xs font-semibold text-[var(--pos-warn)]">
                    Offline copy. The sale is checked again when the internet is back; if this order was cancelled
                    online meanwhile, the manager is told. Cancel, confirm and change items need the internet.
                  </p>
                ) : null}

                {/* SLICE L-36 — cancel from the register */}
                {!cancelOpen ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelOpen(true);
                      setCartOpen(false);
                      setErrors([]);
                    }}
                    disabled={busy || offlineMode}
                    className="mt-4 pos-tile w-full rounded-xl border border-[var(--pos-danger-border)] bg-[var(--pos-danger-soft)] py-2.5 text-sm font-semibold text-[var(--pos-danger)] disabled:opacity-40"
                  >
                    Cancel this order…
                  </button>
                ) : (
                  <div className="mt-4 rounded-xl border border-[var(--pos-danger-border)] bg-[var(--pos-danger-soft)] p-3">
                    <p className="text-sm font-semibold text-[var(--pos-danger)]">Cancel {detailTitle} for {detail.customerLabel}?</p>
                    <p className="mt-0.5 text-xs text-[var(--pos-danger)]">
                      {detail.isMarketplace
                        ? `This cancels it at ${detail.originLabel ?? "the marketplace"} too — the customer is notified by them. `
                        : ""}
                      It leaves the Orders board and shows as cancelled in Reports. A manager or lead PIN is required.
                      Put the bag&rsquo;s items back on the shelf.
                    </p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {REGISTER_CANCEL_REASONS.map((r) => (
                        <button
                          key={r.code}
                          type="button"
                          onClick={() => setCancelReason(r.code)}
                          className={`pos-tile rounded-lg border px-3 py-2 text-left text-sm ${
                            cancelReason === r.code
                              ? "border-[var(--pos-danger-solid)] bg-[var(--pos-surface)] font-semibold"
                              : "border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)]"
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={6}
                        value={cancelPin}
                        onChange={(e) => setCancelPin(e.target.value.replace(/\D/g, ""))}
                        placeholder="Manager PIN"
                        aria-label="Manager PIN"
                        className="w-40 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 text-base"
                      />
                      <button
                        type="button"
                        onClick={() => void cancelOrder()}
                        disabled={busy || !cancelReason || cancelPin.length < 4}
                        className="pos-tile rounded-lg bg-[var(--pos-danger-solid)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                      >
                        {busy ? "Cancelling…" : "Cancel order"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCancelOpen(false);
                          setCancelPin("");
                          setCancelReason("");
                        }}
                        disabled={busy}
                        className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-4 py-2 text-sm disabled:opacity-40"
                      >
                        Keep order
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B22 — Day report modal: manager PIN → X/Z slip printed on the Star
// ---------------------------------------------------------------------------

/**
 * X/Z day report for THIS register. MANAGER-GATED: the slip reveals gross
 * cash + opening float − drops (the expected drawer figure the blind close
 * hides), so /api/pos/day-report requires a manager/lead PIN — same role
 * gate as /api/pos/approve. The server returns DATA; the slip is built
 * here (576px, same family as receipts) and printed with the drawer kick
 * OFF — a report never pops the drawer. ONLINE-ONLY (PIN verification).
 */
function DayReportModal({
  creds,
  receiptConfig,
  unsentCount,
  approveOffline,
  onClose,
}: {
  creds: DeviceCreds;
  receiptConfig: ReturnType<typeof normalizePosReceiptConfig> | null;
  /** D170 O6 — events still waiting in this iPad's queue. */
  unsentCount: number;
  /** D170 O6 — a manager/lead PIN checked on this iPad (queued as offline_auth). */
  approveOffline: (
    pin: string,
    reason: OfflineReason,
  ) => Promise<{ ok: true; approver: { id: string; fullName: string } } | { ok: false; error: string }>;
  onClose: () => void;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // D170 O6 — with no server (offline, a throw, or a 5xx) a manager or
  // lead PIN checked on this iPad prints a PROVISIONAL X from this
  // register's own day tally, through the server's own summarizer. No
  // drawer cash, no refunds, no other registers; the slip says so.
  const runOffline = async (reason: OfflineReason) => {
    const ok = await approveOffline(pin, reason);
    if (!ok.ok) {
      setError(ok.error);
      setPin("");
      return;
    }
    const day = pacificDayKey(new Date());
    const tally = parseDayTally(posStorageGet(LS_DAY_TALLY));
    const html = buildDayReportSlipHtml({
      kind: "X",
      registerLabel: creds.name,
      businessDay: day,
      printedAtIso: new Date().toISOString(),
      requestedByName: ok.approver.fullName,
      summary: provisionalDaySummary(tally, day, creds.registerId ?? "", unsentCount),
      drawer: null,
      refunds: null,
      headerText: receiptConfig?.headerText ?? null,
      addressLines: receiptConfig ? receiptAddressLines(receiptConfig) : [],
      provisional: true,
    });
    const printNote = await printSlip(html, false, "reprint");
    if (printNote) {
      setError(printNote);
      return;
    }
    onClose();
  };

  const run = async () => {
    if (pin.length < 4 || busy) return;
    setBusy(true);
    setError(null);
    if (!navigator.onLine) {
      try {
        await runOffline("offline");
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const res = await posFetch("/api/pos/day-report", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pos-device-id": creds.deviceId,
          "x-pos-device-key": creds.deviceKey,
        },
        body: JSON.stringify({ pin }),
      });
      if (res.status >= 500) {
        await runOffline("server_error");
        return;
      }
      const body = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            kind?: "X" | "Z";
            businessDay?: string;
            requestedByName?: string;
            summary?: DaySummary;
            drawer?: DrawerDaySummary | null;
            refunds?: RefundSummary | null;
            error?: string;
          }
        | null;
      if (!res.ok || !body?.ok || !body.summary || !body.kind || !body.businessDay) {
        setError(body?.error ?? "Day report failed — try again.");
        setPin("");
        return;
      }
      const html = buildDayReportSlipHtml({
        kind: body.kind,
        registerLabel: creds.name,
        businessDay: body.businessDay,
        printedAtIso: new Date().toISOString(),
        requestedByName: body.requestedByName ?? "Manager",
        summary: body.summary,
        drawer: body.drawer ?? null,
        refunds: body.refunds ?? null,
        headerText: receiptConfig?.headerText ?? null,
        addressLines: receiptConfig ? receiptAddressLines(receiptConfig) : [],
      });
      // A report NEVER pops the drawer. Awaited rather than fired and
      // forgotten, so a printer problem is shown in this modal instead of
      // being lost when it closes.
      const printNote = await printSlip(html, false, "reprint");
      if (printNote) {
        setError(printNote);
        return;
      }
      onClose();
    } catch {
      await runOffline("network");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="w-full max-w-md rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Day report (X/Z)</h2>
          <button type="button" onClick={onClose} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm">
            Cancel
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--pos-text-muted)]">
          Prints this register&rsquo;s totals for today: sales, tax, medical exemptions, no-sales, drops,
          and reconciled over/short. X while a drawer is open, Z once the day is closed. Manager or lead
          PIN required — this slip reveals expected drawer cash.
        </p>

        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
          Manager / lead PIN
        </label>
        <input
          className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          maxLength={6}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />

        {error ? <p className="mt-3 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">{error}</p> : null}

        <button
          type="button"
          onClick={() => void run()}
          disabled={pin.length < 4 || busy}
          className="mt-5 pos-tile w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-semibold text-[var(--pos-accent-ink)] disabled:opacity-40"
        >
          {busy ? "Building report…" : "Print day report"}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B34 — Budtender leaderboard: today by SALES (no dollars — blind-count
// discipline), trailing week by GROSS. Whole store competes; no PIN needed.
// ---------------------------------------------------------------------------

type LeaderboardEntry = {
  rank: number;
  name: string;
  saleCount: number;
  itemCount: number;
  grossMinor?: number;
};

function LeaderboardModal({ creds, onClose }: { creds: DeviceCreds; onClose: () => void }) {
  const [tab, setTab] = useState<"today" | "week">("today");
  const [boards, setBoards] = useState<{ today: LeaderboardEntry[]; week: LeaderboardEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await posFetch("/api/pos/leaderboard", {
          headers: { "x-pos-device-id": creds.deviceId, "x-pos-device-key": creds.deviceKey },
        });
        const body = (await res.json().catch(() => null)) as
          | { ok?: boolean; today?: LeaderboardEntry[]; week?: LeaderboardEntry[]; error?: string }
          | null;
        if (cancelled) return;
        if (!res.ok || !body?.ok || !body.today || !body.week) {
          setError(body?.error ?? "Leaderboard failed — try again.");
          return;
        }
        setBoards({ today: body.today, week: body.week });
      } catch {
        if (!cancelled) setError("Could not reach the server — try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [creds]);

  const entries = boards ? (tab === "today" ? boards.today : boards.week) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Leaderboard 🏆</h2>
          <button type="button" onClick={onClose} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm">
            Close
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setTab("today")}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === "today" ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"}`}
          >
            Today — by sales
          </button>
          <button
            type="button"
            onClick={() => setTab("week")}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === "week" ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"}`}
          >
            This week — by dollars
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--pos-text-faint)]">
          {tab === "today"
            ? "Ranked by completed sales across every register today. Dollar totals stay off the same-day board so drawer counts stay blind."
            : "Ranked by gross sales across the trailing 7 days — every register counts."}
        </p>

        {error ? <p className="mt-4 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">{error}</p> : null}
        {!boards && !error ? <p className="mt-4 text-sm text-[var(--pos-text-muted)]">Loading the standings…</p> : null}
        {boards && entries.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--pos-text-muted)]">
            No completed sales {tab === "today" ? "yet today" : "this week"} — the board starts with the first sale.
          </p>
        ) : null}

        {entries.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {entries.slice(0, 10).map((e) => (
              <li
                key={`${e.rank}-${e.name}`}
                className={`flex items-center justify-between rounded-xl px-4 py-3 ${
                  e.rank === 1 ? "border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)]" : "border border-[var(--pos-border)] bg-[var(--pos-surface-2)]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="w-8 text-lg font-bold text-[var(--pos-text-muted)]">
                    {medalFor(e.rank) || `#${e.rank}`}
                  </span>
                  <span className="text-base font-semibold">{e.name}</span>
                </span>
                <span className="text-right text-sm text-[var(--pos-text)]">
                  {tab === "week" && typeof e.grossMinor === "number" ? (
                    <span className="block text-base font-bold text-[var(--pos-accent)]">{formatCents(e.grossMinor)}</span>
                  ) : null}
                  {e.saleCount} sale{e.saleCount === 1 ? "" : "s"} · {e.itemCount} item{e.itemCount === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SLICE 11 — Receipt printer setup: pick THIS iPad's counter printer
// ---------------------------------------------------------------------------

/**
 * The screen SLICE 10 was missing.
 *
 * SLICE 10 built the whole native printing path but nothing ever chose a
 * printer, so `getPairedPrinterIdentifier()` was always null and every receipt
 * silently fell back to opening Star's PassPRNT app. This is the screen that
 * sets the pairing.
 *
 * WHY IT LIVES ON THE IPAD AND NOT THE ADMIN EQUIPMENT PAGE
 * Bluetooth discovery is physically local to the radio doing the scanning. The
 * equipment page runs in a browser on the owner's laptop, which cannot see - let
 * alone pair - a printer sitting on the shop counter. So the equipment page
 * REPORTS the counter printer and points here; the pairing itself is done on the
 * iPad that will print. The equipment hub stays the system of record.
 *
 * THE HAZARD THIS SCREEN GUARDS
 * Greenway can run more than one till on one counter, and those printers are in
 * Bluetooth range of each other. Pairing to the neighbouring printer means
 * popping the WRONG cash drawer - a cash-control incident, not a nuisance. So
 * the list ranks the registered printer first, says out loud when nothing
 * matches the equipment record, and offers a test print that is clearly not a
 * sale.
 *
 * All the wording and ranking logic is in printer-pairing-core.ts (PURE, fully
 * self-tested). This component only does I/O: scan, save, print, forget.
 */
function PrinterSetupModal({
  deviceLabel,
  onClose,
  onBanner,
}: {
  deviceLabel: string;
  onClose: () => void;
  onBanner: (msg: string) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<DiscoveredPrinter[] | null>(null);
  const [paired, setPaired] = useState<StarPairing | null>(() => getPairedPrinter());
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The native plugin is the only thing that can scan. On a laptop browser this
  // is false and the screen says so plainly instead of spinning forever.
  const nativeAvailable = useMemo(() => detectPrintEnvironment().nativePluginAvailable, []);

  const state = pairingScreenState({ nativeAvailable, searching, results, paired });

  const runSearch = useCallback(async () => {
    setSearching(true);
    setWarning(null);
    // Discovery takes seconds and is never on the sale path, so it is safe to
    // block this screen - but NOT the register behind it.
    const found = await discoverPrinters(STAR_DISCOVERY_SECONDS);
    setResults(found);
    setSearching(false);
  }, []);

  const pick = useCallback((p: DiscoveredPrinter) => {
    const choice = choosePrinter(p);
    if (!choice.ok) {
      setWarning(choice.reason);
      return;
    }
    // Persist BEFORE reporting success: if the write is refused there is no
    // pairing, and saying "paired" would be a lie the cashier finds out about
    // mid-sale.
    const saved = setPairedPrinterIdentifier(choice.pairing.identifier, choice.pairing.model);
    if (!saved) {
      setWarning("That printer could not be saved on this iPad. Try again.");
      return;
    }
    setPaired(getPairedPrinter());
    setResults(null);
    setWarning(choice.warning);
  }, []);

  const testPrint = useCallback(async () => {
    if (!paired) return;
    setBusy(true);
    const html = buildTestSlipHtml({
      printedAt: new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" }),
      deviceLabel,
      printerLabel: paired.model ?? paired.identifier,
    });
    // openDrawer FALSE: a test must never move cash or pop a drawer.
    const msg = await printSlip(html, false, "test");
    setBusy(false);
    onBanner(msg ?? "Test slip sent to the printer.");
  }, [paired, deviceLabel, onBanner]);

  const forget = useCallback(() => {
    forgetPairedPrinter();
    setPaired(null);
    setResults(null);
    setWarning(null);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Receipt printer 🖨</h2>
          <button
            type="button"
            onClick={onClose}
            className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm"
          >
            Close
          </button>
        </div>

        <p className="mt-1 text-xs text-[var(--pos-text-faint)]">
          This choice applies to <strong>{deviceLabel}</strong> only. Each till keeps its own
          printer so no register can pop another register&apos;s cash drawer.
        </p>

        <h3 className="mt-4 text-base font-semibold">{state.headline}</h3>
        <p className="mt-1 text-sm text-[var(--pos-text-muted)]">{state.body}</p>

        {warning ? (
          <p className="mt-3 rounded-lg border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] px-3 py-2 text-sm text-[var(--pos-text)]">
            {warning}
          </p>
        ) : null}

        {state.kind === "results" ? (
          <>
            <p className="mt-3 text-xs text-[var(--pos-text-faint)]">{describeAmbiguity(state.printers)}</p>
            <ul className="mt-3 space-y-2">
              {state.printers.map((p) => (
                <li key={`${p.interfaceType}:${p.identifier}`}>
                  <button
                    type="button"
                    onClick={() => pick(p)}
                    className={`block w-full rounded-xl px-4 py-3 text-left ${
                      p.isRegistered
                        ? "border border-[var(--pos-accent)] bg-[var(--pos-surface-2)]"
                        : "border border-[var(--pos-border)] bg-[var(--pos-surface-2)]"
                    }`}
                  >
                    <span className="block text-base font-semibold">
                      {p.model.trim() === "" ? p.identifier : p.model}
                      {p.isRegistered ? " ✓" : ""}
                    </span>
                    <span className="block text-xs text-[var(--pos-text-faint)]">{p.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {state.kind === "paired" && paired ? (
          <div className="mt-3 rounded-xl border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-4 py-3">
            <div className="text-base font-semibold">{paired.model ?? paired.identifier}</div>
            <div className="text-xs text-[var(--pos-text-faint)]">
              {describePairing(paired)}
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          {nativeAvailable ? (
            <button
              type="button"
              onClick={() => void runSearch()}
              disabled={searching || busy}
              className="pos-tile rounded-xl bg-[var(--pos-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--pos-accent-ink)] disabled:opacity-40"
            >
              {searching ? "Searching…" : paired ? "Search again" : "Search for printers"}
            </button>
          ) : null}
          {paired ? (
            <>
              <button
                type="button"
                onClick={() => void testPrint()}
                disabled={busy || searching}
                className="pos-tile rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-4 py-2.5 text-sm font-semibold disabled:opacity-40"
              >
                {busy ? "Printing…" : "Test print"}
              </button>
              <button
                type="button"
                onClick={forget}
                disabled={busy || searching}
                className="pos-tile rounded-xl border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-4 py-2.5 text-sm font-semibold text-[var(--pos-danger)] disabled:opacity-40"
              >
                Forget this printer
              </button>
            </>
          ) : null}
        </div>

        <p className="mt-4 text-xs text-[var(--pos-text-faint)]">
          A sale is never blocked by the printer. If printing fails the sale still completes and
          the receipt can be reprinted from MORE ▸ Reprint last receipt.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B21 — Till modal: count-in / cash drop / BLIND close, done at the register
// ---------------------------------------------------------------------------

/**
 * The cashier's hands-on drawer work (owner's direction: this belongs on the
 * iPad, not the back office). Every action is PIN-attributed and lands on
 * /api/pos/till (device-authenticated). ONLINE-ONLY: a PIN cannot be
 * verified offline, and cash custody must be durable the moment cash moves.
 *
 * Blind discipline: the CLOSE screen shows the cashier their own running
 * count (they need it to count accurately) but the server NEVER returns
 * expected cash or variance — the manager reveals over/short at reconcile.
 *
 * Owner D121 (supersedes D2/D86/D90 at the till): CLOSE is ONE person and
 * ONE screen: count the bills, enter tips, enter your own PIN, done. The
 * register is then free for the next cashier. The second count is done in
 * the back office on the office computer (owner D122), not here.
 */
function TillModal({
  creds,
  mode,
  employeeName,
  standardFloatMinor,
  drawerSessionId,
  atmDrop,
  swapApprovalRequired: swapApprovalFromBundle,
  queueOffline,
  onClose,
  onDone,
}: {
  creds: DeviceCreds;
  mode: "open" | "drop" | "close" | "swap";
  /** D241: the owner's swap dual-approval switch from the bundle (true when absent). */
  swapApprovalRequired: boolean;
  /** D198: the owner's ATM-drop settings from the bundle (defaults when absent). */
  atmDrop: AtmDropSettings;
  employeeName: string;
  /** Fix Phase 6 (G-62, owner D85): the register's standard float; null = unknown. */
  standardFloatMinor: number | null;
  /** D170 O1: the drawer this register has open (offline drop/swap/close/pop name it). */
  drawerSessionId: string | null;
  /** D170 O1: queue an offline till_action (PINs already checked on this iPad); returns the event id or null. */
  queueOffline: (payload: PosTillPayload, actorEmployeeId: string) => string | null;
  onClose: () => void;
  /** actorEmployeeId: whose PIN did it (the server says), for the clock-out guard (G-61). */
  onDone: (
    mode: "open" | "drop" | "close" | "swap",
    drawer: DrawerInfo,
    message: string,
    actorEmployeeId: string | null,
    /** Owner D152: the server's close details for the drawer close slip (close only; may be absent). */
    closeSlip?: unknown,
  ) => void;
}) {
  const [denoms, setDenoms] = useState<DenomCounts>({ ...EMPTY_DENOMS });
  // D217 (owner: "it should be more clear about how it wants that removed ... enter the quantities
  // of the bills taken"): a SAFE drop is a COUNT of each bill; the amount is added up, never typed.
  const [dropBills, setDropBills] = useState<Partial<Record<DropBillKey, string>>>({});
  const [dropWindow, setDropWindow] = useState<"afternoon" | "night" | "other">("afternoon");
  // D198 (owner: "i want the number of 20s taken from the till to be entered on the register"):
  // a drop goes to the safe (amount) or into the ATM (a COUNT of $20 bills; the amount is derived).
  const [dropDest, setDropDest] = useState<"safe" | "atm">("safe");
  const [twenties, setTwenties] = useState("");
  const [witnessPin, setWitnessPin] = useState("");
  const [notes, setNotes] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Tips at close (mode "close" only). The tip jar is the cashier's OWN
  // money, counted separately and openly — it must never sit in the drawer
  // count or it would show as a false overage at reconcile.
  const [tips, setTips] = useState("");
  // Owner D125 (2026-11-02): a $0.00 close must be confirmed. On 2026-11-01
  // SR2 was closed at $0.00 by mistake with $2,678.10 still in it.
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  // D204a: "look again" before a close is saved. Empty coin / $1 groups are
  // checked here; a count far below expected is checked by the server, which
  // answers only "count again" (never the figure). Both need "I counted again".
  const [recountConfirmed, setRecountConfirmed] = useState(false);
  const [serverRecheck, setServerRecheck] = useState<string | null>(null);
  // Owner D130/D131 (2026-11-02): "I need the drawer to pop for the first
  // blind count." The cashier working the drawer opens it with their PIN;
  // the server checks and audits it first. A second open needs a reason.
  const [popBusy, setPopBusy] = useState(false);
  const [popped, setPopped] = useState(0);
  const [popNote, setPopNote] = useState<string | null>(null);
  const [popNeedsReason, setPopNeedsReason] = useState(false);
  const [popReason, setPopReason] = useState("");
  // Fix Phase 6 (G-64, owner D89 / Q-E-10): "The tip jar is pooled for the
  // morning crew, and pooled for the night crew. At shift change the tips are
  // counted and evenly distributed to the two employees." The cashier types
  // the crew pool and how many share it; the server records their share.
  const [tipMode, setTipMode] = useState<"pool" | "own">("pool");
  const [tipPeople, setTipPeople] = useState(String(DEFAULT_TIP_POOL_PEOPLE));
  // Safe swap (mode "swap" only): a manager/lead approves with their PIN.
  const [approverPin, setApproverPin] = useState("");
  // D241: the owner can turn swap approval off. The server has the last word:
  // if it says approval is needed (the setting changed since this register's
  // last menu download), the PIN box comes back.
  const [approvalForced, setApprovalForced] = useState(false);
  const swapNeedsApprover = swapApprovalFromBundle || approvalForced;
  // Fix Phase 2.7b (F-01-8, owner D3): the bills both ways. Big bills from
  // this till to the master till, and the change that comes back. The swap
  // amount IS the big bills' total, and the change must equal it.
  const [swapIn, setSwapIn] = useState<DenomCounts>({ ...EMPTY_DENOMS });
  const [swapOut, setSwapOut] = useState<DenomCounts>({ ...EMPTY_DENOMS });

  const countedMinor = denomTotalMinor(denoms);
  const swapInMinor = denomTotalMinor(swapIn);
  const swapOutMinor = denomTotalMinor(swapOut);
  const atmParse = mode === "drop" && dropDest === "atm" ? parseTwentiesInput(twenties, atmDrop.maxTwentiesPerDrop) : null;
  const atmWitness = mode === "drop" && dropDest === "atm" ? atmWitnessCheck(atmDrop.witness, witnessPin.length >= 4) : null;
  const billsEntered = Object.values(dropBills).some((v) => (v ?? "").trim() !== "");
  const billsParse = mode === "drop" && !atmParse ? parseDropBills(dropBills) : null;
  const amountMinor =
    mode === "swap"
      ? swapInMinor > 0
        ? swapInMinor
        : null
      : atmParse
        ? atmParse.ok
          ? atmParse.amountMinor
          : null
        : billsParse && billsParse.ok
          ? billsParse.amountMinor
          : null;
  const tipsMinor = tipsToMinor(tips); // blank/"0" → 0; garbage → null (blocks)
  const tipPeopleN = Number(tipPeople);
  const poolSplit = tipMode === "pool" && tips.trim() && tipsMinor !== null ? splitTipPool(tipsMinor, tipPeopleN) : null;
  // Fix 6F (owner message 9: "I just want to make sure the cashier is
  // accountable for their tips too. We are a cash only business, so pooled
  // tips won't show up in the system until they are reported.") — the tips
  // box is REQUIRED on the iPad close: blank blocks, a typed "0" is a real
  // counted-zero jar. Every close now records the cashier's share.
  const tipsBlank = tips.trim() === "";
  const tipsValid = !tipsBlank && tipsMinor !== null && (tipMode === "own" || (poolSplit !== null && poolSplit.ok));
  // Fix Phase 6 (G-62, owner D85 "Warn please"): count-in vs the standard float.
  const floatWarn = mode === "open" && countedMinor > 0 ? floatCheck(countedMinor, standardFloatMinor) : null;

  const groupWarnings = mode === "close" ? emptyGroupWarnings(denoms) : [];
  // D216 (owner: "it did not tell her that there were no nickels entered into
  // the box"): name every EMPTY box a drawer normally holds, at count-in and
  // at close. At count-in it also gives the standard number for the box and
  // says when the short total is exactly that box. The close stays blind.
  const gapHelp = mode === "open" || mode === "close" ? countGapHelp(denoms, mode, standardFloatMinor) : null;
  const coinKeys = ["pennies", "nickels", "dimes", "quarters", "half_dollars", "dollar_coins"];
  const gapLines =
    gapHelp === null
      ? []
      : gapHelp.blanks
          .map((k, i) => ({ k, text: gapHelp.lines[i] }))
          // the D204a group sentence already covers "no coins at all" / "no $1s"
          .filter(({ k }) => !(groupWarnings.some((w) => w.key === "coins") && coinKeys.includes(k)) && !(groupWarnings.some((w) => w.key === "ones") && k === "ones"));
  const openNeedsRecount = mode === "open" && gapHelp !== null && gapHelp.needsConfirm;
  const needsRecount = (mode === "close" && (groupWarnings.length > 0 || gapLines.length > 0 || serverRecheck !== null)) || openNeedsRecount;

  const ready =
    pin.length >= 4 &&
    (!needsRecount || recountConfirmed) &&
    (mode === "open"
      ? countedMinor > 0
      : mode === "drop"
        ? // Owner master PIN: a missing witness is judged by the server (the owner's PIN alone passes).
          amountMinor !== null && (atmWitness === null || atmWitness.allowed || witnessPin === "")
        : mode === "swap"
          ? amountMinor !== null && swapOutMinor === swapInMinor && (!swapNeedsApprover || approverPin.length >= 4 || approverPin === "")
          : tipsValid && (countedMinor > 0 || confirmEmpty));

  const TITLES = {
    open: "Count in drawer",
    drop: dropDest === "atm" ? `Cash drop into the ATM${atmDrop.terminalId ? ` (${atmDrop.terminalId})` : ""}` : "Cash drop to safe",
    close: "Close drawer — blind count",
    swap: "Change swap with the safe",
  } as const;

  // Owner D130: server first (PIN = the cashier working this drawer, audited),
  // then the kick. The count stays blind: the server never sends a figure.
  const popForCount = async () => {
    if (popBusy || busy || pin.length < 4) return;
    if (!navigator.onLine) {
      setPopBusy(true);
      setError(null);
      setPopNote(null);
      try {
        await offlinePop("offline");
      } finally {
        setPopBusy(false);
      }
      return;
    }
    setPopBusy(true);
    setError(null);
    setPopNote(null);
    try {
      let res: Response;
      try {
        res = await posFetch("/api/pos/till", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pos-device-id": creds.deviceId,
          "x-pos-device-key": creds.deviceKey,
        },
        body: JSON.stringify({ action: "pop", pin, ...(popReason.trim() ? { reason: popReason.trim() } : {}) }),
        });
      } catch {
        // D170 O1 — server unreachable: check the PIN on this iPad.
        await offlinePop(navigator.onLine ? "network" : "offline");
        return;
      }
      if (res.status >= 500) {
        await offlinePop("server_error");
        return;
      }
      const resBody = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string; code?: string; popNumber?: number; repeat?: boolean; employeeName?: string }
        | null;
      if (!res.ok || !resBody?.ok) {
        if (resBody?.code === "reason_required") setPopNeedsReason(true);
        setError(resBody?.error ?? "The drawer could not be opened \u2014 try again.");
        return;
      }
      setPopped(resBody.popNumber ?? popped + 1);
      setPopNeedsReason(true); // any further open needs a reason (D131)
      setPopReason("");
      await kickForCount(resBody.employeeName ?? employeeName, resBody.repeat === true ? "Drawer opened again. The owner sees this, with your reason." : "Drawer open. Count the bills, then finish below.");
    } catch {
      setError("Could not reach the server \u2014 try again.");
    } finally {
      setPopBusy(false);
    }
  };

  // The kick itself (online or offline): the packaged app opens the drawer
  // without paper; anywhere else a short slip carries the kick (it is audited).
  const kickForCount = async (openedByName: string, okNote: string) => {
    const kick = await openCashDrawer(getPairedPrinterIdentifier());
    if (kick.ok) {
      setPopNote(okNote);
      return;
    }
    const html = buildNoSaleSlipHtml({
      registerLabel: creds.name,
      openedAtIso: new Date().toISOString(),
      reason: "Close drawer: opened for the blind count",
      openedByName,
      approvedByName: "Own drawer (owner rule D130)",
    });
    const msg = await printSlip(html, true, "no_sale");
    setPopNote(msg ? `${kick.message} ${msg}` : "Drawer open (a short slip printed). Count the bills, then finish below.");
  };

  // D170 O1 — offline PIN proof: the vault record, never the PIN.
  const proveOffline = async (
    typed: string,
    who: string,
    requireApprover = false,
  ): Promise<{ ok: true; pin: OfflineTillPin; name: string } | { ok: false; error: string }> => {
    const v = await verifyOfflinePin(typed, { requireApprover });
    if (!v.ok) return { ok: false, error: `Could not reach the server, and the offline ${who} PIN check said: ${v.message} Nothing was recorded.` };
    return { ok: true, pin: { employeeId: v.record.employeeId, armedAt: v.record.armedAt, keyId: v.vault.keyId }, name: v.record.fullName };
  };

  // D170 O1 — open-for-count with no server: the PIN is checked on this
  // iPad, the open is queued (re-judged at sync), then the drawer kicks.
  const offlinePop = async (reason: OfflineReason) => {
    if (!drawerSessionId) {
      setError("Offline \u2014 this iPad does not know which drawer is open, so it cannot open it for the count. Wait for the connection.");
      return;
    }
    const a = await proveOffline(pin, "cashier");
    if (!a.ok) {
      setError(a.error);
      return;
    }
    const popNumber = popped + 1;
    const payload: PosTillPayload = {
      action: "pop",
      drawerRef: drawerSessionId,
      reason,
      actor: a.pin,
      popNumber,
      ...(popReason.trim() ? { popReason: popReason.trim() } : {}),
    };
    const v = validateTillPayload(payload, a.pin.employeeId);
    if (!v.ok) {
      if (popNumber > 1) setPopNeedsReason(true);
      setError(v.errors.join(" "));
      return;
    }
    if (!queueOffline(payload, a.pin.employeeId)) {
      setError("This iPad could not save the drawer open \u2014 nothing was opened. Try again.");
      return;
    }
    setPopped(popNumber);
    setPopNeedsReason(true);
    setPopReason("");
    await kickForCount(a.name, offlineTillMessage("pop", ""));
  };

  // D170 O1 — count-in / drop / swap / close with no server. Same fields
  // and the same validator as /api/pos/till; every PIN is checked on this
  // iPad and re-judged by employee id at sync.
  const offlineSubmit = async (reason: OfflineReason) => {
    if (mode !== "open" && !drawerSessionId) {
      setError("Offline \u2014 this iPad does not know which drawer is open. Wait for the connection.");
      return;
    }
    const a = await proveOffline(pin, "cashier");
    if (!a.ok) {
      setError(a.error);
      setPin("");
      return;
    }
    let witness: OfflineTillPin | undefined;
    let approver: OfflineTillPin | undefined;
    if (mode === "drop" && witnessPin) {
      const w = await proveOffline(witnessPin, "witness");
      if (!w.ok) {
        setError(w.error);
        setWitnessPin("");
        return;
      }
      witness = w.pin;
    }
    if (mode === "swap" && swapNeedsApprover) {
      const m = await proveOffline(approverPin, "approver", true);
      if (!m.ok) {
        setError(m.error);
        setApproverPin("");
        return;
      }
      approver = m.pin;
    }
    const drawerRef = mode === "open" ? crypto.randomUUID() : (drawerSessionId as string);
    const payload: PosTillPayload =
      mode === "drop"
        ? {
            action: "drop",
            drawerRef,
            reason,
            actor: a.pin,
            amountMinor: amountMinor ?? 0,
            window: dropWindow,
            ...(witness ? { witness } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            ...(dropDest === "atm" && atmParse?.ok ? { destination: "atm" as const, twentiesCount: atmParse.twenties } : {}),
            ...(billsParse?.ok ? { bills: billsParse.bills } : {}),
          }
        : mode === "swap"
          ? { action: "swap", drawerRef, reason, actor: a.pin, ...(approver ? { approver } : { approvalOff: true as const }), amountMinor: amountMinor ?? 0, inDenoms: swapIn, outDenoms: swapOut, ...(notes.trim() ? { notes: notes.trim() } : {}) }
          : mode === "close"
            ? {
                action: "close",
                drawerRef,
                reason,
                actor: a.pin,
                denoms,
                ...(countedMinor === 0 && confirmEmpty ? { confirmEmpty: true as const } : {}),
                ...(recountConfirmed ? { recountConfirmed: true as const } : {}),
                ...(tips.trim() && tipsMinor !== null
                  ? tipMode === "pool"
                    ? { tipPool: { poolMinor: tipsMinor, people: tipPeopleN } }
                    : { tipsMinor }
                  : {}),
              }
            : { action: "open", drawerRef, reason, actor: a.pin, denoms, ...(openNeedsRecount && recountConfirmed ? { recountConfirmed: true as const } : {}) };
    const v = validateTillPayload(payload, a.pin.employeeId);
    if (!v.ok) {
      setError(v.errors.join(" "));
      return;
    }
    if (!queueOffline(payload, a.pin.employeeId)) {
      setError("This iPad could not save the drawer action \u2014 nothing was recorded. Try again.");
      return;
    }
    const words = formatCents(mode === "open" || mode === "close" ? countedMinor : (amountMinor ?? 0));
    if (mode === "open") {
      onDone(
        "open",
        { sessionId: drawerRef, openedAt: new Date().toISOString(), businessDay: pacificDayKey(new Date()) },
        offlineTillMessage("open", words) + (floatWarn && floatWarn.sentence ? ` WARNING: ${floatWarn.sentence}` : ""),
        a.pin.employeeId,
      );
    } else if (mode === "drop" && dropDest === "atm" && atmParse?.ok) {
      onDone("drop", null, atmDropSuccessMessage(atmParse.twenties, atmDrop.terminalId, true), null);
    } else {
      onDone(mode, null, offlineTillMessage(mode, words), null);
    }
  };

  // Owner D131: walking away from an opened drawer is a warning for the owner.
  const cancel = () => {
    if (mode === "close" && popped > 0) {
      const leave = window.confirm(
        "The drawer was opened for the count. If it is not closed within 15 minutes the owner is warned. Leave anyway?",
      );
      if (!leave) return;
    }
    onClose();
  };

  const submit = async () => {
    if (!ready || busy) return;
    if (!navigator.onLine) {
      setBusy(true);
      setError(null);
      try {
        await offlineSubmit("offline");
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body =
        mode === "drop"
          ? {
              action: "drop",
              pin,
              amountMinor,
              window: dropWindow,
              ...(witnessPin ? { witnessPin } : {}),
              ...(notes.trim() ? { notes: notes.trim() } : {}),
              ...(dropDest === "atm" && atmParse?.ok ? { destination: "atm", twentiesCount: atmParse.twenties } : {}),
              ...(billsParse?.ok ? { bills: billsParse.bills } : {}),
            }
          : mode === "swap"
            ? {
                action: "swap",
                pin,
                amountMinor,
                // Owner master PIN: an empty approver box is sent empty; only the owner's own PIN passes it.
                ...(swapNeedsApprover && approverPin ? { approverPin } : {}),
                inDenoms: swapIn,
                outDenoms: swapOut,
                ...(notes.trim() ? { notes: notes.trim() } : {}),
              }
          : mode === "close"
            ? {
                action: mode,
                pin,
                denoms,
                // Owner D125: the server refuses a $0.00 close without this.
                ...(countedMinor === 0 && confirmEmpty ? { confirmEmpty: true } : {}),
                // D204a: the closer counted again after the look-again prompt.
                ...(recountConfirmed ? { recountConfirmed: true } : {}),
                // Only send tips when the box was actually filled in: an
                // untouched field stays "not recorded" (NULL) while a typed
                // "0" is a real counted-zero jar.
                ...(tips.trim() && tipsMinor !== null
                  ? tipMode === "pool"
                    ? { tipPool: { poolMinor: tipsMinor, people: tipPeopleN } }
                    : { tipsMinor }
                  : {}),
              }
            : { action: mode, pin, denoms, ...(openNeedsRecount && recountConfirmed ? { recountConfirmed: true } : {}) };
      let res: Response;
      try {
        res = await posFetch("/api/pos/till", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-pos-device-id": creds.deviceId,
            "x-pos-device-key": creds.deviceKey,
          },
          body: JSON.stringify(body),
        });
      } catch {
        // D170 O1 — server unreachable: check the PINs on this iPad.
        await offlineSubmit(navigator.onLine ? "network" : "offline");
        return;
      }
      if (res.status >= 500) {
        await offlineSubmit("server_error");
        return;
      }
      const resBody = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            drawer?: NonNullable<DrawerInfo>;
            error?: string;
            employeeId?: string;
            floatWarning?: string | null;
            tipPool?: { shareMinor: number; sentence: string };
            /** Owner D152: who/which/when for the drawer close slip. Never money. */
            closeSlip?: unknown;
            /** D198: ATM drop confirmation + "no witness" flag. */
            message?: string;
            warning?: string;
            /** D204a: "recheck_count" = count again (blind, no figure). */
            code?: string;
          }
        | null;
      if (!res.ok || !resBody?.ok) {
        const msg = resBody?.error ?? "Till action failed — try again.";
        if (mode === "close" && resBody?.code === "recheck_count") {
          // D204a: blind "count again". The checkbox below appears.
          setServerRecheck(msg);
          setRecountConfirmed(false);
          setError(null);
          setPin("");
          return;
        }
        // D241: swap approval was turned back on; show the approver PIN box.
        if (mode === "swap" && !swapNeedsApprover && /approve the swap/i.test(msg)) setApprovalForced(true);
        setError(msg);
        setPin("");
        return;
      }
      if (mode === "open") {
        onDone(
          "open",
          resBody.drawer ?? null,
          `Drawer counted in at ${formatCents(countedMinor)} — ready to ring sales.` +
            (resBody.floatWarning ? ` WARNING: ${resBody.floatWarning}` : ""),
          resBody.employeeId ?? null,
        );
      } else if (mode === "drop") {
        if (dropDest === "atm" && atmParse?.ok) {
          onDone(
            "drop",
            null,
            (resBody.message ?? atmDropSuccessMessage(atmParse.twenties, atmDrop.terminalId)) +
              (resBody.warning ? ` ${resBody.warning}` : ""),
            null,
          );
        } else {
          onDone(
            "drop",
            null,
            `${formatCents(amountMinor ?? 0)} dropped to the safe (${dropWindow})` + (billsParse?.ok ? `: ${dropBillsWords(billsParse.bills)}.` : "."),
            null,
          );
        }
      } else if (mode === "swap") {
        onDone("swap", null, `${formatCents(amountMinor ?? 0)} change swap with the safe recorded.`, null);
      } else {
        // Owner D121: one person, done. The register is ready for the next
        // cashier right away; the second count happens in the office (D122).
        onDone(
          "close",
          null,
          (resBody.tipPool
            ? `Drawer closed. ${resBody.tipPool.sentence}`
            : tips.trim() && tipsMinor !== null
              ? `Drawer closed with ${formatCents(tipsMinor)} in tips.`
              : "Drawer closed.") +
            " The register is ready for the next cashier. Leave the printed drawer close slip with the till." +
            " The second count is done in the office." +
            " You are still clocked in: you can clock out now on the lock screen (owner rules D84, D132).",
          null,
          resBody.closeSlip ?? null,
        );
      }
    } catch {
      setError("Could not reach the server — try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] *:my-auto">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-6 text-[var(--pos-text)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{TITLES[mode]}</h2>
          <button type="button" onClick={cancel} className="pos-tile rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5 text-sm">
            Cancel
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--pos-text-muted)]">
          {mode === "open"
            ? `Count every bill and coin going into the drawer. The total is your starting float, recorded under ${employeeName}'s PIN.`
            : mode === "drop"
              ? `Cash pulled from the drawer into the safe. Recorded under ${employeeName}'s PIN; a second person can witness with theirs.`
              : mode === "swap"
                ? `Swap big bills for change with the safe — the same value goes each way, so the drawer total does not move. Recorded under ${employeeName}'s PIN and approved by a manager or lead with theirs.`
                : `Enter your PIN and tap Open drawer to count. Count the bills, enter your tips, then Close drawer. That's it: the register is then ready for the next cashier, and you can clock out. You will NOT see the expected amount (that protects you). The second count is done in the office.`}
        </p>

        {mode === "close" ? (
          <div className="mt-4 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">Step 1: your PIN, open the drawer</p>
            <p className="mt-1 text-xs text-[var(--pos-text-muted)]">
              Only the cashier working this drawer can open it here, with their own PIN. It opens once for the count; opening it again needs a reason and the owner sees it.
            </p>
            <input
              className="mt-2 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              aria-label="Your PIN"
              placeholder="PIN"
              value={pin}
              maxLength={6}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            {popNeedsReason ? (
              <input
                className="mt-2 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-3 py-2 text-sm"
                placeholder="Why open it again? (required)"
                value={popReason}
                maxLength={200}
                onChange={(e) => setPopReason(e.target.value)}
              />
            ) : null}
            <button
              type="button"
              onClick={() => void popForCount()}
              disabled={pin.length < 4 || popBusy || busy || (popNeedsReason && popReason.trim().length < 3)}
              className="mt-2 pos-tile w-full rounded-xl border border-[var(--pos-accent-border)] bg-[var(--pos-accent-soft)] py-2.5 text-sm font-semibold text-[var(--pos-accent)] disabled:opacity-40"
            >
              {popBusy ? "Opening\u2026" : popped > 0 ? "Open drawer again" : "Open drawer to count"}
            </button>
            {popNote ? <p className="mt-2 text-sm font-semibold">{popNote}</p> : null}
          </div>
        ) : null}

        {mode === "drop" ? (
          <>
            {atmDrop.enabled ? (
              <>
                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  Where is the cash going?
                </label>
                <div className="mt-1 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Drop destination">
                  {([
                    ["safe", "Safe"],
                    ["atm", `ATM${atmDrop.terminalId ? ` ${atmDrop.terminalId}` : ""}`],
                  ] as const).map(([d, label]) => (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={dropDest === d}
                      onClick={() => {
                        setDropDest(d);
                        setError(null);
                      }}
                      className={`pos-tile rounded-xl py-2.5 text-sm font-semibold ${
                        dropDest === d
                          ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]"
                          : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {dropDest === "atm" && atmDrop.enabled ? (
              <>
                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  How many $20 bills are you taking for the ATM?
                </label>
                <input
                  className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center text-2xl font-semibold"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="e.g. 80"
                  aria-label="Number of $20 bills"
                  value={twenties}
                  maxLength={4}
                  onChange={(e) => setTwenties(e.target.value.replace(/\D/g, "").slice(0, 4))}
                />
                <p className="mt-1 text-sm" aria-live="polite">
                  {twenties.trim() === "" ? (
                    <span className="text-[var(--pos-text-muted)]">Whole $20 bills only. Count them twice.</span>
                  ) : atmParse && atmParse.ok ? (
                    <span className="font-semibold">
                      {atmParse.twenties} x $20 = {formatCents(atmParse.amountMinor)}
                    </span>
                  ) : (
                    <span className="font-semibold text-[var(--pos-danger)]">{atmParse && !atmParse.ok ? atmParse.error : ""}</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-[var(--pos-text-muted)]">
                  Load these bills into the ATM right away. Every ATM drop is matched to the ATM&apos;s own cash-load report and the bank deposit.
                </p>
              </>
            ) : (
              <>
                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  How many of each bill are you taking to the safe?
                </label>
                <p className="mt-1 text-xs text-[var(--pos-text-muted)]" data-testid="pos-drop-how-to">
                  {DROP_HOW_TO}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2" data-testid="pos-drop-bills">
                  {DROP_BILL_FIELDS.map((f) => (
                    <label key={f.key} className="flex items-center gap-2 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-1.5">
                      <span className="w-12 text-sm font-semibold">{f.label}</span>
                      <span className="text-xs text-[var(--pos-text-muted)]">x</span>
                      <input
                        className="w-full bg-transparent text-right text-lg font-semibold outline-none"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="0"
                        data-keypad="off"
                        aria-label={`Number of ${f.label} bills`}
                        value={dropBills[f.key] ?? ""}
                        maxLength={4}
                        onChange={(e) => {
                          const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                          setDropBills((b) => ({ ...b, [f.key]: v }));
                          setError(null);
                        }}
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-sm" aria-live="polite" data-testid="pos-drop-bills-total">
                  {!billsEntered ? (
                    <span className="text-[var(--pos-text-muted)]">Count the bills twice. The register adds them up.</span>
                  ) : billsParse && billsParse.ok ? (
                    <span className="font-semibold">
                      Dropping {formatCents(billsParse.amountMinor)} ({dropBillsWords(billsParse.bills)})
                    </span>
                  ) : (
                    <span className="font-semibold text-[var(--pos-danger)]">{billsParse && !billsParse.ok ? billsParse.error : ""}</span>
                  )}
                </p>
              </>
            )}
            <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
              Drop window
            </label>
            <div className="mt-1 flex gap-2">
              {(["afternoon", "night", "other"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setDropWindow(w)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
                    dropWindow === w ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
            <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
              {dropDest === "atm" && atmDrop.enabled && atmDrop.witness === "required"
                ? "Witness PIN (required for an ATM drop, second person)"
                : dropDest === "atm" && atmDrop.enabled && atmDrop.witness === "recommended"
                  ? "Witness PIN (strongly recommended, second person)"
                  : "Witness PIN (optional, second person)"}
            </label>
            <input
              className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={witnessPin}
              maxLength={6}
              onChange={(e) => setWitnessPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            {atmWitness && atmWitness.message ? (
              <p className={`mt-1 text-xs font-semibold ${atmWitness.allowed ? "text-[var(--pos-warn)]" : "text-[var(--pos-danger)]"}`}>
                {atmWitness.message}
              </p>
            ) : null}
            <input
              className="mt-3 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-sm"
              placeholder="Notes (optional)…"
              value={notes}
              maxLength={500}
              onChange={(e) => setNotes(e.target.value)}
            />
          </>
        ) : mode === "swap" ? (
          <>
            {/* Fix Phase 2.7b (F-01-8, owner D3): the bills both ways. */}
            {([
              ["Big bills to the safe (from this till)", swapIn, setSwapIn, swapInMinor],
              ["Change back (from the master till)", swapOut, setSwapOut, swapOutMinor],
            ] as const).map(([title, value, setValue, total]) => (
              <div key={title} className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">{title}</p>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {DENOM_FIELDS.map(({ key, label }) => (
                    <label key={key} className="flex items-center justify-between gap-1 rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-2 py-1.5">
                      <span className="text-xs font-semibold text-[var(--pos-text)]">{label}</span>
                      <input
                        className="w-14 rounded-md border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-1.5 py-1 text-right text-sm"
                        inputMode="numeric"
                        data-keypad="off"
                        value={value[key] === 0 ? "" : String(value[key])}
                        placeholder="0"
                        onChange={(e) => {
                          const n = Math.max(0, Math.min(99_999, Math.floor(Number(e.target.value.replace(/\D/g, "")) || 0)));
                          setValue((d) => ({ ...d, [key]: n }));
                        }}
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-right text-sm font-bold">{formatCents(total)}</p>
              </div>
            ))}
            <p
              className={`mt-2 rounded-lg px-3 py-2 text-sm font-semibold ${
                swapInMinor > 0 && swapInMinor === swapOutMinor
                  ? "bg-[var(--pos-surface-2)] text-[var(--pos-text)]"
                  : "bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
              }`}
            >
              {swapInMinor === 0
                ? "Enter the big bills going to the safe, then the change coming back. The two must be the same value."
                : swapInMinor === swapOutMinor
                  ? `Both sides ${formatCents(swapInMinor)} \u2014 equal.`
                  : `Not equal yet: big bills ${formatCents(swapInMinor)}, change ${formatCents(swapOutMinor)} (${
                      swapOutMinor > swapInMinor ? "change is" : "change is short"
                    } ${formatCents(Math.abs(swapOutMinor - swapInMinor))}${swapOutMinor > swapInMinor ? " more" : ""}).`}
            </p>
            {swapNeedsApprover ? (
              <>
                <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  Manager or lead PIN (approval)
                </label>
                <input
                  className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={approverPin}
                  maxLength={6}
                  onChange={(e) => setApproverPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </>
            ) : (
              // D241: the owner turned swap approval off (Register Activity → Register switches).
              <p className="mt-4 rounded-lg bg-[var(--pos-surface-2)] px-3 py-2 text-sm text-[var(--pos-text-muted)]">
                No manager approval needed for swaps right now (owner setting). Your own PIN below records the swap.
              </p>
            )}
            <input
              className="mt-3 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-sm"
              placeholder="Notes (optional)…"
              value={notes}
              maxLength={500}
              onChange={(e) => setNotes(e.target.value)}
            />
          </>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {DENOM_FIELDS.map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-2">
                  <span className="text-sm font-semibold text-[var(--pos-text)]">{label}</span>
                  <input
                    className="w-20 rounded-md border border-[var(--pos-border-strong)] bg-[var(--pos-surface)] px-2 py-1.5 text-right text-sm"
                    inputMode="numeric"
                    data-keypad="off"
                    value={denoms[key] === 0 ? "" : String(denoms[key])}
                    placeholder="0"
                    onChange={(e) => {
                      const n = Math.max(0, Math.floor(Number(e.target.value.replace(/\D/g, "")) || 0));
                      setDenoms((d) => ({ ...d, [key]: n }));
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="mt-3 rounded-lg bg-[var(--pos-surface-2)] px-3 py-2 text-right text-base font-bold">
              Counted: {formatCents(countedMinor)}
            </p>
            {/* Fix Phase 6 (G-62, owner D85): warn, never block. */}
            {mode === "open" && standardFloatMinor ? (
              floatWarn && floatWarn.sentence ? (
                <p className="mt-2 rounded-lg bg-[var(--pos-warn-soft)] px-3 py-2 text-sm text-[var(--pos-warn)]">{floatWarn.sentence}</p>
              ) : (
                <p className="mt-1 text-right text-xs text-[var(--pos-text-muted)]">Standard float: {formatCents(standardFloatMinor)}</p>
              )
            ) : null}
            {/* D216: name the empty box(es) at count-in, with the standard number. */}
            {mode === "open" && gapHelp && (gapHelp.needsConfirm || gapHelp.mixNote) ? (
              <div className="mt-2 rounded-lg border border-[var(--pos-warn)] bg-[var(--pos-warn-soft)] px-3 py-2 text-sm text-[var(--pos-warn)]" data-testid="open-count-gaps">
                <p className="font-semibold">{gapHelp.needsConfirm ? "A box is empty. Please look again before saving." : "Please check the mix before saving."}</p>
                {gapHelp.blanks.map((k, i) => (
                  <p key={k} className="mt-1 text-xs" data-testid={`count-blank-${k}`}>{gapHelp.lines[i]}</p>
                ))}
                {gapHelp.explainsShort ? <p className="mt-1 text-xs font-semibold">{gapHelp.explainsShort}</p> : null}
                {gapHelp.mixNote ? <p className="mt-1 text-xs">{gapHelp.mixNote}</p> : null}
                {gapHelp.needsConfirm ? (
                  <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" className="h-5 w-5" checked={recountConfirmed} onChange={(e) => setRecountConfirmed(e.target.checked)} />
                    I counted again and the empty box is really empty
                  </label>
                ) : null}
              </div>
            ) : null}
            {mode === "close" && countedMinor === 0 && (
              <div className="mt-2 rounded-lg border border-[var(--pos-warn)] bg-[var(--pos-warn-soft)] px-3 py-2 text-sm text-[var(--pos-warn)]">
                <p className="font-semibold">No bills or coins entered. The count is $0.00.</p>
                <p className="mt-1 text-xs">
                  If there is cash in the drawer, enter it above. Only tick the box if the drawer is really empty (all the cash was dropped to the safe).
                </p>
                <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" className="h-5 w-5" checked={confirmEmpty} onChange={(e) => setConfirmEmpty(e.target.checked)} />
                  The drawer is really empty
                </label>
              </div>
            )}
            {mode === "close" && needsRecount && (
              <div className="mt-2 rounded-lg border border-[var(--pos-warn)] bg-[var(--pos-warn-soft)] px-3 py-2 text-sm text-[var(--pos-warn)]" data-testid="close-recount">
                <p className="font-semibold">Please look again before saving.</p>
                {groupWarnings.map((w) => (
                  <p key={w.key} className="mt-1 text-xs">{w.text}</p>
                ))}
                {gapLines.map((g) => (
                  <p key={g.k} className="mt-1 text-xs" data-testid={`count-blank-${g.k}`}>{g.text}</p>
                ))}
                {serverRecheck ? <p className="mt-1 text-xs">{serverRecheck}</p> : null}
                <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" className="h-5 w-5" checked={recountConfirmed} onChange={(e) => setRecountConfirmed(e.target.checked)} />
                  I counted again and the count above is right
                </label>
              </div>
            )}
            {mode === "close" && (
              <>
                {/* Fix Phase 6 (G-64, owner D89): the crew pool, split evenly. */}
                <div className="mt-4 flex gap-2">
                  {([
                    ["pool", "Crew tip pool"],
                    ["own", "My own tips"],
                  ] as const).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTipMode(k)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                        tipMode === k ? "bg-[var(--pos-accent)] text-[var(--pos-accent-ink)]" : "border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                  {tipMode === "pool" ? "Crew tip pool (the whole jar, counted together)" : "Tips (counted separately)"}
                </label>
                <input
                  className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-lg"
                  inputMode="decimal"
                  placeholder="$0.00"
                  value={tips}
                  onChange={(e) => setTips(e.target.value)}
                />
                {/* This used a hardcoded Tailwind red tuned for the dark
                    canvas, which measures ~3:1 on the light theme's white
                    modal. --pos-danger is the themed equivalent and is
                    readable in both. */}
                {tips.trim() !== "" && tipsMinor === null && (
                  <p className="mt-1 text-xs text-[var(--pos-danger)]">
                    Enter tips as dollars and cents (like 42.50), or 0 if there were none.
                  </p>
                )}
                {tipsBlank && (
                  <p className="mt-1 text-xs font-semibold text-[var(--pos-text-muted)]">
                    Required — count the tip jar and enter it (type 0 if there were no tips).
                  </p>
                )}
                {tipMode === "pool" ? (
                  <>
                    <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
                      People sharing the pool
                    </label>
                    <input
                      className="mt-1 w-24 rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2 text-lg"
                      inputMode="numeric"
                      value={tipPeople}
                      onChange={(e) => setTipPeople(e.target.value.replace(/\D/g, "").slice(0, 2))}
                    />
                    {poolSplit && !poolSplit.ok ? (
                      <p className="mt-1 text-xs text-[var(--pos-danger)]">{poolSplit.error} (1 to {MAX_TIP_POOL_PEOPLE})</p>
                    ) : poolSplit && poolSplit.ok ? (
                      <p className="mt-1 rounded-lg bg-[var(--pos-surface-2)] px-3 py-2 text-sm font-semibold">{tipPoolSentence(poolSplit)}</p>
                    ) : null}
                  </>
                ) : null}
                <p className="mt-1 text-xs text-[var(--pos-text-muted)]">
                  {tipMode === "pool"
                    ? "Count the crew's tip jar together and split it evenly. Your share goes on YOUR close and your till summary; your crew-mate records the same pool on theirs. Tips are NOT drawer cash, so keep them out of the count above."
                    : "Count the tip jar by itself \u2014 tips are your money, NOT drawer cash, so keep them out of the count above. Type 0 if there were no tips."}
                </p>
              </>
            )}
          </>
        )}

        {mode !== "close" ? (
          <>
            <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--pos-text-muted)]">
              Your PIN
            </label>
            <input
              className="mt-1 w-full rounded-lg border border-[var(--pos-border-strong)] bg-[var(--pos-surface-2)] px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              maxLength={6}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </>
        ) : (
          <p className="mt-4 text-xs text-[var(--pos-text-muted)]">Close drawer uses your PIN from step 1.</p>
        )}

        {error ? <p className="mt-3 rounded-lg bg-[var(--pos-danger-soft)] px-3 py-2 text-sm text-[var(--pos-danger)]">{error}</p> : null}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!ready || busy}
          className="mt-5 pos-tile w-full rounded-xl bg-[var(--pos-accent)] py-3 text-base font-semibold text-[var(--pos-accent-ink)] disabled:opacity-40"
        >
          {busy
            ? "Recording…"
            : mode === "open"
              ? `Open drawer with ${formatCents(countedMinor)}`
              : mode === "drop"
                ? `Record drop${amountMinor !== null ? ` of ${formatCents(amountMinor)}` : ""}`
                : mode === "swap"
                  ? `Record swap${amountMinor !== null ? ` of ${formatCents(amountMinor)}` : ""}`
                  : "Close drawer"}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared status chips
// ---------------------------------------------------------------------------

/**
 * D143 — the bold lock-screen answer to "am I on the newest version?".
 * Green = this iPad was built from exactly the code the live server runs.
 * Red = rebuild. Neutral = still checking / offline before any confirmation.
 */
function VersionBanner({ verdict }: { verdict: RegisterVersionVerdict }) {
  const tone =
    verdict.state === "current"
      ? "border-[var(--pos-accent-border)] bg-[var(--pos-accent-soft)] text-[var(--pos-accent)]"
      : verdict.state === "checking"
        ? "border-[var(--pos-border)] bg-[var(--pos-surface-2)] text-[var(--pos-text-muted)]"
        : "border-[var(--pos-danger-border)] bg-[var(--pos-danger-soft)] text-[var(--pos-danger)]";
  const icon = verdict.state === "current" ? "✅" : verdict.state === "checking" ? "⏳" : "⚠️";
  return (
    <div
      role="status"
      data-version-state={verdict.state}
      className={`mb-4 w-full max-w-xl rounded-2xl border-2 px-5 py-3 text-center ${tone}`}
    >
      <p className={verdict.state === "checking" ? "text-base font-bold" : "text-xl font-extrabold tracking-wide"}>
        {icon} {verdict.headline}
      </p>
      <p className="mt-1 text-xs leading-snug opacity-90">{verdict.detail}</p>
    </div>
  );
}

function StatusChips({ online, pendingCount, name }: { online: boolean; pendingCount: number; name: string | null }) {
  return (
    <div className="mb-4 flex items-center gap-2 text-xs">
      {name ? (
        <span className="rounded-full border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-1 text-[var(--pos-text-muted)]">
          {name}
        </span>
      ) : null}
      <span
        className={`rounded-full border px-3 py-1 font-semibold ${
          online
            ? "border-[var(--pos-accent-border)] bg-[var(--pos-accent-soft)] text-[var(--pos-accent)]"
            : "border-[var(--pos-danger-border)] bg-[var(--pos-danger-soft)] text-[var(--pos-danger)]"
        }`}
      >
        {online ? "Online" : "Offline"}
      </span>
      <span className="rounded-full border border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-3 py-1 text-[var(--pos-text-muted)]">
        {pendingCount} queued
      </span>
    </div>
  );
}
