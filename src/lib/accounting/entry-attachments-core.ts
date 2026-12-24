/**
 * src/lib/accounting/entry-attachments-core.ts   (GAPS-1 C)
 *
 * A receipt, bill or letter kept with the entry it proves, the way QuickBooks
 * and Sage 50 keep one. Pure rules; no I/O.
 *
 * Owner, verbatim (2026-12-24): "it is what will protect me from the government"
 *
 * The file rules are the ones already used for bank forms
 * (ach-document-intake-core): PDF, JPG, PNG or HEIC, up to 25 MB, and the
 * file's own first bytes decide what it is. Nothing here is a second copy.
 */
import { ALLOWED_EXTS, DOC_MIME_TYPES, MAX_DOC_BYTES, STORAGE_EXT, checkOriginalFilename, sniffDocMime, type DocMime } from "@/lib/payments/ach-document-intake-core";

export const ATTACHMENT_BUCKET = "books-attachments";
export const ATTACHMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,.heif";
export const ATTACHMENT_LINK_SECONDS = 600;
export const REMOVE_REASON_MIN = 3;
export const REMOVE_REASON_MAX = 300;
export const ATTACHMENTS_PENDING = "Attachments are not switched on yet. Run supabase/migrations/0393_entry_attachments.sql in the SQL editor, then try again.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export type Checked<T> = ({ ok: true } & T) | { ok: false; error: string };

function mimeForExt(ext: string): DocMime | null {
  return DOC_MIME_TYPES.find((m) => ALLOWED_EXTS[m].includes(ext)) ?? null;
}

/** Before the upload: the name and the size only. The contents are checked after it arrives. */
export function checkStart(input: { filename: unknown; size: unknown }): Checked<{ filename: string; mime: DocMime }> {
  const size = Number(input.size);
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: "The file is empty. Pick the file again." };
  if (size > MAX_DOC_BYTES) return { ok: false, error: "The file is over 25 MB. Scan it at a lower quality, or save it as a PDF." };
  const name = checkOriginalFilename(typeof input.filename === "string" ? input.filename : "");
  if (!name.ok) return { ok: false, error: name.refusal };
  const mime = mimeForExt(name.ext);
  if (!mime) return { ok: false, error: `A .${name.ext} file can't be attached. Use a PDF, JPG, PNG or iPhone photo (HEIC).` };
  return { ok: true, filename: name.display, mime };
}

/** Where the file lives: the entry it belongs to, then a random name. Never the person's own file name. */
export function attachmentKey(journalId: string, fileId: string, mime: DocMime): string | null {
  return isId(journalId) && isId(fileId) ? `entries/${journalId}/${fileId}.${STORAGE_EXT[mime]}` : null;
}

export function isKeyFor(key: unknown, journalId: string): key is string {
  if (typeof key !== "string" || !isId(journalId)) return false;
  const prefix = `entries/${journalId}/`;
  return key.startsWith(prefix) && /^[0-9a-f-]{36}\.(pdf|jpg|png|heic)$/.test(key.slice(prefix.length));
}

/** After the upload: is what arrived the size that was sent, and really that kind of file? */
export function checkStored(input: { filename: unknown; sentSize: unknown; storedSize: unknown; head: Uint8Array | null; key: string }): Checked<{ filename: string; mime: DocMime; size: number }> {
  const start = checkStart({ filename: input.filename, size: input.sentSize });
  if (!start.ok) return start;
  const size = Number(input.storedSize);
  if (size !== Number(input.sentSize)) return { ok: false, error: "The file did not arrive whole. Please attach it again." };
  if (!input.head) return { ok: false, error: "The file arrived but could not be checked, so it was not kept. Please attach it again." };
  const real = sniffDocMime(input.head);
  if (!real) return { ok: false, error: "That is not really a PDF, JPG, PNG or HEIC file, whatever its name says. Scan it or take a photo and attach that." };
  if (real !== start.mime || !input.key.endsWith(`.${STORAGE_EXT[real]}`)) return { ok: false, error: `The file is really a ${STORAGE_EXT[real].toUpperCase()}. Rename it to end in .${STORAGE_EXT[real]} and attach it again.` };
  return { ok: true, filename: start.filename, mime: real, size };
}

export function checkRemoveReason(raw: unknown): Checked<{ reason: string }> {
  const reason = String(raw ?? "").trim();
  if (reason.length < REMOVE_REASON_MIN) return { ok: false, error: "Say why in a few words. It stays in the record." };
  if (reason.length > REMOVE_REASON_MAX) return { ok: false, error: `Keep the reason under ${REMOVE_REASON_MAX} characters.` };
  return { ok: true, reason };
}

export function attachmentCountLabel(n: number): string {
  return n === 0 ? "Attach a receipt" : n === 1 ? "1 attachment" : `${n} attachments`;
}

export function __runEntryAttachmentsTests(): { passed: number; failed: number; failures: string[] } {
  const failures: string[] = [];
  let passed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else failures.push(name);
  };
  const J = "00000000-0000-4000-8000-000000000001";
  const F = "00000000-0000-4000-8000-000000000002";
  const pdf = new TextEncoder().encode("%PDF-1.7 rest");
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const key = attachmentKey(J, F, "application/pdf") ?? "";
  ok("a pdf may start", checkStart({ filename: "Rent Dec.pdf", size: 1000 }).ok);
  ok("an iphone photo may start", checkStart({ filename: "IMG_1.HEIC", size: 1000 }).ok);
  ok("an empty file is refused", !checkStart({ filename: "a.pdf", size: 0 }).ok);
  ok("the limit itself is allowed", checkStart({ filename: "a.pdf", size: MAX_DOC_BYTES }).ok);
  ok("one byte over is refused", !checkStart({ filename: "a.pdf", size: MAX_DOC_BYTES + 1 }).ok);
  ok("a spreadsheet is refused", !checkStart({ filename: "a.xlsx", size: 10 }).ok);
  ok("a hidden program is refused", !checkStart({ filename: "bill.exe.pdf", size: 10 }).ok);
  ok("the key names the entry", key === `entries/${J}/${F}.pdf` && isKeyFor(key, J));
  ok("a key for another entry is refused", !isKeyFor(key, F));
  ok("a key cannot climb out", !isKeyFor(`entries/${J}/../x.pdf`, J) && attachmentKey("../x", F, "application/pdf") === null);
  const stored = (over: Record<string, unknown>) => checkStored({ filename: "a.pdf", sentSize: 13, storedSize: 13, head: pdf, key, ...over });
  ok("a good file is kept", stored({}).ok);
  ok("half a file is refused", !stored({ storedSize: 5 }).ok);
  ok("an unreadable file is refused", !stored({ head: null }).ok);
  ok("a photo named .pdf is refused", !stored({ head: jpg }).ok);
  ok("a web page named .pdf is refused", !stored({ head: new TextEncoder().encode("<html>") }).ok);
  ok("removing needs a reason", !checkRemoveReason(" x ").ok && checkRemoveReason("wrong vendor").ok);
  return { passed, failed: failures.length, failures };
}
