/**
 * src/lib/accounting/receipt-category-core.ts   (books-81)
 *
 * PURE. One import (the chart of accounts vocabulary). No I/O.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHAT THIS IS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * `buildReceiptJournal` takes a `categorySlug` from the accounting vocabulary.
 * The database stores something else entirely: `inventory_lots.category` is
 * FREE TEXT (added by migration 0024 as `text`, backfilled in 0035 from
 * "any distinct POS strings already in the data"). Nothing in the repository
 * translated one into the other, so the receipt builder could not be wired to
 * a real lot. This module is that translation, and it REFUSES rather than
 * guesses.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHY A NEW MAPPER, WHEN `pos/transform.ts` ALREADY MAPS CATEGORIES
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * That was the first thing checked, because a second mapper is a liability if
 * an existing one will do. It will not, for two independent reasons, both
 * measured against the real file:
 *
 * 1. IT GUESSES. `categoryWithFallback()` ends with `return "concentrate"` for
 *    any string it does not recognise, after a substring sweep. For a menu
 *    label that is a reasonable default — a shopper sees a slightly wrong tab.
 *    For the books it is money in the wrong account: every one of the 21
 *    categories carries a DISTINCT slot, so 21 distinct inventory accounts
 *    (20010..20220). Worse, `accessories`, `paraphernalia` and `merch` are the
 *    only three with `isCannabis: false`. A silent fallback can therefore move
 *    a non-cannabis purchase into a cannabis account and flip its §280E
 *    consequence — a tax error that balances perfectly and audits badly.
 *
 * 2. IT COLLAPSES DISTINCTIONS THE LEDGER PAYS FOR. Measured in
 *    `CATEGORY_MAP`: "RSO" → concentrate, "Tincture" → edible-liquid,
 *    "Blunt" → preroll, "Infused Blunt" → infused-preroll. The chart of
 *    accounts has SEPARATE accounts for rso (20150), tincture (20180), blunt
 *    (20070) and infused-blunt (20100). Reusing that map would post to an
 *    account the owner did not intend and quietly make four of his twenty-one
 *    inventory lines permanently unusable.
 *
 * The POS map is not wrong; it is answering a different question ("which menu
 * tab?"). This module answers "which ledger account?", and the two questions
 * have different right answers. Standing rule 1: never guess.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * THE DESIGN RULE: NO DEFAULT BRANCH EXISTS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * `mapReceiptCategory` has no `?? "concentrate"` and no final fallback. An
 * unrecognised string returns a refusal that NAMES the string, so intake can
 * show the owner exactly what to add. This is the same shape as books-80's
 * factory reset: where guessing either way causes a different real-world
 * injury, the function must refuse and hand the decision to a human
 * (standing rule 48 — a check that cannot classify must FAIL, not skip).
 *
 * A null/blank category is treated differently from an unrecognised one, and
 * deliberately so. Blank means intake never captured it — an honest unknown,
 * which routes to quarantine 20890 downstream via a null slug. A non-empty
 * string nobody recognises means somebody typed something new, which is a
 * different problem with a different fix, so it gets its own refusal code.
 * Collapsing the two would hide new vendor vocabulary inside quarantine.
 */

import { INVENTORY_CATEGORIES } from "./coa-core";

/* ═══════════════════════════════════════════════════════════════════════════
 * 1) THE OUTCOME
 * ═══════════════════════════════════════════════════════════════════════════ */

export const CATEGORY_REFUSAL_CODES = ["UNRECOGNISED_CATEGORY"] as const;
export type CategoryRefusalCode = (typeof CATEGORY_REFUSAL_CODES)[number];

export type CategoryMapping =
  | {
      readonly kind: "mapped";
      /** A slug guaranteed to exist in INVENTORY_CATEGORIES. */
      readonly slug: string;
      /** The raw text this came from, normalised. For the audit trail. */
      readonly matchedOn: string;
    }
  | {
      readonly kind: "unknown";
      /**
       * Intake never captured a category. Downstream this becomes a null slug
       * and the cost lands in quarantine 20890 — a to-do list, not a balance.
       */
      readonly reason: string;
    }
  | {
      readonly kind: "refused";
      readonly code: CategoryRefusalCode;
      /** The offending text, verbatim, so the message can name it. */
      readonly rawCategory: string;
      readonly explanation: string;
      readonly resolution: string;
    };

/* ═══════════════════════════════════════════════════════════════════════════
 * 2) THE TABLE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Keys are normalised (lowercased, punctuation and whitespace folded) so
 * "Pre-Roll", "pre roll" and "PREROLL" are one entry rather than three.
 *
 * Every VALUE is asserted against the real chart of accounts by the self-tests
 * below, so a typo here is a failing build rather than a wrong account.
 *
 * The vocabulary is drawn from the strings actually present in the codebase:
 * `pos/transform.ts#CATEGORY_MAP` (the real POS category names) and the
 * `inventory_types` seed in migration 0035. Where the POS map collapses two
 * ledger accounts into one, THIS table keeps them apart — see "RSO" and
 * "Tincture" and "Blunt" below, each of which is the whole reason this file
 * exists.
 */

/** Fold a raw category into a lookup key. Exported for the self-tests. */
export function normaliseCategoryKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const CATEGORY_TABLE: Readonly<Record<string, string>> = {
  // ── flower family ──────────────────────────────────────────────────────
  flower: "flower",
  "popcorn bud": "popcorn-bud",
  popcorn: "popcorn-bud",
  "smalls": "popcorn-bud",
  "infused flower": "infused-flower",
  "mix infused flower": "infused-flower",
  "moon rocks": "infused-flower",
  trim: "trim",
  shake: "trim",
  "mix flower": "trim",

  // ── preroll family ─────────────────────────────────────────────────────
  // The ledger separates preroll / preroll-pack / blunt and their infused
  // counterparts into six accounts. The POS map folds blunts into prerolls;
  // this one does not.
  preroll: "preroll",
  "pre roll": "preroll",
  "preroll pack": "preroll-pack",
  "pre roll pack": "preroll-pack",
  "preroll multi pack": "preroll-pack",
  blunt: "blunt",
  "infused preroll": "infused-preroll",
  "infused pre roll": "infused-preroll",
  "infused preroll pack": "infused-preroll-pack",
  "infused pre roll pack": "infused-preroll-pack",
  "infused blunt": "infused-blunt",

  // ── vape ───────────────────────────────────────────────────────────────
  cartridge: "cartridge",
  cart: "cartridge",
  "live resin cartridge": "cartridge",
  pod: "cartridge",
  "disposable cartridge": "disposable-cartridge",
  disposable: "disposable-cartridge",

  // ── concentrate ────────────────────────────────────────────────────────
  concentrate: "concentrate",
  rosin: "concentrate",
  "hash rosin": "concentrate",
  "live resin": "concentrate",
  "loud resin": "concentrate",
  bho: "concentrate",
  badder: "concentrate",
  batter: "concentrate",
  budder: "concentrate",
  "bubble hash": "concentrate",
  hash: "concentrate",
  shatter: "concentrate",
  sugar: "concentrate",
  distillate: "concentrate",
  crumble: "concentrate",
  diamonds: "concentrate",
  "terp crystals": "concentrate",
  "terp sauce": "concentrate",
  sauce: "concentrate",
  thca: "concentrate",
  wax: "concentrate",
  kief: "concentrate",

  // RSO has its OWN account (20150). The POS map sends it to concentrate.
  rso: "rso",
  "rick simpson oil": "rso",
  feco: "rso",

  // ── edibles ────────────────────────────────────────────────────────────
  "edible solid": "edible-solid",
  edible: "edible-solid",
  edibles: "edible-solid",
  gummies: "edible-solid",
  gummy: "edible-solid",
  chocolate: "edible-solid",
  "fruit chews": "edible-solid",
  chewees: "edible-solid",
  chews: "edible-solid",
  mints: "edible-solid",
  capsule: "edible-solid",
  capsules: "edible-solid",
  balls: "edible-solid",
  bites: "edible-solid",
  "hard candy": "edible-solid",
  marmas: "edible-solid",
  minis: "edible-solid",
  "panda candies": "edible-solid",
  "peanut butter cups": "edible-solid",
  cookies: "edible-solid",
  brownie: "edible-solid",
  caramels: "edible-solid",
  taffy: "edible-solid",

  "edible liquid": "edible-liquid",
  beverage: "edible-liquid",
  beverages: "edible-liquid",
  drink: "edible-liquid",
  shots: "edible-liquid",
  soda: "edible-liquid",
  seltzer: "edible-liquid",
  "liquid infused edible": "edible-liquid",
  "other liquid edible": "edible-liquid",
  syrup: "edible-liquid",

  // Tincture has its OWN account (20180). The POS map sends it to
  // edible-liquid, which would make account 20180 permanently unreachable.
  tincture: "tincture",
  tinctures: "tincture",

  // ── topical ────────────────────────────────────────────────────────────
  topical: "topical",
  topicals: "topical",
  "bath salts": "topical",
  "roll on": "topical",
  balm: "topical",
  lotion: "topical",
  salve: "topical",
  transdermal: "topical",
  patch: "topical",

  // ── the three NON-CANNABIS accounts (isCannabis: false) ────────────────
  // These are the §280E-exempt lines. Getting one of these wrong does not
  // merely misfile the cost, it changes the tax owed, which is why the
  // fallback this module refuses to have would have been so expensive.
  accessories: "accessories",
  accessory: "accessories",
  battery: "accessories",
  batteries: "accessories",
  lighter: "accessories",
  grinder: "accessories",
  paraphernalia: "paraphernalia",
  pipe: "paraphernalia",
  "glass": "paraphernalia",
  bong: "paraphernalia",
  "rolling papers": "paraphernalia",
  papers: "paraphernalia",
  merch: "merch",
  merchandise: "merch",
  apparel: "merch",
  "t shirt": "merch",
  hat: "merch",
  sticker: "merch",
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 3) THE MAPPER
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Translate a raw `inventory_lots.category` into an accounting slug.
 *
 * Three outcomes, never a guess:
 *   - mapped   → a slug that exists in the chart of accounts
 *   - unknown  → nothing was captured; caller sends a null slug to quarantine
 *   - refused  → somebody typed something new; a human decides where it goes
 */
export function mapReceiptCategory(raw: string | null | undefined): CategoryMapping {
  if (raw === null || raw === undefined || raw.trim().length === 0) {
    return {
      kind: "unknown",
      reason:
        "This lot has no product category recorded, so its cost cannot be filed " +
        "against a product line. It goes to quarantine until somebody says what it is.",
    };
  }

  const key = normaliseCategoryKey(raw);
  if (key.length === 0) {
    // e.g. "---" or "///" — punctuation only. Nothing was really captured.
    return {
      kind: "unknown",
      reason:
        `The category "${raw}" contains no letters or digits, so nothing was ` +
        "actually recorded. It goes to quarantine until somebody says what it is.",
    };
  }

  const slug = CATEGORY_TABLE[key];
  if (slug !== undefined) {
    return { kind: "mapped", slug, matchedOn: key };
  }

  return {
    kind: "refused",
    code: "UNRECOGNISED_CATEGORY",
    rawCategory: raw,
    explanation:
      `"${raw}" is not a product category the books recognise. Nothing was ` +
      "posted, because each category has its own inventory account and three " +
      "of them are non-cannabis — putting this in the wrong one would change " +
      "the tax you owe, not just the label.",
    resolution:
      `Add "${raw}" to the category table in receipt-category-core.ts, mapped ` +
      "to whichever of the 21 product lines it belongs to, then receive the " +
      "delivery again. Nothing is lost by waiting.",
  };
}

/**
 * D160 (owner, 2026-11-03: complete the bookkeeping work "if you can keep the
 * spending on it to a minimum"). WCIA-format transfers (Cultivera vendors)
 * store the state's placeholder "EndProduct" as the lot category; the real
 * product line is in the state inventory type ("Concentrate for Inhalation",
 * "Usable Cannabis", ...) plus the product name. Only when the category
 * itself is not recognised, the lot is filed by its state inventory type.
 * Every state inventory type is cannabis, so this can never reach the three
 * non-cannabis (280E-exempt) accounts; an inventory type this table does not
 * know still refuses exactly as before.
 */
const LEGACY_CONCENTRATE_TYPES: ReadonlySet<string> = new Set([
  "non solvent based concentrate",
  "hydrocarbon concentrate",
  "co2 concentrate",
  "ethanol concentrate",
  "food grade solvent concentrate",
]);

/**
 * BA-1 (owner, 2026-12-23, verbatim: "Go slow and make it all perfect. If the
 * one thing you are working on is not, in your opinion, perfect, keep
 * hardening it."): the name rules below were hardened against every product
 * name the live store actually sold Nov-Dec 2026 (books-accuracy
 * FINDINGS-LOG Q13b: $31,267.22 of cost filed in one account on receipt and
 * relieved from another on sale). Vendors write "PR", "Cones", "SugarStix",
 * "Joints", "2pk", "2ct", "28 x .5g", "510 Vape", "Tanker", "TN BAR",
 * "PLUME"; the old rules only knew "preroll", "pack" and "cart". Each rule is
 * pinned by a real product name in the self-tests.
 */
/** The unit count of a multi-unit product: "28 x .5g", "(10x0.5g)", "0.5gx5", "6x0.5g". */
function multiUnitCount(rawLower: string): number {
  let best = 0;
  for (const m of rawLower.matchAll(/(\d+)\s*x\s*\d*\.?\d+\s*(?:g|mg|ml)\b/g)) best = Math.max(best, Number(m[1]));
  for (const m of rawLower.matchAll(/\d*\.?\d+\s*g\s*x\s*(\d+)\b/g)) best = Math.max(best, Number(m[1]));
  return best;
}

export function inventoryTypeSlug(inventoryType: string | null | undefined, productName: string | null | undefined): string | null {
  const t = normaliseCategoryKey(inventoryType ?? "");
  const n = ` ${normaliseCategoryKey(productName ?? "").replace(/\bpre roll/g, "preroll")} `;
  const raw = (productName ?? "").toLowerCase();
  const multi = multiUnitCount(raw) >= 2;
  // Pack: "3pack", "2-Pack", "Packs", "multipack", "2pk", "10pk", "1G/3PK",
  // "2ct", "Joint Jar", or a multi-unit count ("28 x .5g").
  const pack =
    /\b(\d+ ?packs?|packs?|multipack|\d+ ?pk|\d+ ?ct|joint jar)\b/.test(n) || /\d+\s*pk\b/.test(raw) || multi;
  const blunt = /\bblunts?\b/.test(n);
  // "preroll" and "joint(s)" (SMC "Infused Joint", "SUNGROWN JOINTS") mean a
  // pre-roll on every state type.
  const pre = /\bpreroll/.test(n) || /\bjoints?\b/.test(n);
  // The short vendor words ("PR", "Cones", "SugarStix", "Rolls", "Tube",
  // "Glass/Ceramic Tip") are read ONLY on the flower-family state types, where
  // they cannot mean a concentrate (a "Rosin" or "Stick Vape" is filed above).
  const preLoose = pre || /\b(pr|cones?|\w*stixx?|rolls?|tube|glass tip|ceramic tip)\b/.test(n);
  // Legacy WA (pre-2019 LCB) concentrate inventory types still appear on some
  // vendors' WCIA transfers — e.g. "Non-Solvent based Concentrate" (rosin,
  // hash, kief) refused Grow Op Farms WA413287.TRCHWA (lot WA413287.INY6IF,
  // Panda Rosin). Every one is cannabis concentrate, so they take the same
  // product-name rules as "Concentrate for Inhalation" and can never reach a
  // non-cannabis account.
  if (t === "concentrate for inhalation" || LEGACY_CONCENTRATE_TYPES.has(t)) {
    // Disposable first: "All-In-One Cart" is a disposable, not a cartridge.
    // "TN BAR", "Micro Bar", "HSR PLUME" are disposable bars/pens.
    if (/\b(disposables?|aio|all in one|bar|plume|rtu)\b/.test(n)) return "disposable-cartridge";
    // "510 Vape", "510 Tanker", "Gas Tank", "1g Tank", "Diamond Series VR", "PLCART".
    // ("Rove Diamond Series RTU" = ready-to-use, a disposable, matched above.)
    if (/\b(cartridges?|carts?|pods?|510|vape|tanks?|tanker|vr|plcart)\b/.test(n)) return "cartridge";
    if (blunt) return "infused-blunt";
    if (pre) return pack ? "infused-preroll-pack" : "infused-preroll";
    if (/\b(rso|feco|rick simpson)\b/.test(n)) return "rso";
    return "concentrate";
  }
  if (t === "usable marijuana" || t === "usable cannabis" || t === "cannabis mix packaged" || t === "marijuana mix packaged") {
    if (blunt) return "blunt";
    if (preLoose || pack) return pack || /\bjoints\b/.test(n) ? "preroll-pack" : "preroll";
    if (t.includes("mix") || /\b(trim|shake)\b/.test(n)) return "trim";
    if (/\b(popcorn|smalls|small buds?|b buds?|budget|bong buddies)\b/.test(n)) return "popcorn-bud";
    return "flower";
  }
  if (t === "cannabis mix infused" || t === "marijuana mix infused") {
    if (blunt) return "infused-blunt";
    if (preLoose || pack) return pack ? "infused-preroll-pack" : "infused-preroll";
    return "infused-flower";
  }
  if (t === "solid edible" || t === "capsule") return "edible-solid";
  if (t === "liquid edible") return "edible-liquid";
  if (t === "topical ointment" || t === "transdermal patch") return "topical";
  if (t === "tincture") return "tincture";
  return null;
}

/**
 * The receiving / vendor-bill mapper: the category table first (unchanged);
 * only if it REFUSES, the lot's state inventory type (or the category read as
 * one, e.g. "Cannabis Mix Infused") files it. Blank stays an honest unknown.
 */
export function mapLotCategory(lot: { category: string | null | undefined; inventory_type?: string | null; product_name?: string | null }): CategoryMapping {
  const m = mapReceiptCategory(lot.category);
  if (m.kind !== "refused") return m;
  const slug = inventoryTypeSlug(lot.inventory_type, lot.product_name) ?? inventoryTypeSlug(lot.category, lot.product_name);
  if (slug === null) return m;
  return { kind: "mapped", slug, matchedOn: `state inventory type: ${lot.inventory_type ?? lot.category}` };
}

/** Every slug this table can produce. Used by the self-tests and the census. */
export function mappableSlugs(): readonly string[] {
  return Array.from(new Set(Object.values(CATEGORY_TABLE))).sort();
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4) SELF-TESTS
 * ═══════════════════════════════════════════════════════════════════════════ */

function expect(label: string, cond: boolean): void {
  if (!cond) throw new Error(`receipt-category-core self-test FAILED: ${label}`);
}

export function __runReceiptCategoryCoreTests(): void {
  const known = new Set(INVENTORY_CATEGORIES.map((c) => c.slug));

  // Every value in the table is a REAL account slug. A typo here would post
  // money to an account that does not exist.
  for (const [key, slug] of Object.entries(CATEGORY_TABLE)) {
    expect(`"${key}" maps to a real chart-of-accounts slug (got "${slug}")`, known.has(slug));
    // Keys must already be normalised, or they can never be matched.
    expect(`table key "${key}" is stored in normalised form`, normaliseCategoryKey(key) === key);
  }

  // The four distinctions that justify this module existing at all. If any of
  // these regress to the POS map's answer, an inventory account goes dark.
  const mustSeparate: ReadonlyArray<readonly [string, string]> = [
    ["RSO", "rso"],
    ["Tincture", "tincture"],
    ["Blunt", "blunt"],
    ["Infused Blunt", "infused-blunt"],
  ];
  for (const [raw, want] of mustSeparate) {
    const m = mapReceiptCategory(raw);
    expect(`"${raw}" maps to its own account, not the POS map's answer`, m.kind === "mapped" && m.slug === want);
  }

  // The non-cannabis three must be reachable, because they are the §280E
  // exemption and an unreachable one silently taxes exempt purchases.
  for (const [raw, want] of [["Accessories", "accessories"], ["Paraphernalia", "paraphernalia"], ["Merch", "merch"]] as const) {
    const m = mapReceiptCategory(raw);
    expect(`${raw} reaches the non-cannabis account`, m.kind === "mapped" && m.slug === want);
  }

  // Normalisation really folds spelling variants together.
  for (const v of ["Pre-Roll", "pre roll", "PREROLL", "  Preroll  "]) {
    const m = mapReceiptCategory(v);
    expect(`"${v}" folds to preroll`, m.kind === "mapped" && m.slug === "preroll");
  }

  // THE CENTRAL GUARANTEE: an unrecognised string REFUSES. It does not become
  // concentrate, and it does not become quarantine.
  const bogus = mapReceiptCategory("Sparkling Unicorn Extract");
  expect("an unrecognised category refuses", bogus.kind === "refused");
  expect(
    "the refusal names the offending text so intake can act on it",
    bogus.kind === "refused" && bogus.rawCategory === "Sparkling Unicorn Extract",
  );
  expect(
    "the refusal is not silently 'concentrate' (the POS map's fallback)",
    bogus.kind !== "mapped",
  );

  // Blank is an HONEST unknown and must NOT be confused with a refusal.
  for (const v of [null, undefined, "", "   "]) {
    expect(`blank (${JSON.stringify(v)}) is unknown, not refused`, mapReceiptCategory(v).kind === "unknown");
  }
  expect("punctuation-only is unknown, not refused", mapReceiptCategory("---").kind === "unknown");

  // D160: the WCIA placeholder "EndProduct" is filed by the state inventory type.
  const lotCases: ReadonlyArray<readonly [string | null, string | null, string, string]> = [
    ["EndProduct", "Concentrate for Inhalation", "Full Spec - Elite - Cartridge - 1g - (Comet) (S) The Flave Crave", "cartridge"],
    ["EndProduct", "Concentrate for Inhalation", "Full Spec - Quantum Badder - Concentrate 1g - (H) Red Apricot Wilson", "concentrate"],
    ["EndProduct", "Concentrate For Inhalation", "Thrills - Disposable - 1g", "disposable-cartridge"],
    ["EndProduct", "Concentrate for Inhalation", "Thrills - FlavorStrains ERASR -AIO - 1g", "disposable-cartridge"],
    ["EndProduct", "Usable Cannabis", "DOH-Full Flower Glass Tip Preroll - 3pack (3.6g) / Blue Jam", "preroll-pack"],
    ["EndProduct", "Cannabis Mix Packaged", "Thunder Stix - Tilted-DOH-Glass Tip Preroll (1.2g) / Toad Venom (I)", "preroll"],
    ["EndProduct", "Cannabis Mix Packaged", "Thunder Stix-Tilted-DOH-Glass Tip PreRoll 3-Pack (3.6g) / Toad Venom (I)", "preroll-pack"],
    ["EndProduct", "Cannabis Mix Packaged", "ThunderStix BLUNT-Tilted-DOH-glass tip preroll(1.2g) / Blue Jam- (IH)", "blunt"],
    ["EndProduct", "Usable Cannabis", "Sungrown - Flower - 3.5g - Tropicana Cookies", "flower"],
    ["Cannabis Mix Infused", null, "Infused Pre-Roll 1g", "infused-preroll"],
    ["EndProduct", "Solid Edible", "Gummies 10pk", "edible-solid"],
    ["EndProduct", "Non-Solvent based Concentrate", "Chronberry Crunch LR Panda Rosin", "concentrate"],
    // BA-1: real product names received Nov-Dec 2026 (verbatim from inventory_lots).
    ["EndProduct", "Marijuana Mix Infused", "Wedding Cake SugarStix [1g] [D.O.H. COMPLIANT]", "infused-preroll"],
    ["EndProduct", "Marijuana Mix Infused", ".5g Isolated PR Cones 2ct - Isolated June Plum PR Cones - 1g", "infused-preroll-pack"],
    ["EndProduct", "Marijuana Mix Infused", "Infused Bubble Hash Little Snappers - S.S. Boof - 2pk (2x0.5g)", "infused-preroll-pack"],
    ["EndProduct", "Usable Marijuana", "SUNGROWN JOINTS - ICEBOX - 28g", "preroll-pack"],
    ["EndProduct", "Usable Marijuana", "28 pk All Flower (No Shake) Joint Jar - Rozay x Tropicana Cherry #12 - 14g", "preroll-pack"],
    ["EndProduct", "Usable Marijuana", "Pre-Rolls (2x0.5g) Blue Dream", "preroll-pack"],
    ["EndProduct", "Usable Marijuana", "Bacon's Blunts - Clementine - 1g", "blunt"],
    ["EndProduct", "Usable Marijuana", "Sunny Smokes-Red Label - Budget Flower - Sour Diesel - 28g", "popcorn-bud"],
    ["EndProduct", "Concentrate for Inhalation", "Honey Tree - Live Resin 510 Vape - HTE - Master Cheddar - Indica - 1mL", "cartridge"],
    ["Cartridge", "Concentrate for Inhalation", "Kool Faid Nitro - Grapes Gone Wild - 1g Tank", "cartridge"],
    ["IntermediateProduct", "Concentrate for Inhalation", "Rove - RV Diamond Series VR - Blue Dream - 1g", "cartridge"],
    ["EndProduct", "Concentrate for Inhalation", "HSR PLCART 1g Indica - Juiceman DOH", "cartridge"],
    ["IntermediateProduct", "Concentrate for Inhalation", "Terpnado - TN BAR 1g - Blueberry Express - 1g", "disposable-cartridge"],
    ["EndProduct", "Concentrate for Inhalation", "HSR PLUME 1g Indica - Juiceman DOH", "disposable-cartridge"],
    ["IntermediateProduct", "Concentrate for Inhalation", "Rove - RV Diamond Series RTU - Northern Lights - 1g", "disposable-cartridge"],
    ["IntermediateProduct", "Concentrate for Inhalation", "Pagoda - Disposable Vape - GG4 - 1g", "disposable-cartridge"],
    // An explicit, known category still wins over the product-name reading.
    ["Flower", "Usable Marijuana", "Phat Panda Bong Buddies OG Chem", "flower"],
  ];
  for (const [category, inventory_type, product_name, want] of lotCases) {
    const m = mapLotCategory({ category, inventory_type, product_name });
    expect(`D160 ${category} / ${inventory_type} / ${product_name} -> ${want} (got ${JSON.stringify(m)})`, m.kind === "mapped" && m.slug === want);
    expect(`D160 fallback slug ${want} is real`, known.has(want));
  }
  expect("D160 a known category is unchanged by the fallback", (() => { const m = mapLotCategory({ category: "Accessories", inventory_type: "Usable Marijuana", product_name: "Pipe" }); return m.kind === "mapped" && m.slug === "accessories"; })());
  expect("D160 an unknown inventory type still refuses", mapLotCategory({ category: "EndProduct", inventory_type: "Sparkling Unicorn", product_name: "x" }).kind === "refused");
  expect("D160 no inventory type still refuses", mapLotCategory({ category: "Sparkling Unicorn Extract", inventory_type: null, product_name: "x" }).kind === "refused");
  expect("D160 blank stays unknown", mapLotCategory({ category: "", inventory_type: "Usable Cannabis", product_name: "x" }).kind === "unknown");
  for (const t of ["Concentrate for Inhalation", "Usable Cannabis", "Cannabis Mix Packaged", "Cannabis Mix Infused", "Solid Edible", "Liquid Edible", "Topical Ointment", "Tincture", "Capsule"]) {
    const sl = inventoryTypeSlug(t, "x");
    expect(`D160 ${t} never reaches a non-cannabis account`, sl !== null && sl !== "accessories" && sl !== "paraphernalia" && sl !== "merch");
  }

  // A mapped result must never carry a slug outside the chart of accounts.
  for (const s of mappableSlugs()) {
    expect(`mappable slug "${s}" is real`, known.has(s));
  }
}
