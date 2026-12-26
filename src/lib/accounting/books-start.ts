import "server-only";
/**
 * GW-134: the first day of the current books, and the practice entries that
 * came before it.
 *
 * Until the year-end step the books start 11/1/2026. After it they start
 * 1/1/2027, and everything that looks for "missing" entries must stop asking
 * for November and December: those are inside the opening balances. The day is
 * read from gl_conversion_config, which the step moves. A failed read throws;
 * it never means "no limit".
 */
import { chunkedIn } from "@/lib/supabase/chunked-in";
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pacificWallTimeToUtcISO } from "@/lib/reports/timezone";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** First Pacific day of the books, YYYY-MM-DD. */
export async function booksStartDay(admin: Admin = createSupabaseAdminClient()): Promise<string> {
  const row = mustRead("the first day of the books", await admin.from("gl_conversion_config").select("cutover_date").eq("id", 1).maybeSingle()) as { cutover_date?: string } | null;
  const day = String(row?.cutover_date ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("The first day of the books is not set, so nothing was read.");
  return day;
}

/** The instant that day begins in the store. */
export async function booksStartIso(admin: Admin = createSupabaseAdminClient()): Promise<string> {
  return pacificWallTimeToUtcISO(await booksStartDay(admin), "start");
}

export type PracticeEntry = { id: string; source_ref: string; lines: { journal_id: string; account_code: string; amount_cents: number | string; description: string | null }[] };

/**
 * Standing practice entries by source ref, from the archive the year-end step
 * writes. A 2026 sale returned in 2027, a 2026 tab paid in 2027 and a 2026 bill
 * paid in 2027 each need to know how the first half was booked. Empty before
 * the step.
 */
export async function practiceEntries(admin: Admin, refs: readonly string[]): Promise<PracticeEntry[]> {
  if (refs.length === 0) return [];
  return chunkedIn<string, PracticeEntry>([...refs], async (chunk, from, to) =>
    (mustRead("the practice entries", await admin
      .from("gl_practice_archive")
      .select("id, source_ref, lines")
      .eq("kind", "entry")
      .in("source_ref", chunk)
      .in("status", ["draft", "posted"])
      .order("id")
      .range(from, to)) ?? []) as unknown as PracticeEntry[]);
}
