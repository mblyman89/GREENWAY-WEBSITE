/**
 * /admin/books/unbooked-sales  (D261, owner only)
 *
 * Sales the books refused or never received, with a button to re-post them (40 per click), a
 * box to post one order by number, and the list
 * of sales that booked with a FLAG to fix: a lot topped up because the count
 * said zero, a duplicate card costed by barcode, or a line with no lot or cost
 * anywhere that was left out.
 */
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { readUnbooked, type UnbookedRow } from "@/lib/accounting/unbooked-sales-store";
import { repostUnbookedAction } from "./actions";
import { PageTabs } from "@/components/admin/ui/PageTabs";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

function Table({ rows, testId }: { rows: UnbookedRow[]; testId: string }) {
  if (rows.length === 0) return <p className="text-sm text-white/50">None.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full text-sm" data-testid={testId}>
        <thead className="bg-white/[0.04]">
          <tr className="text-left text-[11px] uppercase tracking-wide text-white/45">
            <th className="px-3 py-2">Order</th>
            <th className="px-3 py-2">Completed</th>
            <th className="px-3 py-2 text-right">Total</th>
            <th className="px-3 py-2">Why</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.orderId + r.note.slice(0, 20)} className="border-t border-white/5 align-top text-white/80">
              <td className="whitespace-nowrap px-3 py-2">
                <a className="font-mono text-[var(--admin-accent)] hover:underline" href={`/admin/orders/${r.orderId}`}>{r.orderNumber}</a>
              </td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-white/60">{r.at.slice(0, 10)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{usd(r.totalCents)}</td>
              <td className="px-3 py-2 text-xs text-white/65">{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function UnbookedSalesPage({ searchParams }: { searchParams: Promise<{ msg?: string; tab?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const { msg } = sp;
  const { refused, flagged } = await readUnbooked();
  const refusedTotal = refused.reduce((a, r) => a + r.totalCents, 0);
  const tabs: TabSpec[] = [
    { key: "refused", label: "Not in the books", count: refused.length, attention: refused.length > 0 },
    { key: "flagged", label: "Booked with a flag", count: flagged.length },
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "refused");
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-black text-white">Sales not in the books</h1>
        <p className="mt-1 text-sm text-white/50">
          {refused.length} not in the books ({usd(refusedTotal)}) · {flagged.length} booked with a flag to fix
        </p>
      </div>
      {msg ? (
        <p className="rounded-xl border border-[var(--admin-gold)]/45 bg-[var(--admin-gold)]/[0.07] px-4 py-2 text-sm text-white/85" data-testid="unbooked-msg">{msg}</p>
      ) : null}

      <PageTabs base="/admin/books/unbooked-sales" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Unbooked sales views" />

      {tab === "refused" ? (
        <section className="space-y-3">
          <form action={repostUnbookedAction} className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <input name="order" placeholder="Order number (optional, e.g. GWY-PMLA3F)" className="w-72 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-sm text-white" />
            <button className="rounded-lg border border-white/15 bg-[var(--admin-accent)]/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--admin-accent)]/30" data-testid="unbooked-repost">Re-post (40 per click, or the one order)</button>
          </form>
          <Table rows={refused} testId="unbooked-refused" />
        </section>
      ) : null}

      {tab === "flagged" ? (
        <section className="space-y-3">
          <p className="text-sm text-white/55">Recount the lots named here, and fix any duplicate card or left-out product.</p>
          <Table rows={flagged} testId="unbooked-flagged" />
        </section>
      ) : null}

      {tab === "help" ? (
        <section className="max-w-3xl space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm text-white/65">
          <h2 className="text-sm font-black text-white">What this page is</h2>
          <p>
            <strong className="text-white/85">Refused</strong> sales are ones the books would not take, or that were never sent to the
            books at all (the Why column says which). Re-post books the good lines,
            costs short products from their own lot (those then show under &quot;Booked with a flag&quot;), and leaves out only lines with
            no lot or cost anywhere. Type one order number to post just that order.
          </p>
          <p>
            <strong className="text-white/85">Booked with a flag</strong> sales are already in the books, but something was patched to get
            them there: a lot topped up because the count said zero, a duplicate card costed by barcode, or a line with no lot or cost
            that was left out. Recount the lots named (they were topped up so the sale could book) and fix the product cards.
          </p>
          <p>Every re-post makes drafts only. Nothing reaches the ledger until you post it from Waiting to Post.</p>
        </section>
      ) : null}
    </div>
  );
}
