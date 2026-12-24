import "server-only";

/**
 * src/lib/payroll/payroll-payment-store.ts   (BA-14)
 *
 * What the pay runs left owing, what has been paid, and the bank lines waiting to
 * be matched to one. Every decision is in payroll-payment-core; this reads and,
 * when the owner presses the button, submits one draft entry.
 *
 * Michael, verbatim: "If a task is lingering, help me fix it. Tell me where I
 * need to go, what I need to do and why."
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { chunkedIn } from "@/lib/supabase/chunked-in";
import { BANK_SOURCE_KIND, resolveCashAccount } from "@/lib/accounting/bank-expense-core";
import { alreadyExplained, asFeedLine, openAccount, type FeedRow } from "@/lib/accounting/bank-expense-service";
import { GARNISHMENT_ACCOUNT } from "@/lib/accounting/payroll-cogs-core";
import { submitJournal } from "@/lib/accounting/posting-service";
import { readAll, type Read } from "@/lib/accounting/vendor-rule-store";
import { quarterOf } from "@/lib/payroll/pay-schedule-core";
import { PAYMENT_REF_PREFIX, parsePaymentRef } from "@/lib/payroll/payroll-payee-core";
import {
  PAYROLL_STARTS,
  PENALTY_ACCOUNT,
  buildObligations,
  choicesFor,
  depositsFor,
  form940Quarters,
  isPaperCheck,
  planPayment,
  resolveChoice,
  suggestObligation,
  type BankLine,
  type Obligation,
  type PaymentChoice,
  type PostedRun,
  type RecordedPayment,
  type Suggestion,
} from "@/lib/payroll/payroll-payment-core";
import type { QuarterRef } from "@/lib/payroll/payroll-deposit-schedule-core";
import { pacificToday } from "@/lib/reports/timezone";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
const no = (error: string): { readonly ok: false; readonly error: string } => ({ ok: false, error });
const n = (v: number | string | null | undefined): number => Number(v ?? 0);

type JournalLine = { id: string; journal_id: string; account_id: string; amount_cents: number | string };

/** Lines of these entries with the account's code. Throws, so the caller reports one failure. */
async function linesByJournal(db: Admin, journalIds: readonly string[]): Promise<Map<string, { code: string; cents: number }[]>> {
  const out = new Map<string, { code: string; cents: number }[]>();
  if (journalIds.length === 0) return out;
  const lines = await chunkedIn<string, JournalLine>(journalIds, async (chunk, from, to) => {
    const { data, error } = await db.from("gl_journal_lines").select("id,journal_id,account_id,amount_cents").in("journal_id", chunk).order("id").range(from, to);
    if (error) throw new Error(`the entry lines: ${error.message}`);
    return (data ?? []) as JournalLine[];
  });
  const accounts = await chunkedIn<string, { id: string; code: string }>([...new Set(lines.map((l) => l.account_id))], async (chunk, from, to) => {
    const { data, error } = await db.from("gl_accounts").select("id,code").in("id", chunk).order("id").range(from, to);
    if (error) throw new Error(`the chart of accounts: ${error.message}`);
    return (data ?? []) as { id: string; code: string }[];
  });
  const codeOf = new Map(accounts.map((a) => [a.id, a.code]));
  for (const l of lines) out.set(l.journal_id, [...(out.get(l.journal_id) ?? []), { code: codeOf.get(l.account_id) ?? "", cents: n(l.amount_cents) }]);
  return out;
}

const caught = (e: unknown) => no(`Could not read ${e instanceof Error ? e.message : "the payroll payments"}.`);

/** Every payroll payment recorded and not reversed. Drafts count: the money has left. */
async function loadPayments(db: Admin): Promise<Read<RecordedPayment[]>> {
  const js = await readAll<{ id: string; journal_date: string; status: string; memo: string | null; source_ref: string }>("the payroll payments", (from, to) =>
    db
      .from("gl_journals")
      .select("id,journal_date,status,memo,source_ref")
      .eq("source_kind", BANK_SOURCE_KIND)
      .like("source_ref", `${PAYMENT_REF_PREFIX}%`)
      .neq("status", "reversed")
      .order("id")
      .range(from, to),
  );
  if (!js.ok) return js;
  try {
    const lines = await linesByJournal(db, js.value.map((j) => j.id));
    return {
      ok: true,
      value: js.value.flatMap((j): RecordedPayment[] => {
        const ref = parsePaymentRef(j.source_ref);
        if (!ref) return [];
        const byAccount: Record<string, number> = {};
        for (const l of lines.get(j.id) ?? []) if (!l.code.startsWith("10")) byAccount[l.code] = (byAccount[l.code] ?? 0) + l.cents;
        const penaltyCents = byAccount[PENALTY_ACCOUNT] ?? 0;
        const out = Object.values(byAccount).reduce((a, b) => a + b, 0);
        return [{ ...ref, date: j.journal_date, status: j.status, memo: j.memo ?? "", towardCents: out - penaltyCents, penaltyCents, byAccount }];
      }),
    };
  } catch (e) {
    return caught(e);
  }
}

const LINE_COLUMNS =
  "id,run_id,net_pay_cents,bank_routing,bank_account_number,federal_income_tax_cents,oasdi_employee_cents,medicare_employee_cents,addl_medicare_employee_cents,wa_pfml_employee_cents,wa_cares_employee_cents,wa_lni_employee_cents,oasdi_employer_cents,medicare_employer_cents,futa_employer_cents,futa_wages_cents,wa_suta_employer_cents,wa_pfml_employer_cents,wa_lni_employer_cents" as const;
type RunLine = { id: string; run_id: string; bank_routing: string | null; bank_account_number: string | null } & Record<string, number | string | null>;

/** The pay runs in the books, in the shape the core adds up. */
async function loadPostedRuns(db: Admin): Promise<Read<PostedRun[]>> {
  const runs = await readAll<{ id: string; pay_date: string; gl_journal_id: string }>("the pay runs", (from, to) =>
    db.from("payroll_runs").select("id,pay_date,gl_journal_id").gte("pay_date", PAYROLL_STARTS).neq("status", "void").not("gl_journal_id", "is", null).order("id").range(from, to),
  );
  if (!runs.ok || runs.value.length === 0) return runs.ok ? { ok: true, value: [] } : runs;
  try {
    const journalIds = runs.value.map((r) => r.gl_journal_id);
    const live = await chunkedIn<string, { id: string }>(journalIds, async (chunk, from, to) => {
      const { data, error } = await db.from("gl_journals").select("id").in("id", chunk).neq("status", "reversed").order("id").range(from, to);
      if (error) throw new Error(`the payroll entries: ${error.message}`);
      return (data ?? []) as { id: string }[];
    });
    const inBooks = new Set(live.map((j) => j.id));
    const kept = runs.value.filter((r) => inBooks.has(r.gl_journal_id));
    const entry = await linesByJournal(db, kept.map((r) => r.gl_journal_id));
    const lines = await chunkedIn<string, RunLine>(kept.map((r) => r.id), async (chunk, from, to) => {
      const { data, error } = await db.from("payroll_run_lines").select(LINE_COLUMNS).in("run_id", chunk).order("id").range(from, to);
      if (error) throw new Error(`the pay run lines: ${error.message}`);
      return (data ?? []) as unknown as RunLine[];
    });
    return {
      ok: true,
      value: kept.map((r): PostedRun => {
        const mine = lines.filter((l) => l.run_id === r.id);
        const add = (...cols: string[]) => mine.reduce((a, l) => a + cols.reduce((b, c) => b + n(l[c]), 0), 0);
        return {
          payDate: r.pay_date,
          netPays: mine.map((l) => n(l.net_pay_cents)),
          achCents: mine.filter((l) => l.bank_routing && l.bank_account_number).reduce((a, l) => a + n(l.net_pay_cents), 0),
          federalWithheldCents: add("federal_income_tax_cents", "oasdi_employee_cents", "medicare_employee_cents", "addl_medicare_employee_cents"),
          federalEmployerCents: add("oasdi_employer_cents", "medicare_employer_cents"),
          futaCents: add("futa_employer_cents"),
          futaWagesCents: add("futa_wages_cents"),
          esdCents: add("wa_suta_employer_cents"),
          pfmlCaresWithheldCents: add("wa_pfml_employee_cents", "wa_cares_employee_cents"),
          pfmlEmployerCents: add("wa_pfml_employer_cents"),
          lniWithheldCents: add("wa_lni_employee_cents"),
          lniEmployerCents: add("wa_lni_employer_cents"),
          // The pay run keeps one deductions total, so child support is read from its entry.
          garnishedCents: -(entry.get(r.gl_journal_id) ?? []).filter((l) => l.code === GARNISHMENT_ACCOUNT).reduce((a, l) => a + l.cents, 0),
        };
      }),
    };
  } catch (e) {
    return caught(e);
  }
}

export type PayrollOwing = { readonly runs: readonly PostedRun[]; readonly payments: readonly RecordedPayment[]; readonly obligations: readonly Obligation[] };

/** What is owed and what is paid. Also the one source for Books Health and the 941 and 940. */
export async function loadPayrollOwing(today: string = pacificToday(), db?: Admin): Promise<Read<PayrollOwing>> {
  if (!isSupabaseServiceConfigured) return no("Database not connected.");
  const client = db ?? createSupabaseAdminClient();
  const [runs, payments] = await Promise.all([loadPostedRuns(client), loadPayments(client)]);
  if (!runs.ok) return runs;
  if (!payments.ok) return payments;
  return { ok: true, value: { runs: runs.value, payments: payments.value, obligations: buildObligations(runs.value, payments.value, today) } };
}

export type WaitingLine = { readonly line: BankLine; readonly suggestion: Suggestion | null; readonly choices: readonly PaymentChoice[] };
export type PayrollPaymentScreen = PayrollOwing & {
  /** Bank lines that look like payroll money and are not in the books yet. */
  readonly waiting: readonly WaitingLine[];
  /** Other paper checks, in case one of them was a paycheck. */
  readonly otherChecks: readonly WaitingLine[];
};

export async function loadPayrollPaymentScreen(today: string = pacificToday()): Promise<Read<PayrollPaymentScreen>> {
  if (!isSupabaseServiceConfigured) return no("Database not connected.");
  const db = createSupabaseAdminClient();
  const owing = await loadPayrollOwing(today, db);
  if (!owing.ok) return owing;
  const { data: accts, error } = await db.from("plaid_accounts").select("account_id").eq("role", "main").eq("active", true);
  if (error) return no(`Could not read the bank accounts: ${error.message}.`);
  const ids = ((accts ?? []) as { account_id: string }[]).map((a) => a.account_id);
  if (ids.length === 0) return no("No main checking account is set. Open Bank and set its role.");
  const feed = await readAll<FeedRow>("the bank feed", (from, to) =>
    db
      .from("plaid_transactions")
      .select("transaction_id,amount_cents,date,merchant_name,name,pending,personal_finance_category_detailed")
      .in("account_id", ids)
      .eq("removed", false)
      .eq("pending", false)
      .gt("amount_cents", 0)
      .gte("date", PAYROLL_STARTS)
      .order("transaction_id")
      .range(from, to),
  );
  if (!feed.ok) return feed;
  const lines = feed.value.map((f): BankLine => asFeedLine(f));
  const explained = await alreadyExplained(db, lines.map((l) => l.transactionId));
  if (!explained.ok) return no(`${explained.error}.`);

  const open = owing.value.obligations.filter((o) => o.remainingCents > 0);
  const waiting: WaitingLine[] = [];
  const otherChecks: WaitingLine[] = [];
  for (const line of lines.filter((l) => !explained.value.has(l.transactionId)).sort((a, b) => a.date.localeCompare(b.date))) {
    const suggestion = suggestObligation(line, open, owing.value.runs);
    const row = { line, suggestion, choices: choicesFor(line, open) };
    if (suggestion) waiting.push(row);
    else if (isPaperCheck(line) && row.choices.length > 0) otherChecks.push(row);
  }
  return { ok: true, value: { ...owing.value, waiting, otherChecks } };
}

export type RecordResult = { readonly ok: boolean; readonly message: string; readonly penaltyWouldFix?: boolean; readonly sourceRef?: string };

/** Record what one bank line paid. Re-reads everything, then files one draft. */
export async function recordPayrollPayment(input: {
  readonly transactionId: string;
  readonly choice: string;
  readonly confirmation: string;
  readonly extraIsPenalty: boolean;
}): Promise<RecordResult> {
  const refuse = (message: string, penaltyWouldFix = false): RecordResult => ({ ok: false, message: `${message} Nothing was recorded.`, penaltyWouldFix });
  if (!isSupabaseServiceConfigured) return refuse("Database not connected.");
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("plaid_transactions")
    .select("transaction_id,account_id,removed,amount_cents,date,merchant_name,name,pending,personal_finance_category_detailed")
    .eq("transaction_id", input.transactionId)
    .maybeSingle();
  if (error) return refuse(`Could not read that bank line: ${error.message}.`);
  if (!data) return refuse("That bank line could not be found. Refresh the page.");
  const row = data as FeedRow & { account_id: string; removed: boolean };
  if (row.removed || row.pending) return refuse("The bank has not settled that line.");
  if (row.date < PAYROLL_STARTS) return refuse("That line is from 2026, so it belongs to Sage.");
  const opened = await openAccount(db, row.account_id);
  if (!opened.ok) return refuse(opened.error);
  if (row.date < opened.value.cutover) return refuse(`These books start on ${opened.value.cutover}, so that line belongs to Sage.`);
  const cash = resolveCashAccount(opened.value.account);
  if (!cash.ok || opened.value.account.booksEntity !== "greenway") return refuse("Payroll is paid from the store's own checking account, and that line is not on it.");
  const explained = await alreadyExplained(db, [input.transactionId]);
  if (!explained.ok) return refuse(`${explained.error}.`);
  if (explained.value.has(input.transactionId)) return refuse("That line already has an entry. Look in Drafts or the journal.");
  const owing = await loadPayrollOwing(pacificToday(), db);
  if (!owing.ok) return refuse(owing.error);

  const line: BankLine = asFeedLine(row);
  const choice = resolveChoice(input.choice, line, owing.value.obligations.filter((o) => o.remainingCents > 0));
  if (!choice) return refuse("Pick what this payment was for from the list. If the list changed, refresh the page.");
  const plan = planPayment({ line, obligation: choice, cashAccount: cash.accountCode, confirmation: input.confirmation, extraIsPenalty: input.extraIsPenalty });
  if (!plan.ok) return refuse(plan.message, plan.penaltyWouldFix);
  const sent = await submitJournal(
    { entityCode: "greenway", journalDate: line.date, sourceKind: BANK_SOURCE_KIND, sourceRef: plan.sourceRef, memo: plan.memo, lines: plan.lines.map((l) => ({ ...l })) },
    db,
  );
  if (!sent.ok) return refuse(sent.message);
  // The reference is used once for good, so a reversed entry cannot be filed again for the same thing.
  if (sent.outcome === "duplicate") return refuse("That exact payment was recorded before and then reversed. Enter it again in General Journal if it was right after all.");
  return { ok: true, message: `Saved as a draft. ${plan.says} Next: approve it in Drafts.`, sourceRef: plan.sourceRef };
}

export type FederalDeposits = {
  /** 941 line 13. Null when nothing is recorded or it cannot be read: never a made-up zero. */
  readonly cents: number | null;
  /** Paydays of the quarter whose deposit is not recorded in full. */
  readonly unpaid: readonly Obligation[];
  readonly error: string | null;
};

/** The deposits recorded for a quarter's paydays, and the paydays still without one. */
export async function federalDepositsForQuarter(q: QuarterRef, db?: Admin): Promise<FederalDeposits> {
  const owing = await loadPayrollOwing(pacificToday(), db);
  if (!owing.ok) return { cents: null, unpaid: [], error: owing.error };
  const inQuarter = (t: string) => /^\d{4}-/.test(t) && Number(t.slice(0, 4)) === q.year && quarterOf(t) === q.quarter;
  return {
    cents: depositsFor(owing.value.payments, "federal_941", inQuarter),
    unpaid: owing.value.obligations.filter((o) => o.kind === "federal_941" && o.remainingCents > 0 && inQuarter(o.target)),
    error: null,
  };
}

/** 940 line 13 and Part 5, from the same pay runs. Null where not known. */
export async function futaForYear(year: number): Promise<{ readonly depositedCents: number | null; readonly quarterly: ReturnType<typeof form940Quarters> | null }> {
  const owing = await loadPayrollOwing();
  if (!owing.ok) return { depositedCents: null, quarterly: null };
  return {
    depositedCents: depositsFor(owing.value.payments, "futa", (t) => t.startsWith(`${year}Q`)),
    quarterly: owing.value.runs.some((r) => r.payDate.startsWith(`${year}-`)) ? form940Quarters(owing.value.runs, year) : null,
  };
}
