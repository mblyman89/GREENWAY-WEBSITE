/**
 * src/lib/payroll/run-lines-read.ts  -  SERVER-ONLY
 *
 * Every pay line of a set of pay runs, for the tax forms.
 *
 * Michael, verbatim: "It's beyond imperative that we get this right, so we need
 * to go through everything. Taxes are scary for me, so let's go slow and read
 * everything, check everything, verify and validate everything"
 *
 * The database hands back at most 1,000 rows per question, without saying it
 * stopped. The 940, the 941, the Washington returns, the ESD wage file and the
 * W-2s each used to ask once. This asks page after page until there are none
 * left, and a page that fails is a failure, never a shorter list.
 */
import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chunkedIn } from "@/lib/supabase/chunked-in";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type RunLinesRead<Row> =
  | { readonly ok: true; readonly lines: Row[] }
  | { readonly ok: false; readonly error: string };

export async function readRunLines<Row>(
  db: Admin,
  columns: string,
  runIds: readonly string[],
): Promise<RunLinesRead<Row>> {
  try {
    const lines = await chunkedIn<string, Row>(runIds, async (ids, from, to) => {
      const { data, error } = await db
        .from("payroll_run_lines")
        .select(columns)
        .in("run_id", ids)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Row[];
    });
    return { ok: true, lines };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
