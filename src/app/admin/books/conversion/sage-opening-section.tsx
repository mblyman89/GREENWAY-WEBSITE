/**
 * Bible 15 I-02: Sage's trial balance beside the document that proves each
 * opening amount. Each box stages one worksheet row through the same door as
 * the hand-entered form; Sage's own figure is never pre-filled.
 */
import { formatCents, BOOKS_OPENING_DATE } from "@/lib/accounting/cutover-core";
import { mapTies, type SageQuestion } from "@/lib/accounting/sage-opening-map-core";
import type { SagePaidView } from "@/lib/accounting/vendor-check-service";
import type { SageOpeningView } from "@/lib/accounting/sage-opening-map";
import { stageOpeningRowAction } from "./actions";

const INPUT = "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
const pacificDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(iso));

function Left({ title, rows }: { title: string; rows: readonly SageQuestion[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <ul className="space-y-2 text-sm text-white/65">
        {rows.map((q) => (
          <li key={q.id} className="rounded-xl border border-white/10 px-3 py-2">
            <span className="font-mono text-white/85">{q.id}</span> {q.name}: <span className="font-mono text-white/85">{formatCents(q.cents)}</span>. {q.why}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SageOpeningSection({ view, paid, entity, staged, locked }: { view: SageOpeningView; paid: SagePaidView | { error: string } | null; entity: string; staged: Readonly<Record<string, number>>; locked: boolean }) {
  return (
    <section id="sage-opening" className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h2 className="text-base font-semibold text-white">Opening balances from Sage, one account at a time</h2>
      {!view.ok ? (
        <p className="text-sm text-white/65">{view.message}</p>
      ) : entity === "personal" ? (
        <p className="text-sm text-white/65">Your personal accounts are in the same Sage file. They are not company books, so nothing is proposed from them.</p>
      ) : (
        <>
          <p className="text-sm text-white/60">
            From {view.fileName}. Sage&apos;s figure is shown to compare against. Type the amount from the document, because Sage has drifted.
            {pacificDay(view.uploadedAt) <= BOOKS_OPENING_DATE && " This is practice: upload the trial balance again after Sage is closed for December."}
          </p>
          {view.tieNote && <p className="text-sm text-white/60">{view.tieNote}</p>}
          {!mapTies(view.map) && <p className="text-sm text-[var(--admin-orange)]">These lines do not add up to the trial balance. Do not use this list until that is fixed.</p>}
          <ul className="space-y-3">
            {view.map.targets.map((t) => {
              const codes = t.code === "21000" ? ["21100", "21300", "21900"] : [t.code];
              const have = codes.filter((c) => c in staged);
              return (
                <li key={t.code} className="space-y-2 rounded-xl border border-white/10 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-white">{t.label} <span className="font-mono text-white/45">{codes.join(", ")}</span></span>
                    <span className="text-sm text-white/65">Sage says <span className="font-mono text-white/90">{formatCents(t.sageCents)}</span></span>
                  </div>
                  <p className="text-sm text-white/60">{t.proof}</p>
                  {t.code === "30000" && view.unpaidBillsCents !== null && (
                    <p className="text-sm text-white/60">
                      Sage&apos;s Aged Payables lists {formatCents(view.unpaidBillsCents)} of unpaid bills, {formatCents(Math.abs(view.unpaidBillsCents + t.sageCents))} away from the account.
                    </p>
                  )}
                  {t.code === "30000" && paid && ("error" in paid ? (
                    <p className="text-sm text-[var(--admin-orange)]">The bank&apos;s checks could not be compared: {paid.error}</p>
                  ) : paid.listed > 0 && (
                    <div className="space-y-1 text-sm text-white/75">
                      <p>
                        The bank paid a check for exactly the amount of {paid.paidCount} of those {paid.listed} bills, {formatCents(paid.paidCents)} in all. They look paid but never marked paid in Sage. That leaves {paid.open.length} {paid.open.length === 1 ? "bill" : "bills"}, {formatCents(paid.openCents)}, that may still be owed.
                      </p>
                      <details>
                        <summary className="cursor-pointer">The {paid.open.length} without a check</summary>
                        <ul className="mt-1 space-y-0.5">
                          {paid.open.map((b) => <li key={b.key}>{b.vendor}, invoice {b.ref}: <span className="font-mono">{formatCents(b.openCents)}</span></li>)}
                        </ul>
                      </details>
                    </div>
                  ))}
                  {t.warnings.map((w) => <p key={w} className="text-sm text-[var(--admin-orange)]">{w}</p>)}
                  <details className="text-sm text-white/55">
                    <summary className="cursor-pointer">{t.lines.length} Sage {t.lines.length === 1 ? "account" : "accounts"}</summary>
                    <ul className="mt-1 space-y-0.5">
                      {t.lines.map((l) => <li key={l.id}><span className="font-mono">{l.id}</span> {l.name}: <span className="font-mono">{formatCents(l.cents)}</span></li>)}
                    </ul>
                  </details>
                  {have.length > 0 && <p className="text-sm text-emerald-200">On the worksheet: {have.map((c) => `${c} ${formatCents(staged[c])}`).join(", ")}</p>}
                  {!locked && have.length < codes.length && (
                    <form action={stageOpeningRowAction} className="flex flex-wrap gap-2">
                      <input type="hidden" name="entity" value={entity} />
                      <input type="hidden" name="evidence_kind" value={t.evidence} />
                      {codes.length === 1 ? <input type="hidden" name="account_code" value={t.code} /> : (
                        <select name="account_code" aria-label="Account" className={INPUT}>
                          {codes.filter((c) => !have.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      )}
                      <input name="amount" required inputMode="decimal" placeholder="Amount on the document" aria-label={`Amount for ${t.label}`} className={INPUT} />
                      <select name="side" defaultValue={t.side} aria-label="Side" className={INPUT}>
                        <option value="debit">Debit</option>
                        <option value="credit">Credit</option>
                      </select>
                      <input name="evidence_ref" required minLength={3} placeholder="Which document" aria-label="Which document" className={INPUT} />
                      <button className="rounded-lg bg-[var(--admin-accent)]/20 px-3 py-2 text-sm text-white">Add to worksheet</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
          <Left title="Needs an answer first" rows={view.map.questions} />
          <Left title="Stays behind in Sage" rows={view.map.retired} />
          <div className="space-y-1 text-sm text-white/60">
            {view.map.inventory.lines.length > 0 && (
              <p>Inventory: Sage says <span className="font-mono">{formatCents(view.map.inventory.cents)}</span>. It is not used. Your shelf, at cost, is approved under Opening inventory.</p>
            )}
            <p>
              Owner equity in Sage is <span className="font-mono">{formatCents(view.map.equity.cents)}</span>, and this year&apos;s sales and expenses so far net to <span className="font-mono">{formatCents(view.map.yearSoFar.cents)}</span>.
              {" "}Neither is typed in. Equity is what is left after the rows above are proved, and your CPA compares it with the tax return.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
