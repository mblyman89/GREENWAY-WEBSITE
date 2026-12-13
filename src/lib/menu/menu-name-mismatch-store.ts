/**
 * src/lib/menu/menu-name-mismatch-store.ts  (register-scan-fixes E)
 *
 * READ-ONLY. Builds the reviewed list of published menu cards whose name
 * describes a different product than the lots behind them. Nothing is
 * renamed here (rules 3, 19): the owner fixes each card from the lot page
 * (the existing correction path, propagateLotCorrections, pushes the lot's
 * name to its cards and skips cards whose sibling lots disagree).
 *
 * Linking (the same rule loadLotMenuCards uses):
 *   card.source_item_id == lot.pos_product_key, OR
 *   a card size (menu_variants.source_variant_id) == `${lot key}-onboarded`.
 * Reads are scoped to the ONE published menu version and paged (rule 18).
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { chunkedIn, pagedAllChecked } from "@/lib/supabase/chunked-in";
import { lotKeyFromVariantId } from "@/lib/pos/variant-lot-core";
import { findNameMismatches, type MismatchCard, type MismatchLot, type NameMismatchRow } from "@/lib/menu/menu-name-mismatch-core";

export type NameMismatchRead =
  | { ok: true; versionId: string; cardsChecked: number; rows: NameMismatchRow[]; partial: boolean }
  | { ok: false; error: string };

type ItemRow = { id: string; name: string | null; product_name: string | null; brand_name: string | null; vendor_name: string | null; source_item_id: string | null };
type VariantRow = { id: string; menu_item_id: string; source_variant_id: string };
type LotRow = { id: string; pos_product_key: string; product_name: string | null; lot_code: string | null; on_hand_qty: number | string | null };

/** Lots that still matter for a card's name: not destroyed / returned. */
const LIVE_LOT_STATUSES = ["active", "sold_out", "quarantine", "on_hold", "recalled"];

export async function readMenuNameMismatches(): Promise<NameMismatchRead> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();

  const v = await admin.from("menu_versions").select("id").eq("status", "published").order("created_at", { ascending: false }).limit(1);
  if (v.error) return { ok: false, error: `Could not read the published menu (${v.error.code ?? "error"}): ${v.error.message}` };
  const versionId = ((v.data ?? []) as { id: string }[])[0]?.id;
  if (!versionId) return { ok: false, error: "There is no published menu yet." };

  let firstError: string | null = null;
  const items = await pagedAllChecked<ItemRow>(async (from, to) => {
    const { data, error } = await admin
      .from("menu_items")
      .select("id, name, product_name, brand_name, vendor_name, source_item_id")
      .eq("menu_version_id", versionId)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) {
      firstError ??= `Could not read the menu cards (${error.code ?? "error"}): ${error.message}`;
      return { rows: [], ok: false };
    }
    return { rows: (data as unknown as ItemRow[] | null) ?? [], ok: true };
  }, { maxRows: 20_000 });
  if (firstError && items.rows.length === 0) return { ok: false, error: firstError };

  // card id -> lot keys
  const keysByCard = new Map<string, Set<string>>();
  const add = (cardId: string, key: string | null) => {
    if (!key) return;
    const s = keysByCard.get(cardId) ?? new Set<string>();
    s.add(key);
    keysByCard.set(cardId, s);
  };
  for (const it of items.rows) add(it.id, it.source_item_id);

  let partial = !items.verdict.complete;
  const variants = await chunkedIn<string, VariantRow>(
    items.rows.map((r) => r.id),
    async (chunk, from, to) => {
      const { data, error } = await admin
        .from("menu_variants")
        .select("id, menu_item_id, source_variant_id")
        .in("menu_item_id", chunk)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) {
        partial = true;
        return [];
      }
      return (data as unknown as VariantRow[] | null) ?? [];
    },
  );
  for (const r of variants) add(r.menu_item_id, lotKeyFromVariantId(r.source_variant_id));

  const allKeys = [...new Set([...keysByCard.values()].flatMap((s) => [...s]))];
  const lots = await chunkedIn<string, LotRow>(allKeys, async (chunk, from, to) => {
    const { data, error } = await admin
      .from("inventory_lots")
      .select("id, pos_product_key, product_name, lot_code, on_hand_qty")
      .in("pos_product_key", chunk)
      .in("status", LIVE_LOT_STATUSES)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) {
      partial = true;
      return [];
    }
    return (data as unknown as LotRow[] | null) ?? [];
  });
  const lotsByKey = new Map<string, MismatchLot[]>();
  for (const l of lots) {
    const list = lotsByKey.get(l.pos_product_key) ?? [];
    list.push({ id: l.id, productName: l.product_name, lotCode: l.lot_code, onHand: Number(l.on_hand_qty ?? 0) });
    lotsByKey.set(l.pos_product_key, list);
  }

  const cards: MismatchCard[] = items.rows.map((r) => ({ id: r.id, name: r.name, productName: r.product_name, brandName: r.brand_name, vendorName: r.vendor_name }));
  const lotsByCard = new Map<string, MismatchLot[]>();
  for (const [cardId, keys] of keysByCard) {
    const seen = new Set<string>();
    const list: MismatchLot[] = [];
    for (const k of keys) for (const l of lotsByKey.get(k) ?? []) if (!seen.has(l.id)) (seen.add(l.id), list.push(l));
    lotsByCard.set(cardId, list);
  }
  return { ok: true, versionId, cardsChecked: cards.length, rows: findNameMismatches(cards, lotsByCard), partial };
}
