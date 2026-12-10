/**
 * COMP C2 - Reports > Competitions: every vendor/brand sales competition, its
 * phase and current leader, plus the "new competition" setup form.
 */
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { pacificToday } from "@/lib/reports/timezone";
import { competitionPhase, describeRules, describeScoring } from "@/lib/reports/competitions-core";
import { listCompetitions, loadCompetitionChoices } from "@/lib/reports/competitions-store";
import { CompetitionForm } from "./CompetitionForm";

export const dynamic = "force-dynamic";

const PHASE_STYLE: Record<string, string> = {
  live: "bg-emerald-500/15 text-emerald-300",
  upcoming: "bg-sky-500/15 text-sky-300",
  ended: "bg-amber-500/15 text-amber-300",
  finalized: "bg-white/10 text-white/70",
  cancelled: "bg-red-500/15 text-red-300",
  archived: "bg-white/5 text-white/40",
};

export default async function CompetitionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requirePermission("reports.view");
  const sp = await searchParams;
  const canManage = can(session.profile.role, "promotions.manage");
  const showArchived = sp.archived === "1";
  const today = pacificToday();
  let error = sp.error ?? null;
  let rows: Awaited<ReturnType<typeof listCompetitions>> = [];
  try {
    rows = await listCompetitions(showArchived);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    if (/sales_competitions|42P01|PGRST205/.test(error)) error = "Competitions need migration 0374_sales_competitions.sql applied in Supabase.";
  }
  const editing = canManage && sp.edit === "1";
  const needNames = editing || rows.some((c) => c.rules.vendorIds?.length || c.rules.brandIds?.length);
  const choices = needNames ? await loadCompetitionChoices() : null;
  const vendorNames = new Map<string, string>();
  const brandNames = new Map<string, string>();
  if (choices) {
    choices.vendors.forEach((v) => vendorNames.set(v.id, v.label));
    choices.brands.forEach((b) => brandNames.set(b.id, b.label));
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-[0.14em] text-white/80">Sales competitions</h2>
            <p className="mt-0.5 max-w-2xl text-xs text-white/45">
              Vendor- or house-sponsored contests scored straight from the register: who sold the most of the products you
              pick, over the dates you pick. Returns come off the seller&apos;s score. Finalize a competition to freeze the
              winners.
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <Link className="text-white/60 underline" href={showArchived ? "?" : "?archived=1"}>
              {showArchived ? "Hide archived" : "Show archived"}
            </Link>
            {canManage && !editing ? (
              <Link href="?edit=1" className="rounded-full bg-[var(--admin-accent)] px-3 py-1 font-bold text-black">
                + New competition
              </Link>
            ) : null}
          </div>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-red-500/10 p-3 text-xs text-red-300">{error}</p> : null}
      </section>

      {editing && choices ? (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="mb-3 text-sm font-black uppercase tracking-[0.14em] text-white/80">New competition</h2>
          <CompetitionForm choices={choices} c={null} todayYmd={today} />
        </section>
      ) : null}

      <section className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
        <table className="w-full text-left text-xs">
          <thead className="text-white/45">
            <tr>
              <th className="p-3">Competition</th>
              <th className="p-3">Status</th>
              <th className="p-3">Dates</th>
              <th className="p-3">Scored by</th>
              <th className="p-3">Counts</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-white/45">
                  No competitions yet.{canManage ? " Press “New competition” to set one up." : ""}
                </td>
              </tr>
            ) : (
              rows.map((c) => {
                const phase = competitionPhase(c, today);
                return (
                  <tr key={c.id} className="border-t border-white/5">
                    <td className="p-3">
                      <Link href={`/admin/reports/competitions/${c.id}`} className="font-bold text-white underline-offset-2 hover:underline">
                        {c.name}
                      </Link>
                      {c.sponsor_label ? <div className="text-white/40">{c.sponsor_label}</div> : null}
                    </td>
                    <td className="p-3">
                      <span className={`rounded-full px-2 py-0.5 font-bold uppercase ${PHASE_STYLE[phase]}`}>{phase}</span>
                    </td>
                    <td className="p-3 text-white/70">
                      {c.starts_on} → {c.ends_on}
                    </td>
                    <td className="p-3 text-white/70">{describeScoring(c.metric, c.rules.scoring)}</td>
                    <td className="p-3 text-white/60">{describeRules(c.rules, { vendors: vendorNames, brands: brandNames })}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
