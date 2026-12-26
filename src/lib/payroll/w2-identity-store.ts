/**
 * src/lib/payroll/w2-identity-store.ts   (GW-149, GW-150)
 *
 * Reads and saves W-2 names, which owner an employee is, and an owner's health
 * premium. Migration 0203 made the columns; until now no screen filled them.
 * The service role skips the database gates, so callers check access first.
 */
import "server-only";

import { TWO_PERCENT_MILLI, type W2Name } from "@/lib/payroll/w2-identity-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { requiredBigint } from "@/lib/supabase/pg-bigint";

export type W2Person = {
  readonly id: string;
  readonly displayName: string;
  readonly first: string | null;
  readonly last: string | null;
  readonly suffix: string | null;
  readonly shareholderId: string | null;
};
export type W2Owner = { readonly id: string; readonly name: string; readonly ownershipMilliPct: number };
export type W2Premium = { readonly employeeId: string; readonly taxYear: number; readonly cents: number; readonly source: string };
export type W2Board = { readonly people: readonly W2Person[]; readonly owners: readonly W2Owner[]; readonly premiums: readonly W2Premium[] };

type Result<T> = { ok: true; value: T } | { ok: false; message: string };
const OFF = "The database is not connected here, so nothing was read or saved.";

export async function loadW2Board(): Promise<Result<W2Board>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: OFF };
  const admin = createSupabaseAdminClient();
  const [people, owners, premiums] = await Promise.all([
    admin
      .from("employees")
      .select("id, full_name, w2_first_name_and_initial, w2_last_name, w2_name_suffix, gl_shareholder_id")
      .neq("employment_status", "terminated")
      .order("full_name", { ascending: true }),
    admin.from("gl_shareholders").select("id, name, ownership_milli_pct").eq("active", true).order("ownership_milli_pct", { ascending: false }),
    admin.from("employee_scorp_health_premiums").select("employee_id, tax_year, premium_cents, source_note").order("tax_year", { ascending: false }),
  ]);
  const bad = people.error ?? owners.error ?? premiums.error;
  if (bad) return { ok: false, message: `The W-2 names could not be read: ${bad.message}. Nothing was changed.` };
  type P = { id: string; full_name: string; w2_first_name_and_initial: string | null; w2_last_name: string | null; w2_name_suffix: string | null; gl_shareholder_id: string | null };
  type S = { id: string; name: string; ownership_milli_pct: number };
  type R = { employee_id: string; tax_year: number; premium_cents: number | string; source_note: string };
  return {
    ok: true,
    value: {
      people: ((people.data ?? []) as P[]).map((p) => ({
        id: p.id,
        displayName: p.full_name,
        first: p.w2_first_name_and_initial,
        last: p.w2_last_name,
        suffix: p.w2_name_suffix,
        shareholderId: p.gl_shareholder_id,
      })),
      owners: ((owners.data ?? []) as S[])
        .filter((s) => s.ownership_milli_pct > TWO_PERCENT_MILLI)
        .map((s) => ({ id: s.id, name: s.name, ownershipMilliPct: s.ownership_milli_pct })),
      premiums: ((premiums.data ?? []) as R[]).map((r) => ({
        employeeId: r.employee_id,
        taxYear: r.tax_year,
        cents: requiredBigint(r.premium_cents, { table: "employee_scorp_health_premiums", column: "premium_cents", context: `tax year ${r.tax_year}` }),
        source: r.source_note,
      })),
    },
  };
}

/** The three columns exactly as box e wants them. The setup form uses it too. */
export function w2NameColumns(name: W2Name) {
  return { w2_first_name_and_initial: name.first, w2_last_name: name.last, w2_name_suffix: name.suffix };
}

export async function saveW2Name(employeeId: string, name: W2Name): Promise<Result<null>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: OFF };
  const { data, error } = await createSupabaseAdminClient().from("employees").update(w2NameColumns(name)).eq("id", employeeId).select("id");
  if (error) return { ok: false, message: `Not saved: ${error.message}.` };
  if ((data ?? []).length !== 1) return { ok: false, message: "Not saved: this person was not found." };
  return { ok: true, value: null };
}

export async function saveOwnerLink(employeeId: string, shareholderId: string | null): Promise<Result<null>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: OFF };
  const { data, error } = await createSupabaseAdminClient().from("employees").update({ gl_shareholder_id: shareholderId }).eq("id", employeeId).select("id");
  if (error) {
    return { ok: false, message: error.code === "23505" ? "Not saved: another person is already marked as that owner." : `Not saved: ${error.message}.` };
  }
  if ((data ?? []).length !== 1) return { ok: false, message: "Not saved: this person was not found." };
  return { ok: true, value: null };
}

export async function savePremium(input: { employeeId: string; taxYear: number; cents: number; source: string }): Promise<Result<null>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: OFF };
  const { data, error } = await createSupabaseAdminClient()
    .from("employee_scorp_health_premiums")
    .upsert({ employee_id: input.employeeId, tax_year: input.taxYear, premium_cents: input.cents, source_note: input.source }, { onConflict: "employee_id,tax_year" })
    .select("id");
  if (error) return { ok: false, message: `Not saved: ${error.message}.` };
  if ((data ?? []).length !== 1) return { ok: false, message: "Not saved: the database wrote nothing." };
  return { ok: true, value: null };
}
