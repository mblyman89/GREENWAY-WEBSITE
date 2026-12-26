/**
 * src/lib/payroll/runs-in-books-store.ts   (GW-143)   SERVER-ONLY
 *
 * Reads the pay runs and the state of their entries. The rule is in
 * runs-in-books-core.ts. Paged, and a failed read is an error, never "none".
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chunkedIn } from "@/lib/supabase/chunked-in";
import { sortRuns, type RunFact, type SortedRuns } from "./runs-in-books-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
export type RunsRead = { readonly ok: true; readonly value: SortedRuns } | { readonly ok: false; readonly error: string };

/** Pay runs with a pay date in this range, both ends included. `to` null = no end. */
export async function loadRunsInBooks(db: Admin, from: string, to: string | null): Promise<RunsRead> {
  const runs = await readAll<RunFact>("the pay runs", (a, b) => {
    const q = db.from("payroll_runs").select("id, pay_date, status, label, entry_count, gl_journal_id").gte("pay_date", from);
    return (to === null ? q : q.lte("pay_date", to)).order("id", { ascending: true }).range(a, b);
  });
  if (!runs.ok) return runs;
  try {
    const ids = runs.value.flatMap((r) => (r.gl_journal_id ? [r.gl_journal_id] : []));
    const entries = await chunkedIn<string, { id: string; status: string }>(ids, async (chunk, a, b) => {
      const { data, error } = await db.from("gl_journals").select("id, status").in("id", chunk).order("id", { ascending: true }).range(a, b);
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string; status: string }[];
    });
    return { ok: true, value: sortRuns(runs.value, new Map(entries.map((e) => [e.id, e.status]))) };
  } catch (e) {
    return { ok: false, error: `Could not read the payroll entries: ${e instanceof Error ? e.message : String(e)}.` };
  }
}
