"use client";
/** GAPS-1 C. Pick, drop or photograph a receipt; it goes straight to the private bucket, then the server checks it. */
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { finishAttachmentAction, startAttachmentAction } from "@/app/admin/books/attachments/actions";
import { ATTACHMENT_ACCEPT } from "@/lib/accounting/entry-attachments-core";
import { putSigned, tusSigned } from "@/lib/media/direct-upload-client";
import { friendlyStorageError } from "@/lib/media/upload-policy-core";

type Row = { name: string; state: "waiting" | "sending" | "checking" | "saved" | "refused"; pct: number; why?: string };

export function EntryAttachmentUploader({ journalId }: { journalId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  async function one(file: File, patch: (p: Partial<Row>) => void): Promise<boolean> {
    patch({ state: "sending" });
    const start = await startAttachmentAction({ journalId, filename: file.name, size: file.size });
    if (!start.ok) {
      patch({ state: "refused", why: start.error });
      return false;
    }
    const onProgress = (sent: number, total: number) => patch({ pct: total ? Math.round((sent / total) * 100) : 0 });
    try {
      if (start.resumable) await tusSigned({ endpoint: start.endpoint, anonKey: start.anonKey, key: start.key, token: start.token, file, contentType: start.mime, onProgress, bucket: start.bucket });
      else await putSigned(start.key, start.token, new File([file], file.name, { type: start.mime }), start.mime, onProgress, start.bucket);
    } catch (e) {
      patch({ state: "refused", why: friendlyStorageError(e, file.size) });
      return false;
    }
    patch({ state: "checking" });
    const done = await finishAttachmentAction({ journalId, key: start.key, filename: file.name, size: file.size });
    patch(done.ok ? { state: "saved" } : { state: "refused", why: done.error });
    return done.ok;
  }

  async function send(files: File[]) {
    if (busy || files.length === 0) return;
    setBusy(true);
    setRows(files.map((f) => ({ name: f.name, state: "waiting", pct: 0 })));
    let saved = 0;
    for (const [i, file] of files.entries()) {
      const patch = (p: Partial<Row>) => setRows((old) => old.map((r, j) => (j === i ? { ...r, ...p } : r)));
      try {
        if (await one(file, patch)) saved += 1;
      } catch (e) {
        patch({ state: "refused", why: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
    if (saved > 0) router.refresh();
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void send(Array.from(e.dataTransfer.files));
        }}
        className={`rounded-xl border border-dashed p-6 text-center ${over ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/10" : "border-white/25"}`}
      >
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">
          {busy ? "Attaching..." : "Choose a file or take a photo"}
        </button>
        <p className="mt-2 text-xs text-white/55">Or drop it here. PDF, JPG, PNG or iPhone photo, up to 25 MB each.</p>
        <input
          ref={input}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = "";
            void send(list);
          }}
        />
      </div>
      <ul className="mt-3 space-y-1 text-sm" aria-live="polite">
        {rows.map((r, i) => (
          <li key={i} className={r.state === "refused" ? "text-orange-200" : r.state === "saved" ? "text-emerald-300" : "text-white/70"}>
            {r.name}: {r.state === "refused" ? `not attached. ${r.why ?? ""}` : r.state === "saved" ? "attached" : r.state === "checking" ? "checking..." : r.state === "sending" ? `${r.pct}%` : "waiting"}
          </li>
        ))}
      </ul>
    </div>
  );
}
