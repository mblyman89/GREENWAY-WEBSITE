/**
 * src/lib/accounting/books-settings-store.ts   (GAPS-1)
 *
 * The ONE read and the ONE write for the small lists the owner keeps for the
 * books: 1099 answers per payee, repeating entries, and budgets. Each is one
 * row in the existing `site_settings` table (the pattern the compliance
 * calendar already uses), so no new table and no migration.
 *
 * WHAT MAY NEVER GO HERE: tax ID numbers, bank details, or anyone's pay.
 * site_settings is readable by every signed-in staff member at the database
 * level (migration 0001), so this holds planning figures and yes/no answers
 * only. Nothing here can post: a repeating entry only ever becomes a draft.
 *
 * A write rewrites the whole value, so every write starts from a read that
 * succeeded. A failed read throws; it never looks like an empty list.
 */
import "server-only";

import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

export type BooksSettingKey = "books_1099_payees" | "books_repeating_entries" | `books_budget_${number}`;

export type SettingRead<T> = { ok: true; value: T } | { ok: false; error: string };

/** Read one setting and run it through its own parser (which must accept null). */
export async function readBooksSetting<T>(key: BooksSettingKey, what: string, parse: (raw: unknown) => T): Promise<SettingRead<T>> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "The database is not configured." };
  try {
    const row = mustRead(what, await createSupabaseAdminClient().from("site_settings").select("value_json").eq("key", key).maybeSingle());
    return { ok: true, value: parse(row?.value_json ?? null) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : `Could not read ${what}.` };
  }
}

/** Change one setting: read it, apply the change, write it back. Refuses when the read fails. */
export async function changeBooksSetting<T>(
  opts: { key: BooksSettingKey; label: string; what: string; byId: string | null; parse: (raw: unknown) => T },
  change: (current: T) => T,
): Promise<SettingRead<T>> {
  const current = await readBooksSetting(opts.key, opts.what, opts.parse);
  if (!current.ok) return { ok: false, error: `${current.error} Nothing was changed.` };
  const next = change(current.value);
  const { error } = await createSupabaseAdminClient()
    .from("site_settings")
    .upsert({ key: opts.key, label: opts.label, value_json: next as unknown as Record<string, unknown>, updated_by: opts.byId }, { onConflict: "key" });
  if (error) return { ok: false, error: `Not saved: ${error.message}` };
  return { ok: true, value: next };
}
