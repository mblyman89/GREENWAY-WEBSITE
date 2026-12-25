/**
 * src/lib/accounting/tax-rate-verification-core.ts   (BA-9)
 *
 * Every tax rate Greenway charges or files, with the authoritative source it
 * was verified against, the date it was verified, and every KNOWN scheduled
 * change. Pure: no I/O. The settings page and the WA-taxes page render
 * `checkTaxRates()`; the daily regulatory-watch cron compares the live DOR
 * address-rate lookup against the stored rates (`parseDorAddressRates` +
 * `compareDorLookup`).
 *
 * Why a schedule and not just "the current rate": tax_settings has one value
 * per rate and no effective dating, so a rate change must be typed in on the
 * day it takes effect. This file is what tells the owner WHEN and WHAT, and
 * turns the page red if the day passes and the stored rate is stale.
 *
 * Verified 2026-12-24 against:
 *  - RCW 69.50.535(1)(a) (cannabis excise 37%, last amended 2024 c 79)
 *  - WA DOR address-rate lookup for 4851 Geiger Rd SE, Port Orchard 98367
 *    (location code 1802; Q4 2026: state .065, local .028, total .093)
 *  - WA DOR Q1 2027 Kitsap County Local Law Enforcement Programs notice
 *    (1802 local .028 -> .029, total .094, effective 2027-01-01)
 *  - WA DOR special notice "B&O tax rate increases to 0.5% for certain
 *    activities" (ESSB 2081 / ESSB 6228: Retailing .00471 -> .005 on 2027-01-01)
 *  - WA DOR "Service and other activities rate changes" (1.5% when prior-year
 *    service income is under $1,000,000)
 */

export type TaxRateKey =
  | "excise"
  | "state_sales"
  | "local_sales"
  | "bo_retailing"
  | "bo_service";

/** Basis points for sales/excise (650 = 6.5%), millionths for B&O (4710 = 0.004710). */
export type RateUnit = "bps" | "millionths";

export type RateStep = {
  /** First day (Pacific, YYYY-MM-DD) this value applies. */
  effectiveFrom: string;
  value: number;
  source: { label: string; url: string };
};

export type TaxRateRecord = {
  key: TaxRateKey;
  label: string;
  unit: RateUnit;
  /** Where to change it. */
  settingsField: string;
  /** Oldest first. The last step whose effectiveFrom <= today is the expected value. */
  schedule: readonly RateStep[];
  note?: string;
};

export const TAX_RATES_VERIFIED_ON = "2026-12-24";
/** Re-verify at least once a quarter (DOR publishes local rate changes quarterly). */
export const TAX_RATES_REVIEW_DAYS = 90;
/** Warn this many days before a scheduled change. */
export const TAX_RATE_WARN_DAYS = 30;

export const DOR_ADDRESS_RATE_URL =
  "https://webgis.dor.wa.gov/webapi/AddressRates.aspx?output=xml&addr=4851%20Geiger%20Rd%20SE&city=Port%20Orchard&zip=98367";
export const DOR_LOCATION_CODE = "1802";

const RCW_EXCISE = {
  label: "RCW 69.50.535(1)(a) — 37% cannabis excise",
  url: "https://app.leg.wa.gov/rcw/default.aspx?cite=69.50.535",
};
const DOR_LOOKUP = {
  label: "WA DOR address-rate lookup (loc. code 1802, Port Orchard)",
  url: DOR_ADDRESS_RATE_URL,
};
const DOR_KITSAP_2027 = {
  label: "WA DOR Q1 2027 notice — Kitsap County Local Law Enforcement Programs (+0.1%)",
  url: "https://dor.wa.gov/sites/default/files/2026-11/Q127_Kitsap_County_LLEP.pdf",
};
const DOR_BO_2027 = {
  label: "WA DOR special notice — B&O rate increases to 0.5% (ESSB 2081 / ESSB 6228)",
  url: "https://dor.wa.gov/forms-publications/publications-subject/special-notices/bo-tax-rate-increases-05-certain-activities-and-new-line-codes",
};
const DOR_BO_CLASSES = {
  label: "WA DOR B&O tax classifications",
  url: "https://dor.wa.gov/taxes-rates/business-occupation-tax/business-occupation-tax-classifications",
};
const DOR_SERVICE = {
  label: "WA DOR special notice — Service and other activities rate changes",
  url: "https://dor.wa.gov/forms-publications/publications-subject/special-notices/service-and-other-activities-rate-changes",
};

export const TAX_RATE_REGISTRY: readonly TaxRateRecord[] = [
  {
    key: "excise",
    label: "Cannabis excise",
    unit: "bps",
    settingsField: "Cannabis excise (%)",
    schedule: [{ effectiveFrom: "2015-07-01", value: 3700, source: RCW_EXCISE }],
    note: "Medical-endorsement exemption runs through 2029-06-30 (only if the endorsement is on).",
  },
  {
    key: "state_sales",
    label: "State sales tax",
    unit: "bps",
    settingsField: "State sales tax (%)",
    schedule: [{ effectiveFrom: "2009-04-01", value: 650, source: DOR_LOOKUP }],
  },
  {
    key: "local_sales",
    label: "Local sales tax (Port Orchard, 1802)",
    unit: "bps",
    settingsField: "Local sales tax (%)",
    schedule: [
      { effectiveFrom: "2026-10-01", value: 280, source: DOR_LOOKUP },
      { effectiveFrom: "2027-01-01", value: 290, source: DOR_KITSAP_2027 },
    ],
    note: "Combined rate becomes 9.4% on 2027-01-01.",
  },
  {
    key: "bo_retailing",
    label: "B&O — Retailing",
    unit: "millionths",
    settingsField: "Retailing rate",
    schedule: [
      { effectiveFrom: "2010-01-01", value: 4710, source: DOR_BO_CLASSES },
      { effectiveFrom: "2027-01-01", value: 5000, source: DOR_BO_2027 },
    ],
  },
  {
    key: "bo_service",
    label: "B&O — Service & Other (ATM surcharge)",
    unit: "millionths",
    settingsField: "Service and Other Activities rate",
    schedule: [{ effectiveFrom: "2025-10-01", value: 15000, source: DOR_SERVICE }],
    note: "1.5% applies while prior-year service income is under $1,000,000 (1.75% at $1M–$5M, 2.1% above).",
  },
];

export type StoredRates = Readonly<Record<TaxRateKey, number>>;

export type RateLevel = "ok" | "warning" | "critical";

export type RateCheck = {
  key: TaxRateKey;
  label: string;
  level: RateLevel;
  stored: number;
  expected: number;
  storedText: string;
  expectedText: string;
  source: { label: string; url: string };
  next: { effectiveFrom: string; value: number; valueText: string; source: { label: string; url: string } } | null;
  message: string;
  steps: string[];
  note?: string;
};

export type TaxRateReport = {
  level: RateLevel;
  verifiedOn: string;
  reviewDue: string;
  checks: RateCheck[];
  /** Report-level problems (e.g. the verification is overdue). */
  problems: { level: RateLevel; message: string; steps: string[] }[];
};

export function formatRate(value: number, unit: RateUnit): string {
  if (unit === "bps") {
    const pct = value / 100;
    return `${Number.isInteger(pct) ? pct.toFixed(0) : String(pct)}%`;
  }
  return (value / 1_000_000).toFixed(6);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/** The value the law says applies on `dayIso` (Pacific date). */
export function expectedRate(record: TaxRateRecord, dayIso: string): RateStep {
  let pick = record.schedule[0];
  for (const step of record.schedule) if (step.effectiveFrom <= dayIso) pick = step;
  return pick;
}

const SETTINGS_LINK = "/admin/settings/tax";

/**
 * GW-067: excise and sales tax follow this schedule by themselves (the register
 * reads it by the day of the sale), so a coming change needs no action. B&O is
 * typed by the owner.
 */
const AUTOMATIC: ReadonlySet<TaxRateKey> = new Set(["excise", "state_sales", "local_sales"]);

export function checkTaxRates(stored: StoredRates, todayIso: string): TaxRateReport {
  const checks: RateCheck[] = TAX_RATE_REGISTRY.map((r) => {
    const exp = expectedRate(r, todayIso);
    const nextStep = r.schedule.find((s) => s.effectiveFrom > todayIso) ?? null;
    const storedVal = stored[r.key];
    const storedText = formatRate(storedVal, r.unit);
    const expectedText = formatRate(exp.value, r.unit);
    const next = nextStep
      ? { effectiveFrom: nextStep.effectiveFrom, value: nextStep.value, valueText: formatRate(nextStep.value, r.unit), source: nextStep.source }
      : null;
    const base = { key: r.key, label: r.label, stored: storedVal, expected: exp.value, storedText, expectedText, source: exp.source, next, note: r.note };

    if (AUTOMATIC.has(r.key)) {
      if (storedVal === exp.value) {
        return {
          ...base,
          level: "ok" as const,
          message: next
            ? `${r.label} is ${storedText}. It becomes ${next.valueText} on ${next.effectiveFrom} by itself; there is nothing to change.`
            : `${r.label} ${storedText} matches the verified rate.`,
          steps: [],
        };
      }
      return {
        ...base,
        level: "critical" as const,
        message: `${r.label} in use is ${storedText}; the verified rate for today is ${expectedText}.`,
        steps: ["This rate is set by the program, not by a setting. Tell the developer today.", `Check the source: ${exp.source.label} — ${exp.source.url}`],
      };
    }
    if (storedVal !== exp.value) {
      const changed = r.schedule.indexOf(exp) > 0;
      return {
        ...base,
        level: "critical" as const,
        message: changed
          ? `${r.label} changed to ${expectedText} on ${exp.effectiveFrom}, but the system still uses ${storedText}. Sales and returns since then are taxed at the old rate.`
          : `${r.label} is stored as ${storedText}; the verified rate is ${expectedText}.`,
        steps: [
          `Open Settings → Tax (${SETTINGS_LINK}).`,
          `Set "${r.settingsField}" to ${r.unit === "bps" ? String(exp.value / 100) : expectedText} and save.`,
          `Check the source: ${exp.source.label} — ${exp.source.url}`,
          changed
            ? `Any sale rung between ${exp.effectiveFrom} and the fix was taxed at ${storedText}; report the difference on the DOR return for that month (WA taxes page, /admin/books/wa-taxes).`
            : "If the source shows a different rate, the registry needs updating — tell the developer.",
        ],
      };
    }
    if (next && daysBetween(todayIso, next.effectiveFrom) <= TAX_RATE_WARN_DAYS) {
      return {
        ...base,
        level: "warning" as const,
        message: `${r.label} changes from ${storedText} to ${next.valueText} on ${next.effectiveFrom} (in ${daysBetween(todayIso, next.effectiveFrom)} day(s)).`,
        steps: [
          `After the last sale on ${addDays(next.effectiveFrom, -1)} (or before the first sale on ${next.effectiveFrom}), open Settings → Tax (${SETTINGS_LINK}).`,
          `Set "${r.settingsField}" to ${r.unit === "bps" ? String(next.value / 100) : next.valueText} and save. Do not change it earlier — December sales must stay at ${storedText}.`,
          `Source: ${next.source.label} — ${next.source.url}`,
        ],
      };
    }
    return {
      ...base,
      level: "ok" as const,
      message: `${r.label} ${storedText} matches the verified rate.`,
      steps: [],
    };
  });

  const reviewDue = addDays(TAX_RATES_VERIFIED_ON, TAX_RATES_REVIEW_DAYS);
  const problems: TaxRateReport["problems"] = [];
  if (todayIso > reviewDue) {
    problems.push({
      level: "warning",
      message: `The rate list was last verified on ${TAX_RATES_VERIFIED_ON}; a quarterly re-check was due ${reviewDue}.`,
      steps: [
        `Open the DOR lookup for the store (${DOR_ADDRESS_RATE_URL}) and confirm the state and local rate.`,
        "Check DOR's quarterly local sales & use tax rate change notices (https://dor.wa.gov/taxes-rates/sales-use-tax-rates/local-sales-use-tax-rate-changes) and B&O special notices.",
        "Have the developer record the new verification date and any new scheduled change in tax-rate-verification-core.ts.",
      ],
    });
  }

  const levels = [...checks.map((c) => c.level), ...problems.map((p) => p.level)];
  const level: RateLevel = levels.includes("critical") ? "critical" : levels.includes("warning") ? "warning" : "ok";
  return { level, verifiedOn: TAX_RATES_VERIFIED_ON, reviewDue, checks, problems };
}

// ---------------------------------------------------------------------------
// Live DOR lookup (the cron fetches; these stay pure)
// ---------------------------------------------------------------------------

export type DorLookup = { locCode: string; stateBps: number; localBps: number; period: string };

/** Parse the DOR AddressRates XML. Returns null when the response is not a match (code 0/3/4/5). */
export function parseDorAddressRates(xml: string): DorLookup | null {
  const resp = /<response\b([^>]*)>/i.exec(xml ?? "");
  const rate = /<rate\b([^>]*)\/?>/i.exec(xml ?? "");
  const addr = /<addressline\b([^>]*)\/?>/i.exec(xml ?? "");
  if (!resp || !rate) return null;
  const attr = (s: string, n: string) => new RegExp(`\\b${n}="([^"]*)"`, "i").exec(s)?.[1] ?? "";
  const code = attr(resp[1], "code");
  if (code !== "0" && code !== "1" && code !== "2") return null;
  const toBps = (s: string) => Math.round(Number(s) * 10_000);
  const state = toBps(attr(rate[1], "staterate"));
  const local = toBps(attr(rate[1], "localrate"));
  if (!Number.isFinite(state) || !Number.isFinite(local) || state <= 0) return null;
  return { locCode: attr(rate[1], "code") || attr(resp[1], "loccode"), stateBps: state, localBps: local, period: addr ? attr(addr[1], "period") : "" };
}

/** Compare DOR's live answer to the stored rates. Empty array = all good. */
export function compareDorLookup(live: DorLookup, stored: Pick<StoredRates, "state_sales" | "local_sales">): string[] {
  const out: string[] = [];
  if (live.locCode && live.locCode !== DOR_LOCATION_CODE) {
    out.push(`DOR now places the store in location code ${live.locCode} (expected ${DOR_LOCATION_CODE}).`);
  }
  if (live.stateBps !== stored.state_sales) {
    out.push(`DOR state rate is ${formatRate(live.stateBps, "bps")} (${live.period}); the system uses ${formatRate(stored.state_sales, "bps")}.`);
  }
  if (live.localBps !== stored.local_sales) {
    out.push(`DOR local rate for ${live.locCode || DOR_LOCATION_CODE} is ${formatRate(live.localBps, "bps")} (${live.period}); the system uses ${formatRate(stored.local_sales, "bps")}.`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Period-correct rate (B&O is accrued AFTER month end, often after a change)
// ---------------------------------------------------------------------------

/**
 * The rate to use for a period ending `periodEndIso` when the stored rate is
 * `stored`. If the stored value is a scheduled step that only starts AFTER the
 * period (e.g. December 2026 accrued in January 2027 after the owner typed the
 * new 0.005), the law's rate for the period is used instead. Otherwise the
 * stored rate is trusted (the owner may file a rate the registry doesn't know).
 */
export function rateForPeriod(key: TaxRateKey, stored: number, periodEndIso: string): { value: number; adjusted: boolean; note: string | null } {
  const rec = TAX_RATE_REGISTRY.find((r) => r.key === key);
  if (!rec) return { value: stored, adjusted: false, note: null };
  const laterStep = rec.schedule.find((s) => s.effectiveFrom > periodEndIso && s.value === stored);
  if (!laterStep) return { value: stored, adjusted: false, note: null };
  const exp = expectedRate(rec, periodEndIso);
  if (exp.value === stored) return { value: stored, adjusted: false, note: null };
  return {
    value: exp.value,
    adjusted: true,
    note: `${rec.label}: this period ends ${periodEndIso}, before the ${formatRate(stored, rec.unit)} rate began (${laterStep.effectiveFrom}), so ${formatRate(exp.value, rec.unit)} was used.`,
  };
}
