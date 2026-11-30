/**
 * src/lib/inventory/cultivera-missing-lines-store.ts   (CV-ML)
 *
 * The I/O around cultivera-missing-lines-core: read the rebuilt manifest, its lots, every lot that
 * already carries one of the document's barcodes, the prod CCRS ledger and existing lab results;
 * keep the vendor's document in the private `pos-raw` bucket by its sha256; and on Apply write
 *   1. the lab results the lines need (an exact lab test id already on file is reused),
 *   2. the manifest lineage (raw_payload.added_barcodes + log), compare-and-set on updated_at,
 *   3. all new lots in ONE insert (one statement: all or none),
 *   4. a manifest timeline event.
 * Every read is complete or it throws (fail closed); every write checks its error.
 * Rollback deletes only an added lot nothing has touched (planMissingLinesRollback).
 */
import "server-only";
import crypto from "node:crypto";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";
import { pacificToday } from "@/lib/reports/timezone";
import { nativeLabRow, pickExistingLabs } from "@/lib/inventory/cultivera-wcia-core";
import { RECONSTRUCTED_MANIFEST_KIND } from "@/lib/inventory/cultivera-manifest-group-core";
import { PROVENANCE_TABLE } from "@/lib/catalog/attach-facts-core";
import {
  MISSING_LINES_BUCKET,
  MISSING_LINES_EVENT,
  MISSING_LINES_ROLLBACK_EVENT,
  isSafeManifestId,
  isSha256,
  missingLinesDigestBody,
  missingLinesDocKey,
  payloadBarcodes,
  planMissingLines,
  planMissingLinesRollback,
  rolledBackPayload,
  type BarcodeHolder,
  type LedgerFact,
  type MissingLinesPlan,
  type MissingLinesTarget,
  type RollbackLot,
  type RollbackPlan,
  type TargetLot,
} from "@/lib/inventory/cultivera-missing-lines-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

const TARGET_SELECT = "id, manifest_number, vendor_id, vendor_label, status, accepted_at, updated_at, raw_payload";
const TARGET_LOT_SELECT = "id, lot_code, ccrs_inventory_external_id, brand_id, received_qty, status";
const HOLDER_SELECT = "id, manifest_id, lot_code, ccrs_inventory_external_id, vendor_inventory_external_id";
const ROLLBACK_LOT_SELECT = "id, ccrs_inventory_external_id, manifest_id, received_qty, on_hand_qty, held_qty, status";

/** Every table that refers to a lot by id (measured: FKs to inventory_lots + the fact-provenance table + recall_event_lots). */
const LOT_ID_TABLES: readonly { table: string; col: string }[] = [
  { table: "catalog_product_drafts", col: "lot_id" },
  { table: "customer_returns", col: "lot_id" },
  { table: "cycle_count_lines", col: "lot_id" },
  { table: "destruction_events", col: "lot_id" },
  { table: "inventory_adjustments", col: "lot_id" },
  { table: "inventory_audit_history", col: "lot_id" },
  { table: "inventory_audit_lines", col: "lot_id" },
  { table: "inventory_audit_lines", col: "scanned_lot_id" },
  { table: "inventory_audit_postings", col: "lot_id" },
  { table: "trade_sample_events", col: "lot_id" },
  { table: "vendor_returns", col: "lot_id" },
  { table: PROVENANCE_TABLE, col: "lot_id" },
  { table: "recall_event_lots", col: "lot_id" },
];

export function sha256Hex(text: string): string {
  return crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

/* ------------------------------------------------------------------ *
 * The vendor document (content-addressed)
 * ------------------------------------------------------------------ */

export async function saveMissingLinesDoc(admin: Admin, manifestId: string, docText: string): Promise<{ sha: string; key: string }> {
  const sha = sha256Hex(docText);
  const key = missingLinesDocKey(manifestId, sha);
  if (!key) throw new Error("That manifest id is not valid.");
  const { error } = await admin.storage.from(MISSING_LINES_BUCKET).upload(key, Buffer.from(docText, "utf8"), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`Could not keep the vendor's document (${error.message}).`);
  return { sha, key };
}

export async function loadMissingLinesDoc(admin: Admin, manifestId: string, sha: string): Promise<string> {
  const key = missingLinesDocKey(manifestId, sha);
  if (!key) throw new Error("That document reference is not valid. Load the document again.");
  const { data, error } = await admin.storage.from(MISSING_LINES_BUCKET).download(key);
  if (error || !data) throw new Error(`Could not read the kept document (${error?.message ?? "missing"}). Load it again.`);
  const text = await data.text();
  if (sha256Hex(text) !== sha) throw new Error("The kept document does not match its fingerprint. Load it again.");
  return text;
}

/* ------------------------------------------------------------------ *
 * Reads (complete or throw)
 * ------------------------------------------------------------------ */

export async function readTarget(admin: Admin, manifestId: string): Promise<MissingLinesTarget> {
  if (!isSafeManifestId(manifestId)) throw new Error("That manifest id is not valid.");
  const { data, error } = await admin.from("inbound_manifests").select(TARGET_SELECT).eq("id", manifestId).limit(2);
  if (error) throw new Error(`Could not read the manifest (${error.message}).`);
  const rows = (data as unknown as MissingLinesTarget[] | null) ?? [];
  if (rows.length !== 1) throw new Error("That manifest was not found.");
  return rows[0];
}

/** Rebuilt Cultivera manifests with this number (the page's picker). */
export async function findRebuiltByNumber(admin: Admin, manifestNumber: string): Promise<{ id: string; manifest_number: string; vendor_label: string | null; accepted_at: string | null }[]> {
  const n = manifestNumber.trim();
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(n)) throw new Error("Type the manifest number exactly as printed (letters, digits, dots, dashes).");
  const { data, error } = await admin
    .from("inbound_manifests")
    .select("id, manifest_number, vendor_label, accepted_at")
    .eq("manifest_number", n)
    .eq("raw_payload->>kind", RECONSTRUCTED_MANIFEST_KIND)
    .order("id", { ascending: true })
    .limit(20);
  if (error) throw new Error(`Could not look up the manifest (${error.message}).`);
  return (data as { id: string; manifest_number: string; vendor_label: string | null; accepted_at: string | null }[] | null) ?? [];
}

async function readTargetLots(admin: Admin, manifestId: string): Promise<TargetLot[]> {
  const read = await pagedAllChecked<TargetLot>(async (from, to) => {
    const { data, error } = await admin.from("inventory_lots").select(TARGET_LOT_SELECT).eq("manifest_id", manifestId).order("id", { ascending: true }).range(from, to);
    return { ok: !error, rows: (data as unknown as TargetLot[] | null) ?? [] };
  });
  if (!read.verdict.complete) throw new Error(`Could not read the lots on this manifest. ${read.verdict.message}`);
  return read.rows;
}

/** Every lot anywhere carrying one of these barcodes as lot code, CCRS id or vendor id. */
async function readHolders(admin: Admin, barcodes: readonly string[]): Promise<BarcodeHolder[]> {
  const ids = [...new Set(barcodes.filter(Boolean))];
  if (ids.length === 0) return [];
  if (ids.length > 200) throw new Error("The document has more than 200 lines; this tool is for a handful of missing lines.");
  const byId = new Map<string, BarcodeHolder>();
  for (const col of ["lot_code", "ccrs_inventory_external_id", "vendor_inventory_external_id"]) {
    const read = await pagedAllChecked<BarcodeHolder>(async (from, to) => {
      const { data, error } = await admin.from("inventory_lots").select(HOLDER_SELECT).in(col, ids).order("id", { ascending: true }).range(from, to);
      return { ok: !error, rows: (data as unknown as BarcodeHolder[] | null) ?? [] };
    });
    if (!read.verdict.complete) throw new Error(`Could not check which barcodes already have a lot. ${read.verdict.message}`);
    for (const r of read.rows) byId.set(r.id, r);
  }
  return [...byId.values()];
}

/** The prod CCRS ledger for these barcodes: Inventory state + its filed Product. null on any read error. */
async function readLedgerFacts(admin: Admin, barcodes: readonly string[]): Promise<Map<string, LedgerFact> | null> {
  const ids = [...new Set(barcodes.filter(Boolean))];
  const out = new Map<string, LedgerFact>();
  if (ids.length === 0) return out;
  type InvRow = { external_id: string; state: string; product_external_id: string | null };
  const inv = await pagedAllChecked<InvRow>(async (from, to) => {
    const { data, error } = await admin.from("ccrs_filed_entities").select("external_id, state, product_external_id").eq("env", "prod").eq("file_type", "Inventory").in("external_id", ids).order("external_id", { ascending: true }).order("id", { ascending: true }).range(from, to);
    return { ok: !error, rows: (data as unknown as InvRow[] | null) ?? [] };
  });
  if (!inv.verdict.complete) return null;
  const invRows = inv.rows;
  const pids = [...new Set(invRows.map((r) => (r.product_external_id ?? "").trim()).filter(Boolean))];
  const prod = new Map<string, { state: string; filed_name: string | null }>();
  if (pids.length > 0) {
    type ProdRow = { external_id: string; state: string; filed_name: string | null };
    const pr = await pagedAllChecked<ProdRow>(async (from, to) => {
      const { data, error } = await admin.from("ccrs_filed_entities").select("external_id, state, filed_name").eq("env", "prod").eq("file_type", "Product").in("external_id", pids).order("external_id", { ascending: true }).order("id", { ascending: true }).range(from, to);
      return { ok: !error, rows: (data as unknown as ProdRow[] | null) ?? [] };
    });
    if (!pr.verdict.complete) return null;
    for (const r of pr.rows) {
      if (prod.has(r.external_id)) return null; // two Product rows for one id: never guess
      prod.set(r.external_id, { state: r.state, filed_name: r.filed_name });
    }
  }
  for (const r of invRows) {
    if (out.has(r.external_id)) return null; // two ledger rows for one id: never guess
    const pid = (r.product_external_id ?? "").trim() || null;
    const p = pid ? prod.get(pid) : undefined;
    out.set(r.external_id, { state: r.state, productExternalId: pid, productState: p?.state ?? null, productFiledName: p?.filed_name ?? null });
  }
  return out;
}

async function readExistingLabs(admin: Admin, externalIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(externalIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const read = await pagedAllChecked<{ id: string; labtest_external_identifier: string | null; created_at: string | null }>(async (from, to) => {
    const { data, error } = await admin.from("lab_results").select("id, labtest_external_identifier, created_at").in("labtest_external_identifier", ids).order("id", { ascending: true }).range(from, to);
    return { ok: !error, rows: (data as { id: string; labtest_external_identifier: string | null; created_at: string | null }[] | null) ?? [] };
  });
  if (!read.verdict.complete) throw new Error(`Could not check the lab results on file. ${read.verdict.message}`);
  return pickExistingLabs(read.rows, ids);
}

/** Barcodes and lab ids the document names (cheap pre-parse for the reads). */
function docKeys(docText: string): { barcodes: string[]; labIds: string[] } {
  try {
    const root = JSON.parse(docText) as { inventory_transfer_items?: unknown };
    const items = Array.isArray(root.inventory_transfer_items) ? (root.inventory_transfer_items as Record<string, unknown>[]) : [];
    const barcodes = items.map((i) => (typeof i?.inventory_id === "string" ? i.inventory_id.trim() : "")).filter(Boolean);
    const labIds = items
      .map((i) => {
        const d = i?.lab_result_data as Record<string, unknown> | undefined;
        return typeof d?.lab_result_id === "string" ? d.lab_result_id.trim() : "";
      })
      .filter(Boolean);
    return { barcodes, labIds };
  } catch {
    return { barcodes: [], labIds: [] };
  }
}

export type MissingLinesPreview = { plan: MissingLinesPlan; target: MissingLinesTarget; digest: string; sha: string };

export async function previewMissingLines(
  admin: Admin,
  manifestId: string,
  sha: string,
  opts: { actorId?: string | null; docUrl?: string | null } = {},
): Promise<MissingLinesPreview> {
  if (!isSha256(sha)) throw new Error("Load the vendor's document first.");
  const docText = await loadMissingLinesDoc(admin, manifestId, sha);
  const target = await readTarget(admin, manifestId);
  const keys = docKeys(docText);
  // The plan's lab ids come from the parser; the pre-parse ids are a superset for the read.
  const [targetLots, holders, ledger, existingLabs] = await Promise.all([
    readTargetLots(admin, manifestId),
    readHolders(admin, keys.barcodes),
    readLedgerFacts(admin, keys.barcodes),
    readExistingLabs(admin, keys.labIds),
  ]);
  const plan = planMissingLines({
    docText,
    target,
    targetLots,
    holders,
    ledger,
    existingLabs,
    pacificToday: pacificToday(),
    actorId: opts.actorId ?? null,
    docSource: { kind: opts.docUrl ? "url" : "paste", url: opts.docUrl ?? null },
    docSha256: sha,
  });
  const digest = sha256Hex(missingLinesDigestBody(plan, target));
  return { plan, target, digest, sha };
}

/* ------------------------------------------------------------------ *
 * Apply
 * ------------------------------------------------------------------ */

export type MissingLinesApplyResult = {
  added: { id: string; barcode: string }[];
  labsCreated: number;
  labsReused: number;
  eventLogged: boolean;
  plan: MissingLinesPlan;
};

export async function applyMissingLines(
  admin: Admin,
  manifestId: string,
  sha: string,
  opts: { actorId: string | null; expectedDigest: string; docUrl?: string | null },
): Promise<MissingLinesApplyResult> {
  const { plan, target, digest } = await previewMissingLines(admin, manifestId, sha, { actorId: opts.actorId, docUrl: opts.docUrl });
  if (!plan.ok) throw new Error(`Refused: ${plan.refusals.join("; ")}`);
  if (digest !== opts.expectedDigest) throw new Error("Something changed since you previewed (the manifest, its lots, or the lab results). Nothing was written; review the new preview and apply again.");
  if (plan.inserts.length === 0 || !plan.lineage) throw new Error("Every line of the document already has a lot here; nothing to add.");

  // 1. Lab results (an orphan lab row on a later failure is harmless evidence, reused on the re-run).
  const labIdByKey = new Map<string, string>();
  let labsCreated = 0;
  let labsReused = 0;
  for (const need of plan.labNeeds) {
    if (need.existingId) {
      labIdByKey.set(need.externalId, need.existingId);
      labsReused += 1;
      continue;
    }
    const row = nativeLabRow(need.lab, "wcia", opts.actorId, { withJsonUrl: true });
    const { data, error } = await admin.from("lab_results").insert(row).select("id").single();
    if (error || !data) throw new Error(`Could not save lab result ${need.externalId} (${error?.message ?? "no row"}). No lot was added; apply again.`);
    labIdByKey.set(need.externalId, (data as { id: string }).id);
    labsCreated += 1;
  }

  // 2. Lineage, compare-and-set: only if the manifest is unchanged since the preview.
  let q = admin
    .from("inbound_manifests")
    .update({ raw_payload: plan.lineage.raw_payload, accepted_lot_count: plan.lineage.accepted_lot_count, updated_by: opts.actorId })
    .eq("id", target.id)
    .eq("raw_payload->>kind", RECONSTRUCTED_MANIFEST_KIND);
  q = target.updated_at ? q.eq("updated_at", target.updated_at) : q.is("updated_at", null);
  const { data: upd, error: updErr } = await q.select("id");
  if (updErr) throw new Error(`Could not record the added lines on the manifest (${updErr.message}). No lot was added; apply again.`);
  if (((upd as { id: string }[] | null) ?? []).length !== 1) throw new Error("The manifest changed while applying. No lot was added; preview again.");

  // 3. All lots in one statement.
  const rows = plan.inserts.map((r) => {
    const key = plan.labKeyByBarcode[r.lot_code] ?? null;
    return { ...r, lab_result_id: key ? labIdByKey.get(key) ?? null : null };
  });
  const { data: ins, error: insErr } = await admin.from("inventory_lots").insert(rows).select("id, lot_code");
  if (insErr) throw new Error(`Could not add the lots (${insErr.message}). The manifest lists them as added but none exists; apply again (it adds only what is missing).`);
  const added = ((ins as { id: string; lot_code: string }[] | null) ?? []).map((r) => ({ id: r.id, barcode: r.lot_code }));
  if (added.length !== rows.length) throw new Error(`Added ${added.length} of ${rows.length} lots; open the preview again to see what is missing.`);

  // 4. Timeline (best effort; the lots are in).
  const { error: evErr } = await admin.from("manifest_events").insert({
    manifest_id: target.id,
    event_type: MISSING_LINES_EVENT,
    note: `Added ${added.length} line(s) Cultivera's POS export never had, from the vendor's WCIA document (${sha.slice(0, 12)}): ${added.map((a) => a.barcode).sort().join(", ")}.`,
    actor_id: opts.actorId,
  });
  return { added, labsCreated, labsReused, eventLogged: !evErr, plan };
}

/* ------------------------------------------------------------------ *
 * Rollback
 * ------------------------------------------------------------------ */

async function readActivity(admin: Admin, lotIds: readonly string[], barcodes: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const add = (k: string, what: string) => out.set(k, [...(out.get(k) ?? []), what]);
  if (lotIds.length > 0) {
    for (const t of LOT_ID_TABLES) {
      const { data, error } = await admin.from(t.table).select(t.col).in(t.col, [...lotIds]).limit(lotIds.length * 2 + 1);
      if (error) throw new Error(`Rollback could not check ${t.table} (${error.message}); nothing was removed.`);
      for (const r of (data as unknown as Record<string, string>[] | null) ?? []) add(r[t.col], t.table);
    }
  }
  if (barcodes.length > 0) {
    const ol = await admin.from("order_lines").select("ccrs_inventory_external_id").in("ccrs_inventory_external_id", [...barcodes]).limit(barcodes.length * 2 + 1);
    if (ol.error) throw new Error(`Rollback could not check sales (${ol.error.message}); nothing was removed.`);
    for (const r of (ol.data as { ccrs_inventory_external_id: string }[] | null) ?? []) add(r.ccrs_inventory_external_id, "order_lines");
    // Already reported to CCRS by us: keep (the next file would otherwise describe a lot we deleted).
    const fr = await admin.from("ccrs_file_rows").select("external_id").in("external_id", [...barcodes]).limit(barcodes.length * 2 + 1);
    if (fr.error) throw new Error(`Rollback could not check the CCRS files (${fr.error.message}); nothing was removed.`);
    for (const r of (fr.data as { external_id: string }[] | null) ?? []) add(r.external_id, "a CCRS file");
  }
  return out;
}

export async function previewMissingLinesRollback(admin: Admin, manifestId: string): Promise<{ target: MissingLinesTarget; plan: RollbackPlan }> {
  const target = await readTarget(admin, manifestId);
  const addedBarcodes = payloadBarcodes(target.raw_payload, "added_barcodes");
  const read = await pagedAllChecked<RollbackLot>(async (from, to) => {
    const { data, error } = await admin.from("inventory_lots").select(ROLLBACK_LOT_SELECT).eq("manifest_id", manifestId).order("id", { ascending: true }).range(from, to);
    return { ok: !error, rows: (data as unknown as RollbackLot[] | null) ?? [] };
  });
  if (!read.verdict.complete) throw new Error(`Rollback could not read the lots on this manifest. ${read.verdict.message}`);
  const added = new Set(addedBarcodes);
  const candidates = read.rows.filter((l) => added.has((l.ccrs_inventory_external_id ?? "").trim()));
  const activity = await readActivity(admin, candidates.map((l) => l.id), addedBarcodes);
  return { target, plan: planMissingLinesRollback({ manifestId, addedBarcodes, lots: read.rows, activity }) };
}

export async function rollbackMissingLines(admin: Admin, manifestId: string, actorId: string | null): Promise<RollbackPlan & { removed: number }> {
  const { target, plan } = await previewMissingLinesRollback(admin, manifestId);
  if (plan.remove.length === 0) return { ...plan, removed: 0 };
  // Guarded delete: still on this manifest, still untouched (on hand = received is re-checked per lot).
  let removed = 0;
  for (const r of plan.remove) {
    const { data, error } = await admin
      .from("inventory_lots")
      .delete()
      .eq("id", r.id)
      .eq("manifest_id", manifestId)
      .eq("ccrs_inventory_external_id", r.barcode)
      .eq("on_hand_qty", r.qty)
      .eq("received_qty", r.qty)
      .eq("status", "active")
      .select("id");
    if (error) throw new Error(`Rollback stopped at ${r.barcode} (${error.message}); ${removed} removed so far. Run it again.`);
    removed += ((data as { id: string }[] | null) ?? []).length;
  }
  const fresh = await readTarget(admin, manifestId);
  const lots = await readTargetLots(admin, manifestId);
  const after = rolledBackPayload(fresh.raw_payload, { ...plan, remainingAdded: plan.remainingAdded }, pacificToday(), actorId);
  const { error: uErr } = await admin
    .from("inbound_manifests")
    .update({ raw_payload: after, accepted_lot_count: lots.length, updated_by: actorId })
    .eq("id", target.id)
    .eq("raw_payload->>kind", RECONSTRUCTED_MANIFEST_KIND);
  if (uErr) throw new Error(`${removed} lot(s) removed, but the manifest's added list could not be updated (${uErr.message}). Run the rollback again.`);
  await admin.from("manifest_events").insert({
    manifest_id: target.id,
    event_type: MISSING_LINES_ROLLBACK_EVENT,
    note: `Removed ${removed} added line(s): ${plan.remove.map((x) => x.barcode).join(", ")}.${plan.kept.length ? ` Kept ${plan.kept.length}.` : ""}`,
    actor_id: actorId,
  });
  return { ...plan, removed };
}
