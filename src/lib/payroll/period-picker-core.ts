/**
 * D-LIST-2 S3 — a readable pay-period picker for the payroll command center.
 *
 * Owner (verbatim): "Payroll command center time cards page should land on
 * page with the current period loaded. The drop down selection is really
 * hard to read, is there a better way to design this so it's easier to select
 * the correct period I need to look at."
 *
 * Root cause of "not the current period": the choices were the 80 NEWEST
 * periods by start date. Once the pay calendar is generated ahead (weekly pay,
 * a year+ out) the current period is not among them, so the default fell to a
 * future one. Choices are now a window AROUND today (see periodWindowBounds).
 *
 * The picker: prev / current / next arrows, a strip of nearby period cards
 * (date range in words, pay date, status, "Current" highlighted), and every
 * period grouped by year behind a disclosure. Pure logic only.
 */
import { addPacificDays } from "@/lib/reports/timezone";

export type PickerPeriod = {
  readonly id: string;
  readonly start_date: string;
  readonly end_date: string;
  readonly pay_date: string;
  readonly status: string;
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function md(iso: string): string {
  return `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
}
function wd(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "Nov 15 – 28, 2026", "Nov 29 – Dec 12, 2026", "Dec 27, 2026 – Jan 9, 2027". */
export function rangeLabel(start: string, end: string): string {
  const sy = start.slice(0, 4);
  const ey = end.slice(0, 4);
  if (sy !== ey) return `${md(start)}, ${sy} – ${md(end)}, ${ey}`;
  if (start.slice(5, 7) === end.slice(5, 7)) return `${md(start)} – ${Number(end.slice(8, 10))}, ${ey}`;
  return `${md(start)} – ${md(end)}, ${ey}`;
}

/** "Paid Fri Dec 4". */
export function payLabel(payDate: string): string {
  return `Paid ${wd(payDate)} ${md(payDate)}`;
}

export type PeriodWhen = "current" | "past" | "future";
export function periodWhen(p: PickerPeriod, today: string): PeriodWhen {
  if (p.start_date <= today && today <= p.end_date) return "current";
  return p.end_date < today ? "past" : "future";
}

/** Load window: two years back, one year ahead of today. */
export function periodWindowBounds(today: string): { from: string; to: string } {
  return { from: addPacificDays(today, -731), to: addPacificDays(today, 366) };
}

function byStart(a: PickerPeriod, b: PickerPeriod): number {
  return a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0;
}

/** Previous / next period (by start date) around the chosen one. */
export function neighborPeriods<P extends PickerPeriod>(periods: readonly P[], chosenId: string): { prev: P | null; next: P | null } {
  const s = [...periods].sort(byStart);
  const i = s.findIndex((p) => p.id === chosenId);
  if (i < 0) return { prev: null, next: null };
  return { prev: s[i - 1] ?? null, next: s[i + 1] ?? null };
}

/**
 * The strip of cards: `before` periods before the chosen one and `after`
 * after it, in date order. Near the ends, the window slides so it stays full.
 */
export function nearbyPeriods<P extends PickerPeriod>(periods: readonly P[], chosenId: string, before = 3, after = 2): P[] {
  const s = [...periods].sort(byStart);
  const i = s.findIndex((p) => p.id === chosenId);
  if (i < 0) return s.slice(-1 * (before + after + 1));
  const size = before + after + 1;
  let lo = Math.max(0, i - before);
  const hi = Math.min(s.length, lo + size);
  lo = Math.max(0, hi - size);
  return s.slice(lo, hi);
}

/** Every period grouped by year (newest year first; periods newest first). */
export function groupByYear<P extends PickerPeriod>(periods: readonly P[]): { year: string; periods: P[] }[] {
  const by = new Map<string, P[]>();
  for (const p of periods) {
    const y = p.end_date.slice(0, 4);
    const list = by.get(y) ?? [];
    list.push(p);
    by.set(y, list);
  }
  return [...by.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([year, list]) => ({ year, periods: list.sort((a, b) => -byStart(a, b)) }));
}

export function __runPeriodPickerTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const eq = (name: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) === JSON.stringify(b)) passed += 1;
    else {
      failed += 1;
      console.error(`period-picker: ${name} — got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
    }
  };
  eq("range same month", rangeLabel("2026-11-01", "2026-11-14"), "Nov 1 – 14, 2026");
  eq("range two months", rangeLabel("2026-11-29", "2026-12-12"), "Nov 29 – Dec 12, 2026");
  eq("range two years", rangeLabel("2026-12-27", "2027-01-09"), "Dec 27, 2026 – Jan 9, 2027");
  eq("pay label", payLabel("2026-12-04"), "Paid Fri Dec 4");
  const P = (id: string, s: string, e: string): PickerPeriod => ({ id, start_date: s, end_date: e, pay_date: e, status: "planned" });
  const list = [P("c", "2026-11-29", "2026-12-12"), P("a", "2026-11-01", "2026-11-14"), P("b", "2026-11-15", "2026-11-28"), P("d", "2026-12-13", "2026-12-26")];
  eq("when current", periodWhen(list[2], "2026-11-20"), "current");
  eq("when past", periodWhen(list[1], "2026-11-20"), "past");
  eq("when future", periodWhen(list[0], "2026-11-20"), "future");
  eq("when edge start", periodWhen(list[2], "2026-11-15"), "current");
  eq("when edge end", periodWhen(list[2], "2026-11-28"), "current");
  const n = neighborPeriods(list, "b");
  eq("neighbors", [n.prev?.id, n.next?.id], ["a", "c"]);
  eq("neighbors first", neighborPeriods(list, "a").prev, null);
  eq("neighbors unknown", neighborPeriods(list, "zz"), { prev: null, next: null });
  eq("nearby middle", nearbyPeriods(list, "b", 1, 1).map((p) => p.id), ["a", "b", "c"]);
  eq("nearby slides at start", nearbyPeriods(list, "a", 1, 1).map((p) => p.id), ["a", "b", "c"]);
  eq("nearby slides at end", nearbyPeriods(list, "d", 1, 1).map((p) => p.id), ["b", "c", "d"]);
  eq("nearby default fits all", nearbyPeriods(list, "c").length, 4);
  const g = groupByYear([...list, P("y", "2027-01-03", "2027-01-16")]);
  eq("group years", g.map((x) => x.year), ["2027", "2026"]);
  eq("group newest first", g[1].periods.map((p) => p.id), ["d", "c", "b", "a"]);
  const w = periodWindowBounds("2026-11-20");
  eq("window from", w.from, "2024-11-19");
  eq("window to", w.to, "2027-11-21");
  return { passed, failed };
}
