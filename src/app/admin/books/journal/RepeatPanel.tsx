/** The Repeating tab of the General Journal (GAPS-1). Server-rendered; every button is a plain form. */
import Link from "next/link";

import { formatCents } from "@/lib/accounting/financial-statements-core";
import type { AdvisorFinding } from "@/lib/accounting/journal-advisor-core";
import { dueRepeats, EVERY_LABELS, nextRepeatDate, type RepeatingEntry } from "@/lib/accounting/repeating-entries-core";
import { fmtDate, Pill } from "@/components/admin/books/HistoryBits";
import { addRepeatAction, changeRepeatAction, makeRepeatAction } from "./repeat-actions";
import type { AccountOption } from "./JournalEntryForm";

const FIELD = "mt-1 w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white";
const BTN = "rounded-lg border border-white/20 px-3 py-1.5 text-xs text-white/75 hover:text-white";
const GOLD = "rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black";

const amountOf = (e: RepeatingEntry) => e.lines.reduce((s, l) => s + Math.max(0, l.amountCents), 0);

export type RepeatCheck = { id: string; month: string; findings: readonly AdvisorFinding[]; codes: readonly string[] };

export function RepeatPanel({ entries, accounts, entities, today, check, ok, err }: {
  entries: readonly RepeatingEntry[];
  accounts: readonly AccountOption[];
  entities: readonly { code: string; label: string }[];
  today: string;
  check: RepeatCheck | null;
  ok?: string;
  err?: string;
}) {
  const due = dueRepeats(entries, today);
  const nameOf = (code: string) => accounts.find((a) => a.code === code)?.name ?? code;
  return (
    <div className="space-y-6 text-sm text-white">
      {err ? <p role="alert" className="rounded-xl border border-orange-400/50 bg-orange-400/10 p-3 text-orange-100">{err}</p> : null}
      {ok ? (
        <p role="status" className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-3 text-emerald-100">
          {ok} {ok.startsWith("Draft") ? <Link href="/admin/books/drafts" className="underline">Open Waiting to Post</Link> : null}
        </p>
      ) : null}

      <section>
        <h2 className="text-base font-semibold">Ready to make ({due.length})</h2>
        <p className="mt-1 text-xs text-white/55">Press the button and it becomes a draft. It counts in the books only after you approve it on Waiting to Post.</p>
        {due.length === 0 ? <p className="mt-3 rounded-xl border border-white/10 p-4 text-white/60">Nothing is waiting.</p> : null}
        <ul className="mt-3 space-y-2">
          {due.map((d) => {
            const asking = check?.id === d.entry.id && check.month === d.month ? check : null;
            return (
              <li key={`${d.entry.id}-${d.month}`} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="min-w-0 flex-1"><strong>{d.entry.name}</strong> <span className="text-white/55">{fmtDate(d.date)}</span></span>
                  <span className="font-semibold tabular-nums">{formatCents(amountOf(d.entry))}</span>
                  {asking ? null : (
                    <form action={makeRepeatAction}>
                      <input type="hidden" name="id" value={d.entry.id} /><input type="hidden" name="month" value={d.month} />
                      <button className={GOLD}>Make the draft</button>
                    </form>
                  )}
                  <form action={changeRepeatAction}>
                    <input type="hidden" name="id" value={d.entry.id} /><input type="hidden" name="month" value={d.month} />
                    <button name="what" value="skip" className={BTN}>Skip this one</button>
                  </form>
                </div>
                {asking ? (
                  <form action={makeRepeatAction} className="mt-3 rounded-lg border border-[var(--admin-gold)]/45 bg-[var(--admin-gold)]/[0.07] p-3">
                    <p className="font-semibold">Read this first</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-white/80">{asking.findings.map((f) => <li key={f.code}>{f.concern} {f.suggestion}</li>)}</ul>
                    <input type="hidden" name="id" value={d.entry.id} /><input type="hidden" name="month" value={d.month} />
                    {asking.codes.map((c) => <input key={c} type="hidden" name="ack" value={c} />)}
                    <button className={`${GOLD} mt-3`}>I have read it. Make the draft</button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="text-base font-semibold">Your repeating entries ({entries.length})</h2>
        {entries.length === 0 ? <p className="mt-2 text-white/60">None yet. Add rent, insurance or anything that is the same each time.</p> : null}
        <ul className="mt-3 space-y-2">
          {entries.map((e) => {
            const next = nextRepeatDate(e, today);
            return (
              <li key={e.id}>
                <details className="rounded-xl border border-white/10 bg-white/[0.02]">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-3">
                    <span className="min-w-0 flex-1 font-medium">{e.name}</span>
                    <span className="text-xs text-white/55">{EVERY_LABELS[e.every]}</span>
                    <Pill tone={next ? "green" : "grey"}>{next ? `Next ${fmtDate(next)}` : e.active ? "Finished" : "Stopped"}</Pill>
                    <span className="tabular-nums">{formatCents(amountOf(e))}</span>
                  </summary>
                  <div className="border-t border-white/10 p-3">
                    <ul className="space-y-1 text-xs text-white/75">
                      {e.lines.map((l, i) => (
                        <li key={i} className="flex justify-between gap-3">
                          <span>{l.accountCode} {nameOf(l.accountCode)}{l.description ? ` · ${l.description}` : ""}</span>
                          <span className="tabular-nums">{l.amountCents > 0 ? "Debit" : "Credit"} {formatCents(Math.abs(l.amountCents))}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-white/50">To change an amount, remove this one and add it again. Drafts already made are not touched.</p>
                    <form action={changeRepeatAction} className="mt-3 flex gap-2">
                      <input type="hidden" name="id" value={e.id} />
                      <button name="what" value={e.active ? "stop" : "start"} className={BTN}>{e.active ? "Stop for now" : "Start again"}</button>
                      <button name="what" value="remove" className={BTN}>Remove</button>
                    </form>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <details className="rounded-xl border border-white/10 bg-white/[0.02] p-4" open={entries.length === 0}>
        <summary className="cursor-pointer text-base font-semibold">Add a repeating entry</summary>
        <p className="mt-1 text-xs text-white/55">Don&rsquo;t add anything the bank feed, payroll, loans or depreciation screens already write, or it will be counted twice.</p>
        <form action={addRepeatAction} className="mt-3 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-white/60">Name<input name="name" required maxLength={80} placeholder="Office rent" className={FIELD} /></label>
            <label className="text-xs text-white/60">Which books<select name="entity" className={FIELD}>{entities.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></label>
            <label className="text-xs text-white/60">Note on the entry<input name="memo" maxLength={200} placeholder="Leave empty to use the name" className={FIELD} /></label>
            <label className="text-xs text-white/60">How often<select name="every" className={FIELD}>{([1, 3, 12] as const).map((n) => <option key={n} value={n}>{EVERY_LABELS[n]}</option>)}</select></label>
            <label className="text-xs text-white/60">Day of the month (31 = last day)<input name="day" type="number" min={1} max={31} defaultValue={1} required className={FIELD} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-white/60">First month<input name="start" type="month" defaultValue={today.slice(0, 7)} required placeholder="2027-01" className={FIELD} /></label>
              <label className="text-xs text-white/60">Last month<input name="end" type="month" placeholder="No end" className={FIELD} /></label>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead><tr className="text-left text-xs text-white/50"><th className="pb-1 font-medium">Account</th><th className="pb-1 font-medium">Debit</th><th className="pb-1 font-medium">Credit</th><th className="pb-1 font-medium">Line note</th></tr></thead>
              <tbody>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <tr key={i}>
                    <td className="pr-2"><select name="account" aria-label={`Line ${i + 1} account`} className={FIELD}><option value="">{i < 2 ? "Choose an account" : ""}</option>{accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select></td>
                    <td className="w-32 pr-2"><input name="debit" aria-label={`Line ${i + 1} debit`} inputMode="decimal" className={`${FIELD} text-right`} /></td>
                    <td className="w-32 pr-2"><input name="credit" aria-label={`Line ${i + 1} credit`} inputMode="decimal" className={`${FIELD} text-right`} /></td>
                    <td><input name="description" aria-label={`Line ${i + 1} note`} maxLength={200} className={FIELD} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className={GOLD}>Save it</button>
        </form>
      </details>
    </div>
  );
}
