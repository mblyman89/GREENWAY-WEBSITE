/**
 * src/lib/payroll/rate-notice-core.ts   (BA-13)
 *
 * The two payroll rates nobody publishes: Greenway's own ESD unemployment rate
 * and L&I class rate, typed in from the notices the agencies mail each December.
 *
 * Michael, verbatim: "I have the new rates somewhere for esd and lni, I'll find
 * the notices and enter them into the system where they get entered."
 *
 * This module reads what he typed, checks it the way a careful bookkeeper would,
 * and turns it into ordinary PayrollRateRow rows. It is NOT a second rate
 * lookup: `registryWithNotices` builds the one registry every pay run, return
 * and illustration already reads from.
 *
 * PURE. No I/O, no clock. The entry form and the server action run the same
 * `checkNotice`, so the screen cannot promise what the save refuses.
 */
import { formatMilliPct } from "@/lib/accounting/ledger-core";
import { formatMilliCentsAsRate } from "@/lib/payroll/payroll-onboarding-ui-core";
import { PayrollRateRegistry, isValidIsoDate, type PayrollRateKey, type PayrollRateRow } from "@/lib/payroll/payroll-rate-registry-core";
import { GREENWAY_RATE_ROWS } from "@/lib/payroll/payroll-rates-2026";

/**
 * Dollars text to integer MILLI-CENTS (1000 x a cent). The inverse of
 * formatMilliCentsAsRate, shared with the employee setup form.
 *
 * Five decimal places are accepted because real rates need them: L&I charges
 * $0.16445 per hour worked. Rounding the RATE before multiplying is the classic
 * silent shortfall, so the rate is kept exact and the PRODUCT is rounded once.
 */
export function dollarsToMilliCents(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d*(\.\d{0,5})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const value = Number(whole || "0") * 100_000 + Number(frac.padEnd(5, "0"));
  return Number.isFinite(value) ? value : null;
}

export type NoticeAgency = "esd" | "lni";
export const NOTICE_AGENCIES: readonly NoticeAgency[] = ["esd", "lni"];

/** What Michael typed, still text. */
export type NoticeEntry = {
  agency: NoticeAgency;
  rateYear: number;
  total: string;
  partA: string;
  partB: string;
  noticeDate: string;
  correctionReason: string;
  /** Ticked when a figure looks unusual and he has checked it on the paper. */
  confirmed: boolean;
};

/** A notice as stored: integers in the registry's own units. */
export type RateNotice = {
  agency: NoticeAgency;
  rateYear: number;
  revision: number;
  totalRate: number;
  partA: number;
  partB: number;
  noticeDate: string;
  correctionReason: string | null;
};

type AgencySpec = {
  title: string;
  agencyName: string;
  totalKey: PayrollRateKey | null;
  partAKey: PayrollRateKey;
  partBKey: PayrollRateKey;
  labels: { total: string; partA: string; partB: string };
  help: { total: string; partA: string; partB: string };
  example: { total: string; partA: string; partB: string };
  authorityId: string;
  documentId: (year: number) => string;
  whereToFind: string;
};

export const NOTICE_SPEC: Record<NoticeAgency, AgencySpec> = {
  esd: {
    title: "ESD unemployment tax rate notice",
    agencyName: "Employment Security Department",
    totalKey: "wa_suta_total",
    partAKey: "wa_suta_ui",
    partBKey: "wa_suta_eaf",
    labels: { total: "Total tax rate", partA: "UI rate (experience plus social)", partB: "EAF rate" },
    help: {
      total: "The rate you pay altogether, as a percent.",
      partA: "Unemployment insurance. If the notice prints experience and social separately, add those two.",
      partB: "Employment Administration Fund. Usually 0.02 or 0.03.",
    },
    example: { total: "0.40", partA: "0.37", partB: "0.03" },
    authorityId: "esd-suta-rate-structure",
    documentId: (y) => `esd-${y}-tax-rate-notice-000-073905-00-0`,
    whereToFind:
      "Mailed each December for ESD account 000-073905-00-0. It is also in EAMS (secure.esd.wa.gov): open your account and look for the tax rate notice.",
  },
  lni: {
    title: "L&I workers' compensation rate notice",
    agencyName: "Labor & Industries",
    totalKey: null,
    partAKey: "lni_employee_rate",
    partBKey: "lni_employer_rate",
    labels: { total: "Total premium per hour, class 6403", partA: "Employee share per hour", partB: "Employer share per hour" },
    help: {
      total: "The whole hourly premium for risk class 6403.",
      partA: "What may be taken from the worker's pay, per hour. Copy every digit; do not round.",
      partB: "What Greenway pays per hour. Copy every digit.",
    },
    example: { total: "0.55930", partA: "0.16445", partB: "0.39485" },
    authorityId: "lni-premium-rate-formula",
    documentId: (y) => `lni-${y}-rate-notice-521756-00`,
    whereToFind:
      "Mailed each December for L&I account 521,756-00. It is also in My L&I (lni.wa.gov): open your account and look for the rate notice.",
  },
};

/** "0.37", "0.37%" -> 370. Three decimals at most; anything else is null. */
export function percentToMilliPct(text: string): number | null {
  const m = /^(\d{0,3})(?:\.(\d{0,3}))?$/.exec(text.trim().replace(/\s*%$/, ""));
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] || "0") * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
}

const perHour = (text: string) => dollarsToMilliCents(text.replace(/^\s*\$/, ""));

export const showRate = (agency: NoticeAgency, value: number): string =>
  agency === "esd" ? formatMilliPct(value) : `${formatMilliCentsAsRate(value)} per hour`;

/** Is this year already carried by the built-in rows? Then it is not typed here. */
export function builtInCovers(agency: NoticeAgency, year: number): boolean {
  const s = NOTICE_SPEC[agency];
  return GREENWAY_RATE_ROWS.some(
    (r) => r.key === s.partAKey && r.effectiveFrom <= `${year}-12-31` && (r.effectiveTo === null || r.effectiveTo >= `${year}-01-01`),
  );
}

export type NoticeCheck =
  | { ok: true; notice: RateNotice; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

/**
 * Check one notice. `previous` is the newest revision already saved for this
 * agency and year; `lastYear` is the split in force the year before.
 *
 * Errors stop the save. Warnings are figures that are lawful but unusual: he
 * must tick "I checked this against the notice" before they save.
 */
export function checkNotice(
  e: NoticeEntry,
  previous: RateNotice | null,
  lastYear: { partA: number; partB: number } | null,
): NoticeCheck {
  const s = NOTICE_SPEC[e.agency];
  const errors: string[] = [];
  const warnings: string[] = [];
  const parse = e.agency === "esd" ? percentToMilliPct : perHour;
  const read = (label: string, text: string, example: string): number | null => {
    if (text.trim() === "") {
      errors.push(`${label}: still blank.`);
      return null;
    }
    const v = parse(text);
    if (v === null) {
      errors.push(
        `${label}: "${text.trim()}" is not a ${e.agency === "esd" ? "percent with up to 3 decimals" : "dollar amount with up to 5 decimals"}. Type it like ${example}.`,
      );
    }
    return v;
  };
  if (!Number.isInteger(e.rateYear) || e.rateYear < 2027 || e.rateYear > 2100) errors.push("Pick the year the notice is for (2027 or later).");
  else if (builtInCovers(e.agency, e.rateYear)) errors.push(`The ${e.rateYear} ${s.agencyName} rate is already built in.`);

  const total = read(s.labels.total, e.total, s.example.total);
  const a = read(s.labels.partA, e.partA, s.example.partA);
  const b = read(s.labels.partB, e.partB, s.example.partB);
  if (a === 0) errors.push(`${s.labels.partA}: zero is not a rate. Copy the figure from the notice.`);
  if (total !== null && a !== null && b !== null && a + b !== total) {
    errors.push(
      `The two parts add to ${showRate(e.agency, a + b)}, but you typed a total of ${showRate(e.agency, total)}. One of the three was misread; check each digit against the notice.`,
    );
  }
  if (e.agency === "lni" && a !== null && b !== null && a > b) {
    errors.push("The employee share is bigger than the employer share. The worker pays at most half, so the two were probably swapped.");
  }
  if (e.agency === "esd") {
    if (a !== null && a > 6_000) warnings.push("The UI rate is over 6%, the most the experience and social taxes can normally come to.");
    if (b !== null && (b < 20 || b > 30)) warnings.push("The EAF rate is normally between 0.02% and 0.03%.");
  }
  if (lastYear && a !== null && b !== null) {
    const was = lastYear.partA + lastYear.partB;
    const now = a + b;
    if (now > was * 2 || now * 2 < was) {
      warnings.push(`This is ${showRate(e.agency, now)}, against ${showRate(e.agency, was)} last year. That is a big change; check the decimal point.`);
    }
  }

  if (!isValidIsoDate(e.noticeDate)) errors.push("Notice date: pick the date printed on the notice.");
  else if (Number.isInteger(e.rateYear) && (e.noticeDate < `${e.rateYear - 1}-07-01` || e.noticeDate > `${e.rateYear}-12-31`)) {
    errors.push(`Notice date: a ${e.rateYear} notice is dated between July ${e.rateYear - 1} and the end of ${e.rateYear}. Check you have the right year's notice.`);
  }

  if (previous) {
    if (e.correctionReason.trim().length < 5) errors.push(`The ${e.rateYear} notice is already on file. To correct it, say what was wrong.`);
    if (previous.partA === a && previous.partB === b && previous.noticeDate === e.noticeDate) errors.push("Nothing changed: these figures are already on file.");
  }
  if (errors.length === 0 && warnings.length > 0 && !e.confirmed) {
    errors.push("Check the figure below against the notice, then tick the box to say it is right.");
  }
  if (errors.length > 0 || total === null || a === null || b === null) return { ok: false, errors, warnings };
  return {
    ok: true,
    warnings,
    notice: {
      agency: e.agency,
      rateYear: e.rateYear,
      revision: (previous?.revision ?? 0) + 1,
      totalRate: total,
      partA: a,
      partB: b,
      noticeDate: e.noticeDate,
      correctionReason: previous ? e.correctionReason.trim() : null,
    },
  };
}

/** The newest revision of each agency and year. */
export function currentNotices(all: readonly RateNotice[]): RateNotice[] {
  const best = new Map<string, RateNotice>();
  for (const n of all) {
    const k = `${n.agency}:${n.rateYear}`;
    const had = best.get(k);
    if (!had || n.revision > had.revision) best.set(k, n);
  }
  return [...best.values()].sort((x, y) => x.rateYear - y.rateYear || x.agency.localeCompare(y.agency));
}

/** One notice as registry rows, dated for its calendar year. */
export function rowsFromNotice(n: RateNotice): PayrollRateRow[] {
  const s = NOTICE_SPEC[n.agency];
  const unit = n.agency === "esd" ? ("milli_percent" as const) : ("milli_cents_per_hour" as const);
  const row = (key: PayrollRateKey, value: number): PayrollRateRow => ({
    key,
    value,
    unit,
    effectiveFrom: `${n.rateYear}-01-01`,
    effectiveTo: `${n.rateYear}-12-31`,
    authorityId: s.authorityId,
    documentId: s.documentId(n.rateYear),
    note:
      `Typed in from the ${n.rateYear} ${s.title} dated ${n.noticeDate}.` +
      (n.revision > 1 ? ` Correction ${n.revision - 1}: ${n.correctionReason ?? ""}` : ""),
  });
  const rows = [row(s.partAKey, n.partA), row(s.partBKey, n.partB)];
  return s.totalKey ? [row(s.totalKey, n.totalRate), ...rows] : rows;
}

/**
 * The one registry: built-in rows plus the notices. A notice for a year the
 * built-in rows already carry is left out, so a later release that ships the
 * same year cannot make the registry refuse to build on payday.
 */
export function rateRowsWithNotices(all: readonly RateNotice[]): PayrollRateRow[] {
  return [...GREENWAY_RATE_ROWS, ...currentNotices(all).filter((n) => !builtInCovers(n.agency, n.rateYear)).flatMap(rowsFromNotice)];
}
export const registryWithNotices = (all: readonly RateNotice[]): PayrollRateRegistry => PayrollRateRegistry.create(rateRowsWithNotices(all));

/** The split in force at the end of a year, or null when there is none. */
export function splitInForce(registry: PayrollRateRegistry, agency: NoticeAgency, year: number): { partA: number; partB: number } | null {
  const s = NOTICE_SPEC[agency];
  const a = registry.lookup(s.partAKey, `${year}-12-31`);
  const b = registry.lookup(s.partBKey, `${year}-12-31`);
  return a.ok && b.ok ? { partA: a.value.value, partB: b.value.value } : null;
}

/** Is this rate one Michael types, rather than one published for everybody? */
export const isNoticeKey = (key: PayrollRateKey): boolean =>
  NOTICE_AGENCIES.some((a) => [NOTICE_SPEC[a].totalKey, NOTICE_SPEC[a].partAKey, NOTICE_SPEC[a].partBKey].includes(key));

/** This year and next (never before 2027), and the first one still missing a notice. */
export function noticeYears(todayIso: string, current: readonly RateNotice[]): { years: number[]; next: number } {
  const first = Math.max(2027, Number(todayIso.slice(0, 4)));
  const years = [first, first + 1];
  const done = (y: number) => NOTICE_AGENCIES.every((a) => builtInCovers(a, y) || current.some((n) => n.agency === a && n.rateYear === y));
  return { years, next: years.find((y) => !done(y)) ?? first };
}

/** What the rate costs, in money he can picture. */
export function whatItMeans(n: Pick<RateNotice, "agency" | "partA" | "partB">): string {
  const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  if (n.agency === "esd") {
    // $1,000 = 100,000 cents; milli-percent over 100,000 is the fraction.
    return `On $1,000 of wages Greenway pays ${money(n.partA + n.partB)}. Nothing comes out of the worker's pay.`;
  }
  const h80 = (v: number) => Math.round((v * 80) / 1000);
  return `On an 80-hour cheque the worker pays ${money(h80(n.partA))} and Greenway pays ${money(h80(n.partB))}.`;
}

export function __runRateNoticeCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  const ok = (c: boolean, m: string) => {
    if (!c) throw new Error(`rate-notice-core: ${m}`);
    passed++;
  };
  const esd: NoticeEntry = { agency: "esd", rateYear: 2027, total: "0.44", partA: "0.41%", partB: ".03", noticeDate: "2026-12-10", correctionReason: "", confirmed: false };
  const lni: NoticeEntry = { ...esd, agency: "lni", total: "$0.55930", partA: "0.16445", partB: "0.39485" };
  const good = checkNotice(esd, null, { partA: 370, partB: 30 });
  ok(good.ok && good.notice.partA === 410 && good.notice.partB === 30 && good.notice.totalRate === 440, "esd parses");
  const l = checkNotice(lni, null, { partA: 16_445, partB: 39_485 });
  ok(l.ok && l.notice.totalRate === 55_930 && l.notice.partA === 16_445, "lni keeps five decimals");
  ok(!checkNotice({ ...esd, total: "0.45" }, null, null).ok, "parts must add up");
  ok(!checkNotice({ ...lni, partA: "0.39485", partB: "0.16445" }, null, null).ok, "swapped shares refused");
  ok(!checkNotice({ ...esd, partA: "0.4100" }, null, null).ok, "too many decimals refused");
  ok(!checkNotice({ ...esd, rateYear: 2026, noticeDate: "2025-12-10" }, null, null).ok, "built-in year refused");
  ok(!checkNotice({ ...esd, noticeDate: "2025-12-10" }, null, null).ok, "last year's notice refused");
  const big: NoticeEntry = { ...esd, total: "4.13", partA: "4.10" };
  const w = checkNotice(big, null, { partA: 370, partB: 30 });
  ok(!w.ok && w.warnings.length === 1, "a tenfold jump must be confirmed");
  ok(checkNotice({ ...big, confirmed: true }, null, { partA: 370, partB: 30 }).ok, "confirmed saves");
  if (!good.ok || !l.ok) throw new Error("unreachable");
  ok(!checkNotice({ ...esd, total: "0.45", partA: "0.42" }, good.notice, null).ok, "a correction needs a reason");
  const fix = checkNotice({ ...esd, total: "0.45", partA: "0.42", correctionReason: "misread digit" }, good.notice, null);
  ok(fix.ok && fix.notice.revision === 2, "correction is a new revision");
  if (!fix.ok) throw new Error("unreachable");
  const reg = registryWithNotices([fix.notice, good.notice, l.notice]);
  const v = reg.lookupValue("wa_suta_total", "2027-01-08", "milli_percent");
  ok(v.ok && v.value === 450, "newest revision wins");
  const e = reg.lookupValue("lni_employee_rate", "2027-12-31", "milli_cents_per_hour");
  ok(e.ok && e.value === 16_445, "lni in force all year");
  ok(!reg.lookup("wa_suta_ui", "2028-01-01").ok, "never carried into the next year");
  ok(whatItMeans(l.notice).includes("$13.16") && whatItMeans(l.notice).includes("$31.59"), "80-hour cheque");
  ok(whatItMeans(good.notice).includes("$4.40"), "per $1,000");
  ok(splitInForce(reg, "esd", 2026)?.partA === 370, "2026 split from the built-in rows");
  ok(isNoticeKey("wa_suta_ui") && !isNoticeKey("pfml_total"), "only his own rates");
  ok(noticeYears("2026-12-22", []).next === 2027 && noticeYears("2027-12-22", [fix.notice, l.notice]).next === 2028, "asks for the next missing year");
  return { passed, failed: 0 };
}
