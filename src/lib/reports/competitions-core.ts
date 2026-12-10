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
  /** C3: how the score is computed (composite / fairness). Lives in rules jsonb, so no migration. */
  scoring?: CompetitionScoring;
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
  /** C3: hours worked in the window (per-hour scoring), customers rung (per-customer). */
  hours?: number | null;
  customers?: number | null;
  /** C3: units / net sales after the busy-day adjustment (equal to the raw ones when off). */
  adjUnits?: number;
  adjNetSalesMinor?: number;
  /** C3: why a row did not qualify, in plain English. */
  note?: string;
};

// ---------------------------------------------------------------------------
// C3 - fair scoring (composite score + leveling the schedule)
// ---------------------------------------------------------------------------

export const FAIRNESS_MODES = ["none", "weekday", "per_customer", "per_hour"] as const;
export type FairnessMode = (typeof FAIRNESS_MODES)[number];

export const FAIRNESS_LABEL: Record<FairnessMode, string> = {
  none: "No adjustment (raw totals)",
  weekday: "Busy-day adjusted (a Sunday sale counts less, a slow-day sale counts more)",
  per_customer: "Per 100 customers rung (rate, like attach rate)",
  per_hour: "Per hour worked (from the time clock)",
};

/** How a competition is scored beyond the base metric. Stored in rules.scoring (no migration). */
export type CompetitionScoring = {
  /** Composite: weighted index of net sales and units, 100 = team average. Weights sum to 100. */
  composite?: { salesWeight: number; unitsWeight: number } | null;
  fairness?: FairnessMode;
  /** Per-hour scoring: fewer hours than this does not qualify (small samples swing wildly). */
  minHours?: number | null;
};

export function normalizeScoring(raw: unknown): CompetitionScoring {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out: CompetitionScoring = {};
  const c = r.composite as Record<string, unknown> | null | undefined;
  if (c && typeof c === "object") {
    const sw = Math.max(0, Math.min(100, Math.round(Number(c.salesWeight))));
    const uw = Math.max(0, Math.min(100, Math.round(Number(c.unitsWeight))));
    if (Number.isFinite(sw) && Number.isFinite(uw) && sw + uw > 0) {
      const t = sw + uw;
      const s100 = Math.round((sw / t) * 100);
      out.composite = { salesWeight: s100, unitsWeight: 100 - s100 };
    }
  }
  const f = String(r.fairness ?? "none");
  out.fairness = (FAIRNESS_MODES as readonly string[]).includes(f) ? (f as FairnessMode) : "none";
  const mh = Number(r.minHours);
  if (out.fairness === "per_hour") out.minHours = Number.isFinite(mh) && mh >= 0 ? Math.min(mh, 2000) : 8;
  return out;
}

/** Weekday (0 = Sunday) of a YYYY-MM-DD store day. */
export function weekdayOfYmd(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

/** Store day (YYYY-MM-DD, Pacific) of an ISO instant. */
function pacificYmd(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}

/**
 * Busy-day factors from the store's own daily sales. factor[w] = average day / average weekday-w day.
 * A Sunday that sells 1.85x the average day gets 0.54; a slow Tuesday at 0.9x gets 1.11. Clamped to
 * 0.25..4. A weekday with no history gets 1 (no adjustment rather than a guess).
 */
export function weekdayFactors(dailyTotals: readonly { ymd: string; minor: number }[]): number[] {
  const sum = Array(7).fill(0);
  const n = Array(7).fill(0);
  for (const d of dailyTotals) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.ymd) || !(d.minor > 0)) continue;
    const w = weekdayOfYmd(d.ymd);
    sum[w] += d.minor;
    n[w] += 1;
  }
  const days = n.reduce((a, b) => a + b, 0);
  if (days === 0) return Array(7).fill(1);
  const overall = sum.reduce((a, b) => a + b, 0) / days;
  return sum.map((s, w) => (n[w] === 0 || s <= 0 ? 1 : Math.round(Math.min(4, Math.max(0.25, overall / (s / n[w]))) * 1000) / 1000));
}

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
  if (r.scoring && typeof r.scoring === "object") {
    const sc = normalizeScoring(r.scoring);
    if (sc.composite || (sc.fairness && sc.fairness !== "none")) out.scoring = sc;
  }
  return out;
}

/** True when the rule has no product limit at all (every sale counts). */
export function rulesAreOpen(r: CompetitionRules): boolean {
  return Object.keys(normalizeRules(r)).filter((k) => k !== "fullPriceOnly" && k !== "scoring").length === 0;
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
 *
 * C3 scoring (all optional):
 *  - fairness "weekday": every line is weighted by its store day's busy-day factor.
 *  - fairness "per_customer": the score is per 100 customers the employee rang (any product).
 *  - fairness "per_hour": the score is per hour on the time clock; under minHours does not qualify.
 *  - composite: weighted index of (adjusted) net sales and units, each 100 = team average.
 */
export function computeStandings(
  lines: readonly CompetitionLine[],
  opts: {
    rules: CompetitionRules;
    metric: CompetitionMetric;
    eligible?: readonly string[] | null;
    minQualifying?: number | null;
    goalValue?: number | null;
    scoring?: CompetitionScoring | null;
    /** 7 factors (0 = Sunday), from weekdayFactors(). Needed for fairness "weekday". */
    dayFactors?: readonly number[] | null;
    /** Hours worked in the window by employee id. Needed for fairness "per_hour". */
    hoursByEmployee?: ReadonlyMap<string, number> | null;
  },
): StandingRow[] {
  const sc = normalizeScoring(opts.scoring ?? {});
  const fair = sc.fairness ?? "none";
  const eligible = opts.eligible && opts.eligible.length ? new Set(opts.eligible.map(norm)) : null;
  type Acc = { units: number; net: number; aUnits: number; aNet: number; orders: Map<string, number>; aOrders: Map<string, number> };
  const blank = (): Acc => ({ units: 0, net: 0, aUnits: 0, aNet: 0, orders: new Map(), aOrders: new Map() });
  const by = new Map<string, Acc>();
  const rung = new Map<string, Set<string>>();
  const dayFactor = (iso: string) => {
    if (fair !== "weekday" || !opts.dayFactors || opts.dayFactors.length !== 7) return 1;
    const ymd = pacificYmd(iso);
    const f = ymd ? Number(opts.dayFactors[weekdayOfYmd(ymd)]) : 1;
    return Number.isFinite(f) && f > 0 ? f : 1;
  };
  for (const l of lines) {
    const emp = norm(l.employeeId);
    if (!emp) continue;
    if (eligible && !eligible.has(emp)) continue;
    const seen = rung.get(emp) ?? new Set<string>();
    seen.add(l.orderId);
    rung.set(emp, seen);
    if (!lineQualifies(l, opts.rules)) continue;
    const qty = Math.max(0, (l.quantity || 0) - Math.max(0, l.returnedQty || 0));
    const net = (l.unitPriceMinor || 0) * (l.quantity || 0) - Math.max(0, l.refundMinor || 0);
    const f = dayFactor(l.placedAt);
    const a = by.get(emp) ?? blank();
    a.units += qty;
    a.net += net;
    a.aUnits += qty * f;
    a.aNet += net * f;
    a.orders.set(l.orderId, (a.orders.get(l.orderId) ?? 0) + qty);
    if (qty > 0) a.aOrders.set(l.orderId, Math.max(a.aOrders.get(l.orderId) ?? 0, f));
    by.set(emp, a);
  }
  if (eligible) for (const e of eligible) if (!by.has(e)) by.set(e, blank());
  // Per-hour scoring only ranks people the time clock knows about; sellers with no punches show 0 h.
  const hoursOf = (emp: string) => {
    const h = opts.hoursByEmployee?.get(emp);
    return h != null && Number.isFinite(h) && h > 0 ? Math.round(h * 100) / 100 : 0;
  };
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const base = Array.from(by.entries()).map(([employeeId, a]) => {
    const tickets = Array.from(a.orders.values()).filter((q) => q > 0).length;
    const aTickets = Array.from(a.aOrders.values()).reduce((x, y) => x + y, 0);
    const customers = rung.get(employeeId)?.size ?? 0;
    const hours = hoursOf(employeeId);
    const denom = fair === "per_customer" ? (customers > 0 ? customers / 100 : 0) : fair === "per_hour" ? hours : 1;
    const per = (x: number) => (denom > 0 ? x / denom : 0);
    return { employeeId, a, tickets, aTickets, customers, hours, net: per(a.aNet), units: per(a.aUnits), tix: per(aTickets) };
  });
  // Composite: index each part to the team average of the people on the board (100 = average).
  const pool = fair === "per_hour" ? base.filter((b) => b.hours >= (sc.minHours ?? 0) && b.hours > 0) : base;
  const avg = (f: (b: (typeof base)[number]) => number) => (pool.length ? pool.reduce((x, b) => x + f(b), 0) / pool.length : 0);
  const avgNet = avg((b) => b.net);
  const avgUnits = avg((b) => b.units);
  const rows: StandingRow[] = base.map((b) => {
    let score: number;
    if (sc.composite) {
      const iS = avgNet > 0 ? (b.net / avgNet) * 100 : 0;
      const iU = avgUnits > 0 ? (b.units / avgUnits) * 100 : 0;
      score = r2((iS * sc.composite.salesWeight + iU * sc.composite.unitsWeight) / 100);
    } else {
      const raw = opts.metric === "units" ? b.units : opts.metric === "tickets" ? b.tix : b.net;
      score = opts.metric === "net_sales" ? Math.round(raw) : r2(raw);
    }
    const min = opts.minQualifying ?? null;
    const goal = opts.goalValue ?? null;
    const shortHours = fair === "per_hour" && (b.hours <= 0 || b.hours < (sc.minHours ?? 0));
    const belowMin = !(min == null || min <= 0 || score >= min);
    const row: StandingRow = {
      employeeId: b.employeeId,
      rank: 0,
      score: shortHours ? 0 : score,
      units: b.a.units,
      netSalesMinor: b.a.net,
      tickets: b.tickets,
      qualified: !shortHours && !belowMin,
      goalPct: goal && goal > 0 ? Math.round(((shortHours ? 0 : score) / goal) * 1000) / 10 : null,
    };
    if (fair !== "none") {
      row.adjUnits = r2(b.a.aUnits);
      row.adjNetSalesMinor = Math.round(b.a.aNet);
      row.customers = b.customers;
      row.hours = fair === "per_hour" ? b.hours : null;
    }
    if (shortHours) row.note = b.hours > 0 ? `Under ${sc.minHours} h worked` : "No time-clock hours";
    else if (belowMin) row.note = "Below minimum";
    return row;
  });
  rows.sort((x, y) => Number(y.qualified) - Number(x.qualified) || y.score - x.score || x.employeeId.localeCompare(y.employeeId));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = i > 0 && prev.score === r.score && prev.qualified === r.qualified ? prev.rank : i + 1;
  });
  return rows;
}

/** Plain-English one-liner of how the score is computed. */
export function describeScoring(metric: CompetitionMetric, scoring: CompetitionScoring | null | undefined): string {
  const sc = normalizeScoring(scoring ?? {});
  const what = sc.composite
    ? `Composite score: ${sc.composite.salesWeight}% net sales + ${sc.composite.unitsWeight}% units, each indexed so 100 = team average`
    : METRIC_LABEL[metric];
  const f = sc.fairness ?? "none";
  if (f === "none") return what;
  if (f === "per_hour") return `${what}, per hour worked (at least ${sc.minHours ?? 0} h to qualify)`;
  if (f === "per_customer") return `${what}, per 100 customers rung`;
  return `${what}, busy-day adjusted`;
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
  ok(rulesAreOpen({}) && !rulesAreOpen({ brandIds: [B] }) && rulesAreOpen({ fullPriceOnly: true, scoring: { fairness: "weekday" } }), "open rule detection");
  ok(normalizeRules({ scoring: { fairness: "weekday" } }).scoring?.fairness === "weekday" && normalizeRules({ scoring: { fairness: "none" } }).scoring === undefined, "scoring kept in rules only when it does something");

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

  // C3: scoring normalization
  const sn = normalizeScoring({ composite: { salesWeight: 3, unitsWeight: 1 }, fairness: "bogus" });
  ok(sn.composite?.salesWeight === 75 && sn.composite.unitsWeight === 25 && sn.fairness === "none", "weights scaled to 100, bad mode -> none");
  ok(normalizeScoring({ composite: { salesWeight: 0, unitsWeight: 0 } }).composite === undefined, "zero weights = no composite");
  ok(normalizeScoring({ fairness: "per_hour" }).minHours === 8, "per-hour default minimum 8 h");

  // C3: weekday factors (2026-12-06 is a Sunday, 2026-12-08 a Tuesday)
  ok(weekdayOfYmd("2026-12-06") === 0 && weekdayOfYmd("2026-12-08") === 2, "weekday of a store day");
  const wf = weekdayFactors([{ ymd: "2026-12-06", minor: 300 }, { ymd: "2026-12-08", minor: 100 }]);
  ok(wf[0] === 0.667 && wf[2] === 2 && wf[3] === 1, "busy Sunday counts less, slow Tuesday more, no history = 1");
  ok(weekdayFactors([]).every((f) => f === 1), "no history = no adjustment");

  // C3: weekday fairness - Sunday seller (sun) vs Tuesday seller (tue) with the same raw sales
  const sun = "2026-12-06T20:00:00Z";
  const tue = "2026-12-08T20:00:00Z";
  const fl = [L({ orderId: "s1", employeeId: "sun", placedAt: sun, quantity: 3 }), L({ orderId: "t1", employeeId: "tue", placedAt: tue, quantity: 1 })];
  const rawW = computeStandings(fl, { rules: {}, metric: "units" });
  ok(rawW[0].employeeId === "sun", "raw: Sunday seller leads");
  const adjW = computeStandings(fl, { rules: {}, metric: "units", scoring: { fairness: "weekday" }, dayFactors: wf });
  ok(adjW[0].score === 2 && adjW[1].score === 2 && adjW[0].rank === 1 && adjW[1].rank === 1, "adjusted: 3 Sunday units (x0.667) = 2 ties 1 Tuesday unit (x2) = 2");
  const tueRow = adjW.find((r) => r.employeeId === "tue");
  ok(tueRow?.units === 1 && tueRow.adjUnits === 2, "raw units kept beside the adjusted ones");

  // C3: per hour - a short shift does not win on a tiny sample
  const hrs = new Map([["e1", 10], ["e2", 2]]);
  const ph = computeStandings(lines, { rules: {}, metric: "units", scoring: { fairness: "per_hour", minHours: 4 }, hoursByEmployee: hrs });
  const p1 = ph.find((r) => r.employeeId === "e1");
  const p2 = ph.find((r) => r.employeeId === "e2");
  ok(p1?.score === 0.3 && p1.qualified && p1.hours === 10, "per hour: 3 units / 10 h = 0.3");
  ok(p2?.qualified === false && p2.note === "Under 4 h worked" && ph[0].employeeId === "e1", "under the minimum hours ranks below qualified");

  // C3: per customer - customers rung counts every order the employee rang
  const pc = computeStandings([...lines, L({ orderId: "o9", employeeId: "e2", brandId: "x", vendorId: "x", category: "Flower" })], { rules: { categories: ["Live Resin"] }, metric: "units", scoring: { fairness: "per_customer" } });
  ok(pc.find((r) => r.employeeId === "e2")?.customers === 2 && pc.find((r) => r.employeeId === "e2")?.score === 150, "per 100 customers: 3 units over 2 customers = 150");

  // C3: composite - balanced seller beats a one-dimension seller at 50/50
  const cl = [
    L({ orderId: "a", employeeId: "big", quantity: 1, unitPriceMinor: 9000 }), // $90, 1 unit
    L({ orderId: "b", employeeId: "many", quantity: 5, unitPriceMinor: 1000 }), // $50, 5 units
    L({ orderId: "c", employeeId: "mid", quantity: 4, unitPriceMinor: 2000 }), // $80, 4 units
  ];
  const comp = computeStandings(cl, { rules: {}, metric: "net_sales", scoring: { composite: { salesWeight: 50, unitsWeight: 50 } } });
  ok(comp[0].employeeId === "mid", "composite 50/50: balanced seller leads");
  ok(Math.abs(comp.reduce((x, r) => x + r.score, 0) / comp.length - 100) < 0.01, "composite: team average is 100");
  const compS = computeStandings(cl, { rules: {}, metric: "net_sales", scoring: { composite: { salesWeight: 100, unitsWeight: 0 } } });
  ok(compS[0].employeeId === "big", "composite 100/0 = sales order");
  // C5: the worked example in docs/reports/SALES-COMPETITIONS.md (team avg $2,000 / 90 units)
  const ex = [
    L({ orderId: "x1", employeeId: "ana", quantity: 60, unitPriceMinor: 5000 }), // $3,000, 60 units
    L({ orderId: "x2", employeeId: "ben", quantity: 150, unitPriceMinor: 1000 }), // $1,500, 150 units
    L({ orderId: "x3", employeeId: "cara", quantity: 105, unitPriceMinor: 2143 }), // ~$2,250, 105 units
    L({ orderId: "x4", employeeId: "dan", quantity: 45, unitPriceMinor: 2778 }), // ~$1,250, 45 units
  ];
  const at = (w: number) => computeStandings(ex, { rules: {}, metric: "net_sales", scoring: { composite: { salesWeight: w, unitsWeight: 100 - w } } });
  ok(at(70)[0].employeeId === "ana" && Math.abs((at(70)[0].score) - 125) < 0.2, "doc example 70/30: Ana leads at 125");
  ok(at(50)[0].employeeId === "ben" && at(50)[1].employeeId === "cara", "doc example 50/50: Ben then Cara");
  ok(at(30).map((r) => r.employeeId).join() === "ben,cara,ana,dan", "doc example 30/70: Ben, Cara, Ana, Dan");
  ok(describeScoring("units", { fairness: "per_hour", minHours: 6 }) === "Units sold, per hour worked (at least 6 h to qualify)", "describe scoring");

  return { passed, failed, messages };
}
