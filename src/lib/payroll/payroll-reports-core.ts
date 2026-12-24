/**
 * src/lib/payroll/payroll-reports-core.ts   (pure: no database, no React)
 *
 * Owner, 2026-12-24: "I want the order to be finish the remaining pieces, the
 * eight places you outlined."  This is the payroll reports piece: Payroll
 * Summary (gross to net by pay run), Payroll Tax Liability and Total Employer
 * Cost.
 *
 * Every figure is a stored pay-run line. Nothing here works out a tax again:
 * the pay run did that once, and a second calculation could disagree with it.
 */
import { csvLines, centsToCsv } from "@/lib/accounting/reports/pl-columns-core";
import type { Obligation } from "./payroll-payment-core";
import { KIND_SPEC } from "./payroll-payment-core";

/** The stored money columns, in the order the reports print them. */
export const EMPLOYEE_TAX_COLUMNS = [
  { key: "federal_income_tax_cents", label: "Federal income tax" },
  { key: "oasdi_employee_cents", label: "Social Security" },
  { key: "medicare_employee_cents", label: "Medicare" },
  { key: "addl_medicare_employee_cents", label: "Additional Medicare" },
  { key: "wa_pfml_employee_cents", label: "WA Paid Leave" },
  { key: "wa_cares_employee_cents", label: "WA Cares" },
  { key: "wa_lni_employee_cents", label: "L&I" },
] as const;

export const EMPLOYER_TAX_COLUMNS = [
  { key: "oasdi_employer_cents", label: "Social Security match" },
  { key: "medicare_employer_cents", label: "Medicare match" },
  { key: "futa_employer_cents", label: "Federal unemployment" },
  { key: "wa_suta_employer_cents", label: "State unemployment" },
  { key: "wa_pfml_employer_cents", label: "WA Paid Leave (employer)" },
  { key: "wa_lni_employer_cents", label: "L&I (employer)" },
] as const;

export type EmployeeTaxKey = (typeof EMPLOYEE_TAX_COLUMNS)[number]["key"];
export type EmployerTaxKey = (typeof EMPLOYER_TAX_COLUMNS)[number]["key"];
type MoneyKey = EmployeeTaxKey | EmployerTaxKey | "gross_pay_cents" | "taxes_cents" | "deductions_cents" | "net_pay_cents";

export const REPORT_LINE_COLUMNS = [
  "id",
  "run_id",
  "employee_id",
  "employee_name",
  "gross_pay_cents",
  "taxes_cents",
  "deductions_cents",
  "net_pay_cents",
  "lni_hundredth_hours",
  ...EMPLOYEE_TAX_COLUMNS.map((c) => c.key),
  ...EMPLOYER_TAX_COLUMNS.map((c) => c.key),
].join(",");

export type RunFact = { readonly id: string; readonly label: string; readonly payDate: string; readonly inBooks: boolean };

export type LineFact = {
  readonly run_id: string;
  readonly employee_id: string | null;
  readonly employee_name: string | null;
  readonly lni_hundredth_hours: number | string | null;
} & Readonly<Record<MoneyKey, number | string | null>>;

/** One printed line: a person, a pay run, or the total. */
export type PayTotals = {
  hundredthHours: number;
  grossCents: number;
  employeeTaxes: Record<EmployeeTaxKey, number>;
  employeeTaxCents: number;
  deductionsCents: number;
  netCents: number;
  employerTaxes: Record<EmployerTaxKey, number>;
  employerTaxCents: number;
  /** Gross pay plus the taxes the store pays on top. */
  employerCostCents: number;
};

export type PersonRow = PayTotals & { readonly key: string; readonly name: string; readonly paychecks: number };
export type RunRow = PayTotals & { readonly run: RunFact; readonly people: PersonRow[] };

export type PayrollReport = {
  readonly runs: RunRow[];
  readonly people: PersonRow[];
  readonly total: PayTotals;
  readonly problems: string[];
};

const num = (v: number | string | null | undefined): number => Number(v ?? 0);

function zero(): PayTotals {
  return {
    hundredthHours: 0,
    grossCents: 0,
    employeeTaxes: Object.fromEntries(EMPLOYEE_TAX_COLUMNS.map((c) => [c.key, 0])) as Record<EmployeeTaxKey, number>,
    employeeTaxCents: 0,
    deductionsCents: 0,
    netCents: 0,
    employerTaxes: Object.fromEntries(EMPLOYER_TAX_COLUMNS.map((c) => [c.key, 0])) as Record<EmployerTaxKey, number>,
    employerTaxCents: 0,
    employerCostCents: 0,
  };
}

function addLine(t: PayTotals, l: LineFact): void {
  t.hundredthHours += num(l.lni_hundredth_hours);
  t.grossCents += num(l.gross_pay_cents);
  t.deductionsCents += num(l.deductions_cents);
  t.netCents += num(l.net_pay_cents);
  for (const c of EMPLOYEE_TAX_COLUMNS) {
    t.employeeTaxes[c.key] += num(l[c.key]);
    t.employeeTaxCents += num(l[c.key]);
  }
  for (const c of EMPLOYER_TAX_COLUMNS) {
    t.employerTaxes[c.key] += num(l[c.key]);
    t.employerTaxCents += num(l[c.key]);
  }
  t.employerCostCents = t.grossCents + t.employerTaxCents;
}

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function buildPayrollReport(runs: readonly RunFact[], lines: readonly LineFact[]): PayrollReport {
  const problems: string[] = [];
  const total = zero();
  const people = new Map<string, PersonRow>();
  const out: RunRow[] = [];
  const person = (map: Map<string, PersonRow>, l: LineFact): PersonRow => {
    const key = l.employee_id ?? `name:${l.employee_name ?? ""}`;
    const row = map.get(key) ?? { ...zero(), key, name: l.employee_name?.trim() || "No name on the pay line", paychecks: 0 };
    map.set(key, row);
    return row;
  };

  for (const run of [...runs].sort((a, b) => a.payDate.localeCompare(b.payDate) || a.id.localeCompare(b.id))) {
    const mine = lines.filter((l) => l.run_id === run.id);
    const row = { ...zero(), run };
    const inRun = new Map<string, PersonRow>();
    for (const l of mine) {
      if (l.gross_pay_cents === null) {
        problems.push(`${l.employee_name ?? "Someone"} on the ${run.payDate} pay run has a net amount but no gross pay, so that pay run was not worked out here. The totals leave the missing amounts out.`);
      }
      for (const t of [row, total]) addLine(t, l);
      for (const m of [inRun, people]) {
        const p = person(m, l);
        addLine(p, l);
        (p as { paychecks: number }).paychecks += 1;
      }
      const taxes = EMPLOYEE_TAX_COLUMNS.reduce((a, c) => a + num(l[c.key]), 0);
      const expected = num(l.gross_pay_cents) - taxes - num(l.deductions_cents);
      if (l.gross_pay_cents !== null && expected !== num(l.net_pay_cents)) {
        problems.push(`${l.employee_name ?? "Someone"} on the ${run.payDate} pay run: pay less taxes and deductions is ${money(expected)}, but the check is ${money(num(l.net_pay_cents))}. Open that pay run before trusting these totals.`);
      }
    }
    if (mine.length === 0) problems.push(`The ${run.payDate} pay run has no pay lines.`);
    if (!run.inBooks) problems.push(`The ${run.payDate} pay run is counted here but is not in the books yet. Open Pay Run and send its entry.`);
    out.push({ ...row, people: byName(inRun) });
  }
  return { runs: out, people: byName(people), total, problems };
}

const byName = (m: Map<string, PersonRow>) => [...m.values()].sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

export const hoursText = (hundredths: number): string => (hundredths / 100).toFixed(2);

/** What one hour of this person's work costs the store, in cents. Null with no hours. */
export function costPerHourCents(p: PayTotals): number | null {
  return p.hundredthHours > 0 ? Math.round((p.employerCostCents * 100) / p.hundredthHours) : null;
}

/* ------------------------------------------------------- tax liability --- */

export type LiabilityRow = {
  readonly label: string;
  readonly payTo: string;
  readonly fromStaffCents: number;
  readonly fromStoreCents: number;
  readonly totalCents: number;
};

/** What the pay runs in this period created, by who it is owed to. */
export function liabilityRows(t: PayTotals): LiabilityRow[] {
  const e = t.employeeTaxes;
  const r = t.employerTaxes;
  const row = (label: string, payTo: string, fromStaffCents: number, fromStoreCents: number): LiabilityRow => ({ label, payTo, fromStaffCents, fromStoreCents, totalCents: fromStaffCents + fromStoreCents });
  return [
    row("Federal income tax", "IRS", e.federal_income_tax_cents, 0),
    row("Social Security", "IRS", e.oasdi_employee_cents, r.oasdi_employer_cents),
    row("Medicare", "IRS", e.medicare_employee_cents + e.addl_medicare_employee_cents, r.medicare_employer_cents),
    row("Federal unemployment", "IRS", 0, r.futa_employer_cents),
    row("State unemployment", "ESD", 0, r.wa_suta_employer_cents),
    row("Paid Leave", "ESD Paid Leave", e.wa_pfml_employee_cents, r.wa_pfml_employer_cents),
    row("WA Cares", "ESD Paid Leave", e.wa_cares_employee_cents, 0),
    row("Workers' compensation", "L&I", e.wa_lni_employee_cents, r.wa_lni_employer_cents),
  ];
}

/** Taxes only: paychecks, child support and the owner's own tax are not payroll taxes. */
export function taxObligations(all: readonly Obligation[]): Obligation[] {
  return all.filter((o) => KIND_SPEC[o.kind].tax);
}

/* ----------------------------------------------------------------- CSV --- */

export function payrollSummaryToCsv(r: PayrollReport, periodLabel: string): string {
  const cells = (t: PayTotals) => [
    hoursText(t.hundredthHours),
    centsToCsv(t.grossCents),
    ...EMPLOYEE_TAX_COLUMNS.map((c) => centsToCsv(t.employeeTaxes[c.key])),
    centsToCsv(t.deductionsCents),
    centsToCsv(t.netCents),
  ];
  return csvLines([
    ["Payroll Summary", periodLabel],
    ["Pay date", "Employee", "Hours", "Gross pay", ...EMPLOYEE_TAX_COLUMNS.map((c) => c.label), "Other deductions", "Net pay"],
    ...r.runs.flatMap((x) => [...x.people.map((p) => [x.run.payDate, p.name, ...cells(p)]), [x.run.payDate, "Total for the pay run", ...cells(x)]]),
    ["", "Total", ...cells(r.total)],
  ]);
}

export function employerCostToCsv(r: PayrollReport, periodLabel: string): string {
  const cells = (t: PayTotals) => {
    const per = costPerHourCents(t);
    return [hoursText(t.hundredthHours), centsToCsv(t.grossCents), ...EMPLOYER_TAX_COLUMNS.map((c) => centsToCsv(t.employerTaxes[c.key])), centsToCsv(t.employerCostCents), per === null ? "" : centsToCsv(per)];
  };
  return csvLines([
    ["Total Employer Cost", periodLabel],
    ["Employee", "Hours", "Gross pay", ...EMPLOYER_TAX_COLUMNS.map((c) => c.label), "Total cost", "Cost per hour"],
    ...r.people.map((p) => [p.name, ...cells(p)]),
    ["Total", ...cells(r.total)],
  ]);
}

export function payrollLiabilityToCsv(r: PayrollReport, obligations: readonly Obligation[], periodLabel: string): string {
  const rows = liabilityRows(r.total);
  const add = (k: "fromStaffCents" | "fromStoreCents" | "totalCents") => centsToCsv(rows.reduce((a, x) => a + x[k], 0));
  return csvLines([
    ["Payroll Tax Liability", periodLabel],
    ["Tax", "Paid to", "Held from staff", "Paid by the store", "Total"],
    ...rows.map((x) => [x.label, x.payTo, centsToCsv(x.fromStaffCents), centsToCsv(x.fromStoreCents), centsToCsv(x.totalCents)]),
    ["Total", "", add("fromStaffCents"), add("fromStoreCents"), add("totalCents")],
    [],
    ["Payment", "For", "Due", "Owed", "Still to pay", "Status"],
    ...taxObligations(obligations).map((o) => [KIND_SPEC[o.kind].label, o.forWhat, o.dueDate, centsToCsv(o.owedCents), centsToCsv(o.remainingCents), o.status]),
  ]);
}

/* ---------------------------------------------------------- self tests --- */

export function __runPayrollReportsTests(): { passed: number; failed: number; failures: string[] } {
  const failures: string[] = [];
  let passed = 0;
  const check = (name: string, ok: boolean) => {
    if (ok) passed += 1;
    else failures.push(name);
  };
  const blank = Object.fromEntries([...EMPLOYEE_TAX_COLUMNS, ...EMPLOYER_TAX_COLUMNS].map((c) => [c.key, 0]));
  const line = (over: Record<string, unknown>): LineFact =>
    ({ run_id: "r1", employee_id: "a", employee_name: "Ann", lni_hundredth_hours: 8000, gross_pay_cents: 200000, taxes_cents: 0, deductions_cents: 0, net_pay_cents: 0, ...blank, ...over }) as unknown as LineFact;
  const runs: RunFact[] = [
    { id: "r2", label: "2", payDate: "2027-01-22", inBooks: false },
    { id: "r1", label: "1", payDate: "2027-01-08", inBooks: true },
  ];
  const ann = line({ federal_income_tax_cents: 10000, oasdi_employee_cents: 12400, medicare_employee_cents: 2900, deductions_cents: 5000, net_pay_cents: 169700, oasdi_employer_cents: 12400, medicare_employer_cents: 2900, wa_lni_employer_cents: "3157" });
  const r = buildPayrollReport(runs, [ann, { ...ann, run_id: "r2" }, line({ run_id: "r2", employee_id: "b", employee_name: "Bo", net_pay_cents: 199999 })]);
  check("runs in date order", r.runs.map((x) => x.run.id).join() === "r1,r2");
  check("gross adds up", r.total.grossCents === 600000);
  check("employee taxes add up", r.total.employeeTaxCents === 2 * 25300);
  check("text numbers are added, not joined", r.total.employerTaxes.wa_lni_employer_cents === 6314);
  check("employer cost is gross plus the store's taxes", r.runs[0].employerCostCents === 200000 + 12400 + 2900 + 3157);
  check("people are added across runs", r.people.length === 2 && r.people[0].paychecks === 2 && r.people[0].grossCents === 400000);
  check("run totals equal the grand total", r.runs.reduce((a, x) => a + x.netCents, 0) === r.total.netCents);
  check("people totals equal the grand total", r.people.reduce((a, x) => a + x.employerCostCents, 0) === r.total.employerCostCents);
  check("a check that does not add up is reported", r.problems.some((p) => p.startsWith("Bo on") && p.includes("$1,999.99")));
  check("a run not in the books is reported", r.problems.some((p) => p.includes("2027-01-22") && p.includes("not in the books")));
  check("a good check is not reported", !r.problems.some((p) => p.startsWith("Ann")));
  check("cost per hour", costPerHourCents(r.runs[0]) === Math.round(218457 / 80));
  check("no hours, no cost per hour", costPerHourCents({ ...r.total, hundredthHours: 0 }) === null);
  const liab = liabilityRows(r.total);
  check("liability equals both sides", liab.reduce((a, x) => a + x.totalCents, 0) === r.total.employeeTaxCents + r.total.employerTaxCents);
  check("csv keeps cents", payrollSummaryToCsv(r, "x").includes("1697.00") && employerCostToCsv(r, "x").includes("31.57"));
  const missing = buildPayrollReport([runs[1]], [line({ gross_pay_cents: null, net_pay_cents: 100 })]);
  check("a line with no gross says so", missing.problems.length === 1 && missing.problems[0].includes("no gross pay"));
  check("empty is empty, not an error", buildPayrollReport([], []).problems.length === 0);
  return { passed, failed: failures.length, failures };
}
