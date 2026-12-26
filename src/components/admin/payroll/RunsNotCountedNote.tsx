/**
 * GW-143. A return counts only payrolls that are in the books. This names the
 * ones it left out, and the ones on it that still wait for approval, so nobody
 * files a return that is missing a payday without knowing.
 */
import Link from "next/link";

import type { LeftOutRun } from "@/lib/payroll/runs-in-books-core";

export function RunsNotCountedNote({ leftOut, waiting, form }: { leftOut: readonly LeftOutRun[]; waiting: readonly LeftOutRun[]; form: string }) {
  if (leftOut.length === 0 && waiting.length === 0) return null;
  const list = (runs: readonly LeftOutRun[]) => (
    <ul className="mt-2 list-disc space-y-1 pl-5">
      {runs.map((r) => (
        <li key={r.id}>
          <Link href={`/admin/payroll/${r.id}`} className="underline">
            {r.label}
          </Link>{" "}
          (paid {r.payDate}): {r.why}
        </li>
      ))}
    </ul>
  );
  return (
    <div role="alert" className="mt-3 rounded-[var(--admin-radius-sm)] border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-4 text-sm">
      {leftOut.length > 0 ? (
        <>
          <p className="font-semibold text-[var(--admin-danger)]">Do not file yet: not counted on this {form}</p>
          {list(leftOut)}
          <p className="mt-2">If people were paid from it, post it under Accounting, Pay Run. If it was a mistake, open it and void it.</p>
        </>
      ) : null}
      {waiting.length > 0 ? (
        <>
          <p className={`font-semibold text-[var(--admin-danger)]${leftOut.length > 0 ? " mt-3" : ""}`}>Do not file yet: counted here, but not final</p>
          {list(waiting)}
          <p className="mt-2">
            Approve it under{" "}
            <Link href="/admin/books/drafts" className="underline">
              Waiting to Post
            </Link>
            .
          </p>
        </>
      ) : null}
    </div>
  );
}
