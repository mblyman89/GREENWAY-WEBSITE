/**
 * src/lib/accounting/inventory-corrections-core.ts   (GW-078, GW-094)
 *
 * One draft per finished Pacific day for every correction that changed the
 * shelf: shrink, damage, theft, seizure, destruction, count corrections, and
 * the units the system adds so a sale can go through (owner decision D261).
 * Fewer units: debit 60810 Inventory Shrink & Destruction, credit the lot's own
 * inventory account. More units: the reverse. Pure. Money in integer cents.
 *
 * WHY COST OF GOODS. Reg. 1.471-2(d) accepts book inventories that are kept
 * right by physical counts and adjusted to them. Reg. 1.165-8(e): the theft
 * deduction rules do not apply to a theft loss reflected in inventories.
 * Account 60810 was set up for exactly this (0173).
 *
 * WHAT IS LEFT OUT, because something else already carries its cost:
 *   receive            the vendor bill
 *   return             a restocked return: refunds:<day>#cogs puts it back
 *   destroyed returns  their cost stayed in COGS (refund-cogs-core.ts)
 *   audit postings     audit:<session>
 *   Oct 30 count       opening inventory (migration-stock-core.ts)
 *   D183 repairs       the shelf did not change
 *   vendor returns     belong against what the vendor owes back, not shrink
 * SAMPLES that cost money are also left out and named. A sample is given away,
 * so calling it cost of goods would claim something 280E may not allow. That
 * account is a person's decision. (Trade samples arrive at $0.00.)
 *
 * STARTS 1/1/2027 (the finding: do not backfill 2026). The opening inventory
 * is the shelf itself, so earlier corrections are already inside it.
 */
import { INVENTORY_CATEGORIES, inventoryAccountCode } from "./coa-core";
import { isMigrationCountAdjustment } from "./migration-stock-core";
import type { JournalDraft, JournalLineDraft } from "./ledger-core";

export const CORRECTIONS_SOURCE_PREFIX = "inventory-corrections";
export const CORRECTIONS_FIRST_DAY = "2027-01-01";
export const SHRINK_ACCOUNT = "60810";
/** The start of every note the system writes when it adds units for a sale (D261). */
export const AUTO_TOP_UP_NOTE = "Auto top-up (D261):";
const LOT_REPAIR_NOTE = "D183 lot repair:";

export function correctionsSourceRef(day: string): string {
  return `${CORRECTIONS_SOURCE_PREFIX}:${day}`;
}

export function isAutoTopUp(r: { reason: string; note: string | null }): boolean {
  return r.reason === "count" && (r.note ?? "").startsWith(AUTO_TOP_UP_NOTE);
}

const BOOKED_REASONS: Readonly<Record<string, string>> = {
  shrink: "Shrink",
  damage: "Damage",
  theft: "Theft",
  seizure: "Seizure",
  destruction: "Destruction",
  recall: "Recall",
  count: "Count correction",
  other: "Other correction",
};

export type Adjustment = { id: string; lotId: string; qtyDelta: number; reason: string; note: string | null };
/** Adjustments whose cost another entry already carries. */
export type CarriedElsewhere = { auditIds: ReadonlySet<string>; customerReturnIds: ReadonlySet<string>; vendorReturnIds: ReadonlySet<string> };
export type CorrectionKind = "book" | "carried" | "vendor_return" | "sample" | "unknown";

export function classifyAdjustment(a: Adjustment, x: CarriedElsewhere): CorrectionKind {
  if (a.reason === "receive" || a.reason === "return") return "carried";
  if (x.auditIds.has(a.id) || x.customerReturnIds.has(a.id)) return "carried";
  if (x.vendorReturnIds.has(a.id)) return "vendor_return";
  if (isMigrationCountAdjustment(a) || (a.reason === "count" && (a.note ?? "").startsWith(LOT_REPAIR_NOTE))) return "carried";
  if (a.reason === "sample" || a.reason === "employee_sample") return "sample";
  return a.reason in BOOKED_REASONS ? "book" : "unknown";
}

export type CorrectionLot = { id: string; label: string; unitCostCents: number | null; categorySlug: string | null };

/** `qty` may be fractional (weight lots), so the product is rounded once, half away from zero. */
export function correctionCents(qtyDelta: number, unitCostCents: number): number {
  const v = Math.abs(qtyDelta) * unitCostCents;
  const r = Math.floor(v + 0.5 + 1e-9);
  return r === 0 ? 0 : qtyDelta < 0 ? -r : r;
}

export type CorrectionsOutcome =
  | { kind: "journal"; journal: JournalDraft; netCents: number; count: number; message: string }
  | { kind: "nothing"; message: string }
  | { kind: "refused"; code: string; message: string };

const usd = (c: number) => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toFixed(2)}`;

export function buildCorrectionsJournal(day: string, adjustments: readonly Adjustment[], lots: ReadonlyMap<string, CorrectionLot>, carried: CarriedElsewhere): CorrectionsOutcome {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { kind: "refused", code: "CORRECTIONS_BAD_DAY", message: "Pick a day. Nothing was drafted." };
  if (day < CORRECTIONS_FIRST_DAY) {
    return { kind: "refused", code: "CORRECTIONS_BEFORE_2027", message: "Corrections before 1/1/2027 are already inside the opening inventory. Nothing was drafted." };
  }
  const known = new Map<string, string>(INVENTORY_CATEGORIES.map((c) => [c.slug as string, inventoryAccountCode(c.slot)]));
  const by = new Map<string, { account: string; what: string; slug: string; cents: number; count: number }>();
  const leftOut: string[] = [];
  let count = 0;
  for (const a of [...adjustments].sort((p, q) => p.id.localeCompare(q.id))) {
    const kind = classifyAdjustment(a, carried);
    if (kind === "carried" || a.qtyDelta === 0) continue;
    const lot = lots.get(a.lotId);
    if (!lot) return { kind: "refused", code: "CORRECTIONS_NO_LOT", message: `A correction on ${day} points at a lot that could not be found. Nothing was drafted.` };
    if (lot.unitCostCents === null || !Number.isFinite(lot.unitCostCents) || lot.unitCostCents < 0) {
      return { kind: "refused", code: "CORRECTIONS_NO_COST", message: `${lot.label} has no cost, so its correction on ${day} cannot be valued. Enter the lot's cost, then draft again. Nothing was drafted.` };
    }
    const cents = correctionCents(a.qtyDelta, lot.unitCostCents);
    if (cents === 0) continue; // a $0.00 trade sample moves no money
    if (kind !== "book") {
      const why = kind === "sample" ? "a sample" : kind === "vendor_return" ? "sent back to the vendor" : `reason "${a.reason}"`;
      leftOut.push(`${lot.label} (${why}, ${usd(Math.abs(cents))})`);
      continue;
    }
    const account = known.get(lot.categorySlug ?? "");
    if (!account) {
      return { kind: "refused", code: "CORRECTIONS_NO_CATEGORY", message: `${lot.label} has no product group that matches an inventory account. Fix the lot's category, then draft again. Nothing was drafted.` };
    }
    const what = isAutoTopUp(a) ? "Added so a sale could go through" : BOOKED_REASONS[a.reason]!;
    const key = `${account}|${what}|${cents < 0}`;
    const g = by.get(key) ?? { account, what, slug: lot.categorySlug!, cents: 0, count: 0 };
    g.cents += cents;
    g.count += 1;
    by.set(key, g);
    count += 1;
  }
  const tail = leftOut.length > 0 ? ` Left out, needs its own entry: ${leftOut.join("; ")}.` : "";
  if (by.size === 0) return { kind: "nothing", message: `No inventory correction to book for ${day}.${tail}` };
  const lines: JournalLineDraft[] = [];
  let net = 0;
  for (const [, g] of [...by].sort(([p], [q]) => p.localeCompare(q))) {
    const description = `${g.what} - ${g.slug} (${g.count})`;
    net += g.cents;
    lines.push({ lineNo: lines.length + 1, accountCode: g.account, entityCode: "greenway", amountCents: g.cents, costClass: "none", description });
    lines.push({ lineNo: lines.length + 1, accountCode: SHRINK_ACCOUNT, entityCode: "greenway", amountCents: -g.cents, costClass: "cogs_direct", description });
  }
  return {
    kind: "journal",
    netCents: net,
    count,
    message: `${count} correction${count === 1 ? "" : "s"} on ${day} changed inventory by ${usd(net)}.${tail}`,
    journal: {
      entityCode: "greenway",
      journalDate: day,
      sourceKind: "inventory",
      sourceRef: correctionsSourceRef(day),
      memo: `Inventory corrections ${day} (${count})`,
      assumptionNote: `Each correction is its quantity times the lot's unit cost.${tail}`,
      lines,
    },
  };
}

/** Finished days, oldest first, with something to book and no entry of any status. */
export function correctionDaysWithoutEntry(rows: readonly { day: string; adjustment: Adjustment }[], carried: CarriedElsewhere, existingRefs: ReadonlySet<string>, today: string): string[] {
  const days = new Set<string>();
  for (const r of rows) {
    if (r.day >= today || r.day < CORRECTIONS_FIRST_DAY) continue;
    if (classifyAdjustment(r.adjustment, carried) !== "book" || r.adjustment.qtyDelta === 0) continue;
    if (!existingRefs.has(correctionsSourceRef(r.day))) days.add(r.day);
  }
  return [...days].sort();
}

export type TopUp = { vendor: string; productKey: string; units: number; cents: number };
/** GW-094: which vendors' deliveries keep coming up short of what was sold. Most units first. */
export function topUpsByVendor(rows: readonly TopUp[]): { vendor: string; times: number; products: number; units: number; cents: number }[] {
  const by = new Map<string, { times: number; keys: Set<string>; units: number; cents: number }>();
  for (const r of rows) {
    const g = by.get(r.vendor) ?? { times: 0, keys: new Set<string>(), units: 0, cents: 0 };
    g.times += 1;
    g.keys.add(r.productKey);
    g.units += r.units;
    g.cents += r.cents;
    by.set(r.vendor, g);
  }
  return [...by].map(([vendor, g]) => ({ vendor, times: g.times, products: g.keys.size, units: g.units, cents: g.cents })).sort((a, b) => b.units - a.units || a.vendor.localeCompare(b.vendor));
}

export function __runInventoryCorrectionsTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`FAIL inventory-corrections: ${m}`);
    }
  };
  const slug = INVENTORY_CATEGORIES[0]!.slug as string;
  const inv = inventoryAccountCode(INVENTORY_CATEGORIES[0]!.slot);
  const lots = new Map<string, CorrectionLot>([
    ["L", { id: "L", label: "Lot L", unitCostCents: 500, categorySlug: slug }],
    ["Z", { id: "Z", label: "Lot Z", unitCostCents: 0, categorySlug: slug }],
    ["N", { id: "N", label: "Lot N", unitCostCents: null, categorySlug: slug }],
    ["U", { id: "U", label: "Lot U", unitCostCents: 500, categorySlug: "mystery" }],
  ]);
  const none: CarriedElsewhere = { auditIds: new Set(), customerReturnIds: new Set(), vendorReturnIds: new Set() };
  const adj = (id: string, reason: string, qtyDelta: number, note: string | null = null, lotId = "L"): Adjustment => ({ id, lotId, qtyDelta, reason, note });
  const d = "2027-01-05";
  const sum = (o: CorrectionsOutcome, code: string) => (o.kind === "journal" ? o.journal.lines.filter((l) => l.accountCode === code).reduce((s, l) => s + l.amountCents, 0) : NaN);

  const shrink = buildCorrectionsJournal(d, [adj("1", "shrink", -2)], lots, none);
  ok(sum(shrink, SHRINK_ACCOUNT) === 1000 && sum(shrink, inv) === -1000, "a shrink of 2 units at $5.00 posts $10.00");
  const top = buildCorrectionsJournal(d, [adj("1", "count", 1, `${AUTO_TOP_UP_NOTE} sale x sold 1 more than on hand; recount this lot.`)], lots, none);
  ok(sum(top, SHRINK_ACCOUNT) === -500 && sum(top, inv) === 500, "units added for a sale come back out of cost of goods");
  ok(buildCorrectionsJournal(d, [adj("1", "receive", 5), adj("2", "return", 1)], lots, none).kind === "nothing", "receiving and restocked returns are not booked twice");
  const x: CarriedElsewhere = { auditIds: new Set(["a"]), customerReturnIds: new Set(["c"]), vendorReturnIds: new Set(["v"]) };
  ok(buildCorrectionsJournal(d, [adj("a", "count", -1), adj("c", "destruction", -1)], lots, x).kind === "nothing", "audits and destroyed returns are carried elsewhere");
  const v = buildCorrectionsJournal(d, [adj("v", "other", -1)], lots, x);
  ok(v.kind === "nothing" && v.message.includes("sent back to the vendor"), "a vendor return is named, not called shrink");
  ok(buildCorrectionsJournal(d, [adj("1", "count", 4, "D183 lot repair: sales show 4")], lots, none).kind === "nothing", "a repair that left the shelf alone is not booked");
  ok(buildCorrectionsJournal(d, [adj("1", "employee_sample", -1, null, "Z")], lots, none).kind === "nothing", "a free sample moves no money");
  const smp = buildCorrectionsJournal(d, [adj("1", "employee_sample", -1), adj("2", "damage", -1)], lots, none);
  ok(sum(smp, SHRINK_ACCOUNT) === 500 && smp.message.includes("a sample, $5.00"), "a sample that cost money is named and left out of cost of goods");
  ok(buildCorrectionsJournal(d, [adj("1", "shrink", -1, null, "N")], lots, none).kind === "refused", "an unknown cost is never zero");
  ok(buildCorrectionsJournal(d, [adj("1", "shrink", -1, null, "U")], lots, none).kind === "refused", "an unknown product group is refused");
  ok(buildCorrectionsJournal("2026-12-31", [adj("1", "shrink", -1)], lots, none).kind === "refused", "2026 is not backfilled");
  const both = buildCorrectionsJournal(d, [adj("1", "count", 1), adj("2", "count", -1)], lots, none);
  ok(both.kind === "journal" && both.journal.lines.length === 4 && both.netCents === 0, "overs and shorts are both shown, never netted away");
  ok(both.kind === "journal" && both.journal.lines.reduce((s, l) => s + l.amountCents, 0) === 0, "balanced");
  ok(correctionCents(-0.5, 333) === -167 && correctionCents(0.5, 333) === 167, "one rounding, same size both ways");
  const rows = [
    { day: "2027-01-05", adjustment: adj("1", "shrink", -1) },
    { day: "2027-01-04", adjustment: adj("2", "shrink", -1) },
    { day: "2026-12-30", adjustment: adj("3", "shrink", -1) },
    { day: "2027-01-06", adjustment: adj("4", "shrink", -1) },
    { day: "2027-01-03", adjustment: adj("5", "receive", 1) },
  ];
  ok(correctionDaysWithoutEntry(rows, none, new Set(), "2027-01-06").join() === "2027-01-04,2027-01-05", "finished 2027 days only, oldest first");
  ok(correctionDaysWithoutEntry(rows, none, new Set([correctionsSourceRef("2027-01-04")]), "2027-01-06").join() === "2027-01-05", "a day with an entry is not asked for again");
  const tv = topUpsByVendor([{ vendor: "A", productKey: "p", units: 1, cents: 5 }, { vendor: "B", productKey: "q", units: 3, cents: 9 }, { vendor: "A", productKey: "p", units: 1, cents: 5 }]);
  ok(tv[0]!.vendor === "B" && tv[1]!.times === 2 && tv[1]!.products === 1 && tv[1]!.units === 2, "top-ups grouped by vendor");
  return { passed, failed };
}
