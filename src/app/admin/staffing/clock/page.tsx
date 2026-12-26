import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { mealWarnTimes } from "@/lib/staffing/lunch-choice-store";
import { mealWarning } from "@/lib/staffing/meal-answer-core";
import { onTheClock, onBreakNow } from "@/lib/staffing/store";
import { formatMinutes, punchMinutes } from "@/lib/staffing/time";
import { pacificParts, pacificToday } from "@/lib/reports/timezone";
import { PhonePinPad } from "@/components/admin/staffing/PhonePinPad";
import { SickLeaveRequestPad } from "@/components/admin/staffing/SickLeaveRequestPad";
import { BackLink } from "@/components/admin/ux";
import { breakReasonLabel, clockedBannerText } from "@/lib/staffing/break-clock-core";
import { clockByPinPhoneAction } from "../actions";
import { submitSickLeaveRequestAction } from "../leave-actions";

export const dynamic = "force-dynamic";

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const p = pacificParts(iso);
  const h12 = ((p.hour + 11) % 12) + 1;
  const ampm = p.hour < 12 ? "AM" : "PM";
  return `${h12}:${String(p.minute).padStart(2, "0")} ${ampm}`;
}

/**
 * Phone clock-in — Slice 70 [item 8].
 *
 * A mobile-first, bookmarkable page employees open on their phones to clock in
 * and out with their PIN (source="phone"). Kept intentionally minimal: a big
 * keypad, a confirmation banner, and a small "who's on the clock" list.
 */
export default async function PhoneClockPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; clocked?: string; who?: string; back?: string; meal?: string }>;
}) {
  // Any active staff session may reach this page; the PIN identifies the person.
  await requirePermission("timeclock.use");
  const sp = await searchParams;

  if (!isSupabaseServiceConfigured) {
    return (
      <div className="mx-auto max-w-md px-5 py-10 text-center text-white/60">
        Time clock is unavailable — the database is not configured.
      </div>
    );
  }

  const [clockedIn, onBreak] = await Promise.all([onTheClock(), onBreakNow()]);
  const nowISO = new Date().toISOString();
  const warnAt = await mealWarnTimes(clockedIn.map((c) => c.employee.id), nowISO);
  const lunchNote = (id: string) => mealWarning(warnAt.get(id), Date.parse(nowISO));

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col px-5 py-8">
      <header className="mb-6 text-center">
        <h1 className="text-2xl font-bold text-white">Clock In / Out</h1>
        <p className="mt-1 text-sm text-white/50">Now (Pacific): {fmtTime(nowISO)}</p>
      </header>

      {sp.error && (
        <div className="mb-5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-center text-sm text-red-300">
          {decodeURIComponent(sp.error)}
        </div>
      )}
      {sp.clocked && (
        <div className="mb-5 rounded-xl border border-[var(--admin-accent)]/40 bg-[var(--admin-accent)]/10 px-4 py-4 text-center text-base font-semibold text-[var(--admin-accent)]">
          {clockedBannerText(sp.clocked, sp.who ? decodeURIComponent(sp.who) : null)} ✓
        </div>
      )}

      <PhonePinPad action={clockByPinPhoneAction} breakOption askMeal={sp.meal === "pin"} />

      {/*
        THE SICK-LEAVE REQUEST PAD (books-35, Michael's "option 1").
        It sits on the clock page because that is the one screen every employee
        already opens, including the floor staff who have no back-office login
        at all - migration 0198 puts the request table's INSERT policy on
        `auth.role() = 'authenticated'` rather than `is_owner()` for exactly
        this reason. `pacificToday()` is computed on the SERVER: a phone with a
        wrong clock, or one set to a different timezone, would otherwise
        default the request to the wrong calendar day.
      */}
      <SickLeaveRequestPad
        submitAction={submitSickLeaveRequestAction}
        todayPacific={pacificToday()}
      />

      {clockedIn.length > 0 && (
        <div className="mt-8 rounded-xl border border-[var(--admin-accent)]/25 bg-[var(--admin-accent)]/5 p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--admin-accent)]">On the clock now</h2>
          <ul className="space-y-1.5">
            {clockedIn.map(({ employee, punch }) => (
              <li key={punch.id} className="flex items-center justify-between text-sm">
                <span className="font-semibold text-white">{employee.full_name}</span>
                <span className="text-white/50">
                  {fmtTime(punch.clock_in_at)} · {formatMinutes(punchMinutes(punch.clock_in_at, nowISO))}
                  {lunchNote(employee.id) ? <span className="block text-right font-semibold text-[var(--admin-gold)]">{lunchNote(employee.id)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {onBreak.length > 0 && (
        <div className="mt-4 rounded-xl border border-[var(--admin-gold)]/25 bg-[var(--admin-gold-soft)] p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--admin-gold)]">On break now</h2>
          <ul className="space-y-1.5">
            {onBreak.map(({ employee, punch }) => (
              <li key={punch.id} className="flex items-center justify-between text-sm">
                <span className="font-semibold text-white">{employee.full_name}</span>
                <span className="text-white/50">
                  {breakReasonLabel(punch.break_reason)} · {fmtTime(punch.clock_in_at)} · {formatMinutes(punchMinutes(punch.clock_in_at, nowISO))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-auto pt-8 text-center">
        <BackLink fallback="/admin/staffing" back={sp.back} className="text-xs text-white/40 underline">
          Back to the full time clock
        </BackLink>
      </div>
    </div>
  );
}
