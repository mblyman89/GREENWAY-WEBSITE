import "server-only";
/**
 * src/lib/accounting/inventory-corrections-service.ts   (GW-078, GW-094)
 *
 * Reads a finished day's inventory adjustments and DRAFTS its one entry. The
 * morning job calls it for every day that has none; Books Health lists the ones
 * still missing. autoPost is never set: the owner approves on Waiting to Post.
 * A second run for the same day writes nothing (one source ref per day).
 */
import { booksStartDay } from "@/lib/accounting/books-start";
import {
  AUTO_TOP_UP_NOTE,
  buildCorrectionsJournal,
  CORRECTIONS_FIRST_DAY,
  CORRECTIONS_SOURCE_PREFIX,
  correctionDaysWithoutEntry,
  correctionsSourceRef,
  isAutoTopUp,
  type Adjustment,
  type CarriedElsewhere,
  type CorrectionLot,
  type TopUp,
} from "@/lib/accounting/inventory-corrections-core";
import { submitJournal } from "@/lib/accounting/posting-service";
import { mapLotCategory } from "@/lib/accounting/receipt-category-core";
import { pacificDayKey, pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type AdjRow = { id: string; lot_id: string; qty_delta: number | string; reason: string; note: string | null; created_at: string };

async function readAdjustments(admin: Admin, fromIso: string, toIso: string | null): Promise<{ day: string; adjustment: Adjustment }[]> {
  const rows = await pagedAll<AdjRow>(async (a, b) => {
    let q = admin.from("inventory_adjustments").select("id, lot_id, qty_delta, reason, note, created_at").gte("created_at", fromIso).neq("reason", "receive");
    if (toIso) q = q.lte("created_at", toIso);
    return (mustRead("the inventory corrections", await q.order("id").range(a, b)) as AdjRow[] | null) ?? [];
  });
  return rows.map((r) => ({
    day: pacificDayKey(new Date(r.created_at)),
    adjustment: { id: r.id, lotId: r.lot_id, qtyDelta: Number(r.qty_delta), reason: r.reason, note: r.note },
  }));
}

/** Which of these adjustments another entry already carries. */
async function readCarried(admin: Admin, ids: readonly string[]): Promise<CarriedElsewhere> {
  type Ref = { adjustment_id: string | null };
  const set = (rows: Ref[]) => new Set(rows.map((r) => r.adjustment_id).filter((v): v is string => !!v));
  const [audits, returns, vendor, destroyed] = await Promise.all([
    chunkedIn<string, Ref>(ids, async (c, a, b) => (mustRead("count postings", await admin.from("inventory_audit_postings").select("id, adjustment_id").in("adjustment_id", c).order("id").range(a, b)) as Ref[] | null) ?? []),
    chunkedIn<string, Ref>(ids, async (c, a, b) => (mustRead("customer returns", await admin.from("customer_returns").select("id, adjustment_id").in("adjustment_id", c).order("id").range(a, b)) as Ref[] | null) ?? []),
    chunkedIn<string, Ref>(ids, async (c, a, b) => (mustRead("vendor returns", await admin.from("vendor_returns").select("id, adjustment_id").in("adjustment_id", c).order("id").range(a, b)) as Ref[] | null) ?? []),
    chunkedIn<string, { id: string; adjustment_id: string | null }>(ids, async (c, a, b) => (mustRead("destructions", await admin.from("destruction_events").select("id, adjustment_id").in("adjustment_id", c).order("id").range(a, b)) as { id: string; adjustment_id: string | null }[] | null) ?? []),
  ]);
  // A destroyed customer return kept its cost in COGS, so its destruction books nothing.
  const fromReturn = new Set(
    (await chunkedIn<string, { destruction_event_id: string | null }>(destroyed.map((d) => d.id), async (c, a, b) =>
      (mustRead("returns waiting for destruction", await admin.from("customer_returns").select("id, destruction_event_id").in("destruction_event_id", c).order("id").range(a, b)) as { destruction_event_id: string | null }[] | null) ?? [],
    )).map((r) => r.destruction_event_id),
  );
  const customerReturnIds = set(returns);
  for (const d of destroyed) if (d.adjustment_id && fromReturn.has(d.id)) customerReturnIds.add(d.adjustment_id);
  return { auditIds: set(audits), customerReturnIds, vendorReturnIds: set(vendor) };
}

type LotRow = { id: string; lot_code: string | null; product_name: string | null; unit_cost_minor_units: number | null; category: string | null; inventory_type: string | null };

async function readLots(admin: Admin, ids: readonly string[]): Promise<Map<string, CorrectionLot>> {
  const rows = await chunkedIn<string, LotRow>(ids, async (c, a, b) =>
    (mustRead("the corrected lots", await admin.from("inventory_lots").select("id, lot_code, product_name, unit_cost_minor_units, category, inventory_type").in("id", c).order("id").range(a, b)) as LotRow[] | null) ?? []);
  return new Map(rows.map((l) => {
    const m = mapLotCategory(l);
    return [l.id, {
      id: l.id,
      label: [l.product_name, l.lot_code].filter(Boolean).join(", lot ") || "A lot with no name",
      unitCostCents: l.unit_cost_minor_units === null ? null : Number(l.unit_cost_minor_units),
      categorySlug: m.kind === "mapped" ? m.slug : null,
    }];
  }));
}

export type CorrectionsDraft = { kind: "drafted" | "duplicate" | "nothing" | "refused" | "failed"; day: string; message: string };

export async function draftCorrectionsForDay(day: string, admin: Admin = createSupabaseAdminClient(), today = pacificDayKey(new Date())): Promise<CorrectionsDraft> {
  if (day >= today) return { kind: "refused", day, message: `${day} is not over yet. Nothing was drafted.` };
  const rows = (await readAdjustments(admin, pacificWallTimeToUtcISO(day, "start"), pacificWallTimeToUtcISO(day, "end"))).map((r) => r.adjustment);
  const [carried, lots] = await Promise.all([readCarried(admin, rows.map((r) => r.id)), readLots(admin, rows.map((r) => r.lotId))]);
  const built = buildCorrectionsJournal(day, rows, lots, carried);
  if (built.kind !== "journal") return { kind: built.kind, day, message: built.message };
  const j = built.journal;
  const res = await submitJournal({
    entityCode: j.entityCode,
    journalDate: j.journalDate,
    sourceKind: j.sourceKind,
    sourceRef: correctionsSourceRef(day),
    memo: j.memo,
    assumptionNote: j.assumptionNote,
    lines: j.lines.map((l) => ({ accountCode: l.accountCode, amountCents: l.amountCents, costClass: l.costClass, description: l.description ?? undefined })),
    // autoPost deliberately NOT set: a person approves every inventory entry.
  }, admin);
  if (!res.ok) return { kind: "failed", day, message: `The books refused the ${day} inventory corrections: ${res.message}` };
  return res.outcome === "duplicate"
    ? { kind: "duplicate", day, message: `${day} already has its entry. Nothing was written.` }
    : { kind: "drafted", day, message: built.message };
}

/** Finished days since the books began (never before 2027) with a correction and no entry. Throws when a read fails. */
export async function readCorrectionDaysWithoutEntry(admin: Admin = createSupabaseAdminClient(), today = pacificDayKey(new Date())): Promise<string[]> {
  const start = await booksStartDay(admin);
  const from = start > CORRECTIONS_FIRST_DAY ? start : CORRECTIONS_FIRST_DAY;
  if (today <= from) return [];
  const [rows, refs] = await Promise.all([
    readAdjustments(admin, pacificWallTimeToUtcISO(from, "start"), null),
    pagedAll<{ source_ref: string | null }>(async (a, b) =>
      (mustRead("inventory correction entries", await admin.from("gl_journals").select("id, source_ref").like("source_ref", `${CORRECTIONS_SOURCE_PREFIX}:%`).order("id").range(a, b)) as { source_ref: string | null }[] | null) ?? []),
  ]);
  const carried = await readCarried(admin, rows.map((r) => r.adjustment.id));
  return correctionDaysWithoutEntry(rows, carried, new Set(refs.map((r) => r.source_ref ?? "")), today);
}

export type OpenTopUp = TopUp & { lotId: string; at: string };

/**
 * GW-094: units the system added so a sale could go through, on lots nobody
 * has counted since. Newest reads throw; an empty list always means none.
 */
export async function readOpenTopUps(sinceIso: string, admin: Admin = createSupabaseAdminClient()): Promise<OpenTopUp[]> {
  const rows = await pagedAll<AdjRow>(async (a, b) =>
    (mustRead("units added for sales", await admin.from("inventory_adjustments").select("id, lot_id, qty_delta, reason, note, created_at").eq("reason", "count").like("note", `${AUTO_TOP_UP_NOTE}%`).gte("created_at", sinceIso).order("id").range(a, b)) as AdjRow[] | null) ?? []);
  type L = { id: string; pos_product_key: string | null; unit_cost_minor_units: number | null; last_counted_at: string | null; vendors: { display_name: string | null } | { display_name: string | null }[] | null };
  const lots = new Map((await chunkedIn<string, L>(rows.map((r) => r.lot_id), async (c, a, b) =>
    (mustRead("the lots behind them", await admin.from("inventory_lots").select("id, pos_product_key, unit_cost_minor_units, last_counted_at, vendors(display_name)").in("id", c).order("id").range(a, b)) as unknown as L[] | null) ?? [])).map((l) => [l.id, l]));
  const out: OpenTopUp[] = [];
  for (const r of rows) {
    const l = lots.get(r.lot_id);
    if (!l || !isAutoTopUp(r) || (l.last_counted_at && Date.parse(l.last_counted_at) > Date.parse(r.created_at))) continue;
    const v = Array.isArray(l.vendors) ? l.vendors[0] : l.vendors;
    out.push({ lotId: r.lot_id, at: r.created_at, vendor: v?.display_name || "No vendor on the lot", productKey: l.pos_product_key ?? r.lot_id, units: Number(r.qty_delta), cents: Math.round(Number(r.qty_delta) * Number(l.unit_cost_minor_units ?? 0)) });
  }
  return out;
}
