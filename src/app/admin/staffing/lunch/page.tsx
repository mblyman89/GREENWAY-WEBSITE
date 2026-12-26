/**
 * /admin/staffing/lunch   (GW-155)
 *
 * Who works through lunch: the store switch, each person's own choice, and the
 * request form to print and sign. Managers can look, print, and give a lunch
 * back. Only the owner can turn one off.
 */
import Link from "next/link";

import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { PrintButton } from "@/components/admin/orders/PrintButton";
import { Badge, Button } from "@/components/admin/ui";
import { Breadcrumbs, EmptyState } from "@/components/admin/ux";
import { isOwnerRole } from "@/lib/auth/roles";
import { requirePermission } from "@/lib/auth/session";
import { pacificToday } from "@/lib/reports/timezone";
import { LUNCH_FACTS, LUNCH_REQUEST_LINES, lunchChoiceOn, worksThroughLunch } from "@/lib/staffing/lunch-choice-core";
import { loadActivePeople, loadLunchChoices } from "@/lib/staffing/lunch-choice-store";
import { LunchChoiceForm } from "./LunchChoiceForm";

export const dynamic = "force-dynamic";

const CARD = "rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4 space-y-4";

export default async function LunchPage({ searchParams }: { searchParams: Promise<{ form?: string }> }) {
  const sp = await searchParams;
  const session = await requirePermission("staffing.manage");
  const owner = isOwnerRole(session.profile.role);
  const today = pacificToday();
  const [choices, team] = await Promise.all([loadLunchChoices(), loadActivePeople()]);
  const crumbs = <Breadcrumbs items={[{ label: "Employees", href: "/admin/staffing/employees" }, { label: "Lunch breaks" }]} />;
  if (!choices.ok || !team.ok) {
    return (
      <div className="space-y-6">
        {crumbs}
        <EmptyState title="Lunch choices could not be read" description={!choices.ok ? choices.error : !team.ok ? team.error : ""} />
      </div>
    );
  }
  const rows = choices.rows;
  const storeRow = lunchChoiceOn(rows, null, today);
  const storeOn = storeRow?.skipsLunch === true;
  const nameOf = new Map(team.people.map((p) => [p.id, p.name]));
  const forms = sp.form === "all" ? team.people : team.people.filter((p) => p.id === sp.form);

  if (forms.length > 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 px-5 pt-5 sm:px-8 print:hidden">
          <Link href="/admin/staffing/lunch"><Button variant="neutral" size="sm">Back</Button></Link>
          <div className="rounded bg-white"><PrintButton /></div>
        </div>
        {forms.map((p) => (
          <section key={p.id} className="mx-5 break-after-page space-y-5 rounded bg-white p-8 text-sm text-black sm:mx-8 print:mx-0 print:p-0">
            <h2 className="text-lg font-bold">My request to work through my meal break</h2>
            <p><span className="font-semibold">Employee:</span> {p.name}</p>
            <ol className="list-decimal space-y-2 pl-5">
              {LUNCH_REQUEST_LINES.map((l) => <li key={l}>{l}</li>)}
            </ol>
            <div className="grid grid-cols-2 gap-8 pt-8">
              {["Employee signature", "Date", "Store owner signature (agreed)", "Date"].map((l, i) => (
                <div key={i} className="border-t border-black pt-1">{l}</div>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Lunch breaks"
        subtitle="Choose who may work through lunch. It never changes pay: time on the clock is paid, and a lunch somebody clocks out for is not."
        breadcrumbs={crumbs}
        action={<Link href="?form=all"><Button variant="neutral" size="sm">Print request forms</Button></Link>}
      />
      <div className="space-y-6 px-5 py-6 sm:px-8">
        <section className={CARD}>
          <h2 className="text-base font-semibold text-[var(--admin-text)]">Store switch</h2>
          <p className="text-sm text-[var(--admin-text)]">
            {storeOn ? "On. People who asked may work through lunch." : "Off. Everybody is expected to take a lunch break on shifts over 5 hours."}
          </p>
          {owner ? <LunchChoiceForm key={`store-${storeRow?.savedSeq ?? 0}`} who="store" skipsNow={storeOn} today={today} canTurnOff /> : null}
          <details className="text-sm text-[var(--admin-text-muted)]">
            <summary className="cursor-pointer text-[var(--admin-text)]">What the law says</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {LUNCH_FACTS.map((f) => (
                <li key={f.text}>{f.text} <span className="text-[var(--admin-text-faint)]">({f.source})</span></li>
              ))}
            </ul>
          </details>
        </section>

        <section className={CARD}>
          <h2 className="text-base font-semibold text-[var(--admin-text)]">Each person</h2>
          <p className="text-sm text-[var(--admin-text-muted)]">Anyone can still clock out for lunch on any day. If a person changes their mind, change it here the same day.</p>
          <ul className="divide-y divide-white/8">
            {team.people.map((p) => {
              const row = lunchChoiceOn(rows, p.id, today);
              const next = rows.filter((r) => r.employeeId === p.id && r.fromDay > today).at(-1);
              const skips = row?.skipsLunch === true;
              return (
                <li key={p.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--admin-text)]">
                    <span className="font-semibold">{p.name}</span>
                    <Badge tone={skips ? "gold" : "neutral"}>{worksThroughLunch(rows, p.id, today) ? "Works through lunch" : skips ? "Asked, but the store switch is off" : "Takes a lunch break"}</Badge>
                    {skips ? <span className="text-xs text-[var(--admin-text-muted)]">{row?.signedOn ? `Form signed ${row.signedOn}` : "No signed form recorded"}</span> : null}
                    {next ? <span className="text-xs text-[var(--admin-text-muted)]">Changes on {next.fromDay}</span> : null}
                    <Link href={`?form=${p.id}`} className="text-xs text-[var(--admin-accent)] underline">Print form</Link>
                  </div>
                  {owner || skips || next ? (
                    <details>
                      <summary className="cursor-pointer text-xs text-[var(--admin-accent)]">Change</summary>
                      <div className="mt-3"><LunchChoiceForm key={`${p.id}-${row?.savedSeq ?? 0}`} who={p.id} skipsNow={skips} today={today} canTurnOff={owner} /></div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {rows.length > 0 ? (
          <section className={CARD}>
            <h2 className="text-base font-semibold text-[var(--admin-text)]">History</h2>
            <ul className="divide-y divide-white/8 text-xs text-[var(--admin-text-muted)]">
              {[...rows].reverse().map((r) => (
                <li key={r.savedSeq} className="py-1">
                  {r.employeeId === null ? "Store" : nameOf.get(r.employeeId) ?? "Somebody who left"}: {r.skipsLunch ? "work through lunch" : "lunch break"} from {r.fromDay}. {r.setByName}: {r.note}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
