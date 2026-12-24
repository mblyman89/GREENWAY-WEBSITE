/**
 * src/lib/accounting/entry-attachments-store.ts   (GAPS-1 C)
 *
 * Reads and writes for files attached to ledger entries (migration 0393:
 * private bucket `books-attachments`, table `gl_entry_attachments`). Every read
 * says when it failed: "no receipt" and "could not look" are different answers.
 */
import "server-only";

import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { ATTACHMENTS_PENDING, ATTACHMENT_BUCKET, ATTACHMENT_LINK_SECONDS } from "./entry-attachments-core";
import { journalIdsByNo } from "./reports/history-store";

export type EntryAttachment = {
  id: string;
  journal_id: string;
  storage_key: string;
  filename: string;
  mime: string;
  size_bytes: number;
  uploaded_by_name: string | null;
  uploaded_at: string;
};
export type Got<T> = { ok: true; value: T } | { ok: false; error: string; pending: boolean };

const COLS = "id, journal_id, storage_key, filename, mime, size_bytes, uploaded_by_name, uploaded_at";
const CHUNK = 200;

/** Turn any failure into a plain sentence; a missing table means 0393 has not been run. */
async function attempt<T>(work: () => Promise<T>): Promise<Got<T>> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "The database is not configured.", pending: false };
  try {
    return { ok: true, value: await work() };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const pending = /gl_entry_attachments/.test(message) && /does not exist|could not find|schema cache/i.test(message);
    return { ok: false, error: pending ? ATTACHMENTS_PENDING : message, pending };
  }
}

/** The files on one entry, oldest first, each with a link that works for ten minutes. */
export function listAttachments(journalId: string): Promise<Got<(EntryAttachment & { url: string | null })[]>> {
  return attempt(async () => {
    const admin = createSupabaseAdminClient();
    const rows = mustRead("the attachments", await admin.from("gl_entry_attachments").select(COLS).eq("journal_id", journalId).is("removed_at", null).order("uploaded_at").order("id")) as EntryAttachment[];
    const bucket = admin.storage.from(ATTACHMENT_BUCKET);
    return Promise.all(
      rows.map(async (r) => {
        const { data } = await bucket.createSignedUrl(r.storage_key, ATTACHMENT_LINK_SECONDS, r.mime === "image/heic" ? { download: r.filename } : undefined);
        return { ...r, url: data?.signedUrl ?? null };
      }),
    );
  });
}

/** For a list of entry numbers: each one's id and how many files it has. */
export function countAttachments(entityCode: string, journalNos: readonly number[]): Promise<Got<Map<number, { journalId: string; count: number }>>> {
  return attempt(async () => {
    const out = new Map<number, { journalId: string; count: number }>();
    if (journalNos.length === 0) return out;
    const admin = createSupabaseAdminClient();
    const noById = await journalIdsByNo(admin, entityCode, journalNos);
    const ids = [...noById.keys()];
    for (const [id, no] of noById) out.set(no, { journalId: id, count: 0 });
    for (let i = 0; i < ids.length; i += CHUNK) {
      for (let from = 0; ; from += 1000) {
        const page = mustRead("the attachments", await admin.from("gl_entry_attachments").select("journal_id").in("journal_id", ids.slice(i, i + CHUNK)).is("removed_at", null).order("id").range(from, from + 999)) as { journal_id: string }[];
        for (const r of page) {
          const hit = out.get(noById.get(r.journal_id) ?? -1);
          if (hit) hit.count += 1;
        }
        if (page.length < 1000) break;
      }
    }
    return out;
  });
}

export type AttachableEntry = { journalNo: number | null; date: string; memo: string; status: string; entity: string; totalCents: number };

/**
 * The entry the files belong to, or null when there is none. A posted entry in
 * a closed month is fine: a receipt changes no number. The attachments table is
 * read first, so a missing 0393 is said before anyone picks a file.
 */
export function entryForAttachment(journalId: string): Promise<Got<AttachableEntry | null>> {
  return attempt(async () => {
    const admin = createSupabaseAdminClient();
    mustRead("the attachments", await admin.from("gl_entry_attachments").select("id").limit(1));
    const j = mustRead("the entry", await admin.from("gl_journals").select("journal_no, journal_date, memo, status, entity_id").eq("id", journalId).maybeSingle());
    if (!j) return null;
    const ent = mustRead("the company", await admin.from("gl_entities").select("code").eq("id", j.entity_id).maybeSingle());
    if (!ent) throw new Error("This entry's company could not be found.");
    const lines = mustRead("the entry's lines", await admin.from("gl_journal_lines").select("amount_cents").eq("journal_id", journalId).gt("amount_cents", 0)) as { amount_cents: number }[];
    return { journalNo: j.journal_no === null ? null : Number(j.journal_no), date: String(j.journal_date).slice(0, 10), memo: String(j.memo ?? ""), status: String(j.status), entity: String(ent.code), totalCents: lines.reduce((a, l) => a + Number(l.amount_cents), 0) };
  });
}

export function insertAttachment(row: Omit<EntryAttachment, "id" | "uploaded_at"> & { uploaded_by: string }): Promise<Got<string>> {
  return attempt(async () => {
    const saved = mustRead("the saved attachment", await createSupabaseAdminClient().from("gl_entry_attachments").insert(row).select("id").single()) as { id: string };
    return saved.id;
  });
}

/** Take a wrong file off an entry. The row and the file are kept, with who, when and why. */
export function removeAttachment(input: { id: string; journalId: string; reason: string; byId: string; byName: string | null }): Promise<Got<boolean>> {
  return attempt(async () => {
    const rows = mustRead(
      "the removed attachment",
      await createSupabaseAdminClient()
        .from("gl_entry_attachments")
        .update({ removed_at: new Date().toISOString(), removed_by: input.byId, removed_by_name: input.byName, removed_reason: input.reason })
        .eq("id", input.id)
        .eq("journal_id", input.journalId)
        .is("removed_at", null)
        .select("id"),
    ) as { id: string }[];
    return rows.length === 1;
  });
}
