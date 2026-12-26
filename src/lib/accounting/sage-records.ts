import "server-only";
/**
 * src/lib/accounting/sage-records.ts  (0404, bible 15 I-02)
 *
 * The one writer of `sage_records`. Reads a stored Sage report from the private
 * bucket, turns it into rows (sage-records-core) and hands the whole report to
 * the database in one call, so a report is either all there or unchanged.
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { SAGE_BUCKET, uploadText } from "@/lib/accounting/sage-helper";
import { recordsFromUpload } from "@/lib/accounting/sage-records-core";

export type SageLoad = { ok: boolean; lines: number; message: string };

export async function loadSageUploadRecords(id: string): Promise<SageLoad> {
  if (!isSupabaseServiceConfigured) return { ok: false, lines: 0, message: "Supabase is not configured." };
  const admin = createSupabaseAdminClient();
  const { data: row, error } = await admin.from("sage_import_uploads").select("file_name, storage_path, report_kind").eq("id", id).maybeSingle();
  if (error || !row) return { ok: false, lines: 0, message: error?.message ?? "that upload is no longer here" };
  const { data: blob, error: dlError } = await admin.storage.from(SAGE_BUCKET).download(row.storage_path as string);
  if (dlError || !blob) return { ok: false, lines: 0, message: `${row.file_name} could not be opened` };
  const text = uploadText(row.file_name as string, Buffer.from(await blob.arrayBuffer()));
  if (text === null) return { ok: true, lines: 0, message: `${row.file_name} is not a table, so it stays a file.` };
  const { rows, tie } = recordsFromUpload(row.report_kind as string, text);
  const { data: kept, error: rpcError } = await admin.rpc("sage_records_replace", { p_upload: id, p_rows: rows, p_tie_ok: tie.ok, p_note: tie.note });
  if (rpcError) return { ok: false, lines: 0, message: `${row.file_name}: ${rpcError.message}` };
  if (kept !== rows.length) return { ok: false, lines: 0, message: `${row.file_name}: ${String(kept)} of ${rows.length} lines were kept` };
  return { ok: true, lines: rows.length, message: tie.note };
}

export async function loadAllSageRecords(): Promise<{ loaded: number; lines: number; problems: string[] }> {
  if (!isSupabaseServiceConfigured) return { loaded: 0, lines: 0, problems: ["Supabase is not configured."] };
  const { data, error } = await createSupabaseAdminClient().from("sage_import_uploads").select("id").order("created_at").range(0, 199);
  if (error) return { loaded: 0, lines: 0, problems: [`the list of uploads could not be read: ${error.message}`] };
  const out = { loaded: 0, lines: 0, problems: [] as string[] };
  for (const u of data ?? []) {
    const r = await loadSageUploadRecords(u.id as string);
    if (!r.ok) out.problems.push(r.message);
    else { out.loaded += 1; out.lines += r.lines; }
  }
  return out;
}
