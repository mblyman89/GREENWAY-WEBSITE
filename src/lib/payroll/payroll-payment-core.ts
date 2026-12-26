/**
 * src/lib/payroll/payroll-payment-core.ts   (BA-14)
 *
 * PAYING WHAT A PAY RUN LEFT OWING. A posted pay run says who is owed: staff
 * (31000), tax held from staff (31100), the shop's own payroll tax (31200) and
 * child support (31300). This decides what is owed to whom and by when, and turns
 * one bank line into the entry that pays it off. Pure: no reads, no writes.
 *
 * Michael, verbatim: "If a task is lingering, help me fix it. Tell me where I
 * need to go, what I need to do and why."
 *
 * THE LEDGER IS THE ONLY RECORD. There is no payments table. Each payment is one
 * bank entry whose reference says what it paid:
 *     payroll-payment:<kind>:<payday or quarter>:<bank line id>
 */
import {
  ACCRUED_PAYROLL_ACCOUNT,
  EMPLOYER_TAX_EXPENSE_ACCOUNT,
  EMPLOYER_TAX_PAYABLE_ACCOUNT,
  GARNISHMENT_ACCOUNT,
  WITHHELD_TAX_ACCOUNT,
} from "@/lib/accounting/payroll-cogs-core";
import { OWNER_DRAW_ACCOUNT } from "@/lib/accounting/card-payment-core";
import { normalizeMerchant } from "@/lib/accounting/expense-classification-core";
import { addCalendarDays } from "@/lib/payments/ach-authorization-core";
import { FUTA_NET_RATE_MILLI_PCT, form940DepositSchedule } from "@/lib/payroll/form-940-core";
import { form941DueDates } from "@/lib/payroll/form-941-core";
import {
  addBusinessDays,
  depositDueDate,
  formatCents,
  formatQuarter,
  holidaySet,
  quarterDateRange,
  tripsNextDayRule,
  type QuarterRef,
} from "@/lib/payroll/payroll-deposit-schedule-core";
import { daysBetween, quarterOf } from "@/lib/payroll/pay-schedule-core";
import { applyMilliPct } from "@/lib/payroll/payroll-withholding-core";
import { PAYMENT_KINDS, buildPaymentRef, parsePaymentRef, paymentKindFromBankText, type PaymentKind } from "@/lib/payroll/payroll-payee-core";
import { waQuarterDueDate } from "@/lib/payroll/wa-quarterly-core";

export const PENALTY_ACCOUNT = "75050";

/** A return adds up a quarter at once and a pay run adds up each person, so they can differ by pennies. */
export const ROUNDING_CENTS = 200;

/** Sage ran payroll up to 12/31/2026. Its last taxes are paid in January and February. */
export const PAYROLL_STARTS = "2027-01-01";
export const SAGE_TARGET = "sage2026";
const SAGE_ENDS = "2027-02-28";
/** The bank can take the money for direct deposit a few days before the payday. */
const FUNDING_DAYS_EARLY = 5;
/** Paper checks clear when people cash them, so a payday is not behind until this long after. */
const CHECKS_CLEAR_DAYS = 14;

type KindSpec = {
  readonly label: string;
  readonly payTo: string;
  /** What to do outside this system, in one sentence. */
  readonly how: string;
  /** What happens if it is left. */
  readonly why: string;
  /** Where Sage's 12/31 balance for this sits in the opening balances. */
  readonly sageAccount: string;
  /** True for a tax: pennies of rounding and penalties can happen. */
  readonly tax: boolean;
};

export const KIND_SPEC: Readonly<Record<PaymentKind, KindSpec>> = {
  net_pay: { label: "Paychecks", payTo: "Your staff", how: "Send the ACH file or hand out the checks.", why: "The books keep saying you owe your staff until the bank line is recorded.", sageAccount: ACCRUED_PAYROLL_ACCOUNT, tax: false },
  federal_941: { label: "Federal payroll tax (941 deposit)", payTo: "IRS", how: "Pay it at eftps.gov as Form 941, for the quarter shown.", why: "The IRS adds 2% after one day, 5% after five days and 10% after fifteen (IRC 6656). Part of this is money held from your staff.", sageAccount: WITHHELD_TAX_ACCOUNT, tax: true },
  futa: { label: "Federal unemployment (940 deposit)", payTo: "IRS", how: "Pay it at eftps.gov as Form 940, for the year shown.", why: "The IRS adds 2% to 10% to a late deposit (IRC 6656).", sageAccount: EMPLOYER_TAX_PAYABLE_ACCOUNT, tax: true },
  wa_esd: { label: "State unemployment (ESD)", payTo: "ESD", how: "File the quarter in EAMS, then pay the amount due there.", why: "ESD adds penalties and interest, and paying late also costs you part of the federal unemployment credit.", sageAccount: EMPLOYER_TAX_PAYABLE_ACCOUNT, tax: true },
  wa_pfml_cares: { label: "Paid Leave and WA Cares", payTo: "ESD Paid Leave", how: "File the quarter in your Paid Leave account, then pay. Two bank lines are fine: record each one.", why: "Most of this was held from your staff, and the state adds interest when it is late.", sageAccount: WITHHELD_TAX_ACCOUNT, tax: true },
  wa_lni: { label: "Workers' compensation (L&I)", payTo: "L&I", how: "File the quarter at My L&I, then pay the amount due there.", why: "L&I adds penalties and interest when it is late.", sageAccount: EMPLOYER_TAX_PAYABLE_ACCOUNT, tax: true },
  child_support: { label: "Child support and garnishments", payTo: "DSHS or the court", how: "Send what was held from the paycheck to the address on the order.", why: "A family is waiting for it, and an employer can be made to pay what was held and not sent on.", sageAccount: GARNISHMENT_ACCOUNT, tax: false },
  owner_tax: { label: "Your own income tax (not payroll)", payTo: "IRS", how: "Nothing to do for payroll. It is recorded as money you took out.", why: "", sageAccount: OWNER_DRAW_ACCOUNT, tax: false },
};

/* ------------------------------------------------------------ what is owed --- */

/** One posted pay run, in cents. */
export type PostedRun = {
  readonly payDate: string;
  /** Each person's net pay, so a check can be recognised by its amount. */
  readonly netPays: readonly number[];
  /** The direct deposit file's total: the people with bank details on the run. */
  readonly achCents: number;
  readonly federalWithheldCents: number;
  readonly federalEmployerCents: number;
  readonly futaCents: number;
  /** Wages under the $7,000 ceiling, which is what the 940 taxes. */
  readonly futaWagesCents: number;
  readonly esdCents: number;
  readonly pfmlCaresWithheldCents: number;
  readonly pfmlEmployerCents: number;
  readonly lniWithheldCents: number;
  readonly lniEmployerCents: number;
  readonly garnishedCents: number;
};

export type RecordedPayment = {
  readonly kind: PaymentKind;
  readonly target: string;
  readonly transactionId: string;
  readonly date: string;
  readonly status: string;
  readonly memo: string;
  /** What reached the payee for tax or pay: the bank amount less any penalty. */
  readonly towardCents: number;
  readonly penaltyCents: number;
  /** Debits to each payable account. */
  readonly byAccount: Readonly<Record<string, number>>;
};

export type Part = { readonly account: string; readonly cents: number };
export type ObligationStatus = "paid" | "late" | "due" | "building";

export type Obligation = {
  readonly id: string;
  readonly kind: PaymentKind;
  /** A payday (2027-01-08) or a quarter (2027Q1). */
  readonly target: string;
  readonly forWhat: string;
  readonly dueDate: string;
  readonly owedCents: number;
  readonly remainingCents: number;
  readonly remaining: readonly Part[];
  readonly paidOn: string | null;
  readonly paidLate: boolean;
  readonly status: ObligationStatus;
  /** False while more paydays can still be added to the quarter. */
  readonly settled: boolean;
  readonly note: string | null;
};

const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);

export function quarterOfDate(iso: string): QuarterRef {
  return { year: Number(iso.slice(0, 4)), quarter: quarterOf(iso) };
}
const quarterKey = (q: QuarterRef) => `${q.year}Q${q.quarter}`;

/** The set for a year already covers the years on each side of it. */
const holidaysAround = (iso: string): ReadonlySet<string> => holidaySet(Number(iso.slice(0, 4)));

/** Greenway deposits on the semiweekly schedule. $100,000 in one day moves it to the next business day. */
export function federalDepositDue(payDate: string, liabilityCents: number): string {
  const holidays = holidaysAround(payDate);
  if (tripsNextDayRule(liabilityCents)) return addBusinessDays(payDate, 1, holidays);
  const due = depositDueDate(payDate, "semiweekly", holidays);
  if (!due.ok) throw new Error(due.explanation);
  return due.dueDate;
}

function obligation(
  o: { kind: PaymentKind; target: string; forWhat: string; dueDate: string; parts: readonly Part[]; settled: boolean; note?: string | null },
  payments: readonly RecordedPayment[],
  today: string,
): Obligation {
  const mine = payments.filter((p) => p.kind === o.kind && p.target === o.target);
  const remaining = o.parts
    .map((p) => ({ account: p.account, cents: p.cents - sum(mine.map((m) => m.byAccount[p.account] ?? 0)) }))
    .filter((p) => p.cents > 0);
  const remainingCents = sum(remaining.map((p) => p.cents));
  const behindAfter = o.kind === "net_pay" ? addCalendarDays(o.dueDate, CHECKS_CLEAR_DAYS) : o.dueDate;
  const paidOn = mine.length > 0 ? mine.map((m) => m.date).sort().at(-1)! : null;
  return {
    id: `${o.kind}:${o.target}`,
    kind: o.kind,
    target: o.target,
    forWhat: o.forWhat,
    dueDate: o.dueDate,
    owedCents: sum(o.parts.map((p) => p.cents)),
    remainingCents,
    remaining,
    paidOn,
    paidLate: paidOn !== null && paidOn > behindAfter,
    status: remainingCents === 0 ? "paid" : today > behindAfter ? "late" : o.settled ? "due" : "building",
    settled: o.settled,
    note: o.note ?? null,
  };
}

/** Everything the posted pay runs left owing, soonest due first. */
export function buildObligations(runs: readonly PostedRun[], payments: readonly RecordedPayment[], today: string): Obligation[] {
  const out: Obligation[] = [];
  const add = (o: Parameters<typeof obligation>[0]) => {
    if (sum(o.parts.map((p) => p.cents)) > 0) out.push(obligation(o, payments, today));
  };
  const byDate = new Map<string, PostedRun[]>();
  for (const r of runs) byDate.set(r.payDate, [...(byDate.get(r.payDate) ?? []), r]);
  const total = (rs: readonly PostedRun[], f: (r: PostedRun) => number) => sum(rs.map(f));

  for (const [payDate, rs] of byDate) {
    const base = { target: payDate, forWhat: `payday ${payDate}`, settled: true };
    add({ ...base, kind: "net_pay", dueDate: payDate, parts: [{ account: ACCRUED_PAYROLL_ACCOUNT, cents: total(rs, (r) => sum(r.netPays)) }] });
    const withheld = total(rs, (r) => r.federalWithheldCents);
    const employer = total(rs, (r) => r.federalEmployerCents);
    add({
      ...base,
      kind: "federal_941",
      dueDate: federalDepositDue(payDate, withheld + employer),
      parts: [{ account: WITHHELD_TAX_ACCOUNT, cents: withheld }, { account: EMPLOYER_TAX_PAYABLE_ACCOUNT, cents: employer }],
    });
    // RCW 26.18.110(2): within five working days of each regular pay interval.
    add({
      ...base,
      kind: "child_support",
      dueDate: addBusinessDays(payDate, 5, holidaysAround(payDate)),
      parts: [{ account: GARNISHMENT_ACCOUNT, cents: total(rs, (r) => r.garnishedCents) }],
    });
  }

  const byQuarter = new Map<string, { q: QuarterRef; rs: PostedRun[] }>();
  for (const r of runs) {
    const q = quarterOfDate(r.payDate);
    const e = byQuarter.get(quarterKey(q)) ?? { q, rs: [] };
    e.rs.push(r);
    byQuarter.set(quarterKey(q), e);
  }
  for (const { q, rs } of byQuarter.values()) {
    const base = { target: quarterKey(q), forWhat: formatQuarter(q), settled: today > quarterDateRange(q).end, dueDate: waQuarterDueDate(q).dueDate };
    add({ ...base, kind: "wa_esd", parts: [{ account: EMPLOYER_TAX_PAYABLE_ACCOUNT, cents: total(rs, (r) => r.esdCents) }] });
    add({
      ...base,
      kind: "wa_pfml_cares",
      parts: [
        { account: WITHHELD_TAX_ACCOUNT, cents: total(rs, (r) => r.pfmlCaresWithheldCents) },
        { account: EMPLOYER_TAX_PAYABLE_ACCOUNT, cents: total(rs, (r) => r.pfmlEmployerCents) },
      ],
    });
    add({
      ...base,
      kind: "wa_lni",
      parts: [
        { account: WITHHELD_TAX_ACCOUNT, cents: total(rs, (r) => r.lniWithheldCents) },
        { account: EMPLOYER_TAX_PAYABLE_ACCOUNT, cents: total(rs, (r) => r.lniEmployerCents) },
      ],
    });
  }

  // FUTA: $500 or less rolls into the next quarter, and whatever is left goes with the January return.
  for (const year of new Set(runs.map((r) => Number(r.payDate.slice(0, 4))))) {
    const futa = futaByQuarter(runs, year);
    const plan = form940DepositSchedule(futa);
    for (const x of plan.quarters) {
      const q: QuarterRef = { year, quarter: x.quarter };
      const withReturn = x.quarter === 4 && !x.depositRequired;
      add({
        kind: "futa",
        target: quarterKey(q),
        forWhat: withReturn ? `${year}, with the Form 940 return` : formatQuarter(q),
        dueDate: form941DueDates(q).ordinary,
        parts: [{ account: EMPLOYER_TAX_PAYABLE_ACCOUNT, cents: withReturn ? x.cumulativeCents : x.depositAmountCents }],
        settled: today > quarterDateRange(q).end,
        note: withReturn ? "Under $500 in total, so it can wait and be paid with the return in January." : null,
      });
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || PAYMENT_KINDS.indexOf(a.kind) - PAYMENT_KINDS.indexOf(b.kind));
}

export function futaByQuarter(runs: readonly Pick<PostedRun, "payDate" | "futaCents">[], year: number) {
  const of = (n: number) => sum(runs.filter((r) => { const q = quarterOfDate(r.payDate); return q.year === year && q.quarter === n; }).map((r) => r.futaCents));
  return { q1Cents: of(1), q2Cents: of(2), q3Cents: of(3), q4Cents: of(4) };
}

/**
 * Form 940 Part 5. Worked from the year's running wages, the way line 8 is, so the
 * four quarters add up to line 12 exactly. Adding each paycheck's rounded tax would
 * leave the return a few cents off, and it refuses when it is one cent off.
 */
export function form940Quarters(runs: readonly Pick<PostedRun, "payDate" | "futaWagesCents">[], year: number) {
  const taxThrough = (n: number) =>
    applyMilliPct(sum(runs.filter((r) => { const q = quarterOfDate(r.payDate); return q.year === year && q.quarter <= n; }).map((r) => r.futaWagesCents)), FUTA_NET_RATE_MILLI_PCT);
  return { q1Cents: taxThrough(1), q2Cents: taxThrough(2) - taxThrough(1), q3Cents: taxThrough(3) - taxThrough(2), q4Cents: taxThrough(4) - taxThrough(3) };
}

/** What still needs doing, as one figure each. */
export function openObligations(all: readonly Obligation[]) {
  return { late: all.filter((o) => o.status === "late"), due: all.filter((o) => o.status === "due"), building: all.filter((o) => o.status === "building") };
}

/* ---------------------------------------------------------- matching a line --- */

export type BankLine = { readonly transactionId: string; readonly date: string; readonly amountCents: number; readonly name: string | null; readonly merchantName: string | null };

/** "CHECK 7148", and not a business whose name starts with the word. */
export const isPaperCheck = (line: BankLine): boolean => /^CHECK( \d+)?$/.test(normalizeMerchant(line.name));

export type Suggestion = { readonly obligationId: string | null; readonly why: string };

/**
 * What this bank line most likely paid. Null means it does not look like payroll.
 * Only ever a suggestion: the bank does not say which IRS payment it was.
 */
export function suggestObligation(line: BankLine, open: readonly Obligation[], runs: readonly PostedRun[]): Suggestion | null {
  const kind = paymentKindFromBankText(line.name, line.merchantName);
  if (kind !== null) {
    const kinds: readonly PaymentKind[] = kind === "federal_941" ? ["federal_941", "futa"] : [kind];
    // Nobody pays a payday's tax before the payday.
    const mine = open.filter((o) => kinds.includes(o.kind) && startOf(o) <= line.date);
    const exact = mine.find((o) => o.remainingCents === line.amountCents);
    if (exact) return { obligationId: exact.id, why: "The amount matches exactly." };
    const near = mine.find((o) => KIND_SPEC[o.kind].tax && Math.abs(o.remainingCents - line.amountCents) <= ROUNDING_CENTS);
    if (near) return { obligationId: near.id, why: "The amount matches to within rounding." };
    return { obligationId: null, why: mine.length > 0 ? "The amount does not match anything owed, so please choose." : "Nothing is owed here for this yet." };
  }
  // Paychecks: the ACH total, or one person's check.
  const paid = open.filter((o) => o.kind === "net_pay" && startOf(o) <= line.date && daysBetween(o.target, line.date) <= 45);
  const whole = paid.find((o) => o.remainingCents === line.amountCents);
  if (whole) return { obligationId: whole.id, why: "The amount matches the whole payday." };
  const file = paid.find((o) => o.remainingCents >= line.amountCents && runs.some((r) => r.payDate === o.target && r.achCents === line.amountCents));
  if (file) return { obligationId: file.id, why: "The amount matches the direct deposit file. The rest of that payday is paper checks." };
  if (isPaperCheck(line)) {
    const one = paid.find((o) => o.remainingCents >= line.amountCents && runs.some((r) => r.payDate === o.target && r.netPays.includes(line.amountCents)));
    if (one) return { obligationId: one.id, why: "The amount matches one person's paycheck." };
  }
  return null;
}

/** The earliest a payment for this could leave the bank. */
function startOf(o: Obligation): string {
  if (o.kind === "net_pay") return addCalendarDays(o.target, -FUNDING_DAYS_EARLY);
  if (!/Q\d$/.test(o.target)) return o.target;
  return quarterDateRange({ year: Number(o.target.slice(0, 4)), quarter: Number(o.target.slice(5)) as QuarterRef["quarter"] }).start;
}

export type PaymentChoice = { readonly id: string; readonly label: string };
type Chosen = Obligation | "owner_tax" | { readonly sage: PaymentKind };

/**
 * Everything this line could be recorded as. The screen offers this list and the
 * server refuses anything outside it, so a payment to L&I cannot be filed as ESD.
 */
export function choicesFor(line: BankLine, open: readonly Obligation[]): PaymentChoice[] {
  const kind = paymentKindFromBankText(line.name, line.merchantName);
  const fits = (k: PaymentKind) => kind === null || k === kind || (kind === "federal_941" && k === "futa");
  const out: PaymentChoice[] = open
    .filter((o) => fits(o.kind) && startOf(o) <= line.date)
    .map((o) => ({ id: o.id, label: `${KIND_SPEC[o.kind].label}, ${o.forWhat}: ${formatCents(o.remainingCents)} owed` }));
  if (line.date <= SAGE_ENDS) {
    for (const k of PAYMENT_KINDS) {
      if (k !== "owner_tax" && fits(k)) out.push({ id: `${k}:${SAGE_TARGET}`, label: `${KIND_SPEC[k].label}, for 2026 pay that Sage ran` });
    }
  }
  if (kind === "federal_941") out.push({ id: "owner_tax", label: KIND_SPEC.owner_tax.label });
  return out;
}

/** The picked choice, or null when it is not one this line can be. */
export function resolveChoice(id: string, line: BankLine, open: readonly Obligation[]): Chosen | null {
  if (!choicesFor(line, open).some((c) => c.id === id)) return null;
  if (id === "owner_tax") return id;
  const [kind, target] = id.split(":");
  if (target === SAGE_TARGET) return { sage: kind as PaymentKind };
  return open.find((o) => o.id === id) ?? null;
}

/* ------------------------------------------------------------- the entry --- */

export type PaymentLine = { readonly accountCode: string; readonly amountCents: number; readonly costClass: string; readonly description: string };
export type PaymentPlan =
  | { readonly ok: true; readonly sourceRef: string; readonly memo: string; readonly lines: readonly PaymentLine[]; readonly says: string }
  | { readonly ok: false; readonly message: string; /** Ticking "the extra is a penalty" would settle it. */ readonly penaltyWouldFix: boolean };

/** Letters, digits, spaces and dashes only: it goes into the memo. */
export function cleanConfirmation(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[^A-Za-z0-9 -]/g, "").trim().slice(0, 40);
}

const no = (message: string, penaltyWouldFix = false): PaymentPlan => ({ ok: false, message, penaltyWouldFix });

export function planPayment(args: {
  readonly line: BankLine;
  readonly obligation: Chosen;
  readonly cashAccount: string;
  readonly confirmation?: string | null;
  readonly extraIsPenalty?: boolean;
}): PaymentPlan {
  const { line, cashAccount } = args;
  const amount = line.amountCents;
  if (!Number.isInteger(amount) || amount <= 0) return no("That line is not money leaving the bank.");
  const conf = cleanConfirmation(args.confirmation);
  const tail = conf ? `. Confirmation ${conf}` : "";
  const bank: PaymentLine = { accountCode: cashAccount, amountCents: -amount, costClass: "none", description: line.name?.trim() || "Bank payment" };

  if (args.obligation === "owner_tax") {
    if (paymentKindFromBankText(line.name, line.merchantName) !== "federal_941") return no("Only a payment to the IRS can be recorded as your own income tax.");
    return {
      ok: true,
      sourceRef: buildPaymentRef("owner_tax", line.date, line.transactionId),
      memo: `Owner's income tax paid from the store account ${line.date}${tail}`,
      lines: [{ accountCode: OWNER_DRAW_ACCOUNT, amountCents: amount, costClass: "none", description: "Owner's own income tax, not a payroll tax" }, bank],
      says: `${formatCents(amount)} is recorded as money you took out. It does not count toward the 941.`,
    };
  }

  if ("sage" in args.obligation) {
    const kind = args.obligation.sage;
    const spec = KIND_SPEC[kind];
    return {
      ok: true,
      sourceRef: buildPaymentRef(kind, SAGE_TARGET, line.transactionId),
      memo: `${spec.label} paid for 2026 pay run in Sage${tail}`,
      lines: [{ accountCode: spec.sageAccount, amountCents: amount, costClass: "none", description: `${spec.label}, 2026 pay run in Sage` }, bank],
      says: `Brings down what Sage still owed on 12/31, in account ${spec.sageAccount}. It does not count toward a 2027 return.`,
    };
  }

  const o = args.obligation;
  const spec = KIND_SPEC[o.kind];
  if (o.remainingCents <= 0) return no(`${spec.label} for ${o.forWhat} is already paid in full.`);
  if (startOf(o) > line.date) return no(`That payment left the bank before ${startOf(o)}, so it cannot be for ${o.forWhat}.`);
  const extra = amount - o.remainingCents;
  const rounding = spec.tax && extra !== 0 && Math.abs(extra) <= ROUNDING_CENTS && (extra > 0 || o.settled) ? extra : 0;
  if (extra > 0 && rounding === 0) {
    if (!spec.tax) return no(`That is ${formatCents(extra)} more than the ${formatCents(o.remainingCents)} still owed for ${o.forWhat}. Check you picked the right one.`);
    if (args.extraIsPenalty !== true) {
      return no(
        `That is ${formatCents(extra)} more than the ${formatCents(o.remainingCents)} still owed for ${o.forWhat}. If it is a different payday or quarter, pick that instead. If the extra is a penalty or interest, tick the box.`,
        true,
      );
    }
  }

  const lines: PaymentLine[] = [];
  let left = amount - Math.max(0, extra);
  // A tiny shortfall on a finished quarter clears the whole balance; the pennies come off the tax expense.
  if (rounding < 0) left = o.remainingCents;
  // Money held from staff is settled before the shop's own share.
  for (const p of o.remaining) {
    const cents = Math.min(p.cents, left);
    if (cents > 0) lines.push({ accountCode: p.account, amountCents: cents, costClass: "none", description: `${spec.label}, ${o.forWhat}` });
    left -= cents;
  }
  if (rounding !== 0) {
    lines.push({ accountCode: EMPLOYER_TAX_EXPENSE_ACCOUNT, amountCents: rounding, costClass: "nondeductible_280e", description: `Rounding on the return, ${o.forWhat}` });
  } else if (extra > 0) {
    lines.push({ accountCode: PENALTY_ACCOUNT, amountCents: extra, costClass: "nondeductible_280e", description: `Penalty or interest, ${spec.payTo}, ${o.forWhat}` });
  }
  lines.push(bank);
  const after = Math.max(0, o.remainingCents - amount);
  return {
    ok: true,
    sourceRef: buildPaymentRef(o.kind, o.target, line.transactionId),
    memo: `${spec.label} paid for ${o.forWhat}${tail}`,
    lines,
    says:
      extra > 0 && rounding === 0
        ? `Pays off ${o.forWhat} in full, and records ${formatCents(extra)} as a penalty.`
        : after === 0 || rounding !== 0
          ? `Pays off ${o.forWhat} in full.`
          : `Leaves ${formatCents(after)} still to pay for ${o.forWhat}.`,
  };
}

/* ------------------------------------------------------- figures for the forms --- */

/** Tax deposits recorded for paydays (or quarters) in a range. Null = none recorded, which is not the same as zero. */
export function depositsFor(payments: readonly RecordedPayment[], kind: "federal_941" | "futa", inRange: (target: string) => boolean): number | null {
  const mine = payments.filter((p) => p.kind === kind && inRange(p.target));
  return mine.length === 0 ? null : sum(mine.map((p) => p.towardCents));
}

/** GW-152: each quarter's ESD tax and what paid it. Penalties and rounding are not tax, so only the payable account counts. */
export function esdQuarters(obligations: readonly Obligation[], payments: readonly RecordedPayment[], year: number) {
  return obligations
    .filter((o) => o.kind === "wa_esd" && o.target.startsWith(`${year}Q`))
    .map((o) => ({
      owedCents: o.owedCents,
      payments: payments.filter((p) => p.kind === "wa_esd" && p.target === o.target).map((p) => ({ date: p.date, cents: p.byAccount[EMPLOYER_TAX_PAYABLE_ACCOUNT] ?? 0 })),
    }));
}

/* ------------------------------------------------------------- self-tests --- */

export function __runPayrollPaymentCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  const ok = (label: string, cond: boolean) => {
    if (!cond) throw new Error(`payroll-payment-core: ${label}`);
    passed += 1;
  };
  const run = (payDate: string, o: Partial<PostedRun> = {}): PostedRun => ({
    payDate, netPays: [100_000, 80_000], achCents: 100_000, federalWithheldCents: 30_000, federalEmployerCents: 15_000, futaCents: 1_200, futaWagesCents: 200_000, esdCents: 800,
    pfmlCaresWithheldCents: 2_000, pfmlEmployerCents: 0, lniWithheldCents: 1_300, lniEmployerCents: 3_100, garnishedCents: 15_212, ...o,
  });
  const runs = [run("2027-01-08"), run("2027-01-22")];
  const obs = buildObligations(runs, [], "2027-01-12");
  const get = (id: string, from = obs) => from.find((o) => o.id === id)!;
  const line = (amountCents: number, name: string, date = "2027-01-13"): BankLine => ({ transactionId: "tx1", date, amountCents, name, merchantName: null });
  const bal = (p: PaymentPlan) => p.ok && sum(p.lines.map((l) => l.amountCents)) === 0;

  ok("ref round trip", parsePaymentRef(buildPaymentRef("wa_esd", "2027Q1", "aB9"))?.transactionId === "aB9");
  ok("other refs are not ours", parsePaymentRef("card-payment:x") === null && parsePaymentRef("payroll-payment:nope:a:b") === null);
  for (const [n, k] of [
    ["USATAXPYMT IRS CCD", "federal_941"], ["ESD ACH 6 STATE OF WA-ESD CCD", "wa_esd"], ["L&I ELF LABOR&INDUSTRIES CCD", "wa_lni"],
    ["PAYMENT PAID FAMILY MED CCD", "wa_pfml_cares"], ["WEB PMT WA CARES WEB", "wa_pfml_cares"], ["WA53000000 WASHINGTON-DSHS CCD", "child_support"], ["ASTOUND BROADBAND", null],
  ] as const) ok(`bank text ${n}`, paymentKindFromBankText(n, null) === k);
  ok("941 due the Wednesday after a Friday payday", get("federal_941:2027-01-08").dueDate === "2027-01-13");
  ok("Presidents' Day adds a day", federalDepositDue("2027-02-12", 45_000) === "2027-02-18");
  ok("$100,000 in a day is due the next business day", federalDepositDue("2027-02-12", 10_000_000) === "2027-02-16");
  ok("child support in five working days", get("child_support:2027-01-08").dueDate === "2027-01-15");
  ok("quarter taxes add both paydays", get("wa_lni:2027Q1").owedCents === 8_800 && get("wa_lni:2027Q1").status === "building");
  ok("small FUTA waits for the return", get("futa:2027Q4").owedCents === 2_400 && !obs.some((o) => o.id === "futa:2027Q1"));
  const bigFuta = buildObligations([run("2027-01-08", { futaCents: 30_000 }), run("2027-04-02", { futaCents: 30_000 })], [], "2027-04-05");
  ok("FUTA over $500 is deposited after the quarter that crosses it", !bigFuta.some((o) => o.id === "futa:2027Q1") && get("futa:2027Q2", bigFuta).owedCents === 60_000 && get("futa:2027Q2", bigFuta).dueDate === "2027-08-02");
  // Rounding each paycheck and rounding the year give different pennies; only the running total foots.
  const thirds = ["2027-01-08", "2027-01-22", "2027-04-02", "2027-07-09"].map((d) => run(d, { futaWagesCents: 33_325 }));
  const part5 = form940Quarters(thirds, 2027);
  ok("Part 5 adds up to line 8 exactly", part5.q1Cents + part5.q2Cents + part5.q3Cents + part5.q4Cents === applyMilliPct(4 * 33_325, FUTA_NET_RATE_MILLI_PCT) && part5.q4Cents === 0);
  ok("late once the date passes", get("federal_941:2027-01-08", buildObligations(runs, [], "2027-01-14")).status === "late");

  const dep = get("federal_941:2027-01-08");
  const full = planPayment({ line: line(45_000, "USATAXPYMT IRS CCD"), obligation: dep, cashAccount: "10200", confirmation: "2707;1234" });
  ok("full deposit splits by who owes it", full.ok && bal(full) && full.lines[0].amountCents === 30_000 && full.lines[1].amountCents === 15_000 && full.memo.endsWith("Confirmation 27071234"));
  const over = planPayment({ line: line(50_000, "USATAXPYMT IRS CCD"), obligation: dep, cashAccount: "10200" });
  ok("too much asks first", !over.ok && over.penaltyWouldFix);
  const pen = planPayment({ line: line(50_000, "USATAXPYMT IRS CCD"), obligation: dep, cashAccount: "10200", extraIsPenalty: true });
  ok("a penalty is its own line", pen.ok && bal(pen) && pen.lines.some((l) => l.accountCode === PENALTY_ACCOUNT && l.amountCents === 5_000));
  const part = planPayment({ line: line(20_000, "USATAXPYMT IRS CCD"), obligation: dep, cashAccount: "10200" });
  ok("part payment settles held money first", part.ok && bal(part) && part.lines.length === 2 && part.lines[0].accountCode === WITHHELD_TAX_ACCOUNT);
  ok("cannot pay before the payday", !planPayment({ line: line(45_000, "USATAXPYMT IRS CCD", "2027-01-07"), obligation: dep, cashAccount: "10200" }).ok);
  const esd = get("wa_esd:2027Q1", buildObligations(runs, [], "2027-04-05"));
  const short = planPayment({ line: line(1_598, "WA-ESD", "2027-04-20"), obligation: esd, cashAccount: "10200" });
  ok("pennies of rounding clear a finished quarter", short.ok && bal(short) && short.lines[0].amountCents === 1_600 && short.lines[1].amountCents === -2);
  const net = get("net_pay:2027-01-08");
  ok("a paycheck is never rounded", !planPayment({ line: line(180_001, "CHECK 7301"), obligation: net, cashAccount: "10200", extraIsPenalty: true }).ok);
  const own = planPayment({ line: line(3_500_000, "USATAXPYMT IRS WEB"), obligation: "owner_tax", cashAccount: "10200" });
  const jan = line(24_738, "ESD ACH 6 STATE OF WA-ESD CCD", "2027-01-29");
  ok("Sage's last quarter can be paid in January", choicesFor(jan, obs).some((c) => c.id === "wa_esd:sage2026") && !choicesFor({ ...jan, date: "2027-04-20" }, obs).some((c) => c.id.endsWith(SAGE_TARGET)));
  const picked = resolveChoice("wa_esd:sage2026", jan, obs);
  const sage = picked && planPayment({ line: jan, obligation: picked, cashAccount: "10200" });
  ok("and brings down the opening balance", !!sage && bal(sage) && sage.ok && sage.lines[0].accountCode === EMPLOYER_TAX_PAYABLE_ACCOUNT && parsePaymentRef(sage.sourceRef)?.target === SAGE_TARGET);
  ok("an ESD payment cannot be filed as L&I", resolveChoice("wa_lni:2027Q1", jan, obs) === null && resolveChoice("owner_tax", jan, obs) === null);
  ok("direct deposit can leave the day before payday", suggestObligation(line(180_000, "ACH BATCH", "2027-01-07"), obs, runs)?.obligationId === "net_pay:2027-01-08");
  ok("an uncashed check is not late the next day", get("net_pay:2027-01-08").status === "due" && get("net_pay:2027-01-08", buildObligations(runs, [], "2027-01-25")).status === "late");
  ok("own income tax is a draw", own.ok && bal(own) && own.lines[0].accountCode === OWNER_DRAW_ACCOUNT);
  ok("only the IRS can be own income tax", !planPayment({ line: line(500, "ASTOUND"), obligation: "owner_tax", cashAccount: "10200" }).ok);

  ok("suggests the exact amount", suggestObligation(line(45_000, "USATAXPYMT IRS CCD"), obs, runs)?.obligationId === "federal_941:2027-01-08");
  ok("does not guess a wrong amount", suggestObligation(line(35_000, "USATAXPYMT IRS CCD"), obs, runs)?.obligationId === null);
  ok("finds one person's check", suggestObligation(line(80_000, "CHECK 7301"), obs, runs)?.obligationId === "net_pay:2027-01-08");
  ok("finds the direct deposit file when someone is paid by check", suggestObligation(line(100_000, "ACH BATCH", "2027-01-08"), obs, runs)?.why.includes("direct deposit file") === true);
  ok("leaves other checks alone", suggestObligation(line(17_500, "CHECK 6674"), obs, runs) === null);

  const pay: RecordedPayment = { kind: "federal_941", target: "2027-01-08", transactionId: "t", date: "2027-01-15", status: "draft", memo: "", towardCents: 45_000, penaltyCents: 0, byAccount: { [WITHHELD_TAX_ACCOUNT]: 30_000, [EMPLOYER_TAX_PAYABLE_ACCOUNT]: 15_000 } };
  const after = get("federal_941:2027-01-08", buildObligations(runs, [pay], "2027-01-20"));
  ok("paid, and says it was late", after.status === "paid" && after.paidLate);
  ok("deposits for the 941", depositsFor([pay], "federal_941", (t) => t < "2027-04") === 45_000 && depositsFor([], "federal_941", () => true) === null);
  return { passed, failed: 0 };
}
