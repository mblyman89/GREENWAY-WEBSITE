import "server-only";
/**
 * src/lib/accounting/unbooked-sales-store.ts  (D261)
 *
 * The owner's "sales not in the books" tool: lists the sales the ledger
 * refused (order_events ledger_sale_posted note "NOT recorded ..."), the sales
 * that booked with a FLAG (a lot topped up / costed from a duplicate card, or
 * a line left out), and re-posts refused sales through the normal
 * postSaleForOrder path (which since D261 books the good lines and supplies
 * short lots from their own costed lot).
 *
 * Clean-up round, owner: "check everything, verify and validate everything".
 * Two kinds of sale were invisible here and on Books health, because both only
 * looked for a REFUSED event: a completed sale with no posting event at all
 * (the posting stopped before or while it was claimed; live: GWY-PMLA3F), and
 * one whose posting started and never finished. Both are listed as refused now,
 * with the reason, and Re-post covers them.
 */
import { mustRead } from "@/lib/supabase/must-read";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { booksStartIso } from "@/lib/accounting/books-start";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { postSaleForOrder, SALE_POSTING_EVENT_TYPE } from "@/lib/accounting/sale-posting-service";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type UnbookedRow = { orderId: string; orderNumber: string; at: string; totalCents: number; note: string };

async function withOrders(admin: Admin, ev: { order_id: string; note: string | null; created_at: string }[]): Promise<UnbookedRow[]> {
  const ids = [...new Set(ev.map((e) => e.order_id))];
  const byId = new Map<string, { order_number: string; total_minor_units: number; completed_at: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const data = mustRead("the sales", await admin.from("orders").select("id, order_number, total_minor_units, completed_at").in("id", ids.slice(i, i + 200)));
    for (const o of (data ?? []) as { id: string; order_number: string; total_minor_units: number; completed_at: string | null }[]) byId.set(o.id, o);
  }
  return ev.map((e) => {
    const o = byId.get(e.order_id);
    return { orderId: e.order_id, orderNumber: o?.order_number ?? e.order_id, at: o?.completed_at ?? e.created_at, totalCents: o?.total_minor_units ?? 0, note: e.note ?? "" };
  });
}

type Ev = { order_id: string; note: string | null; created_at: string };

/** Every posting event whose note matches, newest first (all pages). */
async function events(admin: Admin, pattern: string): Promise<Ev[]> {
  return pagedAll<Ev>(async (from, to) =>
    (mustRead("the sale posting record", await admin
      .from("order_events")
      .select("order_id, note, created_at")
      .eq("event_type", SALE_POSTING_EVENT_TYPE)
      .ilike("note", pattern)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)) ?? []) as Ev[]);
}

/** A sale finishes booking in seconds; give it this long before calling it stuck. */
const SETTLE_MS = 10 * 60_000;
export const NEVER_SENT_NOTE = "Never sent to the books: the sale completed but its posting never started. Press Re-post.";
export const STUCK_NOTE = "Posting started and never finished. Press Re-post: an entry that did get in is not booked twice.";

/** Completed sales since the books began that have no posting event at all. */
async function neverSent(admin: Admin, before: string): Promise<UnbookedRow[]> {
  type R = { id: string; order_number: string; total_minor_units: number; completed_at: string };
  const since = await booksStartIso(admin);
  const rows = await pagedAll<R>(async (from, to) =>
    (mustRead("the completed sales", await admin
      .from("orders")
      .select("id, order_number, total_minor_units, completed_at, order_events!left(id)")
      .eq("status", "completed")
      .gte("completed_at", since)
      .lt("completed_at", before)
      .eq("order_events.event_type", SALE_POSTING_EVENT_TYPE)
      .is("order_events", null)
      .order("completed_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)) ?? []) as unknown as R[]);
  return rows.map((o) => ({ orderId: o.id, orderNumber: o.order_number, at: o.completed_at, totalCents: o.total_minor_units, note: NEVER_SENT_NOTE }));
}

/** Refused sales (whole sale not in the books) and sales booked with a flag. */
export async function readUnbooked(admin: Admin = createSupabaseAdminClient()) {
  const before = new Date(Date.now() - SETTLE_MS).toISOString();
  const [bad, started, never, flags] = await Promise.all([
    events(admin, "NOT recorded%"),
    events(admin, "Recording this sale%"),
    neverSent(admin, before),
    events(admin, "%FLAG %"),
  ]);
  const stuck = started.filter((e) => e.created_at < before).map((e) => ({ ...e, note: STUCK_NOTE }));
  // GW-134: a sale from before the books began is inside the opening balances.
  const since = await booksStartIso(admin);
  const refused = [...never, ...(await withOrders(admin, [...stuck, ...bad]))].filter((r) => Date.parse(r.at) >= Date.parse(since)).sort((a, b) => b.at.localeCompare(a.at));
  return { refused, flagged: await withOrders(admin, flags) };
}

/** Re-post up to `max` refused sales (oldest first), or the one order number given. */
export async function repostUnbooked(opts: { orderNumber?: string; max?: number }, admin: Admin = createSupabaseAdminClient()) {
  let ids: string[];
  if (opts.orderNumber) {
    const data = mustRead("the sales", await admin.from("orders").select("id, status").eq("order_number", opts.orderNumber.trim()).limit(1));
    const o = (data ?? [])[0] as { id: string; status: string } | undefined;
    if (!o) return { posted: 0, failed: [`${opts.orderNumber}: no such order`] };
    if (o.status !== "completed") return { posted: 0, failed: [`${opts.orderNumber}: not completed (${o.status})`] };
    ids = [o.id];
  } else {
    ids = [...new Set((await readUnbooked(admin)).refused.map((x) => x.orderId))].reverse().slice(0, opts.max ?? 40);
  }
  let posted = 0;
  const failed: string[] = [];
  for (const id of ids) {
    // Only a REFUSED or stuck latch is released; a booked sale is never posted twice.
    const { error } = await admin
      .from("order_events")
      .delete()
      .eq("order_id", id)
      .eq("event_type", SALE_POSTING_EVENT_TYPE)
      .or(`note.ilike.NOT recorded%,and(note.ilike.Recording this sale%,created_at.lt.${new Date(Date.now() - SETTLE_MS).toISOString()})`);
    if (error) {
      failed.push(`${id.slice(0, 8)}: could not clear the old refusal (${error.message}); nothing was posted`);
      continue;
    }
    const r = await postSaleForOrder(id);
    if (r.code === "SALE_POSTED") posted++;
    else if (r.code !== "SALE_ALREADY_POSTED") failed.push(`${id.slice(0, 8)}: ${r.message}`.slice(0, 300));
  }
  return { posted, failed };
}
