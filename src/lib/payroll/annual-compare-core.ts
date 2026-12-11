/**
 * src/lib/payroll/annual-compare-core.ts   (PS1) — pure.
 *
 * FORM 940 AND W-3: OURS BESIDE SAGE'S (OR WHAT WAS FILED).
 *
 * Same idea as wa-compare-core (WA1), for the two annual federal returns. "Ours"
 * always comes from the engines (buildForm940 lines, buildW3 totals); this file
 * computes no tax. Cell parsing is reused from wa-compare-core.
 */
import { parseWaCell } from "@/lib/payroll/wa-compare-core";
import type { Form940Return } from "@/lib/payroll/form-940-core";
import type { W3Form } from "@/lib/payroll/form-w2-core";

export type AnnualForm = "940" | "w3";

export type AnnualField = {
  readonly key: string;
  readonly label: string;
  readonly measure: "money" | "count";
  /** Allowed absolute difference: cents for money, units for counts. */
  readonly tolerance: number;
  /** Where to read Sage's / the filed figure. */
  readonly where: string;
};

const S940 = "Sage: File → Print Forms → Payroll Tax Forms → Federal Form 940 (preview), or the filed 940.";
const SW3 = "Sage: File → Print Forms → Payroll Tax Forms → W-3 Transmittal (preview), or the filed W-3.";

export const ANNUAL_FIELDS: Record<AnnualForm, readonly AnnualField[]> = {
  "940": [
    { key: "l3", label: "Line 3 – Total payments to all employees", measure: "money", tolerance: 1, where: S940 },
    { key: "l4", label: "Line 4 – Payments exempt from FUTA", measure: "money", tolerance: 1, where: S940 },
    { key: "l5", label: "Line 5 – Payments over the $7,000 base", measure: "money", tolerance: 1, where: S940 },
    { key: "l7", label: "Line 7 – Total taxable FUTA wages", measure: "money", tolerance: 1, where: S940 },
    { key: "l8", label: "Line 8 – FUTA tax before adjustments", measure: "money", tolerance: 2, where: S940 },
    { key: "l12", label: "Line 12 – Total FUTA tax after adjustments", measure: "money", tolerance: 2, where: S940 },
    { key: "l13", label: "Line 13 – FUTA tax deposited", measure: "money", tolerance: 0, where: "Sage: Payroll Tax Liability report (FUTA_ER paid), or your EFTPS history." },
    { key: "l14", label: "Line 14 – Balance due", measure: "money", tolerance: 2, where: S940 },
    { key: "l16a", label: "Line 16a – Q1 liability", measure: "money", tolerance: 2, where: "Sage Tax Liability report, Q1 FUTA_ER. 940 Part 5." },
    { key: "l16b", label: "Line 16b – Q2 liability", measure: "money", tolerance: 2, where: "Sage Tax Liability report, Q2 FUTA_ER. 940 Part 5." },
    { key: "l16c", label: "Line 16c – Q3 liability", measure: "money", tolerance: 2, where: "Sage Tax Liability report, Q3 FUTA_ER. 940 Part 5." },
    { key: "l16d", label: "Line 16d – Q4 liability", measure: "money", tolerance: 2, where: "Sage Tax Liability report, Q4 FUTA_ER. 940 Part 5." },
  ],
  w3: [
    { key: "count", label: "Box c – Number of W-2s", measure: "count", tolerance: 0, where: SW3 },
    { key: "b1", label: "Box 1 – Wages, tips, other compensation", measure: "money", tolerance: 1, where: SW3 },
    { key: "b2", label: "Box 2 – Federal income tax withheld", measure: "money", tolerance: 1, where: SW3 },
    { key: "b3", label: "Box 3 – Social Security wages", measure: "money", tolerance: 1, where: SW3 },
    { key: "b4", label: "Box 4 – Social Security tax withheld", measure: "money", tolerance: 2, where: SW3 },
    { key: "b5", label: "Box 5 – Medicare wages and tips", measure: "money", tolerance: 1, where: SW3 },
    { key: "b6", label: "Box 6 – Medicare tax withheld", measure: "money", tolerance: 2, where: SW3 },
    { key: "b12a", label: "Box 12a – Deferred compensation", measure: "money", tolerance: 1, where: SW3 },
    { key: "b16", label: "Box 16 – State wages", measure: "money", tolerance: 1, where: SW3 + " (Washington has no income tax; usually blank.)" },
  ],
};

export type AnnualFigures = Record<string, number>;
const keysOf = (form: AnnualForm) => new Set(ANNUAL_FIELDS[form].map((f) => f.key));

/** Ours from the 940 engine: line amounts, blank lines left out (blank is not zero). */
export function oursFrom940(ret: Form940Return): AnnualFigures {
  const out: AnnualFigures = {};
  const keys = keysOf("940");
  for (const l of ret.lines) {
    const k = `l${l.line}`;
    if (keys.has(k) && !l.blank) out[k] = l.amountCents;
  }
  return out;
}

/** Ours from the W-3 totals (non-void forms). */
export function oursFromW3(w3: W3Form): AnnualFigures {
  return {
    count: w3.formCount - w3.voidedCount,
    b1: w3.box1Cents, b2: w3.box2Cents, b3: w3.box3Cents, b4: w3.box4Cents,
    b5: w3.box5Cents, b6: w3.box6Cents, b12a: w3.box12aCents, b16: w3.box16Cents,
  };
}

export type AnnualVerdict = "match" | "within" | "off" | "not_entered" | "not_computed";
export type AnnualRow = { field: AnnualField; ours: number | null; theirs: number | null; diff: number | null; verdict: AnnualVerdict };

export function compareAnnual(form: AnnualForm, ours: AnnualFigures | null, theirs: AnnualFigures): AnnualRow[] {
  return ANNUAL_FIELDS[form].map((field) => {
    const o = ours?.[field.key] ?? null;
    const t = theirs[field.key] ?? null;
    if (t === null) return { field, ours: o, theirs: null, diff: null, verdict: "not_entered" as const };
    if (o === null) return { field, ours: null, theirs: t, diff: null, verdict: "not_computed" as const };
    const diff = o - t;
    const a = Math.abs(diff);
    return { field, ours: o, theirs: t, diff, verdict: a === 0 ? "match" : a <= field.tolerance ? "within" : "off" };
  });
}

/** Defensive parse of stored jsonb: known keys, integers only. */
export function parseAnnualFigures(form: AnnualForm, raw: unknown): AnnualFigures {
  const out: AnnualFigures = {};
  if (!raw || typeof raw !== "object") return out;
  const keys = keysOf(form);
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (keys.has(k) && typeof v === "number" && Number.isInteger(v) && Math.abs(v) < 1e12) out[k] = v;
  }
  return out;
}

/** Parse every typed cell; any bad cell refuses the whole save. */
export function parseAnnualForm(form: AnnualForm, get: (key: string) => string): { ok: true; figures: AnnualFigures } | { ok: false; errors: string[] } {
  const figures: AnnualFigures = {};
  const errors: string[] = [];
  for (const f of ANNUAL_FIELDS[form]) {
    const r = parseWaCell(f, get(f.key));
    if (!r.ok) errors.push(r.error);
    else if (r.value !== null) figures[f.key] = r.value;
  }
  return errors.length ? { ok: false, errors } : { ok: true, figures };
}

export function annualOffHint(form: AnnualForm, key: string): string {
  if (form === "940") {
    if (key === "l4") return "Exempt payments differ: check which Sage payroll fields are unticked for FUTA (Maintain Default Payroll Fields → Tax column, e.g. owner health premiums, cafeteria-plan deductions).";
    if (key === "l5" || key === "l7") return "Wages over the $7,000 base differ: check Sage's FUTA wage limit for the year and that each employee's year-to-date wages carried over (mid-year starts).";
    if (key === "l13") return "Deposits differ: Sage only knows what you recorded as paid. Compare against EFTPS, then record the missing FUTA payment on whichever side is short.";
    if (key.startsWith("l16")) return "A quarter's liability differs: compare that quarter's FUTA_ER in Sage's Tax Liability report with our 941/940 quarter totals; usually a paycheck dated in a different quarter.";
    return "FUTA differs: confirm the FUTA rate (0.6% net) and the credit reduction state list in Sage's payroll tax tables match the year, then re-check lines 3–7.";
  }
  if (key === "count") return "A different number of W-2s: someone is missing or extra. Check inactive or terminated employees in Sage, and voided forms here.";
  if (key === "b1") return "Box 1 differs: usually a pre-tax deduction (401k, Section 125) or a taxable fringe (S-corp health premium) set up differently in Sage's payroll fields.";
  if (key === "b3" || key === "b4") return "Social Security differs: check the wage base for the year and any employee over it, and Section 125 deductions marked exempt.";
  if (key === "b5" || key === "b6") return "Medicare differs: check Additional Medicare over $200,000 and Section 125 deductions marked exempt.";
  return "Compare the employee's year-end Payroll Register in Sage with the W-2 on this page to find which person differs.";
}

export function __runAnnualCompareCoreTests(): number {
  let n = 0;
  const ok = (c: unknown, m: string) => { if (!c) throw new Error(`annual-compare-core: ${m}`); n++; };
  const fake940 = { lines: [{ line: "3", label: "", amountCents: 100000, blank: false }, { line: "4", label: "", amountCents: 0, blank: true }, { line: "12", label: "", amountCents: 4200, blank: false }] } as unknown as Form940Return;
  const o = oursFrom940(fake940);
  ok(o.l3 === 100000 && o.l12 === 4200, "940 lines read");
  ok(!("l4" in o), "blank 940 line is not zero");
  const rows = compareAnnual("940", o, { l3: 100000, l12: 4201, l4: 0, l7: 5 });
  ok(rows.find((r) => r.field.key === "l3")!.verdict === "match", "match");
  ok(rows.find((r) => r.field.key === "l12")!.verdict === "within", "1c rounding is within");
  ok(rows.find((r) => r.field.key === "l4")!.verdict === "not_computed", "blank ours vs typed is not computed");
  ok(rows.find((r) => r.field.key === "l8")!.verdict === "not_entered", "not entered");
  ok(compareAnnual("940", o, { l3: 99000 })[0].diff === 1000, "diff = ours - theirs");
  ok(compareAnnual("940", o, { l3: 99000 })[0].verdict === "off", "off");
  const w3 = { formCount: 5, voidedCount: 1, box1Cents: 1, box2Cents: 2, box3Cents: 3, box4Cents: 4, box5Cents: 5, box6Cents: 6, box12aCents: 0, box16Cents: 0 } as unknown as W3Form;
  ok(oursFromW3(w3).count === 4, "void W-2s not counted");
  ok(compareAnnual("w3", oursFromW3(w3), { count: 5 })[0].verdict === "off", "count tolerance 0");
  ok(Object.keys(parseAnnualFigures("w3", { b1: 5, zz: 1, b2: 1.5 })).join() === "b1", "parse drops unknown/non-integer");
  const p = parseAnnualForm("940", (k) => (k === "l3" ? "$1,000.00" : k === "l8" ? "(2.50)" : ""));
  ok(p.ok && p.figures.l3 === 100000 && p.figures.l8 === -250, "typed cells parsed");
  const bad = parseAnnualForm("w3", (k) => (k === "count" ? "4.5" : ""));
  ok(!bad.ok, "fractional count refused");
  ok(annualOffHint("940", "l16b").includes("quarter"), "hint per key");
  ok(ANNUAL_FIELDS["940"].every((f) => /^l\d+[a-d]?$/.test(f.key)), "940 keys are line ids");
  return n;
}
