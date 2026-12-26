/**
 * src/lib/payroll/annual-compare-store.ts   (PS1)
 * Reads/writes annual_form_comparisons (0380). Mirrors wa-compare-store (0379).
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { parseAnnualFigures, type AnnualFigures, type AnnualForm } from "@/lib/payroll/annual-compare-core";

export type AnnualSource = "sage" | "filed";

const short = (e: unknown) =>
  (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e)).slice(0, 240);

function isMissingTable(e: unknown): boolean {
  const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
  return code === "42P01" || code === "PGRST205" || (/annual_form_comparisons/.test(short(e)) && /(does not exist|schema cache|not find)/i.test(short(e)));
}

export const ANNUAL_COMPARE_MIGRATION_MISSING =
  "The table that keeps typed 940 / W-3 figures is not in the database yet. Apply migration 0380_payroll_sage_parity.sql, then come back. The computed return above works without it.";

export type AnnualCompareLoad =
  | { ok: true; bySource: Record<AnnualSource, { figures: AnnualFigures; updatedAt: string | null }> }
  | { ok: false; message: string };

export async function loadAnnualComparisons(year: number, form: AnnualForm): Promise<AnnualCompareLoad> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not configured." };
  const { data, error } = await createSupabaseAdminClient()
    .from("annual_form_comparisons")
    .select("source, figures, updated_at")
    .eq("tax_year", year)
    .eq("form", form);
  if (error) return { ok: false, message: isMissingTable(error) ? ANNUAL_COMPARE_MIGRATION_MISSING : `The typed figures could not be read: ${short(error)}` };
  const bySource: Record<AnnualSource, { figures: AnnualFigures; updatedAt: string | null }> = {
    sage: { figures: {}, updatedAt: null },
    filed: { figures: {}, updatedAt: null },
  };
  for (const r of (data ?? []) as { source: string; figures: unknown; updated_at: string }[]) {
    if (r.source !== "sage" && r.source !== "filed") continue;
    bySource[r.source] = { figures: parseAnnualFigures(form, r.figures), updatedAt: r.updated_at };
  }
  return { ok: true, bySource };
}

const PAGE = 1000;

/** Every year's filed 940 and W-3 totals, for the past tax records screen. Throws when the read fails. */
export async function loadAnnualFiled(): Promise<{ year: number; form: AnnualForm; figures: AnnualFigures }[]> {
  const db = createSupabaseAdminClient();
  const rows: { tax_year: number; form: AnnualForm; figures: unknown }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("annual_form_comparisons").select("tax_year, form, figures").eq("source", "filed").order("tax_year").order("form").range(from, from + PAGE - 1);
    if (error) throw new Error(isMissingTable(error) ? ANNUAL_COMPARE_MIGRATION_MISSING : `The filed 940 and W-3 totals could not be read: ${short(error)}`);
    const page = (data ?? []) as typeof rows;
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows.map((r) => ({ year: r.tax_year, form: r.form, figures: parseAnnualFigures(r.form, r.figures) }));
}

export async function saveAnnualComparison(year: number, form: AnnualForm, source: AnnualSource, figures: AnnualFigures, actorId: string): Promise<void> {
  if (!isSupabaseServiceConfigured) throw new Error("The database is not configured.");
  const { error } = await createSupabaseAdminClient()
    .from("annual_form_comparisons")
    .upsert({ tax_year: year, form, source, figures, updated_by: actorId, updated_at: new Date().toISOString() }, { onConflict: "tax_year,form,source" });
  if (error) throw new Error(isMissingTable(error) ? ANNUAL_COMPARE_MIGRATION_MISSING : `The figures were not saved: ${short(error)}`);
}
