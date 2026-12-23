/**
 * src/lib/loyalty/signups-store.ts
 *
 * Server-side service for the Slice 8 loyalty queue. Database-backed
 * replacement for the JSONL reader. All DB access uses the service-role client
 * (SERVER-ONLY); permission checks live in the admin actions.
 *
 * - createLoyaltySignup(): called by the public signup write path; normalizes
 *   the phone, detects a likely duplicate (email or phone), and inserts the row
 *   (flagging dedupe_of when matched). Idempotent on legacy_id for migration.
 * - listLoyaltySignups(): staff queue with status filter + search.
 * - getLoyaltySignup(): single record.
 * - setLoyaltyStatus() / markEntered() / updateLoyaltyNote(): staff mutations.
 * - exportLoyaltyCsv(): CSV string of the (optionally filtered) queue.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { ilikeContains } from "@/lib/supabase/postgrest-escape";
import type { TableColumn, TableRow, WorkbookSpec } from "@/lib/reports/workbook";
import { isMissingConsentColumnError } from "@/lib/loyalty/loyalty-consent-core";

export type LoyaltyStatus = "new" | "entered" | "duplicate" | "archived";

export type LoyaltyNotifyStatus =
  | "email-not-configured"
  | "email-sent"
  | "email-failed";

export const LOYALTY_STATUS_LABELS: Record<LoyaltyStatus, string> = {
  new: "New",
  entered: "Entered in POS",
  duplicate: "Duplicate",
  archived: "Archived",
};

export type LoyaltySignupRow = {
  id: string;
  legacy_id: string | null;
  status: LoyaltyStatus;
  first_name: string;
  last_name: string;
  birthday: string | null;
  mobile_phone: string | null;
  phone_normalized: string | null;
  email: string | null;
  consent: boolean;
  signature: string | null;
  source: string;
  notification_status: LoyaltyNotifyStatus;
  email_opt_out: boolean;
  unsubscribe_token: string | null;
  unsubscribed_at: string | null;
  dedupe_of: string | null;
  staff_note: string | null;
  entered_by: string | null;
  entered_at: string | null;
  /** R41 S5 (migration 0264): exact consent wording shown at signup. Absent before 0264. */
  consent_text?: string | null;
  /** R41 S5 (migration 0264): SHA-256 hex of consent_text. */
  consent_text_sha256?: string | null;
  submitted_at: string;
  created_at: string;
  updated_at: string;
};

export type CreateLoyaltyInput = {
  legacyId?: string | null;
  firstName: string;
  lastName: string;
  birthday?: string | null;
  mobilePhone?: string | null;
  email?: string | null;
  consent: boolean;
  signature?: string | null;
  source?: string;
  notificationStatus?: LoyaltyNotifyStatus;
  submittedAt?: string | null;
  /** R41 S5: the PUBLISHED consent wording the server resolved at submit time. */
  consentText?: string | null;
  /** R41 S5: SHA-256 hex of consentText (computed server-side). */
  consentTextSha256?: string | null;
};

function normalizePhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  return digits || null;
}

/**
 * Insert a loyalty signup. Detects a likely duplicate by email or normalized
 * phone and stores dedupe_of for the audit trail (but still keeps the row so no
 * data is lost). Returns the created row id, or null when DB is unconfigured.
 */
export async function createLoyaltySignup(
  input: CreateLoyaltyInput,
): Promise<{ id: string; isDuplicate: boolean } | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();

  const email = input.email?.trim().toLowerCase() || null;
  const phoneNormalized = normalizePhone(input.mobilePhone);

  // Idempotent on legacy_id (migration re-runs).
  if (input.legacyId) {
    const { data: existing } = await admin
      .from("loyalty_signups")
      .select("id")
      .eq("legacy_id", input.legacyId)
      .maybeSingle<{ id: string }>();
    if (existing) return { id: existing.id, isDuplicate: false };
  }

  // Dedupe detection: an earlier signup with the same email or phone.
  let dedupeOf: string | null = null;
  if (email || phoneNormalized) {
    const ors: string[] = [];
    if (email) ors.push(`email.eq.${email}`);
    if (phoneNormalized) ors.push(`phone_normalized.eq.${phoneNormalized}`);
    const { data: match } = await admin
      .from("loyalty_signups")
      .select("id")
      .or(ors.join(","))
      .order("submitted_at", { ascending: true })
      .limit(1)
      .maybeSingle<{ id: string }>();
    if (match) dedupeOf = match.id;
  }

  const baseRow = {
    legacy_id: input.legacyId ?? null,
    status: "new",
    first_name: input.firstName,
    last_name: input.lastName,
    birthday: input.birthday ?? null,
    mobile_phone: input.mobilePhone ?? null,
    phone_normalized: phoneNormalized,
    email,
    consent: input.consent,
    signature: input.signature ?? null,
    source: input.source ?? "greenway-website",
    notification_status: input.notificationStatus ?? "email-not-configured",
    dedupe_of: dedupeOf,
    submitted_at: input.submittedAt ?? new Date().toISOString(),
  };
  // R41 S5: record the consent wording when we have it. Migration 0264 adds
  // the two columns; the owner applies it by hand, so until then the insert
  // is retried WITHOUT them (never lose a signup).
  const withConsent = input.consentText
    ? {
        ...baseRow,
        consent_text: input.consentText,
        consent_text_sha256: input.consentTextSha256 ?? null,
      }
    : baseRow;

  let { data, error } = await admin
    .from("loyalty_signups")
    .insert(withConsent)
    .select("id")
    .single<{ id: string }>();

  if (error && withConsent !== baseRow && isMissingConsentColumnError(error)) {
    ({ data, error } = await admin
      .from("loyalty_signups")
      .insert(baseRow)
      .select("id")
      .single<{ id: string }>());
  }

  if (error || !data) return null;
  return { id: data.id, isDuplicate: Boolean(dedupeOf) };
}

/**
 * R41 S5: has migration 0264 been applied? A zero-row select of the new
 * columns errors when they don't exist. Returns null when the DB isn't
 * configured or the answer is unknown for another reason (never guessed).
 */
export async function consentColumnsApplied(): Promise<boolean | null> {
  if (!isSupabaseServiceConfigured) return null;
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("loyalty_signups")
      .select("consent_text, consent_text_sha256")
      .limit(0);
    if (!error) return true;
    return isMissingConsentColumnError(error) ? false : null;
  } catch {
    return null;
  }
}

export type ListLoyaltyFilter = {
  status?: LoyaltyStatus | "all";
  /** D-LIST-2 S4: exact `source` (e.g. "online-order"); omitted = every source. */
  source?: string;
  search?: string;
  limit?: number;
};

export async function listLoyaltySignups(
  filter: ListLoyaltyFilter = {},
): Promise<LoyaltySignupRow[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();

  let query = admin.from("loyalty_signups").select("*");

  if (filter.status && filter.status !== "all") {
    query = query.eq("status", filter.status);
  }
  if (filter.source) query = query.eq("source", filter.source);

  // GW-021: escape LIKE wildcards + .or() grammar so the term matches literally.
  const like = filter.search ? ilikeContains(filter.search) : null;
  if (like) {
    query = query.or(
      [
        `first_name.ilike.${like}`,
        `last_name.ilike.${like}`,
        `email.ilike.${like}`,
        `mobile_phone.ilike.${like}`,
        `phone_normalized.ilike.${like}`,
      ].join(","),
    );
  }

  query = query.order("submitted_at", { ascending: false }).limit(filter.limit ?? 500);
  const { data } = await query;
  return (data as LoyaltySignupRow[]) ?? [];
}

/**
 * Per-status queue counts via exact server-side head counts (one cheap indexed
 * count per status \u2014 loyalty_signups_status_idx). The previous
 * `select("status")` fetch silently truncated at PostgREST's `db.max_rows` cap
 * (default 1000), which would under-report the queue stat cards and the
 * dashboard "Loyalty signups" tile once the store passed 1000 lifetime signups.
 */
export async function getLoyaltyStatusCounts(): Promise<Record<LoyaltyStatus, number>> {
  const empty: Record<LoyaltyStatus, number> = {
    new: 0,
    entered: 0,
    duplicate: 0,
    archived: 0,
  };
  if (!isSupabaseServiceConfigured) return empty;
  const admin = createSupabaseAdminClient();
  const statuses = Object.keys(empty) as LoyaltyStatus[];
  const counts = await Promise.all(
    statuses.map(async (status) => {
      const { count } = await admin
        .from("loyalty_signups")
        .select("id", { count: "exact", head: true })
        .eq("status", status);
      return count ?? 0;
    }),
  );
  statuses.forEach((status, i) => {
    empty[status] = counts[i];
  });
  return empty;
}

export async function getLoyaltySignup(id: string): Promise<LoyaltySignupRow | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("loyalty_signups")
    .select("*")
    .eq("id", id)
    .maybeSingle<LoyaltySignupRow>();
  return data ?? null;
}

export type LoyaltyMutationActor = { actorId?: string | null };

export async function setLoyaltyStatus(
  id: string,
  status: LoyaltyStatus,
  actor: LoyaltyMutationActor = {},
): Promise<boolean> {
  if (!isSupabaseServiceConfigured) return false;
  const admin = createSupabaseAdminClient();
  const patch: Record<string, unknown> = { status };
  if (status === "entered") {
    patch.entered_by = actor.actorId ?? null;
    patch.entered_at = new Date().toISOString();
  }
  const { error } = await admin.from("loyalty_signups").update(patch).eq("id", id);
  return !error;
}

export async function updateLoyaltyNote(id: string, note: string): Promise<boolean> {
  if (!isSupabaseServiceConfigured) return false;
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("loyalty_signups")
    .update({ staff_note: note })
    .eq("id", id);
  return !error;
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

function csvCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function exportLoyaltyCsv(filter: ListLoyaltyFilter = {}): Promise<string> {
  const rows = await listLoyaltySignups({ ...filter, limit: 10000 });
  const header = [
    "submitted_at",
    "status",
    "first_name",
    "last_name",
    "email",
    "mobile_phone",
    "birthday",
    "consent",
    "signature",
    "source",
    "notification_status",
    "is_duplicate",
    "entered_at",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.submitted_at,
        r.status,
        r.first_name,
        r.last_name,
        r.email ?? "",
        r.mobile_phone ?? "",
        r.birthday ?? "",
        r.consent ? "yes" : "no",
        r.signature ?? "",
        r.source,
        r.notification_status,
        r.dedupe_of ? "yes" : "no",
        r.entered_at ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}

/**
 * Build a {@link WorkbookSpec} for the (optionally filtered) loyalty queue so the
 * export route can render it as either a clean CSV or a styled .xlsx via the
 * shared workbook helper. No money columns here — it's a member roster.
 */
export async function exportLoyaltyWorkbook(filter: ListLoyaltyFilter = {}): Promise<WorkbookSpec> {
  const rows = await listLoyaltySignups({ ...filter, limit: 10000 });
  const columns: TableColumn[] = [
    { key: "submitted_at", header: "Submitted", type: "text" },
    { key: "status", header: "Status", type: "text" },
    { key: "first_name", header: "First name", type: "text" },
    { key: "last_name", header: "Last name", type: "text" },
    { key: "email", header: "Email", type: "text" },
    { key: "mobile_phone", header: "Mobile phone", type: "text" },
    { key: "birthday", header: "Birthday", type: "text" },
    { key: "consent", header: "Consent", type: "text" },
    { key: "source", header: "Source", type: "text" },
    { key: "notification_status", header: "Notification", type: "text" },
    { key: "is_duplicate", header: "Duplicate", type: "text" },
    { key: "entered_at", header: "Entered", type: "text" },
  ];
  const tableRows: TableRow[] = rows.map((r) => ({
    submitted_at: r.submitted_at,
    status: r.status,
    first_name: r.first_name,
    last_name: r.last_name,
    email: r.email ?? "",
    mobile_phone: r.mobile_phone ?? "",
    birthday: r.birthday ?? "",
    consent: r.consent ? "yes" : "no",
    source: r.source,
    notification_status: r.notification_status,
    is_duplicate: r.dedupe_of ? "yes" : "no",
    entered_at: r.entered_at ?? "",
  }));
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `greenway-loyalty-${stamp}`,
    title: "Greenway — Loyalty signups",
    sheets: [{ name: "Loyalty signups", columns, rows: tableRows }],
  };
}

// ---------------------------------------------------------------------------
// Email unsubscribe (Slice B — CAN-SPAM compliance, migration 0017)
// ---------------------------------------------------------------------------

export type UnsubscribeResult =
  | { ok: true; alreadyOff: boolean; firstName: string | null }
  | { ok: false; reason: "not-configured" | "not-found" };

/**
 * Mark a loyalty member as opted-out of marketing email, identified ONLY by
 * their secret unsubscribe token (no login). Idempotent: re-clicking the link
 * is fine. Returns the first name for a friendly confirmation page.
 */
export async function unsubscribeByToken(token: string): Promise<UnsubscribeResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, reason: "not-configured" };
  const clean = String(token ?? "").trim();
  if (!clean) return { ok: false, reason: "not-found" };

  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("loyalty_signups")
    .select("id, first_name, email_opt_out")
    .eq("unsubscribe_token", clean)
    .maybeSingle();

  const member = row as { id: string; first_name: string | null; email_opt_out: boolean } | null;
  if (!member) return { ok: false, reason: "not-found" };

  if (member.email_opt_out) {
    return { ok: true, alreadyOff: true, firstName: member.first_name };
  }

  await admin
    .from("loyalty_signups")
    .update({ email_opt_out: true, unsubscribed_at: new Date().toISOString() })
    .eq("id", member.id);

  return { ok: true, alreadyOff: false, firstName: member.first_name };
}
