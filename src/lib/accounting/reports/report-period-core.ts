/**
 * src/lib/accounting/reports/report-period-core.ts   (P4 — bible 16 §16.6)
 *
 * The ONE period toolbar every books report shares, with QuickBooks' preset
 * names. Pure: give it today's Pacific date and the URL params, get back a
 * from/to pair and a label. Malformed input falls back to "This month".
 */

export const PERIOD_PRESETS = [
  "this_month",
  "last_month",
  "this_quarter",
  "last_quarter",
  "ytd",
  "last_year",
  "custom",
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PRESET_LABEL: Record<PeriodPreset, string> = {
  this_month: "This month",
  last_month: "Last month",
  this_quarter: "This quarter",
  last_quarter: "Last quarter",
  ytd: "Year to date",
  last_year: "Last year",
  custom: "Custom",
};

export type ReportPeriod = {
  readonly preset: PeriodPreset;
  readonly from: string; // YYYY-MM-DD inclusive
  readonly to: string; // YYYY-MM-DD inclusive
  readonly label: string; // "Dec 1 – Dec 31, 2026"
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function isRealDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
}

export function formatPeriodLabel(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const left = `${MONTHS[fm - 1]} ${fd}${fy !== ty ? `, ${fy}` : ""}`;
  return `${left} – ${MONTHS[tm - 1]} ${td}, ${ty}`;
}

export function resolvePeriod(today: string, sp: Record<string, string | undefined>): ReportPeriod {
  const [y, m] = today.split("-").map(Number);
  const q = Math.floor((m - 1) / 3); // 0..3
  const asked = (PERIOD_PRESETS as readonly string[]).includes(sp.period ?? "") ? (sp.period as PeriodPreset) : null;

  let preset: PeriodPreset = asked ?? "this_month";
  let from: string;
  let to: string;

  // Explicit from/to wins (custom), when both are real dates in order.
  if ((asked === "custom" || asked === null) && sp.from && sp.to && isRealDate(sp.from) && isRealDate(sp.to) && sp.from <= sp.to) {
    preset = "custom";
    from = sp.from;
    to = sp.to;
  } else {
    if (preset === "custom") preset = "this_month";
    switch (preset) {
      case "last_month": {
        const ly = m === 1 ? y - 1 : y;
        const lm = m === 1 ? 12 : m - 1;
        from = ymd(ly, lm, 1);
        to = ymd(ly, lm, lastDay(ly, lm));
        break;
      }
      case "this_quarter":
        from = ymd(y, q * 3 + 1, 1);
        to = ymd(y, q * 3 + 3, lastDay(y, q * 3 + 3));
        break;
      case "last_quarter": {
        const lq = q === 0 ? 3 : q - 1;
        const qy = q === 0 ? y - 1 : y;
        from = ymd(qy, lq * 3 + 1, 1);
        to = ymd(qy, lq * 3 + 3, lastDay(qy, lq * 3 + 3));
        break;
      }
      case "ytd":
        from = ymd(y, 1, 1);
        to = today;
        break;
      case "last_year":
        from = ymd(y - 1, 1, 1);
        to = ymd(y - 1, 12, 31);
        break;
      default:
        from = ymd(y, m, 1);
        to = ymd(y, m, lastDay(y, m));
    }
  }
  return { preset, from, to, label: formatPeriodLabel(from, to) };
}

/** Append the period to a report href, keeping any query it already has. */
export function withPeriod(href: string, p: ReportPeriod): string {
  const sep = href.includes("?") ? "&" : "?";
  return `${href}${sep}from=${p.from}&to=${p.to}`;
}

/**
 * "As of" reports (A/P aging, unpaid bills): a single date. `sp.to` when it is
 * a real date, otherwise today. Returned as a ReportPeriod (from = to) so the
 * shared report frame and CSV links work unchanged.
 */
export function resolveAsOf(today: string, sp: Record<string, string | undefined>): ReportPeriod {
  const d = sp.to && isRealDate(sp.to) ? sp.to : today;
  return { preset: "custom", from: d, to: d, label: formatPeriodLabel(d, d) };
}

/**
 * ATM-R1: which set of books a general report reads. Only the two operating
 * businesses are offered — the store and the ATM operation (a separate trade,
 * CHAMP; its own entity `atm`). Anything else falls back to the store, so a
 * mistyped link can never show a blank or a different company silently.
 */
export const REPORT_ENTITIES = ["greenway", "atm"] as const;
export type ReportEntity = (typeof REPORT_ENTITIES)[number];
export const REPORT_ENTITY_LABEL: Record<ReportEntity, string> = { greenway: "Greenway store", atm: "ATM business" };
export const REPORT_COMPANY_NAME: Record<ReportEntity, string> = {
  greenway: "Greenway Marijuana",
  atm: "ATM Operation (separate business)",
};
export function reportEntity(v: string | undefined | null): ReportEntity {
  return v === "atm" ? "atm" : "greenway";
}
/** Params to keep on period/preset links: entity only when it is not the store. */
export function entityParams(e: ReportEntity): Record<string, string> {
  return e === "greenway" ? {} : { entity: e };
}
