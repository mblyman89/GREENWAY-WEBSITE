/**
 * src/lib/payroll/form-940-facts-store.ts   (GW-152)
 *
 * Form 940 with everything the books know already filled in: what ESD was paid and
 * when, the state rate from the notice, the deposits, and the two typed facts (0408).
 * A failed read stops the form. It is never shown as "not recorded yet".
 */
import "server-only";

import { form941DueDates } from "@/lib/payroll/form-941-core";
import { creditListSettledOn, splitStatePayments, totalDeposits, type Form940Facts } from "@/lib/payroll/form-940-facts-core";
import { loadForm940, type Form940Loaded, type Form940StoreFailure } from "@/lib/payroll/form-940-store";
import { futaForYear } from "@/lib/payroll/payroll-payment-store";
import { splitInForce } from "@/lib/payroll/rate-notice-core";
import { loadRateRegistry } from "@/lib/payroll/rate-notice-store";
import { pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

const MISSING = "The table that keeps these answers is not in the database yet. Apply migration 0408_form_940_facts.sql, then come back.";
const isMissing = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205";

export async function loadForm940Facts(year: number): Promise<{ ok: true; facts: Form940Facts | null; note: string | null } | { ok: false; message: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not configured on this server." };
  const { data, error } = await createSupabaseAdminClient().from("form_940_facts").select("credit_reduction_milli_pct, other_deposits_cents").eq("tax_year", year).maybeSingle();
  if (error) return isMissing(error) ? { ok: true, facts: null, note: MISSING } : { ok: false, message: `The saved Form 940 answers could not be read: ${error.message.slice(0, 240)}` };
  return { ok: true, note: null, facts: data ? { creditReductionMilliPct: Number(data.credit_reduction_milli_pct), otherDepositsCents: Number(data.other_deposits_cents) } : null };
}

export async function saveForm940Facts(year: number, facts: Form940Facts, actorId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not configured on this server." };
  const { error } = await createSupabaseAdminClient().from("form_940_facts").upsert(
    { tax_year: year, credit_reduction_milli_pct: facts.creditReductionMilliPct, other_deposits_cents: facts.otherDepositsCents, updated_by: actorId, updated_at: new Date().toISOString() },
    { onConflict: "tax_year" },
  );
  if (!error) return { ok: true };
  return { ok: false, message: isMissing(error) ? MISSING : `The answers were not saved: ${error.message.slice(0, 240)}` };
}

export type Form940Filled = Form940Loaded & {
  readonly facts: Form940Facts | null;
  readonly factsNote: string | null;
  /** The year has ended, so what is not paid can be counted. */
  readonly yearOver: boolean;
  readonly canTypeFacts: boolean;
};

export async function loadForm940Filled(year: number, today: string = pacificToday()): Promise<Form940Filled | Form940StoreFailure> {
  const stop = (message: string): Form940StoreFailure => ({ ok: false, code: "READ_FAILED", message });
  const [futa, rates, saved] = await Promise.all([futaForYear(year), loadRateRegistry(), loadForm940Facts(year)]);
  // Without a database there is one plain message, and loadForm940 owns it.
  if (isSupabaseServiceConfigured) {
    if (futa.error) return stop(futa.error);
    if (!rates.ok) return stop(rates.message);
    if (!saved.ok) return stop(saved.message);
  }
  const facts = saved.ok ? saved.facts : null;
  const rate = rates.ok ? splitInForce(rates.registry, "esd", year) : null;
  const yearOver = today > `${year}-12-31`;
  const loaded = await loadForm940(year, {
    depositedCents: totalDeposits(futa.depositedCents, facts),
    quarterly: futa.quarterly,
    creditReductionMilliPct: facts?.creditReductionMilliPct ?? null,
    statePayments: {
      ...(yearOver && rate ? splitStatePayments(futa.esd, form941DueDates({ year, quarter: 4 }).ordinary, rate) : { paidOnTimeCents: null, paidLateCents: null, notPaidCents: null }),
      experienceRateBps: rate ? rate.partA / 10 : null,
    },
  });
  if (!loaded.ok) return loaded;
  return { ...loaded, facts, factsNote: saved.ok ? saved.note : null, yearOver, canTypeFacts: year >= 2027 && today >= creditListSettledOn(year) };
}
