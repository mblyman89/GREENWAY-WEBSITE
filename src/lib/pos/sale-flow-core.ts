/**
 * src/lib/pos/sale-flow-core.ts  (POS Slice B6)
 *
 * PURE cart + pricing logic for the register's guided sale flow. No React,
 * no DB, no server-only — the SAME modules the server trusts do the math on
 * the device, so an offline sale prices IDENTICALLY to a website order:
 *
 *   - Discounts: the shared pure promotions engine (`computePromotions`) over
 *     the back office's PUBLISHED rules — the employee never does discount
 *     math (mirrors order-pricing.ts line for line, including the statutory
 *     cannabis price floor RCW 69.50.357 and the CCRS acquisition-cost floor).
 *   - Totals: `computeOrderTotals` — the single source of tax truth
 *     (37% excise + 9.3% sales backed out of tax-inclusive prices).
 *   - Limits: `evaluateCart` (WAC 314-55-095) with the owner's saved settings.
 *   - Tender: `computeCashChange` (cash-only launch).
 *   - Payload: `validateSalePayload` runs BEFORE enqueue so a malformed sale
 *     can never enter the offline queue.
 */

import type { PromoSchedule } from "./register-promo-day-core";
import {
  computePromotions,
  lineCostFloor,
  type EngineCartLine,
  type EngineRule,
} from "@/lib/promotions/discount-engine-core";
import {
  assertCannabisLineSellable,
  clampCannabisUnitPrice,
  computeOrderTotals,
  type OrderTotals,
} from "@/lib/orders/order-pricing-core";
import {
  evaluateCart,
  type LimitCartLine,
  type LimitEvaluation,
  type LimitProfile,
} from "@/lib/compliance/sales-limits-core";
import type { SalesHoursWindow } from "@/lib/compliance/sales-hours-core";
import { clampToStock } from "@/lib/pos/stock-ceiling-core";
// SLICE 18B — classification search keywords, so a budtender can find a
// suppository or a low-THC beverage by typing what it IS. Safe to import as a
// value: classification-search-core depends only on sales-limits-core (already
// imported above) and imports nothing from this module, so no runtime cycle.
import { classificationSearchText } from "@/lib/pos/classification-search-core";
// Type-only (erased at compile time) — medical-pos-core imports PricedSaleLine
// from this module, so a VALUE import here would create a runtime cycle.
import type { PosMedicalConfig } from "./medical-pos-core";
import type { PosReceiptConfig } from "./receipt-config-core";
import type { PosReturnPolicyConfig } from "./return-policy-core";
import { roundCashDue, type PosCashRoundingConfig } from "./cash-rounding-core";
// Type-only (erased at compile time) — no runtime cycle with scan-required-core.
import type { PosScanRequiredConfig } from "./scan-required-core";
import type { PosDrawerOnSaleConfig } from "./drawer-on-sale-core";
// Type-only — special-discount-core is pure (SLICE 28); the settings ride the
// bundle so the register offers the programs OFFLINE with the saved rates.
import type { SpecialDiscountSetting } from "@/lib/discounts/special-discount-core";
// AN-1 — pure per-variant grams helpers (no cycle: variant-grams-core imports nothing from here).
import { lineGramsFromUnit } from "./variant-grams-core";
// SLICE L4 — the volume basis (pure; no cycle).
import { lineVolumeMl } from "@/lib/compliance/liquid-volume-core";
import {
  computeCashChange,
  validateSalePayload,
  POS_DISPLAY_NAME_MAX_LEN,
  type PosSaleLine,
  type PosSalePayload,
} from "./sale-event-core";

// ---------------------------------------------------------------------------
// The menu bundle the device downloads (GET /api/pos/menu)
// ---------------------------------------------------------------------------

/** One sellable variant, flattened for the register. Prices tax-inclusive minor units. */
export type PosMenuProduct = {
  productId: string;
  variantId: string;
  name: string;
  brand: string | null;
  /** Primary category slug (drives tax divisor + limit bucket). */
  category: string;
  /** Lowercased category tokens for promotion matching (filter categories preferred). */
  categories: string[];
  variantLabel: string | null;
  /** Regular (pre-discount) tax-inclusive unit price. */
  regularPriceMinor: number;
  /** Weighted-average acquisition cost when known (CCRS cost floor). */
  costMinorUnits: number | null;
  inventoryStatus: "in-stock" | "low-stock" | "unavailable";
  /**
   * AN-1 — grams ONE unit of this variant weighs, parsed from the variant
   * label server-side (gramsFromVariantLabel: "3.5g" → 3.5, "1oz" → 28).
   * null/absent = unknown → the limit meter falls back to the owner's
   * per-category default, exactly as before AN-1. Optional so bundles
   * cached before AN-1 still parse.
   */
  unitGrams?: number | null;
  /**
   * SLICE L4 — millilitres ONE unit of this variant contains, from the
   * L3-plumbed net_volume_ml or (failing that) the variant label. This is the
   * figure the 72 FLUID ounce cap is enforced against; the unitGrams regex
   * above matches only g|oz, so before L4 a 1.5 L bottle had no measure at
   * all and 72 of them fit. Optional so bundles cached before L4 still parse:
   * absent = unknown, and the engine uses the weight-carried basis.
   */
  unitVolumeMl?: number | null;
  /**
   * SLICE 16 — the low-THC beverage classification, carried from the published
   * menu so the register's limit meter can route a qualifying drink out of the
   * 72 oz liquid bucket and into the 200 mg THC bucket
   * (WAC 314-55-095(1)(d)(i)(E)+(F)).
   *
   * Optional so bundles cached before SLICE 16 still parse: absent = not
   * classified = counted as a NORMAL liquid, which is the fail-safe direction.
   * An old device bundle can therefore only ever be over-restrictive.
   */
  lowThcLiquid?: boolean | null;
  /**
   * SLICE 16 — mg of active delta-9 THC in ONE INDIVIDUAL SELLABLE UNIT (one
   * can). Not per serving, not per package. A 4-pack of 4 mg cans has
   * unitThcMg = 4 and rings as four units.
   */
  unitThcMg?: number | null;
  /**
   * SLICE 17 — "otherwise taken into the body" (WAC 314-55-010(40)), i.e. a
   * suppository. Routes this line to the TEN UNIT bucket.
   *
   * Optional so bundles cached before SLICE 17 still parse. But note the
   * fail-safe INVERTS versus lowThcLiquid: an old bundle missing this flag
   * counts a suppository as a normal liquid, which is PERMISSIVE, not
   * restrictive. Re-sync the device bundle after intake classification.
   */
  otherwiseTaken?: boolean | null;
  /**
   * Fix Phase 1.6b (G-24, D36): the earliest expiry date (YYYY-MM-DD) of an
   * Active lot of this product that is past its date and still has stock.
   * Only for the WARNING kinds; expired edibles, liquid edibles, tinctures,
   * capsules and RSO are left out of the bundle entirely. Absent = none.
   */
  expiredSince?: string | null;
  /**
   * SLICE 17 — individual consumable items in one package (RCW 69.50.101).
   * A box of six suppositories is 6 and rings as six units.
   */
  unitsPerPackage?: number | null;
  /**
   * B32 — variant-level units remaining from the published menu, when known.
   * null = unknown (items sold at the item price without explicit variants);
   * optional so bundles cached before B32 still parse (undefined = unknown).
   * Warnings only — the B19 decrement + completion gate are the authority.
   */
  unitsLeft?: number | null;
  /**
   * register-sell-all-back-office-stock - extra words the search matches:
   * the back office lot product names (Cultivera names) and the strain,
   * minus what the card name already says. Search only; never displayed.
   */
  searchText?: string;
  /**
   * register-sell-everything-fix-later - true when the register sells this
   * line straight from a stocked LOT that has no menu product yet (priced at
   * the store's 2x-cost auto price, category from the lot). The lot is on the
   * back office "Fix later" list. Optional: absent = a normal menu line.
   */
  fixLater?: boolean;
  /**
   * B42 — product-info facts for the on-demand detail card. SENSORY/
   * descriptive only (no effects/medical claims — website posture). ALL
   * optional so bundles cached before B42 still parse; missing facts are
   * simply omitted from the card. Descriptions are trimmed server-side
   * (product-info-core.trimDescription) so the cached bundle stays small.
   */
  strainType?: string | null;
  thc?: string | null;
  cbd?: string | null;
  terpenes?: string[];
  description?: string | null;
  /**
   * R29 - the cannabinoid profile of mg-dosed products (edibles, drinks,
   * tinctures, topicals), resolved server-side by the SAME function the
   * website card uses (cannabinoid-profile-core resolvePackageMg), so the
   * budtender reads exactly what the shopper read. Shipped ONLY for those
   * four categories (bundle stays small). All optional: a bundle cached
   * before R29 parses and the card falls back to the thc/cbd strings.
   */
  ratioLabel?: string | null;
  servingsPerPack?: number | null;
  mgPerServing?: number | null;
  /** Per-PACKAGE mg in display order (THC, CBD, CBG, CBN, CBC, CBDV, THCV). */
  cannabinoidsMg?: { type: string; mg: number }[];
};

/** Owner's sales-limit settings as shipped to the device. */
export type PosLimitSettings = {
  enforce: boolean;
  hardBlock: boolean;
  rec: LimitProfile;
  med: LimitProfile;
  unitGrams: Record<string, number>;
};

export type PosMenuBundle = {
  products: PosMenuProduct[];
  /**
   * Active PUBLISHED promotion rules at DOWNLOAD time. Kept for older
   * registers; current registers price with `promoSchedule` instead (D133).
   */
  rules: EngineRule[];
  /**
   * D133 — EVERY published promotion with its weekday / date window, so the
   * register chooses today's deals itself at sale time from the Pacific clock
   * (register-promo-day-core rulesForSale). A bundle cached overnight then
   * prices Monday with Monday's deals. Optional: a bundle downloaded before
   * D133 lacks it and is trusted only on its own download day.
   */
  promoSchedule?: PromoSchedule;
  /**
   * D133 — set ON-DEVICE (never by the server): the Pacific day `rules` were
   * chosen for by withTodaysPromotions. Rides each sale as promoDayKey.
   */
  promoDayKey?: string;
  limits: PosLimitSettings;
  hours: SalesHoursWindow;
  /**
   * Medical-sale config (POS B8): endorsement status, the WAC 314-55-090(6)
   * excise sunset, and the durable DOH 246-70 registry (productId → category)
   * so applyMedicalPricing runs OFFLINE with the gate's exact inputs.
   * Optional so a bundle cached before B8 still parses; the register treats
   * a missing block as "medical path unavailable — refresh the menu".
   */
  medical?: PosMedicalConfig;
  /**
   * Receipt customization (POS B13) — the owner's header/address/footer and
   * display toggles, so OFFLINE sales print the customized receipt. Optional
   * so a bundle cached before B13 still parses; the register falls back to
   * the pure defaults in receipt-config-core.
   */
  receipt?: PosReceiptConfig;
  /**
   * Fix 6F (G-67/G-68) — the owner's return policy (loyalty-only toggle,
   * window days, non-returnable product types). Optional so an older cached
   * bundle still parses; the register normalizes a missing block to the
   * defaults (anyone with the receipt, 7 days, all types).
   */
  returnPolicy?: PosReturnPolicyConfig;
  /**
   * D198 — the owner's ATM-drop settings (enabled, ATM terminal id, witness policy, max $20s per
   * drop). Optional so an older cached bundle still parses; the register normalizes a missing block
   * to the defaults (normalizeAtmDropSettings).
   */
  atmDrop?: unknown;
  /**
   * D241 — the owner's register switches (browser registers, swap approval).
   * Optional so an older cached bundle still parses; the register normalizes
   * a missing block to today's behaviour (normalizeRegisterSwitches).
   */
  registerSwitches?: unknown;
  /**
   * Loyalty program facts the device needs OFFLINE (POS B14): the earn rate
   * for the receipt's points ESTIMATE (authoritative accrual happens
   * server-side at completion via orders.customer_id — never on-device).
   * Optional so pre-B14 cached bundles still parse.
   */
  loyalty?: {
    pointsPerDollar: number;
    /*
     * D137 (owner 2026-11-02): the $0.10-per-point cash value is RETIRED, so
     * the bundle no longer carries pointValueMinor / minRedeemPoints. The
     * rewards (150 pts = 10% off, 300 pts = 25% off) are fixed in
     * loyalty-reward-core and compiled into the register. An OLDER register
     * app that still looks for pointValueMinor finds none and hides its old
     * "Redeem all points" button until the app is rebuilt.
     */
  };
  /**
   * Barcode index (POS B23): normalized package barcode (lot code / CCRS
   * external id, lowercased) → the stable POS product key, built server-side
   * from ACTIVE inventory lots so keyboard-wedge scanning works OFFLINE.
   * Optional so pre-B23 cached bundles still parse; without it, scanning
   * falls back to exact product-key matches only.
   */
  barcodes?: Record<string, string>;
  /**
   * register-scan-exact-size: normalized package barcode -> the variant id(s)
   * that package IS, proven server-side from its own lot (0294 size link,
   * receiving `-onboarded` variant, or package weight). One id = add that
   * size with no pick. Built from the same stocked lots as `barcodes`.
   * Optional so older cached bundles still parse (they keep the size pick).
   */
  barcodeSizes?: Record<string, string[]>;
  /**
   * register-scan-exact-size: normalized package barcode -> why it is
   * refused. The package's own size is proven but not on the register
   * (recalled, expired, unpriced or removed); nothing is added and the other
   * sizes are NEVER offered in its place.
   */
  barcodeRefusals?: Record<string, string>;
  /**
   * register-scan-fixes (B): normalized barcode -> every product key it is on.
   * These codes are left OUT of `barcodes` (an ambiguous code must never add a
   * product by itself); the register offers only these products to pick from.
   * Optional so older cached bundles still parse (they fall back to search).
   */
  ambiguousBarcodes?: Record<string, string[]>;
  /**
   * Cash-rounding policy (POS B33): the owner's penny-elimination choice
   * (off / nearest / up / down), shipped with the bundle so OFFLINE sales
   * round the amount due exactly like online ones. Optional so pre-B33
   * cached bundles still parse; a missing block means "off" (exact pennies).
   */
  rounding?: PosCashRoundingConfig;
  /**
   * Scan-required register mode (POS B41): when enabled, cannabis items must
   * be SCANNED at the register (manual tile taps blocked; manager PIN lifts
   * it for one sale). Rides the bundle so OFFLINE registers keep enforcing
   * the cached policy. Optional so pre-B41 cached bundles still parse; a
   * missing block means OFF.
   */
  scanRequired?: PosScanRequiredConfig;
  /**
   * R-DRAWER-1: how the cash drawer opens after a cash sale (with a printed
   * receipt, or without one). Optional so older cached bundles still parse;
   * missing means "with a printed receipt".
   */
  drawerOnSale?: PosDrawerOnSaleConfig;
  /**
   * Special-discount program settings (SLICE 28): the owner's saved
   * employee/industry/veteran rates + on/off switches, shipped with the
   * bundle so the register offers the programs OFFLINE with the exact saved
   * percentages (availableSpecialDiscounts filters to enabled ones
   * on-device). Optional so pre-SLICE-28 cached bundles still parse; a
   * missing block hides the special-discount panel until the next refresh.
   * The sync re-verifies kind, rate, and program rules server-side, so a
   * stale cached rate can never make an off-book discount stick.
   */
  specialDiscounts?: SpecialDiscountSetting[];
  /** ISO timestamp of the download (staleness display on-device). */
  fetchedAt: string;
};

// ---------------------------------------------------------------------------
// Cart operations
// ---------------------------------------------------------------------------

export type PosCartEntry = { product: PosMenuProduct; quantity: number };

export const MAX_LINE_QUANTITY = 99;

/**
 * SLICE 14 — on-hand enforcement.
 *
 * These two functions are the ONLY way a quantity changes in the cart. Recon
 * (docs/slice-13-recon-stock-and-reset.md §1.3) traced all seven entry points
 * — tile taps on both grids, manualAdd, the search-box barcode path, the
 * global wedge scan, and the +/− steppers — and every one funnels through
 * here. Enforcing at this choke point is what makes the guarantee complete
 * rather than a game of whack-a-mole, and it means the Socket scanner landing
 * in Slice 12 inherits the protection for free.
 *
 * The owner's report: a tile read "1 LEFT", he tapped it twice, and both
 * units went in. Before this slice the only ceiling here was MAX_LINE_QUANTITY
 * (99) — `product.unitsLeft` was in scope on the very next line and never
 * consulted.
 *
 * `clampToStock` owns the judgement about WHICH counts are trustworthy
 * (unknown/null/undefined/corrupt = unlimited, so custom sales and
 * website-order carts keep working). See stock-ceiling-core.ts.
 */

/** Add one unit of a product (merging with an existing line for the same variant). */
export function addToCart(
  cart: PosCartEntry[],
  product: PosMenuProduct,
  /** Staff override lifts the stock ceiling for this action (never the 99 cap). */
  override: boolean = false,
): PosCartEntry[] {
  const existing = cart.find((e) => e.product.variantId === product.variantId);
  if (existing) {
    const next = clampToStock(existing.quantity + 1, product.unitsLeft, override).quantity;
    // Refused (already at the ceiling): return the cart UNCHANGED, and
    // crucially the same array reference, so React does not re-render and the
    // UI can tell "nothing happened" from "something happened".
    if (next === existing.quantity) return cart;
    return cart.map((e) => (e.product.variantId === product.variantId ? { ...e, quantity: next } : e));
  }
  // A brand-new line still has to clear the ceiling: a known-zero variant must
  // never create a line at all, or the cart would hold something unsellable
  // that the tender gate then refuses.
  const first = clampToStock(1, product.unitsLeft, override).quantity;
  if (first <= 0) return cart;
  return [...cart, { product, quantity: first }];
}

/** Set a line's quantity; 0 (or less) removes the line. */
export function setCartQuantity(
  cart: PosCartEntry[],
  variantId: string,
  quantity: number,
  /** Staff override lifts the stock ceiling for this action (never the 99 cap). */
  override: boolean = false,
): PosCartEntry[] {
  const entry = cart.find((e) => e.product.variantId === variantId);
  // Math.floor is preserved from the original for negative inputs; clampToStock
  // truncates and floors at 0, and q <= 0 still means "remove the line" so the
  // trash button (setCartQuantity(cart, id, 0)) behaves exactly as before.
  const requested = Math.min(MAX_LINE_QUANTITY, Math.floor(quantity));
  if (requested <= 0) return cart.filter((e) => e.product.variantId !== variantId);
  const q = entry ? clampToStock(requested, entry.product.unitsLeft, override).quantity : requested;
  if (q <= 0) return cart.filter((e) => e.product.variantId !== variantId);
  if (entry && entry.quantity === q) return cart; // no-op: keep the reference stable
  return cart.map((e) => (e.product.variantId === variantId ? { ...e, quantity: q } : e));
}

/**
 * Case-insensitive token search over name / brand / category / variant label,
 * PLUS (SLICE 18B) the product's sales-limit classification keywords.
 *
 * The classification tail is what lets a budtender type "suppository" or
 * "low thc" and actually find those products. Before 18B the register CARRIED
 * the flags (they ride in the menu bundle for the limit meter) but offered no
 * way to search them, so the only products findable by those words were the
 * ones whose vendor happened to put the word in the product name.
 *
 * Strictly additive: classificationSearchText() returns "" for any product the
 * register would not actually route to a special bucket, so an ordinary
 * product's haystack is byte-for-byte what it was before — every pre-existing
 * query returns exactly the same rows. And because the keywords come from the
 * register's own qualifiesAs* predicates, the words a budtender searches and
 * the bucket the limit meter uses are the SAME fact, never two opinions.
 */
export function searchProducts(products: PosMenuProduct[], query: string): PosMenuProduct[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return products;
  return products.filter((p) => {
    const classification = classificationSearchText(p);
    const hay = `${p.name} ${p.brand ?? ""} ${p.category} ${p.variantLabel ?? ""}${
      classification ? ` ${classification}` : ""
    }${p.searchText ? ` ${p.searchText}` : ""}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

// ---------------------------------------------------------------------------
// Pricing — identical to the website's server-side reprice (order-pricing.ts)
// ---------------------------------------------------------------------------

export type PricedSaleLine = PosSaleLine & {
  brand: string | null;
  variantLabel: string | null;
  appliedLabel?: string;
  /** Discount transparency (receipt display only, never synced). */
  appliedPercent?: number;
  /** The cost / statutory floor raised this line above the deal price. */
  atCostFloor?: boolean;
  /**
   * AN-1 — per-UNIT grams carried from the menu variant (null = unknown).
   * Drives the register's limit meter AND rides the sale payload so the
   * synced order snapshots the true weight for the server's hard gate.
   */
  unitGrams?: number | null;
  /**
   * SLICE L4 — per-UNIT millilitres carried from the menu card (null =
   * unknown). This is what makes the 72 FLUID ounce cap enforceable: the
   * variant label's weight regex matches only g|oz, so a 1.5 L bottle
   * produced NO unitGrams and fell back to a 28 g default, letting 72 of them
   * through. Same shape and same null-means-unknown rule as unitGrams above.
   */
  unitVolumeMl?: number | null;
  /**
   * SLICE 16 — the low-THC beverage classification, carried from the menu card
   * so limitLinesFor() can route this line to the 200 mg THC bucket. Absent =
   * not classified = normal liquid.
   */
  lowThcLiquid?: boolean | null;
  /** SLICE 16 — mg of active delta-9 THC in one sellable unit. */
  unitThcMg?: number | null;
  /** SLICE 17 — the otherwise-taken classification, carried from the menu
   *  card so limitLinesFor() can route this line to the ten-unit bucket. */
  otherwiseTaken?: boolean | null;
  /** SLICE 17 — individual items per package (a box of six is 6). */
  unitsPerPackage?: number | null;
};

export type PriceCartResult = {
  lines: PricedSaleLine[];
  totals: OrderTotals;
  /** Lines that cannot be sold at the computed price (RCW 69.50.357 floor). */
  problems: string[];
};

/**
 * Price the cart with the shared promotions engine + statutory floors.
 * Mirrors repriceOrderLines: best promo per line, then
 * unit = max(statutoryClamp, min(costFloor, regular)) with regular > 0.
 */
export function priceCart(cart: PosCartEntry[], rules: EngineRule[], saleDay: string): PriceCartResult {
  const engineLines: EngineCartLine[] = cart.map((e) => ({
    lineId: e.product.variantId,
    regularPriceMinorUnits: e.product.regularPriceMinor,
    quantity: e.quantity,
    categories: e.product.categories.length
      ? e.product.categories.map((c) => c.toLowerCase())
      : [e.product.category.toLowerCase()],
    brand: e.product.brand,
    productKey: e.product.productId,
    variantLabel: e.product.variantLabel,
    costMinorUnits: e.product.costMinorUnits,
  }));
  const byLine = new Map(engineLines.map((l) => [l.lineId, l]));
  const discount = computePromotions(engineLines, rules);
  const discountByLine = new Map(discount.lines.map((l) => [l.lineId, l]));

  const lines: PricedSaleLine[] = [];
  const problems: string[] = [];
  for (const entry of cart) {
    const d = discountByLine.get(entry.product.variantId);
    const regular = entry.product.regularPriceMinor;
    const rawUnit = d ? d.unitPriceMinorUnits : regular;
    const statutory = clampCannabisUnitPrice(entry.product.category, rawUnit, regular);
    const input = byLine.get(entry.product.variantId);
    const costFloor = input ? lineCostFloor(input) : 0;
    const unit = regular > 0 ? Math.max(statutory, Math.min(costFloor, regular)) : statutory;
    const sellable = assertCannabisLineSellable({
      category: entry.product.category,
      unitPriceMinorUnits: unit,
    });
    if (!sellable.ok) {
      problems.push(
        `${entry.product.name}${entry.product.variantLabel ? ` (${entry.product.variantLabel})` : ""}: ${sellable.reason}`,
      );
      continue;
    }
    lines.push({
      productId: entry.product.productId,
      productName: entry.product.variantLabel
        ? `${entry.product.name} (${entry.product.variantLabel})`
        : entry.product.name,
      category: entry.product.category,
      quantity: entry.quantity,
      unitPriceMinor: unit,
      regularPriceMinor: regular,
      // POS B20: exact variant identity travels with the line so the synced
      // order can decrement inventory precisely and CCRS resolves per-line.
      variantId: entry.product.variantId,
      brand: entry.product.brand,
      variantLabel: entry.product.variantLabel,
      appliedLabel: d?.appliedLabel,
      ...(d && d.appliedLabel ? { appliedPercent: d.appliedPercent } : {}),
      // D133: which promotion priced this line (the sync checks it was running that day).
      ...(d && d.appliedLabel && d.appliedRuleId ? { promoRuleId: d.appliedRuleId } : {}),
      ...(d && d.appliedLabel && (d.atCostFloor || unit > rawUnit) ? { atCostFloor: true } : {}),
      // AN-1: true per-unit weight from the bundle (null/absent = unknown).
      unitGrams: entry.product.unitGrams ?? null,
      // SLICE L4: per-unit millilitres travel with the line so the register's
      // limit meter can measure a bottle by VOLUME instead of guessing 28 g.
      unitVolumeMl: entry.product.unitVolumeMl ?? null,
      // SLICE 16: the low-THC beverage classification travels with the line.
      lowThcLiquid: entry.product.lowThcLiquid ?? null,
      unitThcMg: entry.product.unitThcMg ?? null,
      // SLICE 17: the otherwise-taken classification travels with the line.
      otherwiseTaken: entry.product.otherwiseTaken ?? null,
      unitsPerPackage: entry.product.unitsPerPackage ?? null,
    });
  }

  const totals = computeOrderTotals(
    lines.map((l) => ({
      category: l.category,
      quantity: l.quantity,
      unitPriceMinorUnits: l.unitPriceMinor,
      regularPriceMinorUnits: l.regularPriceMinor,
    })),
    saleDay,
  );
  return { lines, totals, problems };
}

// ---------------------------------------------------------------------------
// Sales-limit meter (WAC 314-55-095) with the owner's settings semantics
// ---------------------------------------------------------------------------

export type LimitJudgement = {
  evaluation: LimitEvaluation;
  /** True = the sale MUST NOT proceed (enforcement on + hard block on). */
  blocked: boolean;
  /** True = exceeded but the owner runs soft warnings (still surfaced loudly). */
  softWarning: boolean;
};

export function judgeLimits(
  lines: LimitCartLine[],
  customerType: "recreational" | "medical",
  settings: PosLimitSettings,
): LimitJudgement {
  const profile = customerType === "medical" ? settings.med : settings.rec;
  const evaluation = evaluateCart(lines, customerType, {
    ...profile,
    unitGrams: settings.unitGrams,
  });
  if (!settings.enforce) return { evaluation, blocked: false, softWarning: false };
  return {
    evaluation,
    blocked: evaluation.blocked && settings.hardBlock,
    softWarning: evaluation.blocked && !settings.hardBlock,
  };
}

/** Limit lines for a priced cart (category snapshot drives the bucket).
 * AN-1: when the variant's true per-unit weight is known, the WHOLE-LINE
 * grams ride along (lineGrams honors an explicit total over the category
 * default) — a 7 g jar finally counts as 7 g on the register meter. */
export function limitLinesFor(lines: PricedSaleLine[]): LimitCartLine[] {
  return lines.map((l) => {
    const grams = lineGramsFromUnit(l.unitGrams, l.quantity);
    // SLICE L4 — the LINE's total millilitres. Only set when a real per-unit
    // volume is known; otherwise it is omitted entirely so lineMl() falls back
    // to the weight-carried basis rather than reading an absent volume as 0
    // (which would make the line free of the limit).
    const volumeMl = lineVolumeMl(l.unitVolumeMl, l.quantity);
    return {
      category: l.category,
      quantity: l.quantity,
      ...(grams !== null ? { grams } : {}),
      ...(volumeMl !== null && volumeMl > 0 ? { volumeMl } : {}),
      // SLICE 16 — the low-THC beverage classification. The engine's
      // qualifiesAsLowThcLiquid() demands `lowThcLiquid === true` AND a valid
      // per-unit mg at or under 4, so passing these through unconditionally is
      // safe: anything missing or malformed falls back to the 72 oz liquid
      // bucket. Note the grams above STILL ride along — a qualifying line
      // simply never consumes them, because (E) and (F) are alternatives.
      lowThcLiquid: l.lowThcLiquid ?? null,
      unitThcMg: l.unitThcMg ?? null,
      // SLICE 17 — the otherwise-taken classification. qualifiesAsOtherwise
      // Taken() demands `otherwiseTaken === true` AND a topical/liquid-bucket
      // category, so passing these through unconditionally is safe. As with
      // the low-THC carve-out the grams STILL ride along; a qualifying line
      // simply never consumes them, because the item count is the limit.
      otherwiseTaken: l.otherwiseTaken ?? null,
      unitsPerPackage: l.unitsPerPackage ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Sale payload assembly — validated BEFORE it may enter the offline queue
// ---------------------------------------------------------------------------

export type BuildSaleArgs = {
  lines: PricedSaleLine[];
  totals: OrderTotals;
  tenderedMinor: number;
  drawerSessionId: string;
  /**
   * Register S5 — employee pay-later. When set, the sale is recorded as
   * paymentMethod "employee_tab": no cash tender, change or rounding (the
   * drawer never sees it); tenderedMinor is ignored.
   */
  employeeTab?: { employeeId: string };
  /**
   * Present when this sale was started from a website pickup order loaded into
   * the register: the source order's UUID. Forwarded verbatim into the payload
   * so the sync supersedes the website order ONLY when this register sale
   * completes (no supersede-on-load data loss). Omitted for walk-in sales.
   */
  sourceOrderId?: string;
  /** Fix Phase 1.6b (G-24): the budtender acknowledged an expired (warning) item. */
  expiredWarningAck?: boolean;
  idVerification: { method: "scan" | "manual"; manualEventUuid?: string };
  /**
   * Present on MEDICAL sales (B9): the captured recognition card, the client
   * UUID of its already-enqueued medical_card_capture event, and the savings
   * passed through by applyMedicalPricing. validateSalePayload enforces the
   * structure (including the MCR attestation) before the queue accepts it.
   */
  medical?: PosSalePayload["medical"];
  /**
   * Present when a loyalty member was attached at the register (B14): the
   * customers.id + display label the server's member lookup returned. The
   * sync writes orders.customer_id so the EXISTING completion accrual earns
   * the points; the device only estimates for the receipt.
   */
  loyalty?: PosSalePayload["loyalty"];
  /**
   * Present when a loyalty REDEMPTION CODE was applied at the register
   * (Task AM-B): the /api/pos/loyalty route issued (or looked up) the code
   * and computed the per-line spread server-side; the reduced prices already
   * live in `lines` (each reduced line carries loyaltyDiscountMinor).
   * validateSalePayload enforces block/line coherence before the queue
   * accepts the sale; the sync claims the code atomically.
   */
  loyaltyRedemption?: PosSalePayload["loyaltyRedemption"];
  /**
   * Present when a SPECIAL discount program (employee / industry / veteran,
   * SLICE 28) was applied at the register: the program facts + the applied
   * total. The reduced prices already live in `lines` (each reduced line
   * carries specialDiscountMinor, stamped by applySpecialDiscountToLines).
   * validateSalePayload enforces block/line coherence AND the program's
   * structural rules before the queue accepts the sale; the sync re-validates
   * and records the use.
   */
  specialDiscount?: PosSalePayload["specialDiscount"];
  /**
   * Cash-rounding policy from the bundle (POS B33). When set and the mode
   * rounds this total, the customer owes the ROUNDED due amount: change is
   * computed against it and the payload carries the auditable `rounding`
   * block. totalMinor/subtotalMinor/taxMinor stay PRE-ROUNDED per WA DOR
   * interim guidance (tax on the original price).
   */
  rounding?: PosCashRoundingConfig;
  /**
   * SLICE 23 — the fun pool name to print under the QR code on this receipt.
   *
   * Owner: "the text bellow the barcode should definitely be the fun overlay."
   *
   * Forwarded verbatim into the payload so the sync can snapshot it onto
   * orders.display_name and a reprint shows the SAME name. Optional and
   * routinely absent: offline, or an empty pool, means no name and the receipt
   * prints the real receipt number — the owner's stated fallback.
   */
  displayName?: string;
  /** D133: the Pacific day the register chose its daily deals for (rulesForSale().dayKey). */
  promoDayKey?: string;
};

export type BuildSaleResult =
  | {
      ok: true;
      payload: PosSalePayload;
      changeMinor: number;
      /** Cash amount actually due at the drawer (= total when no rounding). */
      dueMinor: number;
      /** dueMinor − totalMinor (0 when no rounding applied). */
      roundingAdjustmentMinor: number;
    }
  | { ok: false; errors: string[] };

export function buildSalePayload(args: BuildSaleArgs): BuildSaleResult {
  const totalMinor = args.totals.totalMinorUnits;
  // POS B33 — the owner's rounding policy decides the cash amount DUE.
  const tab = args.employeeTab ?? null;
  const mode = tab ? "off" : (args.rounding?.mode ?? "off");
  const rounded = roundCashDue(totalMinor, mode);
  if (!rounded) return { ok: false, errors: ["Order total must be a non-negative integer (cents)."] };
  const dueMinor = rounded.dueMinor;
  const tender = tab
    ? ({ ok: true, changeMinor: 0 } as const)
    : computeCashChange({
        totalMinor: dueMinor,
        tenderedMinor: args.tenderedMinor,
      });
  if (!tender.ok) return { ok: false, errors: [tender.error] };

  const payload: PosSalePayload = {
    lines: args.lines.map((l) => ({
      productId: l.productId,
      productName: l.productName,
      category: l.category,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      regularPriceMinor: l.regularPriceMinor,
      // POS B20: optional exact-variant identity (omitted when absent so
      // pre-B20 payload shapes stay byte-identical).
      ...(l.variantId ? { variantId: l.variantId } : {}),
      // POS B24: optional manager price-override block (applyPriceOverrides
      // stamped it onto the line; forwarded verbatim so the sync can audit).
      ...(l.override ? { override: l.override } : {}),
      // Task AM-B: optional per-UNIT loyalty reduction (forwarded verbatim;
      // validateSalePayload proves the sum matches the redemption block).
      ...(l.loyaltyDiscountMinor ? { loyaltyDiscountMinor: l.loyaltyDiscountMinor } : {}),
      // SLICE 28: optional per-UNIT special-discount reduction (forwarded
      // verbatim; validateSalePayload proves the sum matches the block).
      ...(l.specialDiscountMinor ? { specialDiscountMinor: l.specialDiscountMinor } : {}),
      // AN-1: true per-unit weight (omitted when unknown so pre-AN-1 payload
      // shapes stay byte-identical for weightless items).
      ...(typeof l.unitGrams === "number" && l.unitGrams > 0 ? { unitGrams: l.unitGrams } : {}),
      // D133: the promotion that priced the line (omitted when none applied).
      ...(l.promoRuleId ? { promoRuleId: l.promoRuleId } : {}),
    })),
    totalMinor: args.totals.totalMinorUnits,
    subtotalMinor: args.totals.subtotalMinorUnits,
    taxMinor: args.totals.estimatedTaxMinorUnits,
    ...(tab
      ? { paymentMethod: "employee_tab" as const, employeeTab: { employeeId: tab.employeeId, acknowledged: true as const } }
      : { paymentMethod: "cash" as const, tenderedMinor: args.tenderedMinor, changeMinor: tender.changeMinor }),
    drawerSessionId: args.drawerSessionId,
    ...(args.promoDayKey ? { promoDayKey: args.promoDayKey } : {}),
    idVerification: args.idVerification,
    // Carry the source website order id only when this sale was loaded from
    // one (omitted for walk-ins so pre-existing payload shapes are unchanged).
    ...(args.sourceOrderId ? { sourceOrderId: args.sourceOrderId } : {}),
    ...(args.expiredWarningAck ? { expiredWarningAck: true } : {}),
    ...(args.medical ? { medical: args.medical } : {}),
    ...(args.loyalty ? { loyalty: args.loyalty } : {}),
    ...(args.loyaltyRedemption ? { loyaltyRedemption: args.loyaltyRedemption } : {}),
    // SLICE 28 — carry the special-discount block only when one was applied
    // (omitted otherwise so pre-existing payload shapes stay byte-identical).
    ...(args.specialDiscount ? { specialDiscount: args.specialDiscount } : {}),
    // POS B33 — carry the rounding block only when a real adjustment
    // happened (mode !== off AND the total missed the nickel), so pre-B33
    // payload shapes stay byte-identical.
    ...(mode !== "off" && rounded.adjustmentMinor !== 0
      ? { rounding: { mode, adjustmentMinor: rounded.adjustmentMinor, dueMinor } }
      : {}),
    // SLICE 23 — the fun receipt name, carried ONLY when it is genuinely
    // printable.
    //
    // The guard is deliberately the same shape as the payload validator's, and
    // that is the whole point. validateSalePayload REFUSES a blank or an
    // over-long name, and a refusal here does not produce a plain receipt — it
    // produces a FAILED SALE, with a customer at the counter, over a
    // decoration. So anything the validator would reject is dropped to "no
    // name" first, which lands on the outcome the owner actually asked for:
    // "the fall back can be to just use the real receipt number instead of the
    // overlay."
    //
    // In practice neither case should occur (the pool caps names at 40
    // characters). This is the belt for that suspenders, because the cost of
    // being wrong is asymmetric: a missing flourish is invisible, a blocked
    // sale is not.
    ...(typeof args.displayName === "string" &&
    args.displayName.trim() !== "" &&
    args.displayName.trim().length <= POS_DISPLAY_NAME_MAX_LEN
      ? { displayName: args.displayName.trim() }
      : {}),
  };
  const check = validateSalePayload(payload);
  if (!check.ok) return { ok: false, errors: check.errors };
  return {
    ok: true,
    payload,
    changeMinor: tender.changeMinor,
    dueMinor,
    roundingAdjustmentMinor: mode !== "off" ? rounded.adjustmentMinor : 0,
  };
}

// ---------------------------------------------------------------------------
// Self-tests
// ---------------------------------------------------------------------------

/**
 * Fix Phase 1.6b (G-24, D36): the cart's items that are past their expiry
 * date (warning kinds; the menu never ships the hard-blocked kinds), one per
 * product, with the date as MM/DD/YYYY. Empty when none.
 */
export function expiredCartItems(cart: readonly PosCartEntry[]): { name: string; date: string }[] {
  const out: { name: string; date: string }[] = [];
  const seen = new Set<string>();
  for (const e of cart) {
    const d = e?.product?.expiredSince;
    if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(d) || !(e.quantity > 0)) continue;
    const name = e.product.variantLabel ? `${e.product.name} (${e.product.variantLabel})` : e.product.name;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, date: `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` });
  }
  return out;
}

export function __runSaleFlowCoreTests(): void {
  const D = "2026-12-31"; // 9.3% (GW-067: the rate follows the sale day)
  let pass = 0;
  let fail = 0;
  const ok = (cond: boolean, msg: string) => {
    if (cond) pass += 1;
    else {
      fail += 1;
      console.log("FAIL:", msg);
    }
  };

  const flower: PosMenuProduct = {
    productId: "prod-flower",
    variantId: "var-flower-35",
    name: "Blue Dream",
    brand: "Greenway Farms",
    category: "flower",
    categories: ["flower"],
    variantLabel: "3.5g",
    regularPriceMinor: 3500,
    costMinorUnits: null,
    inventoryStatus: "in-stock",
  };
  const conc: PosMenuProduct = {
    productId: "prod-conc",
    variantId: "var-conc-1",
    name: "Live Resin",
    brand: null,
    category: "concentrate",
    categories: ["concentrate"],
    variantLabel: "1g",
    regularPriceMinor: 2500,
    costMinorUnits: 800,
    inventoryStatus: "in-stock",
  };

  // Cart ops
  let cart = addToCart([], flower);
  cart = addToCart(cart, flower);
  ok(cart.length === 1 && cart[0].quantity === 2, "addToCart merges same variant");
  cart = addToCart(cart, conc);
  ok(cart.length === 2, "addToCart appends new variant");
  cart = setCartQuantity(cart, "var-flower-35", 3);
  ok(cart[0].quantity === 3, "setCartQuantity updates");
  ok(setCartQuantity(cart, "var-conc-1", 0).length === 1, "quantity 0 removes the line");
  ok(setCartQuantity(cart, "var-flower-35", 500)[0].quantity === MAX_LINE_QUANTITY, "quantity capped");

  // Search
  ok(searchProducts([flower, conc], "blue 3.5").length === 1, "search matches name+label tokens");
  ok(searchProducts([flower, conc], "").length === 2, "empty query returns all");
  ok(searchProducts([flower, conc], "resin").length === 1, "search matches other product");

  // Pricing without rules = regular prices, correct tax back-out
  const pricedPlain = priceCart([{ product: flower, quantity: 2 }], [], D);
  ok(pricedPlain.lines.length === 1 && pricedPlain.problems.length === 0, "plain cart prices cleanly");
  ok(pricedPlain.totals.totalMinorUnits === 7000, "total = Σ line totals");
  ok(
    pricedPlain.totals.subtotalMinorUnits === Math.round(7000 / 1.463),
    "cannabis subtotal backed out with 1.463 divisor",
  );

  // Pricing with a 20% percent rule
  const rule: EngineRule = {
    id: "r1",
    title: "20% off flower",
    discountType: "percent",
    discountPercent: 20,
    discountFixed: 0,
    priority: 1,
    storewide: false,
    targetCategories: ["flower"],
    targetBrands: [],
    targetProductKeys: [],
    excludeCategories: [],
    excludeBrands: [],
    excludeProductKeys: [],
    config: {},
  };
  const discounted = priceCart([{ product: flower, quantity: 1 }], [rule], D);
  ok(discounted.lines[0].unitPriceMinor === 2800, "20% promo applied (3500 → 2800)");
  // Engine label format: "<title> · <p>% off" (flatPercentDiscount).
  ok((discounted.lines[0].appliedLabel ?? "").startsWith("20% off flower"), "applied label carried");

  // Cost floor: a 90% discount on conc (cost 800) clamps at cost
  const deep: EngineRule = { ...rule, id: "r2", title: "90% off", discountPercent: 90, targetCategories: ["concentrate"] };
  const clamped = priceCart([{ product: conc, quantity: 1 }], [deep], D);
  ok(clamped.lines[0].unitPriceMinor >= 800, "CCRS cost floor holds (never below acquisition cost)");

  // A zero-regular cannabis line is refused, not sold free
  const freebie: PosMenuProduct = { ...flower, variantId: "var-free", regularPriceMinor: 0 };
  const refused = priceCart([{ product: freebie, quantity: 1 }], [], D);
  ok(refused.problems.length === 1 && refused.lines.length === 0, "zero-price cannabis refused (RCW 69.50.357)");

  // Limits
  const settings: PosLimitSettings = {
    enforce: true,
    hardBlock: true,
    rec: {
      usable: 28,
      solid_edible: 453.6,
      concentrate: 7,
      liquid_edible: 2016,
      low_thc_liquid: 200,
      otherwise_taken: 10,
    },
    med: {
      usable: 84,
      solid_edible: 1360.8,
      concentrate: 21,
      liquid_edible: 6048,
      low_thc_liquid: 200,
      otherwise_taken: 10,
    },
    unitGrams: {},
  };
  const overConc = judgeLimits([{ category: "concentrate", quantity: 8 }], "recreational", settings);
  ok(overConc.blocked, "8g concentrate blocks a rec sale (7g limit)");
  const softSettings = { ...settings, hardBlock: false };
  const soft = judgeLimits([{ category: "concentrate", quantity: 8 }], "recreational", softSettings);
  ok(!soft.blocked && soft.softWarning, "soft mode warns without blocking");
  const offSettings = { ...settings, enforce: false };
  const off = judgeLimits([{ category: "concentrate", quantity: 8 }], "recreational", offSettings);
  ok(!off.blocked && !off.softWarning, "enforcement off = no block, no warning");
  const medOk = judgeLimits([{ category: "concentrate", quantity: 8 }], "medical", settings);
  ok(!medOk.blocked, "8g concentrate fine for medical (21g limit)");

  // Sale payload assembly
  const drawerId = "55555555-5555-4555-8555-555555555555";
  const priced = priceCart([{ product: flower, quantity: 1 }], [], D);
  const built = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
  });
  ok(built.ok, "valid cash sale builds");
  if (built.ok) {
    ok(built.changeMinor === 4000 - 3500, "change computed exactly");
    ok(built.payload.paymentMethod === "cash", "cash-only payment method");
    // POS B20: the cart's exact variant identity travels through pricing into
    // the payload line.
    ok(built.payload.lines[0].variantId === "var-flower-35", "B20: variantId carried price→payload");
    // POS B33: no rounding config = no rounding block, due = total.
    ok(built.payload.rounding === undefined, "B33: no policy → no rounding block");
    ok(built.dueMinor === 3500 && built.roundingAdjustmentMinor === 0, "B33: due = total when off");
    // SLICE 23: no name supplied → the key is ABSENT, not present-and-empty.
    // Asserted with `in` rather than `=== undefined` because those two are not
    // the same thing: an explicit `displayName: undefined` would still change
    // the JSON that gets queued and stored.
    ok(!("displayName" in built.payload), "SLICE 23: no fun name → key omitted entirely");
  }

  // ── SLICE 23 — the fun receipt name rides the payload ────────────────────
  const namedBuild = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    displayName: "  Purple Rain  ",
  });
  ok(namedBuild.ok, "SLICE 23: a sale carrying a fun name still builds");
  if (namedBuild.ok) {
    ok(namedBuild.payload.displayName === "Purple Rain", "SLICE 23: the fun name is trimmed into the payload");
  }
  // A blank draw must be treated as NO name. If it were forwarded verbatim,
  // validateSalePayload would refuse it and the whole SALE would fail over a
  // decoration — the exact opposite of the owner's "fall back to the real
  // receipt number" instruction.
  const blankName = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    displayName: "   ",
  });
  ok(blankName.ok, "SLICE 23: a BLANK fun name never fails the sale");
  if (blankName.ok) {
    ok(!("displayName" in blankName.payload), "SLICE 23: a blank fun name is dropped, not forwarded");
  }
  // An over-long name must also never cost the sale. The pool caps names at 40
  // characters, so this can only happen if something upstream is already
  // wrong — and when something upstream is wrong, the customer still gets
  // their receipt. It prints the real number instead of the flourish.
  const longName = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    displayName: "x".repeat(POS_DISPLAY_NAME_MAX_LEN + 1),
  });
  ok(longName.ok, "SLICE 23: an over-long fun name never fails the sale");
  if (longName.ok) {
    ok(!("displayName" in longName.payload), "SLICE 23: an over-long fun name is dropped, not forwarded");
  }
  // The boundary itself is accepted — the drop rule must not eat a legal name.
  const maxName = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    displayName: "y".repeat(POS_DISPLAY_NAME_MAX_LEN),
  });
  ok(
    maxName.ok && maxName.payload.displayName === "y".repeat(POS_DISPLAY_NAME_MAX_LEN),
    "SLICE 23: a fun name of exactly the max length still rides the payload",
  );

  // Register S5 — employee tab: no cash fields; the payload gate demands the
  // employee discount, so a bare tab build is refused.
  const bareTab = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 0,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    employeeTab: { employeeId: "11111111-1111-4111-8111-111111111111" },
  });
  ok(!bareTab.ok, "S5: employee tab without the employee discount is refused");

  // POS B33 — rounding policy shapes the payload and the change math.
  const oddTotals = { ...priced.totals, totalMinorUnits: 3502 };
  const roundedBuild = buildSalePayload({
    lines: priced.lines,
    totals: oddTotals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    rounding: { mode: "nearest" },
  });
  ok(roundedBuild.ok, "B33: rounded sale builds");
  if (roundedBuild.ok) {
    ok(roundedBuild.dueMinor === 3500 && roundedBuild.roundingAdjustmentMinor === -2, "B33: $35.02 → $35.00 due (−2¢)");
    ok(roundedBuild.changeMinor === 500, "B33: change runs off the ROUNDED due");
    ok(roundedBuild.payload.totalMinor === 3502, "B33: payload total stays PRE-rounded (tax on original price)");
    ok(
      roundedBuild.payload.rounding?.mode === "nearest" &&
        roundedBuild.payload.rounding.adjustmentMinor === -2 &&
        roundedBuild.payload.rounding.dueMinor === 3500,
      "B33: coherent rounding block in payload",
    );
  }
  // Policy on but total already on the nickel — block omitted (byte-identical
  // to a pre-B33 payload).
  const nickelBuild = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    rounding: { mode: "nearest" },
  });
  ok(
    nickelBuild.ok && nickelBuild.payload.rounding === undefined && nickelBuild.roundingAdjustmentMinor === 0,
    "B33: nickel-exact total under a live policy carries no block",
  );
  // A tender that covers the rounded due but not the raw total still builds
  // (down-rounding means the customer legitimately owes less).
  const downBuild = buildSalePayload({
    lines: priced.lines,
    totals: { ...priced.totals, totalMinorUnits: 3504 },
    tenderedMinor: 3500,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    rounding: { mode: "down" },
  });
  ok(
    downBuild.ok && downBuild.dueMinor === 3500 && downBuild.changeMinor === 0,
    "B33: down-rounded due accepts exact rounded tender",
  );
  const short = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 1000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
  });
  ok(!short.ok, "short tender refused before enqueue");
  const manualNoUuid = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "manual" },
  });
  ok(!manualNoUuid.ok, "manual ID without audit-event UUID refused");

  // Loyalty attach (B14) — travels intact through the payload builder.
  const withMember = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    loyalty: { customerId: "66666666-6666-4666-8666-666666666666", memberLabel: "Jane D." },
  });
  ok(withMember.ok && withMember.payload.loyalty?.memberLabel === "Jane D.", "loyalty block carried in payload");
  const badMember = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    loyalty: { customerId: "not-a-uuid", memberLabel: "Jane D." },
  });
  ok(!badMember.ok, "loyalty with bad customer id refused before enqueue");

  // SLICE 28 — special-discount block + per-line reductions travel through
  // the payload builder as a coherent pair; orphaned per-line reductions are
  // refused before the sale can reach the queue.
  const vetLine = { ...priced.lines[0], unitPriceMinor: 2975, specialDiscountMinor: 525 };
  const vetBuild = buildSalePayload({
    lines: [vetLine],
    totals: { ...priced.totals, totalMinorUnits: 2975 },
    tenderedMinor: 3000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    specialDiscount: { kind: "veteran", percentBps: 1500, appliedMinor: 525, militaryIdChecked: true },
  });
  ok(
    vetBuild.ok &&
      vetBuild.payload.specialDiscount?.appliedMinor === 525 &&
      vetBuild.payload.lines[0].specialDiscountMinor === 525,
    "special-discount block + per-line reduction carried in payload",
  );
  const orphanBuild = buildSalePayload({
    lines: [vetLine],
    totals: { ...priced.totals, totalMinorUnits: 2975 },
    tenderedMinor: 3000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
  });
  ok(!orphanBuild.ok, "per-line special reductions without the block refused before enqueue");

  // Medical block pass-through (B9): buildSalePayload carries it verbatim and
  // validateSalePayload enforces its structure before the queue accepts it.
  const medBlock = {
    card: {
      upid: "WA-UPID-0001",
      effectiveOn: "2026-01-01",
      expiresOn: "2027-01-01",
      holderType: "patient" as const,
      mcrVerified: true,
    },
    cardEventUuid: "66666666-6666-4666-8666-666666666666",
    medicalSavingsMinor: 0,
  };
  const medBuilt = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    medical: medBlock,
  });
  ok(medBuilt.ok, "medical sale builds with the full block");
  if (medBuilt.ok) ok(medBuilt.payload.medical?.card.upid === "WA-UPID-0001", "medical block carried verbatim");
  const medNoMcr = buildSalePayload({
    lines: priced.lines,
    totals: priced.totals,
    tenderedMinor: 4000,
    drawerSessionId: drawerId,
    idVerification: { method: "scan" },
    medical: { ...medBlock, card: { ...medBlock.card, mcrVerified: false } },
  });
  ok(!medNoMcr.ok, "medical sale without MCR attestation refused before enqueue");

  // Fix Phase 1.6b (G-24): expired cart items (warning kinds).
  {
    const old = { ...flower, expiredSince: "2026-07-01" };
    const items = expiredCartItems([{ product: old, quantity: 2 }, { product: conc, quantity: 1 }, { product: old, quantity: 1 }]);
    ok(items.length === 1 && items[0].date === "07/01/2026" && items[0].name === "Blue Dream (3.5g)", "expired item listed once with US date");
    ok(expiredCartItems([{ product: flower, quantity: 1 }]).length === 0, "no expiry date, nothing listed");
    ok(expiredCartItems([{ product: { ...flower, expiredSince: "junk" }, quantity: 1 }]).length === 0, "bad date ignored");
  }
  console.log(`pos/sale-flow-core: ${pass} passed, ${fail} failed`);
  if (fail > 0) throw new Error(`sale-flow-core self-tests failed: ${fail}`);
}
