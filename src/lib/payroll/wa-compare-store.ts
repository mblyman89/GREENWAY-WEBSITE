/**
 * src/lib/payroll/wa-compare-store.ts   (WA1)
 * Reads/writes wa_quarter_comparisons (0379). Mirrors sage-compare-store (0367).
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { parseWaFigures, type WaCompareKey } from "@/lib/payroll/wa-compare-core";

export type WaSource = "sage" | "filed";
type Figures = Partial<Record<WaCompareKey, number>>;

const short = (e: unknown) =>
  (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e)).slice(0, 240);

function isMissingTable(e: unknown): boolean {
  const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
  return code === "42P01" || code === "PGRST205" || (/wa_quarter_comparisons/.test(short(e)) && /(does not exist|schema cache|not find)/i.test(short(e)));
}

export const WA_COMPARE_MIGRATION_MISSING =
  "The table that keeps typed Washington figures is not in the database yet. Apply migration 0379_wa_quarter_compare.sql, then come back. The computed return above works without it.";

export type WaCompareLoad =
  | { ok: true; bySource: Record<WaSource, { figures: Figures; updatedAt: string | null }> }
  | { ok: false; message: string };

export async function loadWaComparisons(year: number, quarter: number): Promise<WaCompareLoad> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not configured." };
  const { data, error } = await createSupabaseAdminClient()
    .from("wa_quarter_comparisons")
    .select("source, figures, updated_at")
    .eq("tax_year", year)
    .eq("quarter", quarter);
  if (error) return { ok: false, message: isMissingTable(error) ? WA_COMPARE_MIGRATION_MISSING : `The typed figures could not be read: ${short(error)}` };
  const bySource: Record<WaSource, { figures: Figures; updatedAt: string | null }> = {
    sage: { figures: {}, updatedAt: null },
    filed: { figures: {}, updatedAt: null },
  };
  for (const r of (data ?? []) as { source: string; figures: unknown; updated_at: string }[]) {
    if (r.source !== "sage" && r.source !== "filed") continue;
    bySource[r.source] = { figures: parseWaFigures(r.figures).figures, updatedAt: r.updated_at };
  }
  return { ok: true, bySource };
}

export async function saveWaComparison(year: number, quarter: number, source: WaSource, figures: Figures, actorId: string): Promise<void> {
  if (!isSupabaseServiceConfigured) throw new Error("The database is not configured.");
  const { error } = await createSupabaseAdminClient()
    .from("wa_quarter_comparisons")
    .upsert({ tax_year: year, quarter, source, figures, updated_by: actorId, updated_at: new Date().toISOString() }, { onConflict: "tax_year,quarter,source" });
  if (error) throw new Error(isMissingTable(error) ? WA_COMPARE_MIGRATION_MISSING : `The figures were not saved: ${short(error)}`);
}
