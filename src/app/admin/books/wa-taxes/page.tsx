/**
 * /admin/books/wa-taxes   (BK10, bible F-02 / F-05)
 *
 * The Washington DOR combined excise return, as it touches the books:
 *   1. Accrue the month's B&O (Greenway's own tax, an expense) -> drafts.
 *   2. Record the ACH to WA DOR from the filed return -> draft (or an
 *      intercompany pair when the return carries the ATM entity's B&O).
 * Owner-only. Nothing here posts; drafts are posted from Waiting to Post.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { previewMonth } from "@/lib/accounting/wa-dor-service";
import { formatCents } from "@/lib/accounting/cutover-core";
import { pacificToday } from "@/lib/reports/timezone";
import { accrueBoAction, fileDorPaymentAction } from "./actions";
import { loadTaxRateReport } from "@/lib/accounting/tax-rate-verification";
import { TaxRateCheckPanel } from "@/components/admin/settings/TaxRateCheckPanel";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-sm font-bold text-white hover:bg-white/10";

function defaultMonth(): string {
  const [y, m] = pacificToday().split("-").map(Number);
  const pm = m === 1 ? 12 : m - 1;
  const py = m === 1 ? y - 1 : y;
  return `${py}-${String(pm).padStart(2, "0")}`;
}

export default async function WaTaxesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; ok?: string; error?: string }>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : defaultMonth();
  const [y, m] = month.split("-").map(Number);

  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }

  const [preview, rateReport] = await Promise.all([
    previewMonth(y, m).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
    loadTaxRateReport(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">WA taxes (DOR)</h1>
        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Two steps each month. First accrue B&amp;O, which is Greenway&apos;s own tax and an expense (sales tax is trust
          money and is already booked to 32100 with every sale). Then, once you have paid DOR, record the payment from the
          filed return so 32100 and 32200 are cleared. Both create drafts you post from Waiting to Post.
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}

      <TaxRateCheckPanel report={rateReport} />
      <p className="-mt-3 text-xs text-white/45">
        Rates are changed in <a href="/admin/settings/tax" className="underline">Settings → Tax</a>. A month accrued after a scheduled change (e.g. December 2026 accrued in January 2027) still uses the rate in law for that month.
      </p>

      <form className="flex items-end gap-2">
        <label className="text-xs text-white/60">
          Return month
          <input type="month" name="month" defaultValue={month} className={`${input} ml-2`} />
        </label>
        <button className={btn}>Show</button>
      </form>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">1. Accrue B&amp;O for {month}</h2>
        {"error" in preview ? (
          <p className="mt-2 text-sm text-[var(--admin-orange)]">The month could not be read: {preview.error}</p>
        ) : (
          <>
            <div className="mt-3 grid gap-3 sm:grid-cols-3 text-sm text-white/75">
              <p>Retailing B&amp;O (Greenway): <span className="font-mono text-white">{formatCents(preview.retailingTaxCents)}</span></p>
              <p>Service B&amp;O (ATM surcharge): <span className="font-mono text-white">{formatCents(preview.serviceTaxCents)}</span></p>
              <p>Sales before returns: <span className="font-mono text-white">{formatCents(preview.grossSalesCents)}</span></p>
              <p>Returns to deduct (before tax): <span className="font-mono text-white">{formatCents(preview.returnsCents)}</span> and <span className="font-mono text-white">{formatCents(preview.returnsSalesTaxCents)}</span> of sales tax</p>
              <p>Sales tax to pay (after returns): <span className="font-mono text-white">{formatCents(preview.salesTaxCollectedCents)}</span></p>
            </div>
            {preview.problems.map((p) => (
              <p key={p} className="mt-2 text-xs text-[var(--admin-gold)]">{p}</p>
            ))}
            <form action={accrueBoAction} className="mt-3">
              <input type="hidden" name="month" value={month} />
              <button className={btn}>Draft the B&amp;O accrual</button>
              <span className="ml-3 text-xs text-white/45">Dr 75040 / Cr 32200 per entity. Pressing twice changes nothing.</span>
            </form>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">2. Record the DOR payment for the {month} return</h2>
        <p className="mt-1 text-xs text-white/50">
          Enter the amounts exactly as filed on the return. The total should equal the WA DEPT REVENUE line on the bank.
        </p>
        <form action={fileDorPaymentAction} className="mt-3 grid gap-2 sm:grid-cols-3">
          <input type="hidden" name="month" value={month} />
          <label className="text-xs text-white/60">Retail sales tax (state + local)<input name="sales_tax" placeholder="0.00" className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-white/60">B&amp;O retailing (Greenway)<input name="bo_greenway" placeholder="0.00" className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-white/60">B&amp;O service (ATM)<input name="bo_atm" placeholder="0.00" className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-white/60">Date paid<input type="date" name="paid_at" required className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-white/60">DOR confirmation #<input name="confirmation" required minLength={3} className={`${input} mt-1 w-full`} /></label>
          <div className="flex items-end"><button className={btn}>Draft the DOR payment</button></div>
        </form>
      </section>
    </div>
  );
}
