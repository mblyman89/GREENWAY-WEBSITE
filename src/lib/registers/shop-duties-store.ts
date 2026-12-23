import "server-only";

/**
 * src/lib/registers/shop-duties-store.ts   (D-LIST-2 S5)
 *
 * Reads and writes for the My Day shop duties (migration 0389), the supply
 * reports, the text-reminder settings and the reminder run itself. The rules
 * live in shop-duties-core.ts; this file only talks to the database and the
 * text provider. Reads report failure instead of pretending (rule 135); the
 * reminder run never throws.
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";
import { isSmsConfigured, sendStaffSms } from "@/lib/notifications/sms";
import { publicSiteOrigin } from "@/lib/site/site-domain-core";
import { pacificParts, pacificToday } from "@/lib/reports/timezone";
import { onTheClock } from "@/lib/staffing/store";
import {
  NAG_SETTING_KEY,
  buildDutyBoard,
  parseNagSettings,
  periodKeyFor,
  planNag,
  supplyKey,
  type Cadence,
  type Completion,
  type Duty,
  type DutyBoard,
  type DutyDraft,
  type NagSettings,
  type SupplyDraft,
  type SupplyStatus,
  type SupplyUrgency,
} from "@/lib/registers/shop-duties-core";

export const SHOP_DUTIES_MIGRATION_PENDING =
  "The shop duties tables are not in the database yet. Apply supabase/migrations/0389_shop_duties.sql in the Supabase SQL editor, then reload.";

type Pg = { code?: string; message: string } | null;
export type Read<T> = { ok: true; data: T } | { ok: false; missingSchema: boolean; error: string };
export type Write<T = null> = { ok: true; data: T } | { ok: false; message: string };

export function isMissingShopSchema(err: Pg | undefined): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "42703" || err.code === "PGRST204" || err.code === "PGRST205") return true;
  return /relation .* does not exist|Could not find the table|column .* does not exist/i.test(err.message ?? "");
}

function readFail<T>(e: Pg): Read<T> {
  return { ok: false, missingSchema: isMissingShopSchema(e), error: e?.message ?? "read failed" };
}
function writeFail(e: Pg): { ok: false; message: string } {
  return { ok: false, message: isMissingShopSchema(e) ? SHOP_DUTIES_MIGRATION_PENDING : e?.message ?? "The database refused the write. Nothing was saved." };
}

const DUTY_COLS = "id, duty_key, category, title, detail, cadence, weekday, month_day, assignee, href, nag, sort_order, active";
const COMP_COLS = "id, duty_id, period_key, completed_at, completed_by, completed_by_name, note";
const SUPPLY_COLS =
  "id, item, quantity, urgency, note, status, times_reported, reported_at, reported_by_name, last_reported_at, resolved_at, resolved_by_name, resolution_note";

type DbDuty = {
  id: string; duty_key: string | null; category: Duty["category"]; title: string; detail: string | null; cadence: Cadence;
  weekday: number | null; month_day: number | null; assignee: Duty["assignee"]; href: string | null; nag: boolean; sort_order: number; active: boolean;
};
type DbComp = { id: string; duty_id: string; period_key: string; completed_at: string; completed_by: string | null; completed_by_name: string; note: string | null };

const toDuty = (d: DbDuty): Duty => ({
  id: d.id, dutyKey: d.duty_key, category: d.category, title: d.title, detail: d.detail, cadence: d.cadence,
  weekday: d.weekday, monthDay: d.month_day, assignee: d.assignee, href: d.href, nag: d.nag, sortOrder: d.sort_order, active: d.active,
});
const toComp = (d: DbComp): Completion => ({
  id: d.id, dutyId: d.duty_id, periodKey: d.period_key, completedAt: d.completed_at, completedBy: d.completed_by,
  completedByName: d.completed_by_name, note: d.note,
});

export type SupplyRequest = {
  id: string; item: string; quantity: string | null; urgency: SupplyUrgency; note: string | null; status: SupplyStatus;
  timesReported: number; reportedAt: string; reportedByName: string; lastReportedAt: string;
  resolvedAt: string | null; resolvedByName: string | null; resolutionNote: string | null;
};
type DbSupply = {
  id: string; item: string; quantity: string | null; urgency: SupplyUrgency; note: string | null; status: SupplyStatus;
  times_reported: number; reported_at: string; reported_by_name: string; last_reported_at: string;
  resolved_at: string | null; resolved_by_name: string | null; resolution_note: string | null;
};
const toSupply = (d: DbSupply): SupplyRequest => ({
  id: d.id, item: d.item, quantity: d.quantity, urgency: d.urgency, note: d.note, status: d.status, timesReported: d.times_reported,
  reportedAt: d.reported_at, reportedByName: d.reported_by_name, lastReportedAt: d.last_reported_at,
  resolvedAt: d.resolved_at, resolvedByName: d.resolved_by_name, resolutionNote: d.resolution_note,
});

// ── Reads ────────────────────────────────────────────────────────────────

export async function listDuties(): Promise<Read<Duty[]>> {
  if (!isSupabaseServiceConfigured) return { ok: false, missingSchema: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  let first: Pg = null;
  const read = await pagedAllChecked<DbDuty>(async (a, b) => {
    const { data, error } = await admin.from("shop_duties").select(DUTY_COLS).order("category").order("sort_order").order("id").range(a, b);
    if (error) {
      first ??= error;
      return { rows: [], ok: false };
    }
    return { rows: (data as DbDuty[] | null) ?? [], ok: true };
  });
  if (first) return readFail(first);
  if (!read.verdict.complete) return { ok: false, missingSchema: false, error: read.verdict.message };
  return { ok: true, data: read.rows.map(toDuty) };
}

export async function getDuty(id: string): Promise<Read<Duty | null>> {
  if (!isSupabaseServiceConfigured) return { ok: false, missingSchema: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("shop_duties").select(DUTY_COLS).eq("id", id).maybeSingle();
  if (error) return readFail(error);
  return { ok: true, data: data ? toDuty(data as unknown as DbDuty) : null };
}

/** Live check-offs for every period that covers `day` (the day, its Monday, its 1st). */
export async function listLiveCompletions(day: string): Promise<Read<Completion[]>> {
  if (!isSupabaseServiceConfigured) return { ok: false, missingSchema: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const keys = [...new Set((["daily", "weekly", "monthly"] as const).map((c) => periodKeyFor(c, day)))];
  let first: Pg = null;
  const read = await pagedAllChecked<DbComp>(async (a, b) => {
    const { data, error } = await admin
      .from("shop_duty_completions")
      .select(COMP_COLS)
      .in("period_key", keys)
      .is("undone_at", null)
      .order("completed_at")
      .order("id")
      .range(a, b);
    if (error) {
      first ??= error;
      return { rows: [], ok: false };
    }
    return { rows: (data as DbComp[] | null) ?? [], ok: true };
  });
  if (first) return readFail(first);
  if (!read.verdict.complete) return { ok: false, missingSchema: false, error: read.verdict.message };
  return { ok: true, data: read.rows.map(toComp) };
}

export async function dutyBoardFor(day: string = pacificToday()): Promise<Read<{ board: DutyBoard; duties: Duty[] }>> {
  const [d, c] = await Promise.all([listDuties(), listLiveCompletions(day)]);
  if (!d.ok) return d;
  if (!c.ok) return c;
  return { ok: true, data: { board: buildDutyBoard(d.data, c.data, day), duties: d.data } };
}

/** Recent check-offs (history tab), newest first, including undone ones. */
export type HistoryRow = Completion & { dutyTitle: string; undoneAt: string | null; undoneByName: string | null };
export async function listRecentHistory(days = 14): Promise<Read<HistoryRow[]>> {
  if (!isSupabaseServiceConfigured) return { ok: false, missingSchema: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await admin
    .from("shop_duty_completions")
    .select(`${COMP_COLS}, duty_title, undone_at, undone_by_name`)
    .gte("completed_at", since)
    .order("completed_at", { ascending: false })
    .order("id")
    .range(0, 299);
  if (error) return readFail(error);
  type Row = DbComp & { duty_title: string; undone_at: string | null; undone_by_name: string | null };
  return {
    ok: true,
    data: ((data as Row[] | null) ?? []).map((r) => ({ ...toComp(r), dutyTitle: r.duty_title, undoneAt: r.undone_at, undoneByName: r.undone_by_name })),
  };
}

export async function listSupplyRequests(): Promise<Read<SupplyRequest[]>> {
  if (!isSupabaseServiceConfigured) return { ok: false, missingSchema: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await admin
    .from("shop_supply_requests")
    .select(SUPPLY_COLS)
    .or(`status.in.(open,ordered),last_reported_at.gte.${since}`)
    .order("last_reported_at", { ascending: false })
    .order("id")
    .range(0, 199);
  if (error) return readFail(error);
  return { ok: true, data: ((data as DbSupply[] | null) ?? []).map(toSupply) };
}

// ── Writes ───────────────────────────────────────────────────────────────

export async function insertCompletion(input: { duty: Duty; periodKey: string; by: string; byName: string; note: string | null }): Promise<Write<{ id: string }>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("shop_duty_completions")
    .insert({
      duty_id: input.duty.id,
      period_key: input.periodKey,
      duty_title: input.duty.title,
      completed_by: input.by,
      completed_by_name: input.byName,
      note: input.note,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, message: "Someone already checked that duty off for this period. Nothing was saved." };
    return writeFail(error);
  }
  return { ok: true, data: { id: (data as { id: string }).id } };
}

export async function getCompletion(id: string): Promise<Read<(Completion & { dutyTitle: string }) | null>> {
  if (!isSupabaseServiceConfigured) return { ok: false, missingSchema: false, error: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("shop_duty_completions").select(`${COMP_COLS}, duty_title`).eq("id", id).is("undone_at", null).maybeSingle();
  if (error) return readFail(error);
  const r = data as (DbComp & { duty_title: string }) | null;
  return { ok: true, data: r ? { ...toComp(r), dutyTitle: r.duty_title } : null };
}

/** Soft undo, compare-and-set on undone_at so two clicks undo once. */
export async function undoCompletion(id: string, by: string, byName: string): Promise<Write> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("shop_duty_completions")
    .update({ undone_at: new Date().toISOString(), undone_by: by, undone_by_name: byName })
    .eq("id", id)
    .is("undone_at", null)
    .select("id");
  if (error) return writeFail(error);
  if (!data || (data as unknown[]).length !== 1) return { ok: false, message: "That check-off was already undone. Nothing was changed." };
  return { ok: true, data: null };
}

function dutyRow(d: DutyDraft) {
  return {
    category: d.category, title: d.title, detail: d.detail, cadence: d.cadence, weekday: d.weekday, month_day: d.monthDay,
    assignee: d.assignee, href: d.href, nag: d.nag, sort_order: d.sortOrder, active: d.active,
  };
}

export async function insertDuty(d: DutyDraft, by: string): Promise<Write<{ id: string }>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("shop_duties").insert({ ...dutyRow(d), created_by: by }).select("id").single();
  if (error) return writeFail(error);
  return { ok: true, data: { id: (data as { id: string }).id } };
}

export async function updateDuty(id: string, d: DutyDraft, by: string): Promise<Write> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("shop_duties")
    .update({ ...dutyRow(d), updated_at: new Date().toISOString(), updated_by: by })
    .eq("id", id)
    .select("id");
  if (error) return writeFail(error);
  if (!data || (data as unknown[]).length !== 1) return { ok: false, message: "That duty was not found. Nothing was saved." };
  return { ok: true, data: null };
}

/**
 * Report a supply need. An OPEN (or ordered) request for the same item is
 * bumped instead of duplicated: count +1, the more urgent level kept, the
 * newest amount and note. The partial UNIQUE index settles a race.
 */
export async function reportSupply(d: SupplyDraft, by: string, byName: string): Promise<Write<{ id: string; merged: boolean }>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const key = supplyKey(d.item);
  const rank: Record<SupplyUrgency, number> = { low: 0, soon: 1, out: 2 };
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: found, error: fe } = await admin
      .from("shop_supply_requests")
      .select("id, urgency, times_reported")
      .eq("item_key", key)
      .in("status", ["open", "ordered"])
      .maybeSingle();
    if (fe) return writeFail(fe);
    const f = found as { id: string; urgency: SupplyUrgency; times_reported: number } | null;
    if (f) {
      const { error } = await admin
        .from("shop_supply_requests")
        .update({
          times_reported: f.times_reported + 1,
          urgency: rank[d.urgency] > rank[f.urgency] ? d.urgency : f.urgency,
          quantity: d.quantity ?? undefined,
          note: d.note ?? undefined,
          last_reported_at: new Date().toISOString(),
        })
        .eq("id", f.id)
        .eq("times_reported", f.times_reported);
      if (error) return writeFail(error);
      return { ok: true, data: { id: f.id, merged: true } };
    }
    const { data, error } = await admin
      .from("shop_supply_requests")
      .insert({ item: d.item, item_key: key, quantity: d.quantity, urgency: d.urgency, note: d.note, reported_by: by, reported_by_name: byName })
      .select("id")
      .single();
    if (!error) return { ok: true, data: { id: (data as { id: string }).id, merged: false } };
    if (error.code !== "23505") return writeFail(error);
    // Someone reported the same item a moment ago: loop once and merge into theirs.
  }
  return { ok: false, message: "That item was being reported by someone else at the same moment. Try again." };
}

export async function setSupplyStatus(id: string, status: SupplyStatus, by: string, byName: string, note: string | null): Promise<Write> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const closing = status === "received" || status === "dismissed";
  const patch: Record<string, unknown> = { status };
  if (closing) Object.assign(patch, { resolved_at: new Date().toISOString(), resolved_by: by, resolved_by_name: byName, resolution_note: note });
  const { data, error } = await admin.from("shop_supply_requests").update(patch).eq("id", id).in("status", ["open", "ordered"]).select("id");
  if (error) return writeFail(error);
  if (!data || (data as unknown[]).length !== 1) return { ok: false, message: "That request is already closed. Nothing was changed." };
  return { ok: true, data: null };
}

// ── Text reminders ───────────────────────────────────────────────────────

export async function getNagSettings(): Promise<NagSettings> {
  if (!isSupabaseServiceConfigured) return parseNagSettings(null);
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("site_settings").select("value_json").eq("key", NAG_SETTING_KEY).maybeSingle();
    if (error) return parseNagSettings(null);
    return parseNagSettings((data as { value_json: unknown } | null)?.value_json ?? null);
  } catch {
    return parseNagSettings(null);
  }
}

export async function saveNagSettings(s: NagSettings, byId: string | null): Promise<Write> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase is not configured." };
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("site_settings")
      .upsert({ key: NAG_SETTING_KEY, label: "My Day shop duties: text the on-shift staff (D-LIST-2 S5)", value_json: s, updated_by: byId }, { onConflict: "key" });
    if (error) return { ok: false, message: error.message };
    return { ok: true, data: null };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Save failed." };
  }
}

/** Who is clocked in right now, with their mobile number (null when none on file). */
export async function onShiftPhones(): Promise<{ name: string; phone: string | null }[]> {
  if (!isSupabaseServiceConfigured) return [];
  try {
    const on = await onTheClock();
    if (on.length === 0) return [];
    const admin = createSupabaseAdminClient();
    const ids = [...new Set(on.map((x) => x.employee.id))];
    const { data } = await admin.from("employees").select("id, phone_mobile").in("id", ids);
    const phone = new Map(((data as { id: string; phone_mobile: string | null }[] | null) ?? []).map((r) => [r.id, r.phone_mobile]));
    const seen = new Set<string>();
    return on
      .filter((x) => (seen.has(x.employee.id) ? false : (seen.add(x.employee.id), true)))
      .map((x) => ({ name: x.employee.full_name, phone: phone.get(x.employee.id) ?? null }));
  } catch {
    return [];
  }
}

export type NagOutcome = { sent: number; failed: number; why: string; recipients: number };

/** The cron tick (and the owner's "send a test now"). Never throws. */
export async function runShopDutyNag(opts: { force?: boolean; now?: Date } = {}): Promise<NagOutcome> {
  try {
    const now = opts.now ?? new Date();
    const p = pacificParts(now);
    const day = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    const settings = await getNagSettings();
    if (!opts.force && !settings.enabled) return { sent: 0, failed: 0, why: "Text reminders are switched off.", recipients: 0 };
    const b = await dutyBoardFor(day);
    if (!b.ok) return { sent: 0, failed: 0, why: b.missingSchema ? SHOP_DUTIES_MIGRATION_PENDING : `Could not read the duties: ${b.error}`, recipients: 0 };
    const people = await onShiftPhones();
    const plan = planNag({
      settings, smsReady: isSmsConfigured(), day, hour: p.hour, minute: p.minute, board: b.data.board,
      phones: people.map((x) => x.phone), origin: publicSiteOrigin(process.env), force: opts.force,
    });
    if (!plan.send) return { sent: 0, failed: 0, why: plan.why, recipients: 0 };
    if (!opts.force) {
      // Rule 12: claim the slot first, so a doubled tick never texts twice.
      const admin = createSupabaseAdminClient();
      const { error } = await admin.from("compliance_reminder_log").insert({
        dedupe_key: plan.key, stage: "shop_duty_nag", week_key: null, channel: "email",
        subject: `${plan.items} shop duties open`, recipients: `text: ${plan.to.length} phone(s)`,
      });
      if (error) return { sent: 0, failed: 0, why: error.code === "23505" ? "Already texted in this time slot." : `Could not claim the send: ${error.message}`, recipients: 0 };
    }
    const r = await sendStaffSms(plan.to, plan.body);
    return { sent: r.sent, failed: r.failed.length, why: `${plan.items} open dut${plan.items === 1 ? "y" : "ies"} texted.`, recipients: plan.to.length };
  } catch (e) {
    return { sent: 0, failed: 0, why: e instanceof Error ? e.message : "reminder run failed", recipients: 0 };
  }
}
