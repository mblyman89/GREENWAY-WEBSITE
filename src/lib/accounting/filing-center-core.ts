/**
 * src/lib/accounting/filing-center-core.ts   (pure: no database, no React)   GAPS-1
 *
 * Michael, 2026-12-24: "I want the order to be finish the remaining pieces, the
 * eight places you outlined."
 * This is the eighth: electronic filing. No agency lets a store's own system
 * send returns straight in; each needs an approved transmitter or its own
 * website. So this lists every return the business files, in due-date order,
 * and for each one: where the figures are, what to upload, where to file it,
 * and what to keep as proof.
 *
 * Due dates and done marks are NOT kept here. They come from the compliance
 * calendar (one calendar, one done mark). This file adds only the "how".
 */
import { CALENDAR_TASKS, type CalendarEntry, type CalendarEntryStatus, type CalendarTaskId } from "@/lib/compliance/compliance-calendar-core";

export type FilingLink = { label: string; href: string; external: boolean };
export type FilingHow = {
  id: CalendarTaskId;
  /** How it can be sent: on the agency's site, with a file we make, or on paper / through a preparer. */
  way: "upload" | "agency_site" | "paper_or_preparer";
  /** Plain steps, in order. */
  steps: readonly string[];
  /** Doors for one period, built from the calendar's period key. */
  links: (periodKey: string) => readonly FilingLink[];
  proof: string;
};

const inside = (label: string, href: string): FilingLink => ({ label, href, external: false });
const outside = (label: string, href: string): FilingLink => ({ label, href, external: true });

/** "2027-Q1" -> { year: "2027", quarter: "1" } */
function quarterOf(periodKey: string): { year: string; quarter: string } {
  const m = /^(\d{4})-Q([1-4])$/.exec(periodKey);
  return m ? { year: m[1], quarter: m[2] } : { year: periodKey.slice(0, 4), quarter: "" };
}

export const WAY_LABELS: Readonly<Record<FilingHow["way"], string>> = {
  upload: "Upload our file",
  agency_site: "Type into the agency site",
  paper_or_preparer: "Mail it, or your preparer sends it",
};

export const FILINGS: readonly FilingHow[] = [
  {
    id: "liq1295",
    way: "paper_or_preparer",
    steps: ["Open Taxes Owed for the month and copy the figures to the LIQ-1295.", "Send the form and the 37% excise payment to the LCB the way you did last month.", "When the payment clears, match it in Bank & Matching."],
    links: () => [inside("Taxes Owed", "/admin/compliance/taxes-owed")],
    proof: "Certified mail receipt and the green return card, or the online confirmation.",
  },
  {
    id: "dor_excise",
    way: "agency_site",
    steps: ["Open WA Taxes for the month's figures.", "Sign in to My DOR and type them into the combined excise tax return.", "Schedule the payment there."],
    links: () => [inside("WA Taxes (DOR)", "/admin/books/wa-taxes"), inside("Taxes Owed", "/admin/compliance/taxes-owed"), outside("My DOR", "https://secure.dor.wa.gov/home/")],
    proof: "The confirmation number My DOR shows after you submit.",
  },
  {
    id: "form_941",
    way: "paper_or_preparer",
    steps: [
      "Open Form 941 for the quarter. Fix anything it refuses, then print the form sheet.",
      "Sign and mail it, or give the figures to a payroll provider or tax preparer who can send it electronically. The IRS does not take a 941 typed in by the business itself on its free site.",
      "Deposits are separate. Pay them on EFTPS on their own due dates and record each one in Payroll Payments.",
    ],
    links: (k) => {
      const { year, quarter } = quarterOf(k);
      return [
        inside("Form 941 figures", `/admin/books/form-941?year=${year}&q=${quarter}`),
        inside("Payroll Payments", "/admin/books/payroll-payments"),
        outside("IRS e-file choices", "https://www.irs.gov/e-file-providers/electronic-filing-options-for-business-and-self-employed-taxpayers"),
        outside("Approved IRS providers", "https://www.irs.gov/e-file-providers/approved-irs-e-file-for-business-providers"),
        outside("EFTPS (deposits)", "https://www.eftps.gov/eftps/"),
      ];
    },
    proof: "Certified mail receipt, or the provider's IRS acceptance notice.",
  },
  {
    id: "wa_quarterly",
    way: "upload",
    steps: [
      "This is three filings, not one: Unemployment, Paid Leave with WA Cares, and L&I.",
      "Open WA Quarterly Returns for the quarter. Download the Unemployment file and upload it to ESD.",
      "Download the Paid Leave and WA Cares file and upload it to Paid Leave.",
      "Type the L&I hours into the L&I quarterly report.",
      "Mark this done only when all three are in.",
    ],
    links: (k) => {
      const { year, quarter } = quarterOf(k);
      return [
        inside("WA Quarterly Returns and upload files", `/admin/books/wa-quarterly?year=${year}&q=${quarter}`),
        outside("ESD Unemployment", "https://portal.esd.wa.gov/UnemploymentInsuranceQuarterlyReports/"),
        outside("Paid Leave and WA Cares", "https://paidleave.wa.gov/reporting/"),
        outside("L&I quarterly report", "https://www.lni.wa.gov/insurance/quarterly-reports/file-quarterly-reports/"),
        outside("SecureAccess Washington sign-in", "https://secureaccess.wa.gov/"),
      ];
    },
    proof: "Three confirmation numbers, one per filing. Record them on WA Quarterly Returns.",
  },
  {
    id: "form_940",
    way: "paper_or_preparer",
    steps: ["File the state unemployment returns and pay them first; that earns most of the federal credit.", "Open Form 940 for the year and print the form sheet.", "Sign and mail it, or have a provider or preparer send it."],
    links: (k) => [inside("Form 940 figures", `/admin/books/form-940?year=${k.slice(0, 4)}`), outside("IRS e-file choices", "https://www.irs.gov/e-file-providers/electronic-filing-options-for-business-and-self-employed-taxpayers")],
    proof: "Certified mail receipt, or the provider's IRS acceptance notice.",
  },
  {
    id: "form_w2",
    way: "agency_site",
    steps: ["Open Form W-2 & W-3 and check that the totals match the four 941s.", "Give each employee their copies by the due date.", "Sign in to Social Security's Business Services Online and enter the W-2s. It makes the W-3 for you."],
    links: (k) => [inside("Form W-2 & W-3 figures", `/admin/books/form-w2?year=${k.slice(0, 4)}`), outside("Social Security employer site", "https://www.ssa.gov/employer/")],
    proof: "The Social Security receipt with its wage file number.",
  },
  {
    id: "form_1099",
    way: "agency_site",
    steps: ["Open 1099 Vendor Totals for the year. Answer every payee and get every W-9.", "Enter the forms on the IRS IRIS site. It is free and makes the payee copies.", "IRIS needs a five-digit code called a TCC. Apply early in the fall; it takes weeks."],
    links: (k) => {
      const y = k.slice(0, 4);
      return [inside("1099 Vendor Totals", `/admin/books/reports/vendor-1099?period=custom&from=${y}-01-01&to=${y}-12-31`), outside("IRS IRIS", "https://www.irs.gov/filing/e-file-information-returns-with-iris")];
    },
    proof: "The IRIS receipt ID and its Accepted status.",
  },
  {
    id: "form_1120s",
    way: "paper_or_preparer",
    steps: ["Close the year, then download the statements and the 280E summary.", "Send them to your CPA. The CPA files the 1120-S and gives each owner a K-1."],
    links: (k) => {
      const y = k.slice(0, 4);
      const q = `period=custom&from=${y}-01-01&to=${y}-12-31`;
      return [inside("Financial Statements", "/admin/books/financial-statements"), inside("280E Summary", `/admin/books/reports/280e-summary?${q}`), inside("Cost of Goods Sold, Both Ways", `/admin/books/reports/cogs-both-ways?${q}`)];
    },
    proof: "The CPA's IRS acceptance notice and a copy of the signed return.",
  },
];

export type FilingRow = {
  id: CalendarTaskId;
  label: string;
  periodKey: string;
  periodLabel: string;
  due: string;
  daysUntilDue: number;
  status: CalendarEntryStatus;
  how: FilingHow;
  links: readonly FilingLink[];
  dueText: string;
};

const iso = (d: { y: number; m: number; d: number }) => `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;

export function dueText(status: CalendarEntryStatus, days: number): string {
  if (status === "done") return "Done";
  if (status === "before_start" || status === "dismissed") return "Not filed from this system";
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} late`;
  if (days === 0) return "Due today";
  return `${days} ${days === 1 ? "day" : "days"} left`;
}

/** The returns, unfinished first and soonest first. */
export function buildFilingRows(entries: readonly CalendarEntry[]): FilingRow[] {
  const rows: FilingRow[] = [];
  for (const how of FILINGS) {
    const e = entries.find((x) => x.task.id === how.id);
    if (!e) continue;
    rows.push({ id: how.id, label: e.task.label, periodKey: e.period.periodKey, periodLabel: e.period.periodLabel, due: iso(e.period.dueDate), daysUntilDue: e.daysUntilDue, status: e.status, how, links: how.links(e.period.periodKey), dueText: dueText(e.status, e.daysUntilDue) });
  }
  const open = (r: FilingRow) => (r.status === "due" || r.status === "overdue" ? 0 : 1);
  return rows.sort((a, b) => open(a) - open(b) || a.due.localeCompare(b.due) || a.label.localeCompare(b.label));
}

export function __runFilingCenterTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  const ok = (name: string, cond: boolean) => (cond ? (passed += 1) : failures.push(name));
  const entry = (id: CalendarTaskId, key: string, due: [number, number, number], days: number, status: CalendarEntryStatus): CalendarEntry => ({
    task: CALENDAR_TASKS.find((t) => t.id === id)!, period: { periodKey: key, periodLabel: key, dueDate: { y: due[0], m: due[1], d: due[2] } }, status, daysUntilDue: days, done: null,
  });
  const rows = buildFilingRows([
    entry("form_941", "2027-Q1", [2027, 4, 30], 10, "due"),
    entry("liq1295", "2027-03", [2027, 4, 20], 0, "done"),
    entry("wa_quarterly", "2027-Q1", [2027, 4, 30], 10, "due"),
    entry("dor_excise", "2027-03", [2027, 4, 26], -1, "overdue"),
    entry("ccrs_weekly", "W-1", [2027, 4, 11], 1, "due"),
  ]);
  ok("late one is first", rows[0]?.id === "dor_excise");
  ok("done one is last", rows[rows.length - 1]?.id === "liq1295");
  ok("weekly CCRS is not a tax return", rows.length === 4 && !rows.some((r) => r.id === "ccrs_weekly"));
  ok("941 opens its own quarter", rows.some((r) => r.links.some((l) => l.href === "/admin/books/form-941?year=2027&q=1")));
  ok("WA opens its own quarter", rows.some((r) => r.links.some((l) => l.href === "/admin/books/wa-quarterly?year=2027&q=1")));
  ok("every tax return on the calendar has steps", CALENDAR_TASKS.filter((t) => ["liq1295", "dor_excise"].includes(t.id) || t.id.startsWith("form_") || t.id === "wa_quarterly").every((t) => FILINGS.some((f) => f.id === t.id)));
  ok("every filing has steps, a door here, and proof", FILINGS.every((f) => f.steps.length > 0 && f.proof.length > 0 && f.links("2026-Q4").some((l) => !l.external)));
  ok("outside links are https", FILINGS.every((f) => f.links("2026-Q4").every((l) => !l.external || l.href.startsWith("https://"))));
  ok("words: due today", dueText("due", 0) === "Due today");
  ok("words: one day late", dueText("overdue", -1) === "1 day late");
  ok("words: one day left", dueText("due", 1) === "1 day left");
  ok("1099 opens the tax year", FILINGS.find((f) => f.id === "form_1099")!.links("2026")[0].href.includes("from=2026-01-01&to=2026-12-31"));
  return { passed, failed: failures.length, failures };
}
