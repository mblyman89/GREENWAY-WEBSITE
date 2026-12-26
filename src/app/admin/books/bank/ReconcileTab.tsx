/**
 * src/app/admin/books/bank/ReconcileTab.tsx   (GW-039)
 *
 * One statement at a time: pick the account and the closing date, type the
 * closing balance, read why it differs, sign off when it agrees. Picking is a
 * plain GET, so looking never writes.
 */
import { formatCents } from "@/lib/accounting/bank-match-core";
import { dayBefore, groupItems, lastMonthEnd, REAL_BOOKS_START, recView, SHOWN_PER_GROUP, type RecView } from "@/lib/accounting/bank-reconcile-core";
import { loadReconcile, type ReconcileScreen } from "@/lib/accounting/bank-reconcile-service";
import { pacificToday } from "@/lib/reports/timezone";
import { runReconcileAction, signOffReconcileAction } from "./actions";

const field = "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
const card = "rounded-2xl border border-white/10 bg-white/[0.02] p-5";
const quiet = "rounded-lg border border-white/15 px-3 py-2 text-sm text-white/75 transition hover:bg-white/5";
const strong = "rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-semibold text-black";
const TONE: Record<RecView["tone"], string> = { done: "text-emerald-300", ready: "text-emerald-300", work: "text-[var(--admin-orange)]" };

export default async function ReconcileTab(props: { bankAccount?: string; day?: string }) {
  let data: ReconcileScreen;
  try {
    data = await loadReconcile(props.bankAccount, props.day);
  } catch (e) {
    return <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">{e instanceof Error ? e.message : "This could not be read. Try again."}</p>;
  }
  const { accounts, cutover, history, picked } = data;
  const lastEnd = lastMonthEnd(pacificToday());
  const usual = lastEnd < dayBefore(cutover) ? dayBefore(cutover) : lastEnd;
  const view = picked?.saved ? recView(picked.saved, picked.account.isCard, picked.openingPosted) : null;
  const groups = picked ? groupItems(picked.items) : [];
  // Ledger cents are shown the way the statement prints them: a card charge is a plain number.
  const show = (c: number) => formatCents(picked?.account.isCard ? 0 - c : c);

  return (
    <div className="space-y-6">
      {cutover < REAL_BOOKS_START ? (
        <p className="rounded-xl border border-sky-400/25 bg-sky-400/[0.05] p-3 text-sm text-white/75">
          November and December are practice, so nothing here has to agree yet. The first real statement is the one that closes on 12/31/2026. It proves the opening balance.
        </p>
      ) : null}

      <section className={card}>
        <h2 className="text-sm font-semibold text-white/90">1. Pick the statement</h2>
        <form method="get" action="/admin/books/bank" className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value="reconcile" />
          <label className="flex flex-col gap-1 text-xs text-white/60">
            Account
            <select name="bank_account" required defaultValue={picked?.account.accountId ?? ""} className={field}>
              <option value="" disabled>Choose one</option>
              {accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.label} ({a.books})</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-white/60">
            Closing date on the statement
            <input type="date" name="day" required min={dayBefore(cutover)} defaultValue={props.day ?? usual} className={field} />
          </label>
          <button className={quiet}>Open</button>
        </form>
        {picked?.problem ? <p className="mt-3 text-sm text-[var(--admin-orange)]">{picked.problem}</p> : null}
      </section>

      {picked && !picked.problem ? (
        <section className={card}>
          <h2 className="text-sm font-semibold text-white/90">2. Compare {picked.account.label} with its {picked.day} statement</h2>
          <form action={runReconcileAction} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="bank_account" value={picked.account.accountId} />
            <input type="hidden" name="day" value={picked.day} />
            <label className="flex flex-col gap-1 text-xs text-white/60">
              {picked.account.isCard ? "New balance (what you owe)" : "Closing balance"}
              <input name="closing" required inputMode="decimal" placeholder="12,345.67" defaultValue={picked.saved ? show(picked.saved.closingCents) : ""} className={field} />
            </label>
            <button className={strong}>{picked.saved ? "Compare again" : "Compare"}</button>
          </form>

          {view && picked.saved ? (
            <div className="mt-5 space-y-3">
              <p className={`text-base font-semibold ${TONE[view.tone]}`}>{view.headline}</p>
              <p className="max-w-3xl text-sm text-white/70">{view.next}</p>
              <table className="text-sm text-white/75">
                <tbody>
                  {view.lines.map((l) => (
                    <tr key={l.label} className="last:font-semibold">
                      <th scope="row" className="py-1 pr-8 text-left font-normal">{l.label}</th>
                      <td className="text-right tabular-nums">{formatCents(l.cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {view.canSign ? (
                <form action={signOffReconcileAction} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={picked.saved.id} />
                  <input type="hidden" name="bank_account" value={picked.account.accountId} />
                  <input type="hidden" name="day" value={picked.day} />
                  <label className="flex flex-col gap-1 text-xs text-white/60">
                    Note (optional)
                    <input name="notes" maxLength={500} className={`${field} w-72`} />
                  </label>
                  <button className={strong}>Sign off</button>
                </form>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {picked && !picked.problem ? (
        <section className={card}>
          <h2 className="text-sm font-semibold text-white/90">3. Why the books and the bank differ on {picked.day}</h2>
          {groups.length === 0 ? <p className="mt-2 text-sm text-emerald-300">Every line is in both.</p> : null}
          <div className="mt-3 space-y-3">
            {groups.map((g) => (
              <details key={g.why} open={g.mustFix} className="rounded-xl border border-white/10 p-3">
                <summary className={`cursor-pointer text-sm ${g.mustFix ? "text-[var(--admin-orange)]" : "text-white/85"}`}>
                  {g.title}: {g.count} ({show(g.cents)})
                </summary>
                <p className="mt-2 max-w-3xl text-sm text-white/60">{g.help}</p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-sm text-white/75">
                    <thead className="text-xs text-white/45">
                      <tr><th className="py-1.5 pr-3 font-medium">Date</th><th className="pr-3 font-medium">What</th><th className="text-right font-medium">Amount</th></tr>
                    </thead>
                    <tbody>
                      {g.items.map((i) => (
                        <tr key={i.itemId} className="border-t border-white/5">
                          <td className="whitespace-nowrap py-1.5 pr-3">{i.date}</td>
                          <td className="pr-3">{i.label}</td>
                          <td className="text-right tabular-nums">{show(i.cents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {g.count > SHOWN_PER_GROUP ? <p className="mt-2 text-xs text-white/50">Showing the first {SHOWN_PER_GROUP} of {g.count}. The total counts all of them.</p> : null}
              </details>
            ))}
          </div>
        </section>
      ) : null}

      <section className={card}>
        <h2 className="text-sm font-semibold text-white/90">Statements so far</h2>
        {history.length === 0 ? <p className="mt-2 text-sm text-white/60">None yet.</p> : (
          <ul className="mt-2 space-y-1 text-sm text-white/75">
            {history.map((h) => (
              <li key={h.id}>
                <a className="underline decoration-white/25 underline-offset-2" href={`/admin/books/bank?tab=reconcile&bank_account=${encodeURIComponent(h.accountId)}&day=${h.periodEnd}`}>
                  {accounts.find((a) => a.accountId === h.accountId)?.label ?? "An account no longer in use"}, {h.periodEnd}
                </a>
                {": "}
                {h.signedOffAt ? "signed off" : h.differenceCents !== 0 ? `off by ${formatCents(Math.abs(h.differenceCents))}` : h.unrecorded > 0 ? `${h.unrecorded} without an entry` : "agrees, waiting for sign-off"}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
