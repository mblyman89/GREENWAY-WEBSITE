import "server-only";
/** The ONE reader of customer returns for every tax figure (GW-107, LIQ-1295 Box 1). */
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chunkedIn, pagedAll } from "@/lib/supabase/chunked-in";
import { pacificMonthKey } from "@/lib/reports/timezone";
import { saleTaxDay } from "@/lib/tax/sales-tax-schedule-core";
import type { CustomerReturnTaxRow } from "@/lib/tax/return-deductions-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Returns whose cash went back in [fromISO, beforeISO). Throws when a read fails: a short read would misstate a tax. */
export async function readReturnsForTax(admin: Admin, fromISO: string, beforeISO: string): Promise<CustomerReturnTaxRow[]> {
  type R = { order_line_id: string | null; quantity: number | string; refund_minor_units: number | null; sales_tax_minor: number | null; excise_minor: number | null; sale_type: string | null; sale_date: string | null; created_at: string };
  const rows = await pagedAll<R>(async (from, to) => {
    const { data, error } = await admin
      .from("customer_returns")
      .select("id, order_line_id, quantity, refund_minor_units, sales_tax_minor, excise_minor, sale_type, sale_date, created_at")
      .gte("created_at", fromISO)
      .lt("created_at", beforeISO)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw new Error(`customer returns could not be read: ${error.message}`);
    return (data as R[] | null) ?? [];
  });
  const ids = [...new Set(rows.map((r) => r.order_line_id).filter((x): x is string => !!x))];
  const lines = await chunkedIn<string, { id: string; price_minor_units: number | null }>(ids, async (chunk, from, to) => {
    const { data, error } = await admin.from("order_lines").select("id, price_minor_units").in("id", chunk).order("id", { ascending: true }).range(from, to);
    if (error) throw new Error(`the returned sale lines could not be read: ${error.message}`);
    return (data as { id: string; price_minor_units: number | null }[] | null) ?? [];
  });
  const price = new Map(lines.map((l) => [l.id, l.price_minor_units]));
  return rows.map((r) => {
    const unit = r.order_line_id ? price.get(r.order_line_id) : null;
    return {
      refundMinor: Number(r.refund_minor_units) || 0,
      soldForMinor: typeof unit === "number" ? Math.round(unit * Number(r.quantity)) : null,
      salesTaxMinor: r.sales_tax_minor,
      exciseMinor: r.excise_minor,
      saleType: r.sale_type,
      saleDay: saleTaxDay(r.sale_date ?? r.created_at),
      returnMonth: pacificMonthKey(r.created_at),
    };
  });
}
