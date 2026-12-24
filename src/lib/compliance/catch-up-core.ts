/**
 * src/lib/compliance/catch-up-core.ts  (D-BACKLOG-1)
 *
 * Owner, verbatim (2026-12-23):
 * "We need to pivot to fixing some smaller ticket items. Like being able to go
 * back through all history for all data that was missed. For example, there
 * are days I have missed in register activity that I can not access because
 * they are too far back in history or something. This is an issue in other
 * areas too, so it's important to look through the files to find anywhere
 * that would not allow me to go back and finish missed days or missed tasks,
 * etc. daily deposits may have this issue, clearing old compliance issues like
 * old dor sales tax payment being done. Things like that. The system is new,
 * and I am struggling to get my team to use it properly, but things have been
 * missed and I need a way to go back and clear out any and all old and missed
 * work and tasks."
 *
 * PURE helpers (no DB) behind the catch-up screens:
 *  - every PAST period of every compliance-calendar task since the start date,
 *    and which of them were missed (not signed off, not dismissed);
 *  - the drawer-history view (needs work / date range / recent);
 *  - merging the "needs work" drawers into the Register Activity list;
 *  - the bank-deposit "show from" date and the checklist catch-up day.
 */
import { dueDateForPeriod } from "./ccrs-deadline-core";
import {
  CALENDAR_TASKS,
  addDays,
  compareDates,
  daysInMonth,
  dorExciseDueDate,
  formatPlainDate,
  isQuarterlyReturn,
  isYearlyReturn,
  pendingPeriodFor,
  quarterlyReturnPeriod,
  yearlyReturnPeriod,
  weekdayOf,
  type CalendarTaskDef,
  type CalendarTaskId,
  type DoneMap,
  type PendingPeriod,
  type PlainDate,
} from "./compliance-calendar-core";
import { EMPTY_CONTEXT, waiverKey, type ObligationContext, type WaivableObligation } from "./obligation-waiver-core";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** "All history" for a query: older than any record this store can have. */
export const ALL_HISTORY_FROM = "2000-01-01";
/** Hard stop so a bad start date can never build an endless list. */
export const MAX_MISSED = 600;

export function isIsoDay(s: unknown): s is string {
  if (typeof s !== "string" || !ISO.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function toPlain(iso: string): PlainDate {
  return { y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)) };
}
const mk = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
const nextMonth = (y: number, m: number): [number, number] => (m === 12 ? [y + 1, 1] : [y, m + 1]);

/**
 * Where the catch-up list starts: the owner's ?since= day, else the first day
 * of sales (CCRS page), else January 1 of this year.
 */
export function backlogStart(override: unknown, startDate: string | null, today: PlainDate): string {
  if (isIsoDay(override)) return override;
  if (isIsoDay(startDate)) return startDate;
  return `${today.y}-01-01`;
}

/** Every period of a task from `startIso` up to (not including) today's pending one, oldest first. */
export function pastPeriodsFor(id: CalendarTaskId, today: PlainDate, startIso: string): PendingPeriod[] {
  if (!isIsoDay(startIso)) return [];
  const start = toPlain(startIso);
  const pending = pendingPeriodFor(id, today);
  const out: PendingPeriod[] = [];
  if (id === "ccrs_weekly") {
    let ws = addDays(start, -weekdayOf(start)); // the Sunday on/before the start
    const stop = toPlain(pending.periodKey.slice(2));
    while (compareDates(ws, stop) < 0 && out.length < MAX_MISSED) {
      const sat = addDays(ws, 6);
      out.push({ periodKey: `W-${formatPlainDate(ws)}`, periodLabel: `Week ${formatPlainDate(ws)} – ${formatPlainDate(sat)}`, dueDate: addDays(sat, 1) });
      ws = addDays(ws, 7);
    }
    return out;
  }
  if (id === "scale_calibration") {
    for (let y = start.y; y < Number(pending.periodKey) && out.length < MAX_MISSED; y++) {
      out.push({ periodKey: String(y), periodLabel: `Calendar year ${y}`, dueDate: { y, m: 12, d: 31 } });
    }
    return out;
  }
  if (isYearlyReturn(id)) {
    for (let y = start.y; String(y) < pending.periodKey && out.length < MAX_MISSED; y++) out.push(yearlyReturnPeriod(id, y));
    return out;
  }
  if (isQuarterlyReturn(id)) {
    let [y, q] = [start.y, Math.ceil(start.m / 3)];
    while (`${y}-Q${q}` < pending.periodKey && out.length < MAX_MISSED) {
      out.push(quarterlyReturnPeriod(id, { year: y, quarter: q as 1 | 2 | 3 | 4 }));
      [y, q] = q === 4 ? [y + 1, 1] : [y, q + 1];
    }
    return out;
  }
  let [y, m] = [start.y, start.m];
  while (mk(y, m) < pending.periodKey && out.length < MAX_MISSED) {
    const label = `${MONTHS[m - 1]} ${y}`;
    const [ny, nm] = nextMonth(y, m);
    const due: PlainDate =
      id === "liq1295" ? toPlain(dueDateForPeriod({ year: y, month: m })) : id === "dor_excise" ? toPlain(dorExciseDueDate(y, m).dueDate) : { y, m, d: daysInMonth(y, m) };
    out.push({ periodKey: mk(y, m), periodLabel: label, dueDate: due });
    [y, m] = [ny, nm];
  }
  return out;
}

export type MissedPeriod = { task: CalendarTaskDef; period: PendingPeriod; daysLate: number };

/**
 * Past periods nobody signed off. A period with a written dismissal on the CCRS
 * page (LIQ-1295 / weekly CCRS) is not missed. Oldest first within each task.
 */
export function missedPeriods(today: PlainDate, done: DoneMap, startIso: string, ctx: ObligationContext = EMPTY_CONTEXT): MissedPeriod[] {
  const out: MissedPeriod[] = [];
  const t0 = Date.UTC(today.y, today.m - 1, today.d);
  for (const task of CALENDAR_TASKS) {
    for (const period of pastPeriodsFor(task.id, today, startIso)) {
      if (done[task.id]?.[period.periodKey]) continue;
      if ((task.id === "liq1295" || task.id === "ccrs_weekly") && ctx.waivers.get(waiverKey(task.id as WaivableObligation, period.periodKey))) continue;
      const due = Date.UTC(period.dueDate.y, period.dueDate.m - 1, period.dueDate.d);
      if (out.length < MAX_MISSED) out.push({ task, period, daysLate: Math.max(0, Math.round((t0 - due) / 86_400_000)) });
    }
  }
  return out;
}

/** Group missed periods by task id, for one card per obligation. */
export function groupMissed(list: readonly MissedPeriod[]): { task: CalendarTaskDef; periods: MissedPeriod[] }[] {
  return CALENDAR_TASKS.map((task) => ({ task, periods: list.filter((x) => x.task.id === task.id) })).filter((g) => g.periods.length > 0);
}

/** "liq1295|2026-03" pairs from a bulk form; junk dropped, duplicates removed. */
export function parsePeriodPairs(raw: readonly unknown[]): { taskId: CalendarTaskId; periodKey: string }[] {
  const ids = new Set<string>(CALENDAR_TASKS.map((t) => t.id));
  const seen = new Set<string>();
  const out: { taskId: CalendarTaskId; periodKey: string }[] = [];
  for (const r of raw) {
    if (typeof r !== "string" || seen.has(r)) continue;
    const [taskId, periodKey, extra] = r.split("|");
    if (extra !== undefined || !ids.has(taskId ?? "") || !periodKey || periodKey.length > 40) continue;
    seen.add(r);
    out.push({ taskId: taskId as CalendarTaskId, periodKey });
  }
  return out;
}

// ── Drawer history ────────────────────────────────────────────────────────
export type DrawerHistoryView =
  | { mode: "needs_work"; from: null; to: null; error: null }
  | { mode: "range"; from: string; to: string; error: null }
  | { mode: "recent"; from: null; to: null; error: string | null };

/** ?view=needs_work, or ?from=&to= (any age), else the recent page. */
export function resolveDrawerHistoryView(sp: { view?: string; from?: string; to?: string }, today: string): DrawerHistoryView {
  if (sp.view === "needs_work") return { mode: "needs_work", from: null, to: null, error: null };
  if (!sp.from && !sp.to) return { mode: "recent", from: null, to: null, error: null };
  const from = sp.from || ALL_HISTORY_FROM;
  const to = sp.to || today;
  if (!isIsoDay(from) || !isIsoDay(to)) return { mode: "recent", from: null, to: null, error: "Pick real dates (YYYY-MM-DD). Showing the most recent drawers instead." };
  if (from > to) return { mode: "recent", from: null, to: null, error: "The From day is after the To day. Showing the most recent drawers instead." };
  return { mode: "range", from, to, error: null };
}

/** Add `extra` rows not already in `base` (by id), keeping base order, extras oldest-first after. */
export function mergeById<T extends { id: string; business_day: string }>(base: readonly T[], extra: readonly T[]): T[] {
  const have = new Set(base.map((s) => s.id));
  const add = extra.filter((s) => !have.has(s.id)).sort((a, b) => (a.business_day < b.business_day ? 1 : a.business_day > b.business_day ? -1 : 0));
  return [...base, ...add];
}

// ── Bank deposits & checklists ───────────────────────────────────────────
/** ?deposits_from=YYYY-MM-DD or "all"; null = the default window. */
export function depositSince(raw: unknown, today: string): string | null {
  if (raw === "all") return ALL_HISTORY_FROM;
  return isIsoDay(raw) && raw <= today ? raw : null;
}

/** A PAST checklist day from ?day= (today or later, or junk, is null = today's sheet). */
export function catchUpDay(raw: unknown, today: string): string | null {
  return isIsoDay(raw) && raw < today ? raw : null;
}

// ── Self-tests ───────────────────────────────────────────────────────────
export function __runCatchUpTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, what: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`catch-up-core FAILED: ${what}`);
    }
  };
  const today: PlainDate = { y: 2026, m: 12, d: 23 };

  ok(backlogStart("2026-03-15", "2026-05-01", today) === "2026-03-15", "override wins");
  ok(backlogStart("junk", "2026-05-01", today) === "2026-05-01", "start date next");
  ok(backlogStart(undefined, null, today) === "2026-01-01", "Jan 1 fallback");

  const dor = pastPeriodsFor("dor_excise", today, "2026-06-10");
  ok(dor.length === 5 && dor[0]!.periodKey === "2026-06" && dor[4]!.periodKey === "2026-10", "DOR Jun..Oct (Nov is pending)");
  ok(formatPlainDate(dor[0]!.dueDate) === dorExciseDueDate(2026, 6).dueDate, "DOR due date rolled like the calendar");
  const liq = pastPeriodsFor("liq1295", today, "2026-06-10");
  ok(liq.length === 5 && formatPlainDate(liq[4]!.dueDate) === "2026-11-20", "LIQ Oct due Nov 20");
  const cctv = pastPeriodsFor("cctv_retention", today, "2026-06-10");
  ok(cctv.length === 6 && cctv[5]!.periodKey === "2026-11" && formatPlainDate(cctv[5]!.dueDate) === "2026-11-30", "CCTV Jun..Nov");
  const wk = pastPeriodsFor("ccrs_weekly", today, "2026-12-01");
  // pending week = Dec 13-19; start Tue Dec 1 -> weeks of Nov 29 and Dec 6
  ok(wk.length === 2 && wk[0]!.periodKey === "W-2026-11-29" && wk[1]!.periodKey === "W-2026-12-06", "weeks before the pending one");
  ok(formatPlainDate(wk[1]!.dueDate) === "2026-12-13", "week due the Sunday after");
  ok(pastPeriodsFor("scale_calibration", today, "2024-05-01").map((p) => p.periodKey).join() === "2024,2025", "past years");
  ok(pastPeriodsFor("form_941", { y: 2027, m: 8, d: 1 }, "2026-11-01").map((p) => p.periodKey).join() === "2026-Q4,2027-Q1", "941 quarters from the first live one");
  ok(pastPeriodsFor("wa_quarterly", today, "2026-11-01").length === 0, "Q4 2026 has not ended yet: nothing missed");
  ok(pastPeriodsFor("form_940", { y: 2029, m: 1, d: 5 }, "2026-11-01").map((p) => p.periodKey).join() === "2026,2027", "940 years");
  ok(pastPeriodsFor("dor_excise", today, "bad").length === 0, "bad start: nothing");
  ok(pastPeriodsFor("dor_excise", { y: 2027, m: 1, d: 5 }, "2026-11-01").map((p) => p.periodKey).join() === "2026-11", "year roll");
  ok(pastPeriodsFor("ccrs_weekly", today, "2000-01-01").length === MAX_MISSED, "capped");

  const done: DoneMap = { dor_excise: { "2026-06": { doneAt: "x", byEmail: null } } };
  const waivers = new Map([[waiverKey("liq1295", "2026-07"), { obligation: "liq1295", periodKey: "2026-07", reason: "closed", waivedByEmail: null, waivedAt: "x" }]]);
  const ctx = { startDate: "2026-06-10", waivers } as unknown as ObligationContext;
  const m = missedPeriods(today, done, "2026-06-10", ctx);
  ok(!m.some((x) => x.task.id === "dor_excise" && x.period.periodKey === "2026-06"), "signed-off DOR month not missed");
  ok(m.some((x) => x.task.id === "dor_excise" && x.period.periodKey === "2026-07"), "unsigned DOR month missed");
  ok(!m.some((x) => x.task.id === "liq1295" && x.period.periodKey === "2026-07"), "dismissed LIQ month not missed");
  ok(m.find((x) => x.task.id === "liq1295" && x.period.periodKey === "2026-10")!.daysLate === 33, "days late counted");
  const g = groupMissed(m);
  // plus Q2 2026 on the two quarterly returns (Q3 is pending)
  ok(g.length === 7 && g.every((x) => x.periods.length > 0), "one group per task with work (no past year yet)");

  const pairs = parsePeriodPairs(["dor_excise|2026-07", "dor_excise|2026-07", "nope|2026-01", "liq1295|", "liq1295|a|b", 7, "ccrs_weekly|W-2026-11-29"]);
  ok(pairs.length === 2 && pairs[1]!.periodKey === "W-2026-11-29", "bulk pairs cleaned");

  ok(resolveDrawerHistoryView({ view: "needs_work" }, "2026-12-23").mode === "needs_work", "needs work view");
  ok(resolveDrawerHistoryView({}, "2026-12-23").mode === "recent", "recent default");
  const r = resolveDrawerHistoryView({ from: "2026-02-01" }, "2026-12-23");
  ok(r.mode === "range" && r.to === "2026-12-23", "open-ended range");
  ok(resolveDrawerHistoryView({ to: "2026-03-01" }, "2026-12-23").from === ALL_HISTORY_FROM, "from the beginning");
  ok(resolveDrawerHistoryView({ from: "2026-05-01", to: "2026-04-01" }, "x").error !== null, "reversed range refused");
  ok(resolveDrawerHistoryView({ from: "2026-02-30" }, "2026-12-23").error !== null, "fake date refused");

  const merged = mergeById(
    [{ id: "a", business_day: "2026-12-20" }],
    [{ id: "a", business_day: "2026-12-20" }, { id: "b", business_day: "2026-01-02" }, { id: "c", business_day: "2026-03-02" }],
  );
  ok(merged.map((x) => x.id).join() === "a,c,b", "merge keeps base, adds new newest-first");

  ok(depositSince("all", "2026-12-23") === ALL_HISTORY_FROM, "deposits: all");
  ok(depositSince("2026-01-05", "2026-12-23") === "2026-01-05", "deposits: a day");
  ok(depositSince("2027-01-05", "2026-12-23") === null && depositSince("x", "2026-12-23") === null, "deposits: future/junk ignored");
  ok(catchUpDay("2026-12-01", "2026-12-23") === "2026-12-01", "past checklist day");
  ok(catchUpDay("2026-12-23", "2026-12-23") === null && catchUpDay("2026-13-01", "2026-12-23") === null, "today/junk = today's sheet");
  ok(isIsoDay("2024-02-29") && !isIsoDay("2025-02-29"), "leap days");
  return { passed, failed };
}
