/**
 * src/lib/payroll/wa-compare-core.ts   (WA1) — pure.
 *
 * WASHINGTON QUARTERLY: OURS BESIDE SAGE'S (OR WHAT WAS FILED).
 *
 * The four WA returns (ESD 5208A/B, PFML + WA Cares, L&I) are already computed by
 * `buildWaQuarter` (wa-quarterly-core). This lays the figures Michael types off
 * Sage's quarterly reports, or off the filed EAMS / Paid Leave / L&I confirmations,
 * beside that computed return, with a difference and a verdict per line. It computes
 * no tax of its own: "ours" always comes from the engine.
 *
 * Tolerances: a cent or two of rounding on money (ESD rounds per fund, PFML and
 * WA Cares per employee per check in Sage); hours and headcount must match exactly.
 */
import type { WaQuarterReturn } from "@/lib/payroll/wa-quarterly-core";

export type WaCompareKey =
  | "gross"
  | "esdTaxable"
  | "headcount"
  | "hours"
  | "esd-ui"
  | "esd-eaf"
  | "esd-total"
  | "pfml-employee"
  | "pfml-employer"
  | "wa-cares"
  | "lni-employee"
  | "lni-employer"
  | "lni-premium";

export type WaCompareField = {
  readonly key: WaCompareKey;
  readonly label: string;
  readonly agency: "ESD" | "Paid Leave / WA Cares" | "L&I";
  readonly measure: "money" | "count";
  /** Allowed absolute difference: cents for money, units for counts. */
  readonly tolerance: number;
  /** Where to read Sage's / the filed figure. */
  readonly where: string;
};

export const WA_COMPARE_FIELDS: readonly WaCompareField[] = [
  { key: "gross", label: "Total gross wages", agency: "ESD", measure: "money", tolerance: 1, where: "Sage: Reports & Forms → Payroll → Quarterly Earnings Report (total gross). EAMS 5208A: Total gross wages." },
  { key: "esdTaxable", label: "Taxable wages (under the wage base)", agency: "ESD", measure: "money", tolerance: 1, where: "Sage State Quarterly / SUI report: taxable wages. EAMS 5208A: Taxable wages." },
  { key: "headcount", label: "Employees reported", agency: "ESD", measure: "count", tolerance: 0, where: "5208B wage detail: number of employees listed." },
  { key: "hours", label: "Hours worked", agency: "L&I", measure: "count", tolerance: 0, where: "Sage: total hours on the Quarterly Earnings Report. L&I quarterly report: worker hours." },
  { key: "esd-ui", label: "Unemployment (UI) tax", agency: "ESD", measure: "money", tolerance: 2, where: "Sage SUI_ER total for the quarter. EAMS 5208A: UI tax due." },
  { key: "esd-eaf", label: "Employment Administration Fund (EAF)", agency: "ESD", measure: "money", tolerance: 2, where: "EAMS 5208A: EAF tax due (Sage may fold this into SUI; enter it if shown)." },
  { key: "esd-total", label: "ESD total due", agency: "ESD", measure: "money", tolerance: 2, where: "EAMS 5208A: Total due." },
  { key: "pfml-employee", label: "Paid Leave withheld from employees", agency: "Paid Leave / WA Cares", measure: "money", tolerance: 5, where: "Sage payroll field for WA PFML (employee) quarter total. Paid Leave report: employee premiums." },
  { key: "pfml-employer", label: "Paid Leave employer share", agency: "Paid Leave / WA Cares", measure: "money", tolerance: 5, where: "Sage WA PFML employer field (0 if under 50 employees)." },
  { key: "wa-cares", label: "WA Cares premiums", agency: "Paid Leave / WA Cares", measure: "money", tolerance: 5, where: "Sage WA Cares (LTC) field quarter total. Paid Leave / WA Cares report: WA Cares premiums." },
  { key: "lni-employee", label: "L&I employee share withheld", agency: "L&I", measure: "money", tolerance: 2, where: "Sage L&I employee field quarter total." },
  { key: "lni-employer", label: "L&I employer share", agency: "L&I", measure: "money", tolerance: 2, where: "Sage L&I employer field quarter total." },
  { key: "lni-premium", label: "L&I amount owed", agency: "L&I", measure: "money", tolerance: 2, where: "L&I quarterly report (My L&I): total premium due." },
];

const KEYS = new Set<string>(WA_COMPARE_FIELDS.map((f) => f.key));
export const isWaCompareKey = (k: string): k is WaCompareKey => KEYS.has(k);

/** Ours, read straight off the engine's return. Null when the engine did not produce that line. */
export function oursFromReturn(ret: WaQuarterReturn): Partial<Record<WaCompareKey, number>> {
  const out: Partial<Record<WaCompareKey, number>> = {
    gross: ret.grossWagesCents,
    esdTaxable: ret.subjectsEsdTaxableCents,
    headcount: ret.headcount,
    hours: ret.totalHours,
  };
  for (const l of ret.lines) {
    if (isWaCompareKey(l.id) && l.measure === "money") out[l.id] = l.amountCents;
  }
  return out;
}

export type WaVerdict = "match" | "within" | "off" | "not_entered" | "not_computed";
export type WaCompareRow = { field: WaCompareField; ours: number | null; theirs: number | null; diff: number | null; verdict: WaVerdict };

export function compareWaQuarter(ours: Partial<Record<WaCompareKey, number>> | null, theirs: Partial<Record<WaCompareKey, number>>): WaCompareRow[] {
  return WA_COMPARE_FIELDS.map((field) => {
    const o = ours?.[field.key] ?? null;
    const t = theirs[field.key] ?? null;
    if (t === null) return { field, ours: o, theirs: null, diff: null, verdict: "not_entered" as const };
    if (o === null) return { field, ours: null, theirs: t, diff: null, verdict: "not_computed" as const };
    const diff = o - t;
    const a = Math.abs(diff);
    return { field, ours: o, theirs: t, diff, verdict: a === 0 ? "match" : a <= field.tolerance ? "within" : "off" };
  });
}

/** Defensive parse of the stored jsonb: integers only, known keys only. */
export function parseWaFigures(raw: unknown): { figures: Partial<Record<WaCompareKey, number>>; dropped: number } {
  const figures: Partial<Record<WaCompareKey, number>> = {};
  let dropped = 0;
  if (!raw || typeof raw !== "object") return { figures, dropped };
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isWaCompareKey(k) && typeof v === "number" && Number.isInteger(v) && Math.abs(v) < 1e11) figures[k] = v;
    else dropped++;
  }
  return { figures, dropped };
}

/** Parse one typed cell. Money: "$1,234.56" or "(12.00)" to cents. Counts: whole numbers. */
export function parseWaCell(field: Pick<WaCompareField, "label" | "measure">, s: string): { ok: true; value: number | null } | { ok: false; error: string } {
  let t = s.trim();
  if (t === "") return { ok: true, value: null };
  if (field.measure === "count") {
    t = t.replace(/[,\s]/g, "");
    return /^\d+$/.test(t) ? { ok: true, value: Number(t) } : { ok: false, error: `${field.label}: "${s.trim()}" must be a whole number.` };
  }
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  t = t.replace(/[$,\s]/g, "");
  if (t.startsWith("-")) { neg = !neg; t = t.slice(1); }
  if (!/^\d+(\.\d{0,2})?$/.test(t) && !/^\.\d{1,2}$/.test(t)) return { ok: false, error: `${field.label}: "${s.trim()}" is not an amount.` };
  const [w, f = ""] = t.split(".");
  const v = Number(w || "0") * 100 + Number((f + "00").slice(0, 2));
  return { ok: true, value: neg ? -v : v };
}

/** A plain-English hint for an "off" line. */
export function waOffHint(key: WaCompareKey): string {
  switch (key) {
    case "gross": return "Gross differs: a pay run is missing on one side, or a pay date falls in a different quarter. Compare the pay dates listed on this page with Sage's payroll register.";
    case "esdTaxable": return "Taxable wages differ: usually the $78,200 (2026) per-person wage base. Check year-to-date wages carried in from before the back office started.";
    case "headcount": return "Employee count differs: someone paid this quarter is missing on one side, or Sage lists an employee with $0.";
    case "hours": return "Hours differ: L&I is charged on HOURS. Sage counts the hours typed in Payroll Entry; the back office counts approved time cards. Fix whichever is wrong before filing L&I.";
    case "esd-ui": case "esd-eaf": case "esd-total": return "ESD tax differs: check the UI and EAF rates in Sage (Maintain → Payroll Settings → State/Local) against ESD's rate notice, and taxable wages above.";
    case "pfml-employee": case "pfml-employer": case "wa-cares": return "Paid Leave / WA Cares differs: check the rate set up in Sage's payroll fields for this year, and anyone exempt from WA Cares (approved exemption) on either side.";
    default: return "L&I differs: check the risk class and cents-per-hour rates in Sage against your L&I rate notice, and the hours above.";
  }
}

export function __runWaCompareCoreTests(): number {
  let n = 0;
  const ok = (c: unknown, m: string) => { if (!c) throw new Error(`wa-compare-core: ${m}`); n++; };
  const g = WA_COMPARE_FIELDS.find((f) => f.key === "gross")!;
  const h = WA_COMPARE_FIELDS.find((f) => f.key === "hours")!;
  const p1 = parseWaCell(g, "$68,923.45");
  ok(p1.ok && p1.value === 6892345, "money parse");
  const p2 = parseWaCell(g, "(1.50)");
  ok(p2.ok && p2.value === -150, "accounting negative");
  ok(!parseWaCell(g, "12.345").ok, "3 decimals refused");
  const p3 = parseWaCell(h, "3,558");
  ok(p3.ok && p3.value === 3558, "count parse");
  ok(!parseWaCell(h, "12.5").ok, "fractional count refused");
  const p4 = parseWaCell(g, "  ");
  ok(p4.ok && p4.value === null, "blank = not entered");
  const rows = compareWaQuarter({ gross: 6892345, hours: 3558, "esd-ui": 25502, "wa-cares": 39976 }, { gross: 6892345, hours: 3557, "esd-ui": 25503, "wa-cares": 39990, "lni-premium": 100 });
  const v = (k: WaCompareKey) => rows.find((r) => r.field.key === k)!.verdict;
  ok(v("gross") === "match", "match");
  ok(v("hours") === "off", "hours exact");
  ok(v("esd-ui") === "within", "rounding within");
  ok(v("wa-cares") === "off", "off beyond tolerance");
  ok(v("lni-premium") === "not_computed", "not computed");
  ok(v("esd-eaf") === "not_entered", "not entered");
  ok(rows.find((r) => r.field.key === "esd-ui")!.diff === -1, "diff = ours - theirs");
  const pr = parseWaFigures({ gross: 100, bogus: 1, hours: 1.5, "esd-ui": "7" });
  ok(pr.figures.gross === 100 && pr.dropped === 3, "stored parse drops junk");
  ok(WA_COMPARE_FIELDS.every((f) => f.where.length > 10), "every field says where to read it");
  ok(waOffHint("hours").includes("HOURS"), "hint");
  return n;
}
