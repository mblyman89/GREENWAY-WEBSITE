/**
 * Clean-up round, owner: "taxes are scary for me, so let's go slow and read
 * everything, check everything, verify and validate everything".
 *
 * A pay line with no per-tax detail is left out of a return, never counted as
 * zero. Left out quietly, the quarter looks whole when it is not. This says so,
 * in the same words on every form that can leave a line out.
 */
import Link from "next/link";

export function LinesLeftOutNote({ count, form }: { count: number; form: string }) {
  if (count <= 0) return null;
  return (
    <div role="alert" className="mt-3 rounded-[var(--admin-radius-sm)] border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-4 text-sm">
      <p className="font-semibold text-[var(--admin-danger)]">
        Do not file yet: {count === 1 ? "1 pay line is" : `${count} pay lines are`} missing from this {form}
      </p>
      <p className="mt-1">
        {count === 1 ? "It has" : "They have"} no tax detail saved, so {count === 1 ? "it was" : "they were"} left out instead of
        counted as zero. The totals here are too low.
      </p>
      <p className="mt-2">
        Open <Link href="/admin/books/pay-run" className="underline">Pay Run</Link>, find the runs for this quarter and check that
        every person has taxes on their line. Then come back and reload this page.
      </p>
    </div>
  );
}
