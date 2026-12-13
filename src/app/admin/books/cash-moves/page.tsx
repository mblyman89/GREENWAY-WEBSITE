/**
 * /admin/books/cash-moves   (BK12, bible D-39 / D-40)
 *
 * Cash moving inside the building, which no bank feed ever sees:
 *   1. A drawer's float taken OUT of the vault (Dr 10110 / Cr 10100). Only for
 *      drawers you say were filled from the vault; a float that stays in the
 *      drawer overnight moved nothing and is not booked.
 *   2. The ATM loaded from the store vault: an intercompany pair through 36000
 *      (store vault down, ATM cash up).
 * Owner-only. Drafts only; post from Waiting to Post. Pressing twice records once.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { recentSessions } from "@/lib/registers/store";
import { formatCents } from "@/lib/accounting/cutover-core";
import { pacificToday } from "@/lib/reports/timezone";
import { draftAtmLoadAction, draftTillOpenAction } from "./actions";
import { PageTabs } from "@/components/admin/ui/PageTabs";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10";

export default async function CashMovesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; tab?: string }>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const sessions = await recentSessions(30);
  const tabs: TabSpec[] = [
    { key: "floats", label: "Drawer floats", count: sessions.length || undefined },
    { key: "atm", label: "ATM loads" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "floats");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Vault &amp; ATM cash moves</h1>
        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Cash that moves between the vault, the drawers and the ATM never shows up on a bank statement, so it is recorded
          here. Each button creates a draft you post from Waiting to Post.
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}

      <PageTabs base="/admin/books/cash-moves" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Cash move views" />

      {tab === "floats" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Drawer float taken from the vault</h2>
        <p className="mt-1 text-xs text-white/50">Press only for drawers whose opening float came out of the vault that day. Dr 10110 Tills / Cr 10100 Vault.</p>
        <table className="mt-3 w-full text-left text-xs text-white/75">
          <thead className="text-white/45"><tr><th className="py-1">Day</th><th>Register</th><th>Status</th><th>Opening float</th><th></th></tr></thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} className="border-t border-white/5">
                <td className="py-2 font-mono">{s.business_day}</td>
                <td>{s.register_name}</td>
                <td>{s.status}</td>
                <td className="font-mono">{s.opening_count_minor === null ? "—" : formatCents(s.opening_count_minor)}</td>
                <td>
                  {s.opening_count_minor ? (
                    <form action={draftTillOpenAction}>
                      <input type="hidden" name="session_id" value={s.id} />
                      <button className={btn}>Float came from vault</button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      ) : null}

      {tab === "atm" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">ATM loaded from the store vault</h2>
        <p className="mt-1 text-xs text-white/50">
          Store books: Dr 36000 / Cr 10100. ATM books: Dr 10300 / Cr 36000. Recorded as a loan between your businesses.
          Use &quot;load #&quot; 2 for a second load of the same amount on the same day.
        </p>
        <form action={draftAtmLoadAction} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs text-white/60">Date<input type="date" name="load_date" defaultValue={pacificToday()} required className={`${input} ml-2`} /></label>
          <label className="text-xs text-white/60">Amount<input name="amount" placeholder="0.00" required className={`${input} ml-2 w-32`} /></label>
          <label className="text-xs text-white/60">Load #<input type="number" name="occurrence" min={1} defaultValue={1} className={`${input} ml-2 w-20`} /></label>
          <button className={btn}>Draft the ATM load</button>
        </form>
      </section>
      ) : null}
    </div>
  );
}
