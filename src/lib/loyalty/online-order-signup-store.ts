/**
 * D-LIST-2 S4: I/O for queuing online-order customers on the loyalty sign-up list.
 *
 *   - queueSignupForOrder(orderId): runs after every website order is placed,
 *     inside after(). It never throws and never blocks checkout.
 *   - backfillOnlineOrderSignups(): the one-click "include all past online
 *     orders" run. It is idempotent: legacy_id is unique, so a re-run adds
 *     nothing twice.
 *
 * The decisions (member? already queued? repeat? possible duplicate?) are all
 * made in online-order-signup-core.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pagedAll } from "@/lib/supabase/chunked-in";
import {
  ONLINE_ORDER_SIGNUP_SOURCE,
  emailKey,
  phoneKey,
  planOnlineOrderSignups,
  type ExistingSignup,
  type MemberContact,
  type OrderForSignup,
  type PlanResult,
  type SignupDraft,
} from "@/lib/loyalty/online-order-signup-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

type OrderRow = {
  id: string;
  order_number: string | null;
  placed_at: string | null;
  created_at: string | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_birthday: string | null;
};
const ORDER_COLS =
  "id, order_number, placed_at, created_at, customer_first_name, customer_last_name, customer_email, customer_phone, customer_birthday";

type SignupRow = {
  id: string;
  legacy_id: string | null;
  first_name: string;
  last_name: string;
  birthday: string | null;
  email: string | null;
  mobile_phone: string | null;
};
const SIGNUP_COLS = "id, legacy_id, first_name, last_name, birthday, email, mobile_phone";

const toOrder = (r: OrderRow): OrderForSignup => ({
  id: r.id,
  orderNumber: r.order_number,
  placedAt: r.placed_at ?? r.created_at ?? new Date().toISOString(),
  firstName: r.customer_first_name,
  lastName: r.customer_last_name,
  email: r.customer_email,
  phone: r.customer_phone,
  birthday: r.customer_birthday,
});
const toSignup = (r: SignupRow): ExistingSignup => ({
  id: r.id,
  legacyId: r.legacy_id,
  firstName: r.first_name,
  lastName: r.last_name,
  birthday: r.birthday,
  email: r.email,
  phone: r.mobile_phone,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Insert drafts in batches. A unique legacy_id makes re-runs and races no-ops. */
async function insertDrafts(admin: Admin, drafts: readonly SignupDraft[]): Promise<{ inserted: number; error: string | null }> {
  let inserted = 0;
  for (let i = 0; i < drafts.length; i += 200) {
    const rows = drafts.slice(i, i + 200).map((d) => ({
      legacy_id: d.legacyId,
      status: "new",
      first_name: d.firstName,
      last_name: d.lastName || "-",
      birthday: d.birthday,
      mobile_phone: d.phone,
      phone_normalized: d.phone ? d.phone.replace(/\D+/g, "") || null : null,
      email: d.email,
      // A checkout is NOT marketing consent. Approval enrolls them in points;
      // marketing stays off until they opt in.
      consent: false,
      source: ONLINE_ORDER_SIGNUP_SOURCE,
      dedupe_of: d.possibleDuplicateOf && UUID.test(d.possibleDuplicateOf) ? d.possibleDuplicateOf : null,
      staff_note: d.note,
      submitted_at: d.submittedAt,
    }));
    const { data, error } = await admin
      .from("loyalty_signups")
      .upsert(rows, { onConflict: "legacy_id", ignoreDuplicates: true })
      .select("id");
    if (error) return { inserted, error: error.message };
    inserted += (data ?? []).length;
  }
  return { inserted, error: null };
}

/** Members = customers with a loyalty account. Returns null when no contact can be checked. */
async function membersMatching(admin: Admin, phone: string | null, email: string | null): Promise<MemberContact[]> {
  const ors: string[] = [];
  if (phone) ors.push(`phone_normalized.eq.${phone}`, `phone_normalized.eq.1${phone}`);
  if (email) ors.push(`email_normalized.eq.${email}`);
  if (!ors.length) return [];
  const { data, error } = await admin
    .from("customers")
    .select("id, email, phone, loyalty_accounts!inner(id)")
    .or(ors.join(","))
    .limit(20);
  if (error) throw new Error(`members: ${error.message}`);
  return ((data ?? []) as { id: string; email: string | null; phone: string | null }[]).map((c) => ({
    customerId: c.id,
    email: c.email,
    phone: c.phone,
  }));
}

/** After an online order: queue the customer for approval if they are new. Never throws. */
export async function queueSignupForOrder(orderId: string): Promise<{ queued: boolean; reason?: string }> {
  if (!isSupabaseServiceConfigured) return { queued: false, reason: "not_configured" };
  try {
    const admin = createSupabaseAdminClient();
    const { data: o, error } = await admin.from("orders").select(ORDER_COLS).eq("id", orderId).maybeSingle<OrderRow>();
    if (error || !o) return { queued: false, reason: error?.message ?? "order_not_found" };
    const order = toOrder(o);
    const p = phoneKey(order.phone);
    const e = emailKey(order.email);
    const ors: string[] = [`legacy_id.eq.online-order:${order.id}`];
    if (p) ors.push(`phone_normalized.eq.${p}`, `phone_normalized.eq.1${p}`);
    if (e) ors.push(`email.eq.${e}`);
    const [sig, bday, members] = await Promise.all([
      admin.from("loyalty_signups").select(SIGNUP_COLS).or(ors.join(",")).limit(50),
      order.birthday
        ? admin.from("loyalty_signups").select(SIGNUP_COLS).eq("birthday", order.birthday.trim()).limit(50)
        : Promise.resolve({ data: [] as SignupRow[], error: null }),
      membersMatching(admin, p, e),
    ]);
    if (sig.error) return { queued: false, reason: sig.error.message };
    const existing = [...((sig.data ?? []) as SignupRow[]), ...((bday.data ?? []) as SignupRow[])].map(toSignup);
    const plan = planOnlineOrderSignups([order], existing, members);
    if (!plan.create.length) return { queued: false, reason: plan.skipped[0]?.reason };
    const res = await insertDrafts(admin, plan.create);
    return res.error ? { queued: false, reason: res.error } : { queued: res.inserted > 0 };
  } catch (err) {
    console.error("[loyalty/online-order] queue failed", err);
    return { queued: false, reason: err instanceof Error ? err.message : "error" };
  }
}

/** Every past online order, deduped against members, the queue, and each other. */
export async function backfillOnlineOrderSignups(): Promise<{ ok: true; plan: PlanResult; inserted: number } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "The database is not configured." };
  const admin = createSupabaseAdminClient();
  try {
    const [orders, signups, members] = await Promise.all([
      pagedAll<OrderRow>(async (a, b) => {
        const { data, error } = await admin.from("orders").select(ORDER_COLS).order("created_at", { ascending: true }).order("id", { ascending: true }).range(a, b);
        if (error) throw new Error(`orders: ${error.message}`);
        return (data ?? []) as OrderRow[];
      }),
      pagedAll<SignupRow>(async (a, b) => {
        const { data, error } = await admin.from("loyalty_signups").select(SIGNUP_COLS).order("id", { ascending: true }).range(a, b);
        if (error) throw new Error(`signups: ${error.message}`);
        return (data ?? []) as SignupRow[];
      }),
      pagedAll<{ id: string; email: string | null; phone: string | null }>(async (a, b) => {
        const { data, error } = await admin
          .from("customers")
          .select("id, email, phone, loyalty_accounts!inner(id)")
          .order("id", { ascending: true })
          .range(a, b);
        if (error) throw new Error(`members: ${error.message}`);
        return (data ?? []) as { id: string; email: string | null; phone: string | null }[];
      }),
    ]);
    const plan = planOnlineOrderSignups(
      orders.map(toOrder),
      signups.map(toSignup),
      members.map((m) => ({ customerId: m.id, email: m.email, phone: m.phone })),
    );
    const res = await insertDrafts(admin, plan.create);
    if (res.error) return { ok: false, error: `Saved ${res.inserted} before an error: ${res.error}` };
    return { ok: true, plan, inserted: res.inserted };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
