/**
 * src/lib/payroll/pay-run-persist-core.ts   (BA-11, closes D-68)
 *
 * What a computed pay run looks like as saved rows. Pure: no database, no clock.
 *
 * Michael, verbatim: "Always reuse, never build duplicate logic."
 *
 * So nothing here works out a tax. Every figure is copied from the pay-run
 * engine's own answer into the payroll_run_lines column that already exists for
 * it (migration 0199). The 941, the W-2, the WA returns and next payday's
 * year-to-date all read those columns, and until this slice nothing wrote them.
 *
 * TWO KINDS OF SAVED LINE
 *   - computed: written here, carries tax detail. A re-post may replace it.
 *   - typed: entered by hand on the ACH screen, no tax detail. Its net pay is
 *     what the bank was (or will be) told to pay, so it is KEPT and any
 *     difference from the computed net is reported, never overwritten.
 *
 * Once the ACH file is released, EVERY saved net pay is treated that way: the
 * bank already has it, so the row must keep saying what was really paid.
 */
import type { PayRunLine } from "./pay-run-core";

/** The per-tax columns of payroll_run_lines. All or none: never a partial split. */
export type RunLineTaxColumns = {
  readonly federal_income_tax_cents: number;
  readonly oasdi_employee_cents: number;
  readonly medicare_employee_cents: number;
  readonly addl_medicare_employee_cents: number;
  readonly wa_pfml_employee_cents: number;
  readonly wa_cares_employee_cents: number;
  readonly wa_lni_employee_cents: number;
  readonly oasdi_employer_cents: number;
  readonly medicare_employer_cents: number;
  readonly futa_employer_cents: number;
  readonly wa_suta_employer_cents: number;
  readonly wa_pfml_employer_cents: number;
  readonly wa_lni_employer_cents: number;
  readonly oasdi_wages_cents: number;
  readonly medicare_wages_cents: number;
  readonly futa_wages_cents: number;
  readonly wa_suta_wages_cents: number;
  readonly wa_pfml_wages_cents: number;
  readonly wa_cares_wages_cents: number;
  readonly lni_hundredth_hours: number;
  /** GW-102 (0400). Tips taxed on this check but never paid by it, so not in gross. */
  readonly cash_tips_cents: number;
  readonly oasdi_tips_cents: number;
  /** GW-151 (0400). The extra half of overtime, inside gross. W-2 box 12 code TT. */
  readonly overtime_premium_cents: number;
  /** GW-101 (0409). An officer ESD does not cover: off the unemployment report and tax. */
  readonly wa_suta_excluded: boolean;
};

export type ComputedRunLine = RunLineTaxColumns & {
  readonly employee_id: string;
  readonly employee_name: string;
  readonly net_pay_cents: number;
  readonly gross_pay_cents: number;
  readonly taxes_cents: number;
  readonly deductions_cents: number;
};

export type ExistingRunLine = {
  readonly id: string;
  readonly employee_id: string | null;
  readonly employee_name: string;
  readonly net_pay_cents: number;
  /** Null = typed by hand on the ACH screen, no tax detail. */
  readonly oasdi_wages_cents: number | null;
};

export type RunLinesPlan =
  | {
      readonly ok: true;
      /** Every line to save. `id: null` = a new line; otherwise the saved line it replaces. */
      readonly saves: readonly { readonly id: string | null; readonly row: ComputedRunLine }[];
      /** Computed earlier for somebody who is no longer on this payroll. */
      readonly deleteIds: readonly string[];
      readonly totals: { net: number; gross: number; taxes: number; deductions: number; count: number };
      readonly warnings: readonly string[];
    }
  | { readonly ok: false; readonly message: string; readonly whatToDo: string };

export const dollars = (cents: number): string =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type LineResult =
  | { readonly ok: true; readonly row: ComputedRunLine | null }
  | { readonly ok: false; readonly message: string; readonly whatToDo: string };

const refuse = (message: string, whatToDo: string) => ({ ok: false as const, message, whatToDo });

/** One engine line as a saved row. `row: null` = nobody was paid anything, so there is nothing to save. */
export function computedRunLine(line: PayRunLine): LineResult {
  const { taxes: t, breakdown: b, employeeName: who } = line;
  if (t === null || b === null || line.netPayCents === null || line.grossWagesCents === null) {
    return refuse(`${who}'s pay could not be calculated, so this payroll cannot be saved.`, `Fix what ${who}'s card on this page says, then post again. Nothing was saved.`);
  }
  if (line.grossWagesCents === 0 && line.netPayCents === 0) return { ok: true, row: null };
  if (t.uncollectedEmployeeTaxCents > 0) {
    return refuse(
      `${who}'s check is too small to cover its own taxes (short ${dollars(t.uncollectedEmployeeTaxCents)}), so there is no exact split of what was withheld.`,
      `Add these hours to ${who}'s next check, or pay enough to cover the tax, then post again. Nothing was saved.`,
    );
  }
  if (!t.suta.ok || !t.lni.ok) {
    return refuse(
      `${who}'s Washington unemployment or L&I amount has no rate behind it, so the state returns would be wrong.`,
      "Load the missing ESD or L&I rate for this pay date, then post again. Nothing was saved.",
    );
  }
  const suta = t.suta.value;
  const lni = t.lni.value;
  const row: ComputedRunLine = {
    employee_id: line.employeeId,
    employee_name: who,
    net_pay_cents: line.netPayCents,
    gross_pay_cents: line.grossWagesCents,
    taxes_cents: b.requiredByLaw.totalCents,
    deductions_cents: line.totalGarnishedCents + b.totalVoluntaryCents,
    federal_income_tax_cents: t.federalIncomeTax.line4b_withholdingCents,
    oasdi_employee_cents: t.fica.employeeOasdiCents,
    medicare_employee_cents: t.fica.employeeMedicareCents,
    addl_medicare_employee_cents: t.fica.employeeAdditionalMedicareCents,
    wa_pfml_employee_cents: t.pfml.employeeShareCents,
    wa_cares_employee_cents: t.waCares.employeeCents,
    wa_lni_employee_cents: lni.employeeCents,
    oasdi_employer_cents: t.fica.employerOasdiCents,
    medicare_employer_cents: t.fica.employerMedicareCents,
    futa_employer_cents: t.futa.netFutaCents,
    wa_suta_employer_cents: suta.employerCents,
    wa_pfml_employer_cents: t.pfml.employerShareCents,
    wa_lni_employer_cents: lni.employerCents,
    oasdi_wages_cents: t.fica.oasdiTaxableCents,
    medicare_wages_cents: t.fica.medicareTaxableCents,
    futa_wages_cents: t.futa.futaTaxableCents,
    wa_suta_wages_cents: suta.sutaTaxableCents,
    wa_pfml_wages_cents: t.pfml.pfmlTaxableCents,
    wa_cares_wages_cents: t.waCares.waCaresTaxableCents,
    lni_hundredth_hours: lni.hundredthHours,
    cash_tips_cents: t.cashTipsCents,
    oasdi_tips_cents: t.oasdiTipsCents,
    overtime_premium_cents: line.overtimePremiumCents ?? 0,
    wa_suta_excluded: suta.officerNotCovered,
  };
  const parts =
    row.federal_income_tax_cents + row.oasdi_employee_cents + row.medicare_employee_cents + row.addl_medicare_employee_cents +
    row.wa_pfml_employee_cents + row.wa_cares_employee_cents + row.wa_lni_employee_cents;
  const net = row.gross_pay_cents - row.taxes_cents - row.deductions_cents;
  if (parts !== row.taxes_cents || net !== row.net_pay_cents) {
    return refuse(
      `${who}'s check does not add up: the separate taxes come to ${dollars(parts)} against ${dollars(row.taxes_cents)} withheld, and gross less everything is ${dollars(net)} against net pay of ${dollars(row.net_pay_cents)}.`,
      "This is a fault in the calculation, not something you entered. Report it before paying anyone. Nothing was saved.",
    );
  }
  return { ok: true, row };
}

/**
 * Everything that has to change in payroll_run_lines for this run, decided
 * before anything is written. `released` = the ACH file has left, so no saved
 * net pay may change and nobody may be taken off.
 */
export function planRunLines(lines: readonly PayRunLine[], existing: readonly ExistingRunLine[], released = false): RunLinesPlan {
  const rows: ComputedRunLine[] = [];
  for (const l of lines) {
    const r = computedRunLine(l);
    if (!r.ok) return r;
    if (r.row) rows.push(r.row);
  }
  if (rows.length === 0) return refuse("Nobody on this payroll earned anything, so there is nothing to save.", "Check the hours for this pay period. Nothing was saved.");

  const mine = new Set(rows.map((r) => r.employee_id));
  const saved = new Map<string, ExistingRunLine>();
  const deleteIds: string[] = [];
  for (const e of existing) {
    const paidOut = released || e.oasdi_wages_cents === null;
    if (e.employee_id !== null && mine.has(e.employee_id)) {
      if (saved.has(e.employee_id)) return refuse(`${e.employee_name} is on the ACH payroll for this date twice.`, "Open Payroll, open the run for this pay date, and save it with one line each. Nothing was saved.");
      saved.set(e.employee_id, e);
    } else if (paidOut) {
      return refuse(
        `${e.employee_name} has a ${dollars(e.net_pay_cents)} payment on the ACH payroll for this date but no pay in this pay period.`,
        `Either enter ${e.employee_name}'s hours for this period, or clear that payment on the ACH payroll. Then post again. Nothing was saved.`,
      );
    } else deleteIds.push(e.id);
  }

  const saves: { id: string | null; row: ComputedRunLine }[] = [];
  const warnings: string[] = [];
  const totals = { net: 0, gross: 0, taxes: 0, deductions: 0, count: rows.length };
  for (const row of rows) {
    const e = saved.get(row.employee_id);
    const keep = e !== undefined && (released || e.oasdi_wages_cents === null);
    const net = keep ? e.net_pay_cents : row.net_pay_cents;
    saves.push({ id: e?.id ?? null, row: { ...row, net_pay_cents: net } });
    if (net !== row.net_pay_cents) {
      warnings.push(
        `${row.employee_name}: the ACH payroll says ${dollars(net)} but this pay run says ${dollars(row.net_pay_cents)} (${dollars(net - row.net_pay_cents)} different). The ACH amount was left alone.`,
      );
    }
    totals.net += net;
    totals.gross += row.gross_pay_cents;
    totals.taxes += row.taxes_cents;
    totals.deductions += row.deductions_cents;
  }
  return { ok: true, saves, deleteIds, totals, warnings };
}

export type RunCandidate = { readonly id: string; readonly status: string; readonly gl_journal_id: string | null; readonly lineCount: number };

/**
 * Which saved run belongs to this pay date. An empty draft is a blank form, not
 * a payroll, so it never competes with a run that has people on it.
 */
export function chooseRun(runs: readonly RunCandidate[]): { ok: true; run: RunCandidate | null } | { ok: false; message: string; whatToDo: string } {
  const live = runs.filter((r) => r.status !== "void");
  const real = live.filter((r) => r.gl_journal_id !== null || r.status !== "draft" || r.lineCount > 0);
  if (real.length > 1) {
    return refuse(
      `There are ${real.length} payroll runs with people on them for this pay date, so it is not clear which one this payroll belongs to.`,
      "Open Payroll and look at the runs for this date. Two runs on one payday would count everybody's wages twice on the 941. Nothing was saved.",
    );
  }
  return { ok: true, run: real[0] ?? live[0] ?? null };
}

export type AchTypedLine = {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly grossPayCents?: number | null;
  readonly taxesCents?: number | null;
  readonly deductionsCents?: number | null;
  readonly netPayCents?: number;
};
export type SavedPayLine = {
  readonly employee_id: string | null;
  readonly net_pay_cents?: number;
  readonly gross_pay_cents: number | null;
  readonly taxes_cents: number | null;
  readonly deductions_cents: number | null;
};

/**
 * The ACH screen may change WHERE a computed check is deposited, never what was
 * earned, withheld or owed: those figures feed the 941 and the W-2, and the net
 * is what the ledger says the employee is owed (GW-144). A saved net that was
 * already wrong may only be put back to gross less taxes and deductions.
 * Returns the sentence to show, or null when the edit is fine.
 */
export function achEditRefusal(typed: readonly AchTypedLine[], computed: readonly SavedPayLine[]): string | null {
  const byId = new Map(computed.map((c) => [c.employee_id, c]));
  for (const t of typed) {
    const c = byId.get(t.employeeId);
    if (!c) continue;
    const pairs = [
      ["gross pay", t.grossPayCents, c.gross_pay_cents],
      ["taxes", t.taxesCents, c.taxes_cents],
      ["deductions", t.deductionsCents, c.deductions_cents],
    ] as const;
    for (const [label, now, was] of pairs) {
      if (now != null && was != null && now !== was) {
        return `${t.employeeName}'s ${label} was ${dollars(was)} on the calculated pay run and cannot be changed to ${dollars(now)} here, because the 941 and W-2 are built from it. Change net pay only, or correct the hours. Nothing was saved.`;
      }
    }
    const right = c.gross_pay_cents == null ? null : c.gross_pay_cents - (c.taxes_cents ?? 0) - (c.deductions_cents ?? 0);
    if (t.netPayCents != null && c.net_pay_cents != null && t.netPayCents !== c.net_pay_cents && t.netPayCents !== right) {
      return `${t.employeeName}'s net pay was ${dollars(c.net_pay_cents)} on the calculated pay run and cannot be changed to ${dollars(t.netPayCents)} here: the books and the pay statement would no longer match what the bank paid. To take money out of a check or add to it, do it on the Pay Run, then post again. Nothing was saved.`;
    }
  }
  return null;
}

export function __runPayRunPersistCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, label: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`  FAIL pay-run-persist-core: ${label}`);
    }
  };
  const l = __fixturePayRunLine();
  const one = computedRunLine(l);
  ok(one.ok && one.row?.taxes_cents === 20_000 && one.row.net_pay_cents === 75_000, "maps withheld and net");
  ok(one.ok && one.row?.futa_wages_cents === 100_000 && one.row.wa_suta_employer_cents === 640, "maps employer side and bases");
  const fresh = planRunLines([l], []);
  ok(fresh.ok && fresh.saves[0]?.id === null && fresh.totals.net === 75_000, "new line inserted");
  const typed = planRunLines([l], [{ id: "x", employee_id: "e1", employee_name: "Dana", net_pay_cents: 75_003, oasdi_wages_cents: null }]);
  ok(typed.ok && typed.saves[0]?.id === "x" && typed.saves[0].row.net_pay_cents === 75_003 && typed.warnings.length === 1 && typed.totals.net === 75_003, "typed net kept and reported");
  const again = planRunLines([l], [{ id: "x", employee_id: "e1", employee_name: "Dana", net_pay_cents: 1, oasdi_wages_cents: 5 }]);
  ok(again.ok && again.saves[0]?.row.net_pay_cents === 75_000 && again.warnings.length === 0, "computed line replaced");
  const gone = planRunLines([l], [{ id: "y", employee_id: "e2", employee_name: "Lee", net_pay_cents: 1, oasdi_wages_cents: 5 }]);
  ok(gone.ok && gone.deleteIds.join() === "y", "computed line for a person no longer here goes");
  ok(!planRunLines([l], [{ id: "y", employee_id: "e2", employee_name: "Lee", net_pay_cents: 1, oasdi_wages_cents: null }]).ok, "typed payment for a stranger refuses");
  const sent = { id: "x", employee_id: "e1", employee_name: "Dana", net_pay_cents: 74_000, oasdi_wages_cents: 5 };
  const out = planRunLines([l], [sent], true);
  ok(out.ok && out.saves[0]?.row.net_pay_cents === 74_000 && out.totals.net === 74_000, "after release the net pay the bank has is kept");
  ok(!planRunLines([l], [{ ...sent, employee_id: "e2" }], true).ok, "after release nobody is taken off");
  ok(!computedRunLine({ ...l, netPayCents: 75_001 }).ok, "a check that does not add up refuses");
  ok(!computedRunLine({ ...l, taxes: null }).ok, "a blocked line refuses");
  const r = (id: string, o: Partial<RunCandidate> = {}): RunCandidate => ({ id, status: "draft", gl_journal_id: null, lineCount: 0, ...o });
  const pick = chooseRun([r("a"), r("b", { lineCount: 2 }), r("c", { status: "void", lineCount: 9 })]);
  ok(pick.ok && pick.run?.id === "b", "the run with people wins over a blank draft; void ignored");
  ok(!chooseRun([r("a", { lineCount: 1 }), r("b", { lineCount: 1 })]).ok, "two real runs refuse");
  const c = [{ employee_id: "e1", gross_pay_cents: 100, taxes_cents: 20, deductions_cents: 0 }];
  ok(achEditRefusal([{ employeeId: "e1", employeeName: "Dana", grossPayCents: 100, taxesCents: 20 }], c) === null, "unchanged figures pass");
  ok(/taxes was \$0\.20/.test(achEditRefusal([{ employeeId: "e1", employeeName: "Dana", taxesCents: 21 }], c) ?? ""), "changed taxes refuse");
  const n = [{ employee_id: "e1", net_pay_cents: 83, gross_pay_cents: 100, taxes_cents: 20, deductions_cents: 0 }];
  const net = (netPayCents: number) => achEditRefusal([{ employeeId: "e1", employeeName: "Dana", netPayCents }], n);
  ok(net(83) === null && net(80) === null, "the saved net, or the right net, passes");
  ok(/net pay was \$0\.83/.test(net(90) ?? ""), "any other net refuses");
  return { passed, failed };
}

/** A $1,000 check whose parts add up. Shared by the self-test and the vitest suite. */
export function __fixturePayRunLine(over: Partial<PayRunLine> = {}): PayRunLine {
  return {
    employeeId: "e1",
    employeeName: "Dana",
    status: "ready",
    w4Provenance: "furnished",
    refusals: [],
    attentionNotes: [],
    engineNotes: [],
    netPayCents: 75_000,
    grossWagesCents: 100_000,
    totalGarnishedCents: 5_000,
    breakdown: { requiredByLaw: { totalCents: 20_000 }, totalVoluntaryCents: 0 },
    taxes: {
      uncollectedEmployeeTaxCents: 0,
      cashTipsCents: 0,
      oasdiTipsCents: 0,
      federalIncomeTax: { line4b_withholdingCents: 10_914 },
      fica: { employeeOasdiCents: 6_200, employerOasdiCents: 6_200, oasdiTaxableCents: 100_000, employeeMedicareCents: 1_450, employerMedicareCents: 1_450, medicareTaxableCents: 100_000, employeeAdditionalMedicareCents: 0 },
      futa: { netFutaCents: 600, futaTaxableCents: 100_000 },
      pfml: { employeeShareCents: 848, employerShareCents: 0, pfmlTaxableCents: 100_000 },
      waCares: { employeeCents: 580, waCaresTaxableCents: 100_000 },
      suta: { ok: true, value: { employerCents: 640, sutaTaxableCents: 100_000 } },
      lni: { ok: true, value: { employeeCents: 8, employerCents: 20, hundredthHours: 4_000 } },
    },
    ...over,
  } as unknown as PayRunLine;
}
