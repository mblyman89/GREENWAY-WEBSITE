/**
 * POST /api/orders — guest pickup-order placement (no auth).
 *
 * SERVER-AUTHORITATIVE since Phase A (GAP H-1 / H-2):
 *   1. Every line is re-resolved + re-priced against the CURRENT published
 *      menu (src/lib/orders/order-pricing.ts). Client prices are a cross-check
 *      only; a mismatch beyond rounding returns 409 with the fresh totals so
 *      the storefront can refresh its cart.
 *   2. The WAC 314-55-095 sales-limit SOFT check runs at placement. An
 *      over-limit cart is still accepted as a pickup reservation but the order
 *      is flagged (limit_flag + limit_reasons) and the customer is told the
 *      quantity will be adjusted at pickup. The COMPLETION hard gate lives in
 *      the admin order action.
 *   3. The order is persisted via the service-role orders store (the anon
 *      insert RLS policies were dropped in migration 0096).
 *
 * NO online payment is captured — this is a pickup reservation; final
 * price/tax/limits are confirmed in store.
 */
import { NextResponse, after } from "next/server";
import { createOrder } from "@/lib/orders/orders-store";
import { notifyOrderPlaced } from "@/lib/orders/notify";
import { recordOrderNotifyFailure } from "@/lib/orders/notify-event";
import { queueOrderReceipt } from "@/lib/printing/printer-store";
import { getPosReceiptConfig } from "@/lib/pos/receipt-config-store";
import { discountEmailSectionHtml } from "@/lib/pos/receipt-discount-core";
import { resolveOrderDisplay } from "@/lib/orders/order-name-pool-core";
import { formatWebsiteCategory } from "@/lib/pos/category-taxonomy";
import { stripLicenseSuffix } from "@/lib/inventory/vendor-resolve-core";
import { repriceOrderLines, clientTotalsMatch } from "@/lib/orders/order-pricing";
import { evaluateCartWithSettings, logSalesLimitEvent } from "@/lib/compliance/sales-limits";
import type { NewOrderLineInput, PersistOrderInput } from "@/lib/orders/types";

export const runtime = "nodejs";

function asInt(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseLines(raw: unknown): NewOrderLineInput[] {
  if (!Array.isArray(raw)) return [];
  const lines: NewOrderLineInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const productName = asString(r.productName).trim();
    const quantity = asInt(r.quantity, 0);
    if (!productName || quantity <= 0) continue;
    lines.push({
      productId: asString(r.productId) || null,
      variantId: asString(r.variantId) || null,
      productName,
      brand: asString(r.brand) || null,
      variantLabel: asString(r.variantLabel) || null,
      quantity,
      priceMinorUnits: asInt(r.priceMinorUnits, 0),
      regularPriceMinorUnits:
        r.regularPriceMinorUnits == null ? null : asInt(r.regularPriceMinorUnits, 0),
    });
  }
  return lines;
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const firstName = asString(body.customerFirstName).trim();
  const rawLines = parseLines(body.lines);

  if (!firstName) {
    return NextResponse.json({ error: "A first name is required." }, { status: 400 });
  }
  if (rawLines.length === 0) {
    return NextResponse.json({ error: "The order has no items." }, { status: 400 });
  }

  // ── S-2a: SERVER-AUTHORITATIVE REPRICE ───────────────────────────────────
  // Resolve every line against the published menu, recompute discounts with
  // the shared engine, apply the cannabis price floor, and rebuild totals.
  const repriced = await repriceOrderLines(rawLines);
  if (!repriced.ok) {
    return NextResponse.json(
      { error: repriced.error, problems: repriced.problems },
      { status: repriced.status },
    );
  }

  // Cross-check the client's claimed totals. Beyond rounding tolerance =>
  // stale prices or a tampered payload; refuse with the fresh totals.
  const clientTotals = {
    subtotalMinorUnits: asInt(body.subtotalMinorUnits, 0),
    estimatedTaxMinorUnits: asInt(body.estimatedTaxMinorUnits, 0),
    totalMinorUnits: asInt(body.totalMinorUnits, 0),
  };
  if (!clientTotalsMatch(clientTotals, repriced.totals)) {
    return NextResponse.json(
      {
        error: "Prices changed while you were shopping. Please review your cart and try again.",
        freshTotals: repriced.totals,
      },
      { status: 409 },
    );
  }

  // ── S-1a: PLACEMENT SALES-LIMIT SOFT CHECK (WAC 314-55-095) ─────────────
  // Online guests are recreational by default (medical status is verified in
  // store). Over-limit carts are flagged — never silently accepted.
  let limitFlag = false;
  let limitReasons: string[] = [];
  try {
    const evaluation = await evaluateCartWithSettings(repriced.limitLines, "recreational");
    if (evaluation.blocked || evaluation.reasons.length > 0) {
      limitFlag = evaluation.reasons.length > 0;
      limitReasons = evaluation.reasons;
      if (limitFlag) {
        await logSalesLimitEvent(evaluation, { orderId: null, actorId: null });
      }
    }
  } catch (err) {
    // The soft check must never break placement; the completion hard gate
    // re-evaluates with full settings.
    console.error("[orders] placement limit check failed:", err);
  }

  const input: PersistOrderInput = {
    customerFirstName: firstName,
    customerLastName: asString(body.customerLastName).trim() || null,
    customerEmail: asString(body.customerEmail).trim() || null,
    customerPhone: asString(body.customerPhone).trim() || null,
    customerBirthday: asString(body.customerBirthday).trim() || null,
    customerNote: asString(body.customerNote).trim() || null,
    // SERVER-computed money — the client payload is never persisted.
    subtotalMinorUnits: repriced.totals.subtotalMinorUnits,
    estimatedTaxMinorUnits: repriced.totals.estimatedTaxMinorUnits,
    savingsMinorUnits: repriced.totals.savingsMinorUnits,
    totalMinorUnits: repriced.totals.totalMinorUnits,
    limitFlag,
    limitReasons,
    lines: repriced.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      productName: l.productName,
      brand: l.brand,
      variantLabel: l.variantLabel,
      category: l.category,
      quantity: l.quantity,
      priceMinorUnits: l.priceMinorUnits,
      regularPriceMinorUnits: l.regularPriceMinorUnits,
      // AN-1: per-unit grams snapshot (parsed from the variant label) so the
      // completion gate can meter WAC 314-55-095 limits on actual package
      // sizes instead of category defaults.
      unitGrams: l.unitGrams ?? null,
      // SLICE L4 — the volume the server's hard gate measures against the
      // 72 FLUID ounce cap.
      unitVolumeMl: l.unitVolumeMl ?? null,
      // SLICE 16: low-THC beverage snapshot so the pickup gate reaches the
      // SAME verdict the placement check did. Without it a legal low-THC
      // order is re-read as a normal liquid and blocked at the counter.
      lowThcLiquid: l.lowThcLiquid ?? null,
      unitThcMg: l.unitThcMg ?? null,
      // SLICE 17 — carried onto the stored line so the pickup completion gate
      // re-reads the sale-time classification instead of re-deriving it.
      otherwiseTaken: l.otherwiseTaken ?? null,
      unitsPerPackage: l.unitsPerPackage ?? null,
    })),
  };

  const result = await createOrder(input);

  if (!result) {
    // Either Supabase is not configured yet or the insert failed. The client
    // falls back to its local sessionStorage confirmation so checkout still
    // works during rollout.
    return NextResponse.json(
      { error: "Order could not be saved on the server." },
      { status: 503 },
    );
  }

  const itemCount = input.lines.reduce((sum, l) => sum + l.quantity, 0);
  const orderId = result.orderId;

  // SLICE 113: the customer-facing identity is the friendly pool name when one
  // was assigned, otherwise the unique GWY-XXXXXX number. Emails + the printed
  // receipt use this so the customer sees the same label everywhere.
  const displayLabel = resolveOrderDisplay(result.displayName, result.orderNumber);

  // GW-024: the notification + receipt work is scheduled with `after()`,
  // which keeps the serverless function alive PAST the response instead of
  // letting Vercel freeze it mid-fetch (the old fire-and-forget promises
  // could simply never run — no staff email, no queued receipt, no log).
  // The customer's response still returns immediately; failures still never
  // block checkout — but now they are LOGGED (GW-025) and a failed send
  // writes a visible warning onto the order's back-office timeline.
  after(async () => {
    try {
      // Discount transparency — the customer email explains the savings
      // with the owner's ONLINE settings. Best-effort: never blocks the email.
      let savingsHtml = "";
      try {
        const cfg = (await getPosReceiptConfig()).onlineDiscount;
        savingsHtml = discountEmailSectionHtml(
          repriced.lines.map((l) => ({
            productName: l.productName,
            quantity: l.quantity,
            regularUnitMinor: l.regularPriceMinorUnits,
            finalUnitMinor: l.priceMinorUnits,
            appliedLabel: l.appliedLabel ?? null,
            promoPercent: l.appliedPercent ?? null,
            atCostFloor: l.atCostFloor ?? null,
          })),
          cfg,
        );
      } catch (err) {
        console.error(`[orders/notify] ${displayLabel}: savings section skipped`, err);
      }
      const summary = await notifyOrderPlaced({
        savingsHtml,
        orderNumber: displayLabel,
        customerFirstName: input.customerFirstName,
        customerEmail: input.customerEmail ?? null,
        itemCount,
        totalMinorUnits: input.totalMinorUnits,
        // SLICE L-6: stated EXPLICITLY rather than left to the default.
        //
        // This route is the Greenway website checkout, so the value is
        // 'greenway' and nothing else. notifyOrderPlaced() already defaults to
        // DEFAULT_ORDER_ORIGIN ('greenway') when origin is omitted, so this
        // line changes no behaviour today. It is here because of what the
        // omission MEANT, which stopped being true in this slice.
        //
        // Until migration 0226, public.orders had no origin column at all
        // (verified: zero matches across the preceding 225 migrations). The
        // table was created in 0007 to hold website orders and had never held
        // anything else, so "this is a Greenway order" was not recorded
        // anywhere -- it was implied by the row existing. Omitting origin here
        // was therefore indistinguishable from asserting it.
        //
        // L-6 and L-7 put Leafly orders into that same table so staff work one
        // queue instead of two, and at that point the implication is false.
        // Leafly's Order API spec states that "Leafly will be the sole
        // originator of automated consumer facing communications related to
        // orders placed on the Leafly platform", so a Leafly order that reaches
        // this notifier looking like a website order would trigger a
        // confirmation email we are contractually forbidden to send -- and the
        // complaint would go to Leafly, not to us, so we would never find out.
        //
        // Naming it explicitly means the website path asserts its origin
        // instead of inheriting it, and any future path that forgets is a
        // visible omission rather than a silent inheritance of the wrong
        // answer. mayEmailCustomerForOrigin() in order-origin-core.ts is what
        // reads it, and it asks "is this origin explicitly PERMITTED?" so that
        // an unrecognised origin fails towards silence.
        origin: "greenway",
      });
      if (summary.logLine) console.log(summary.logLine);
      if (summary.orderEventNote) {
        await recordOrderNotifyFailure(orderId, summary.orderEventNote);
      }
    } catch (err) {
      console.error(`[orders/notify] ${result.orderNumber}: unexpected notify error`, err);
    }
  });

  // D-LIST-2 S4: a website customer who is not a loyalty member yet goes on
  // the loyalty sign-up list for the owner to approve (deduped against
  // members, the queue and repeat orders). Never blocks checkout.
  after(async () => {
    try {
      const { queueSignupForOrder } = await import("@/lib/loyalty/online-order-signup-store");
      const r = await queueSignupForOrder(orderId);
      if (r.queued) console.log(`[loyalty/online-order] ${result.orderNumber}: queued for approval`);
    } catch (err) {
      console.error(`[loyalty/online-order] ${result.orderNumber}: queue error`, err);
    }
  });

  // Receipt print queue (Slice 37). Only queues if a printer is configured
  // and auto-print is enabled. Same `after()` treatment: the insert can no
  // longer be dropped by a platform freeze, and a failure is logged.
  after(async () => {
    try {
      // SLICE L-36 - vendor + detailed POS type for the picker, from the
      // menu by the same product id the line stores. Enrichment only: an
      // empty map prints less, never blocks the ticket.
      const { loadMenuFactsByProductId } = await import("@/lib/pos/pickup-menu-facts");
      const menuFacts = await loadMenuFactsByProductId(input.lines.map((l) => l.productId ?? null));
      const jobId = await queueOrderReceipt({
        orderNumber: displayLabel,
        // The GWY number too, when the label is a fun name, so either can be
        // typed or scanned into the register's Online Orders search.
        orderRef: result.orderNumber,
        orderId,
        placedAt: new Date().toISOString(),
        customerName: [input.customerFirstName, input.customerLastName ?? ""]
          .join(" ")
          .trim(),
        customerPhone: input.customerPhone ?? null,
        lines: input.lines.map((l) => ({
          productName: l.productName,
          brand: l.brand ?? null,
          variantLabel: l.variantLabel ?? null,
          quantity: l.quantity,
          priceMinorUnits: l.priceMinorUnits,
        })),
        // VRETTI SLICE: the pickup receipt is now rendered in the register's
        // style, which prints a per-item detail line (brand, size, potency,
        // the deal that saved them money) and itemizes the cannabis excise
        // separately from retail sales tax as RCW 69.50.535(1)(a) requires.
        // All of this is data the server ALREADY computed and persisted above
        // — it was simply being dropped at this boundary. Positionally
        // aligned with `lines`.
        lineExtras: input.lines.map((l, i) => {
          // The deal label/percent are not persisted on the order row, so
          // they come from the server reprice (positionally aligned: the
          // persisted lines are a 1:1 map of repriced.lines).
          const pricedLine = repriced.lines[i];
          const facts = l.productId ? menuFacts.get(l.productId) : undefined;
          const regular = l.regularPriceMinorUnits ?? null;
          const discount =
            typeof regular === "number" && regular > l.priceMinorUnits ? (regular - l.priceMinorUnits) * l.quantity : null;
          const slug = l.category ?? facts?.category ?? null;
          return {
            category: l.category ?? null,
            regularPriceMinorUnits: regular,
            unitGrams: l.unitGrams ?? null,
            unitThcMg: l.unitThcMg ?? null,
            vendor: facts?.vendorName ? stripLicenseSuffix(facts.vendorName) : null,
            inventoryType: facts?.inventoryType ?? null,
            categoryLabel: slug ? formatWebsiteCategory(slug) : null,
            lineDiscountMinorUnits: discount,
            appliedLabel: pricedLine?.appliedLabel ?? null,
            appliedPercent: pricedLine?.appliedPercent ?? null,
            atCostFloor: pricedLine?.atCostFloor ?? null,
          };
        }),
        subtotalMinorUnits: input.subtotalMinorUnits,
        savingsMinorUnits: input.savingsMinorUnits,
        estimatedTaxMinorUnits: input.estimatedTaxMinorUnits,
        totalMinorUnits: input.totalMinorUnits,
        customerNote: input.customerNote ?? null,
        itemCount,
        // SLICE L-10. Stated, not inherited. The receipt now prints its origin
        // line from this value, and the two origins must be tellable apart on
        // paper -- the owner asked for exactly that in the L-9 recon. The
        // default would be correct here, but a silent default is also how the
        // NEXT path to print a receipt ends up claiming to be the website.
        origin: "greenway",
      });
      if (jobId) console.log(`[orders/receipt] ${result.orderNumber}: print job ${jobId} queued`);
    } catch (err) {
      console.error(`[orders/receipt] ${result.orderNumber}: receipt queueing failed`, err);
    }
  });

  // Allowlist the guest-facing fields — the internal orders.id stays server
  // side; publicToken is the ONLY guest credential.
  //
  // SLICE 23: this returns `displayLabel`, NOT `result.orderNumber`. The
  // emailed confirmation (notifyOrderPlaced, above) and the printed receipt
  // (queueOrderReceipt, above) both already used displayLabel, but this one
  // response handed the raw GWY-XXXXXX back to the browser — so the customer
  // read a fun name in their inbox and a different, machine-looking number on
  // the confirmation page for the SAME order. resolveOrderDisplay already
  // falls back to order_number whenever no pool name was assigned, so this can
  // never show a blank: it is the same one rule every other surface uses.
  // GET /api/orders/[token] (:33) already resolved it correctly; only the
  // POST path disagreed.
  const publicResult = {
    orderNumber: displayLabel,
    publicToken: result.publicToken,
  };

  return NextResponse.json(
    {
      ...publicResult,
      // Surface the placement soft-check so the storefront can show the
      // polite "we'll adjust at pickup" note (S-1a).
      limitFlag,
      limitReasons,
      totals: repriced.totals,
      // Discount transparency — the server's per-line deal facts
      // (positionally aligned with the submitted lines). The server is the
      // only side that knows the cost floor, so the confirmation page uses
      // these to explain a capped deal. Display only; no cost is exposed.
      lineDeals: repriced.lines.map((l) => ({
        appliedLabel: l.appliedLabel ?? null,
        appliedPercent: typeof l.appliedPercent === "number" ? l.appliedPercent : null,
        atCostFloor: l.atCostFloor === true,
      })),
    },
    { status: 201 },
  );
}
