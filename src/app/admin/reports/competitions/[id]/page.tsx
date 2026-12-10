/**
 * COMP C2 - one competition: live (or frozen) leaderboard, rules, prizes,
 * participation, and the manage actions (edit, finalize, cancel, archive).
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { Button } from "@/components/admin/ui";
import { pacificToday } from "@/lib/reports/timezone";
import { formatMinor } from "@/lib/reports/competitions-format";
import {
  competitionPhase,
  computeStandings,
  describeRules,
  describeScoring,
  METRIC_LABEL,
  type StandingRow,
} from "@/lib/reports/competitions-core";
import { getCompetition, loadCompetitionChoices, loadCompetitionLines, loadScoringInputs } from "@/lib/reports/competitions-store";
import { CompetitionForm } from "../CompetitionForm";
import { finalizeCompetitionAction, setCompetitionStateAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function CompetitionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requirePermission("reports.view");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await getCompetition(id);
  if (!c) notFound();
  const canManage = can(session.profile.role, "promotions.manage");
  const today = pacificToday();
  const phase = competitionPhase(c, today);
  const choices = await loadCompetitionChoices();
  const empName = new Map(choices.employees.map((e) => [e.id, e.label]));
  const vendors = new Map(choices.vendors.map((v) => [v.id, v.label]));
  const brands = new Map(choices.brands.map((b) => [b.id, b.label]));

  let standings: StandingRow[] = [];
  let lineCount = 0;
  let unattributed = 0;
  let loadError: string | null = null;
  let dayFactors: number[] | null = null;
  if (c.final_results) {
    standings = c.final_results.standings;
  } else if (phase !== "upcoming") {
    try {
      const through = c.ends_on < today ? c.ends_on : today;
      const [lines, inputs] = await Promise.all([loadCompetitionLines(c.starts_on, through), loadScoringInputs(c, through)]);
      lineCount = lines.length;
      unattributed = lines.filter((l) => !l.employeeId).length;
      dayFactors = inputs.dayFactors;
      standings = computeStandings(lines, {
        rules: c.rules,
        metric: c.metric,
        eligible: c.eligible_employee_ids,
        minQualifying: c.min_qualifying,
        goalValue: c.goal_value,
        scoring: c.rules.scoring,
        dayFactors: inputs.dayFactors,
        hoursByEmployee: inputs.hoursByEmployee,
      });
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  }
  const scoring = c.rules.scoring;
  const fairness = scoring?.fairness ?? "none";
  const dollars = c.metric === "net_sales" && !scoring?.composite;
  const rate = fairness === "per_hour" || fairness === "per_customer";
  const fmt = (v: number) =>
    dollars ? formatMinor(Math.round(v)) : v.toLocaleString("en-US", { maximumFractionDigits: rate || scoring?.composite ? 2 : 0 });
  const scoreLabel = scoring?.composite ? "Score (100 = avg)" : `${METRIC_LABEL[c.metric]}${fairness === "per_hour" ? " / hr" : fairness === "per_customer" ? " / 100 cust." : fairness === "weekday" ? " (adj.)" : ""}`;
  const frozenFactors = c.final_results?.dayFactors ?? null;
  const shownFactors = dayFactors ?? frozenFactors;
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const sellers = standings.filter((s) => s.score > 0).length;
  const totalNet = standings.reduce((a, s) => a + s.netSalesMinor, 0);
  const totalUnits = standings.reduce((a, s) => a + s.units, 0);
  const prizeFor = (rank: number) => (c.format === "leaderboard" ? c.prizes.find((p) => p.place === rank)?.label ?? "" : "");
  const editing = canManage && sp.edit === "1" && c.status !== "finalized";

  return (
    <div className="space-y-5">
      <div className="text-xs">
        <Link href="/admin/reports/competitions" className="text-white/50 underline">← All competitions</Link>
      </div>
      {sp.error ? <p className="rounded-lg bg-red-500/10 p-3 text-xs text-red-300">{sp.error}</p> : null}
      {sp.saved ? <p className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-300">Saved. Tracking from the register.</p> : null}
      {sp.finalized ? <p className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-300">Finalized. These results are frozen.</p> : null}

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white">{c.name}</h2>
            <p className="text-xs text-white/50">
              {c.starts_on} → {c.ends_on} · {describeScoring(c.metric, scoring)} · {c.format === "goal" ? `Goal ${fmt(c.goal_value ?? 0)}` : "Leaderboard"}
              {c.min_qualifying ? ` · minimum ${fmt(c.min_qualifying)}` : ""} · <span className="uppercase">{phase}</span>
            </p>
            <p className="mt-1 text-xs text-white/60">
              Counts: {describeRules(c.rules, { vendors, brands })}
              {c.eligible_employee_ids?.length ? ` · ${c.eligible_employee_ids.length} eligible employee(s)` : " · every employee"}
            </p>
            {c.sponsor_vendor_id || c.sponsor_label ? (
              <p className="text-xs text-white/50">
                Sponsor: {[c.sponsor_vendor_id ? vendors.get(c.sponsor_vendor_id) : null, c.sponsor_label].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            {c.description ? <p className="mt-2 max-w-2xl whitespace-pre-wrap text-xs text-white/70">{c.description}</p> : null}
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              {c.status !== "finalized" && !editing ? (
                <Button href={`?edit=1`} variant="neutral" size="sm">Edit</Button>
              ) : null}
              {c.status === "active" && phase !== "upcoming" ? (
                <form action={finalizeCompetitionAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <Button type="submit" size="sm">Finalize &amp; freeze winners</Button>
                </form>
              ) : null}
              {c.status === "active" ? (
                <form action={setCompetitionStateAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="op" value="cancel" />
                  <Button type="submit" variant="neutral" size="sm">Cancel</Button>
                </form>
              ) : null}
              {c.status === "cancelled" ? (
                <form action={setCompetitionStateAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="op" value="reopen" />
                  <Button type="submit" variant="neutral" size="sm">Reopen</Button>
                </form>
              ) : null}
              <form action={setCompetitionStateAction}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="op" value={c.archived_at ? "unarchive" : "archive"} />
                <Button type="submit" variant="neutral" size="sm">{c.archived_at ? "Unarchive" : "Archive"}</Button>
              </form>
            </div>
          ) : null}
        </div>
      </section>

      {editing ? (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <CompetitionForm choices={choices} c={c} todayYmd={today} />
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["Total (real)", `${formatMinor(totalNet)} · ${totalUnits.toLocaleString("en-US")} units`],
          ["Employees selling", `${sellers} of ${standings.length}`],
          ["Leader", standings[0] && standings[0].score > 0 ? empName.get(standings[0].employeeId) ?? "Unknown" : "—"],
          [c.final_results ? "Frozen" : "Through", c.final_results ? c.final_results.frozenAt.slice(0, 10) : c.ends_on < today ? c.ends_on : today],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-white/45">{k}</div>
            <div className="mt-1 text-lg font-black text-white">{v}</div>
          </div>
        ))}
      </section>

      <section className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
        {loadError ? <p className="p-4 text-xs text-red-300">The leaderboard could not be read: {loadError}</p> : null}
        {phase === "upcoming" ? <p className="p-6 text-center text-xs text-white/45">Starts {c.starts_on}. The leaderboard fills in from the register once it begins.</p> : (
          <table className="w-full text-left text-xs">
            <thead className="text-white/45">
              <tr>
                <th className="p-3">#</th>
                <th className="p-3">Employee</th>
                <th className="p-3 text-right">{scoreLabel}</th>
                {fairness === "per_hour" ? <th className="p-3 text-right">Hours</th> : null}
                {fairness === "per_customer" ? <th className="p-3 text-right">Customers</th> : null}
                <th className="p-3 text-right">Units</th>
                <th className="p-3 text-right">Net sales</th>
                <th className="p-3 text-right">Tickets</th>
                {c.format === "goal" ? <th className="p-3 text-right">Goal</th> : null}
                <th className="p-3">{c.format === "goal" ? "Status" : "Prize"}</th>
              </tr>
            </thead>
            <tbody>
              {standings.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center text-white/45">No qualifying sales yet.</td></tr>
              ) : standings.map((s) => (
                <tr key={s.employeeId} className={`border-t border-white/5 ${s.qualified ? "" : "opacity-50"}`}>
                  <td className="p-3 font-black text-white">{s.rank}</td>
                  <td className="p-3 text-white">{empName.get(s.employeeId) ?? "Unknown employee"}</td>
                  <td className="p-3 text-right font-bold text-white">{fmt(s.score)}</td>
                  {fairness === "per_hour" ? <td className="p-3 text-right text-white/70">{(s.hours ?? 0).toLocaleString("en-US", { maximumFractionDigits: 1 })}</td> : null}
                  {fairness === "per_customer" ? <td className="p-3 text-right text-white/70">{s.customers ?? 0}</td> : null}
                  <td className="p-3 text-right text-white/70">{s.units.toLocaleString("en-US")}</td>
                  <td className="p-3 text-right text-white/70">{formatMinor(s.netSalesMinor)}</td>
                  <td className="p-3 text-right text-white/70">{s.tickets}</td>
                  {c.format === "goal" ? <td className="p-3 text-right text-white/70">{s.goalPct ?? 0}%</td> : null}
                  <td className="p-3 text-white/70">
                    {!s.qualified ? s.note ?? "Below minimum" : c.format === "goal" ? ((s.goalPct ?? 0) >= 100 ? "Goal hit ✓" : "") : s.score > 0 ? prizeFor(s.rank) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!c.final_results && lineCount > 0 ? (
          <p className="border-t border-white/5 p-3 text-[0.7rem] text-white/40">
            Read live from {lineCount.toLocaleString("en-US")} register lines in the window
            {unattributed ? ` (${unattributed} with no seller recorded are not counted)` : ""}. Returns are taken off the seller&apos;s score.
            Vendor, brand, type and category come from the lot that was sold.
          </p>
        ) : null}
        {fairness === "weekday" && shownFactors ? (
          <p className="border-t border-white/5 p-3 text-[0.7rem] text-white/40">
            Busy-day weights (store&apos;s last 12 weeks; 1 = average day): {shownFactors.map((f, i) => `${DAYS[i]} ${f.toFixed(2)}`).join(" · ")}.
            Units and net sales columns stay the real, unadjusted numbers.
          </p>
        ) : null}
      </section>
    </div>
  );
}
