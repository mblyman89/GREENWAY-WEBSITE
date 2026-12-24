"use server";

/**
 * GAPS-1 C. Two steps, the same as destruction evidence: sign one upload to a
 * fresh key under the entry, then check what really arrived before recording
 * it. A refused file is taken back out of storage.
 */
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { ATTACHMENT_BUCKET, attachmentKey, checkRemoveReason, checkStart, checkStored, isId, isKeyFor } from "@/lib/accounting/entry-attachments-core";
import { entryForAttachment, insertAttachment, removeAttachment } from "@/lib/accounting/entry-attachments-store";
import { recordAudit } from "@/lib/auth/audit";
import { SIGNATURE_READ_BYTES } from "@/lib/media/file-signature-core";
import { readObjectHead } from "@/lib/media/read-object-head";
import { RESUMABLE_THRESHOLD_BYTES, resumableSignedEndpoint } from "@/lib/media/upload-policy-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

const PAGE = "/admin/books/attachments";

export type StartResult = { ok: true; key: string; token: string; mime: string; resumable: boolean; endpoint: string; anonKey: string; bucket: string } | { ok: false; error: string };

async function entryRefusal(journalId: unknown): Promise<string | null> {
  if (!isId(journalId)) return "That entry could not be found. Go back and open it again.";
  const entry = await entryForAttachment(journalId);
  if (!entry.ok) return entry.error;
  return entry.value ? null : "That entry no longer exists. If it was a draft, it may have been discarded.";
}

export async function startAttachmentAction(input: { journalId: string; filename: string; size: number }): Promise<StartResult> {
  await requireBooksAccess();
  const refusal = await entryRefusal(input?.journalId);
  if (refusal) return { ok: false, error: refusal };
  const file = checkStart(input);
  if (!file.ok) return file;
  const key = attachmentKey(input.journalId, crypto.randomUUID(), file.mime);
  if (!key) return { ok: false, error: "The file could not be given a safe name. Try again." };
  const resumable = Number(input.size) > RESUMABLE_THRESHOLD_BYTES;
  const endpoint = resumable && supabaseUrl ? resumableSignedEndpoint(supabaseUrl) : "";
  if (resumable && !endpoint) return { ok: false, error: "Large files can't be uploaded right now. Save it under 6 MB and try again." };
  const signed = await createSupabaseAdminClient().storage.from(ATTACHMENT_BUCKET).createSignedUploadUrl(key);
  if (signed.error || !signed.data?.token) return { ok: false, error: `The upload could not start: ${signed.error?.message ?? "no reason given"}.` };
  return { ok: true, key, token: signed.data.token, mime: file.mime, resumable, endpoint, anonKey: supabaseAnonKey, bucket: ATTACHMENT_BUCKET };
}

export async function finishAttachmentAction(input: { journalId: string; key: string; filename: string; size: number }): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await requireBooksAccess();
  const journalId = input?.journalId;
  const key = input?.key;
  if (!isKeyFor(key, journalId)) return { ok: false, error: "That upload does not belong to this entry. Please attach it again." };
  const bucket = createSupabaseAdminClient().storage.from(ATTACHMENT_BUCKET);
  const info = await bucket.info(key);
  if (info.error || !info.data) return { ok: false, error: "The file did not arrive. Please attach it again." };

  const kept = checkStored({ filename: input.filename, sentSize: input.size, storedSize: info.data.size, head: await readObjectHead(ATTACHMENT_BUCKET, key, SIGNATURE_READ_BYTES), key });
  if (!kept.ok) {
    await bucket.remove([key]);
    return kept;
  }
  const refusal = await entryRefusal(journalId);
  if (refusal) {
    await bucket.remove([key]);
    return { ok: false, error: refusal };
  }
  const saved = await insertAttachment({
    journal_id: journalId,
    storage_key: key,
    filename: kept.filename,
    mime: kept.mime,
    size_bytes: kept.size,
    uploaded_by: session.userId,
    uploaded_by_name: session.profile.full_name ?? session.email ?? null,
  });
  // The file is left alone when the save fails: a reply can be lost after the row was written.
  if (!saved.ok) return { ok: false, error: `The file arrived but was not recorded. ${saved.error} Reload this page before attaching it again.` };
  // The audit log is readable by staff, so the file's name is not put in it.
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.attachment.added", entityType: "gl_journal", entityId: journalId, after: { attachment_id: saved.value, size_bytes: kept.size } });
  revalidatePath(PAGE);
  return { ok: true };
}

export async function removeAttachmentAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const journalId = String(formData.get("journalId") ?? "");
  const id = String(formData.get("id") ?? "");
  const back = (q: Record<string, string>) => redirect(`${PAGE}?${new URLSearchParams({ entry: journalId, ...q }).toString()}`);
  if (!isId(journalId) || !isId(id)) return back({ err: "That attachment could not be found." });
  const why = checkRemoveReason(formData.get("reason"));
  if (!why.ok) return back({ err: why.error });
  const done = await removeAttachment({ id, journalId, reason: why.reason, byId: session.userId, byName: session.profile.full_name ?? session.email ?? null });
  if (!done.ok) return back({ err: done.error });
  if (!done.value) return back({ err: "That attachment was already taken off." });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.attachment.removed", entityType: "gl_journal", entityId: journalId, after: { attachment_id: id } });
  revalidatePath(PAGE);
  return back({ ok: "Taken off this entry. The file and your reason are kept in the record." });
}
