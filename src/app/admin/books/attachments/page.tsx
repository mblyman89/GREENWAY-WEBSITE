/**
 * /admin/books/attachments?entry=<id>   (GAPS-1 C)
 *
 * The receipts and bills behind one entry. Opened from Waiting to Post and from
 * the Journal report; there is nothing to see here without an entry.
 */
import Link from "next/link";

import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { EntryAttachmentUploader } from "@/components/admin/books/EntryAttachmentUploader";
import { Card, CardHeader } from "@/components/admin/ui";
import { Breadcrumbs } from "@/components/admin/ux";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { REMOVE_REASON_MAX, REMOVE_REASON_MIN, isId } from "@/lib/accounting/entry-attachments-core";
import { entryForAttachment, listAttachments } from "@/lib/accounting/entry-attachments-store";
import { formatCents } from "@/lib/accounting/financial-statements-core";
import { entityParams, reportEntity } from "@/lib/accounting/reports/report-period-core";

import { removeAttachmentAction } from "./actions";

export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function EntryAttachmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const id = isId(sp.entry) ? sp.entry : null;
  const [entry, files] = id ? await Promise.all([entryForAttachment(id), listAttachments(id)]) : [null, null];
  const e = entry?.ok ? entry.value : null;
  const backToEntry = e?.journalNo ? `/admin/books/reports/journal?${new URLSearchParams({ period: "custom", from: e.date, to: e.date, q: `#${e.journalNo}`, ...entityParams(reportEntity(e.entity)) }).toString()}` : "/admin/books/drafts";
  const problem = entry && !entry.ok ? entry.error : files && !files.ok ? files.error : null;

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Accounting", href: "/admin/books" }, e?.journalNo ? { label: "Journal", href: "/admin/books/reports/journal" } : { label: "Waiting to Post", href: "/admin/books/drafts" }, { label: "Attachments" }]} />
      <AdminPageHeader title="Receipts and bills for this entry" subtitle="Keep the paper with the number, so it is there when someone asks." />

      {sp.ok ? <p role="status" className="rounded-xl border border-emerald-400/40 bg-emerald-400/[0.07] px-4 py-3 text-sm text-emerald-100">{sp.ok}</p> : null}
      {sp.err ? <p role="alert" className="rounded-xl border border-orange-400/50 bg-orange-400/10 px-4 py-3 text-sm text-orange-100">{sp.err}</p> : null}
      {problem ? <p role="alert" className="rounded-xl border border-orange-400/50 bg-orange-400/10 px-4 py-3 text-sm text-orange-100">{problem}</p> : null}

      {!problem && !e ? (
        <Card>
          <p className="text-sm text-white/70">
            {id ? "That entry no longer exists. If it was a draft, it may have been discarded." : "Attachments belong to an entry."} Open one in{" "}
            <Link href="/admin/books/drafts" className="underline">Waiting to Post</Link> or the{" "}
            <Link href="/admin/books/reports/journal" className="underline">Journal</Link>, then press Attach a receipt.
          </p>
        </Card>
      ) : null}

      {e && id && !problem ? (
        <>
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <p className="text-white">{e.memo || "No description"}</p>
                <p className="text-sm text-white/55">
                  {e.journalNo ? `Entry #${e.journalNo}` : "Draft, not in the books yet"} · {e.date}
                </p>
              </div>
              <p className="text-lg font-semibold tabular-nums text-white">{formatCents(e.totalCents)}</p>
            </div>
            <div className="mt-4">
              <EntryAttachmentUploader journalId={id} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Attached" />
            {files?.ok && files.value.length > 0 ? (
              <ul className="divide-y divide-white/10">
                {files.value.map((f) => (
                  <li key={f.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {f.url ? (
                        <a href={f.url} target="_blank" rel="noreferrer" className="text-white underline underline-offset-2">{f.filename}</a>
                      ) : (
                        <span className="text-white/70">{f.filename} (could not open it just now; refresh to try again)</span>
                      )}
                      <span className="text-xs text-white/50">{size(f.size_bytes)} · {f.uploaded_by_name ?? "Unknown"} · {when(f.uploaded_at)}</span>
                    </div>
                    <details className="mt-1 text-xs text-white/60">
                      <summary className="cursor-pointer hover:text-white">Wrong file? Take it off</summary>
                      <form action={removeAttachmentAction} className="mt-2 flex flex-wrap items-center gap-2">
                        <input type="hidden" name="journalId" value={id} />
                        <input type="hidden" name="id" value={f.id} />
                        <input name="reason" required minLength={REMOVE_REASON_MIN} maxLength={REMOVE_REASON_MAX} aria-label="Why is it wrong?" placeholder="Why is it wrong?" className="min-w-[220px] flex-1 rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-white" />
                        <button type="submit" className="rounded-md border border-orange-400/50 px-3 py-1.5 text-orange-100 hover:bg-orange-400/10">Take it off</button>
                      </form>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-white/60">Nothing attached yet.</p>
            )}
            <p className="mt-3 text-xs text-white/45">Links work for ten minutes. A file you take off is hidden here but kept in the record with your reason.</p>
          </Card>
          <Link href={backToEntry} className="text-sm text-white/70 underline hover:text-white">{e.journalNo ? `Back to entry #${e.journalNo}` : "Back to Waiting to Post"}</Link>
        </>
      ) : null}
    </div>
  );
}
