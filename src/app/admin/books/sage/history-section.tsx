/**
 * SH1: "Learned from your Sage history" — top of tab 4 · Mappings. Suggestions from the uploaded
 * Sage Payments / Receipts / Employee List matched against our bank lines and employees.
 * Everything is pre-ticked only when the evidence is strong; nothing is saved until Approve.
 */
import { loadHistoryReport } from "@/lib/accounting/sage-history";
import { applyHistoryAction } from "./actions";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";

export async function HistorySection() {
  let rep: Awaited<ReturnType<typeof loadHistoryReport>>;
  try {
    rep = await loadHistoryReport();
  } catch (e) {
    return <section className={box}><h3 className="font-semibold">Learned from your Sage history</h3><p className="text-sm text-amber-300">Could not read the history: {e instanceof Error ? e.message : String(e)}</p></section>;
  }
  const newRules = rep.rules.filter((r) => !r.existing);
  const nothing = rep.cash.length === 0 && newRules.length === 0 && rep.payroll.length === 0;
  return (
    <section className={`${box} space-y-3 text-sm`}>
      <h3 className="font-semibold">Learned from your Sage history</h3>
      <p className="text-xs text-[var(--admin-text-muted)]">
        Read from your uploads on tab 2 ({[rep.sources.payments, rep.sources.receipts, rep.sources.employees].filter(Boolean).join(", ") || "none yet"}).
        {rep.total ? ` ${rep.matched} of ${rep.total} Sage payments and receipts matched a bank line by amount and date.` : ""} Tick what is right and press Approve. Nothing is saved before that.
      </p>
      {nothing ? <p>No new suggestions. Upload the Sage Payments, Receipts and Employee List exports on tab 2 to get them.</p> : (
        <form action={applyHistoryAction} className="space-y-4">
          {rep.cash.length ? (
            <div>
              <h4 className="font-semibold">Which Sage cash account each bank is</h4>
              <table className="w-full text-xs"><tbody>
                {rep.cash.map((c) => (
                  <tr key={c.accountId} className="border-t border-[var(--admin-border)]">
                    <td className="w-6"><input type="checkbox" name="cash" value={c.accountId} defaultChecked={!c.current && c.share >= 90} /></td>
                    <td>{c.label}</td><td className="font-mono">{c.sageCash}</td>
                    <td className="text-[var(--admin-text-muted)]">{c.matches} matches · {c.share}% agree{c.current ? ` · now ${c.current}` : ""}</td>
                  </tr>
                ))}
              </tbody></table>
            </div>
          ) : null}
          {newRules.length ? (
            <div>
              <h4 className="font-semibold">Bank rules ({newRules.length}): how you already code these merchants in Sage</h4>
              <p className="text-xs text-[var(--admin-text-muted)]">Saved rules pre-fill tab 5 · Bank lines. Rules without a vendor still code the account.</p>
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-xs">
                  <thead><tr className="text-left"><th></th><th>Merchant (bank)</th><th>In/out</th><th>Sage vendor</th><th>G/L</th><th>Seen</th></tr></thead>
                  <tbody>
                    {newRules.map((r) => (
                      <tr key={`${r.merchantKey}|${r.direction}`} className="border-t border-[var(--admin-border)]">
                        <td><input type="checkbox" name="rule" value={`${r.merchantKey}|${r.direction}`} defaultChecked={r.times >= 2 && r.share >= 75} /></td>
                        <td>{r.example}</td><td>{r.direction}</td>
                        <td>{r.sageVendorId ? `${r.sageVendorId}${r.vendorName ? "" : " (not linked: tab 3)"}` : "—"}</td>
                        <td className="font-mono">{r.gl}</td>
                        <td>{r.times}× · {r.share}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
          {rep.payroll.length ? (
            <div>
              <h4 className="font-semibold">Payroll accounts already set in Sage (fills tab 4b)</h4>
              <p className="text-xs text-[var(--admin-text-muted)]">From each person&apos;s Employee Fields and Company Fields in your Sage Employee List. Approving also saves their Sage Employee ID if it is blank.</p>
              <table className="w-full text-xs"><tbody>
                {rep.payroll.map((p) => (
                  <tr key={p.employeeId} className="border-t border-[var(--admin-border)]">
                    <td className="w-6"><input type="checkbox" name="emp" value={p.employeeId} defaultChecked /></td>
                    <td>{p.name}</td><td className="font-mono">{p.sage.id}</td>
                    <td className="text-[var(--admin-text-muted)]">{p.sage.accounts.length} fields · wages to {p.sage.accounts.find((a) => a.field_key === "gross")?.expense_account ?? "?"}</td>
                  </tr>
                ))}
              </tbody></table>
            </div>
          ) : null}
          <button className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500">Approve ticked suggestions</button>
        </form>
      )}
      {rep.payLevels ? <p className="text-xs">Pay levels in your Sage: {rep.payLevels}. Time tickets use level 1 (set on tab 3).</p> : null}
      {rep.otherFields.length ? <p className="text-xs text-[var(--admin-text-muted)]">Other Sage payroll fields we leave to Sage: {rep.otherFields.join(", ")}.</p> : null}
    </section>
  );
}
