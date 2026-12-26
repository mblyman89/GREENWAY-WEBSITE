import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { Badge, Button, PageTabs } from "@/components/admin/ui";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";
import {
  PROBLEM_LABEL,
  PROBLEM_LOOKBACK_DAYS,
  monthGrid,
  monthLabel,
  neighborProblemDays,
  parseDay,
  parseMonth,
  shiftMonth,
} from "@/lib/staffing/hours-nav-core";
import { loadProblemDays, loadPunchDays } from "@/lib/staffing/hours-nav-store";
import { listEmployees, listPunchesForDayAll } from "@/lib/staffing/store";
import { pacificParts, pacificToday, addPacificDays } from "@/lib/reports/timezone";
import { can } from "@/lib/auth/roles";
import { backHref } from "@/lib/admin/back-link-core";
import { BREAK_FLAG_TEXT, dayBreakFlags } from "@/lib/staffing/break-clock-core";
import { dropAgreedLunches } from "@/lib/staffing/lunch-choice-store";
import {
  HoursManager,
  type HoursPunchRow,
  type HoursEmployeeOption,
} from "@/components/admin/staffing/HoursManager";

export const dynamic = "force-dynamic";

const BASE = "/admin/staffing";

/** UTC ISO → Pacific datetime-local string "YYYY-MM-DDTHH:mm". */
function toPacificLocal(iso: string | null): string {
  if (!iso) return "";
  const p = pacificParts(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default async function HoursPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string; back?: string; tab?: string; month?: string }>;
}) {
  const session = await requirePermission("staffing.manage");
  can(session.profile.role, "staffing.manage");
  const sp = await searchParams;

  if (!isSupabaseServiceConfigured) {
    return (
      <div>
        <AdminPageHeader title="Adjust Hours" subtitle="Time clock is unavailable — the database is not configured." />
      </div>
    );
  }

  // D-LIST-2 S2: three ways to land on the right day — the day itself (with a
  // date picker beside prev/next), a month calendar that marks problem days,
  // and the problem-punch list (the same flags as the payroll time cards).
  const today = pacificToday();
  const day = parseDay(sp.day, today);
  const prevDay = addPacificDays(day, -1);
  const nextDay = addPacificDays(day, 1);
  const month = parseMonth(sp.month, day);
  const grid = monthGrid(month);
  const gridFrom = grid[0][0].day;
  const gridTo = grid[grid.length - 1][6].day;
  const problemFrom = addPacificDays(today, -PROBLEM_LOOKBACK_DAYS);

  const [employees, punches, problemDays, punchDays] = await Promise.all([
    listEmployees(),
    listPunchesForDayAll(day),
    loadProblemDays(gridFrom < problemFrom ? gridFrom : problemFrom, today, today).catch(() => []),
    loadPunchDays(gridFrom, gridTo).catch(() => new Set<string>()),
  ]);
  const problemBy = new Map(problemDays.map((d) => [d.day, d]));
  const recentProblems = problemDays.filter((d) => d.day >= problemFrom);
  const blockCount = recentProblems.filter((d) => d.severity === "block").length;
  const near = neighborProblemDays(recentProblems, day);
  type HoursTab = "day" | "calendar" | "problems";
  const tabs: TabSpec<HoursTab>[] = [
    { key: "day", label: "Day", icon: "🕒", blurb: "Adjust the punches for one day." },
    { key: "calendar", label: "Calendar", icon: "📅", blurb: "Pick any day from a month view; problem days are marked." },
    {
      key: "problems",
      label: "Problem punches",
      icon: "⚠",
      blurb: `Flagged punches from the last ${PROBLEM_LOOKBACK_DAYS} days (same checks as the payroll time cards).`,
      count: recentProblems.length,
      countTone: blockCount > 0 ? "danger" : "neutral",
    },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "day");
  const dayHref = (d: string) => `?tab=day&day=${d}${sp.back ? `&back=${encodeURIComponent(sp.back)}` : ""}`;
  const thisDay = problemBy.get(day);

  const rows: HoursPunchRow[] = punches.map((p) => ({
    id: p.id,
    employeeName: p.employee_name,
    jobRole: p.job_role,
    source: p.source,
    minutes: p.minutes,
    inLocal: toPacificLocal(p.clock_in_at),
    outLocal: toPacificLocal(p.clock_out_at),
    note: p.notes,
    kind: p.punch_kind === "break" ? "break" : "work",
    breakReason: p.break_reason ?? null,
    breakNote: p.break_note ?? null,
  }));
  // D211 — meal-break checks for the day (WAC 296-126-092): flags, not blocks.
  const flags = await dropAgreedLunches(dayBreakFlags(
    punches.map((p) => ({
      employeeId: p.employee_id,
      kind: p.punch_kind === "break" ? ("break" as const) : ("work" as const),
      reason: p.break_reason ?? null,
      clockInIso: p.clock_in_at,
      clockOutIso: p.clock_out_at,
    })),
  ));
  const nameById = new Map(punches.map((p) => [p.employee_id, p.employee_name]));

  const empOptions: HoursEmployeeOption[] = employees.map((e) => ({ id: e.id, name: e.full_name }));
  const defaultInLocal = `${day}T09:00`;

  return (
    <div>
      <AdminPageHeader
        title="Adjust Hours"
        subtitle="Correct missed clock-outs, fix punch times, or add a punch someone forgot. Every change requires a reason and is logged."
        breadcrumbs={<Breadcrumbs items={[{ label: "Operations" }, { label: "Time Clock", href: BASE }, { label: "Adjust Hours" }]} />}
        help={
          <HelpPanel
            id="adjust-hours"
            title="How to adjust hours"
            steps={[
              "Pick the business day with the date arrows, the date box, or the Calendar tab.",
              "The Problem punches tab lists every flagged day (missing clock-outs, very long shifts, meal-break checks) - tap Fix this day.",
              "Tap Adjust on a punch to change the clock-in or clock-out time.",
              "Use “Add missing punch” when someone forgot to clock in entirely.",
              "A reason is required on every change and is saved to the audit log.",
              "Lunch and Other breaks show as gold “break (unpaid)” rows. Use Add missing punch → Punch type to record a break someone forgot to clock (D211).",
              "Meal-break checks below are reminders of WAC 296-126-092, not blocks. People who asked to work through lunch (Employees, then Lunch breaks) are left out.",
            ]}
          >
            <p>All times are Pacific. Editing a punch recomputes worked minutes automatically.</p>
          </HelpPanel>
        }
        action={
          <Button href={backHref(BASE, sp.back)} variant="neutral">
            Back to time clock
          </Button>
        }
      />

      <div className="space-y-6 px-5 py-6 sm:px-8">
        <PageTabs
          base="/admin/staffing/hours"
          tabs={tabs}
          active={tab}
          keep={{ day, back: sp.back, month: sp.month }}
          allow={["day", "back", "month"]}
          ariaLabel="Adjust hours views"
        />

        {tab === "calendar" ? (
          <div data-testid="hours-calendar" className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <Link href={`?tab=calendar&day=${day}&month=${shiftMonth(month, -1)}`}>
                <Button variant="neutral" size="sm">← {monthLabel(shiftMonth(month, -1))}</Button>
              </Link>
              <div className="text-center">
                <div className="text-base font-semibold text-white">{monthLabel(month)}</div>
                <Link href={`?tab=calendar&day=${today}&month=${today.slice(0, 7)}`} className="text-xs text-[var(--admin-accent)] underline">
                  Jump to today
                </Link>
              </div>
              <Link href={`?tab=calendar&day=${day}&month=${shiftMonth(month, 1)}`}>
                <Button variant="neutral" size="sm">{monthLabel(shiftMonth(month, 1))} →</Button>
              </Link>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[0.7rem] font-semibold uppercase tracking-wide text-white/40">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
                <div key={w} className="py-1">{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {grid.flat().map((c) => {
                const pd = problemBy.get(c.day);
                const isSel = c.day === day;
                const isToday = c.day === today;
                const tone = pd
                  ? pd.severity === "block"
                    ? "border-[var(--admin-danger)]/60 bg-[var(--admin-danger-soft)]"
                    : "border-[var(--admin-gold)]/50 bg-[var(--admin-gold-soft)]"
                  : "border-[var(--admin-border)] bg-[var(--admin-surface-2)]";
                return (
                  <Link
                    key={c.day}
                    href={dayHref(c.day)}
                    aria-label={`${dayLabel(c.day)}${pd ? `, ${pd.count} problem${pd.count === 1 ? "" : "s"}` : ""}`}
                    aria-current={isSel ? "date" : undefined}
                    className={`flex min-h-[3.5rem] flex-col items-center justify-between rounded-lg border p-1.5 text-sm transition hover:ring-1 hover:ring-[var(--admin-accent)] ${tone} ${c.inMonth ? "text-white" : "text-white/30"} ${isSel ? "ring-2 ring-[var(--admin-accent)]" : ""}`}
                  >
                    <span className={isToday ? "rounded-full bg-[var(--admin-accent)] px-1.5 font-bold text-black" : "font-semibold"}>{c.dom}</span>
                    {pd ? (
                      <span className={`text-[0.65rem] font-bold ${pd.severity === "block" ? "text-[var(--admin-danger)]" : "text-[var(--admin-gold)]"}`}>
                        ⚠ {pd.count}
                      </span>
                    ) : punchDays.has(c.day) ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--admin-accent)]" title="Has punches" />
                    ) : (
                      <span />
                    )}
                  </Link>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-white/50">
              Tap a day to open it. <span className="text-[var(--admin-danger)]">Red</span> = must fix (missing clock-out / over 24h),{" "}
              <span className="text-[var(--admin-gold)]">gold</span> = review (long shift / meal-break check), green dot = has punches.
            </p>
          </div>
        ) : null}

        {tab === "problems" ? (
          <div data-testid="hours-problems" className="space-y-3">
            {recentProblems.length === 0 ? (
              <p className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4 text-sm text-white/70">
                ✅ No flagged punches in the last {PROBLEM_LOOKBACK_DAYS} days.
              </p>
            ) : (
              recentProblems.map((pd) => (
                <div key={pd.day} className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">{dayLabel(pd.day)}</span>
                    <Badge tone={pd.severity === "block" ? "danger" : "gold"}>{pd.severity === "block" ? "Fix first" : "Review"}</Badge>
                    <Link href={dayHref(pd.day)} className="ml-auto">
                      <Button variant="primary" size="sm">Fix this day →</Button>
                    </Link>
                  </div>
                  <ul className="space-y-1 text-sm">
                    {pd.items.map((it, i) => (
                      <li key={`${it.employeeId}-${it.code}-${i}`} className="text-white/80">
                        <span className="font-semibold text-white">{it.employeeName}</span>{" "}
                        <Badge tone={it.severity === "block" ? "danger" : "gold"}>{PROBLEM_LABEL[it.code]}</Badge> {it.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
            <p className="text-xs text-white/50">
              The same checks the payroll command center time cards use. Fixing a punch here clears it there.{" "}
              <Link href="/admin/payroll-center/time-cards" className="text-[var(--admin-accent)] underline">Open time cards</Link>
            </p>
          </div>
        ) : null}

        {tab === "day" ? (
        <>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Link href={dayHref(prevDay)}>
              <Button variant="neutral" size="sm">← Prev day</Button>
            </Link>
            <Link href={dayHref(nextDay)}>
              <Button variant="neutral" size="sm">Next day →</Button>
            </Link>
          </div>
          <div className="flex flex-col items-center">
            <span className="text-sm font-semibold text-white">{dayLabel(day)}</span>
            {thisDay ? (
              <span className={`text-xs font-semibold ${thisDay.severity === "block" ? "text-[var(--admin-danger)]" : "text-[var(--admin-gold)]"}`}>
                ⚠ {thisDay.count} flagged punch{thisDay.count === 1 ? "" : "es"} on this day
              </span>
            ) : null}
          </div>
          <form method="get" className="flex items-center gap-2" data-testid="hours-date-picker">
            <input type="hidden" name="tab" value="day" />
            {sp.back ? <input type="hidden" name="back" value={sp.back} /> : null}
            <label htmlFor="hours-day" className="sr-only">Go to date</label>
            <input
              id="hours-day"
              type="date"
              name="day"
              defaultValue={day}
              max={addPacificDays(today, 1)}
              className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-2 py-1 text-sm text-white [color-scheme:dark]"
            />
            <Button type="submit" variant="neutral" size="sm">Go</Button>
            {day !== today ? (
              <Link href={dayHref(today)}>
                <Button variant="neutral" size="sm">Today</Button>
              </Link>
            ) : null}
          </form>
        </div>

        {near.prev || near.next ? (
          <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="hours-problem-jumps">
            <span className="text-white/50">Problem punches:</span>
            {near.prev ? (
              <Link href={dayHref(near.prev)} className="rounded-full border border-[var(--admin-gold)]/40 px-2.5 py-1 text-[var(--admin-gold)] hover:bg-[var(--admin-gold-soft)]">
                ← Previous problem day ({near.prev})
              </Link>
            ) : null}
            {near.next ? (
              <Link href={dayHref(near.next)} className="rounded-full border border-[var(--admin-gold)]/40 px-2.5 py-1 text-[var(--admin-gold)] hover:bg-[var(--admin-gold-soft)]">
                Next problem day ({near.next}) →
              </Link>
            ) : null}
            <Link href={`?tab=problems${sp.back ? `&back=${encodeURIComponent(sp.back)}` : ""}`} className="text-[var(--admin-accent)] underline">
              See all {recentProblems.length}
            </Link>
          </div>
        ) : null}

        {flags.length > 0 ? (
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] p-4 text-sm">
            <h3 className="mb-2 font-semibold text-[var(--admin-gold)]">Meal-break checks for this day</h3>
            <ul className="space-y-1">
              {flags.map((f, i) => (
                <li key={`${f.employeeId}-${f.code}-${i}`} className="text-white/80">
                  <span className="font-semibold text-white">{nameById.get(f.employeeId) ?? "Employee"}</span>: {BREAK_FLAG_TEXT[f.code].label} ({f.detail}).{" "}
                  <span className="text-white/50">{BREAK_FLAG_TEXT[f.code].rule}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <HoursManager
          punches={rows}
          employees={empOptions}
          dayLabel={dayLabel(day)}
          defaultInLocal={defaultInLocal}
        />
        </>
        ) : null}
      </div>
    </div>
  );
}
