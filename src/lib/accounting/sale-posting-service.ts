/**
 * src/lib/accounting/sale-posting-service.ts
 *
 * THE WIRE for the retail sale (census rows revenue_and_tax_collected
 * .retail_sale = D-31 and cost_of_goods_sold.cogs_on_sale = D-33).
 *
 * `buildSaleJournal` has existed and been correct for several slices. Nothing
 * called it. This file is the caller: it runs when an order reaches
 * `completed`, gathers what the builder needs, and posts the result through
 * the same ledger door every other entry uses.
 *
 * WHEN IT RUNS — and why that moment and no other
 * -----------------------------------------------
 * `src/lib/reports/revenue-basis.ts` already fixed this decision for the whole
 * codebase: `REVENUE_STATUS = "completed"`, because "money only changes hands
 * when an order reaches `completed` at pickup / POS". An order sitting in
 * `ready`, or one that ends `no_show`, never collected a cent. So the ledger
 * hangs off the SAME transition, and the reports and the books cannot drift
 * apart on the status axis.
 *
 * TWO JOURNALS, NOT ONE
 * ---------------------
 * A retail sale is two independent economic facts and `buildSaleJournal`
 * returns them separately:
 *   1. revenue  — cash/till up, revenue and the two tax liabilities recorded;
 *   2. COGS     — inventory down, cost of goods sold up.
 * They are posted in that order. If the process dies between them the books
 * hold revenue with no cost, which OVERSTATES income for the period. That is
 * visible in any margin report and is the safer of the two failures; the
 * reverse (cost with no revenue) understates income and looks like a loss
 * nobody can explain. Both are recorded on the marker either way.
 *
 * WHY IT NEVER THROWS PAST THE CALLER
 * -----------------------------------
 * The customer has already walked out with the product. Refusing to complete
 * the order at that point does not un-sell anything; it just leaves the POS
 * stuck. So this service NEVER blocks completion — but, unlike the inventory
 * and loyalty side-effects it sits beside, it never silently swallows either.
 * Every outcome is stamped on the order's own event trail, and a refusal is
 * returned to the caller so it can be surfaced. A ledger that fails quietly is
 * the exact defect this slice closes.
 */

import { mustRead } from "@/lib/supabase/must-read";
import { AUTO_TOP_UP_NOTE } from "@/lib/accounting/inventory-corrections-core";
import { readSaleTab } from "@/lib/pos/employee-loan-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { buildSaleJournal, type SaleLineInput } from "@/lib/accounting/sale-journal-core";
import { mapLotCategory, mapReceiptCategory } from "@/lib/accounting/receipt-category-core";
import { costSaleFromDraws, inventoryReliefFromDraws, type CostableLine, type InventoryRelief, type LotDraw } from "@/lib/accounting/sale-cogs-core";
import { submitJournal, submitAutoOrDraft } from "@/lib/accounting/posting-service";

/** BK1: post sales against the owner-approved POS-SALE template (0382); draft fallback. */
const submitSale = (input: Parameters<typeof submitJournal>[0]) => submitAutoOrDraft(input, "POS-SALE");
import { pacificParts } from "@/lib/reports/timezone";

/** Event type on `order_events` — also the idempotency latch (see below). */
export const SALE_POSTING_EVENT_TYPE = "ledger_sale_posted";

export const SALE_POSTING_CODES = [
  "SALE_POSTED",
  "SALE_ALREADY_POSTED",
  "SALE_NOT_CONFIGURED",
  "SALE_ORDER_NOT_FOUND",
  "SALE_NO_LINES",
  "SALE_CATEGORY_REFUSED",
  "SALE_COST_REFUSED",
  "SALE_BUILD_REFUSED",
  "SALE_POST_FAILED",
  "SALE_READ_FAILED",
] as const;

export type SalePostingCode = (typeof SALE_POSTING_CODES)[number];

export type SalePostingResult = {
  readonly ok: boolean;
  readonly code: SalePostingCode;
  /** Plain English, aimed at Michael. */
  readonly message: string;
  /** Set when the revenue journal posted. */
  readonly revenueJournalId?: string;
  /** Set when the COGS journal posted. */
  readonly cogsJournalId?: string;
};

function result(
  ok: boolean,
  code: SalePostingCode,
  message: string,
  extra: Partial<SalePostingResult> = {},
): SalePostingResult {
  return { ok, code, message, ...extra };
}

type OrderRow = {
  id: string;
  status: string;
  total_minor_units: number;
  completed_at: string | null;
};

type LineRow = {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  category: string | null;
  quantity: number;
  price_minor_units: number;
};

/**
 * Post the ledger entries for a completed order.
 *
 * Idempotent by the same mechanism `sale-decrement.ts` already relies on: a
 * CLAIMED row in `order_events`, whose partial unique index on
 * (order_id, event_type) (migration 0129) makes the insert itself the latch.
 * Two concurrent completions both pass the SELECT; only one wins the INSERT,
 * and the loser returns SALE_ALREADY_POSTED without touching the ledger. This
 * is not a new pattern invented here — reusing the proven one is the point.
 */
export async function postSaleForOrder(orderId: string): Promise<SalePostingResult> {
  if (!isSupabaseServiceConfigured) {
    return result(false, "SALE_NOT_CONFIGURED", "Supabase service credentials are not configured; nothing was posted.");
  }

  const admin = createSupabaseAdminClient();
  let claimId: string | null = null;

  try {
    // ── Idempotency: fast path, then the real latch ─────────────────────
    const { data: marker, error: markerError } = await admin
      .from("order_events")
      .select("id")
      .eq("order_id", orderId)
      .eq("event_type", SALE_POSTING_EVENT_TYPE)
      .limit(1);
    if (markerError) {
      return result(false, "SALE_READ_FAILED", `Could not check whether this sale is already in the books: ${markerError.message}`);
    }
    if (marker && marker.length > 0) {
      return result(true, "SALE_ALREADY_POSTED", "This sale was already recorded in the books; nothing was posted twice.");
    }

    const { data: claim, error: claimError } = await admin
      .from("order_events")
      .insert({
        order_id: orderId,
        event_type: SALE_POSTING_EVENT_TYPE,
        note: "Recording this sale in the books…",
        actor_label: "system",
      })
      .select("id")
      .single();
    if (claimError) {
      // 23505 = another runner owns the latch. Not an error worth alarming on.
      const code = (claimError as { code?: string }).code;
      if (code === "23505") {
        return result(true, "SALE_ALREADY_POSTED", "Another process is already recording this sale; nothing was posted twice.");
      }
      return result(false, "SALE_READ_FAILED", `Could not claim the posting marker: ${claimError.message}`);
    }
    claimId = (claim as { id: string }).id;

    // ── Gather the order and its lines ──────────────────────────────────
    const { data: orderData, error: orderError } = await admin
      .from("orders")
      .select("id, status, total_minor_units, completed_at")
      .eq("id", orderId)
      .single();
    if (orderError || !orderData) {
      return await fail(admin, claimId, result(false, "SALE_ORDER_NOT_FOUND", `Order ${orderId} could not be read: ${orderError?.message ?? "not found"}`));
    }
    const order = orderData as OrderRow;

    const { data: lineData, error: lineError } = await admin
      .from("order_lines")
      .select("id, product_id, variant_id, product_name, category, quantity, price_minor_units")
      .eq("order_id", orderId);
    if (lineError) {
      return await fail(admin, claimId, result(false, "SALE_READ_FAILED", `Order lines could not be read: ${lineError.message}`));
    }
    const lines = (lineData as LineRow[] | null) ?? [];
    if (lines.length === 0) {
      return await fail(admin, claimId, result(false, "SALE_NO_LINES", "This order has no lines, so there is nothing to record."));
    }

    // ── Categories: map free text, refuse rather than guess ─────────────
    // Same discipline as the receiving path (D-64). The category decides the
    // revenue, COGS and inventory account, and three categories are outside
    // 280E, so a guess here changes the tax owed.
    const categoryBySlug = new Map<string, string>();
    for (const l of lines) {
      const mapped = mapReceiptCategory(l.category);
      if (mapped.kind === "mapped") {
        categoryBySlug.set(l.id, mapped.slug);
        continue;
      }
      const what = l.category === null || l.category.trim() === "" ? "(blank)" : l.category;
      return await fail(
        admin,
        claimId,
        result(
          false,
          "SALE_CATEGORY_REFUSED",
          `Line "${l.product_name}" has the category ${what}, which the books do not recognise, so this sale was not recorded. ` +
            `Add that spelling to the category list — do not let it fall back to a default, because three categories are outside 280E and a wrong guess changes the tax.`,
        ),
      );
    }

    // ── Costs: from the lots this sale actually consumed ────────────────
    const cost = await gatherCosts(admin, orderId, lines, categoryBySlug);
    if (cost.kind === "failed") {
      return await fail(admin, claimId, result(false, "SALE_COST_REFUSED", cost.message));
    }

    // ── Build ───────────────────────────────────────────────────────────
    // Pacific business date: a 5pm Pacific sale is already tomorrow in UTC,
    // and filing it in the wrong period is a real reporting error.
    const basis = order.completed_at ? new Date(order.completed_at) : new Date();
    const p = pacificParts(basis);
    const saleDate = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;

    // GW-091: a staff tab brings in no cash. A failed read is never "it was cash".
    let isStaffTab: boolean;
    try {
      isStaffTab = (await readSaleTab(admin, order.id)).isTab;
    } catch (err) {
      return await fail(admin, claimId, result(false, "SALE_READ_FAILED", err instanceof Error ? err.message : String(err)));
    }

    // D261: only lines with no cost info anywhere are left out (and flagged);
    // the rest of the sale still books.
    const left = lines.filter((l) => cost.skipped.includes(l.id));
    const booked = lines.filter((l) => !cost.skipped.includes(l.id));
    const leftCents = left.reduce((a, l) => a + l.price_minor_units * l.quantity, 0);
    const saleLines: SaleLineInput[] = booked.map((l) => ({
      lineId: l.id,
      categorySlug: categoryBySlug.get(l.id) as string,
      description: l.product_name,
      quantity: l.quantity,
      paidCents: l.price_minor_units * l.quantity,
      unitCostCentsTotal: cost.costByLineId.get(l.id) ?? null,
    }));

    const built = buildSaleJournal({
      saleDate,
      orderRef: order.id,
      lines: saleLines,
      ...(isStaffTab ? { tender: "employee_tab" as const } : {}),
      // CHECKED, not trusted. Lines are insert-only after placement, so the
      // stored total must still reproduce from them; if it does not, the
      // drawer and the books would disagree and the builder refuses.
      posTotalCents: order.total_minor_units - leftCents,
      // BA-1: relieve each drawn lot's OWN inventory account (null = the
      // pre-BA-1 rule, relieve the sale category; the reason is flagged).
      ...(cost.relief !== null ? { inventoryRelief: cost.relief } : {}),
    });

    if (built.kind === "refused") {
      return await fail(
        admin,
        claimId,
        result(false, "SALE_BUILD_REFUSED", `${built.explanation} ${built.resolution}`),
      );
    }

    // ── Post: revenue FIRST, then cost (see header) ─────────────────────
    const revenue = await submitSale({
      entityCode: "greenway",
      sourceKind: "pos_sale",
      sourceRef: `order:${order.id}#revenue`,
      journalDate: saleDate,
      memo: `Retail sale ${order.id}`,
      lines: built.revenueJournal.lines.map((l) => ({
        accountCode: l.accountCode,
        amountCents: l.amountCents,
        costClass: l.costClass,
        description: l.description ?? undefined,
      })),
    });
    if (!revenue.ok) {
      return await fail(
        admin,
        claimId,
        result(false, "SALE_POST_FAILED", `The revenue entry was refused by the ledger: ${revenue.message}`),
      );
    }

    const cogs = built.cogsJournal.lines.length < 2 ? { ok: true as const, journalId: null, message: "" } : await submitSale({
      entityCode: "greenway",
      sourceKind: "pos_sale",
      sourceRef: `order:${order.id}#cogs`,
      journalDate: saleDate,
      memo: `Cost of goods sold ${order.id}`,
      lines: built.cogsJournal.lines.map((l) => ({
        accountCode: l.accountCode,
        amountCents: l.amountCents,
        costClass: l.costClass,
        description: l.description ?? undefined,
      })),
    });
    if (!cogs.ok) {
      // Revenue is already on the books. Say so plainly — this is exactly the
      // state a silent catch would have hidden.
      return await fail(
        admin,
        claimId,
        result(false, "SALE_POST_FAILED", `The revenue entry posted but the cost entry was refused: ${cogs.message}. Income is overstated for this period until the cost entry is posted.`, {
          revenueJournalId: revenue.journalId ?? undefined,
        }),
      );
    }

    const residual = built.roundingResidualCents;
    const note =
      `Sale recorded in the books: revenue ${built.totalRevenueCents}c, excise ${built.totalExciseCents}c, ` +
      `sales tax ${built.totalSalesTaxCents}c, cost ${built.totalCostCents}c across ${built.splits.length} category(ies).` +
      (residual !== 0 ? ` Rounding residual ${residual}c (D-10, reported not resolved).` : "") +
      (cost.notes.length > 0 ? ` FLAG stock: ${cost.notes.join("; ")}.` : "") +
      (left.length > 0
        ? ` FLAG left out (no lot or cost anywhere): ${left.map((l) => `${l.product_name} x${l.quantity} ${l.price_minor_units * l.quantity}c`).join("; ")}.`
        : "");
    await admin.from("order_events").update({ note: note.slice(0, 2000) }).eq("id", claimId);

    return result(true, "SALE_POSTED", note, {
      revenueJournalId: revenue.journalId ?? undefined,
      cogsJournalId: cogs.journalId ?? undefined,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    if (claimId) {
      // RELEASE the latch: the work did not finish, and a held latch would
      // make every retry skip the posting forever. Same reasoning as the
      // decrement's catch block.
      try {
        await admin.from("order_events").delete().eq("id", claimId);
      } catch {
        // If even the release fails there is nothing further to try here; the
        // message below still reaches the caller and the trail.
      }
    }
    return result(false, "SALE_POST_FAILED", `The sale could not be recorded in the books: ${reason}`);
  }
}

/** Stamp the failure on the claimed marker so it is never invisible. */
async function fail(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  claimId: string,
  r: SalePostingResult,
): Promise<SalePostingResult> {
  try {
    await admin
      .from("order_events")
      .update({ note: `NOT recorded in the books: ${r.message}`.slice(0, 2000) })
      .eq("id", claimId);
  } catch {
    // The returned result still carries the reason to the caller.
  }
  return r;
}

type CostGather =
  | {
      kind: "ok";
      costByLineId: Map<string, number | null>;
      skipped: string[];
      notes: string[];
      /** BA-1: which inventory accounts the cost comes out of; null = relieve the sale category (pre-BA-1). */
      relief: InventoryRelief[] | null;
    }
  | { kind: "failed"; message: string };

/**
 * Work out what this sale cost, from the lots it actually drew down.
 *
 * The FIFO draw itself is planned by `sale-decrement.ts`, which runs on the
 * same completion. It records which lots it touched on the order's own event
 * trail but does not persist a machine-readable per-lot draw, so the draw is
 * reconstructed here from the same inputs and the same planner — never
 * re-derived by a second, differently-behaving rule.
 */
async function gatherCosts(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  orderId: string,
  lines: readonly LineRow[],
  categoryBySlug: ReadonlyMap<string, string>,
): Promise<CostGather> {
  const { lotKeyForSaleLine, lotKeysForLines } = await import("@/lib/pos/variant-lot-core");
  const { buildLotDecrementPlan } = await import("@/lib/inventory/sale-decrement-core");
  const { isCustomLineProductId } = await import("@/lib/pos/custom-sale-core");
  const { drawsFromLotUpdates } = await import("@/lib/accounting/sale-cogs-core");

  // Fix Phase 4 (G-29 item 6; F-05b-15): an Other Inventory line ("nc-<uuid>")
  // costs quantity x the catalog unit cost (weighted average). It never draws
  // a cannabis lot. An unknown ($0) cost stays null, so the builder refuses
  // with UNIT_COST_UNKNOWN until the cost is entered, never a silent zero.
  const { splitNcLines, ncLineCosts } = await import("@/lib/noncannabis/pos-catalog-core");
  const { readNcUnitCosts } = await import("@/lib/noncannabis/register-stock");
  const ncSplit = splitNcLines(lines.map((l) => ({ lineId: l.id, productId: l.product_id, quantity: l.quantity })));
  const ncCostByLine = new Map<string, number | null>();
  if (ncSplit.nc.length > 0) {
    const read = await readNcUnitCosts(admin, ncSplit.nc.map((l) => l.ncId));
    if (!read.ok) return { kind: "failed", message: `Other Inventory costs could not be read: ${read.error}` };
    for (const [k, v] of ncLineCosts(ncSplit.nc, read.costs).costByLineId) ncCostByLine.set(k, v);
  }

  const forPlan = lines
    .filter((l) => !isCustomLineProductId(l.product_id) && !ncCostByLine.has(l.id))
    .map((l) => ({
      lineId: l.id,
      productId: l.product_id,
      variantId: l.variant_id,
      productName: l.product_name,
      quantity: l.quantity,
    }));

  const costByLineId = new Map<string, number | null>(ncCostByLine);
  if (forPlan.length === 0) {
    for (const l of lines) if (!costByLineId.has(l.id)) costByLineId.set(l.id, null);
    return { kind: "ok", costByLineId, skipped: [], notes: [], relief: null };
  }

  const keys = lotKeysForLines(forPlan);
  // These filters MIRROR sale-decrement.ts exactly (active, on_hand > 0,
  // oldest first): R74 S31 made it ONE shared read (readSaleLots), which also
  // carries each lot's size link, so both see the same lots by construction.
  // Same lines + same lots + same planner = the same draw, so the cost booked
  // here is the cost of the units the decrement removes.
  const { readSaleLots } = await import("@/lib/inventory/sale-lot-read");
  const { sellableQty } = await import("@/lib/inventory/held-stock-core");
  const read = await readSaleLots(admin, keys);
  if (!read.ok) {
    return { kind: "failed", message: `Lot costs could not be read: ${read.error}` };
  }
  const rows = read.rows;

  // Reconstruct the draw with the SAME planner that moved the stock. Writing a
  // second FIFO rule here would be the classic accounting failure: two
  // implementations of one policy that agree until the day they do not, and
  // then quietly disagree about cost. The lots are passed oldest-first exactly
  // as the decrement passes them.
  //
  // ORDERING REQUIREMENT — why this must run BEFORE the inventory decrement.
  //
  // The decrement does not persist its per-lot draw in machine-readable form
  // (it writes a prose summary onto order_events). So the only way to know
  // which lots a sale consumed is to plan it from the SAME pre-sale lot
  // picture with the SAME planner. Run after the decrement, `on_hand_qty` is
  // already reduced, and any lot this sale drained to exactly zero can no
  // longer supply the replan — the plan would report a shortfall and refuse a
  // perfectly good sale, every time a sale happens to finish a lot.
  //
  // Hence `postSaleForOrder` is wired ahead of `decrementInventoryForOrder` in
  // orders-store.ts. Both call `buildLotDecrementPlan` with the same lines and
  // the same oldest-first lots, so the cost recorded is by construction the
  // cost of the units the decrement then removes.
  const preSaleLots = rows
    .filter((r) => !!r.pos_product_key)
    .map((r) => ({
      id: r.id,
      posProductKey: r.pos_product_key as string,
      // Fix Phase 1.4 (G-44): the same sellable figure the decrement plans on.
      onHandQty: sellableQty(r.on_hand_qty, r.held_qty),
      sizeId: r.menu_source_variant_id,
    }));

  let plan = buildLotDecrementPlan(forPlan, preSaleLots);
  // R74 S31: cost each line from ITS size's draws. `groupDraws` keys every
  // draw by the line's size group (identical to lotUpdates when no lot of
  // the key is size-linked, i.e. the pre-S31 books).
  const costByLot = new Map<string, number | null>();
  for (const r of rows) costByLot.set(r.id, r.unit_cost_minor_units);

  // D261: a short line no longer refuses the whole sale. Each short draw
  // group is supplied from the product's own costed lot (or a lot whose
  // barcode / CCRS id IS the sold key, e.g. a duplicate card). At checkout
  // (stock not yet decremented) that lot is physically topped up and made
  // active so the decrement draws it normally; on a re-post of an old sale
  // (already decremented) it is cost-only. Either way it is flagged.
  // Only a group with no costed lot anywhere is left out of the books.
  const notes: string[] = [];
  if (plan.shortfalls.length > 0) {
    const demand = new Map<string, number>();
    for (const l of forPlan) {
      const gk = plan.lineDrawKeys?.get(l.lineId);
      if (gk) demand.set(gk, (demand.get(gk) ?? 0) + Math.max(0, Math.trunc(Number(l.quantity) || 0)));
    }
    const drawn = new Map<string, number>();
    for (const d of plan.groupDraws ?? plan.lotUpdates) drawn.set(d.posProductKey, (drawn.get(d.posProductKey) ?? 0) - d.delta);
    const { data: dec, error: decErr } = await admin
      .from("order_events")
      .select("id")
      .eq("order_id", orderId)
      .eq("event_type", "inventory_decremented")
      .limit(1);
    // A failed read must never look like "stock not taken yet": that would add
    // units to a lot the sale already came out of.
    if (decErr) return { kind: "failed", message: `Could not check whether stock was already taken for this sale: ${decErr.message}` };
    const live = !dec || dec.length === 0;
    for (const [gk, need] of demand) {
      const short = need - (drawn.get(gk) ?? 0);
      if (short <= 0) continue;
      const [base, size] = gk.split("\u0000");
      const lot = await findTopUpLot(admin, base);
      if (!lot) continue;
      costByLot.set(lot.id, lot.unitCost);
      let moved = false;
      if (live && !lot.aliased) {
        const { applyLotDelta } = await import("@/lib/inventory/atomic-quantity");
        const { data: adj, error: adjErr } = await admin
          .from("inventory_adjustments")
          .insert({
            lot_id: lot.id,
            qty_delta: short,
            reason: "count",
            note: `${AUTO_TOP_UP_NOTE} sale ${orderId} sold ${short} more than on hand; recount this lot.`,
          })
          .select("id")
          .single();
        if (adjErr) notes.push(`lot ${lot.code ?? lot.id} was NOT topped up (${adjErr.message}); recount it`);
        if (adj) {
          const w = await applyLotDelta(admin, {
            lotId: lot.id,
            delta: short,
            clamp: true,
            autoStatus: true,
            fallbackAbsolute: { onHandQty: lot.onHand + short },
          });
          moved = w.ok;
          if (!w.ok) await admin.from("inventory_adjustments").delete().eq("id", (adj as { id: string }).id);
        }
      }
      const have = preSaleLots.find((x) => x.id === lot.id);
      if (have) have.onHandQty += short;
      else preSaleLots.push({ id: lot.id, posProductKey: base, onHandQty: short, sizeId: size ?? null });
      notes.push(
        `${short} unit(s) of ${base} ${moved ? "added to" : "costed from"} lot ${lot.code ?? lot.id}` +
          `${lot.aliased ? " (matched by barcode: the sold card is a duplicate)" : ""}`,
      );
    }
    plan = buildLotDecrementPlan(forPlan, preSaleLots);
  }

  // Groups still short, or drawn from a lot with no cost, have no cost info
  // anywhere: those lines (only) are left out of the books and flagged.
  const badGroups = new Set<string>();
  {
    const demand = new Map<string, number>();
    for (const l of forPlan) {
      const gk = plan.lineDrawKeys?.get(l.lineId);
      if (gk) demand.set(gk, (demand.get(gk) ?? 0) + Math.max(0, Math.trunc(Number(l.quantity) || 0)));
    }
    const drawn = new Map<string, number>();
    for (const d of plan.groupDraws ?? plan.lotUpdates) {
      drawn.set(d.posProductKey, (drawn.get(d.posProductKey) ?? 0) - d.delta);
      if ((costByLot.get(d.id) ?? null) === null) badGroups.add(d.posProductKey);
    }
    for (const [gk, need] of demand) if (need > (drawn.get(gk) ?? 0)) badGroups.add(gk);
  }
  const skipped = forPlan.filter((l) => badGroups.has(plan.lineDrawKeys?.get(l.lineId) ?? "")).map((l) => l.lineId);
  const draws: LotDraw[] = [...drawsFromLotUpdates(plan.groupDraws ?? plan.lotUpdates)].filter((d) => !badGroups.has(d.posProductKey));
  const costRows = plan.lotUpdates.map((u) => ({
    lotId: u.id,
    unitCostCents: costByLot.get(u.id) ?? null,
  }));

  const costable: CostableLine[] = forPlan
    .filter((l) => !skipped.includes(l.lineId))
    .map((l) => ({
      lineId: l.lineId,
      posProductKey: plan.lineDrawKeys?.get(l.lineId) ?? lotKeyForSaleLine(l),
      quantity: l.quantity,
    }));

  const costed = costSaleFromDraws(costable, draws, costRows);
  if (costed.kind === "refused") {
    return { kind: "failed", message: `${costed.explanation} ${costed.resolution}` };
  }

  for (const l of costed.lines) costByLineId.set(l.lineId, l.costCents);
  // Custom keypad lines track no stock and are priced without a lot; they get
  // an explicit null so the builder decides what to do, rather than this file
  // inventing a zero that would look like a real costed line.
  for (const l of lines) if (!costByLineId.has(l.id)) costByLineId.set(l.id, null);

  // BA-1 (owner, 2026-12-23, verbatim: "Go slow and make it all perfect. If
  // the one thing you are working on is not, in your opinion, perfect, keep
  // hardening it."). FINDINGS-LOG Q13b: $31,267.22 of Nov-Dec cost was
  // relieved from the SALE's category while the lot had been received into a
  // different one, driving some inventory accounts negative while others
  // piled up. The cost now comes out of the account each drawn lot was
  // received into (the same mapLotCategory the receipt used), so receipt and
  // relief always meet. COGS and revenue stay on the sale's category. Any
  // doubt (lot unreadable, totals disagree) falls back to the old rule and
  // says so on the order trail: never a refusal, never a silent guess.
  const relief = await reliefForSale(admin, draws, costRows, plan.lineDrawKeys, costable, categoryBySlug, costByLineId, lines, skipped, notes);
  return { kind: "ok", costByLineId, skipped, notes, relief };
}

/** BA-1: the per-lot inventory relief for a costed sale, or null (pre-BA-1 rule) with a note saying why. */
async function reliefForSale(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  draws: readonly LotDraw[],
  costRows: readonly { lotId: string; unitCostCents: number | null }[],
  lineDrawKeys: ReadonlyMap<string, string> | undefined,
  costable: readonly CostableLine[],
  categoryBySlug: ReadonlyMap<string, string>,
  costByLineId: ReadonlyMap<string, number | null>,
  lines: readonly LineRow[],
  skipped: readonly string[],
  notes: string[],
): Promise<InventoryRelief[] | null> {
  const keySlug = new Map<string, string>();
  for (const c of costable) {
    const slug = categoryBySlug.get(c.lineId);
    const key = lineDrawKeys?.get(c.lineId) ?? c.posProductKey;
    if (slug && key && !keySlug.has(key)) keySlug.set(key, slug);
  }
  const lotIds = Array.from(new Set(draws.filter((d) => d.qty > 0).map((d) => d.lotId)));
  const lotSlug = new Map<string, string | null>();
  const lotName = new Map<string, string>();
  if (lotIds.length > 0) {
    const { data, error } = await admin
      .from("inventory_lots")
      .select("id, category, inventory_type, product_name, lot_code")
      .in("id", lotIds);
    if (error || !data) {
      notes.push(`inventory relieved by sale category (lot categories unreadable: ${error?.message ?? "no rows"})`);
      return null;
    }
    for (const r of data as { id: string; category: string | null; inventory_type: string | null; product_name: string | null; lot_code: string | null }[]) {
      const m = mapLotCategory(r);
      lotSlug.set(r.id, m.kind === "mapped" ? m.slug : null);
      lotName.set(r.id, r.lot_code ?? r.product_name ?? r.id);
    }
  }
  const out = inventoryReliefFromDraws(draws, costRows, lotSlug, keySlug);
  if (!out.ok) {
    notes.push(`inventory relieved by sale category (${out.problem})`);
    return null;
  }
  const relief: InventoryRelief[] = [...out.relief];
  // Lines that draw no lot (Other Inventory "nc-" lines) relieve their own category.
  const drawnLines = new Set(costable.map((c) => c.lineId));
  for (const l of lines) {
    if (drawnLines.has(l.id) || skipped.includes(l.id)) continue;
    const cents = costByLineId.get(l.id) ?? null;
    const slug = categoryBySlug.get(l.id);
    if (cents === null || cents === 0 || !slug) continue;
    const at = relief.findIndex((r) => r.categorySlug === slug);
    if (at >= 0) relief[at] = { categorySlug: slug, costCents: relief[at].costCents + cents };
    else relief.push({ categorySlug: slug, costCents: cents });
  }
  let want = 0;
  for (const l of lines) {
    if (skipped.includes(l.id)) continue;
    want += costByLineId.get(l.id) ?? 0;
  }
  const got = relief.reduce((a, r) => a + r.costCents, 0);
  if (got !== want) {
    notes.push(`inventory relieved by sale category (lot relief ${got}c vs cost ${want}c)`);
    return null;
  }
  if (out.fellBackLotIds.length > 0) {
    notes.push(`lot(s) with no category relieved from the sale category: ${out.fellBackLotIds.map((id) => lotName.get(id) ?? id).join(", ")}`);
  }
  return relief;
}

/** D261: the note prefix on every automatic lot top-up (the owner list reads it). */
export { AUTO_TOP_UP_NOTE };

/** The newest costed, non-sample, drawable lot of a key; else a lot whose barcode / CCRS id is the key. */
async function findTopUpLot(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  key: string,
): Promise<{ id: string; unitCost: number; onHand: number; code: string | null; aliased: boolean } | null> {
  const pick = async (aliased: boolean) => {
    let q = admin
      .from("inventory_lots")
      .select("id, unit_cost_minor_units, on_hand_qty, lot_code")
      .eq("is_sample", false)
      .not("status", "in", "(recalled,destroyed)")
      .not("unit_cost_minor_units", "is", null);
    if (!aliased) q = q.eq("pos_product_key", key);
    else if (/^[\w.-]+$/.test(key)) q = q.or(`lot_code.eq.${key},ccrs_inventory_external_id.eq.${key}`);
    else return null;
    const data = mustRead("the lots this item could be costed from", await q.order("created_at", { ascending: false }).limit(1));
    const r = (data as { id: string; unit_cost_minor_units: number; on_hand_qty: number; lot_code: string | null }[] | null)?.[0];
    return r ? { id: r.id, unitCost: r.unit_cost_minor_units, onHand: Number(r.on_hand_qty) || 0, code: r.lot_code, aliased } : null;
  };
  return (await pick(false)) ?? (await pick(true));
}
