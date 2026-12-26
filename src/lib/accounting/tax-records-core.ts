/**
 * src/lib/accounting/tax-records-core.ts   (TAX-1)
 *
 * The owner's filed returns, kept year by year and used as a yardstick for the
 * new books. Pure rules; no I/O.
 *
 * Owner, verbatim (2026-12-25): "a screen that lets me upload my W-2 and 1040
 * and s-1, etc. so I can upload years of tax records and have it use that as a
 * benchmark to compare our new forms and reports"
 *
 * Figures are kept by what they MEAN, not by line number, because the lines
 * move: ordinary business income was line 21 of Form 1120-S through 2022 and is
 * line 22 from 2023. The line numbers were read off the IRS forms at
 * irs.gov/pub/irs-prior: f1120s 2014-2023, f1040 2014, 2015, 2017, 2019-2024
 * and f1040s1 2018, 2019, 2021, plus the current forms. A year between two
 * identical forms is treated as the same. Anything else gives no number, and
 * the screen says to find the line by its name.
 *
 * Form 940 and W-3 totals already have a home (annual_form_comparisons), so
 * they are read from and saved to that table. Nothing here is a second copy.
 *
 * A filed return never changes the books. It is only put beside them.
 */
import { MAX_DOC_BYTES, STORAGE_EXT, type DocMime } from "@/lib/payments/ach-document-intake-core";
import { ANNUAL_FIELDS } from "@/lib/payroll/annual-compare-core";
import { parseWaCell } from "@/lib/payroll/wa-compare-core";
import { checkStart, isId, type Checked } from "./entry-attachments-core";
import type { PlColumnsReport } from "./reports/pl-columns-core";

export const TAX_RECORDS_BUCKET = "tax-records";
export const TAX_RECORDS_PENDING = "Past tax records are not switched on yet. Run supabase/migrations/0399_tax_records.sql in the SQL editor, then try again.";
export const FIRST_TAX_YEAR = 2005;
/** The first year these books hold anything (November 2026). */
export const FIRST_BOOKS_YEAR = 2026;

export const TAX_FORMS = ["f1120s", "k1", "w2", "f1040", "w3", "f940", "f941", "wa_payroll", "wa_excise", "other"] as const;
export type TaxForm = (typeof TAX_FORMS)[number];
export const isTaxForm = (v: unknown): v is TaxForm => typeof v === "string" && (TAX_FORMS as readonly string[]).includes(v);

export const TAX_FORM_INFO: Readonly<Record<TaxForm, { name: string; plain: string }>> = {
  f1120s: { name: "Form 1120-S", plain: "The store's yearly income tax return." },
  k1: { name: "Schedule K-1", plain: "Your share of the store's year, from the 1120-S." },
  w2: { name: "Your W-2", plain: "Your own pay from the store." },
  f1040: { name: "Form 1040", plain: "Your personal return, with Schedule 1." },
  w3: { name: "Form W-3", plain: "Everyone's W-2s added together." },
  f940: { name: "Form 940", plain: "Yearly federal unemployment tax." },
  f941: { name: "Form 941", plain: "Federal payroll tax, one per quarter." },
  wa_payroll: { name: "State payroll returns", plain: "ESD, Paid Leave, WA Cares and L&I." },
  wa_excise: { name: "State excise returns", plain: "Department of Revenue and LCB." },
  other: { name: "Something else", plain: "Letters, worksheets, depreciation lists." },
};

/** "percent" is kept in hundredths: 85% is 8500. */
export type FigureMeasure = "money" | "count" | "percent";
type LineSpan = readonly [from: number, to: number, line: string];
export type FigureField = { key: string; label: string; measure: FigureMeasure; lines: readonly LineSpan[]; hint?: string };

const READ_TO = 2025;
const always = (line: string, from = 2014, to = READ_TO): readonly LineSpan[] => [[from, to, line]];

const OWN_FIELDS: Partial<Record<TaxForm, readonly FigureField[]>> = {
  f1120s: [
    { key: "receipts", label: "Sales, less returns", measure: "money", lines: always("1c") },
    { key: "cogs", label: "Cost of goods sold", measure: "money", lines: always("2") },
    { key: "gross", label: "Gross profit", measure: "money", lines: always("3") },
    { key: "total_income", label: "Total income", measure: "money", lines: always("6") },
    { key: "officer_pay", label: "Officers' pay", measure: "money", lines: always("7") },
    { key: "wages", label: "Salaries and wages", measure: "money", lines: always("8") },
    { key: "rent", label: "Rent", measure: "money", lines: always("11") },
    { key: "taxes", label: "Taxes and licenses", measure: "money", lines: always("12") },
    { key: "other_deductions", label: "Other deductions", measure: "money", lines: [[2014, 2022, "19"], [2023, READ_TO, "20"]] },
    { key: "deductions", label: "Total deductions", measure: "money", lines: [[2014, 2022, "20"], [2023, READ_TO, "21"]] },
    { key: "ordinary", label: "Ordinary business income (loss)", measure: "money", lines: [[2014, 2022, "21"], [2023, READ_TO, "22"]], hint: "Type a loss with a minus sign or in brackets." },
  ],
  k1: [
    { key: "percent", label: "Your share of the stock, %", measure: "percent", lines: [], hint: "In Part II, information about the shareholder." },
    { key: "ordinary", label: "Ordinary business income (loss)", measure: "money", lines: always("box 1") },
    { key: "nondeductible", label: "Nondeductible expenses", measure: "money", lines: always("box 16, code C", 2016), hint: "Costs §280E does not let the store deduct are often shown here." },
    { key: "distributions", label: "Distributions", measure: "money", lines: always("box 16, code D", 2016), hint: "Money you took out of the store that was not pay." },
  ],
  w2: [
    { key: "b1", label: "Wages, tips, other pay", measure: "money", lines: always("box 1", 2005, 2026) },
    { key: "b2", label: "Federal income tax withheld", measure: "money", lines: always("box 2", 2005, 2026) },
    { key: "b3", label: "Social Security wages", measure: "money", lines: always("box 3", 2005, 2026) },
    { key: "b4", label: "Social Security tax", measure: "money", lines: always("box 4", 2005, 2026) },
    { key: "b5", label: "Medicare wages", measure: "money", lines: always("box 5", 2005, 2026) },
    { key: "b6", label: "Medicare tax", measure: "money", lines: always("box 6", 2005, 2026) },
    { key: "premium", label: "Health premiums the store paid back to you", measure: "money", lines: [[2005, 2025, "box 14"], [2026, 2026, "box 14a"]], hint: "Leave it blank if the box does not name health insurance." },
  ],
  f1040: [
    { key: "wages", label: "Wages from W-2s", measure: "money", lines: [[2014, 2017, "7"], [2019, 2021, "1"], [2022, READ_TO, "1a"]] },
    { key: "schedule_e", label: "Rental, S corporation and partnership income", measure: "money", lines: [[2014, 2017, "17"], [2018, 2018, "Schedule 1, 17"], [2019, READ_TO, "Schedule 1, 5"]] },
    { key: "total_income", label: "Total income", measure: "money", lines: [[2014, 2017, "22"], [2019, 2019, "7b"], [2020, READ_TO, "9"]] },
    { key: "hsa", label: "HSA deduction", measure: "money", lines: [[2014, 2017, "25"], [2018, 2018, "Schedule 1, 25"], [2019, 2019, "Schedule 1, 12"], [2021, READ_TO, "Schedule 1, 13"]] },
    { key: "health", label: "Self-employed health insurance deduction", measure: "money", lines: [[2014, 2017, "29"], [2018, 2018, "Schedule 1, 29"], [2019, 2019, "Schedule 1, 16"], [2021, READ_TO, "Schedule 1, 17"]] },
    { key: "ira", label: "IRA deduction", measure: "money", lines: [[2014, 2017, "32"], [2018, 2018, "Schedule 1, 32"], [2019, 2019, "Schedule 1, 19"], [2021, READ_TO, "Schedule 1, 20"]] },
    { key: "agi", label: "Adjusted gross income", measure: "money", lines: [[2014, 2017, "37"], [2019, 2019, "8b"], [2020, 2024, "11"], [2025, 2025, "11a"]] },
    { key: "taxable", label: "Taxable income", measure: "money", lines: [[2014, 2017, "43"], [2019, 2019, "11b"], [2020, READ_TO, "15"]] },
    { key: "tax", label: "Total tax", measure: "money", lines: [[2014, 2017, "63"], [2020, READ_TO, "24"]] },
    { key: "withheld", label: "Federal income tax withheld", measure: "money", lines: [[2014, 2017, "64"], [2020, READ_TO, "25d"]] },
    { key: "payments", label: "Total payments", measure: "money", lines: [[2014, 2017, "74"], [2020, READ_TO, "33"]] },
  ],
};

/** The figures typed for a form, or none when only the paper is kept. */
export function fieldsFor(form: TaxForm): readonly FigureField[] {
  const annual = annualFormOf(form);
  if (annual) return ANNUAL_FIELDS[annual].map((f) => ({ key: f.key, label: f.label, measure: f.measure, lines: [] }));
  return OWN_FIELDS[form] ?? [];
}

/** Forms whose typed totals live in annual_form_comparisons. */
export function annualFormOf(form: TaxForm): "940" | "w3" | null {
  return form === "f940" ? "940" : form === "w3" ? "w3" : null;
}

export function lineLabel(field: FigureField, year: number): string | null {
  const hit = field.lines.find(([from, to]) => year >= from && year <= to);
  if (!hit) return null;
  return /^\d/.test(hit[2]) ? `Line ${hit[2]}` : hit[2].replace(/^b/, "B").replace(/^Schedule 1, /, "Schedule 1, line ");
}

export type Figures = Record<string, number>;

export function parseFigures(form: TaxForm, get: (key: string) => string): Checked<{ figures: Figures }> {
  const figures: Figures = {};
  const wrong: string[] = [];
  for (const f of fieldsFor(form)) {
    const raw = f.measure === "percent" ? get(f.key).replace(/%\s*$/, "") : get(f.key);
    const r = parseWaCell({ label: f.label, measure: f.measure === "count" ? "count" : "money" }, raw);
    if (!r.ok) wrong.push(r.error);
    else if (r.value !== null) {
      if (f.measure === "percent" && (r.value < 0 || r.value > 10_000)) wrong.push(`${f.label}: it must be between 0 and 100.`);
      else if (Math.abs(r.value) >= 1e12) wrong.push(`${f.label}: that amount is too big. Check the decimal point.`);
      else figures[f.key] = r.value;
    }
  }
  return wrong.length ? { ok: false, error: wrong.join(" ") } : { ok: true, figures };
}

/** Stored jsonb back to figures: known keys and whole numbers only. */
export function readFigures(form: TaxForm, raw: unknown): Figures {
  const out: Figures = {};
  if (!raw || typeof raw !== "object") return out;
  for (const f of fieldsFor(form)) {
    const v = (raw as Record<string, unknown>)[f.key];
    if (typeof v === "number" && Number.isSafeInteger(v)) out[f.key] = v;
  }
  return out;
}

export const showFigure = (m: FigureMeasure, v: number | null | undefined): string => {
  if (v === null || v === undefined) return "";
  if (m === "count") return v.toLocaleString("en-US");
  if (m === "percent") return `${(v / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  const s = (Math.abs(v) / 100).toLocaleString("en-US", { minimumFractionDigits: v % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return v < 0 ? `($${s})` : `$${s}`;
};
export const typedFigure = (m: FigureMeasure, v: number | undefined): string => (v === undefined ? "" : m === "count" ? String(v) : (v / 100).toFixed(2));

// ---------------------------------------------------------------------------
// Which year and form a file is
// ---------------------------------------------------------------------------

export function checkWhat(input: { year: unknown; form: unknown; quarter: unknown; thisYear: number }): Checked<{ year: number; form: TaxForm; quarter: number | null }> {
  const year = Number(input.year);
  if (!Number.isInteger(year) || year < FIRST_TAX_YEAR || year > input.thisYear) return { ok: false, error: `Pick the tax year, ${FIRST_TAX_YEAR} to ${input.thisYear}.` };
  if (!isTaxForm(input.form)) return { ok: false, error: "Pick which form this is." };
  const q = input.quarter === null || input.quarter === undefined || input.quarter === "" ? null : Number(input.quarter);
  if (q !== null && !(Number.isInteger(q) && q >= 1 && q <= 4)) return { ok: false, error: "The quarter is 1, 2, 3 or 4." };
  return { ok: true, year, form: input.form, quarter: isQuarterly(input.form) ? q : null };
}
export const isQuarterly = (form: TaxForm): boolean => form === "f941" || form === "wa_payroll" || form === "wa_excise";

const NAME_RULES: readonly (readonly [RegExp, TaxForm])[] = [
  [/k[\s_-]?1(?!\d)/, "k1"],
  [/1120[\s_-]?s?(?!\d)/, "f1120s"],
  [/(?<!\d)1040(?!\d)/, "f1040"],
  [/(?<!\d)941(?!\d)/, "f941"],
  [/(?<!\d)940(?!\d)/, "f940"],
  [/w[\s_-]?3(?!\d)/, "w3"],
  [/w[\s_-]?2(?!\d)/, "w2"],
  [/(?<![a-z])(esd|pfml|paid leave|wa cares|l ?& ?i|lni)(?![a-z])/, "wa_payroll"],
  [/(?<![a-z])(excise|dor|b ?& ?o|lcb)(?![a-z])/, "wa_excise"],
];

/** Read the year, form and quarter out of a file's name. A name that says two different things gives nothing. */
export function readName(filename: string, thisYear: number): { year: number | null; form: TaxForm | null; quarter: number | null } {
  const n = filename.toLowerCase();
  const years = new Set([...n.matchAll(/(?<!\d)(20\d\d)(?!\d)/g)].map((m) => Number(m[1])).filter((y) => y >= FIRST_TAX_YEAR && y <= thisYear));
  const forms = new Set(NAME_RULES.filter(([re]) => re.test(n)).map(([, f]) => f));
  const q = /(?<![a-z0-9])(?:q([1-4])|([1-4])q)(?!\d)/.exec(n);
  return { year: years.size === 1 ? [...years][0] : null, form: forms.size === 1 ? [...forms][0] : null, quarter: q ? Number(q[1] ?? q[2]) : null };
}

export function taxFileKey(year: number, fileId: string, mime: DocMime): string | null {
  return Number.isInteger(year) && isId(fileId) ? `returns/${year}/${fileId}.${STORAGE_EXT[mime]}` : null;
}
export function isTaxFileKey(key: unknown, year: number): key is string {
  return typeof key === "string" && new RegExp(`^returns/${year}/[0-9a-f-]{36}\\.(pdf|jpg|png|heic)$`).test(key);
}

// ---------------------------------------------------------------------------
// Do the filed forms agree with each other?
// ---------------------------------------------------------------------------

export type YearFigures = Partial<Record<TaxForm, Figures>>;
export type TaxCheck = { year: number; ok: boolean; title: string; detail: string };

const money = (v: number) => showFigure("money", v);

/** Whole-dollar returns round each line, so small gaps are rounding. */
const ROUNDING = 200;

export function checkYear(year: number, y: YearFigures): TaxCheck[] {
  const out: TaxCheck[] = [];
  const add = (ok: boolean, title: string, good: string, bad: string) => out.push({ year, ok, title, detail: ok ? good : bad });
  const near = (a: number, b: number, tol = ROUNDING) => Math.abs(a - b) <= tol;
  const s = y.f1120s ?? {}, k = y.k1 ?? {}, w = y.w2 ?? {}, p = y.f1040 ?? {};
  const has = (...v: (number | undefined)[]): boolean => v.every((x) => x !== undefined);

  if (has(s.receipts, s.cogs, s.gross)) add(near(s.receipts - s.cogs, s.gross), "1120-S: sales less cost of goods is gross profit", "It adds up.", `${money(s.receipts)} less ${money(s.cogs)} is ${money(s.receipts - s.cogs)}, not ${money(s.gross)}. Check what was typed.`);
  if (has(s.total_income, s.deductions, s.ordinary)) add(near(s.total_income - s.deductions, s.ordinary), "1120-S: income less deductions is ordinary income", "It adds up.", `${money(s.total_income)} less ${money(s.deductions)} is ${money(s.total_income - s.deductions)}, not ${money(s.ordinary)}. Check what was typed.`);
  if (has(s.ordinary, k.ordinary, k.percent)) {
    const share = Math.round((s.ordinary * k.percent) / 10_000);
    add(near(share, k.ordinary), "K-1 matches your share of the 1120-S", "It matches.", `${showFigure("percent", k.percent)} of ${money(s.ordinary)} is ${money(share)}, but the K-1 says ${money(k.ordinary)}. A change in ownership during the year would explain it.`);
  }
  // The rate was lower in 2011 and 2012, so those two years are not checked.
  if (has(w.b3, w.b4) && year !== 2011 && year !== 2012) add(near(Math.round(w.b3 * 0.062), w.b4, 100), "W-2: Social Security tax is 6.2% of the wages", "It is.", `6.2% of ${money(w.b3)} is ${money(Math.round(w.b3 * 0.062))}, not ${money(w.b4)}. Check what was typed.`);
  if (has(w.b5, w.b6) && w.b5 <= 20_000_000) add(near(Math.round(w.b5 * 0.0145), w.b6, 100), "W-2: Medicare tax is 1.45% of the wages", "It is.", `1.45% of ${money(w.b5)} is ${money(Math.round(w.b5 * 0.0145))}, not ${money(w.b6)}. Check what was typed.`);
  if (has(w.premium, w.b1, w.b5) && w.premium > 0) {
    const gap = w.b1 - w.b5;
    add(near(gap, w.premium), "W-2: your health premium is inside box 1", "Box 1 is higher than box 5 by the premium, which is what the IRS asks for.", `Box 1 is ${gap === 0 ? "the same as box 5" : `${money(Math.abs(gap))} ${gap > 0 ? "higher" : "lower"} than box 5`}, but the premium is ${money(w.premium)}. The premium has to be in box 1 for you to deduct it. Naming it in box 14 is not enough. Ask your CPA to look.`);
  }
  if (has(p.wages, w.b1)) add(p.wages >= w.b1 - ROUNDING, "1040 wages include your W-2", "They do.", `The 1040 shows ${money(p.wages)} of wages but the W-2 shows ${money(w.b1)}. Check both.`);
  if (has(p.withheld, w.b2)) add(p.withheld >= w.b2 - ROUNDING, "1040 withholding includes your W-2", "It does.", `The 1040 shows ${money(p.withheld)} withheld but the W-2 shows ${money(w.b2)}. You may have missed credit for tax you paid.`);
  if (has(p.health, w.premium) && p.health > 0) add(p.health <= w.premium + ROUNDING, "1040 health deduction is no more than the W-2 premium", "It is not.", `The 1040 deducts ${money(p.health)} but the W-2 shows ${money(w.premium)} of premiums. Another plan could explain it. Ask your CPA.`);
  return out;
}

// ---------------------------------------------------------------------------
// The yardstick: filed years beside each other, and beside our books
// ---------------------------------------------------------------------------

/** What our Profit and Loss says, in 1120-S words. Lines the P&L does not split out are left blank. */
export function booksAs1120s(pl: PlColumnsReport): Figures {
  const total = (key: string) => pl.sections.find((s) => s.key === key)?.total.totalCents ?? 0;
  if (pl.lineCount === 0) return {};
  const gross = pl.grossProfit.totalCents;
  return {
    receipts: total("sales"),
    cogs: total("cogs"),
    gross,
    total_income: gross + total("other_income"),
    deductions: total("expenses") + total("other_expense"),
    ordinary: pl.netIncome.totalCents,
  };
}

export type YardCell = { cents: number | null; ofSales: number | null; bigChange: boolean };
export type YardRow = { field: FigureField; filed: YardCell[]; books: YardCell | null; gap: number | null };
export type Yardstick = { years: number[]; rows: YardRow[]; booksPartial: boolean };

/** A move this size from one filed year to the next is worth a second look. */
export const BIG_CHANGE_PCT = 25;
export const BIG_CHANGE_CENTS = 100_000;
/** Against sales, our books may sit this many points from the last filed year. */
export const BOOKS_POINTS = 5;

export function buildYardstick(input: { form: TaxForm; byYear: ReadonlyMap<number, YearFigures>; books: { year: number; figures: Figures; partial: boolean } | null }): Yardstick {
  const years = [...input.byYear.entries()].filter(([, y]) => Object.keys(y[input.form] ?? {}).length > 0).map(([y]) => y).sort((a, b) => a - b);
  const fig = (y: number) => input.byYear.get(y)?.[input.form] ?? {};
  const pct = (f: FigureField, figures: Figures) => (input.form === "f1120s" && f.key !== "receipts" && figures[f.key] !== undefined && figures.receipts > 0 ? (figures[f.key] / figures.receipts) * 100 : null);
  const last = years.at(-1);
  const rows = fieldsFor(input.form).map((field): YardRow => {
    const filed = years.map((y, i): YardCell => {
      const v = fig(y)[field.key];
      const before = i > 0 && years[i - 1] === y - 1 ? fig(years[i - 1])[field.key] : undefined;
      const move = v !== undefined && before !== undefined ? Math.abs(v - before) : 0;
      return { cents: v ?? null, ofSales: pct(field, fig(y)), bigChange: field.measure === "money" && move >= BIG_CHANGE_CENTS && (before === 0 || move * 100 > Math.abs(before as number) * BIG_CHANGE_PCT) };
    });
    if (!input.books) return { field, filed, books: null, gap: null };
    const ours = input.books.figures[field.key];
    const oursPct = pct(field, input.books.figures);
    const lastPct = last === undefined ? null : pct(field, fig(last));
    const same = fig(input.books.year)[field.key];
    return {
      field,
      filed,
      books: { cents: ours ?? null, ofSales: oursPct, bigChange: oursPct !== null && lastPct !== null && Math.abs(oursPct - lastPct) > BOOKS_POINTS },
      gap: ours !== undefined && same !== undefined ? ours - same : null,
    };
  });
  return { years, rows, booksPartial: input.books?.partial ?? false };
}

export function __runTaxRecordsTests(): { passed: number; failed: number; failures: string[] } {
  const failures: string[] = [];
  let passed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else failures.push(name);
  };
  const f = (form: TaxForm, key: string) => fieldsFor(form).find((x) => x.key === key) as FigureField;
  ok("ordinary income moved lines in 2023", lineLabel(f("f1120s", "ordinary"), 2022) === "Line 21" && lineLabel(f("f1120s", "ordinary"), 2023) === "Line 22");
  ok("a form not read gives no line", lineLabel(f("f1040", "tax"), 2018) === null && lineLabel(f("f1120s", "ordinary"), 2026) === null);
  ok("agi by year", lineLabel(f("f1040", "agi"), 2016) === "Line 37" && lineLabel(f("f1040", "agi"), 2024) === "Line 11");
  ok("schedule 1 is named", lineLabel(f("f1040", "health"), 2024) === "Schedule 1, line 17" && lineLabel(f("f1040", "health"), 2017) === "Line 29");
  ok("a box keeps its name", lineLabel(f("w2", "premium"), 2026) === "Box 14a" && lineLabel(f("w2", "premium"), 2025) === "Box 14");
  ok("no line is claimed twice in a year", TAX_FORMS.every((form) => [2014, 2017, 2019, 2021, 2023, 2025].every((y) => {
    const l = fieldsFor(form).map((x) => lineLabel(x, y)).filter(Boolean);
    return new Set(l).size === l.length;
  })));

  const typed = parseFigures("k1", (k) => ({ percent: "85%", ordinary: "(1,234.56)" })[k] ?? "");
  ok("percent and a loss are read", typed.ok && typed.figures.percent === 8500 && typed.figures.ordinary === -123456 && !("distributions" in typed.figures));
  ok("over 100% is refused", !parseFigures("k1", (k) => (k === "percent" ? "850" : "")).ok);
  ok("a word is refused", !parseFigures("w2", (k) => (k === "b1" ? "abc" : "")).ok);
  ok("stored junk is dropped", JSON.stringify(readFigures("w2", { b1: 5, b2: "6", nope: 7, b3: 1.5 })) === '{"b1":5}');

  const n = (s: string) => readName(s, 2026);
  ok("name: 1120-S", n("Greenway 2021 1120-S.pdf").form === "f1120s" && n("Greenway 2021 1120-S.pdf").year === 2021);
  ok("name: K-1 and W-2", n("2020_K-1.pdf").form === "k1" && n("W2 2019.pdf").form === "w2");
  ok("name: 941 with a quarter", n("941 Q3 2022.pdf").quarter === 3 && n("941 Q3 2022.pdf").form === "f941");
  ok("name: two forms is no answer", n("2021 1120S and K-1.pdf").form === null);
  ok("name: two years is no answer", n("2020-2021 1040.pdf").year === null);
  ok("name: a scan number is not a year", n("IMG_20211.jpg").year === null && n("scan.pdf").form === null);
  ok("name: 1040 is not 940 or 941", n("2017 1040.pdf").form === "f1040");
  ok("name: a future year is not read", n("2031 W-2.pdf").year === null);

  const what = (o: object) => checkWhat({ year: 2021, form: "f941", quarter: 2, thisYear: 2026, ...o });
  const w941 = what({});
  ok("a quarter is kept for a quarterly form", w941.ok && w941.quarter === 2);
  const w1040 = what({ form: "f1040" });
  ok("and dropped for a yearly one", w1040.ok && w1040.quarter === null);
  ok("no year, no form, bad quarter refused", !what({ year: "" }).ok && !what({ form: "x" }).ok && !what({ quarter: 5 }).ok && !what({ year: 2027 }).ok);

  const id = "00000000-0000-4000-8000-000000000001";
  const key = taxFileKey(2021, id, "application/pdf") ?? "";
  ok("the key holds the year and no name", key === `returns/2021/${id}.pdf` && isTaxFileKey(key, 2021));
  ok("a key for another year or path is refused", !isTaxFileKey(key, 2020) && !isTaxFileKey("returns/2021/../x.pdf", 2021));
  ok("the same file rules as receipts", !checkStart({ filename: "a.pdf", size: MAX_DOC_BYTES + 1 }).ok);

  const good: YearFigures = {
    f1120s: { receipts: 200_000_00, cogs: 120_000_00, gross: 80_000_00, total_income: 80_000_00, deductions: 60_000_00, ordinary: 20_000_00 },
    k1: { percent: 8500, ordinary: 17_000_00 },
    w2: { b1: 55_000_00, b2: 5_000_00, b3: 47_000_00, b4: 2_914_00, b5: 47_000_00, b6: 681_50, premium: 8_000_00 },
    f1040: { wages: 55_000_00, withheld: 5_000_00, health: 8_000_00 },
  };
  const g = checkYear(2024, good);
  ok("a good year passes every check", g.length === 9 && g.every((c) => c.ok));
  const bad = checkYear(2024, { ...good, k1: { percent: 8500, ordinary: 20_000_00 }, w2: { ...good.w2, b1: 47_000_00 } as Figures });
  ok("the premium left out of box 1 is said", bad.some((c) => !c.ok && c.detail.includes("same as box 5")));
  ok("a K-1 that is not the share is said", bad.some((c) => !c.ok && c.title.startsWith("K-1")));
  ok("nothing typed, nothing checked", checkYear(2024, {}).length === 0);

  const map = new Map<number, YearFigures>([[2023, { f1120s: { receipts: 100_000_00, cogs: 60_000_00 } }], [2024, { f1120s: { receipts: 200_000_00, cogs: 121_000_00 } }], [2022, { w2: { b1: 1 } }]]);
  const y = buildYardstick({ form: "f1120s", byYear: map, books: { year: 2026, figures: { receipts: 10_000_00, cogs: 7_000_00 }, partial: true } });
  const row = (k: string) => y.rows.find((r) => r.field.key === k) as YardRow;
  ok("only years with this form, in order", y.years.join() === "2023,2024");
  ok("doubling sales is flagged", row("receipts").filed[1].bigChange && !row("receipts").filed[0].bigChange);
  ok("cost of goods against sales", row("cogs").filed[0].ofSales === 60 && row("cogs").books?.ofSales === 70 && row("cogs").books?.bigChange === true);
  ok("a blank stays blank, never zero", row("rent").filed[0].cents === null && row("rent").books?.cents === null);
  ok("no gap without the same year filed", row("receipts").gap === null);
  const tie = buildYardstick({ form: "f1120s", byYear: map, books: { year: 2024, figures: { receipts: 200_001_00 }, partial: false } });
  ok("the same year gives the difference", tie.rows[0].gap === 1_00);
  ok("no books, no column", buildYardstick({ form: "k1", byYear: map, books: null }).rows.every((r) => r.books === null));
  return { passed, failed: failures.length, failures };
}
