/**
 * src/lib/reports/competitions-store.ts - COMP C2 (server-only I/O)
 *
 * Loads competitions and the register lines that score them. Every decision
 * (what qualifies, how it scores, ranks) lives in competitions-core.ts.
 *
 * Seller attribution: pos_sale_events.employee_id (event_type = sale) by order.
 * Vendor / brand / type / category: inventory_lots by the line's CCRS
 * inventory id. Returns: customer_returns by order_line_id (netted off).
 * Every read checks its error; a failed read throws so the page shows a
 * plain error instead of a short (wrong) leaderboard.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { ADMIN_PAGED_CONCURRENCY, chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import { addPacificDays, pacificDayKey, pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { isRevenueOrder, REVENUE_STATUS } from "@/lib/reports/revenue-basis";
import {
  normalizeRules,
  weekdayFactors,
  type CompetitionFormat,
  type CompetitionLine,
  type CompetitionMetric,
  type CompetitionRules,
  type StandingRow,
} from "@/lib/reports/competitions-core";

export type Prize = { place: number; label: string };

export type CompetitionRow = {
  id: string;
  name: string;
  description: string;
  format: CompetitionFormat;
  metric: CompetitionMetric;
  starts_on: string;
  ends_on: string;
  sponsor_vendor_id: string | null;
  sponsor_label: string;
  rules: CompetitionRules;
  eligible_employee_ids: string[] | null;
  goal_value: number | null;
  min_qualifying: number | null;
  prizes: Prize[];
  status: string;
  final_results: { standings: StandingRow[]; frozenAt: string; scoring?: unknown; dayFactors?: number[] | null } | null;
  finalized_at: string | null;
  archived_at: string | null;
  created_at: string;
};

const COLS =
  "id, name, description, format, metric, starts_on, ends_on, sponsor_vendor_id, sponsor_label, rules, eligible_employee_ids, goal_value, min_qualifying, prizes, status, final_results, finalized_at, archived_at, created_at";

function shape(r: Record<string, unknown>): CompetitionRow {
  const c = r as unknown as CompetitionRow;
  return {
    ...c,
    rules: normalizeRules(r.rules),
    prizes: Array.isArray(r.prizes) ? (r.prizes as Prize[]) : [],
    goal_value: r.goal_value == null ? null : Number(r.goal_value),
    min_qualifying: r.min_qualifying == null ? null : Number(r.min_qualifying),
  };
}

export async function listCompetitions(includeArchived = false): Promise<CompetitionRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  let q = admin.from("sales_competitions").select(COLS).order("starts_on", { ascending: false }).limit(500);
  if (!includeArchived) q = q.is("archived_at", null);
  const { data, error } = await q;
  if (error) throw new Error(`Competitions could not be read (${error.code ?? "?"}): ${error.message}`);
  return ((data as Record<string, unknown>[] | null) ?? []).map(shape);
}

export async function getCompetition(id: string): Promise<CompetitionRow | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("sales_competitions").select(COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Competition could not be read (${error.code ?? "?"}): ${error.message}`);
  return data ? shape(data as Record<string, unknown>) : null;
}

/** Every completed register line between two Pacific store days, scored-ready. */
export async function loadCompetitionLines(startsOn: string, endsOn: string): Promise<CompetitionLine[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const fromISO = pacificWallTimeToUtcISO(startsOn, "start");
  const toISO = pacificWallTimeToUtcISO(endsOn, "end");

  type O = { id: string; status: string; placed_at: string };
  const orders = (
    await pagedAll<O>(async (from, to) => {
      const { data, error } = await admin
        .from("orders")
        .select("id, status, placed_at")
        .gte("placed_at", fromISO)
        .lte("placed_at", toISO)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(`Competition: orders could not be read: ${error.message}`);
      return (data as O[] | null) ?? [];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY })
  ).filter((o) => isRevenueOrder(o.status));
  if (orders.length === 0) return [];
  const orderIds = orders.map((o) => o.id);
  const placed = new Map(orders.map((o) => [o.id, o.placed_at]));

  type Ln = {
    id: string; order_id: string; product_id: string | null; product_name: string; quantity: number;
    price_minor_units: number; regular_price_minor_units: number | null; category: string | null;
    unit_grams: number | null; ccrs_inventory_external_id: string | null;
  };
  type Ev = { order_id: string; employee_id: string | null };
  const [lines, events] = await Promise.all([
    chunkedIn<string, Ln>(orderIds, async (chunk, from, to) => {
      const { data, error } = await admin
        .from("order_lines")
        .select("id, order_id, product_id, product_name, quantity, price_minor_units, regular_price_minor_units, category, unit_grams, ccrs_inventory_external_id")
        .in("order_id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(`Competition: order lines could not be read: ${error.message}`);
      return (data as Ln[] | null) ?? [];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY }),
    chunkedIn<string, Ev>(orderIds, async (chunk, from, to) => {
      const { data, error } = await admin
        .from("pos_sale_events")
        .select("order_id, employee_id")
        .eq("event_type", "sale")
        .in("order_id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(`Competition: sellers could not be read: ${error.message}`);
      return (data as Ev[] | null) ?? [];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY }),
  ]);
  const seller = new Map<string, string>();
  for (const e of events) if (e.order_id && e.employee_id && !seller.has(e.order_id)) seller.set(e.order_id, e.employee_id);

  type Lot = { ccrs_inventory_external_id: string; vendor_id: string | null; brand_id: string | null; category: string | null; inventory_type: string | null; unit_weight: number | null };
  type Ret = { order_line_id: string | null; quantity: number | null; refund_minor_units: number | null };
  const extIds = Array.from(new Set(lines.map((l) => l.ccrs_inventory_external_id).filter((x): x is string => Boolean(x))));
  const [lots, rets] = await Promise.all([
    chunkedIn<string, Lot>(extIds, async (chunk, from, to) => {
      const { data, error } = await admin
        .from("inventory_lots")
        .select("ccrs_inventory_external_id, vendor_id, brand_id, category, inventory_type, unit_weight")
        .in("ccrs_inventory_external_id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(`Competition: lots could not be read: ${error.message}`);
      return (data as Lot[] | null) ?? [];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY }),
    chunkedIn<string, Ret>(lines.map((l) => l.id), async (chunk, from, to) => {
      const { data, error } = await admin
        .from("customer_returns")
        .select("order_line_id, quantity, refund_minor_units")
        .in("order_line_id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(`Competition: returns could not be read: ${error.message}`);
      return (data as Ret[] | null) ?? [];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY }),
  ]);
  const lotBy = new Map<string, Lot>();
  for (const l of lots) if (!lotBy.has(l.ccrs_inventory_external_id)) lotBy.set(l.ccrs_inventory_external_id, l);
  const retBy = new Map<string, { qty: number; refund: number }>();
  for (const r of rets) {
    if (!r.order_line_id) continue;
    const a = retBy.get(r.order_line_id) ?? { qty: 0, refund: 0 };
    a.qty += Number(r.quantity ?? 0);
    a.refund += Number(r.refund_minor_units ?? 0);
    retBy.set(r.order_line_id, a);
  }

  return lines.map((l) => {
    const lot = l.ccrs_inventory_external_id ? lotBy.get(l.ccrs_inventory_external_id) : undefined;
    const ret = retBy.get(l.id);
    return {
      orderId: l.order_id,
      employeeId: seller.get(l.order_id) ?? null,
      placedAt: placed.get(l.order_id) ?? "",
      productKey: l.product_id,
      productName: l.product_name ?? "",
      vendorId: lot?.vendor_id ?? null,
      brandId: lot?.brand_id ?? null,
      category: lot?.category ?? l.category,
      inventoryType: lot?.inventory_type ?? null,
      unitGrams: l.unit_grams != null ? Number(l.unit_grams) : null,
      quantity: Number(l.quantity ?? 0),
      unitPriceMinor: Number(l.price_minor_units ?? 0),
      regularPriceMinor: l.regular_price_minor_units,
      returnedQty: ret?.qty ?? 0,
      refundMinor: ret?.refund ?? 0,
    };
  });
}

export type CompetitionChoices = {
  vendors: { id: string; label: string }[];
  brands: { id: string; label: string; vendorId: string | null }[];
  employees: { id: string; label: string; active: boolean }[];
  categories: string[];
  inventoryTypes: string[];
  sizesGrams: number[];
  /** COMP C4 - what is on the shelf now (lots with on_hand_qty > 0); setup menus show only these. */
  inStock: { vendorIds: string[]; brandIds: string[]; categories: string[]; inventoryTypes: string[] };
};

/** Everything the setup page offers to pick from. */
export async function loadCompetitionChoices(): Promise<CompetitionChoices> {
  const empty: CompetitionChoices = { vendors: [], brands: [], employees: [], categories: [], inventoryTypes: [], sizesGrams: [], inStock: { vendorIds: [], brandIds: [], categories: [], inventoryTypes: [] } };
  if (!isSupabaseServiceConfigured) return empty;
  const admin = createSupabaseAdminClient();
  type Lot = { category: string | null; inventory_type: string | null; vendor_id: string | null; brand_id: string | null; on_hand_qty: number | null };
  type V = { id: string; display_name: string };
  type B = { id: string; display_name: string; vendor_id: string | null };
  type E = { id: string; full_name: string; active: boolean };
  type S = { unit_grams: number | null };
  const page = <R,>(table: string, cols: string, apply?: (q: any) => any) => // eslint-disable-line @typescript-eslint/no-explicit-any
    pagedAll<R>(async (from, to) => {
      let q = admin.from(table).select(cols).order("id").range(from, to);
      if (apply) q = apply(q);
      const { data, error } = await q;
      if (error) throw new Error(`Competition choices (${table}) could not be read: ${error.message}`);
      return (data as R[] | null) ?? [];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY });
  const [vs, bs, es, lots, sizes] = await Promise.all([
    // Archived cards (including every merged duplicate) are hidden: one card per vendor/brand.
    page<V>("vendors", "id, display_name", (q) => q.neq("status", "archived")),
    page<B>("brands", "id, display_name, vendor_id", (q) => q.neq("status", "archived")),
    page<E>("employees", "id, full_name, active"),
    page<Lot>("inventory_lots", "category, inventory_type, vendor_id, brand_id, on_hand_qty"),
    page<S>("order_lines", "unit_grams", (q) => q.not("unit_grams", "is", null).gte("created_at", new Date(Date.now() - 180 * 86400000).toISOString())),
  ]);
  const byLabel = <T,>(xs: T[], f: (x: T) => string) => xs.sort((a, c) => f(a).localeCompare(f(c), "en", { sensitivity: "base" }));
  const cats = new Set<string>();
  const types = new Set<string>();
  const sv = new Set<string>(), sb = new Set<string>(), sc = new Set<string>(), st = new Set<string>();
  for (const l of lots) {
    const cat = l.category?.trim(), typ = l.inventory_type?.trim();
    if (cat) cats.add(cat);
    if (typ) types.add(typ);
    if (Number(l.on_hand_qty ?? 0) > 0) {
      if (l.vendor_id) sv.add(l.vendor_id);
      if (l.brand_id) sb.add(l.brand_id);
      if (cat) sc.add(cat);
      if (typ) st.add(typ);
    }
  }
  const sz = new Set<number>();
  for (const s of sizes) if (s.unit_grams != null && Number(s.unit_grams) > 0) sz.add(Number(s.unit_grams));
  const sort = (xs: Iterable<string>) => Array.from(xs).sort((a, c) => a.localeCompare(c, "en", { sensitivity: "base" }));
  return {
    vendors: byLabel(vs, (x) => x.display_name ?? "").map((x) => ({ id: x.id, label: x.display_name })),
    brands: byLabel(bs, (x) => x.display_name ?? "").map((x) => ({ id: x.id, label: x.display_name, vendorId: x.vendor_id })),
    employees: byLabel(es, (x) => x.full_name ?? "").map((x) => ({ id: x.id, label: x.full_name, active: x.active })),
    categories: sort(cats),
    inventoryTypes: sort(types),
    sizesGrams: Array.from(sz).sort((a, c) => a - c),
    inStock: { vendorIds: Array.from(sv), brandIds: Array.from(sb), categories: Array.from(sc), inventoryTypes: Array.from(st) },
  };
}

/**
 * COMP C3 - busy-day factors from the store's own completed-order totals over the
 * 12 weeks before the competition ends (so a Sunday-heavy store's Sundays count less).
 * Pacific store days. A failed read throws (never a silent "no adjustment").
 */
export async function loadDayFactorInputs(endsOn: string): Promise<{ ymd: string; minor: number }[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const fromISO = pacificWallTimeToUtcISO(addPacificDays(endsOn, -83), "start");
  const toISO = pacificWallTimeToUtcISO(endsOn, "end");
  type O = { placed_at: string; total_minor_units: number | null };
  const rows = await pagedAll<O>(async (from, to) => {
    const { data, error } = await admin
      .from("orders")
      .select("placed_at, total_minor_units")
      .eq("status", REVENUE_STATUS)
      .gte("placed_at", fromISO)
      .lte("placed_at", toISO)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw new Error(`Competition: daily sales for the busy-day adjustment could not be read: ${error.message}`);
    return (data as O[] | null) ?? [];
  }, { concurrency: ADMIN_PAGED_CONCURRENCY });
  const by = new Map<string, number>();
  for (const r of rows) {
    const d = pacificDayKey(r.placed_at);
    by.set(d, (by.get(d) ?? 0) + Number(r.total_minor_units ?? 0));
  }
  return Array.from(by.entries()).map(([ymd, minor]) => ({ ymd, minor }));
}

/**
 * COMP C3 - hours on the time clock (work punches, breaks are separate punches) per
 * employee for punches that START inside the competition's store days. An open punch
 * counts up to now. A failed read throws.
 */
export async function loadHoursWorked(startsOn: string, endsOn: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!isSupabaseServiceConfigured) return out;
  const admin = createSupabaseAdminClient();
  const fromISO = pacificWallTimeToUtcISO(startsOn, "start");
  const toISO = pacificWallTimeToUtcISO(endsOn, "end");
  type P = { employee_id: string | null; clock_in_at: string; clock_out_at: string | null; minutes: number | null };
  const rows = await pagedAll<P>(async (from, to) => {
    const { data, error } = await admin
      .from("time_punches")
      .select("employee_id, clock_in_at, clock_out_at, minutes")
      .eq("punch_kind", "work")
      .gte("clock_in_at", fromISO)
      .lte("clock_in_at", toISO)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw new Error(`Competition: time-clock hours could not be read: ${error.message}`);
    return (data as P[] | null) ?? [];
  }, { concurrency: ADMIN_PAGED_CONCURRENCY });
  const now = Date.now();
  for (const p of rows) {
    if (!p.employee_id) continue;
    let mins = p.minutes != null ? Number(p.minutes) : NaN;
    if (!Number.isFinite(mins)) {
      const a = Date.parse(p.clock_in_at);
      const b = p.clock_out_at ? Date.parse(p.clock_out_at) : now;
      mins = Number.isFinite(a) && Number.isFinite(b) && b > a ? Math.min((b - a) / 60000, 16 * 60) : 0;
    }
    const k = p.employee_id.toLowerCase();
    out.set(k, (out.get(k) ?? 0) + Math.max(0, mins) / 60);
  }
  return out;
}

/** COMP C3 - everything computeStandings needs for a competition's scoring options. */
export async function loadScoringInputs(
  c: Pick<CompetitionRow, "rules" | "starts_on" | "ends_on">,
  throughYmd: string,
): Promise<{ dayFactors: number[] | null; hoursByEmployee: Map<string, number> | null }> {
  const f = c.rules.scoring?.fairness ?? "none";
  if (f === "weekday") return { dayFactors: weekdayFactors(await loadDayFactorInputs(throughYmd)), hoursByEmployee: null };
  if (f === "per_hour") return { dayFactors: null, hoursByEmployee: await loadHoursWorked(c.starts_on, throughYmd) };
  return { dayFactors: null, hoursByEmployee: null };
}
