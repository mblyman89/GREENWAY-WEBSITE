/**
 * src/lib/payroll/form-940-store.ts   (books-47, slice D)
 *
 * WHAT THE DATABASE CAN HONESTLY SAY ABOUT FORM 940, AND WHAT IT CANNOT.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE EXISTS
 * ─────────────────────────────────────────────────────────────────────────
 *
 * `form-940-core.ts` and `form-940-authorities.ts` have been 2,037 lines of
 * engine and verbatim law since books-45, and there was no page, no nav entry
 * and no way to reach a word of it. Standing rule 50: dead code wearing a
 * green check. Michael's slice-D correction named Form 940 FIRST -- "the
 * payroll forms like 940 941 l&I esd pfml wa cares etc." -- so it needed a
 * door before it needed anything else.
 *
 * A page needs data. This is the data layer, and it is deliberately the
 * smallest one that can be written truthfully.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT COMES FROM ELSEWHERE (GW-152)
 *
 * State payments and deposits come from Payroll Payments, the state rate from the ESD
 * notice, and two typed facts from form_940_facts (0408). form-940-facts-store.ts
 * gathers them and passes them in as `known`.
 *
 * Every one of those is `null` in the engine's request type, and every one of
 * them REFUSES rather than defaulting. That design is the whole reason this
 * store can be honest: it passes the nulls straight through and lets the
 * engine produce a refusal that names the missing fact and the consequence.
 *
 * The alternative -- defaulting the experience rate to 5.4%, or the credit
 * reduction to zero, or deposits to zero -- would produce a Form 940 that
 * looks finished and is fiction. Standing rule 62d: never invent a default.
 * A zero deposit figure in particular turns a fully-deposited year into a
 * fabricated balance due, which is a number Michael might actually pay.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT IT DOES COMPUTE, AND WHY THAT PART IS SAFE
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Wages paid, per person, for the calendar year, BY PAY DATE. That is a
 * summation over rows the database really has, and it is the same convention
 * the 941 store uses, for the same reason: FUTA follows the date the money
 * moved, not the period it was earned for.
 *
 * It performs NO tax arithmetic. Not a rate, not the $7,000 cap, not a
 * rounding. The cap in particular is the engine's job -- `taxableFutaWages
 * ForEmployee` already implements it and is tested. If this file did its own
 * sums they would eventually disagree with the engine's, silently, on a form
 * that goes to the federal government.
 *
 * The filing test is likewise NOT derived. The engine's own comment records
 * that its first draft tried to recover wages by dividing quarterly FUTA by
 * 0.6% and that this was wrong twice over. The largest-quarter figure IS
 * computable from pay dates, so it is computed; the week count is not, so it
 * is left null.
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadRunsInBooks } from "@/lib/payroll/runs-in-books-store";
import type { LeftOutRun } from "@/lib/payroll/runs-in-books-core";
import { readRunLines } from "@/lib/payroll/run-lines-read";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { excludedFromState } from "@/lib/payroll/form-940-facts-core";

import {
  buildForm940,
  type Form940Employee,
  type Form940Request,
  type Form940Result,
  type StateUnemploymentPayments,
} from "@/lib/payroll/form-940-core";

/* ═══════════════════════════════════════════════════════════════════════
 * WHAT THE SCREEN GETS BACK
 * ═══════════════════════════════════════════════════════════════════════ */

export type Form940StoreFailureCode = "NOT_CONFIGURED" | "READ_FAILED" | "DATA_UNUSABLE";

export type Form940StoreFailure = {
  readonly ok: false;
  readonly code: Form940StoreFailureCode;
  readonly message: string;
};

const NOT_CONFIGURED =
  "The database connection is not configured in this environment, so the annual FUTA return cannot be assembled. Nothing is wrong with your books - this screen simply has nothing to read from here.";

export type Form940Loaded = {
  readonly ok: true;
  readonly year: number;
  /** Whatever the engine said - a finished return, or a list of refusals. */
  readonly result: Form940Result;
  /** How many pay runs fed this year. Zero is a legitimate answer. */
  readonly runCount: number;
  /** The pay dates that fed it, so Michael can tick them off against his diary. */
  readonly payDates: readonly string[];
  /** Has people on it but is not in the books, so it is not on this return (GW-143). */
  readonly leftOutRuns: readonly LeftOutRun[];
  /** On this return, with its entry still waiting for approval. */
  readonly waitingRuns: readonly LeftOutRun[];
};

export type Form940LoadResult = Form940Loaded | Form940StoreFailure;

/**
 * The columns Form 940 needs off a pay run line.
 *
 * Gross pay, tips, and the state unemployment wages. FUTA is charged on wages paid, and the engine applies the
 * $7,000 cap itself.
 */
const RUN_LINE_940_COLUMNS = "run_id, employee_id, employee_name, gross_pay_cents, cash_tips_cents, wa_suta_wages_cents, wa_suta_excluded" as const;

type LineRow = {
  readonly run_id: string;
  readonly employee_id: string | null;
  readonly employee_name: string;
  readonly gross_pay_cents: number | null;
  readonly cash_tips_cents: number;
  readonly wa_suta_wages_cents: number | string | null;
  /** GW-101 (0409). */
  readonly wa_suta_excluded: boolean;
};

/* ═══════════════════════════════════════════════════════════════════════
 * THE READ
 * ═══════════════════════════════════════════════════════════════════════ */

/**
 * Assemble what can be assembled for a calendar year.
 *
 * `known` carries whatever Michael has supplied. Everything absent from it
 * stays null and the engine refuses, which is the correct outcome and not an
 * error condition.
 */
export async function loadForm940(
  year: number,
  known?: Partial<
    Pick<Form940Request, "creditReductionMilliPct" | "depositedCents" | "quarterly"> & {
      readonly statePayments: Omit<StateUnemploymentPayments, "taxableStateWagesCents">;
    }
  >,
): Promise<Form940LoadResult> {
  if (!isSupabaseServiceConfigured) {
    return { ok: false, code: "NOT_CONFIGURED", message: NOT_CONFIGURED };
  }

  const admin = createSupabaseAdminClient();
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;

  /* ── 1. the runs, BY PAY DATE ────────────────────────────────────────
     FUTA follows the date the money moved. Same convention as the 941. */

  // GW-143: only payrolls in the books count, by the one shared rule.
  const runsRead = await loadRunsInBooks(admin, start, end);
  if (!runsRead.ok) {
    return {
      ok: false,
      code: "READ_FAILED",
      message: `Could not read the pay runs for ${year}: ${runsRead.error} The return cannot be assembled without them, and a partial return is worse than none.`,
    };
  }
  const runs = runsRead.value.counted;
  const runIds = runs.map((r) => r.id);
  const payDateOf = new Map(runs.map((r) => [r.id, r.pay_date] as const));

  /* ── 2. the lines ─────────────────────────────────────────────────── */

  let lines: readonly LineRow[] = [];
  if (runIds.length > 0) {
    const read = await readRunLines<LineRow>(admin, RUN_LINE_940_COLUMNS, runIds);

    if (!read.ok) {
      return {
        ok: false,
        code: "READ_FAILED",
        message: `Could not read the pay run lines for ${year}: ${read.error}.`,
      };
    }
    lines = read.lines;
  }

  /* ── 3. wages per person, and the largest quarter ─────────────────────
     Both are summations over rows that exist. Neither is a tax figure. */

  // A line with no gross pay is a question, not a zero. Counting it as nothing
  // would leave wages off a federal return without a word.
  const noGross = lines.filter((l) => l.gross_pay_cents === null);
  if (noGross.length > 0) {
    const who = noGross.slice(0, 5).map((l) => `${l.employee_name} (paid ${payDateOf.get(l.run_id) ?? "date unknown"})`).join(", ");
    return {
      ok: false,
      code: "DATA_UNUSABLE",
      message: `${noGross.length} pay line${noGross.length === 1 ? " has" : "s have"} no gross pay recorded: ${who}${noGross.length > 5 ? ", and more" : ""}. Open that pay run under Payroll and enter the gross pay, then come back. The 940 will not be added up with wages missing.`,
    };
  }

  const byPerson = new Map<string, { name: string; cents: number; stateCents: number | null; leftOut: boolean }>();
  const byQuarter = [0, 0, 0, 0];

  for (const l of lines) {
    // Reported tips are FUTA wages too, 26 USC 3306(s). They are never in gross.
    const gross = (l.gross_pay_cents as number) + Number(l.cash_tips_cents ?? 0);
    const key = l.employee_id ?? `name:${l.employee_name}`;
    const prior = byPerson.get(key);
    byPerson.set(key, {
      name: l.employee_name,
      cents: (prior?.cents ?? 0) + gross,
      // One line with no state wages recorded makes the person's total unknown, not smaller.
      stateCents: l.wa_suta_wages_cents === null || prior?.stateCents === null ? null : (prior?.stateCents ?? 0) + Number(l.wa_suta_wages_cents),
      leftOut: prior?.leftOut === true || l.wa_suta_excluded === true,
    });

    const payDate = payDateOf.get(l.run_id);
    if (payDate !== undefined) {
      // "2027-04-15" -> month 4 -> quarter 2. Parsed off the string rather
      // than through Date, which would apply a timezone to a date that has
      // none and can move a 1 January pay date into the previous year.
      const month = Number(payDate.slice(5, 7));
      const q = Math.floor((month - 1) / 3);
      if (q >= 0 && q <= 3) byQuarter[q] += gross;
    }
  }

  const people = [...byPerson.values()];
  const employees: readonly Form940Employee[] = [...byPerson.entries()].map(
    ([employeeId, v]): Form940Employee => ({
      employeeId,
      name: v.name,
      totalPaymentsCents: v.cents,
      // Nothing in the payroll tables records a FUTA-exempt payment type yet,
      // so this is zero as a STATEMENT rather than as a guess: no exempt
      // payments have been recorded. If a fringe-benefit or retirement code is
      // added later this is the line that must read it.
      exemptPaymentsCents: 0,
      // Covered when state wages were counted for them (GW-152). No state wages
      // all year is a question: null refuses, false would claim credit.
      excludedFromStateUnemploymentTax: excludedFromState(v.stateCents, v.leftOut),
      partlyExcluded: v.leftOut && (v.stateCents ?? 0) > 0,
    }),
  );

  const request: Form940Request = {
    year,
    employees,
    statePayments: {
      paidOnTimeCents: known?.statePayments?.paidOnTimeCents ?? null,
      paidLateCents: known?.statePayments?.paidLateCents ?? null,
      notPaidCents: known?.statePayments?.notPaidCents ?? null,
      experienceRateBps: known?.statePayments?.experienceRateBps ?? null,
      taxableStateWagesCents: people.length > 0 && people.every((p) => p.stateCents !== null) ? people.reduce((a, p) => a + (p.stateCents as number), 0) : null,
    },
    filingTest: {
      maxQuarterWagesThisYearCents: lines.length > 0 ? Math.max(...byQuarter) : null,
      // The prior year is a separate read this store does not perform, and a
      // zero here would answer "no" to half of a two-year test.
      maxQuarterWagesPriorYearCents: null,
      // Weeks with any employee is not derivable from pay runs. It is only needed
      // when the wage test has not already said yes.
      weeksWithAnyEmployeeThisYear: null,
      weeksWithAnyEmployeePriorYear: null,
    },
    creditReductionMilliPct: known?.creditReductionMilliPct ?? null,
    depositedCents: known?.depositedCents ?? null,
    quarterly: known?.quarterly ?? null,
    quarterlyIsBaseRateOnly: true,
  };

  return {
    ok: true,
    year,
    result: buildForm940(request),
    runCount: runs.length,
    payDates: runs.map((r) => r.pay_date),
    leftOutRuns: runsRead.value.leftOut,
    waitingRuns: runsRead.value.waiting,
  };
}
