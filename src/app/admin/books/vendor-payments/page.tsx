/**
 * /admin/books/vendor-payments   (BK15, bible D-36)
 * Vendor payments recorded on the payables / ACH screens, carried into the
 * books: Dr 30000 AP / Cr 10200 bank (10100 vault for cash). Owner-only;
 * drafts only. The bill must already be in the books.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { formatCents } from "@/lib/accounting/cutover-core";
import { booksStartDay } from "@/lib/accounting/books-start";
import { listVendorPaymentsForBooks } from "@/lib/accounting/vendor-payment-service";
import { readVendorChecks } from "@/lib/accounting/vendor-check-service";
import { draftVendorPaymentAction } from "./actions";
import { ChecksSection } from "./checks-section";

export const dynamic = "force-dynamic";

const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10";

export default async function BooksVendorPaymentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; check?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const booksStart = await booksStartDay();
  const [rows, board] = await Promise.all([listVendorPaymentsForBooks(), readVendorChecks()]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Vendor payments → books</h1>
        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Each vendor payment recorded since {booksStart} becomes a draft: Dr 30000 Accounts Payable, Cr 10200 bank (10100
          vault for cash, 33000 for the shop card). The bill has to be in the books first. When the payment later shows in the bank or card feed,
          match it to this journal on Bank matching. Do not also record it as a bank expense, or the cost is counted twice.
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}
      <ChecksSection board={board} picked={sp.check ?? null} />
      <h2 className="text-base font-semibold text-white">Payments made in this system</h2>
      {rows.length === 0 ? <p className="text-sm text-white/50">No vendor payments recorded since {booksStart}.</p> : (
        <table className="w-full text-left text-xs text-white/75">
          <thead className="text-white/45"><tr><th className="py-1">Paid</th><th>Vendor</th><th>Manifest or invoice</th><th>Method</th><th>Amount</th><th>Bill</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/5">
                <td className="py-2 font-mono">{r.paidDate}</td>
                <td>{r.vendorName}</td>
                <td className="font-mono">{r.manifestNumber}</td>
                <td>{r.method}</td>
                <td className="font-mono">{formatCents(r.amountCents)}</td>
                <td>{r.billInBooks ? "in books" : "not yet"}</td>
                <td>
                  {r.paymentInBooks ? <span className="text-emerald-300">in books</span> : (
                    <form action={draftVendorPaymentAction}>
                      <input type="hidden" name="payment_id" value={r.id} />
                      <button className={btn} disabled={!r.billInBooks}>Draft</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
