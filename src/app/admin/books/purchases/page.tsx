/**
 * /admin/books/purchases   (BK16, bible D-34 / D-49)
 * Purchase-side gaps: inbound freight (Dr 60800 / Cr 30000 or 10200) and
 * accepted deliveries whose vendor bill is not in the books yet. Owner-only.
 *
 * books-overhaul (2026-12-13): tabs. "Bills to fix" lists only deliveries that
 * really need action, with a one-line reason (the stored refusal repeated a
 * paragraph per lot — up to 17k chars a row). Free-sample deliveries, whose
 * refusal is CORRECT (nothing owed), move to "No bill due". Freight and the
 * explanation get their own tabs.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { booksStartDay } from "@/lib/accounting/books-start";
import { listUnbilledManifests } from "@/lib/accounting/purchase-books-service";
import { summariseBillRefusal } from "@/lib/accounting/bill-refusal-summary-core";
import { PageTabs } from "@/components/admin/ui/PageTabs";
import { HelpProse } from "@/components/admin/books/HelpProse";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";
import { draftFreightAction, retryBillAction } from "./actions";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10";

export default async function BooksPurchasesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const booksStart = await booksStartDay();
  const unbilled = (await listUnbilledManifests()).map((m) => ({ ...m, summary: summariseBillRefusal(m.lastRefusal) }));
  const toFix = unbilled.filter((m) => !m.summary.noBillDue);
  const noBill = unbilled.filter((m) => m.summary.noBillDue);

  const tabs: TabSpec[] = [
    { key: "bills", label: "Bills to fix", count: toFix.length, attention: toFix.length > 0 },
    { key: "nobill", label: "No bill due", count: noBill.length },
    { key: "freight", label: "Freight-in" },
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, tabs[0].key);

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-white">Purchases → books</h1>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}

      <PageTabs base="/admin/books/purchases" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Page sections" />

      {tab === "bills" ? (
        <section>
          {toFix.length === 0 ? (
            <p className="text-sm text-white/55">Every accepted delivery since {booksStart} has its bill in the books.</p>
          ) : (
            <>
              <p className="mb-3 text-xs text-white/50">
                Accepted since {booksStart}, bill not in the books. The reason shown is from the last attempt — if the cause has
                since been fixed, <b>Retry bill</b> writes the bill as a draft.
              </p>
              <ManifestTable rows={toFix} retry />
            </>
          )}
        </section>
      ) : null}

      {tab === "nobill" ? (
        <section>
          <p className="mb-3 text-xs text-white/50">Deliveries where no bill is owed (every lot a free trade sample). Nothing to do — listed for the record.</p>
          {noBill.length === 0 ? <p className="text-sm text-white/55">None.</p> : <ManifestTable rows={noBill} retry={false} />}
        </section>
      ) : null}

      {tab === "freight" ? (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="text-sm font-semibold text-white">Draft a freight-in bill</h2>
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
          <p className="mt-2 text-[11px] text-white/45">Paid from bank? Match that bank debit to this journal on Bank matching — don&apos;t also record it as a bank expense.</p>
        </section>
      ) : null}

      {tab === "help" ? (
        <HelpProse>
          <p>
            Inbound freight is part of what the product cost (Reg. 1.471-3(b)), so it goes to 60800 Freight-In and stays deductible
            under 280E. Outbound shipping is not entered here.
          </p>
          <p>
            &ldquo;Bills to fix&rdquo; lists deliveries accepted since {booksStart} whose vendor bill is not in the books. The usual
            causes are a missing unit cost or a product category the books do not recognise (each category has its own inventory
            account, and three are non-cannabis, so the books refuse rather than guess). Fix the cause, then press Retry bill — it
            writes a draft you post from Waiting to be posted.
          </p>
          <p>
            WCIA deliveries from Cultivera vendors carry the placeholder category &ldquo;EndProduct&rdquo;; since D160 those lots are filed
            by their state inventory type (Concentrate for Inhalation, Usable Cannabis, …) and product name. A refusal shown here that
            mentions EndProduct was written before that fix — Retry bill.
          </p>
        </HelpProse>
      ) : null}
    </div>
  );
}

type Row = Awaited<ReturnType<typeof listUnbilledManifests>>[number] & { summary: ReturnType<typeof summariseBillRefusal> };

function ManifestTable({ rows, retry }: { rows: Row[]; retry: boolean }) {
  return (
    <table className="w-full text-left text-xs text-white/75">
      <thead className="text-white/45">
        <tr><th className="py-1">Manifest</th><th>Vendor</th><th>Accepted</th><th>Lots</th><th>Reason</th><th></th></tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.id} className="border-t border-white/5 align-top">
            <td className="py-2 font-mono"><a className="underline" href={`/admin/inventory/intake/${m.id}`}>{m.manifestNumber}</a></td>
            <td>{m.vendor}</td>
            <td className="font-mono">{m.acceptedAt ? m.acceptedAt.slice(0, 10) : "—"}</td>
            <td className="font-mono">{m.summary.lots || "—"}</td>
            <td className="max-w-md text-white/60">
              {m.summary.headline}
              {m.lastRefusal && m.lastRefusal.length > 240 ? (
                <details className="mt-1">
                  <summary className="cursor-pointer text-[11px] text-white/40">Full text ({m.lastRefusal.length.toLocaleString()} chars)</summary>
                  <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap text-[11px] text-white/45">{m.lastRefusal}</p>
                </details>
              ) : null}
            </td>
            <td>
              {retry ? (
                <form action={retryBillAction}>
                  <input type="hidden" name="manifest_id" value={m.id} />
                  <button className={btn}>Retry bill</button>
                </form>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
