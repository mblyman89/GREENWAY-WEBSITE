/** GW-099: paper checks the bank paid, and the bills each one paid. */
import Link from "next/link";
import { formatCents } from "@/lib/accounting/cutover-core";
import type { VendorCheckBoard } from "@/lib/accounting/vendor-check-service";
import { fileSuggestedChecksAction, fileVendorCheckAction } from "./actions";

const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-sm font-semibold text-white hover:bg-white/10";
const PATH = "/admin/books/vendor-payments";

export function ChecksSection({ board, picked }: { board: VendorCheckBoard; picked: string | null }) {
  const sure = board.checks.filter((c) => c.suggested);
  const open = board.checks.filter((c) => !c.suggested);
  const sum = (xs: typeof board.checks) => xs.reduce((s, c) => s + c.check.amountCents, 0);
  const chosen = picked ? board.checks.find((c) => c.check.transactionId === picked) ?? null : null;
  const pickable = chosen
    ? board.bills.filter((b) => b.openCents > 0).sort((a, b) => Number(b.openCents === chosen.check.amountCents) - Number(a.openCents === chosen.check.amountCents) || a.vendor.localeCompare(b.vendor) || a.ref.localeCompare(b.ref))
    : [];
  return (
    <section id="checks" className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div>
        <h2 className="text-base font-semibold text-white">Paper checks</h2>
        <p className="mt-1 max-w-3xl text-sm text-white/60">
          Checks the bank has paid since {board.booksStart} that are not tied to a bill yet: {board.checks.length}, for {formatCents(sum(board.checks))}. {board.filed > 0 && `${board.filed} more are already done.`}
        </p>
      </div>

      {chosen && (
        <form action={fileVendorCheckAction} className="space-y-3 rounded-xl border border-[var(--admin-accent)]/40 p-4">
          <input type="hidden" name="transaction_id" value={chosen.check.transactionId} />
          <h3 className="text-sm font-semibold text-white">Check {chosen.check.number}, {formatCents(chosen.check.amountCents)}, paid {chosen.check.date}</h3>
          <p className="text-sm text-white/60">Tick every bill it paid. They must be one vendor&apos;s and add up to the check. If it paid part of one bill, tick only that bill.</p>
          {pickable.length === 0 ? <p className="text-sm text-white/60">There are no open bills.</p> : (
            <ul className="max-h-96 space-y-1 overflow-y-auto">
              {pickable.map((b) => (
                <li key={b.key}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-white/80 hover:bg-white/5">
                    <input type="checkbox" name="bill" value={b.key} className="h-4 w-4" />
                    <span className="flex-1">{b.vendor}, invoice {b.ref}{b.from === "sage" ? " (from Sage)" : `, ${b.date}`}</span>
                    <span className="font-mono">{formatCents(b.openCents)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button className={btn} disabled={pickable.length === 0}>File as a draft</button>
            <Link href={`${PATH}#checks`} className={btn}>Cancel</Link>
          </div>
        </form>
      )}

      {sure.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">The amount matches only one way ({sure.length}, {formatCents(sum(sure))})</h3>
            <form action={fileSuggestedChecksAction}><button className={btn}>File all {sure.length} as drafts</button></form>
          </div>
          <ul className="divide-y divide-white/5 text-sm text-white/75">
            {sure.map(({ check, suggested }) => (
              <li key={check.transactionId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="font-mono">{check.number}</span>
                <span className="font-mono text-white/55">{check.date}</span>
                <span className="flex-1">{suggested![0].vendor}, {suggested!.length === 1 ? "invoice" : "invoices"} {suggested!.map((b) => b.ref).join(", ")}{suggested![0].from === "sage" && " (from Sage)"}</span>
                <span className="font-mono text-white">{formatCents(check.amountCents)}</span>
                <Link href={`${PATH}?check=${encodeURIComponent(check.transactionId)}#checks`} className="text-sm underline underline-offset-2">Change</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {open.length > 0 && (
        <details className="space-y-2" open={sure.length === 0}>
          <summary className="cursor-pointer text-sm font-semibold text-white">You need to say what these paid ({open.length}, {formatCents(sum(open))})</summary>
          <p className="text-sm text-white/60">If a check was not for a vendor bill (rent, a paycheck, a tax), file it on <Link href="/admin/books/bank?tab=charges" className="underline underline-offset-2">Bank charges</Link> instead.</p>
          <ul className="divide-y divide-white/5 text-sm text-white/75">
            {open.map(({ check }) => (
              <li key={check.transactionId} className="flex items-center gap-4 py-2">
                <span className="font-mono">{check.number}</span>
                <span className="flex-1 font-mono text-white/55">{check.date}</span>
                <span className="font-mono text-white">{formatCents(check.amountCents)}</span>
                <Link href={`${PATH}?check=${encodeURIComponent(check.transactionId)}#checks`} className="underline underline-offset-2">Pick bills</Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {board.checks.length === 0 && <p className="text-sm text-white/60">Every check is tied to a bill or already filed.</p>}
    </section>
  );
}
