/**
 * src/lib/staffing/store.ts
 *
 * Server-side read/write helpers for the workforce roster, shifts, and time
 * punches (Slice 25). Clock in/out enforces a single open work punch per
 * employee and stamps worked minutes on clock-out.
 */
import "server-only";
import { openHoursForEdit } from "@/lib/payroll/hours-edit-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pagedAllChecked } from "@/lib/supabase/chunked-in";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { punchMinutes, businessDayFor } from "@/lib/staffing/time";
import { pacificWallTimeToUtcISO } from "@/lib/reports/timezone";
import { type Hm, shiftDurationMinutes } from "@/lib/staffing/schedule-core";
import { hashPin, isPinHash, verifyPin } from "@/lib/security/pin-hash";
import { decryptSecret } from "@/lib/security/at-rest-crypto";
import { clockOutBlocked, type OwnedDrawer } from "@/lib/registers/shift-end-core";
import { openDrawersWorkedBy } from "@/lib/registers/drawer-pop-store";
import { isMissingColumn } from "@/lib/payments/payee-banking-store";
import { BREAK_MIGRATION_MISSING, type BreakRequest } from "@/lib/staffing/break-clock-core";
import { readMealWatch } from "@/lib/staffing/lunch-choice-store";
import { MEAL_QUESTION, type MealAnswer } from "@/lib/staffing/meal-answer-core";

export type Employee = {
  id: string;
  full_name: string;
  staff_id: string | null;
  /**
   * Stored PIN credential. S-10: new saves are salted scrypt hashes
   * (`scrypt$...`); legacy rows may still hold the plaintext digits until the
   * PIN is next saved. NEVER render this value — the UI only shows "PIN set".
   */
  clock_pin: string | null;
  job_role: "sales" | "manager" | "lead" | "other";
  active: boolean;
  notes: string | null;
  /**
   * Slice 6: the employee's SecureAccess Washington (SAW) username ONLY — shown
   * back at the POS medical-verification step so the right budtender knows which
   * login to use. NEVER a password (SAW's own MFA finishes authentication).
   * Nullable; the column is added by migration 0126 (may be absent on older DBs).
   */
  saw_username: string | null;
  created_at: string;
  updated_at: string;
  /**
   * Owner master PIN. True only on rows returned by `getEmployeeByPin` when
   * the employee is linked (staff_id) to a login whose role is `owner`. The
   * owner's one PIN passes every PIN gate: manager/lead role checks, "a
   * different person must approve" checks and "approver must be clocked in"
   * checks. Never set from user input.
   */
  is_owner?: boolean;
};

/**
 * S-10: the DEFAULT employee selection EXCLUDES the direct-deposit banking
 * columns (migration 0057) so account numbers never flow into rosters,
 * schedules, sample logs, oversight views, etc. Payroll uses the dedicated
 * banking read below.
 */
const EMPLOYEE_COLUMNS =
  "id, full_name, staff_id, clock_pin, job_role, active, notes, saw_username, created_at, updated_at";

/** Per-employee direct-deposit banking — payroll/NACHA path ONLY. */
export type EmployeeBanking = {
  employee_id: string;
  bank_routing: string | null;
  bank_account_number: string | null;
  bank_account_type: "checking" | "savings" | null;
};

export type Shift = {
  id: string;
  employee_id: string;
  business_day: string;
  shift_role: "sales" | "manager" | "lead" | "other";
  status: "scheduled" | "open" | "closed";
  scheduled_start: string | null;
  scheduled_end: string | null;
  started_at: string | null;
  ended_at: string | null;
  notes: string | null;
};

export type TimePunch = {
  id: string;
  employee_id: string;
  shift_id: string | null;
  punch_kind: "work" | "break";
  clock_in_at: string;
  clock_out_at: string | null;
  minutes: number | null;
  source: string;
  notes: string | null;
  /** D211 (0348): 'lunch' | 'other' on a break punch; absent until 0348 is applied. */
  break_reason?: string | null;
  /** D211 (0348): the employee's words for the break. */
  break_note?: string | null;
  /** GW-105 (0407): the answer to the meal question at clock-out. */
  meal_answer?: MealAnswer | null;
};

// ---------------------------------------------------------------------------
// Employees
// ---------------------------------------------------------------------------

export async function listEmployees(opts?: { includeInactive?: boolean }): Promise<Employee[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  let q = admin
    .from("employees")
    .select(EMPLOYEE_COLUMNS)
    .order("full_name", { ascending: true });
  if (!opts?.includeInactive) q = q.eq("active", true);
  const { data } = await q;
  return (data as Employee[] | null) ?? [];
}

export async function getEmployee(id: string): Promise<Employee | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("employees")
    .select(EMPLOYEE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  return (data as Employee | null) ?? null;
}

/**
 * Resolve an employee from their clock PIN. S-10: PINs are stored as salted
 * scrypt hashes, so there is no direct `.eq("clock_pin", pin)` lookup any
 * more — we fetch the (small) active roster and verify each candidate.
 * Legacy plaintext rows still match by string equality until re-saved; when a
 * legacy row matches, it is transparently upgraded to a hash.
 */
export async function getEmployeeByPin(pin: string): Promise<Employee | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("employees")
    .select(EMPLOYEE_COLUMNS)
    .eq("active", true)
    .not("clock_pin", "is", null);
  const candidates = (data as Employee[] | null) ?? [];
  for (const emp of candidates) {
    const stored = emp.clock_pin ?? "";
    if (isPinHash(stored)) {
      if (verifyPin(pin, stored)) return withOwnerFlag(emp);
    } else if (stored === pin) {
      // Legacy plaintext match — upgrade to a hash on the spot (best-effort).
      await admin
        .from("employees")
        .update({ clock_pin: hashPin(pin) })
        .eq("id", emp.id)
        .then(() => {}, () => {});
      return withOwnerFlag(emp);
    }
  }
  return null;
}

/** Is this employee row linked to a login whose role is `owner`? */
export async function isOwnerEmployee(emp: Pick<Employee, "staff_id"> | null | undefined): Promise<boolean> {
  if (!emp?.staff_id || !isSupabaseServiceConfigured) return false;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("staff_profiles")
    .select("role")
    .eq("id", emp.staff_id)
    .maybeSingle();
  return (data as { role?: string } | null)?.role === "owner";
}

/** Owner master PIN: the login ids (staff_profiles.id) whose role is owner. */
export async function ownerStaffIds(): Promise<Set<string>> {
  if (!isSupabaseServiceConfigured) return new Set();
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("staff_profiles").select("id").eq("role", "owner").limit(20);
  return new Set(((data as { id: string }[] | null) ?? []).map((r) => r.id));
}

/** Owner master PIN: is this employee id the owner's employee row? */
export async function isOwnerEmployeeId(id: string | null | undefined): Promise<boolean> {
  if (!id || !isSupabaseServiceConfigured) return false;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("employees").select("staff_id").eq("id", id).maybeSingle();
  return isOwnerEmployee(data as { staff_id: string | null } | null);
}

/**
 * Owner master PIN: flag the owner and lift him to the approver role, so his
 * one PIN passes every manager/lead gate without each caller knowing about it.
 */
async function withOwnerFlag(emp: Employee): Promise<Employee> {
  if (!(await isOwnerEmployee(emp))) return emp;
  return { ...emp, is_owner: true, job_role: "manager" };
}

/**
 * S-10: the ONLY read path for employee direct-deposit banking. Used by the
 * payroll editor + NACHA generation exclusively; nothing else may select the
 * bank_* columns. Values encrypted at rest (encv1:) are decrypted here;
 * legacy plaintext passes through.
 */
export async function listEmployeeBanking(): Promise<EmployeeBanking[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("employees")
    .select("id, bank_routing, bank_account_number, bank_account_type");
  const rows =
    (data as
      | {
          id: string;
          bank_routing: string | null;
          bank_account_number: string | null;
          bank_account_type: "checking" | "savings" | null;
        }[]
      | null) ?? [];
  return rows.map((r) => ({
    employee_id: r.id,
    bank_routing: r.bank_routing ? decryptSecret(r.bank_routing) || null : null,
    bank_account_number: r.bank_account_number
      ? decryptSecret(r.bank_account_number) || null
      : null,
    bank_account_type: r.bank_account_type ?? null,
  }));
}

/**
 * Who has direct deposit saved (GAPS-1). Ids only; no bank detail leaves here.
 * Throws when it cannot be read: an empty answer would print a paper check for
 * somebody the bank file is also about to pay.
 */
export async function listEmployeeIdsWithDirectDeposit(): Promise<Set<string>> {
  if (!isSupabaseServiceConfigured) return new Set();
  const admin = createSupabaseAdminClient();
  let why = "the list came back incomplete";
  const res = await pagedAllChecked<{ id: string }>(async (from, to) => {
    const { data, error } = await admin
      .from("employees")
      .select("id")
      .not("bank_routing", "is", null)
      .not("bank_account_number", "is", null)
      .order("id")
      .range(from, to);
    if (error) why = error.message;
    return { ok: !error, rows: (data ?? []) as { id: string }[] };
  });
  if (!res.verdict.complete) throw new Error(`Could not read who has direct deposit: ${why}`);
  return new Set(res.rows.map((r) => r.id));
}

// ---------------------------------------------------------------------------
// Punches
// ---------------------------------------------------------------------------

/**
 * The currently-open WORK punch for an employee (clock_out_at IS NULL).
 *
 * D211: filtered to punch_kind = 'work'. Someone out on a lunch / other
 * break is NOT on the clock: the register treats them as not clocked in, and
 * they cannot be the on-duty second person. Use `openPunchAny` when the
 * question is "is there ANY open punch" (the toggle, offboarding).
 */
export async function openWorkPunch(employeeId: string): Promise<TimePunch | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("time_punches")
    .select("*")
    .eq("employee_id", employeeId)
    .eq("punch_kind", "work")
    .is("clock_out_at", null)
    .order("clock_in_at", { ascending: false })
    .limit(1);
  const rows = (data as TimePunch[] | null) ?? [];
  return rows[0] ?? null;
}

/** D211: the employee's open punch of EITHER kind (work or break), newest first. For screens. */
export async function openPunchAny(employeeId: string): Promise<TimePunch | null> {
  const read = await readOpenPunch(employeeId);
  return read.ok ? read.punch : null;
}

/**
 * GW-148: the same read for the clock itself. A failed read must not look like
 * "not clocked in": the next tap would open a second shift beside the first.
 */
export async function readOpenPunch(employeeId: string): Promise<{ ok: true; punch: TimePunch | null } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: true, punch: null };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("time_punches")
    .select("*")
    .eq("employee_id", employeeId)
    .is("clock_out_at", null)
    .order("clock_in_at", { ascending: false })
    .limit(1);
  if (error) return { ok: false, error: `The time clock could not be read, so nothing was changed: ${error.message}. Try again.` };
  const rows = (data as TimePunch[] | null) ?? [];
  return { ok: true, punch: rows[0] ?? null };
}

/** D211: everyone out on a break right now (an open break punch each). */
export async function onBreakNow(): Promise<{ employee: Employee; punch: TimePunch }[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("time_punches")
    .select("*")
    .is("clock_out_at", null)
    .eq("punch_kind", "break")
    .order("clock_in_at", { ascending: true });
  if (error) return [];
  const punches = (data as TimePunch[] | null) ?? [];
  if (punches.length === 0) return [];
  const ids = [...new Set(punches.map((p) => p.employee_id))];
  const { data: emps } = await admin.from("employees").select(EMPLOYEE_COLUMNS).in("id", ids);
  const byId = new Map(((emps as Employee[] | null) ?? []).map((e) => [e.id, e]));
  return punches
    .map((p) => ({ employee: byId.get(p.employee_id), punch: p }))
    .filter((x): x is { employee: Employee; punch: TimePunch } => Boolean(x.employee));
}

/** All employees currently on the clock (one open work punch each). */
export async function onTheClock(): Promise<
  { employee: Employee; punch: TimePunch }[]
> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("time_punches")
    .select("*")
    .is("clock_out_at", null)
    .eq("punch_kind", "work")
    .order("clock_in_at", { ascending: true });
  const punches = (data as TimePunch[] | null) ?? [];
  if (punches.length === 0) return [];
  const ids = [...new Set(punches.map((p) => p.employee_id))];
  const { data: emps } = await admin.from("employees").select(EMPLOYEE_COLUMNS).in("id", ids);
  const byId = new Map(((emps as Employee[] | null) ?? []).map((e) => [e.id, e]));
  return punches
    .map((p) => ({ employee: byId.get(p.employee_id), punch: p }))
    .filter((x): x is { employee: Employee; punch: TimePunch } => Boolean(x.employee));
}

/**
 * Fix Phase 6 (G-61, owner D84): the OPEN drawers this employee is working.
 *
 * Owner D132 (2026-11-02, "Clock out allowed after first blind count, not
 * after second count closing the till."): only a drawer still OPEN blocks
 * (status 'open'); once the blind count is done on the iPad the drawer is
 * 'closed' and the office second count / reconcile are not waited for. And
 * the drawer is the cashier's who works it (D129, drawer-pop-core#custodianOf:
 * the one ringing its sales), not whoever happened to count it in: on
 * 2026-11-01 a manager counted SR1 in for the evening cashier and was then
 * refused at clock-out on his own drawer's close because of it.
 *
 * A read error returns an empty list on purpose: the guard must never trap
 * someone on the clock because the database hiccupped (they would be paid
 * for time they did not work, and the drawer is still caught by the close
 * and reconcile steps).
 */
export async function openDrawersOwnedBy(employeeId: string): Promise<OwnedDrawer[]> {
  return openDrawersWorkedBy(employeeId);
}

export type ClockAction = "in" | "out" | "break_start" | "break_end";

export type ClockResult =
  | { ok: true; action: ClockAction; punch: TimePunch; shiftId: string }
  /** needMeal (GW-105): nothing is wrong, the person must answer the meal question first. */
  | { ok: false; error: string; needMeal?: true };

export type ClockSource = "web" | "station" | "phone" | "manager_edit" | "register";

/** D211: is the person on the clock (working) after this action? */
export function onClockAfter(action: ClockAction): boolean {
  return action === "in" || action === "break_end";
}

/**
 * D211 (owner: "There needs to be an option to clock out for lunch, or, for
 * an “other” reason"): leave the floor for a break WITHOUT closing the drawer.
 *
 * The D84 drawer guard is deliberately NOT run: the employee is still on
 * today's shift and the drawer stays theirs (the register locks behind
 * them). The break punch is written FIRST, so a refusal (for example 0348
 * not applied yet) leaves the work punch untouched; only then is the work
 * punch closed. If that close fails the break punch is removed again.
 */
export async function startBreak(employeeId: string, req: BreakRequest, source: ClockSource): Promise<ClockResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const emp = await getEmployee(employeeId);
  if (!emp || !emp.active) return { ok: false, error: "Employee not found or inactive." };
  const now = await readOpenPunch(employeeId);
  if (!now.ok) return now;
  const open = now.punch;
  if (!open) return { ok: false, error: "Not clocked in, so there is no shift to take a break from. Clock in first." };
  if (open.punch_kind === "break") return { ok: false, error: "Already on a break. Tap Back from break first." };

  const nowISO = new Date().toISOString();
  const { data: brk, error: brkErr } = await admin
    .from("time_punches")
    .insert({
      employee_id: employeeId,
      shift_id: open.shift_id,
      punch_kind: "break",
      clock_in_at: nowISO,
      source,
      break_reason: req.reason,
      break_note: req.note,
    })
    .select("*")
    .single();
  if (brkErr || !brk) {
    if (isMissingColumn(brkErr)) return { ok: false, error: BREAK_MIGRATION_MISSING };
    return { ok: false, error: `Could not start the break: ${brkErr?.message ?? "no row returned"}.` };
  }
  const minutes = punchMinutes(open.clock_in_at, nowISO);
  const { error: closeErr } = await admin
    .from("time_punches")
    .update({ clock_out_at: nowISO, minutes })
    .eq("id", open.id);
  if (closeErr) {
    const { error: undoErr } = await admin.from("time_punches").delete().eq("id", (brk as TimePunch).id);
    return {
      ok: false,
      error:
        `Could not close the work punch for the break: ${closeErr.message}.` +
        (undoErr ? ` The break punch could not be removed either (${undoErr.message}); a manager should check Hours.` : " Nothing changed."),
    };
  }
  return { ok: true, action: "break_start", punch: brk as TimePunch, shiftId: open.shift_id ?? "" };
}

/**
 * D211: back from a break. A new work punch opens on the SAME shift first,
 * then the break punch is closed (if that fails the new work punch is
 * removed, so the record never shows both open by our hand for long).
 */
export async function endBreak(employeeId: string, source: ClockSource): Promise<ClockResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const now = await readOpenPunch(employeeId);
  if (!now.ok) return now;
  const open = now.punch;
  if (!open || open.punch_kind !== "break") return { ok: false, error: "Not on a break." };
  const nowISO = new Date().toISOString();
  const { data: work, error: workErr } = await admin
    .from("time_punches")
    .insert({ employee_id: employeeId, shift_id: open.shift_id, punch_kind: "work", clock_in_at: nowISO, source })
    .select("*")
    .single();
  if (workErr || !work) return { ok: false, error: `Could not clock back in: ${workErr?.message ?? "no row returned"}.` };
  const minutes = punchMinutes(open.clock_in_at, nowISO);
  const { data: closed, error: closeErr } = await admin
    .from("time_punches")
    .update({ clock_out_at: nowISO, minutes })
    .eq("id", open.id)
    .select("*")
    .single();
  if (closeErr || !closed) {
    await admin.from("time_punches").delete().eq("id", (work as TimePunch).id);
    return { ok: false, error: `Could not end the break: ${closeErr?.message ?? "no row returned"}. Nothing changed.` };
  }
  // The returned punch is the CLOSED break (it carries the reason for the banner and audit).
  return { ok: true, action: "break_end", punch: closed as TimePunch, shiftId: open.shift_id ?? "" };
}

/**
 * Toggle clock in/out for an employee. On clock-in we open (or reuse) the
 * employee's OPEN shift for today and create a work punch. On clock-out we close
 * the open work punch and stamp worked minutes. Single open punch enforced.
 */
export async function toggleClock(
  employeeId: string,
  source: ClockSource = "web",
  meal: MealAnswer | null = null,
): Promise<ClockResult> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const emp = await getEmployee(employeeId);
  if (!emp || !emp.active) return { ok: false, error: "Employee not found or inactive." };

  const now = await readOpenPunch(employeeId);
  if (!now.ok) return now;
  const open = now.punch;
  const nowISO = new Date().toISOString();

  // D211: a plain toggle while on a break means "I'm back".
  if (open && open.punch_kind === "break") return endBreak(employeeId, source);

  if (open) {
    // Fix Phase 6 (G-61, owner D84, Q-E-6: "Block. I don't want to clock out
    // on the register change out step."): a clock-out is refused while this
    // employee still owns an open drawer. Every punch path (register sync,
    // lock screen, station PIN pad, phone, back office) comes through here.
    const guard = clockOutBlocked({ isClockOut: true, source, owned: await openDrawersOwnedBy(employeeId) });
    if (guard.blocked) return { ok: false, error: guard.message };

    // GW-105: over 5 hours in a row with no lunch on the clock needs an answer.
    const watch = await readMealWatch([employeeId], nowISO);
    if (!watch.ok) return { ok: false, error: `${watch.error} Nothing was changed. Try again.` };
    const ask = watch.by.get(employeeId)?.ask === true;
    if (ask && !meal) return { ok: false, needMeal: true, error: `${MEAL_QUESTION} Answer yes or no to clock out.` };

    // Clock OUT.
    const minutes = punchMinutes(open.clock_in_at, nowISO);
    const { data, error } = await admin
      .from("time_punches")
      .update({ clock_out_at: nowISO, minutes, ...(ask ? { meal_answer: meal } : {}) })
      .eq("id", open.id)
      .select("*")
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? "Failed to clock out." };
    return { ok: true, action: "out", punch: data as TimePunch, shiftId: open.shift_id ?? "" };
  }

  // Clock IN — find/open today's shift.
  const businessDay = businessDayFor(nowISO);
  let shiftId: string;
  const { data: existingShift } = await admin
    .from("shifts")
    .select("*")
    .eq("employee_id", employeeId)
    .eq("business_day", businessDay)
    .in("status", ["scheduled", "open"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingShift) {
    shiftId = (existingShift as Shift).id;
    if ((existingShift as Shift).status !== "open") {
      await admin
        .from("shifts")
        .update({ status: "open", started_at: (existingShift as Shift).started_at ?? nowISO })
        .eq("id", shiftId);
    }
  } else {
    const { data: newShift, error: shiftErr } = await admin
      .from("shifts")
      .insert({
        employee_id: employeeId,
        business_day: businessDay,
        shift_role: emp.job_role,
        status: "open",
        started_at: nowISO,
      })
      .select("id")
      .single();
    if (shiftErr || !newShift) return { ok: false, error: shiftErr?.message ?? "Failed to open shift." };
    shiftId = (newShift as { id: string }).id;
  }

  const { data: punch, error: punchErr } = await admin
    .from("time_punches")
    .insert({
      employee_id: employeeId,
      shift_id: shiftId,
      punch_kind: "work",
      clock_in_at: nowISO,
      source,
    })
    .select("*")
    .single();
  if (punchErr || !punch) return { ok: false, error: punchErr?.message ?? "Failed to clock in." };
  return { ok: true, action: "in", punch: punch as TimePunch, shiftId };
}

/** Punches for an employee on a given Pacific business day. */
export async function punchesForDay(employeeId: string, businessDay: string): Promise<TimePunch[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  // We can't filter by Pacific day in SQL cheaply; pull recent and filter in app.
  const { data } = await admin
    .from("time_punches")
    .select("*")
    .eq("employee_id", employeeId)
    .order("clock_in_at", { ascending: true });
  const all = (data as TimePunch[] | null) ?? [];
  return all.filter((p) => businessDayFor(p.clock_in_at) === businessDay);
}

/** Recent shifts (most recent first) for the management view. */
export async function listRecentShifts(limit = 60): Promise<(Shift & { employee_name: string })[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("shifts")
    .select("*")
    .order("business_day", { ascending: false })
    .order("started_at", { ascending: false })
    .limit(limit);
  const shifts = (data as Shift[] | null) ?? [];
  if (shifts.length === 0) return [];
  const ids = [...new Set(shifts.map((s) => s.employee_id))];
  const { data: emps } = await admin.from("employees").select("id, full_name").in("id", ids);
  const byId = new Map(((emps as { id: string; full_name: string }[] | null) ?? []).map((e) => [e.id, e.full_name]));
  return shifts.map((s) => ({ ...s, employee_name: byId.get(s.employee_id) ?? "—" }));
}

// ---------------------------------------------------------------------------
// Schedule builder (Slice 69 — item 4)
// ---------------------------------------------------------------------------

/** SCHEDULED shifts for a Pacific week [startYmd, endYmd] inclusive. */
export async function listScheduledShiftsForWeek(
  startYmd: string,
  endYmd: string,
): Promise<Shift[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("shifts")
    .select("*")
    .gte("business_day", startYmd)
    .lte("business_day", endYmd)
    .order("business_day", { ascending: true })
    .order("scheduled_start", { ascending: true });
  return (data as Shift[] | null) ?? [];
}

/** Create a SCHEDULED shift; converts Pacific wall times to UTC for storage. */
export async function createScheduledShift(input: {
  employeeId: string;
  businessDay: string;
  shiftRole: Shift["shift_role"];
  start: Hm;
  end: Hm;
  notes?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured" };
  const admin = createSupabaseAdminClient();
  const startISO = pacificWallTimeToUtcISO(input.businessDay, {
    h: input.start.h,
    m: input.start.m,
    s: 0,
    ms: 0,
  });
  // If the end wraps past midnight, the end lands on the next calendar day.
  const endsNextDay = shiftDurationMinutes(input.start, input.end) > 0 && input.end.h * 60 + input.end.m <= input.start.h * 60 + input.start.m;
  const endYmd = endsNextDay ? nextYmd(input.businessDay) : input.businessDay;
  const endISO = pacificWallTimeToUtcISO(endYmd, { h: input.end.h, m: input.end.m, s: 0, ms: 0 });

  const { data, error } = await admin
    .from("shifts")
    .insert({
      employee_id: input.employeeId,
      business_day: input.businessDay,
      shift_role: input.shiftRole,
      status: "scheduled",
      scheduled_start: startISO,
      scheduled_end: endISO,
      notes: input.notes ?? null,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Could not create shift." };
  return { ok: true, id: (data as { id: string }).id };
}

/** Update a SCHEDULED shift's times/role/notes. */
export async function updateScheduledShift(input: {
  id: string;
  businessDay: string;
  shiftRole: Shift["shift_role"];
  start: Hm;
  end: Hm;
  notes?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured" };
  const admin = createSupabaseAdminClient();
  const startISO = pacificWallTimeToUtcISO(input.businessDay, { h: input.start.h, m: input.start.m, s: 0, ms: 0 });
  const endsNextDay = input.end.h * 60 + input.end.m <= input.start.h * 60 + input.start.m;
  const endYmd = endsNextDay ? nextYmd(input.businessDay) : input.businessDay;
  const endISO = pacificWallTimeToUtcISO(endYmd, { h: input.end.h, m: input.end.m, s: 0, ms: 0 });
  const { error } = await admin
    .from("shifts")
    .update({
      shift_role: input.shiftRole,
      scheduled_start: startISO,
      scheduled_end: endISO,
      notes: input.notes ?? null,
    })
    .eq("id", input.id)
    .eq("status", "scheduled");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Delete a SCHEDULED shift (only if not yet opened/worked). */
export async function deleteScheduledShift(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured" };
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("shifts").delete().eq("id", id).eq("status", "scheduled");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Copy every SCHEDULED shift from one Pacific week onto another, shifting each
 * shift by the same number of days. Idempotency is the caller's concern; this
 * inserts fresh scheduled rows. Returns how many were copied.
 */
export async function copyWeekSchedule(
  fromMondayYmd: string,
  toMondayYmd: string,
): Promise<{ ok: true; copied: number } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Supabase not configured" };
  const admin = createSupabaseAdminClient();
  const fromEnd = addDaysYmdLocal(fromMondayYmd, 6);
  const source = await listScheduledShiftsForWeek(fromMondayYmd, fromEnd);
  const scheduled = source.filter((s) => s.status === "scheduled");
  if (scheduled.length === 0) return { ok: true, copied: 0 };

  const dayOffset = diffDaysYmd(fromMondayYmd, toMondayYmd);
  const rows = scheduled.map((s) => {
    const newDay = addDaysYmdLocal(s.business_day, dayOffset);
    const newStart = s.scheduled_start ? shiftISOByDays(s.scheduled_start, dayOffset) : null;
    const newEnd = s.scheduled_end ? shiftISOByDays(s.scheduled_end, dayOffset) : null;
    return {
      employee_id: s.employee_id,
      business_day: newDay,
      shift_role: s.shift_role,
      status: "scheduled" as const,
      scheduled_start: newStart,
      scheduled_end: newEnd,
      notes: s.notes,
    };
  });
  const { error } = await admin.from("shifts").insert(rows);
  if (error) return { ok: false, error: error.message };
  return { ok: true, copied: rows.length };
}

// -- small local date helpers (kept private to avoid importing client core) --
function addDaysYmdLocal(ymd: string, days: number): string {
  const [y, mo, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}
function nextYmd(ymd: string): string {
  return addDaysYmdLocal(ymd, 1);
}
function diffDaysYmd(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ams = Date.UTC(ay, am - 1, ad);
  const bms = Date.UTC(by, bm - 1, bd);
  return Math.round((bms - ams) / 86400000);
}
function shiftISOByDays(iso: string, days: number): string {
  const dt = new Date(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString();
}

// ---------------------------------------------------------------------------
// Slice 70 [item 8] — hour adjustments (manager punch management)
// ---------------------------------------------------------------------------

export type PunchWithEmployee = TimePunch & { employee_name: string; job_role: string };

/**
 * All time punches whose clock-in falls on a given Pacific business day,
 * joined with the employee name. Used by the hour-adjustment view. We pull a
 * generous recent window and filter by Pacific day in app (see punchesForDay).
 */
export async function listPunchesForDayAll(businessDay: string): Promise<PunchWithEmployee[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  // Window: clock_in within [day-1, day+2) UTC covers all Pacific-day punches.
  const startUtc = pacificWallTimeToUtcISO(businessDay, "start");
  const endUtc = pacificWallTimeToUtcISO(businessDay, "end");
  // Widen by 12h each side for tz safety.
  const lo = new Date(Date.parse(startUtc) - 12 * 3600000).toISOString();
  const hi = new Date(Date.parse(endUtc) + 12 * 3600000).toISOString();
  const { data } = await admin
    .from("time_punches")
    .select("*, employees(full_name, job_role)")
    .gte("clock_in_at", lo)
    .lte("clock_in_at", hi)
    .order("clock_in_at", { ascending: true });
  const rows = (data as (TimePunch & { employees: { full_name: string; job_role: string } | null })[] | null) ?? [];
  return rows
    .filter((r) => businessDayFor(r.clock_in_at) === businessDay)
    .map((r) => {
      const { employees, ...rest } = r;
      return {
        ...(rest as TimePunch),
        employee_name: employees?.full_name ?? "—",
        job_role: employees?.job_role ?? "sales",
      };
    });
}

/** Fetch a single punch by id (for edit forms / validation). */
export async function getPunch(id: string): Promise<{ ok: true; punch: TimePunch } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("time_punches").select("*").eq("id", id).maybeSingle();
  if (error) return { ok: false, error: `The punch could not be read, so nothing was changed: ${error.message}. Try again.` };
  return data ? { ok: true, punch: data as TimePunch } : { ok: false, error: "Punch not found." };
}

type PunchWrite = { clock_in_at: string; clock_out_at: string | null; notes: string };

/**
 * Update an existing punch's in/out times + note. Recomputes minutes. If
 * clock_out ends up before clock_in (after UTC conversion) we reject.
 */
export async function updatePunchTimes(
  id: string,
  write: PunchWrite,
): Promise<{ ok: true; minutes: number | null } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  let minutes: number | null = null;
  if (write.clock_out_at) {
    if (Date.parse(write.clock_out_at) <= Date.parse(write.clock_in_at)) {
      return { ok: false, error: "Clock-out must be after clock-in." };
    }
    minutes = punchMinutes(write.clock_in_at, write.clock_out_at);
  }
  // GW-136. Both days: where the punch is now, and where it is going.
  const was = await admin.from("time_punches").select("clock_in_at").eq("id", id).maybeSingle();
  if (was.error || !was.data) return { ok: false, error: was.error?.message ?? "Punch not found." };
  const open = await openHoursForEdit([(was.data as { clock_in_at: string }).clock_in_at, write.clock_in_at]);
  if (!open.ok) return open;
  const { error } = await admin
    .from("time_punches")
    .update({
      clock_in_at: write.clock_in_at,
      clock_out_at: write.clock_out_at,
      minutes,
      notes: write.notes,
      source: "manager_edit",
    })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, minutes };
}

/**
 * Create a brand-new manual punch for an employee (e.g. someone forgot to
 * clock in entirely). Opens/reuses that employee's shift for the Pacific
 * business day of the clock-in, then inserts a work punch.
 */
export async function createManualPunch(input: {
  employeeId: string;
  clockInUtc: string;
  clockOutUtc: string | null;
  notes: string;
  /** D211: a manager can record a missed lunch / other break (needs 0348). */
  breakReq?: BreakRequest | null;
}): Promise<{ ok: true; id: string; minutes: number | null } | { ok: false; error: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "Database not configured." };
  const admin = createSupabaseAdminClient();
  const emp = await getEmployee(input.employeeId);
  if (!emp) return { ok: false, error: "Employee not found." };

  let minutes: number | null = null;
  if (input.clockOutUtc) {
    if (Date.parse(input.clockOutUtc) <= Date.parse(input.clockInUtc)) {
      return { ok: false, error: "Clock-out must be after clock-in." };
    }
    minutes = punchMinutes(input.clockInUtc, input.clockOutUtc);
  }
  const open = await openHoursForEdit([input.clockInUtc]);
  if (!open.ok) return open;

  const businessDay = businessDayFor(input.clockInUtc);
  let shiftId: string;
  const { data: existingShift } = await admin
    .from("shifts")
    .select("id, status, started_at")
    .eq("employee_id", input.employeeId)
    .eq("business_day", businessDay)
    .in("status", ["scheduled", "open", "closed"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingShift) {
    shiftId = (existingShift as { id: string }).id;
  } else {
    const { data: newShift, error: shiftErr } = await admin
      .from("shifts")
      .insert({
        employee_id: input.employeeId,
        business_day: businessDay,
        shift_role: emp.job_role,
        status: input.clockOutUtc ? "closed" : "open",
        started_at: input.clockInUtc,
      })
      .select("id")
      .single();
    if (shiftErr || !newShift) return { ok: false, error: shiftErr?.message ?? "Failed to open shift." };
    shiftId = (newShift as { id: string }).id;
  }

  const { data: punch, error: punchErr } = await admin
    .from("time_punches")
    .insert({
      employee_id: input.employeeId,
      shift_id: shiftId,
      punch_kind: input.breakReq ? "break" : "work",
      clock_in_at: input.clockInUtc,
      clock_out_at: input.clockOutUtc,
      minutes,
      source: "manager_edit",
      notes: input.notes,
      ...(input.breakReq ? { break_reason: input.breakReq.reason, break_note: input.breakReq.note } : {}),
    })
    .select("id")
    .single();
  if (punchErr || !punch) {
    if (input.breakReq && isMissingColumn(punchErr)) return { ok: false, error: BREAK_MIGRATION_MISSING };
    return { ok: false, error: punchErr?.message ?? "Failed to create punch." };
  }
  return { ok: true, id: (punch as { id: string }).id, minutes };
}
