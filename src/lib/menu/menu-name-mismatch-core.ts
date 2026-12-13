/**
 * src/lib/menu/menu-name-mismatch-core.ts  (register-scan-fixes E)
 *
 * PURE. Finds published menu cards whose NAME describes a different product
 * than the lots behind them (a card reused for a new lot, or a lot linked to
 * the wrong card). Never renames anything: it returns a reviewed list with a
 * proposed name taken from the lots, and the owner decides (rules 3, 19).
 *
 * How it compares: both names are lowercased, split into words, and the noise
 * is removed: the brand / vendor words, sizes ("3.5g", "100mg", "1:4"),
 * counts ("10pk", "x"), and generic form words ("flower", "cartridge",
 * "gummies", "pre-roll" ...). What is left are the strain / flavor words.
 *   - no shared word at all            -> "mismatch"
 *   - shares less than half of the
 *     smaller side's words (2+ words)  -> "weak"
 *   - otherwise                         -> fine (not listed)
 * Strain shortening is NOT a mismatch: a Rove card named "Apricot Haze" over
 * "Rove - Apricot Haze Live Resin Cartridge 1g" shares every card word.
 * When the card's lots disagree with each other no name is proposed (the same
 * rule propagateLotCorrections uses: siblings that disagree are skipped).
 */

export type MismatchCard = {
  id: string;
  name: string | null;
  productName?: string | null;
  brandName?: string | null;
  vendorName?: string | null;
};

export type MismatchLot = { id: string; productName: string | null; lotCode?: string | null; onHand?: number | null };

export type NameMismatchKind = "mismatch" | "weak";

export type NameMismatchRow = {
  cardId: string;
  cardName: string;
  kind: NameMismatchKind;
  lotNames: string[];
  lotIds: string[];
  /** The lots' product name when they all agree; null when they disagree. */
  proposedName: string | null;
  sharedWords: string[];
};

const GENERIC = new Set(
  (
    "a an and the of with in by for to on at w " +
    "flower flowers bud buds nug nugs smalls shake trim popcorn premium indoor outdoor greenhouse sungrown sun grown " +
    "pre preroll prerolls roll rolls rolled joint joints blunt blunts infused dogwalker dogwalkers mini minis " +
    "cart carts cartridge cartridges disposable disposables vape vapes pod pods pen pens battery 510 aio all one " +
    "live resin rosin hash concentrate concentrates extract extracts wax shatter badder batter budder sugar sauce diamonds diamond crumble distillate oil oils rso co2 htfse hte terp terps " +
    "edible edibles gummy gummies gummie chew chews chocolate chocolates bar bars cookie cookies candy candies mint mints tablet tablets capsule capsules caps softgel softgels " +
    "drink drinks shot shots beverage soda seltzer tincture tinctures drop drops dropper droppers spray topical topicals lotion balm salve cream patch patches " +
    "zero sugar free sugarfree vegan " +
    "pack pk ct count each ea x unit units single multi jar tin tube box bag sample " +
    "g gram grams mg ml oz ounce ounces lb eighth quarter half thc cbd cbn cbg cbc thcv thca delta " +
    "indica sativa hybrid ratio new"
  ).split(/\s+/),
);

/** A size / dose / count / ratio token, e.g. 1g 3.5g 100mg 10pk 2x 1:4 12.5. */
function isMeasure(w: string): boolean {
  return /^\d+(\.\d+)?([a-z]{0,6})?$/.test(w) || /^\d+:\d+$/.test(w) || /^x\d+$/.test(w) || /^\d+x$/.test(w);
}

function rawWords(s: string | null | undefined): string[] {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/(\d)\s*:\s*(\d)/g, "$1:$2")
    .replace(/['\u2019]/g, "")
    .split(/[^a-z0-9.:]+/)
    .map((w) => w.replace(/^[.:]+|[.:]+$/g, ""))
    .filter(Boolean);
}

/** The distinctive words of a product name (strain / flavor), noise removed. */
export function distinctiveWords(name: string | null | undefined, noise: readonly (string | null | undefined)[] = []): string[] {
  const noiseSet = new Set(noise.flatMap((n) => rawWords(n)));
  const out: string[] = [];
  for (const w of rawWords(name)) {
    if (w.length < 2 && !/\d/.test(w)) continue;
    if (GENERIC.has(w) || isMeasure(w) || noiseSet.has(w)) continue;
    // plural / singular: "runtz" stays, "cherries" ~ "cherry"
    const stem = w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("z") ? w.slice(0, -1) : w;
    if (!out.includes(stem)) out.push(stem);
  }
  return out;
}

/** Letters and digits only: "Do-si-dos" and "Dosidos" compare equal. */
function compact(s: string | null | undefined): string {
  return rawWords(s).join("").replace(/[^a-z0-9]/g, "");
}

/** Edit distance <= 1 (one letter added, dropped or changed). */
function nearWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) (i++, j++);
    else {
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else (i++, j++);
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Card names that stand for several products on purpose ("Mixed"). */
const MULTI_PRODUCT_NAMES = new Set(["mixed", "assorted", "variety", "various", "mix", "sampler"]);

/**
 * Is the card name written in another way inside the lot name? Spelling
 * ("Zawts" / "Zawtz"), spacing ("Trainwreck" / "Train Wreck"), or initials
 * ("Baby Shark" / "BS", "Gorilla Glue #4" / "GG4", "Ice Cream Cake" / "ICC").
 */
export function sameNameWrittenDifferently(cardName: string, lotName: string, noise: readonly (string | null | undefined)[] = []): boolean {
  const cardWords = distinctiveWords(cardName, noise);
  const lotCompact = compact(lotName);
  const joined = cardWords.join("");
  if (joined.length >= 5 && lotCompact.includes(joined)) return true;
  const lotWords = distinctiveWords(lotName, noise);
  if (cardWords.length > 0 && cardWords.every((w) => lotWords.some((lw) => nearWord(w, lw)) || (w.length >= 5 && lotCompact.includes(w)))) return true;
  const all = rawWords(cardName).filter((w) => !["a", "an", "and", "the", "of", "x", "w"].includes(w));
  const initials = all.map((w) => (/^\d+$/.test(w) ? w : w[0])).join("");
  if (initials.length >= 2 && rawWords(lotName).includes(initials)) return true;
  return false;
}

function normalizedName(s: string): string {
  return rawWords(s).join(" ");
}

/** Compare one card with its lots. Null when the name fits (or cannot be judged). */
export function checkCardName(card: MismatchCard, lots: readonly MismatchLot[]): NameMismatchRow | null {
  const cardName = (card.name ?? card.productName ?? "").trim();
  const named = lots.filter((l) => (l.productName ?? "").trim() !== "");
  if (!cardName || named.length === 0) return null;
  const noise = [card.brandName, card.vendorName];
  const cardWords = distinctiveWords(cardName, noise);
  if (cardWords.length === 0) return null; // nothing distinctive to judge (e.g. "Pre-Roll 1g")
  if (cardWords.length === 1 && MULTI_PRODUCT_NAMES.has(cardWords[0])) return null; // a "Mixed" card is many products by design
  if (named.some((l) => sameNameWrittenDifferently(cardName, l.productName ?? "", noise))) return null;

  // A lot judged fine by ANY of its own words is enough: compare with the
  // union of the lots' words, and also with the closest single lot.
  let best: { shared: string[]; lotWords: string[] } | null = null;
  for (const l of named) {
    const lw = distinctiveWords(l.productName, noise);
    if (lw.length === 0) continue;
    const shared = cardWords.filter((w) => lw.includes(w));
    if (!best || shared.length / Math.min(cardWords.length, lw.length) > best.shared.length / Math.min(cardWords.length, best.lotWords.length)) {
      best = { shared, lotWords: lw };
    }
  }
  if (!best) return null;
  const smaller = Math.min(cardWords.length, best.lotWords.length);
  let kind: NameMismatchKind | null = null;
  if (best.shared.length === 0) kind = "mismatch";
  else if (smaller >= 2 && best.shared.length / smaller < 0.5) kind = "weak";
  if (!kind) return null;

  const distinctLotNames = [...new Set(named.map((l) => (l.productName ?? "").trim()))];
  const agree = new Set(distinctLotNames.map(normalizedName)).size === 1;
  return {
    cardId: card.id,
    cardName,
    kind,
    lotNames: distinctLotNames,
    lotIds: named.map((l) => l.id),
    proposedName: agree ? distinctLotNames[0] : null,
    sharedWords: best.shared,
  };
}

/** Every card checked; mismatches first, then weak, then by card name. */
export function findNameMismatches(cards: readonly MismatchCard[], lotsByCard: ReadonlyMap<string, readonly MismatchLot[]>): NameMismatchRow[] {
  const rows: NameMismatchRow[] = [];
  for (const c of cards) {
    const r = checkCardName(c, lotsByCard.get(c.id) ?? []);
    if (r) rows.push(r);
  }
  const order: Record<NameMismatchKind, number> = { mismatch: 0, weak: 1 };
  rows.sort((a, b) => order[a.kind] - order[b.kind] || a.cardName.localeCompare(b.cardName));
  return rows;
}

export function __runMenuNameMismatchCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`menu-name-mismatch-core: FAIL ${m}`);
    }
  };
  const lot = (id: string, productName: string | null): MismatchLot => ({ id, productName });

  ok(distinctiveWords("Rove - Apricot Haze Live Resin Cartridge 1g", ["Rove"]).join() === "apricot,haze", "brand, form and size are noise");
  ok(distinctiveWords("A.C. Topical Drops - 250mg THC 1000 CBD 1:4").join() === "a.c", "doses and ratios are noise");
  ok(distinctiveWords("Goodgood Chemdawg Runtz 3.5g", ["Goodgood"]).join() === "chemdawg,runtz", "z-plurals are kept");
  ok(distinctiveWords("Tropicana Cherries").join() === "tropicana,cherry", "ies -> y");

  ok(checkCardName({ id: "c1", name: "Apricot Haze", brandName: "Rove" }, [lot("l1", "Rove - Apricot Haze Live Resin Cartridge 1g")]) === null, "strain shortening is not a mismatch");
  const m = checkCardName({ id: "c2", name: "BLAZE Gummy Zero Sugar Green Apple", brandName: "BLAZE" }, [lot("l2", "BLAZE Gummy Watermelon 100mg")]);
  ok(m?.kind === "mismatch" && m.proposedName === "BLAZE Gummy Watermelon 100mg", "a different flavor is a mismatch, proposed from the lot");
  ok(checkCardName({ id: "c3", name: "Blue Dream", brandName: "X" }, [lot("l3", "X - Blue Dream 3.5g"), lot("l4", "X - Blue Dream 1g")]) === null, "same strain, two sizes, fine");
  const d = checkCardName({ id: "c4", name: "Gelato", brandName: "X" }, [lot("l5", "X - Runtz 1g"), lot("l6", "X - Zkittlez 1g")]);
  ok(d?.kind === "mismatch" && d.proposedName === null, "lots that disagree get no proposed name");
  const w = checkCardName({ id: "c5", name: "Lemon Cherry Gelato Sherbet", brandName: "X" }, [lot("l7", "X - Lemon Kush Haze Diesel")]);
  ok(w?.kind === "weak", "one shared word of four is weak");
  ok(checkCardName({ id: "c6", name: "Pre-Roll 1g" }, [lot("l8", "Anything")]) === null, "a card with no distinctive words is not judged");
  ok(checkCardName({ id: "c7", name: "Blue Dream" }, []) === null, "a card with no lots is not judged");
  ok(checkCardName({ id: "c8", name: "Blue Dream" }, [lot("l9", null)]) === null, "lots with no name are not judged");
  ok(checkCardName({ id: "c9", name: "Gelato", brandName: "X" }, [lot("a", "X - Runtz 1g"), lot("b", "X - Gelato 1g")]) === null, "the closest lot decides (one lot matches)");
  ok(checkCardName({ id: "s1", name: "Dosidos" }, [lot("a", "Mindmelt Live Resin Vape Cart - Do-si-dos - 1g")]) === null, "spacing / hyphens are the same name");
  ok(checkCardName({ id: "s2", name: "Zawts" }, [lot("a", "HF Bloom Cartridge - Zawtz Fired")]) === null, "one letter different is the same name");
  ok(checkCardName({ id: "s3", name: "Baby Shark" }, [lot("a", "BFF - AIO BAE - BS - 1g")]) === null, "initials are the same name");
  ok(checkCardName({ id: "s4", name: "Gorilla Glue #4" }, [lot("a", "Pre-Roll 5-Pack - GG4 (I) - 2.5g")]) === null, "initials with a number");
  ok(checkCardName({ id: "s5", name: "Pave" }, [lot("a", "Fire Bros. - Pav\u00e9 - 14g")]) === null, "accents are ignored");
  ok(checkCardName({ id: "s8", name: "Ice Cream Cake" }, [lot("a", "Gushy-Cartridge-ICC-1g")]) === null, "initials count every word (ICC)");
  ok(checkCardName({ id: "s6", name: "Mixed" }, [lot("a", "Premium - Mango 1g")]) === null, "a Mixed card is not judged");
  ok(checkCardName({ id: "s7", name: "Grape" }, [lot("a", "SMC - Infused Joint 1g - Blueberry - 1g")])?.kind === "mismatch", "a different flavor is still a mismatch");

  const rows = findNameMismatches(
    [
      { id: "w", name: "Lemon Cherry Gelato Sherbet", brandName: "X" },
      { id: "z", name: "Zeta Strain", brandName: "X" },
      { id: "a", name: "Alpha Strain", brandName: "X" },
      { id: "f", name: "Fine One", brandName: "X" },
    ],
    new Map<string, MismatchLot[]>([
      ["w", [lot("1", "X Lemon Kush Haze Diesel")]],
      ["z", [lot("2", "X Other Thing")]],
      ["a", [lot("3", "X Different Product")]],
      ["f", [lot("4", "X Fine One 1g")]],
    ]),
  );
  ok(rows.map((r) => r.cardId).join() === "a,z,w", "mismatches first (by name), then weak; fine cards omitted");
  return { passed, failed };
}
