/**
 * src/lib/payments/check-print-core.ts   (GAPS-1; pure: no database, no React)
 *
 * Owner, 2026-12-24: "I want the order to be finish the remaining pieces, the
 * eight places you outlined." One of the eight: print checks, for vendors and
 * for anyone on payroll with no direct deposit, with the itemized pay statement
 * every employee is owed each payday (WAC 296-126-040: pay basis, rate, gross
 * wages, every deduction and the pay period).
 *
 * PRINTS ON PRE-PRINTED CHECK STOCK ONLY (letter size, check on top, two stubs).
 * The bank's account and routing numbers are already on that paper, so they are
 * never read, shown or printed here.
 *
 * Nothing here works out pay. Every figure is a stored pay-run line; the hours
 * split comes from the pay preview and is shown only when it adds back to the
 * stored gross.
 */
import { EMPLOYEE_TAX_COLUMNS, type PersonRow } from "@/lib/payroll/payroll-reports-core";
import type { PreviewRow } from "@/lib/payroll/pay-preview-core";
import type { SickStatement } from "@/lib/payroll/pay-run-sick-core";

/* -------------------------------------------------- the amount, in words -- */

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function under1000(n: number): string {
  const h = Math.trunc(n / 100);
  const r = n % 100;
  const low = r < 20 ? ONES[r] : TENS[Math.trunc(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : "");
  return [h ? `${ONES[h]} hundred` : "", low].filter(Boolean).join(" ");
}

/** The largest check this will print. Past it, a typing slip is likelier than a bill. */
export const MAX_CHECK_CENTS = 99_999_999;

/** "One thousand two hundred thirty-four and 56/100". Throws on an amount no check can carry. */
export function amountInWords(cents: number): string {
  if (!Number.isInteger(cents) || cents <= 0 || cents > MAX_CHECK_CENTS) throw new Error("A check must be for more than $0.00 and less than $1,000,000.00.");
  const dollars = Math.trunc(cents / 100);
  const thousands = Math.trunc(dollars / 1000);
  const words = [thousands ? `${under1000(thousands)} thousand` : "", under1000(dollars % 1000)].filter(Boolean).join(" ") || "zero";
  return `${words[0].toUpperCase()}${words.slice(1)} and ${String(cents % 100).padStart(2, "0")}/100`;
}

/** The amount box. The stars leave no room to write a digit in front. */
export const amountBox = (cents: number): string => `**${Math.trunc(cents / 100).toLocaleString("en-US")}.${String(cents % 100).padStart(2, "0")}`;

export const printDate = (iso: string): string => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;

/* ------------------------------------------------------- check numbers ---- */

/** A check number the way it is printed on the stock: digits only, up to 8. */
export function parseCheckNo(raw: string | null | undefined): number | null {
  const t = (raw ?? "").trim().replace(/^#/, "");
  return /^\d{1,8}$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

/** How far to move the print, in hundredths of an inch. Half an inch at most. */
export function parseNudge(raw: string | null | undefined): number {
  const n = Math.round(Number(raw ?? 0));
  return Number.isFinite(n) ? Math.max(-50, Math.min(50, n)) : 0;
}

export type Printed = { readonly checkNo: string; readonly on: string };

/** What was recorded as printed, newest last. A person's latest number wins. */
export function readPrinted(rows: readonly { created_at: string; after_json: unknown }[]): Map<string, Printed> {
  const out = new Map<string, Printed>();
  for (const r of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const list = (r.after_json as { checks?: unknown } | null)?.checks;
    if (!Array.isArray(list)) continue;
    for (const c of list as { lineId?: unknown; checkNo?: unknown }[]) {
      if (typeof c?.lineId === "string" && parseCheckNo(String(c.checkNo ?? "")) !== null) out.set(c.lineId, { checkNo: String(c.checkNo), on: r.created_at });
    }
  }
  return out;
}

/* ------------------------------------------------- who on payroll gets one -- */

export type PayLineFact = {
  readonly id: string;
  readonly employeeId: string | null;
  readonly name: string;
  readonly netCents: number;
  /** The pay line itself carries bank details. */
  readonly lineHasBank: boolean;
  /** The person has direct deposit saved. */
  readonly savedBank: boolean;
};
export type CheckSplit = { readonly checks: PayLineFact[]; readonly deposit: PayLineFact[]; readonly nothing: PayLineFact[] };

/**
 * Who needs a paper check. Until the bank file is made, saved direct deposit
 * counts as direct deposit even though it is not on the pay line yet, so nobody
 * is paid twice. After that, only what went in the file counts.
 */
export function splitPayLines(lines: readonly PayLineFact[], runIsDraft: boolean): CheckSplit {
  const out: { checks: PayLineFact[]; deposit: PayLineFact[]; nothing: PayLineFact[] } = { checks: [], deposit: [], nothing: [] };
  for (const l of [...lines].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))) {
    if (l.netCents <= 0) out.nothing.push(l);
    else if (l.lineHasBank || (runIsDraft && l.savedBank)) out.deposit.push(l);
    else out.checks.push(l);
  }
  return out;
}

/* ------------------------------------------------------ the pay statement -- */

export type StatementLine = { readonly label: string; readonly cents: number; readonly ytdCents: number | null };
export type PayStatement = {
  readonly name: string;
  readonly payDate: string;
  readonly periodText: string | null;
  readonly basis: { readonly label: string; readonly hundredthHours: number; readonly rateText: string | null; readonly cents: number | null }[];
  readonly gross: StatementLine;
  readonly deductions: StatementLine[];
  readonly net: StatementLine;
  /** Sick leave earned, used and left (WAC 296-128-755). Null when there is no honest figure. */
  readonly sick: SickStatement | null;
  readonly problems: string[];
};

/** Milli-cents an hour to "$18.50". Keeps a third or fourth decimal only when there is one. */
export function rateText(milliCents: number): string {
  const s = (milliCents / 100_000).toFixed(4).replace(/0{1,2}$/, "");
  return `$${s}`;
}

/** One person's pay statement. Lines at zero both now and this year are left off. */
export function buildStatement(input: {
  readonly now: PersonRow;
  readonly ytd: PersonRow;
  readonly preview: Pick<PreviewRow, "amounts" | "hourlyRateMilliCents" | "rateLines" | "overtimeLines" | "sickHundredthHours" | "sickPayCents" | "sickRateMilliCents" | "sickStatement" | "extraPay"> | null;
  readonly payDate: string;
  readonly period: { readonly start: string; readonly end: string } | null;
}): PayStatement {
  const { now, ytd, preview, payDate, period } = input;
  const problems: string[] = [];
  const a = preview?.amounts ?? null;
  const rate = preview?.hourlyRateMilliCents ?? null;
  const sickPay = preview?.sickPayCents ?? 0;
  const extraPay = preview?.extraPay ?? [];
  const extraCents = extraPay.reduce((s, p) => s + p.cents, 0);
  const sickHours = preview?.sickHundredthHours ?? 0;
  const splitOk = a !== null && a.regularPay !== null && a.overtimePay !== null && a.regularPay + a.overtimePay + sickPay + extraCents === now.grossCents && (a.regularHours ?? 0) + (a.overtimeHours ?? 0) === now.hundredthHours;

  const basis: PayStatement["basis"] = [];
  const rateLines = preview?.rateLines ?? [];
  if (splitOk && a && rateLines.length > 1) {
    // GW-140. Two rates: hours and pay at each, then the extra half for overtime.
    for (const l of rateLines) basis.push({ label: `Hours at ${rateText(l.rateMilliCents)}`, hundredthHours: l.hundredthHours, rateText: rateText(l.rateMilliCents), cents: l.cents });
    for (const o of preview?.overtimeLines ?? []) basis.push({ label: `Overtime extra half, week of ${o.weekStart}`, hundredthHours: o.hundredthHours, rateText: rateText(o.halfRateMilliCents), cents: o.cents });
  } else if (splitOk && a) {
    basis.push({ label: "Regular hours", hundredthHours: a.regularHours ?? 0, rateText: rate === null ? null : rateText(rate), cents: a.regularPay });
    if (a.overtimeHours) basis.push({ label: "Overtime hours", hundredthHours: a.overtimeHours, rateText: rate === null ? null : rateText(Math.round(rate * 1.5)), cents: a.overtimePay });
  }
  if (splitOk && a) {
    if (sickHours) basis.push({ label: "Paid sick leave", hundredthHours: sickHours, rateText: preview?.sickRateMilliCents ? rateText(preview.sickRateMilliCents) : null, cents: sickPay });
    for (const p of extraPay) basis.push({ label: p.label, hundredthHours: p.hundredthHours, rateText: null, cents: p.cents });
  } else {
    basis.push({ label: "Hours worked", hundredthHours: now.hundredthHours, rateText: rate === null ? null : rateText(rate), cents: null });
    problems.push(`${now.name}: the regular and overtime split no longer adds back to the pay that was posted, so only total hours are printed. Check the time card before handing this out.`);
  }
  if (splitOk && rate === null) problems.push(`${now.name}: no hourly rate was found. The state requires the rate on a pay statement, so write it in.`);
  if (now.hundredthHours === 0 && sickHours === 0) problems.push(`${now.name}: no hours are on this pay line. The state requires the hours on a pay statement.`);
  if (!period) problems.push(`${now.name}: the pay period dates were not found on the pay calendar. The state requires them on a pay statement.`);

  const sick = preview?.sickStatement ?? null;
  if (sick === null) problems.push(`${now.name}: the sick leave balance is not on this statement, because no earning rate is filled in on the Sick Leave Balances screen. The state requires it to be given to staff at least once a month.`);

  const deductions: StatementLine[] = EMPLOYEE_TAX_COLUMNS.map((c) => ({ label: c.label, cents: now.employeeTaxes[c.key], ytdCents: ytd.employeeTaxes[c.key] })).filter((l) => l.cents !== 0 || l.ytdCents !== 0);
  if (now.deductionsCents !== 0 || ytd.deductionsCents !== 0) {
    const g = a?.garnishments ?? null;
    const v = a?.voluntary ?? null;
    if (g !== null && v !== null && g + v === now.deductionsCents && g !== 0 && v !== 0) {
      deductions.push({ label: "Garnishment", cents: g, ytdCents: null }, { label: "Other deductions", cents: v, ytdCents: null });
    } else {
      const known = g !== null && v !== null && g + v === now.deductionsCents;
      deductions.push({ label: known && g !== 0 ? "Garnishment" : "Other deductions", cents: now.deductionsCents, ytdCents: known && g !== 0 ? null : ytd.deductionsCents });
    }
  }
  const taken = deductions.reduce((s, d) => s + d.cents, 0);
  if (now.grossCents - taken !== now.netCents) problems.push(`${now.name}: gross pay less the deductions does not equal the net pay. Do not hand this out; open the pay run first.`);

  return {
    name: now.name,
    payDate,
    periodText: period ? `${printDate(period.start)} to ${printDate(period.end)}` : null,
    basis,
    gross: { label: "Gross pay", cents: now.grossCents, ytdCents: ytd.grossCents },
    deductions,
    net: { label: "Net pay", cents: now.netCents, ytdCents: ytd.netCents },
    sick,
    problems,
  };
}

/* ---------------------------------------------------------- vendor checks -- */

export type CheckPayment = {
  readonly id: string;
  readonly vendorId: string | null;
  readonly vendorName: string;
  readonly invoiceNo: string;
  readonly amountCents: number;
  readonly reference: string | null;
  readonly note: string | null;
  /** The day it was recorded, Pacific. */
  readonly day: string;
};
export type VendorCheck = { readonly key: string; readonly checkNo: string; readonly payee: string; readonly vendorId: string | null; readonly day: string; readonly totalCents: number; readonly items: CheckPayment[]; readonly problem: string | null };

/** One check per vendor and check number: a check that paid three invoices prints once, with all three on the stub. */
export function groupVendorChecks(payments: readonly CheckPayment[]): VendorCheck[] {
  const groups = new Map<string, CheckPayment[]>();
  for (const p of payments) {
    const no = (p.reference ?? "").trim().replace(/^#/, "");
    const key = no ? `${p.vendorId ?? p.vendorName.toLowerCase()}|${no}` : `one|${p.id}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const owners = new Map<string, Set<string>>();
  for (const [key, items] of groups) {
    const no = (items[0].reference ?? "").trim().replace(/^#/, "");
    if (no) owners.set(no, (owners.get(no) ?? new Set()).add(key));
  }
  return [...groups.entries()]
    .map(([key, items]) => {
      const no = (items[0].reference ?? "").trim().replace(/^#/, "");
      const totalCents = items.reduce((s, i) => s + i.amountCents, 0);
      const shared = (owners.get(no)?.size ?? 0) > 1;
      const problem = parseCheckNo(no) === null
        ? "This payment has no plain check number, so it cannot be printed."
        : shared
          ? `Check ${no} is also recorded for another vendor. One of them is a typing slip.`
          : totalCents <= 0 || totalCents > MAX_CHECK_CENTS
            ? "The amount cannot go on a check."
            : null;
      return { key, checkNo: no, payee: items[0].vendorName, vendorId: items[0].vendorId, day: items.map((i) => i.day).sort()[0], totalCents, items: [...items].sort((a, b) => a.invoiceNo.localeCompare(b.invoiceNo)), problem };
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.payee.localeCompare(b.payee) || a.key.localeCompare(b.key));
}

/** The most invoices a stub can list. Past it the rest are added up on one line, and the total still matches. */
export const STUB_LINES = 12;
export function stubLines(items: readonly CheckPayment[]): { readonly label: string; readonly cents: number }[] {
  const line = (i: CheckPayment) => ({ label: `Invoice ${i.invoiceNo}${i.note ? ` (${i.note.slice(0, 40)})` : ""}`, cents: i.amountCents });
  if (items.length <= STUB_LINES) return items.map(line);
  const rest = items.slice(STUB_LINES - 1);
  return [...items.slice(0, STUB_LINES - 1).map(line), { label: `${rest.length} more invoices`, cents: rest.reduce((s, i) => s + i.amountCents, 0) }];
}

/* ------------------------------------------------------------- self-test --- */

export function __runCheckPrintTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed++;
    else {
      failed++;
      console.error(`check-print-core FAILED: ${name}`);
    }
  };
  const throws = (f: () => unknown) => {
    try {
      f();
      return false;
    } catch {
      return true;
    }
  };
  ok("words", amountInWords(123_456) === "One thousand two hundred thirty-four and 56/100");
  ok("words: cents only", amountInWords(5) === "Zero and 05/100");
  ok("words: round and teens", amountInWords(1_000_000) === "Ten thousand and 00/100" && amountInWords(11_900) === "One hundred nineteen and 00/100");
  ok("words: largest", amountInWords(MAX_CHECK_CENTS) === "Nine hundred ninety-nine thousand nine hundred ninety-nine and 99/100");
  ok("words: refuses zero, negative, fractions, too much", [0, -1, 1.5, MAX_CHECK_CENTS + 1, NaN].every((n) => throws(() => amountInWords(n))));
  ok("amount box", amountBox(123_456) === "**1,234.56" && amountBox(7) === "**0.07");
  ok("check numbers", parseCheckNo(" #1051 ") === 1051 && parseCheckNo("wire 5") === null && parseCheckNo("0") === null && parseCheckNo("") === null);
  ok("nudge is held to half an inch", parseNudge("900") === 50 && parseNudge("-12") === -12 && parseNudge("x") === 0);
  const printed = readPrinted([
    { created_at: "2027-01-08T20:00:00Z", after_json: { checks: [{ lineId: "l1", checkNo: "1060" }] } },
    { created_at: "2027-01-08T18:00:00Z", after_json: { checks: [{ lineId: "l1", checkNo: "1051" }, { lineId: "l2", checkNo: "bad" }] } },
    { created_at: "2027-01-08T19:00:00Z", after_json: null },
  ]);
  ok("the newest number wins and junk is skipped", printed.get("l1")?.checkNo === "1060" && printed.size === 1);

  const pl = (id: string, netCents: number, lineHasBank: boolean, savedBank: boolean): PayLineFact => ({ id, employeeId: id, name: id, netCents, lineHasBank, savedBank });
  const people = [pl("dd", 100, true, true), pl("saved", 100, false, true), pl("paper", 100, false, false), pl("zero", 0, false, false)];
  const draft = splitPayLines(people, true);
  ok("before the file: saved direct deposit is not a check", draft.checks.map((c) => c.id).join() === "paper" && draft.deposit.length === 2 && draft.nothing.length === 1);
  ok("after the file: anyone left out of it gets a check", splitPayLines(people, false).checks.map((c) => c.id).join() === "paper,saved");

  const taxes = { federal_income_tax_cents: 5000, oasdi_employee_cents: 6200, medicare_employee_cents: 1450, addl_medicare_employee_cents: 0, wa_pfml_employee_cents: 800, wa_cares_employee_cents: 580, wa_lni_employee_cents: 400 };
  const person = (k: number): PersonRow => ({
    key: "e1", name: "Pat Doe", paychecks: k, hundredthHours: 5000 * k, grossCents: 100_000 * k,
    employeeTaxes: Object.fromEntries(Object.entries(taxes).map(([c, v]) => [c, v * k])) as PersonRow["employeeTaxes"],
    employeeTaxCents: 14_430 * k, deductionsCents: 2_000 * k, netCents: 83_570 * k,
    employerTaxes: {} as PersonRow["employerTaxes"], employerTaxCents: 0, employerCostCents: 0,
  });
  const amounts = { regularHours: 4000, overtimeHours: 1000, regularPay: 72_727, overtimePay: 27_273, garnishments: 0, voluntary: 2000 } as unknown as PreviewRow["amounts"];
  const period = { start: "2026-12-20", end: "2027-01-02" };
  const pv = { hourlyRateMilliCents: 1_818_000, sickHundredthHours: 0, sickPayCents: 0, sickStatement: { earnedMinutes: 75, usedMinutes: 0, availableMinutes: 75 } };
  const s = buildStatement({ now: person(1), ytd: person(3), preview: { amounts, ...pv }, payDate: "2027-01-08", period });
  ok("statement: hours, rate and pay split", s.basis.length === 2 && s.basis[0].rateText === "$18.18" && s.basis[1].rateText === "$27.27" && s.basis[0].cents! + s.basis[1].cents! === 100_000);
  ok("statement: deductions take gross to net", s.gross.cents - s.deductions.reduce((t, d) => t + d.cents, 0) === s.net.cents && s.problems.length === 0);
  ok("statement: year to date, and zero lines left off", s.net.ytdCents === 250_710 && !s.deductions.some((d) => d.label === "Additional Medicare"));
  ok("statement: pay period printed", s.periodText === "12/20/2026 to 01/02/2027");
  const off = buildStatement({ now: person(1), ytd: person(1), preview: { amounts: { ...amounts, regularPay: 1 }, ...pv }, payDate: "2027-01-08", period: null });
  ok("statement: a split that does not add back is not printed, and says so", off.basis.length === 1 && off.basis[0].cents === null && off.problems.length === 2);
  ok("statement: net that does not follow is called out", buildStatement({ now: { ...person(1), netCents: 1 }, ytd: person(1), preview: { amounts, ...pv }, payDate: "2027-01-08", period }).problems.some((p) => p.includes("Do not hand this out")));
  // 8 of the 40 regular hours become sick hours at the same rate.
  const ill = buildStatement({ now: { ...person(1), hundredthHours: 4200 }, ytd: person(3), preview: { ...pv, amounts: { ...amounts, regularHours: 3200, regularPay: 58_183 }, sickHundredthHours: 800, sickPayCents: 14_544, sickRateMilliCents: 1_818_000 }, payDate: "2027-01-08", period });
  ok("statement: paid sick leave has its own line and adds back", ill.basis.length === 3 && ill.basis[2].label === "Paid sick leave" && ill.basis.reduce((t, b) => t + (b.cents ?? 0), 0) === 100_000 && ill.problems.length === 0);
  ok("statement: no sick balance is called out", s.sick?.availableMinutes === 75 && buildStatement({ now: person(1), ytd: person(3), preview: { amounts, ...pv, sickStatement: null }, payDate: "2027-01-08", period }).problems.length === 1);
  ok("rates keep a real third decimal", rateText(1_850_000) === "$18.50" && rateText(1_850_500) === "$18.505");

  const pay = (id: string, vendorId: string, reference: string | null, amountCents: number): CheckPayment => ({ id, vendorId, vendorName: `V${vendorId}`, invoiceNo: id, amountCents, reference, note: null, day: "2027-01-05" });
  const g = groupVendorChecks([pay("a", "1", "1051", 100), pay("b", "1", "#1051", 250), pay("c", "2", "1052", 5), pay("d", "3", null, 5)]);
  ok("one check for two invoices", g.length === 3 && g.find((x) => x.checkNo === "1051")?.totalCents === 350);
  ok("no number means no check", g.find((x) => x.vendorId === "3")?.problem !== null);
  ok("one number for two vendors is stopped", groupVendorChecks([pay("a", "1", "9", 1), pay("b", "2", "9", 1)]).every((x) => x.problem !== null));
  const many = Array.from({ length: 20 }, (_, i) => pay(`i${i}`, "1", "7", 10));
  ok("a long stub still adds up", stubLines(many).length === STUB_LINES && stubLines(many).reduce((t, l) => t + l.cents, 0) === 200);
  return { passed, failed };
}
