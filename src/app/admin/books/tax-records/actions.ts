"use server";

/**
 * TAX-1. The same two steps as receipts: sign one upload to a fresh key, then
 * check what really arrived before recording it. A refused file is taken back
 * out. The audit log is readable by staff, so no file name and no figure from a
 * tax return is ever put in it.
 */
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { checkRemoveReason, checkStart, checkStored, isId } from "@/lib/accounting/entry-attachments-core";
import { TAX_RECORDS_BUCKET, checkWhat, fieldsFor, isTaxFileKey, parseFigures, taxFileKey } from "@/lib/accounting/tax-records-core";
import { insertTaxFile, loadTaxRecords, removeTaxFile, saveTaxFigures } from "@/lib/accounting/tax-records-store";
import { recordAudit } from "@/lib/auth/audit";
import { SIGNATURE_READ_BYTES } from "@/lib/media/file-signature-core";
import { readObjectHead } from "@/lib/media/read-object-head";
import { RESUMABLE_THRESHOLD_BYTES, resumableSignedEndpoint } from "@/lib/media/upload-policy-core";
import { pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

const PAGE = "/admin/books/tax-records";
const thisYear = () => Number(pacificToday().slice(0, 4));

export type TaxStartResult = { ok: true; key: string; token: string; mime: string; resumable: boolean; endpoint: string; anonKey: string; bucket: string } | { ok: false; error: string };
type What = { year: number | null; form: string; quarter: number | null; filename: string; size: number };

export async function startTaxFileAction(input: What): Promise<TaxStartResult> {
  await requireBooksAccess();
  const what = checkWhat({ ...input, thisYear: thisYear() });
  if (!what.ok) return what;
  const file = checkStart(input);
  if (!file.ok) return file;
  const ready = await loadTaxRecords();
  if (!ready.ok) return { ok: false, error: ready.error };
  const twin = ready.value.files.find((f) => f.tax_year === what.year && f.form === what.form && f.quarter === what.quarter && f.filename === file.filename && Number(f.size_bytes) === Number(input.size));
  if (twin) return { ok: false, error: "This same file is already kept for that year and form." };
  const key = taxFileKey(what.year, crypto.randomUUID(), file.mime);
  if (!key) return { ok: false, error: "The file could not be given a safe name. Try again." };
  const resumable = Number(input.size) > RESUMABLE_THRESHOLD_BYTES;
  const endpoint = resumable && supabaseUrl ? resumableSignedEndpoint(supabaseUrl) : "";
  if (resumable && !endpoint) return { ok: false, error: "Large files can't be uploaded right now. Save it under 6 MB and try again." };
  const signed = await createSupabaseAdminClient().storage.from(TAX_RECORDS_BUCKET).createSignedUploadUrl(key);
  if (signed.error || !signed.data?.token) return { ok: false, error: `The upload could not start: ${signed.error?.message ?? "no reason given"}.` };
  return { ok: true, key, token: signed.data.token, mime: file.mime, resumable, endpoint, anonKey: supabaseAnonKey, bucket: TAX_RECORDS_BUCKET };
}

export async function finishTaxFileAction(input: What & { key: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await requireBooksAccess();
  const what = checkWhat({ ...input, thisYear: thisYear() });
  if (!what.ok) return what;
  const key = input.key;
  if (!isTaxFileKey(key, what.year)) return { ok: false, error: "That upload does not belong to this year. Please add it again." };
  const bucket = createSupabaseAdminClient().storage.from(TAX_RECORDS_BUCKET);
  const info = await bucket.info(key);
  if (info.error || !info.data) return { ok: false, error: "The file did not arrive. Please add it again." };
  const kept = checkStored({ filename: input.filename, sentSize: input.size, storedSize: info.data.size, head: await readObjectHead(TAX_RECORDS_BUCKET, key, SIGNATURE_READ_BYTES), key });
  if (!kept.ok) {
    await bucket.remove([key]);
    return kept;
  }
  const saved = await insertTaxFile({ tax_year: what.year, form: what.form, quarter: what.quarter, storage_key: key, filename: kept.filename, mime: kept.mime, size_bytes: kept.size, uploaded_by: session.userId, uploaded_by_name: session.profile.full_name ?? session.email ?? null });
  // The file is left alone when the save fails: a reply can be lost after the row was written.
  if (!saved.ok) return { ok: false, error: `The file arrived but was not recorded. ${saved.error} Reload this page before adding it again.` };
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.tax_record.added", entityType: "tax_record", entityId: saved.value, after: { size_bytes: kept.size } });
  revalidatePath(PAGE);
  return { ok: true };
}

const back = (q: Record<string, string>, hash = "") => redirect(`${PAGE}?${new URLSearchParams(q).toString()}${hash}`);

export async function removeTaxFileAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const at = { year: String(formData.get("year") ?? ""), form: String(formData.get("form") ?? "") };
  const id = String(formData.get("id") ?? "");
  if (!isId(id)) return back({ ...at, err: "That file could not be found." });
  const why = checkRemoveReason(formData.get("reason"));
  if (!why.ok) return back({ ...at, err: why.error });
  const done = await removeTaxFile({ id, reason: why.reason, byId: session.userId, byName: session.profile.full_name ?? session.email ?? null });
  if (!done.ok) return back({ ...at, err: done.error });
  if (!done.value) return back({ ...at, err: "That file was already taken off." });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.tax_record.removed", entityType: "tax_record", entityId: id });
  revalidatePath(PAGE);
  return back({ ...at, ok: "Taken off. The file and your reason are kept in the record." });
}

export async function saveTaxFiguresAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const what = checkWhat({ year: formData.get("year"), form: formData.get("form"), quarter: null, thisYear: thisYear() });
  if (!what.ok) return back({ err: what.error });
  const at = { year: String(what.year), form: what.form };
  if (fieldsFor(what.form).length === 0) return back({ ...at, err: "Only the paper is kept for this form. There are no figures to type." });
  const typed = parseFigures(what.form, (k) => String(formData.get(k) ?? ""));
  if (!typed.ok) return back({ ...at, err: `Nothing was saved. ${typed.error}` });
  const saved = await saveTaxFigures({ year: what.year, form: what.form, figures: typed.figures, byId: session.userId, byName: session.profile.full_name ?? session.email ?? null });
  if (!saved.ok) return back({ ...at, err: saved.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.tax_record.figures_saved", entityType: "tax_record", entityId: `${what.year}-${what.form}` });
  revalidatePath(PAGE);
  return back({ ...at, ok: "Saved." }, "#compare");
}
