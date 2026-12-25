/**
 * src/lib/noncannabis/returns.ts
 *
 * Fix Phase 4 (G-29 item 3): a counter return of an Other Inventory line.
 * Server-only. Not cannabis, so none of the cannabis return rules apply: no
 * lot, no CCRS add-back, no CCRS Sale correction (the line was never in
 * Sale.csv), no destruction event. Restock puts the units back on the
 * catalog's On hand; Destroy (write-off) does not.
 *
 * The customer_returns row is still written (refund money, the drawer that
 * paid it, the daily refund journal and the cashier report all read that
 * table), with sale_type "NonCannabis", excise 0, lot_id null and
 * correction_status "exported" so no CCRS correction file ever picks it up.
 * Migration 0323 record_noncannabis_return writes the row and the restock in
 * one transaction; before 0323 the return is refused with a plain message
 * (no half-written return).
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { dbErrorForStaff, isMissingDbFunctionError } from "@/lib/db/rpc-fallback-core";
import { ncIdFromKey } from "@/lib/noncannabis/pos-catalog-core";
import { pacificDayKey } from "@/lib/reports/timezone";
import { salesTaxRatesOn } from "@/lib/tax/sales-tax-schedule-core";
import { refundCeilingMinor, refundTooHighMessage } from "@/lib/inventory/disposition-core";

export async function createNonCannabisReturn(
  input: {
    orderId: string;
    orderLineId: string;
    quantity: number;
    disposition: "restock" | "destroy";
    reason: string;
    detail?: string | null;
    refundMinor: number;
  },
  actorId: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const admin = createSupabaseAdminClient();
  const [{ data: order }, { data: line }] = await Promise.all([
    admin.from("orders").select("id, order_number, status, placed_at, completed_at").eq("id", input.orderId).maybeSingle(),
    admin
      .from("order_lines")
      .select("id, order_id, product_id, product_name, quantity, price_minor_units, regular_price_minor_units")
      .eq("id", input.orderLineId)
      .maybeSingle(),
  ]);
  if (!order) return { ok: false, error: "That sale couldn't be found. Search for the sale again and pick it from the list." };
  const o = order as { id: string; order_number: string; status: string; placed_at: string; completed_at: string | null };
  if (o.status !== "completed") return { ok: false, error: "This sale can't be returned because it was never finished. Only completed sales can be returned." };
  const l = line as { id: string; order_id: string; product_id: string | null; product_name: string; quantity: number; price_minor_units: number; regular_price_minor_units: number | null } | null;
  if (!l || l.order_id !== o.id) return { ok: false, error: "That item isn't on this sale. Search for the sale again and pick the item from the list." };
  const ncId = ncIdFromKey(l.product_id);
  if (!ncId) return { ok: false, error: "That line is not an Other Inventory item." };

  const qty = Math.floor(Number(input.quantity) || 0);
  if (qty <= 0) return { ok: false, error: "Enter how many the customer is bringing back (1 or more)." };
  const { data: prior } = await admin.from("customer_returns").select("quantity, refund_minor_units").eq("order_line_id", l.id);
  let returned = 0;
  let refunded = 0;
  for (const r of (prior as { quantity: number; refund_minor_units: number | null }[] | null) ?? []) {
    returned += Number(r.quantity) || 0;
    refunded += Number(r.refund_minor_units) || 0;
  }
  const remaining = (Number(l.quantity) || 0) - returned;
  if (remaining <= 0) {
    return { ok: false, error: "Everything on this line of the sale has already been returned, so there is nothing left to return." };
  }
  if (qty > remaining) {
    return {
      ok: false,
      error: `You're returning ${qty}, but only ${remaining} of this item can still be returned on this sale. Lower the quantity to ${remaining} or less.`,
    };
  }
  // R-RET-2 (owner message 13): same ceiling as cannabis returns. The old
  // "this return minus every earlier refund" form capped the second unit of a
  // 2-unit line at $0.00.
  const maxRefund = refundCeilingMinor({
    unitPriceMinor: Number(l.price_minor_units) || 0,
    lineQuantity: Number(l.quantity) || 0,
    returnQuantity: qty,
    alreadyRefundedMinor: refunded,
  });
  if (!Number.isInteger(input.refundMinor) || input.refundMinor < 0) {
    return { ok: false, error: "The refund amount isn't a valid dollar amount. Enter it like 18.70." };
  }
  if (input.refundMinor > maxRefund) {
    return { ok: false, error: refundTooHighMessage(input.refundMinor, maxRefund) };
  }

  const saleExternalId = o.order_number || o.id;
  const paid = Number(l.price_minor_units) || 0;
  // Sales tax is inside the paid price, at the rate of the day it was SOLD
  // (GW-067): a January return of a December item gives back December's tax.
  const saleDate = pacificDayKey(o.completed_at ?? o.placed_at);
  const preTaxUnit = Math.round((paid * 10_000) / salesTaxRatesOn(saleDate).nonCannabisInclusiveBps);
  const returnRow = {
    order_id: o.id,
    order_line_id: l.id,
    sale_external_id: saleExternalId,
    sale_detail_external_id: `${saleExternalId}-${l.id.slice(0, 8)}`,
    product_name: l.product_name,
    sale_date: saleDate,
    unit_price_minor: preTaxUnit,
    sales_tax_minor: (paid - preTaxUnit) * (Number(l.quantity) || 0),
    original_quantity: Number(l.quantity) || 0,
    original_packaging: true,
    lot_id_legible: true,
    reason: input.reason,
    detail: input.detail ?? null,
    refund_minor_units: input.refundMinor,
    correction_operation: returned + qty >= (Number(l.quantity) || 0) ? "Delete" : "Update",
  };
  const { data, error } = await admin.rpc("record_noncannabis_return", {
    p_product_id: ncId,
    p_qty: qty,
    p_restock: input.disposition === "restock",
    p_note: `Customer return - sale ${saleExternalId}${input.detail ? ` (${input.detail})` : ""}`,
    p_actor: actorId,
    p_return: returnRow,
  });
  if (error) {
    if (isMissingDbFunctionError(error)) {
      return { ok: false, error: "Returns of Other Inventory (non-cannabis) items aren't switched on yet: the owner needs to run database update 0323. Nothing was changed." };
    }
    return { ok: false, error: `The return was not saved and nothing was changed: ${dbErrorForStaff(error)}` };
  }
  const id = ((data ?? {}) as { return_id?: string }).return_id;
  if (!id) return { ok: false, error: "The return didn't save (the database didn't confirm it). Nothing was changed, so it's safe to try again." };
  return { ok: true, id };
}
