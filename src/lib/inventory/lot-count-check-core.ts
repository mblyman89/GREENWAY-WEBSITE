/**
 * src/lib/inventory/lot-count-check-core.ts  (register-scan-fixes D)
 *
 * The owner, verbatim: "... expiry corrections, and the lot count check."
 *
 * PURE: no I/O. Two jobs:
 *
 *  1. expectedLotStatus: the ONE status rule for a quantity change, the same
 *     rule apply_lot_delta (migration 0129) applies with p_auto_status: an
 *     Active lot at 0 becomes Sold out, a Sold out lot with stock becomes
 *     Active. Every other status (quarantine, recalled, destroyed, ...) is a
 *     person's or a hold's decision and is never touched. The inventory audit
 *     post (0326 inventory_audit_post_session) and the disposition paths
 *     (autoStatus: false) moved the quantity without this rule, which left
 *     6 Sold out lots with stock and 1 Active lot at 0.
 *
 *  2. checkLots: the Lot count check panel. Given lots (and optional ledger
 *     sums per lot) it lists, each with a plain next step:
 *       status_mismatch  Sold out with stock / Active at 0
 *       ledger_mismatch  received + adjustments (+ returns) - sold != on hand
 *       never_counted    stock on hand and no count adjustment ever
 *     Duplicate lot codes live on the Register scans -> Duplicates tab.
 */

export type LotStatusSync = "active" | "sold_out" | null;

/** The status a lot should have after a quantity change, or null = leave it. */
export function expectedLotStatus(status: string | null | undefined, onHand: number | string | null | undefined): LotStatusSync {
  const qty = Number(onHand ?? 0);
  if (!Number.isFinite(qty)) return null;
  if (status === "active" && qty <= 0) return "sold_out";
  if (status === "sold_out" && qty > 0) return "active";
  return null;
}

export type CheckLot = {
  id: string;
  lotCode: string | null;
  productName: string | null;
  status: string | null;
  onHand: number;
  received: number | null;
  isSample?: boolean | null;
};

/** Optional ledger sums per lot id (all from inventory_adjustments / order lines). */
export type LotLedger = {
  /** Sum of qty_delta, reason 'receive'. */
  receive: number;
  /** Sum of qty_delta for every other reason (count, return, shrink, ...). */
  other: number;
  /** Units sold on completed orders from this lot (positive). */
  sold: number;
  /** True when the lot has at least one 'count' adjustment. */
  counted: boolean;
};

export type LotCheckKind = "status_mismatch" | "ledger_mismatch" | "never_counted";

export type LotCheckRow = {
  lotId: string;
  lotCode: string | null;
  productName: string | null;
  kind: LotCheckKind;
  detail: string;
  fix: string;
};

export type LotCheckSummary = {
  rows: LotCheckRow[];
  counts: Record<LotCheckKind, number>;
  lotsChecked: number;
};

const STATUS_WORD: Record<string, string> = { active: "Active", sold_out: "Sold out" };

/**
 * `ledgers` is optional: without a ledger for a lot only the status check
 * runs for it (never a guess). A lot with no receive rows (Cultivera import)
 * is balanced against received_qty instead, and never flagged as never
 * counted when it has no ledger at all.
 */
export function checkLots(lots: readonly CheckLot[], ledgers?: ReadonlyMap<string, LotLedger> | null): LotCheckSummary {
  const rows: LotCheckRow[] = [];
  const counts: Record<LotCheckKind, number> = { status_mismatch: 0, ledger_mismatch: 0, never_counted: 0 };
  for (const lot of lots) {
    const want = expectedLotStatus(lot.status, lot.onHand);
    if (want) {
      counts.status_mismatch += 1;
      rows.push({
        lotId: lot.id,
        lotCode: lot.lotCode,
        productName: lot.productName,
        kind: "status_mismatch",
        detail: `${STATUS_WORD[lot.status ?? ""] ?? lot.status} with ${lot.onHand} on hand.`,
        fix: `Set it to ${STATUS_WORD[want]} (the "Fix statuses" button does this for every lot listed, only if nothing changed since).`,
      });
    }
    const led = ledgers?.get(lot.id);
    if (!led) continue;
    const start = led.receive !== 0 ? led.receive : Number(lot.received ?? 0);
    const expected = start + led.other - led.sold;
    if (Math.abs(expected - lot.onHand) > 1e-9 && !lot.isSample) {
      counts.ledger_mismatch += 1;
      const diff = lot.onHand - expected;
      rows.push({
        lotId: lot.id,
        lotCode: lot.lotCode,
        productName: lot.productName,
        kind: "ledger_mismatch",
        detail: `The records add up to ${expected} (received ${start}, adjustments ${led.other >= 0 ? "+" : ""}${led.other}, sold ${led.sold}) but the lot says ${lot.onHand} (${diff > 0 ? "+" : ""}${diff}).`,
        fix: "Count the lot. A count posts an adjustment with the reason, so the records and the shelf agree again.",
      });
    }
    if (lot.onHand > 0 && !led.counted && !lot.isSample) {
      counts.never_counted += 1;
      rows.push({
        lotId: lot.id,
        lotCode: lot.lotCode,
        productName: lot.productName,
        kind: "never_counted",
        detail: `${lot.onHand} on hand and never counted.`,
        fix: "Include it in the next cycle count.",
      });
    }
  }
  const order: Record<LotCheckKind, number> = { status_mismatch: 0, ledger_mismatch: 1, never_counted: 2 };
  rows.sort((a, b) => order[a.kind] - order[b.kind] || String(a.productName ?? "").localeCompare(String(b.productName ?? "")));
  return { rows, counts, lotsChecked: lots.length };
}

export function __runLotCountCheckCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`lot-count-check-core FAIL: ${m}`);
    }
  };
  ok(expectedLotStatus("active", 0) === "sold_out", "Active at 0 -> Sold out");
  ok(expectedLotStatus("active", -1) === "sold_out", "Active below 0 -> Sold out");
  ok(expectedLotStatus("sold_out", 1) === "active", "Sold out with stock -> Active");
  ok(expectedLotStatus("sold_out", "3") === "active", "numeric strings read");
  ok(expectedLotStatus("active", 5) === null && expectedLotStatus("sold_out", 0) === null, "already right -> leave");
  for (const s of ["quarantine", "recalled", "destroyed", "pending", null]) {
    ok(expectedLotStatus(s, 0) === null && expectedLotStatus(s, 4) === null, `${s} is never touched`);
  }

  const lots: CheckLot[] = [
    { id: "a", lotCode: "21374409070745942", productName: "Pastime LD Sativa", status: "sold_out", onHand: 1, received: 5 },
    { id: "b", lotCode: "GF35538705590419", productName: "Cormorant 4 oz", status: "active", onHand: 0, received: 24 },
    { id: "c", lotCode: "c1", productName: "Balanced", status: "active", onHand: 3, received: 5 },
    { id: "d", lotCode: "d1", productName: "Off by one", status: "active", onHand: 4, received: 5 },
    { id: "e", lotCode: "e1", productName: "Import lot", status: "active", onHand: 2, received: 2 },
    { id: "f", lotCode: "f1", productName: "No ledger", status: "active", onHand: 9, received: 9 },
  ];
  const ledgers = new Map<string, LotLedger>([
    ["c", { receive: 5, other: -1, sold: 1, counted: true }],
    ["d", { receive: 5, other: 0, sold: 2, counted: true }],
    ["e", { receive: 0, other: 0, sold: 0, counted: false }],
  ]);
  const r = checkLots(lots, ledgers);
  ok(r.counts.status_mismatch === 2, "two status mismatches");
  ok(r.rows[0].kind === "status_mismatch" && r.rows.filter((x) => x.kind === "status_mismatch").map((x) => x.lotId).sort().join() === "a,b", "the Sold out-with-stock and Active-at-0 lots");
  ok(r.counts.ledger_mismatch === 1 && r.rows.some((x) => x.kind === "ledger_mismatch" && x.lotId === "d" && x.detail.includes("+1")), "an off-by-one ledger is flagged with its difference");
  ok(!r.rows.some((x) => x.lotId === "c" && x.kind === "ledger_mismatch"), "a balanced lot is not flagged");
  ok(!r.rows.some((x) => x.lotId === "e" && x.kind === "ledger_mismatch"), "an import lot with no receive rows balances on received_qty");
  ok(r.counts.never_counted === 1 && r.rows.some((x) => x.lotId === "e" && x.kind === "never_counted"), "stock never counted is listed");
  ok(!r.rows.some((x) => x.lotId === "f"), "a lot with no ledger read is never guessed at");
  ok(checkLots(lots, null).counts.ledger_mismatch === 0, "no ledgers -> status check only");
  return { passed, failed };
}
