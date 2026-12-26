"use client";
/** TAX-1. Pick many returns at once. The year and form are read from each file's name; the owner fixes any that are wrong before sending. */
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { finishTaxFileAction, startTaxFileAction } from "@/app/admin/books/tax-records/actions";
import { ATTACHMENT_ACCEPT } from "@/lib/accounting/entry-attachments-core";
import { FIRST_TAX_YEAR, TAX_FORMS, TAX_FORM_INFO, isQuarterly, readName, type TaxForm } from "@/lib/accounting/tax-records-core";
import { putSigned, tusSigned } from "@/lib/media/direct-upload-client";
import { friendlyStorageError } from "@/lib/media/upload-policy-core";

type Row = { file: File; year: number | null; form: TaxForm | ""; quarter: number | null; state: "ready" | "sending" | "checking" | "saved" | "refused"; pct: number; why?: string };
const box = "rounded-md border border-white/15 bg-black/30 px-2 py-1 text-sm text-white disabled:opacity-50";

export function TaxRecordUploader({ thisYear, year, form }: { thisYear: number; year: number | null; form: TaxForm | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const years = Array.from({ length: thisYear - FIRST_TAX_YEAR + 1 }, (_, i) => thisYear - i);
  const waiting = rows.filter((r) => r.state === "ready" || r.state === "refused");
  const unsorted = waiting.filter((r) => r.year === null || r.form === "").length;

  const pick = (files: File[]) => {
    if (busy) return;
    setRows((old) => [
      ...old.filter((r) => r.state !== "saved"),
      ...files.map((file): Row => {
        const n = readName(file.name, thisYear);
        return { file, year: n.year ?? year, form: n.form ?? form ?? "", quarter: n.quarter, state: "ready", pct: 0 };
      }),
    ]);
  };
  const patch = (i: number, p: Partial<Row>) => setRows((old) => old.map((r, j) => (j === i ? { ...r, ...p } : r)));

  async function one(r: Row, i: number): Promise<boolean> {
    const what = { year: r.year, form: r.form, quarter: r.quarter, filename: r.file.name, size: r.file.size };
    patch(i, { state: "sending", pct: 0, why: undefined });
    const start = await startTaxFileAction(what);
    if (!start.ok) {
      patch(i, { state: "refused", why: start.error });
      return false;
    }
    const onProgress = (sent: number, total: number) => patch(i, { pct: total ? Math.round((sent / total) * 100) : 0 });
    try {
      if (start.resumable) await tusSigned({ endpoint: start.endpoint, anonKey: start.anonKey, key: start.key, token: start.token, file: r.file, contentType: start.mime, onProgress, bucket: start.bucket });
      else await putSigned(start.key, start.token, new File([r.file], "return", { type: start.mime }), start.mime, onProgress, start.bucket);
    } catch (e) {
      patch(i, { state: "refused", why: friendlyStorageError(e, r.file.size) });
      return false;
    }
    patch(i, { state: "checking" });
    const done = await finishTaxFileAction({ ...what, key: start.key });
    patch(i, done.ok ? { state: "saved" } : { state: "refused", why: done.error });
    return done.ok;
  }

  async function send() {
    if (busy) return;
    setBusy(true);
    let saved = 0;
    for (const [i, r] of rows.entries()) {
      if ((r.state !== "ready" && r.state !== "refused") || r.year === null || r.form === "") continue;
      try {
        if (await one(r, i)) saved += 1;
      } catch (e) {
        patch(i, { state: "refused", why: e instanceof Error ? e.message : String(e) });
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
          pick(Array.from(e.dataTransfer.files));
        }}
        className={`rounded-xl border border-dashed p-6 text-center ${over ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/10" : "border-white/25"}`}
      >
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">
          Choose files
        </button>
        <p className="mt-2 text-xs text-white/55">Or drop them here, as many as you like. PDF, JPG, PNG or iPhone photo, up to 25 MB each. A name like &ldquo;2021 1120-S.pdf&rdquo; sorts itself.</p>
        <input
          ref={input}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = "";
            pick(list);
          }}
        />
      </div>
      {rows.length > 0 ? (
        <>
          <ul className="mt-3 divide-y divide-white/10" aria-live="polite">
            {rows.map((r, i) => {
              const locked = busy || r.state === "saved";
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="min-w-[180px] flex-1 break-all text-white">{r.file.name}</span>
                  <select aria-label={`Tax year of ${r.file.name}`} disabled={locked} value={r.year ?? ""} onChange={(e) => patch(i, { year: e.target.value ? Number(e.target.value) : null })} className={box}>
                    <option value="">Year?</option>
                    {years.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <select aria-label={`Form in ${r.file.name}`} disabled={locked} value={r.form} onChange={(e) => patch(i, { form: e.target.value as TaxForm | "" })} className={box}>
                    <option value="">Which form?</option>
                    {TAX_FORMS.map((f) => <option key={f} value={f}>{TAX_FORM_INFO[f].name}</option>)}
                  </select>
                  {r.form && isQuarterly(r.form) ? (
                    <select aria-label={`Quarter of ${r.file.name}`} disabled={locked} value={r.quarter ?? ""} onChange={(e) => patch(i, { quarter: e.target.value ? Number(e.target.value) : null })} className={box}>
                      <option value="">Whole year</option>
                      {[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}
                    </select>
                  ) : null}
                  <span className={r.state === "refused" ? "w-full text-orange-200" : r.state === "saved" ? "text-emerald-300" : "text-white/60"}>
                    {r.state === "refused" ? `Not kept. ${r.why ?? ""}` : r.state === "saved" ? "Kept" : r.state === "checking" ? "Checking..." : r.state === "sending" ? `${r.pct}%` : ""}
                  </span>
                  {!locked ? <button type="button" onClick={() => setRows((old) => old.filter((_, j) => j !== i))} className="text-xs text-white/50 underline hover:text-white">Leave out</button> : null}
                </li>
              );
            })}
          </ul>
          {waiting.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy || unsorted === waiting.length} onClick={() => void send()} className="rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">
                {busy ? "Sending..." : `Keep ${waiting.length - unsorted === 1 ? "this file" : `these ${waiting.length - unsorted} files`}`}
              </button>
              {unsorted > 0 ? <span className="text-sm text-orange-200">{unsorted} still {unsorted === 1 ? "needs" : "need"} a year and a form.</span> : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
