/**
 * /admin/books/intercompany   (BK11, bible H-03 / D-41)
 *
 * Transfers out of the ATM account (6228), read from the Plaid feed and
 * classified by atm-sweep-core: to 6048 -> an intercompany pair through 36000
 * (both books, both halves or neither); to 3557 -> an owner distribution on the
 * ATM books; anything else is shown with the reason and left alone.
 * Owner-only. "Draft" creates drafts posted from Waiting to Post; nothing here
 * posts, and pressing it twice records the money once.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { listTransferProposals } from "@/lib/accounting/intercompany-service";
import { formatCents } from "@/lib/accounting/cutover-core";
import { draftTransferAction } from "./actions";
import { PageTabs } from "@/components/admin/ui/PageTabs";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";

export const dynamic = "force-dynamic";

const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10";

export default async function IntercompanyPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; tab?: string }>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const loaded = await listTransferProposals().catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
  const rows = "error" in loaded ? [] : [...loaded].reverse();
  const amount = (p: (typeof rows)[number]) => Math.max(0, ...p.linesA.map((l) => l.amountCents));
  const toStore = rows.filter((p) => p.kind === "intercompany");
  const toOwner = rows.filter((p) => p.kind === "distribution");
  const other = rows.filter((p) => p.kind !== "intercompany" && p.kind !== "distribution");
  const tabs: TabSpec[] = [
    { key: "store", label: "To the store (6048)", count: toStore.length },
    { key: "owner", label: "To you (3557)", count: toOwner.length },
    ...(other.length ? [{ key: "other", label: "Can't tell", count: other.length, attention: true } as TabSpec] : []),
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "store");
  const shown = tab === "owner" ? toOwner : tab === "other" ? other : toStore;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Intercompany transfers</h1>
        <p className="mt-1 text-sm text-white/50">Money leaving the ATM account (6228). Each Draft button makes drafts only.</p>
      </div>
      <PageTabs base="/admin/books/intercompany" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Intercompany views" />
      {tab === "help" ? (
      <div className="max-w-3xl rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <p className="text-sm text-white/65">
          Money leaving the ATM account (6228). A transfer to the cannabis account (6048) is recorded on BOTH sets of books
          through 36000 Due To / From, so the balances net to zero on consolidation. A transfer to your personal checking
          (3557) is an owner distribution on the ATM books only. Each button creates drafts you review and post from Waiting
          to Post.
        </p>
      </div>
      ) : null}
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}
      {"error" in loaded ? <p className="text-sm text-[var(--admin-orange)]">The bank feed could not be read: {loaded.error}</p> : null}

      {tab !== "help" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Transfers out of 6228 ({shown.length})</h2>
        <table className="mt-3 w-full text-left text-xs text-white/75">
          <thead className="text-white/45">
            <tr><th className="py-1">Date</th><th>Kind</th><th>Amount</th><th>What it records</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((p, i) => (
              <tr key={p.naturalKey || `r${i}`} className="border-t border-white/5 align-top">
                <td className="py-2 font-mono">{p.journalDate}</td>
                <td>{p.kind}</td>
                <td className="font-mono">{p.refusal ? "" : formatCents(amount(p))}</td>
                <td className="max-w-xl">{p.refusal ?? p.memo}</td>
                <td>
                  {p.refusal ? null : (
                    <form action={draftTransferAction}>
                      <input type="hidden" name="natural_key" value={p.naturalKey} />
                      <button className={btn}>Draft</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      ) : null}
    </div>
  );
}
