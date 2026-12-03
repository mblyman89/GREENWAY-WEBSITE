/**
 * src/lib/inventory/brand-assign-core.ts  (VB S2)
 *
 * WHY THIS EXISTS. The owner (verbatim): "I need an easier way to select
 * products to be moved to the new brands ... Select one or many" and "make
 * sure nothing blocks updating and changing brands ... so the changes show up
 * on the website, on all pages of the website where that data would be used."
 *
 * Fixing ONE lot at a time could never change a mastered website card that
 * sells several lots: planLotDetailsPropagation (rightly) leaves a card alone
 * when another lot on it has a different brand. A bulk assignment fixes all of
 * them together, so the lots IN THE SELECTION count as already agreeing. Lots
 * outside the selection still protect the card (never a silent overwrite).
 *
 * This core plans the ONE write path every brand assignment uses
 * (docs/VENDOR-BRAND-CONNECTIVITY.md section 5), in this order:
 *   1. inventory_lots.brand_id                       (the source of truth)
 *   2. approved onboarding drafts (brand_name)       (the next delivery recalls it)
 *   3. product_enrichments.brand_id, existing rows   (the card overlay must not
 *      show a stale brand: card-identity.ts prefers the published enrichment)
 *   4. menu_items.brand_name, published + staged     (what customers see)
 * Plain data in, plain data out. The store performs the writes.
 */
import {
  planLotDetailsPropagation,
  type DetailsCard,
  type DetailsCardPatch,
  type DetailsCardSkip,
  type SiblingLotFacts,
} from "@/lib/inventory/lot-details-propagation-core";
import { cardBelongsToLot } from "@/lib/inventory/lot-strain-propagation-core";

export const BRAND_ASSIGN_AUDIT = "inventory_lot.brand_bulk_assigned";
/** Most lots one assignment may touch (rule 18: bounded work per click). */
export const BRAND_ASSIGN_MAX = 500;

export type AssignLot = {
  id: string;
  posProductKey: string | null;
  brandId: string | null;
  brandName: string | null;
};

export type AssignDraft = { id: string; lotId: string; brandName: string | null };
export type AssignEnrichment = { posProductKey: string; brandId: string | null };

export type BrandAssignPlan = {
  /** Lots whose brand_id changes. */
  lotIds: string[];
  /** Lots already on the brand (nothing to do). */
  already: number;
  draftPatches: { id: string; brand_name: string | null }[];
  enrichmentKeys: string[];
  cardPatches: DetailsCardPatch[];
  cardsSkipped: DetailsCardSkip[];
  cardsAlready: number;
};

/** Parse the ticked lot ids from a form (deduped, bounded, uuid-shaped only). */
export function parseLotSelection(values: readonly unknown[]): { ok: true; ids: string[] } | { ok: false; error: string } {
  const ids = [...new Set(values.map((v) => String(v ?? "").trim()).filter((v) => /^[0-9a-f-]{36}$/i.test(v)))];
  if (ids.length === 0) return { ok: false, error: "Tick at least one product first." };
  if (ids.length > BRAND_ASSIGN_MAX) return { ok: false, error: `That is ${ids.length} products; do at most ${BRAND_ASSIGN_MAX} at a time.` };
  return { ok: true, ids };
}

export function planBrandAssign(input: {
  lots: readonly AssignLot[];
  brand: { id: string | null; name: string | null };
  /** Every website card that sells any selected lot (published + staged). */
  cards: readonly DetailsCard[];
  /**
   * Facts of the lots on those cards that are NOT in the selection, by
   * pos_product_key. The store builds it from unticked lots only, so a key
   * whose every lot is ticked is absent (and counts as agreeing), while a key
   * that still has an unticked lot of another brand keeps protecting the card.
   */
  siblings: ReadonlyMap<string, SiblingLotFacts>;
  /** Approved drafts linked to the selected lots. */
  drafts: readonly AssignDraft[];
  enrichments: readonly AssignEnrichment[];
}): BrandAssignPlan {
  const target = { id: input.brand.id, name: (input.brand.name ?? "").trim() || null };
  const plan: BrandAssignPlan = { lotIds: [], already: 0, draftPatches: [], enrichmentKeys: [], cardPatches: [], cardsSkipped: [], cardsAlready: 0 };
  const change = input.lots.filter((l) => {
    const same = (l.brandId ?? null) === target.id;
    if (same) plan.already += 1;
    return !same;
  });
  plan.lotIds = change.map((l) => l.id);

  // A selected key with no unticked lot agrees with the target (all of its
  // lots are being changed now). One that still has an unticked lot keeps that
  // lot's facts, so the card is protected (never a silent overwrite).
  const sib = new Map(input.siblings);
  const selectedKeys = new Set(input.lots.map((l) => (l.posProductKey ?? "").trim()).filter(Boolean));
  for (const k of selectedKeys) {
    if (!sib.has(k)) sib.set(k, { strainType: null, strainName: null, vendorId: null, brandId: target.id });
  }

  // Cards: plan per selected lot (even "already" lots - their card may be stale),
  // then merge by card id. A card skipped for one lot but patched for another
  // cannot happen (same sibling map); keep the first verdict per card.
  const seenCard = new Set<string>();
  for (const l of input.lots) {
    const key = (l.posProductKey ?? "").trim();
    if (!key) continue;
    const p = planLotDetailsPropagation({
      posProductKey: key,
      change: { brand: { from: l.brandName, to: target.name, toId: target.id } },
      cards: input.cards,
      siblings: sib,
      drafts: [],
    });
    for (const c of p.cardPatches) {
      if (seenCard.has(c.id)) continue;
      seenCard.add(c.id);
      plan.cardPatches.push(c);
    }
    for (const s of p.cardsSkipped) {
      if (seenCard.has(s.id)) continue;
      seenCard.add(s.id);
      plan.cardsSkipped.push(s);
    }
  }
  const belongsToSome = (c: DetailsCard) => [...selectedKeys].some((k) => cardBelongsToLot(c, k));
  plan.cardsAlready = input.cards.filter((c) => !seenCard.has(c.id) && belongsToSome(c)).length;

  const changeIds = new Set(input.lots.map((l) => l.id));
  for (const d of input.drafts) {
    if (!changeIds.has(d.lotId)) continue;
    if ((d.brandName ?? "").trim() === (target.name ?? "")) continue;
    plan.draftPatches.push({ id: d.id, brand_name: target.name });
  }
  for (const e of input.enrichments) {
    if (!selectedKeys.has(e.posProductKey)) continue;
    if ((e.brandId ?? null) === target.id) continue;
    plan.enrichmentKeys.push(e.posProductKey);
  }
  return plan;
}

/** One plain-language sentence for the banner. */
export function brandAssignSummary(
  brandName: string | null,
  r: { lots: number; already: number; cards: number; cardsSkipped: number; drafts: number; enrichments: number; errors: readonly string[] },
): string {
  const b = brandName ? `"${brandName}"` : "no brand";
  const parts = [`${r.lots} product${r.lots === 1 ? "" : "s"} moved to ${b}`];
  if (r.already) parts.push(`${r.already} already had it`);
  if (r.cards) parts.push(`${r.cards} website card${r.cards === 1 ? "" : "s"} updated`);
  if (r.cardsSkipped)
    parts.push(`${r.cardsSkipped} card${r.cardsSkipped === 1 ? "" : "s"} kept their brand because they also sell lots you did not tick (tick those too)`);
  let out = parts.join("; ") + ".";
  if (r.errors.length) out += ` Not everything saved: ${r.errors.slice(0, 2).join("; ")}.`;
  return out;
}

export function __runBrandAssignCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`brand-assign-core FAIL: ${name}`);
    }
  };
  const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
  ok("parse: empty refused", !parseLotSelection([]).ok);
  const p = parseLotSelection([U(1), U(1), "junk", U(2)]);
  ok("parse: dedupe + junk dropped", p.ok && p.ids.length === 2);
  ok("parse: cap", !parseLotSelection(Array.from({ length: BRAND_ASSIGN_MAX + 1 }, (_, i) => U(i + 1))).ok);

  // A mastered card sells lots A and B (both Clarity); C is a third lot on it NOT selected.
  const card = (id: string, src: string, variants: string[], brand: string): DetailsCard => ({
    id, versionStatus: "published", sourceItemId: src, name: "Rove Cart", productName: null, brandName: brand,
    vendorName: "Clarity Farms", strainName: null, description: null, variantSourceIds: variants,
  });
  const lots: AssignLot[] = [
    { id: "la", posProductKey: "A", brandId: "b-clar", brandName: "Clarity Farms" },
    { id: "lb", posProductKey: "B", brandId: "b-clar", brandName: "Clarity Farms" },
  ];
  const sibs = new Map<string, SiblingLotFacts>(); // nothing unticked
  const plan = planBrandAssign({
    lots,
    brand: { id: "b-rove", name: "Rove" },
    cards: [card("c1", "A", ["A-onboarded", "B-onboarded"], "Clarity Farms")],
    siblings: sibs,
    drafts: [{ id: "d1", lotId: "la", brandName: "Clarity Farms" }, { id: "dx", lotId: "other", brandName: "x" }],
    enrichments: [{ posProductKey: "A", brandId: "b-clar" }, { posProductKey: "Z", brandId: "b-clar" }, { posProductKey: "B", brandId: "b-rove" }],
  });
  ok("both lots change", plan.lotIds.join() === "la,lb" && plan.already === 0);
  ok("card patched once (selection agrees)", plan.cardPatches.length === 1 && plan.cardPatches[0].patch.brand_name === "Rove" && plan.cardsSkipped.length === 0);
  ok("draft patched for selected lot only", plan.draftPatches.length === 1 && plan.draftPatches[0].id === "d1" && plan.draftPatches[0].brand_name === "Rove");
  ok("stale enrichment overlay fixed, unrelated + already left", plan.enrichmentKeys.join() === "A");

  // Same, but lot C (not selected) on the card disagrees -> card kept + reported.
  const sibs2 = new Map(sibs);
  sibs2.set("C", { strainType: null, strainName: null, vendorId: "v", brandId: "b-clar" });
  const plan2 = planBrandAssign({
    lots, brand: { id: "b-rove", name: "Rove" },
    cards: [card("c1", "A", ["A-onboarded", "B-onboarded", "C-onboarded"], "Clarity Farms")],
    siblings: sibs2, drafts: [], enrichments: [],
  });
  ok("outside sibling protects card", plan2.cardPatches.length === 0 && plan2.cardsSkipped.length === 1 && plan2.lotIds.length === 2);

  // Key B has an UNTICKED lot of another brand -> the card is protected.
  const plan2b = planBrandAssign({
    lots, brand: { id: "b-rove", name: "Rove" },
    cards: [card("c1", "A", ["A-onboarded", "B-onboarded"], "Clarity Farms")],
    siblings: new Map([["B", { strainType: null, strainName: null, vendorId: "v", brandId: "b-clar" }]]), drafts: [], enrichments: [],
  });
  ok("partly ticked key protects card", plan2b.cardPatches.length === 0 && plan2b.cardsSkipped.length === 1);

  // Already on the brand, but the card text is stale -> card still fixed.
  const plan3 = planBrandAssign({
    lots: [{ id: "la", posProductKey: "A", brandId: "b-rove", brandName: "Rove" }],
    brand: { id: "b-rove", name: "Rove" },
    cards: [card("c1", "A", [], "Clarity Farms")],
    siblings: new Map(), drafts: [], enrichments: [],
  });
  ok("already lot: no lot write, stale card fixed", plan3.lotIds.length === 0 && plan3.already === 1 && plan3.cardPatches.length === 1);
  const plan4 = planBrandAssign({
    lots: [{ id: "la", posProductKey: "A", brandId: "b-rove", brandName: "Rove" }],
    brand: { id: "b-rove", name: "Rove" },
    cards: [card("c1", "A", [], "Rove")],
    siblings: new Map(), drafts: [], enrichments: [],
  });
  ok("all in sync: card counted already", plan4.cardPatches.length === 0 && plan4.cardsAlready === 1);
  const plan5 = planBrandAssign({
    lots: [{ id: "la", posProductKey: null, brandId: null, brandName: null }],
    brand: { id: "b-rove", name: "Rove" }, cards: [], siblings: new Map(), drafts: [], enrichments: [],
  });
  ok("no key: lot still changes", plan5.lotIds.join() === "la" && plan5.cardPatches.length === 0);
  const sum = brandAssignSummary("Rove", { lots: 2, already: 1, cards: 1, cardsSkipped: 1, drafts: 0, enrichments: 0, errors: [] });
  ok("summary", sum.startsWith('2 products moved to "Rove"') && sum.includes("tick those too"));
  return { passed, failed };
}
