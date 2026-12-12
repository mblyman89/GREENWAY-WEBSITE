/**
 * /admin/books/purchases   (BK16, bible D-34 / D-49)
 * Purchase-side gaps: inbound freight (Dr 60800 / Cr 30000 or 10200) and
 * accepted deliveries whose vendor bill is not in the books yet. Owner-only.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { BOOKS_CUTOVER } from "@/lib/accounting/freight-bill-core";
import { listUnbilledManifests } from "@/lib/accounting/purchase-books-service";
import { draftFreightAction, retryBillAction } from "./actions";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10";

export default async function BooksPurchasesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const unbilled = await listUnbilledManifests();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Purchases → books</h1>
        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Inbound freight is part of what the product cost (Reg. 1.471-3(b)), so it goes to 60800 Freight-In and stays deductible
          under 280E. Outbound shipping is not entered here. Below that are deliveries accepted since {BOOKS_CUTOVER} whose vendor bill
          is not in the books. Fix the reason shown (usually a missing unit cost or an unknown category on the manifest), then retry.
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Freight-in</h2>
        <form action={draftFreightAction} className="mt-3 flex flex-wrap items-end gap-2">
          <input name="reference" placeholder="Manifest / invoice #" required className={input} />
          <input name="carrier" placeholder="Carrier or vendor" required className={input} />
          <input type="date" name="bill_date" required className={input} />
          <input name="amount" placeholder="0.00" required className={`${input} w-28`} />
          <select name="paid_from" defaultValue="ap" className={input}>
            <option value="ap">Owed (Accounts Payable)</option>
            <option value="bank">Already paid from bank</option>
          </select>
          <button className={btn}>Draft freight</button>
        </form>
        <p className="mt-2 text-[11px] text-white/45">If you choose &quot;already paid from bank&quot;, match that bank debit to this journal on Bank matching. Don&apos;t also record it as a bank expense.</p>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Deliveries with no bill in the books ({unbilled.length})</h2>
        {unbilled.length === 0 ? <p className="mt-2 text-xs text-white/50">Every accepted delivery since {BOOKS_CUTOVER} has its bill in the books.</p> : (
          <table className="mt-3 w-full text-left text-xs text-white/75">
            <thead className="text-white/45"><tr><th className="py-1">Manifest</th><th>Vendor</th><th>Accepted</th><th>Why it was refused</th><th></th></tr></thead>
            <tbody>
              {unbilled.map((m) => (
                <tr key={m.id} className="border-t border-white/5 align-top">
                  <td className="py-2 font-mono"><a className="underline" href={`/admin/inventory/intake/${m.id}`}>{m.manifestNumber}</a></td>
                  <td>{m.vendor}</td>
                  <td className="font-mono">{m.acceptedAt ? m.acceptedAt.slice(0, 10) : "—"}</td>
                  <td className="max-w-md text-white/55">{m.lastRefusal ?? "No attempt recorded."}</td>
                  <td>
                    <form action={retryBillAction}>
                      <input type="hidden" name="manifest_id" value={m.id} />
                      <button className={btn}>Retry bill</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
