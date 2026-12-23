/**
 * D-LIST-2 S4 — online-order customers → pending loyalty sign-ups.
 *
 * Owner (verbatim): "For all online orders, if the customer is not a loyalty
 * member saved in our system, please automatically save them as a new
 * loyalty member after placing an online order. Add them to the loyalty sign
 * up page for me to approve. There will be duplicates so make sure the system
 * is prepared to deal with that. Include all past online orders too."
 *
 * PURE planner (no I/O). For each order it decides: queue a NEW sign-up
 * (status "new", for owner approval), or skip with a reason. Duplicate
 * defenses, in order:
 *   1. Idempotency — one sign-up per order (legacy_id "online-order:<id>").
 *   2. Already a loyalty MEMBER (customer with a loyalty account) by phone or
 *      email → skip.
 *   3. Already in the sign-up queue (any status) by phone or email → skip.
 *   4. Same person earlier in this batch (repeat orders) → skip.
 *   5. Same first+last name AND birthday as an existing sign-up but different
 *      contact → still queue, flagged "possible duplicate" for the owner.
 * Phones compare on the last 10 digits (so "+1 (360) 555-0100" ==
 * "3605550100"); emails compare trimmed + lowercased.
 *
 * Consent: an online order is NOT marketing consent, so queued rows carry
 * consent=false; the owner's approval ("Mark entered") creates the customer
 * and enrolls them in points, and marketing stays off until they opt in.
 */

export const ONLINE_ORDER_SIGNUP_SOURCE = "online-order";
export const ONLINE_ORDER_LEGACY_PREFIX = "online-order:";

export type OrderForSignup = {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly placedAt: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly birthday: string | null;
};

export type ExistingSignup = {
  readonly id: string;
  readonly legacyId: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthday: string | null;
  readonly email: string | null;
  readonly phone: string | null;
};

export type MemberContact = { readonly customerId: string; readonly email: string | null; readonly phone: string | null };

export type SkipReason = "already_queued_for_order" | "already_member" | "already_in_queue" | "repeat_in_batch" | "no_contact" | "no_name";

export const SKIP_LABEL: Record<SkipReason, string> = {
  already_queued_for_order: "this order was already added",
  already_member: "already a loyalty member",
  already_in_queue: "already on the sign-up list",
  repeat_in_batch: "repeat order by the same person",
  no_contact: "no phone or email on the order",
  no_name: "no name on the order",
};

export type SignupDraft = {
  readonly orderId: string;
  readonly legacyId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly birthday: string | null;
  readonly submittedAt: string;
  readonly note: string;
  readonly possibleDuplicateOf: string | null;
};

export type PlanResult = {
  readonly create: SignupDraft[];
  readonly skipped: { orderId: string; reason: SkipReason }[];
  readonly counts: Record<SkipReason | "create", number>;
};

/** Last 10 digits (US), or all digits when shorter than 10 but ≥ 7. */
export function phoneKey(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = v.replace(/\D+/g, "");
  if (d.length < 7) return null;
  return d.length > 10 ? d.slice(-10) : d;
}

export function emailKey(v: string | null | undefined): string | null {
  if (!v) return null;
  const e = v.trim().toLowerCase();
  return /^[^\s@,()"]+@[^\s@,()"]+\.[^\s@,()"]+$/.test(e) ? e : null;
}

function cap(s: string): string {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return "";
  // Respect deliberate casing (McDonald); fix ALL-CAPS / all-lower entry.
  if (t === t.toUpperCase() || t === t.toLowerCase()) {
    return t.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  }
  return t;
}

function nameBdayKey(first: string, last: string, bday: string | null): string | null {
  if (!bday || !/^\d{4}-\d{2}-\d{2}$/.test(bday.trim())) return null;
  const f = first.trim().toLowerCase();
  const l = last.trim().toLowerCase();
  if (!f || !l) return null;
  return `${f}|${l}|${bday.trim()}`;
}

export function legacyIdFor(orderId: string): string {
  return `${ONLINE_ORDER_LEGACY_PREFIX}${orderId}`;
}

/** Plan which orders become pending sign-ups. Orders are processed oldest first. */
export function planOnlineOrderSignups(
  orders: readonly OrderForSignup[],
  existing: readonly ExistingSignup[],
  members: readonly MemberContact[],
): PlanResult {
  const legacy = new Set(existing.map((s) => s.legacyId).filter((x): x is string => !!x));
  const queuedPhones = new Set<string>();
  const queuedEmails = new Set<string>();
  const nameBday = new Map<string, string>();
  for (const s of existing) {
    const p = phoneKey(s.phone);
    const e = emailKey(s.email);
    if (p) queuedPhones.add(p);
    if (e) queuedEmails.add(e);
    const k = nameBdayKey(s.firstName, s.lastName, s.birthday);
    if (k && !nameBday.has(k)) nameBday.set(k, s.id);
  }
  const memberPhones = new Set(members.map((m) => phoneKey(m.phone)).filter((x): x is string => !!x));
  const memberEmails = new Set(members.map((m) => emailKey(m.email)).filter((x): x is string => !!x));

  const batchPhones = new Set<string>();
  const batchEmails = new Set<string>();
  const create: SignupDraft[] = [];
  const skipped: { orderId: string; reason: SkipReason }[] = [];
  const sorted = [...orders].sort((a, b) => (a.placedAt < b.placedAt ? -1 : a.placedAt > b.placedAt ? 1 : a.id < b.id ? -1 : 1));

  for (const o of sorted) {
    const skip = (reason: SkipReason) => skipped.push({ orderId: o.id, reason });
    if (legacy.has(legacyIdFor(o.id))) { skip("already_queued_for_order"); continue; }
    const first = cap(o.firstName ?? "");
    if (!first) { skip("no_name"); continue; }
    const p = phoneKey(o.phone);
    const e = emailKey(o.email);
    if (!p && !e) { skip("no_contact"); continue; }
    if ((p && memberPhones.has(p)) || (e && memberEmails.has(e))) { skip("already_member"); continue; }
    if ((p && queuedPhones.has(p)) || (e && queuedEmails.has(e))) { skip("already_in_queue"); continue; }
    if ((p && batchPhones.has(p)) || (e && batchEmails.has(e))) { skip("repeat_in_batch"); continue; }
    const last = cap(o.lastName ?? "");
    const bday = o.birthday && /^\d{4}-\d{2}-\d{2}$/.test(o.birthday.trim()) ? o.birthday.trim() : null;
    const k = nameBdayKey(first, last, bday);
    const possibleDuplicateOf = k ? nameBday.get(k) ?? null : null;
    const ref = o.orderNumber ? `order ${o.orderNumber}` : "an online order";
    create.push({
      orderId: o.id,
      legacyId: legacyIdFor(o.id),
      firstName: first,
      lastName: last,
      email: e,
      phone: o.phone?.trim() || null,
      birthday: bday,
      submittedAt: o.placedAt,
      note: `Auto-added from ${ref}. Not yet approved. No marketing consent given at checkout.${possibleDuplicateOf ? " POSSIBLE DUPLICATE: same name and birthday as another sign-up with different contact info." : ""}`,
      possibleDuplicateOf,
    });
    if (p) batchPhones.add(p);
    if (e) batchEmails.add(e);
    if (k && !nameBday.has(k)) nameBday.set(k, `order:${o.id}`);
  }
  const counts = { create: create.length, already_queued_for_order: 0, already_member: 0, already_in_queue: 0, repeat_in_batch: 0, no_contact: 0, no_name: 0 } as Record<SkipReason | "create", number>;
  for (const s of skipped) counts[s.reason] += 1;
  return { create, skipped, counts };
}

/** One-line summary for the banner after a backfill run. */
export function planSummary(counts: Record<SkipReason | "create", number>): string {
  const parts = [`${counts.create} added for approval`];
  for (const k of Object.keys(SKIP_LABEL) as SkipReason[]) if (counts[k]) parts.push(`${counts[k]} skipped (${SKIP_LABEL[k]})`);
  return parts.join(" · ");
}

export function __runOnlineOrderSignupTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const eq = (name: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) === JSON.stringify(b)) passed += 1;
    else {
      failed += 1;
      console.error(`online-order-signup: ${name} — got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
    }
  };
  eq("phoneKey +1", phoneKey("+1 (360) 555-0100"), "3605550100");
  eq("phoneKey plain", phoneKey("360.555.0100"), "3605550100");
  eq("phoneKey short", phoneKey("123"), null);
  eq("emailKey", emailKey("  Ann@Example.COM "), "ann@example.com");
  eq("emailKey bad", emailKey("nope"), null);
  eq("legacy id", legacyIdFor("abc"), "online-order:abc");
  const O = (id: string, at: string, f: string | null, l: string | null, e: string | null, p: string | null, b: string | null = null): OrderForSignup => ({
    id, orderNumber: `GWY-${id}`, placedAt: at, firstName: f, lastName: l, email: e, phone: p, birthday: b,
  });
  const existing: ExistingSignup[] = [
    { id: "s1", legacyId: null, firstName: "Queued", lastName: "Person", birthday: null, email: "q@x.com", phone: null },
    { id: "s2", legacyId: "online-order:o9", firstName: "Old", lastName: "Order", birthday: null, email: "old@x.com", phone: null },
    { id: "s3", legacyId: null, firstName: "Dana", lastName: "Scully", birthday: "1990-02-23", email: "dana@fbi.gov", phone: null },
  ];
  const members: MemberContact[] = [{ customerId: "c1", email: null, phone: "1-360-555-7777" }];
  const plan = planOnlineOrderSignups(
    [
      O("o2", "2026-01-02T00:00:00Z", "ann", "LEE", "ann@x.com", "(360) 555-1111"), // create (name fixed)
      O("o1", "2026-01-01T00:00:00Z", "Bob", "Ray", null, "360-555-7777"), // member by phone
      O("o3", "2026-01-03T00:00:00Z", "Ann", "Lee", "ANN@x.com", null), // repeat in batch (email)
      O("o4", "2026-01-04T00:00:00Z", "Q", "P", "q@x.com", null), // already in queue
      O("o9", "2026-01-05T00:00:00Z", "Old", "Order", "new@x.com", null), // already queued for this order
      O("o5", "2026-01-06T00:00:00Z", "", "X", "z@x.com", null), // no name
      O("o6", "2026-01-07T00:00:00Z", "Zed", "Q", null, null), // no contact
      O("o7", "2026-01-08T00:00:00Z", "Dana", "Scully", "d2@x.com", null, "1990-02-23"), // possible dup
      O("o8", "2026-01-09T00:00:00Z", "Ann", "Lee", null, "+13605551111"), // repeat in batch (phone)
    ],
    existing,
    members,
  );
  eq("creates", plan.create.map((c) => c.orderId), ["o2", "o7"]);
  eq("name casing", [plan.create[0].firstName, plan.create[0].lastName], ["Ann", "Lee"]);
  eq("legacy on draft", plan.create[0].legacyId, "online-order:o2");
  eq("possible dup", plan.create[1].possibleDuplicateOf, "s3");
  eq("possible dup note", plan.create[1].note.includes("POSSIBLE DUPLICATE"), true);
  eq("first not dup", plan.create[0].possibleDuplicateOf, null);
  const reasons = Object.fromEntries(plan.skipped.map((s) => [s.orderId, s.reason]));
  eq("member skip", reasons.o1, "already_member");
  eq("repeat email", reasons.o3, "repeat_in_batch");
  eq("queue skip", reasons.o4, "already_in_queue");
  eq("legacy skip", reasons.o9, "already_queued_for_order");
  eq("no name", reasons.o5, "no_name");
  eq("no contact", reasons.o6, "no_contact");
  eq("repeat phone", reasons.o8, "repeat_in_batch");
  eq("counts", plan.counts.create, 2);
  eq("counts repeat", plan.counts.repeat_in_batch, 2);
  eq("idempotent rerun", planOnlineOrderSignups(
    [O("o2", "2026-01-02T00:00:00Z", "Ann", "Lee", "ann@x.com", null)],
    [...existing, { id: "n", legacyId: "online-order:o2", firstName: "Ann", lastName: "Lee", birthday: null, email: "ann@x.com", phone: null }],
    members,
  ).create.length, 0);
  eq("summary", planSummary(plan.counts).startsWith("2 added for approval"), true);
  eq("mixed case kept", cap("McDonald"), "McDonald");
  eq("hyphen cap", cap("mary-jane o'neil"), "Mary-Jane O'Neil");
  eq("bad bday ignored", planOnlineOrderSignups([O("b", "2026-01-01T00:00:00Z", "A", "B", "a@b.co", null, "01/02/1990")], [], []).create[0].birthday, null);
  return { passed, failed };
}
