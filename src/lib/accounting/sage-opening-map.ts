import "server-only";
/**
 * src/lib/accounting/sage-opening-map.ts  (bible 15 I-02)
 * Reads the newest Sage trial balance and unpaid-bills total for the
 * Conversion page. Read only: nothing is staged from here.
 */
import { pagedAll } from "@/lib/supabase/chunked-in";
import { createBooksClient } from "@/lib/supabase/books-client";
import { buildSageOpeningMap, type SageBook, type SageOpeningMap, type SageTbLine } from "@/lib/accounting/sage-opening-map-core";
import type { SageUpload } from "@/lib/accounting/sage-helper";

export type SageOpeningView =
  | { ok: false; message: string }
  | { ok: true; map: SageOpeningMap; fileName: string; uploadedAt: string; tieNote: string | null; unpaidBillsCents: number | null };

const newest = (uploads: readonly SageUpload[], kind: string): SageUpload | null =>
  uploads.filter((u) => u.report_kind === kind && u.records_loaded_at).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;

export async function readSageOpeningMap(book: SageBook, uploads: readonly SageUpload[]): Promise<SageOpeningView> {
  const tb = newest(uploads, "trial_balance");
  if (!tb) return { ok: false, message: "No Sage trial balance is loaded yet. On the Sage Bridge page, upload it and press “Load every line into the database”." };
  if (tb.records_tie_ok === false) return { ok: false, message: `${tb.file_name} does not add up to its own total, so it is not used here. ${tb.records_note ?? ""}`.trim() };
  try {
    const db = await createBooksClient();
    const lines = await pagedAll<SageTbLine>(async (from, to) => {
      const { data, error } = await db.from("sage_records").select("account_id, description, amount_cents").eq("upload_id", tb.id).eq("is_total", false).order("line_no").range(from, to);
      if (error) throw new Error(error.message);
      return (data ?? []) as SageTbLine[];
    });
    if (lines.length === 0) return { ok: false, message: `${tb.file_name} has no lines in the database. Press “Load every line into the database” on the Sage Bridge page.` };
    let unpaid: number | null = null;
    const ap = book === "greenway" ? newest(uploads, "aged_payables") : null;
    if (ap && ap.records_tie_ok) {
      const { data, error } = await db.from("sage_records").select("amount_cents").eq("upload_id", ap.id).eq("is_total", true).order("line_no", { ascending: false }).range(0, 0);
      if (error) throw new Error(error.message);
      unpaid = (data?.[0]?.amount_cents as number | null | undefined) ?? null;
    }
    return { ok: true, map: buildSageOpeningMap(book, lines), fileName: tb.file_name, uploadedAt: tb.created_at, tieNote: tb.records_note, unpaidBillsCents: unpaid };
  } catch (e) {
    return { ok: false, message: `The Sage lines could not be read: ${e instanceof Error ? e.message : String(e)}` };
  }
}
