/**
 * /admin/books/loans   (BK14, bible D-44)
 * Loans kept on /admin/loans, carried into the books: each recorded payment
 * (principal / interest / escrow split as the lender stated it) and any new
 * loan received after cutover. Owner-only; drafts only.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { listLoanPayments, listLoans } from "@/lib/loans/loan-store";
import { formatCents } from "@/lib/accounting/cutover-core";
import { booksStartDay } from "@/lib/accounting/books-start";
import { draftLoanDrawAction, draftLoanPaymentAction } from "./actions";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10";

function EntitySelect() {
  return (
    <select name="entity" defaultValue="greenway" className={input}>
      <option value="greenway">Greenway</option>
      <option value="atm">ATM</option>
      <option value="landholding">Landholding</option>
    </select>
  );
}

export default async function BooksLoansPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const booksStart = await booksStartDay();
  const loans = (await listLoans()).filter((l) => l.active);
  const withPayments = await Promise.all(loans.map(async (l) => ({ loan: l, payments: (await listLoanPayments(l.id)).filter((p) => p.paidDate >= booksStart) })));
  const split = (v: number | null) => (v == null ? "—" : formatCents(v));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Loans → books</h1>
        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Loans and payments are kept on the Loans page. Here each payment since {booksStart} becomes a draft: Dr 34000
          principal, Dr 85010 interest, Dr 12200 escrow, credit the bank that paid (the store&apos;s 10200, or 10300 for the ATM business; for landholding the store pays and is owed it back on 36000). Enter the split from the lender&apos;s statement on the
          Loans page first; nothing is estimated. Loans that existed before {booksStart} come in through the opening balance.
          The ATM cash loan is not here (it is booked between your businesses through 36000).
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}
      {withPayments.length === 0 ? <p className="text-sm text-white/50">No active loans on the Loans page.</p> : null}

      {withPayments.map(({ loan, payments }) => (
        <section key={loan.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="text-sm font-semibold text-white">{loan.name}</h2>
          <table className="mt-3 w-full text-left text-xs text-white/75">
            <thead className="text-white/45"><tr><th className="py-1">Paid</th><th>Amount</th><th>Principal</th><th>Interest</th><th>Escrow</th><th>Fees</th><th></th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-t border-white/5">
                  <td className="py-2 font-mono">{p.paidDate}</td>
                  <td className="font-mono">{formatCents(p.amountCents)}</td>
                  <td className="font-mono">{split(p.principalCents)}</td>
                  <td className="font-mono">{split(p.interestCents)}</td>
                  <td className="font-mono">{split(p.escrowCents)}</td>
                  <td className="font-mono">{split(p.feesCents)}</td>
                  <td>
                    <form action={draftLoanPaymentAction} className="flex gap-1">
                      <input type="hidden" name="loan_id" value={loan.id} />
                      <input type="hidden" name="payment_id" value={p.id} />
                      <EntitySelect />
                      <button className={btn}>Draft</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form action={draftLoanDrawAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-white/5 pt-3">
            <span className="text-xs text-white/50">New loan money received after {booksStart}:</span>
            <input type="hidden" name="loan_id" value={loan.id} />
            <EntitySelect />
            <input type="date" name="received_on" required className={input} />
            <input name="amount" placeholder="0.00" required className={`${input} w-28`} />
            <button className={btn}>Draft loan received</button>
          </form>
        </section>
      ))}
    </div>
  );
}
