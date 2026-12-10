/**
 * src/lib/reports/competitions-core.ts - COMP C1 (pure, no I/O)
 *
 * Vendor / brand sales competitions ("SPIFFs"). A competition is a saved RULE:
 * which sales lines count, over which Pacific store days, scored by which
 * metric, for which employees. This file owns every decision about that rule.
 * The store (competitions-store.ts) only loads rows and hands them here.
 *
 * HOW THE BIG PLAYERS DO IT (SparkPlug, ENDVR, Xactly/Spiff, Hoopla):
 *   - Three formats: leaderboard contest, commission per unit, team goal. We ship
 *     leaderboard + individual goal (commission is the payroll system's job).
 *   - Qualifying products are picked by ANY mix of dimensions. Within one
 *     dimension the picks are OR ("Brand A or Brand B"); across dimensions they
 *     are AND ("Brand A AND Pre-roll AND 1 g"). An empty dimension = no limit.
 *   - Standings come straight from the register (POS-verified), never self-report.
 *   - Returns come off the seller's score (a returned sale is not a sale).
 *   - Results are frozen when the contest closes, so a late edit or return can
 *     never change who already won.
 *   - Ties share a rank (1, 1, 3), the standard competition ranking.
 */

export const COMPETITION_METRICS = ["net_sales", "units", "tickets"] as const;
export type CompetitionMetric = (typeof COMPETITION_METRICS)[number];
export const COMPETITION_FORMATS = ["leaderboard", "goal"] as const;
export type CompetitionFormat = (typeof COMPETITION_FORMATS)[number];

export const METRIC_LABEL: Record<CompetitionMetric, string> = {
  net_sales: "Net sales ($)",
  units: "Units sold",
  tickets: "Tickets with a qualifying item",
};

/** Which sales lines count. Every list is OR inside, AND across lists. */
export type CompetitionRules = {
  vendorIds?: string[];
  brandIds?: string[];
  categories?: string[];
  inventoryTypes?: string[];
  productKeys?: string[];
  /** Free-text "name contains" (case-insensitive), e.g. "live resin". */
  nameContains?: string[];
  /** Package size in grams, e.g. [1, 3.5]. Matched to 0.01 g. */
  sizesGrams?: number[];
  /** Only full-price lines (no discount) count. */
  fullPriceOnly?: boolean;
};

/** One register line with everything needed to score it. Money in cents. */
export type CompetitionLine = {
  orderId: string;
  employeeId: string | null;
  placedAt: string;
  productKey: string | null;
  productName: string;
  vendorId: string | null;
  brandId: string | null;
  category: string | null;
  inventoryType: string | null;
  unitGrams: number | null;
  quantity: number;
  unitPriceMinor: number;
  regularPriceMinor: number | null;
  returnedQty: number;
  refundMinor: number;
};

export type StandingRow = {
  employeeId: string;
  rank: number;
  score: number;
  units: number;
  netSalesMinor: number;
  tickets: number;
  qualified: boolean;
  goalPct: number | null;
};

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const uniq = (xs: readonly string[] | undefined) => Array.from(new Set((xs ?? []).map((x) => x.trim()).filter(Boolean)));

/** Clean a rules object from a form/JSON. Unknown keys dropped, empty lists removed. */
export function normalizeRules(raw: unknown): CompetitionRules {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const list = (k: string) => (Array.isArray(r[k]) ? uniq((r[k] as unknown[]).filter((x): x is string => typeof x === "string")) : []);
  const out: CompetitionRules = {};
  const ids = (k: "vendorIds" | "brandIds") => list(k).map((x) => x.toLowerCase());
  if (ids("vendorIds").length) out.vendorIds = ids("vendorIds");
  if (ids("brandIds").length) out.brandIds = ids("brandIds");
  if (list("categories").length) out.categories = list("categories");
  if (list("inventoryTypes").length) out.inventoryTypes = list("inventoryTypes");
  if (list("productKeys").length) out.productKeys = list("productKeys");
  if (list("nameContains").length) out.nameContains = list("nameContains");
  const sizes = Array.isArray(r.sizesGrams)
    ? Array.from(new Set((r.sizesGrams as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n > 0)))
    : [];
  if (sizes.length) out.sizesGrams = sizes;
  if (r.fullPriceOnly === true) out.fullPriceOnly = true;
  return out;
}

/** True when the rule has no product limit at all (every sale counts). */
export function rulesAreOpen(r: CompetitionRules): boolean {
  return Object.keys(normalizeRules(r)).filter((k) => k !== "fullPriceOnly").length === 0;
}

/** Does this line qualify under the rule? */
export function lineQualifies(line: CompetitionLine, rules: CompetitionRules): boolean {
  const r = rules;
  if (r.vendorIds?.length && !r.vendorIds.includes(norm(line.vendorId))) return false;
  if (r.brandIds?.length && !r.brandIds.includes(norm(line.brandId))) return false;
  if (r.categories?.length && !r.categories.some((c) => norm(c) === norm(line.category))) return false;
  if (r.inventoryTypes?.length && !r.inventoryTypes.some((t) => norm(t) === norm(line.inventoryType))) return false;
  if (r.productKeys?.length && !r.productKeys.some((k) => norm(k) === norm(line.productKey))) return false;
  if (r.nameContains?.length && !r.nameContains.some((n) => norm(line.productName).includes(norm(n)))) return false;
  if (r.sizesGrams?.length) {
    const g = line.unitGrams;
    if (g == null || !r.sizesGrams.some((s) => Math.abs(s - g) < 0.005)) return false;
  }
  if (r.fullPriceOnly && line.regularPriceMinor != null && line.unitPriceMinor < line.regularPriceMinor) return false;
  return true;
}

/** Plain-English summary of a rule, for the leaderboard header. */
export function describeRules(r: CompetitionRules, names: { vendors?: Map<string, string>; brands?: Map<string, string> } = {}): string {
  const parts: string[] = [];
  const nm = (ids: string[] | undefined, m?: Map<string, string>) => (ids ?? []).map((id) => m?.get(id) ?? "unknown").join(" or ");
  if (r.vendorIds?.length) parts.push(`vendor ${nm(r.vendorIds, names.vendors)}`);
  if (r.brandIds?.length) parts.push(`brand ${nm(r.brandIds, names.brands)}`);
  if (r.categories?.length) parts.push(`category ${r.categories.join(" or ")}`);
  if (r.inventoryTypes?.length) parts.push(`type ${r.inventoryTypes.join(" or ")}`);
  if (r.sizesGrams?.length) parts.push(`size ${r.sizesGrams.map((g) => `${g} g`).join(" or ")}`);
  if (r.nameContains?.length) parts.push(`name contains "${r.nameContains.join('" or "')}"`);
  if (r.productKeys?.length) parts.push(`${r.productKeys.length} picked product${r.productKeys.length === 1 ? "" : "s"}`);
  const base = parts.length ? parts.join(" AND ") : "every product";
  return r.fullPriceOnly ? `${base} (full price only)` : base;
}

/**
 * Score every employee. `eligible` null = everyone who sold. Ties share a rank.
 * Returns are netted per line (refund cents off net sales, returned qty off units);
 * a ticket counts when the order still has a qualifying unit after returns.
 */
export function computeStandings(
  lines: readonly CompetitionLine[],
  opts: {
    rules: CompetitionRules;
    metric: CompetitionMetric;
    eligible?: readonly string[] | null;
    minQualifying?: number | null;
    goalValue?: number | null;
  },
): StandingRow[] {
  const eligible = opts.eligible && opts.eligible.length ? new Set(opts.eligible.map(norm)) : null;
  type Acc = { units: number; net: number; orders: Map<string, number> };
  const by = new Map<string, Acc>();
  for (const l of lines) {
    const emp = norm(l.employeeId);
    if (!emp) continue;
    if (eligible && !eligible.has(emp)) continue;
    if (!lineQualifies(l, opts.rules)) continue;
    const qty = Math.max(0, (l.quantity || 0) - Math.max(0, l.returnedQty || 0));
    const net = (l.unitPriceMinor || 0) * (l.quantity || 0) - Math.max(0, l.refundMinor || 0);
    const a = by.get(emp) ?? { units: 0, net: 0, orders: new Map() };
    a.units += qty;
    a.net += net;
    a.orders.set(l.orderId, (a.orders.get(l.orderId) ?? 0) + qty);
    by.set(emp, a);
  }
  if (eligible) for (const e of eligible) if (!by.has(e)) by.set(e, { units: 0, net: 0, orders: new Map() });
  const rows = Array.from(by.entries()).map(([employeeId, a]) => {
    const tickets = Array.from(a.orders.values()).filter((q) => q > 0).length;
    const score = opts.metric === "units" ? a.units : opts.metric === "tickets" ? tickets : a.net;
    const min = opts.minQualifying ?? null;
    const goal = opts.goalValue ?? null;
    return {
      employeeId,
      rank: 0,
      score,
      units: a.units,
      netSalesMinor: a.net,
      tickets,
      qualified: min == null || min <= 0 || score >= min,
      goalPct: goal && goal > 0 ? Math.round((score / goal) * 1000) / 10 : null,
    };
  });
  rows.sort((x, y) => y.score - x.score || x.employeeId.localeCompare(y.employeeId));
  rows.forEach((r, i) => {
    r.rank = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

/** Status a competition is in on a given Pacific store day (YYYY-MM-DD). */
export function competitionPhase(
  c: { starts_on: string; ends_on: string; status: string; archived_at?: string | null },
  todayYmd: string,
): "upcoming" | "live" | "ended" | "finalized" | "cancelled" | "archived" {
  if (c.archived_at) return "archived";
  if (c.status === "finalized") return "finalized";
  if (c.status === "cancelled") return "cancelled";
  if (todayYmd < c.starts_on) return "upcoming";
  if (todayYmd > c.ends_on) return "ended";
  return "live";
}

/** Validate a setup form. Returns a list of plain-English problems (empty = ok). */
export function validateCompetition(input: {
  name: string;
  startsOn: string;
  endsOn: string;
  metric: string;
  format: string;
  goalValue?: number | null;
}): string[] {
  const errs: string[] = [];
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!input.name.trim()) errs.push("Give the competition a name.");
  if (input.name.trim().length > 120) errs.push("Keep the name under 120 characters.");
  if (!ymd.test(input.startsOn) || !ymd.test(input.endsOn)) errs.push("Pick a start and end date.");
  else if (input.endsOn < input.startsOn) errs.push("The end date is before the start date.");
  else if ((Date.parse(input.endsOn) - Date.parse(input.startsOn)) / 86400000 > 366) errs.push("A competition can run at most one year.");
  if (!(COMPETITION_METRICS as readonly string[]).includes(input.metric)) errs.push("Pick how the competition is scored.");
  if (!(COMPETITION_FORMATS as readonly string[]).includes(input.format)) errs.push("Pick leaderboard or goal.");
  if (input.format === "goal" && !(input.goalValue != null && input.goalValue > 0)) errs.push("A goal competition needs a goal above zero.");
  return errs;
}

// ---------------------------------------------------------------------------
// Self-tests
// ---------------------------------------------------------------------------

export function __runCompetitionsCoreTests(): { passed: number; failed: number; messages: string[] } {
  let passed = 0;
  let failed = 0;
  const messages: string[] = [];
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      messages.push(`FAIL: ${m}`);
    }
  };
  const V = "11111111-1111-1111-1111-111111111111";
  const B = "22222222-2222-2222-2222-222222222222";
  const base: CompetitionLine = {
    orderId: "o1", employeeId: "e1", placedAt: "2026-12-01T20:00:00Z", productKey: "P1", productName: "Blue Dream Live Resin 1g",
    vendorId: V, brandId: B, category: "Live Resin", inventoryType: "Concentrate for Inhalation", unitGrams: 1,
    quantity: 2, unitPriceMinor: 2000, regularPriceMinor: 2000, returnedQty: 0, refundMinor: 0,
  };
  const L = (o: Partial<CompetitionLine>): CompetitionLine => ({ ...base, ...o });

  // rules normalization
  const n = normalizeRules({ vendorIds: [V.toUpperCase(), V, " "], categories: [], sizesGrams: ["1", -2, "x"], junk: 1, fullPriceOnly: "yes" });
  ok(n.vendorIds?.length === 1 && n.vendorIds[0] === V, "vendor ids deduped + lowercased");
  ok(!("categories" in n) && !("junk" in n), "empty lists and unknown keys dropped");
  ok(n.sizesGrams?.length === 1 && n.sizesGrams[0] === 1, "sizes cleaned to positive numbers");
  ok(n.fullPriceOnly === undefined, "fullPriceOnly only on literal true");
  ok(rulesAreOpen({}) && !rulesAreOpen({ brandIds: [B] }) && rulesAreOpen({ fullPriceOnly: true }), "open rule detection");

  // qualification: OR within, AND across
  ok(lineQualifies(base, {}), "empty rule counts every line");
  ok(lineQualifies(base, { vendorIds: [V, "x"] }), "vendor OR list");
  ok(!lineQualifies(base, { vendorIds: [V], categories: ["Flower"] }), "AND across dimensions");
  ok(lineQualifies(base, { categories: ["live resin"] }), "category case-insensitive");
  ok(lineQualifies(base, { nameContains: ["LIVE RESIN"] }), "name contains");
  ok(lineQualifies(base, { sizesGrams: [1, 3.5] }) && !lineQualifies(base, { sizesGrams: [3.5] }), "size match");
  ok(!lineQualifies(L({ unitGrams: null }), { sizesGrams: [1] }), "unknown size never counts for a size rule");
  ok(!lineQualifies(L({ vendorId: null }), { vendorIds: [V] }), "unknown vendor never counts for a vendor rule");
  ok(!lineQualifies(L({ unitPriceMinor: 1500 }), { fullPriceOnly: true }), "discounted line excluded on full price only");
  ok(lineQualifies(base, { productKeys: ["p1"] }), "product key case-insensitive");

  // standings
  const lines = [
    L({}), // e1: 2 units, 4000
    L({ orderId: "o2", employeeId: "e2", quantity: 3 }), // e2: 3 units, 6000
    L({ orderId: "o3", employeeId: "e1", quantity: 1, brandId: "other" }), // e1, other brand
    L({ orderId: "o4", employeeId: "e3", quantity: 2, returnedQty: 2, refundMinor: 4000 }), // fully returned
    L({ orderId: "o5", employeeId: null }), // unattributed
  ];
  const s = computeStandings(lines, { rules: { brandIds: [B] }, metric: "units" });
  ok(s[0].employeeId === "e2" && s[0].rank === 1 && s[0].score === 3, "e2 leads on units");
  ok(s[1].employeeId === "e1" && s[1].score === 2, "other-brand line excluded");
  const e3 = s.find((r) => r.employeeId === "e3");
  ok(e3?.score === 0 && e3.netSalesMinor === 0 && e3.tickets === 0, "returns netted off units, money and tickets");
  ok(!s.some((r) => r.employeeId === ""), "unattributed lines skipped");
  const money = computeStandings(lines, { rules: {}, metric: "net_sales" });
  ok(money.find((r) => r.employeeId === "e1")?.score === 6000, "net sales across both e1 lines");
  const tix = computeStandings(lines, { rules: {}, metric: "tickets" });
  ok(tix.find((r) => r.employeeId === "e1")?.score === 2, "tickets = distinct orders");
  const tie = computeStandings([L({ employeeId: "a" }), L({ employeeId: "b", orderId: "x" }), L({ employeeId: "c", orderId: "y", quantity: 1 })], { rules: {}, metric: "units" });
  ok(tie.map((r) => r.rank).join(",") === "1,1,3", "ties share a rank (1,1,3)");
  const el = computeStandings(lines, { rules: {}, metric: "units", eligible: ["e1", "e9"] });
  ok(el.length === 2 && el.some((r) => r.employeeId === "e9" && r.score === 0), "eligible list limits and shows zero rows");
  const q = computeStandings(lines, { rules: {}, metric: "units", minQualifying: 3, goalValue: 4 });
  ok(q.find((r) => r.employeeId === "e2")?.qualified === true && q.find((r) => r.employeeId === "e1")?.qualified === true, "min qualifying met");
  ok(q.find((r) => r.employeeId === "e3")?.qualified === false, "min qualifying not met");
  ok(q.find((r) => r.employeeId === "e2")?.goalPct === 75, "goal percent");

  // phase + validation + describe
  const c = { starts_on: "2026-12-01", ends_on: "2026-12-14", status: "active" };
  ok(competitionPhase(c, "2026-11-30") === "upcoming" && competitionPhase(c, "2026-12-14") === "live" && competitionPhase(c, "2026-12-15") === "ended", "phases");
  ok(competitionPhase({ ...c, status: "finalized" }, "2026-12-03") === "finalized" && competitionPhase({ ...c, archived_at: "x" }, "2026-12-03") === "archived", "finalized/archived");
  ok(validateCompetition({ name: "Dec", startsOn: "2026-12-01", endsOn: "2026-12-14", metric: "units", format: "leaderboard" }).length === 0, "valid form");
  ok(validateCompetition({ name: " ", startsOn: "2026-12-05", endsOn: "2026-12-01", metric: "margin", format: "goal" }).length === 4, "four problems found");
  ok(describeRules({ brandIds: [B], sizesGrams: [1] }, { brands: new Map([[B, "Acme"]]) }) === "brand Acme AND size 1 g", "describe rules");
  ok(describeRules({}) === "every product", "describe open rule");

  return { passed, failed, messages };
}
