/**
 * src/lib/payroll/rate-notice-store.ts   (BA-13)
 *
 * Reads and saves payroll_rate_notices (0390), and hands every screen and pay
 * run the ONE registry: the built-in rates plus the notices Michael typed in.
 *
 * Two different failures, kept apart. Migration not applied yet means no notice
 * can exist, so the built-in rates are the whole truth and `note` says what to
 * do. Any other read failure means a notice MIGHT exist and we could not see
 * it, so the caller must stop: never compute on rates we failed to read.
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import type { PayrollRateRegistry } from "@/lib/payroll/payroll-rate-registry-core";
import { registryWithNotices, type NoticeAgency, type RateNotice } from "@/lib/payroll/rate-notice-core";

export type SavedNotice = RateNotice & { enteredAt: string };

const codeOf = (e: { code?: string } | null) => e?.code ?? "";
const isMissingTable = (e: { code?: string } | null) => codeOf(e) === "42P01" || codeOf(e) === "PGRST205";

export const RATE_NOTICES_MIGRATION_MISSING =
  "The table that keeps the rate notices is not in the database yet. Apply migration 0390_payroll_rate_notices.sql, then come back.";

export type NoticesLoad =
  | { ok: true; notices: SavedNotice[]; migrationApplied: boolean }
  | { ok: false; message: string };

/** Every revision, newest year first. A handful of rows a year. */
export async function loadRateNotices(): Promise<NoticesLoad> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not configured on this server." };
  const { data, error } = await createSupabaseAdminClient()
    .from("payroll_rate_notices")
    .select("agency, rate_year, revision, total_rate, part_a, part_b, notice_date, correction_reason, entered_at")
    .order("rate_year", { ascending: false })
    .order("agency", { ascending: true })
    .order("revision", { ascending: false })
    .limit(500);
  if (error) {
    if (isMissingTable(error)) return { ok: true, notices: [], migrationApplied: false };
    return { ok: false, message: `The payroll rate notices could not be read: ${error.message.slice(0, 240)}` };
  }
  return {
    ok: true,
    migrationApplied: true,
    notices: (data ?? []).map((r) => ({
      agency: r.agency as NoticeAgency,
      rateYear: r.rate_year as number,
      revision: r.revision as number,
      totalRate: r.total_rate as number,
      partA: r.part_a as number,
      partB: r.part_b as number,
      noticeDate: r.notice_date as string,
      correctionReason: r.correction_reason as string | null,
      enteredAt: r.entered_at as string,
    })),
  };
}

export type RegistryLoad =
  | { ok: true; registry: PayrollRateRegistry; notices: SavedNotice[]; note: string | null }
  | { ok: false; message: string };

/** The registry every pay run, return and illustration reads. */
export async function loadRateRegistry(): Promise<RegistryLoad> {
  const loaded = await loadRateNotices();
  if (!loaded.ok) return loaded;
  return {
    ok: true,
    registry: registryWithNotices(loaded.notices),
    notices: loaded.notices,
    note: loaded.migrationApplied ? null : RATE_NOTICES_MIGRATION_MISSING,
  };
}

/** Insert only: a correction is a new revision, and the old one stays readable. */
export async function saveRateNotice(n: RateNotice, actorId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not configured on this server." };
  const { error } = await createSupabaseAdminClient().from("payroll_rate_notices").insert({
    agency: n.agency,
    rate_year: n.rateYear,
    revision: n.revision,
    total_rate: n.totalRate,
    part_a: n.partA,
    part_b: n.partB,
    notice_date: n.noticeDate,
    correction_reason: n.correctionReason,
    entered_by: actorId,
  });
  if (!error) return { ok: true };
  if (isMissingTable(error)) return { ok: false, message: RATE_NOTICES_MIGRATION_MISSING };
  if (codeOf(error) === "23505") return { ok: false, message: "This notice was just saved from another tab. Reload the page to see it before changing anything." };
  return { ok: false, message: `The notice was not saved: ${error.message.slice(0, 240)}` };
}
