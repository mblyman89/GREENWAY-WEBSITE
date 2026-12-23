/**
 * D-LIST-2 S2 — Adjust Hours: find the right day fast.
 *
 * Owner (verbatim): "Time clock adjust hours page should have a calendar
 * option for selecting specific days in addition to the select previous or
 * next day way to select a day. And/ or easier ways to find the right day,
 * including finding problem punches that are flagged on the payroll command
 * center time card page."
 *
 * Pure logic only (no I/O): the month grid for the calendar tab, the day /
 * month param parsing, and the problem-punch classifier that mirrors the time
 * card's flags (OPEN_PUNCH, IMPLAUSIBLE_SHIFT, LONG_SHIFT + meal-break flags)
 * so the same problems the payroll command center shows are findable here.
 */
import { addPacificDays } from "@/lib/reports/timezone";

export const LONG_SHIFT_MIN = 12 * 60;
export const IMPLAUSIBLE_SHIFT_MIN = 24 * 60;
/** How far back the "Problem punches" tab looks by default. */
export const PROBLEM_LOOKBACK_DAYS = 120;

export type ProblemCode = "OPEN_PUNCH" | "IMPLAUSIBLE_SHIFT" | "LONG_SHIFT" | "BREAK_FLAG";
export type ProblemSeverity = "block" | "warn";

export type ProblemItem = {
  readonly day: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly code: ProblemCode;
  readonly severity: ProblemSeverity;
  readonly message: string;
};

export type ProblemDay = {
  readonly day: string;
  readonly count: number;
  readonly severity: ProblemSeverity;
  readonly items: readonly ProblemItem[];
};

export const PROBLEM_LABEL: Record<ProblemCode, string> = {
  OPEN_PUNCH: "Missing clock-out",
  IMPLAUSIBLE_SHIFT: "Over 24 hours",
  LONG_SHIFT: "Over 12 hours",
  BREAK_FLAG: "Meal-break check",
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !ISO.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** ?day= or today; never a future day beyond tomorrow-ish nonsense check. */
export function parseDay(v: string | undefined, today: string): string {
  return isDay(v) ? v : today;
}

/** ?month=YYYY-MM, else the month of `day`. */
export function parseMonth(v: string | undefined, day: string): string {
  if (typeof v === "string" && MONTH.test(v)) {
    const m = Number(v.slice(5, 7));
    if (m >= 1 && m <= 12) return v;
  }
  return day.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + delta;
  const ny = y + Math.floor(m / 12);
  const nm = ((m % 12) + 12) % 12;
  return `${ny}-${String(nm + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export type GridCell = { readonly day: string; readonly inMonth: boolean; readonly dom: number };

/** Sunday-first weeks covering the whole month (4–6 rows of 7). */
export function monthGrid(month: string): GridCell[][] {
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  let d = addPacificDays(first, -dow);
  const weeks: GridCell[][] = [];
  for (let w = 0; w < 6; w += 1) {
    const row: GridCell[] = [];
    for (let i = 0; i < 7; i += 1) {
      row.push({ day: d, inMonth: d.slice(0, 7) === month, dom: Number(d.slice(8, 10)) });
      d = addPacificDays(d, 1);
    }
    weeks.push(row);
    if (d.slice(0, 7) !== month) break;
  }
  return weeks;
}

export type ProblemPunchInput = {
  readonly day: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly kind: "work" | "break";
  readonly clockInIso: string;
  readonly clockOutIso: string | null;
};

function spanMin(a: string, b: string | null): number | null {
  if (!b) return null;
  const x = Date.parse(a);
  const y = Date.parse(b);
  if (!Number.isFinite(x) || !Number.isFinite(y) || y < x) return null;
  return Math.round((y - x) / 60000);
}

const fmtH = (min: number) => `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}`;

/**
 * Same thresholds as the time card (time-card-core). An open punch TODAY is
 * just someone still on the clock — not a problem — so it is only flagged
 * for days before `today`.
 */
export function classifyPunches(punches: readonly ProblemPunchInput[], today: string): ProblemItem[] {
  const out: ProblemItem[] = [];
  for (const p of punches) {
    const base = { day: p.day, employeeId: p.employeeId, employeeName: p.employeeName };
    const what = p.kind === "break" ? "break" : "work punch";
    const m = spanMin(p.clockInIso, p.clockOutIso);
    if (m === null) {
      if (!p.clockOutIso && p.day < today) {
        out.push({ ...base, code: "OPEN_PUNCH", severity: "block", message: `A ${what} has no clock-out.` });
      }
    } else if (m > IMPLAUSIBLE_SHIFT_MIN) {
      out.push({ ...base, code: "IMPLAUSIBLE_SHIFT", severity: "block", message: `A ${fmtH(m)} ${what} — almost certainly a missed clock-out.` });
    } else if (p.kind === "work" && m > LONG_SHIFT_MIN) {
      out.push({ ...base, code: "LONG_SHIFT", severity: "warn", message: `A ${fmtH(m)} work punch — likely a missed clock-out.` });
    }
  }
  return out;
}

/** Group problems by day, newest day first; a day is "block" if any item blocks. */
export function groupProblemDays(items: readonly ProblemItem[]): ProblemDay[] {
  const by = new Map<string, ProblemItem[]>();
  for (const it of items) {
    const list = by.get(it.day) ?? [];
    list.push(it);
    by.set(it.day, list);
  }
  return [...by.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([day, list]) => ({
      day,
      count: list.length,
      severity: list.some((i) => i.severity === "block") ? ("block" as const) : ("warn" as const),
      items: [...list].sort((a, b) => (a.severity === b.severity ? a.employeeName.localeCompare(b.employeeName) : a.severity === "block" ? -1 : 1)),
    }));
}

/** Previous / next problem day relative to `day` (list is newest first). */
export function neighborProblemDays(days: readonly ProblemDay[], day: string): { prev: string | null; next: string | null } {
  let prev: string | null = null;
  let next: string | null = null;
  for (const d of days) {
    if (d.day < day && (prev === null || d.day > prev)) prev = d.day;
    if (d.day > day && (next === null || d.day < next)) next = d.day;
  }
  return { prev, next };
}

export function __runHoursNavTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const eq = (name: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) === JSON.stringify(b)) passed += 1;
    else {
      failed += 1;
      console.error(`hours-nav: ${name} — got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
    }
  };
  eq("isDay ok", isDay("2026-02-28"), true);
  eq("isDay bad date", isDay("2026-02-30"), false);
  eq("isDay junk", isDay("x"), false);
  eq("parseDay fallback", parseDay("nope", "2026-05-05"), "2026-05-05");
  eq("parseDay keeps", parseDay("2026-01-02", "2026-05-05"), "2026-01-02");
  eq("parseMonth from day", parseMonth(undefined, "2026-05-05"), "2026-05");
  eq("parseMonth explicit", parseMonth("2025-12", "2026-05-05"), "2025-12");
  eq("parseMonth bad", parseMonth("2025-13", "2026-05-05"), "2026-05");
  eq("shiftMonth back over year", shiftMonth("2026-01", -1), "2025-12");
  eq("shiftMonth fwd over year", shiftMonth("2025-12", 1), "2026-01");
  eq("shiftMonth -13", shiftMonth("2026-01", -13), "2024-12");
  const g = monthGrid("2026-02"); // Feb 1 2026 is a Sunday, 28 days → exactly 4 rows
  eq("grid feb rows", g.length, 4);
  eq("grid first", g[0][0].day, "2026-02-01");
  eq("grid last", g[3][6].day, "2026-02-28");
  const g2 = monthGrid("2026-08"); // Aug 1 2026 is a Saturday → 6 rows
  eq("grid aug rows", g2.length, 6);
  eq("grid aug lead pad", g2[0][0].inMonth, false);
  eq("grid aug first in month", g2[0][6].day, "2026-08-01");
  eq("grid all 7 wide", g2.every((r) => r.length === 7), true);
  const P = (day: string, inIso: string, outIso: string | null, kind: "work" | "break" = "work"): ProblemPunchInput => ({
    day, employeeId: "e1", employeeName: "Ann", kind, clockInIso: inIso, clockOutIso: outIso,
  });
  const items = classifyPunches(
    [
      P("2026-05-01", "2026-05-01T16:00:00Z", null), // open, past → block
      P("2026-05-05", "2026-05-05T16:00:00Z", null), // open today → ignored
      P("2026-05-02", "2026-05-02T16:00:00Z", "2026-05-03T17:00:00Z"), // 25h → block
      P("2026-05-03", "2026-05-03T14:00:00Z", "2026-05-04T03:00:00Z"), // 13h → warn
      P("2026-05-03", "2026-05-03T14:00:00Z", "2026-05-04T03:00:00Z", "break"), // 13h break → not LONG
      P("2026-05-04", "2026-05-04T16:00:00Z", "2026-05-05T00:00:00Z"), // 8h fine
    ],
    "2026-05-05",
  );
  eq("classify codes", items.map((i) => i.code), ["OPEN_PUNCH", "IMPLAUSIBLE_SHIFT", "LONG_SHIFT"]);
  eq("classify severities", items.map((i) => i.severity), ["block", "block", "warn"]);
  const days = groupProblemDays([
    ...items,
    { day: "2026-05-03", employeeId: "e2", employeeName: "Bob", code: "BREAK_FLAG", severity: "warn", message: "x" },
  ]);
  eq("group order newest first", days.map((d) => d.day), ["2026-05-03", "2026-05-02", "2026-05-01"]);
  eq("group count", days[0].count, 2);
  eq("group warn day", days[0].severity, "warn");
  eq("group block day", days[1].severity, "block");
  eq("neighbors", neighborProblemDays(days, "2026-05-02"), { prev: "2026-05-01", next: "2026-05-03" });
  eq("neighbors edge", neighborProblemDays(days, "2026-06-01"), { prev: "2026-05-03", next: null });
  eq("labels", PROBLEM_LABEL.OPEN_PUNCH, "Missing clock-out");
  return { passed, failed };
}
