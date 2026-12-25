import "server-only";

/**
 * src/lib/accounting/opening-balance-service.ts   (BK8, bible I-02 / I-05)
 *
 * The opening balance worksheet doors. The table (0176) and its two
 * functions have existed since the start; nothing in the app could write a
 * row or press the button. These are thin wires:
 *
 *   stageOpeningRow   -> insert into gl_opening_balances (status 'staged').
 *                        The row trigger and CHECKs validate account, evidence
 *                        and amount; a frozen (posted) worksheet refuses edits.
 *   excludeOpeningRow -> status 'excluded' with a reason (>= 3 chars).
 *   deleteStagedRow   -> removes a STAGED row only (never a posted one; the
 *                        gl_ob_frozen trigger refuses that anyway).
 *   blessOpeningBalances       -> rpc gl_bless_opening_balances (owner, idempotent:
 *                                 a second press returns the original journal).
 *   closeOpeningBalanceEquity  -> rpc gl_close_opening_balance_equity.
 *   previewOpeningInventory / approveOpeningInventory (BA-2, below) -> the
 *                        shelf the system holds becomes staged 200xx rows.
 *
 * Session client (RLS: is_owner()) so the database is the gate, not this file.
 */

import { mustRead, orRefuse } from "@/lib/supabase/must-read";
import { createBooksClient } from "@/lib/supabase/books-client";
import { pagedAll, ADMIN_PAGED_CONCURRENCY } from "@/lib/supabase/chunked-in";
import { mapLotCategory } from "@/lib/accounting/receipt-category-core";
import { ncRegisterCategory } from "@/lib/noncannabis/pos-catalog-core";
import { BOOKS_OPENING_DATE } from "@/lib/accounting/cutover-core";
import {
  buildCutoverInventoryPlan,
  describeCutoverPlan,
  snapshotEvidenceRef,
  pacificStamp,
  openingPostBlockers,
  snapshotTiming,
  SNAPSHOT_REF_PREFIX,
  OPENING_BALANCE_EQUITY_CODE,
  type CutoverLot,
  type CutoverResult,
  type SnapshotTiming,
} from "@/lib/accounting/cutover-inventory-core";

export type ObResult = { ok: true; message: string } | { ok: false; message: string };

function msg(e: { message?: string } | null | undefined): string {
  return (e?.message ?? "unknown error").replace(/^GL_[A-Z_]+:\s*/, "");
}

async function entityId(code: string): Promise<string | null> {
  const db = await createBooksClient();
  const data = mustRead("the set of books", await db.from("gl_entities").select("id").eq("code", code).maybeSingle());
  return (data as { id: string } | null)?.id ?? null;
}

export type StageInput = {
  entityCode: string;
  accountCode: string;
  amountCents: number; // signed: positive = debit balance
  evidenceKind: string;
  evidenceRef: string;
  evidenceNote: string | null;
  userId: string | null;
};

export async function stageOpeningRow(i: StageInput): Promise<ObResult> {
  return orRefuse(() => stageRow(i));
}

async function stageRow(i: StageInput): Promise<ObResult> {
  if (!Number.isInteger(i.amountCents) || i.amountCents === 0) {
    return { ok: false, message: "Enter a non-zero amount (debit positive, credit negative)." };
  }
  const id = await entityId(i.entityCode);
  if (!id) return { ok: false, message: `There is no set of books called ${i.entityCode}.` };
  const db = await createBooksClient();
  const { error } = await db.from("gl_opening_balances").insert({
    entity_id: id,
    account_code: i.accountCode.trim(),
    amount_cents: i.amountCents,
    evidence_kind: i.evidenceKind,
    evidence_ref: i.evidenceRef.trim(),
    evidence_note: i.evidenceNote,
    status: "staged",
    prepared_by: i.userId,
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: `Staged ${i.accountCode}.` };
}

export async function excludeOpeningRow(rowId: string, reason: string): Promise<ObResult> {
  if (reason.trim().length < 3) return { ok: false, message: "Give a reason (3+ characters)." };
  const db = await createBooksClient();
  const { error } = await db
    .from("gl_opening_balances")
    .update({ status: "excluded", exclusion_reason: reason.trim() })
    .eq("id", rowId)
    .eq("status", "staged");
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Row excluded." };
}

export async function deleteStagedRow(rowId: string): Promise<ObResult> {
  const db = await createBooksClient();
  const { error } = await db
    .from("gl_opening_balances")
    .delete()
    .eq("id", rowId)
    .in("status", ["staged", "excluded"]);
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Row removed." };
}

function outcome(data: unknown, fallback: string): string {
  const d = (data ?? {}) as { message?: string; outcome?: string };
  return d.message ?? d.outcome ?? fallback;
}

/** GW-134: reads what openingPostBlockers judges. A failed read refuses. */
async function openingBlockers(entityCode: string): Promise<string[] | { error: string }> {
  const id = await entityId(entityCode);
  if (!id) return { error: `There is no set of books called ${entityCode}.` };
  const configDate = await openingDateFromConfig();
  if (!configDate) return { error: "The conversion settings row is missing, so the opening date is unknown." };
  const db = await createBooksClient();
  const { count, error } = await db
    .from("gl_journals")
    .select("id", { count: "exact", head: true })
    .eq("entity_id", id)
    // Drafts count too: one approved later would land on top of the opening balance.
    .neq("source_kind", "opening_balance")
    .lte("journal_date", configDate);
  if (error) return { error: msg(error) };
  if (count === null) return { error: "The entries already in these books could not be counted." };
  const snaps = await existingSnapshotRows(id);
  if ("error" in snaps) return snaps;
  return openingPostBlockers({
    configDate,
    booksOpeningDate: BOOKS_OPENING_DATE,
    entriesOnOrBefore: count,
    snapshotRefs: snaps.filter((r) => r.status === "staged").map((r) => r.evidence_ref),
  });
}

/** Shown beside the Post button, so the reason is read before it is pressed. */
export async function readOpeningBlockers(entityCode: string): Promise<string[]> {
  try {
    const b = await openingBlockers(entityCode);
    return Array.isArray(b) ? b : [b.error];
  } catch (e) {
    return [e instanceof Error ? e.message : String(e)];
  }
}

export async function blessOpeningBalances(entityCode: string, memo: string | null): Promise<ObResult> {
  const blockers = await readOpeningBlockers(entityCode);
  if (blockers.length > 0) return { ok: false, message: `Not posted, and nothing was changed. ${blockers.join(" ")}` };
  const db = await createBooksClient();
  const { data, error } = await db.rpc("gl_bless_opening_balances", {
    p_entity_code: entityCode,
    p_memo: memo,
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: outcome(data, "Opening balances posted.") };
}

export async function closeOpeningBalanceEquity(entityCode: string, memo: string | null): Promise<ObResult> {
  const db = await createBooksClient();
  const { data, error } = await db.rpc("gl_close_opening_balance_equity", {
    p_entity_code: entityCode,
    p_memo: memo,
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: outcome(data, "Opening Balance Equity closed.") };
}

// ===========================================================================
// BA-2: APPROVE THE OPENING INVENTORY
//
// Owner, verbatim: "the system knows what we brought over from Cultivera. We
// did a full store audit scanning every product. Can you build it so I can
// just approve the beginning inventory balances and they move into the correct
// places in the books?"
//
// WHAT IT READS. The live shelf: every inventory_lots row with stock (the R50
// full store audit applied 2026-11-01 plus every sale and delivery since) and
// every ACTIVE Other Inventory (noncannabis_products) row with stock. Samples
// are left out (they carry no cost, OD-15) and archived Other Inventory is left
// out (it is not for sale). Both are counted and shown, never silently lost.
//
// WHERE IT GOES. buildCutoverInventoryPlan files each lot to its category's
// 200xx account with the SAME mapper receiving and sales use (mapLotCategory /
// ncRegisterCategory), so the opening balance sits exactly where the first
// sale of the year will relieve it. One debit row per account, plus ONE 40400
// Opening Balance Equity credit, staged on the worksheet with evidence
// "inventory_count" and the reference "inventory-snapshot:<date> <time> PT".
//
// WHY THE 40400 CREDIT IS STAGED, NOT LEFT TO THE PLUG. The bless function
// plugs any difference to 40400 and labels it "plug pending evidence". The
// inventory credit is not an unexplained difference: it is the documented
// other side of stock that was already paid for. Staging it keeps the plug
// (and the CUT_UNBALANCED warning) for genuine gaps only.
//
// WHAT IT DOES NOT DO. It never posts. Bless (gl_bless_opening_balances) is
// still the only door that turns the worksheet into a journal, and that
// journal is still a draft that needs approval. Pressing Approve again
// replaces the previous snapshot rows (and only those); after the worksheet is
// posted it refuses. Session client only (RLS is_owner on the worksheet), so
// the database is the gate.
// ===========================================================================

type LotRow = {
  id: string;
  product_name: string | null;
  category: string | null;
  inventory_type: string | null;
  unit_cost_minor_units: number | null;
  on_hand_qty: number | string | null;
  is_sample: boolean | null;
};

type NcRow = {
  id: string;
  name: string | null;
  type: string | null;
  cost_minor_units: number | null;
  qty_on_hand: number | null;
  status: string | null;
};

export type OpeningInventoryPreview =
  | {
      ok: true;
      /** The instant the shelf was read (ISO). */
      readAt: string;
      evidenceRef: string;
      openingDate: string;
      timing: SnapshotTiming;
      plan: CutoverResult;
      /** Plain sentence (describeCutoverPlan) when the plan built. */
      summary: string | null;
      cannabisLots: number;
      otherInventoryItems: number;
      samplesLeftOut: number;
      archivedOtherLeftOut: { items: number; cents: number };
      /** The snapshot rows already on the worksheet (staged or excluded). */
      existing: { rows: number; evidenceRef: string | null; debitCents: number };
      /** True once the worksheet has been posted: approval is closed. */
      worksheetPosted: boolean;
    }
  | { ok: false; message: string };

/** Pure: the shelf rows become counted lots. Exported for the door test. */
export function shelfToCutoverLots(lots: readonly LotRow[], other: readonly NcRow[]): {
  lots: CutoverLot[];
  samplesLeftOut: number;
  archivedOtherLeftOut: { items: number; cents: number };
} {
  const out: CutoverLot[] = [];
  let samples = 0;
  for (const l of lots) {
    const qty = Number(l.on_hand_qty ?? 0);
    if (!(qty > 0)) continue;
    if (l.is_sample === true) {
      samples += 1;
      continue;
    }
    const m = mapLotCategory({ category: l.category, inventory_type: l.inventory_type, product_name: l.product_name });
    out.push({
      id: l.id,
      category: l.category ?? l.inventory_type ?? "(no category)",
      categorySlug: m.kind === "mapped" ? m.slug : null,
      costCents: Number(l.unit_cost_minor_units ?? 0),
      quantity: qty,
      productName: l.product_name ?? undefined,
    });
  }
  let archivedItems = 0;
  let archivedCents = 0;
  for (const n of other) {
    const qty = Number(n.qty_on_hand ?? 0);
    if (!(qty > 0)) continue;
    if ((n.status ?? "") !== "active") {
      archivedItems += 1;
      archivedCents += qty * Number(n.cost_minor_units ?? 0);
      continue;
    }
    out.push({
      id: `nc:${n.id}`,
      category: `Other Inventory: ${n.type ?? "(no type)"}`,
      categorySlug: ncRegisterCategory(n.type),
      costCents: Number(n.cost_minor_units ?? 0),
      quantity: qty,
      productName: n.name ?? undefined,
    });
  }
  return { lots: out, samplesLeftOut: samples, archivedOtherLeftOut: { items: archivedItems, cents: archivedCents } };
}

async function readShelf(): Promise<{ lots: LotRow[]; other: NcRow[] } | { error: string }> {
  const db = await createBooksClient();
  try {
    const lots = await pagedAll<LotRow>(async (from, to) => {
      const { data, error } = await db
        .from("inventory_lots")
        .select("id, product_name, category, inventory_type, unit_cost_minor_units, on_hand_qty, is_sample")
        .gt("on_hand_qty", 0)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as LotRow[];
    }, { concurrency: ADMIN_PAGED_CONCURRENCY });
    const other = await pagedAll<NcRow>(async (from, to) => {
      const { data, error } = await db
        .from("noncannabis_products")
        .select("id, name, type, cost_minor_units, qty_on_hand, status")
        .gt("qty_on_hand", 0)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as NcRow[];
    });
    return { lots, other };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

async function openingDateFromConfig(): Promise<string | null> {
  const db = await createBooksClient();
  const data = mustRead("the conversion settings", await db.from("gl_conversion_config").select("opening_balance_date").eq("id", 1).maybeSingle());
  return (data as { opening_balance_date: string } | null)?.opening_balance_date ?? null;
}

type SnapshotRow = { id: string; status: string; amount_cents: number; evidence_ref: string };

async function existingSnapshotRows(entityIdValue: string): Promise<SnapshotRow[] | { error: string }> {
  const db = await createBooksClient();
  const { data, error } = await db
    .from("gl_opening_balances")
    .select("id, status, amount_cents, evidence_ref")
    .eq("entity_id", entityIdValue)
    .eq("evidence_kind", "inventory_count")
    .like("evidence_ref", `${SNAPSHOT_REF_PREFIX}%`);
  if (error) return { error: msg(error) };
  return (data ?? []) as unknown as SnapshotRow[];
}

async function worksheetIsPosted(entityIdValue: string): Promise<boolean | { error: string }> {
  const db = await createBooksClient();
  const { count, error } = await db
    .from("gl_opening_balances")
    .select("id", { count: "exact", head: true })
    .eq("entity_id", entityIdValue)
    .eq("status", "posted");
  if (error) return { error: msg(error) };
  return (count ?? 0) > 0;
}

/** Read the shelf now and show what Approve would stage. Writes nothing. */
export async function previewOpeningInventory(entityCode: string, nowIso: string = new Date().toISOString()): Promise<OpeningInventoryPreview> {
  return orRefuse(() => previewInventory(entityCode, nowIso));
}

async function previewInventory(entityCode: string, nowIso: string): Promise<OpeningInventoryPreview> {
  if (entityCode !== "greenway") {
    return { ok: false, message: "Opening inventory belongs to the Greenway books only (the inventory accounts are greenway-only)." };
  }
  const id = await entityId(entityCode);
  if (!id) return { ok: false, message: `There is no set of books called ${entityCode}.` };
  // GW-134: the shelf is judged against the day the books really open, even while
  // the settings row still carries the rehearsal date.
  const openingDate = BOOKS_OPENING_DATE;
  const evidenceRef = snapshotEvidenceRef(nowIso);
  const stamp = pacificStamp(nowIso);
  if (!evidenceRef || !stamp) return { ok: false, message: "The clock could not be read." };

  const shelf = await readShelf();
  if ("error" in shelf) return { ok: false, message: `The shelf could not be read: ${shelf.error}` };
  const posted = await worksheetIsPosted(id);
  if (typeof posted !== "boolean") return { ok: false, message: posted.error };
  const existing = await existingSnapshotRows(id);
  if ("error" in existing) return { ok: false, message: existing.error };

  const { lots, samplesLeftOut, archivedOtherLeftOut } = shelfToCutoverLots(shelf.lots, shelf.other);
  const plan = buildCutoverInventoryPlan({ entityCode: "greenway", asOfDate: openingDate, evidenceRef, lots });
  const open = existing.filter((r) => r.status !== "posted");
  return {
    ok: true,
    readAt: nowIso,
    evidenceRef,
    openingDate,
    timing: snapshotTiming(stamp.date, openingDate),
    plan,
    summary: plan.ok ? describeCutoverPlan(plan) : null,
    cannabisLots: lots.filter((l) => !l.id.startsWith("nc:")).length,
    otherInventoryItems: lots.filter((l) => l.id.startsWith("nc:")).length,
    samplesLeftOut,
    archivedOtherLeftOut,
    existing: {
      rows: open.length,
      evidenceRef: open[0]?.evidence_ref ?? null,
      debitCents: open.filter((r) => r.amount_cents > 0).reduce((a, r) => a + r.amount_cents, 0),
    },
    worksheetPosted: posted,
  };
}

/**
 * Stage the shelf as the opening inventory. Replaces the previous snapshot
 * rows (staged or excluded, evidence_ref "inventory-snapshot:..."), never any
 * other row. Insert first (one statement, all or nothing), then remove the old
 * snapshot rows, so a failure can never leave the worksheet with no inventory.
 */
export async function approveOpeningInventory(
  entityCode: string,
  userId: string | null,
  nowIso: string = new Date().toISOString(),
): Promise<ObResult & { stagedCents?: number }> {
  const preview = await previewOpeningInventory(entityCode, nowIso);
  if (!preview.ok) return { ok: false, message: preview.message };
  if (preview.worksheetPosted) {
    return { ok: false, message: "The opening balances are already posted, so the opening inventory can no longer be replaced. Correct it with a journal entry instead." };
  }
  const plan = preview.plan;
  if (!plan.ok) return { ok: false, message: plan.message };
  if (plan.dropped.length > 0) {
    return {
      ok: false,
      message:
        `${plan.dropped.length} item(s) on the shelf cannot be valued (first: ${plan.dropped[0].message}). ` +
        `Fix them in Inventory so nothing is left off the opening balance, then approve again.`,
    };
  }
  const id = await orRefuse(() => entityId(entityCode));
  if (id !== null && typeof id !== "string") return id;
  if (!id) return { ok: false, message: `There is no set of books called ${entityCode}.` };

  const timingNote = `${preview.timing.verdict === "right" ? "Timing: correct." : "Timing: " + preview.timing.verdict + "."} ${preview.timing.message}`;
  const rows = plan.lines.map((l) => ({
    entity_id: id,
    account_code: l.accountCode,
    amount_cents: l.amountCents,
    evidence_kind: "inventory_count",
    evidence_ref: preview.evidenceRef,
    evidence_note:
      l.accountCode === OPENING_BALANCE_EQUITY_CODE
        ? `Other side of the approved shelf count (${plan.lotsIncluded} lots/items): stock already paid for, so nobody is owed. ${timingNote}`
        : `${l.description} (${l.lotCount} lots/items, read from the system's on-hand at ${preview.evidenceRef.slice(SNAPSHOT_REF_PREFIX.length)}). ${timingNote}`,
    status: "staged",
    prepared_by: userId,
  }));

  const old = await existingSnapshotRows(id);
  if ("error" in old) return { ok: false, message: old.error };
  const db = await createBooksClient();
  const { data: inserted, error: insertError } = await db.from("gl_opening_balances").insert(rows).select("id");
  if (insertError) return { ok: false, message: msg(insertError) };
  const newIds = new Set(((inserted ?? []) as { id: string }[]).map((r) => r.id));

  // Remove every OTHER snapshot row that is not posted (the ones read above and
  // any a simultaneous press may have added), so exactly one snapshot remains.
  const latest = await existingSnapshotRows(id);
  const stale = ("error" in latest ? old : latest).filter((r) => r.status !== "posted" && !newIds.has(r.id)).map((r) => r.id);
  if (stale.length > 0) {
    const { error: delError } = await db.from("gl_opening_balances").delete().in("id", stale).in("status", ["staged", "excluded"]);
    if (delError) {
      // Put the worksheet back as it was rather than leave two snapshots.
      await db.from("gl_opening_balances").delete().in("id", [...newIds]).in("status", ["staged", "excluded"]);
      return { ok: false, message: `The previous opening inventory could not be replaced (${msg(delError)}). Nothing was changed.` };
    }
  }
  const dollars = (plan.totalInventoryCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return {
    ok: true,
    stagedCents: plan.totalInventoryCents,
    message:
      `Opening inventory staged: ${dollars} across ${plan.lines.length - 1} inventory accounts (${plan.lotsIncluded} lots/items), ` +
      `with the matching ${OPENING_BALANCE_EQUITY_CODE} Opening Balance Equity credit.` +
      (stale.length > 0 ? ` It replaced the previous snapshot (${stale.length} rows).` : "") +
      (preview.timing.verdict === "right" ? "" : ` ${preview.timing.message}`),
  };
}

