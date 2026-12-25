/**
 * src/app/admin/books/labor-splits/page.tsx   (GW-082)
 *
 * How each person's paid time divides between kinds of work, with the evidence.
 * Owner only. Payroll cannot be posted for somebody with a part split on their
 * pay record until the whole split is written down here.
 */
import { Card, CardHeader } from "@/components/admin/ui";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { LABOR_ROLES, findLaborRole, formatMilliPct } from "@/lib/accounting/payroll-cogs-core";
import { loadLaborSplits, type SavedSplit } from "@/lib/accounting/labor-split-store";
import { pacificToday } from "@/lib/reports/timezone";
import { LaborSplitForm } from "./LaborSplitForm";

export const dynamic = "force-dynamic";

export default async function LaborSplitsPage({
  searchParams,
}: {
  searchParams?: Promise<{ employee?: string; saved?: string }>;
}) {
  await requireBooksAccess();
  const sp = (await searchParams) ?? {};
  const today = pacificToday();
  const load = await loadLaborSplits();

  const current = (s: SavedSplit) => s.active && (s.effective_to === null || s.effective_to >= today);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-[var(--admin-text)]">Time Splits</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--admin-text-muted)]">
          If someone does more than one kind of work, record how their paid time divides. Only
          receiving time can go into the cost of your product, and only with records behind it. If
          you have no records yet, enter 100% for the person&rsquo;s ordinary job. You can change it
          later.
        </p>
      </div>

      {sp.saved ? (
        <p role="status" className="text-sm font-semibold text-[var(--admin-accent)]">Split saved.</p>
      ) : null}

      {!load.ok ? (
        <Card>
          <CardHeader title="The splits could not be read" />
          <p className="text-sm text-[var(--admin-danger)]">{load.message}</p>
          <p className="mt-2 text-sm text-[var(--admin-text-muted)]">Nothing was changed.</p>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader title="Where everyone stands" />
            <ul className="divide-y divide-white/8 text-sm">
              {load.people.map((p) => {
                const rows = load.splits.filter((s) => s.employee_id === p.id && current(s));
                const bp = p.splitBasisPoints;
                const needs = rows.length === 0 && bp !== null && bp > 0 && bp < 10_000;
                return (
                  <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                    <span className="font-semibold text-[var(--admin-text)]">{p.fullName}</span>
                    <span className={needs ? "text-[var(--admin-orange)]" : "text-[var(--admin-text-muted)]"}>
                      {rows.length > 0
                        ? rows
                            .map(
                              (r) =>
                                `${findLaborRole(r.labor_role_code)?.label ?? r.labor_role_code} ${formatMilliPct(r.share_milli_pct)}, from ${r.effective_from}`,
                            )
                            .join("; ")
                        : needs
                          ? `Needs a split. The pay record only says ${bp / 100}% ${p.roleCode ?? ""}.`
                          : `All ${findLaborRole(p.roleCode ?? "")?.label ?? "(no role on file)"}. No split needed.`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Record a split" subtitle="Saving a new split ends the old one the day before it starts." />
            <LaborSplitForm
              people={load.people.map((p) => ({ id: p.id, fullName: p.fullName }))}
              roles={LABOR_ROLES.filter((r) => r.treatment !== "production").map((r) => ({ code: r.code, label: r.label }))}
              employeeId={load.people.some((p) => p.id === sp.employee) ? (sp.employee as string) : ""}
              defaultDate={today}
            />
          </Card>
        </>
      )}
    </div>
  );
}
