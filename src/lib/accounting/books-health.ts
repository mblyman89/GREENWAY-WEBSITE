import { statementAccounts, unreconciledMonths } from "./bank-reconcile-core";
import "server-only";

/**
 * src/lib/accounting/books-health.ts   (BA-10)
 *
 * Gathers the facts for Books Health from the stores that already exist and
 * hands them to the pure scorer (books-health-core). Read-only: nothing here
 * writes. Every fact is read independently, so one failing read turns ONE
 * check grey ("unknown") instead of blanking the page.
 *
 * Callers must have passed requireBooksAccess() (the admin client bypasses RLS).
 */

import { readSoldNotReported } from "@/lib/compliance/ccrs-completeness-store";
import { getWeeklyOverview } from "@/lib/compliance/ccrs-week-store";
import { dorDueDate, liqDueDate } from "@/lib/compliance/taxes-owed-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pacificDayKey, pacificToday } from "@/lib/reports/timezone";
import { readAccessoryGaps } from "@/lib/accounting/accessory-bill-service";
import { readCorrectionDaysWithoutEntry } from "@/lib/accounting/inventory-corrections-service";
import { readRefundDaysWithoutEntry } from "@/lib/accounting/refund-catch-up-service";
import { readUnbooked } from "@/lib/accounting/unbooked-sales-store";
import { listUnbilledManifests } from "@/lib/accounting/purchase-books-service";
import { listTransferProposals } from "@/lib/accounting/intercompany-service";
import { previewOpeningInventory } from "@/lib/accounting/opening-balance-service";
import { loadTaxRateReport } from "@/lib/accounting/tax-rate-verification";
import type { TaxRateReport } from "@/lib/accounting/tax-rate-verification-core";
import { ROLE_TO_CASH_ACCOUNT } from "@/lib/accounting/bank-expense-core";
import { listPeriods } from "@/lib/accounting/period-service";
import { payeesToSetUp } from "@/lib/accounting/vendor-rule-core";
import { loadPastCharges, loadVendorRules } from "@/lib/accounting/vendor-rule-store";
import { payDateReadiness } from "@/lib/payroll/net-pay-ui-core";
import { daysBetween, planPeriods } from "@/lib/payroll/pay-schedule-core";
import { loadPayrollHubFacts, loadPaySchedule } from "@/lib/payroll/pay-schedule-store";
import { KIND_SPEC, PAYROLL_STARTS, openObligations, type Obligation } from "@/lib/payroll/payroll-payment-core";
import { loadPayrollOwing } from "@/lib/payroll/payroll-payment-store";
import { loadRateRegistry } from "@/lib/payroll/rate-notice-store";
import { tillCloseSourceRef } from "@/lib/registers/drawer-posting-service";
import { chunkedIn } from "@/lib/supabase/chunked-in";
import {
  buildBooksHealth, CLOSE_AFTER_DAYS, DRAWER_RECONCILE_DAYS, taxPaymentsMissing,
  type BooksHealthFacts, type BooksHealthReport, type CashOnHand, type DrawerRef, type PaymentDue, type TbRow, type Unread,
} from "./books-health-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

const asUnread = (e: unknown): Unread => ({ error: e instanceof Error ? e.message : String(e) });

async function safe<T>(fn: () => Promise<T>): Promise<T | Unread> {
  try {
    return await fn();
  } catch (e) {
    return asUnread(e);
  }
}

/** Read every page of a query (the Data API caps a page at 1,000 rows). */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

async function readTrialBalance(db: Admin): Promise<TbRow[]> {
  const rows = await allRows<{
    entity_code: string; account_code: string; account_name: string; account_type: string;
    normal_balance: "debit" | "credit"; is_contra: boolean | null; balance_cents: number | string; is_abnormal: boolean;
  }>((a, b) =>
    db.from("gl_trial_balance")
      .select("entity_code, account_code, account_name, account_type, normal_balance, is_contra, balance_cents, is_abnormal")
      .order("entity_code").order("account_code").range(a, b),
  );
  return rows.map((r) => ({
    entity: r.entity_code,
    code: r.account_code,
    name: r.account_name,
    type: r.account_type,
    normalBalance: r.normal_balance,
    isContra: r.is_contra ?? false,
    balanceCents: Number(r.balance_cents),
    isAbnormal: r.is_abnormal,
  }));
}

/** How long card-network money can take to reach the bank. */
const ATM_TRANSIT_DAYS = 5;

type BagRow = { business_day: string; status: string; morning_count_minor: number | null; night_count_minor: number | null };

/** GW-079: the vault and the ATM in the books, against the counts and readings. */
async function readCashOnHand(db: Admin, tb: TbRow[] | Unread, todayIso: string): Promise<CashOnHand> {
  if ("error" in tb) throw new Error(tb.error);
  const books = (entity: string, code: string) => tb.filter((r) => r.entity === entity && r.code === code).reduce((s, r) => s + r.balanceCents, 0);
  const transitFrom = new Date(Date.parse(`${todayIso}T00:00:00Z`) - ATM_TRANSIT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const [safeCount, bags, machine, banks, settled] = await Promise.all([
    db.from("safe_counts").select("total_minor").order("counted_at", { ascending: false }).limit(1),
    allRows<BagRow>((from, to) => db.from("deposit_bags").select("id, business_day, status, morning_count_minor, night_count_minor").is("sealed_at", null).order("business_day").order("id").range(from, to)),
    db.from("atm_terminal_status").select("balance_cents").order("captured_at", { ascending: false }).limit(1),
    db.from("plaid_accounts").select("current_balance_cents").eq("role", "atm").eq("active", true),
    allRows<{ settlement_total_cents: number }>((from, to) => db.from("atm_settlements").select("id, settlement_total_cents").gte("settlement_date", transitFrom).order("id").range(from, to)),
  ]);
  for (const r of [safeCount, machine, banks]) if (r.error) throw new Error(r.error.message);
  const count = (safeCount.data ?? [])[0] as { total_minor: number } | undefined;
  if (!count) throw new Error("the safe has never been counted");
  const ready = bags.filter((b) => b.status === "counted");
  const machineCents = ((machine.data ?? [])[0] as { balance_cents: number | null } | undefined)?.balance_cents ?? null;
  const bankRows = (banks.data ?? []) as { current_balance_cents: number | null }[];
  const banksKnown = bankRows.length > 0 && bankRows.every((b) => b.current_balance_cents !== null);
  return {
    vaultCents: books("greenway", "10100"),
    safeCountCents: Number(count.total_minor),
    unsealedBagCents: bags.reduce((s, b) => s + Number(b.morning_count_minor ?? b.night_count_minor ?? 0), 0),
    bagsToSeal: ready.length,
    oldestBag: ready[0]?.business_day ?? null,
    atm:
      machineCents === null || !banksKnown
        ? null
        : {
            booksCents: books("atm", "10300"),
            machineCents: Number(machineCents),
            bankCents: bankRows.reduce((s, b) => s + Number(b.current_balance_cents), 0),
            inTransitCents: settled.reduce((s, r) => s + Number(r.settlement_total_cents), 0),
          },
  };
}

/** GW-039. Statements still to be signed off. */
async function readUnreconciled(db: Admin, cutover: string, todayIso: string) {
  const { data: accts, error } = await db.from("plaid_accounts").select("account_id, name, custom_name, mask, role, books_entity, active");
  if (error) throw new Error(error.message);
  const signed = await allRows<{ plaid_account_id: string; period_end: string }>((a, b) =>
    db.from("gl_bank_reconciliations").select("plaid_account_id, period_end").not("signed_off_at", "is", null).order("id").range(a, b),
  );
  const rows = (accts ?? []) as { account_id: string; name: string | null; custom_name: string | null; mask: string | null; role: string | null; books_entity: string | null; active: boolean }[];
  return unreconciledMonths({
    accounts: statementAccounts(rows.map((a) => ({ accountId: a.account_id, name: a.custom_name ?? a.name ?? "Account", mask: a.mask, role: a.role, booksEntity: a.books_entity, active: a.active }))),
    signed: signed.map((r) => ({ accountId: r.plaid_account_id, periodEnd: r.period_end })),
    cutover, today: todayIso, graceDays: CLOSE_AFTER_DAYS,
  });
}

async function readChartFlags(db: Admin) {
  const { data, error } = await db.from("gl_accounts").select("code, name, type, is_contra, normal_balance").eq("type", "asset").eq("active", true);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { code: string; name: string; type: string; is_contra: boolean | null; normal_balance: string }[]).map((a) => ({
    code: a.code, name: a.name, type: a.type, isContra: a.is_contra ?? false, normalBalance: a.normal_balance,
  }));
}

async function readDrafts(db: Admin) {
  const rows = await allRows<{ source_kind: string; journal_date: string }>((a, b) =>
    db.from("gl_journals").select("source_kind, journal_date").eq("status", "draft").order("id").range(a, b),
  );
  const by = new Map<string, { kind: string; count: number; oldest: string }>();
  for (const r of rows) {
    const cur = by.get(r.source_kind) ?? { kind: r.source_kind, count: 0, oldest: r.journal_date };
    cur.count += 1;
    if (r.journal_date < cur.oldest) cur.oldest = r.journal_date;
    by.set(r.source_kind, cur);
  }
  return [...by.values()].sort((x, y) => y.count - x.count);
}

async function readUnmatchedBank(db: Admin, since: string) {
  // Business accounts only: a role that posts to a chart account (main, atm,
  // credit) on the Greenway or ATM books. Personal accounts are not matched.
  const { data: accts, error } = await db.from("plaid_accounts").select("account_id, role, books_entity").eq("active", true);
  if (error) throw new Error(error.message);
  const business = ((accts ?? []) as { account_id: string; role: string | null; books_entity: string | null }[]).filter(
    (a) => a.role && Object.prototype.hasOwnProperty.call(ROLE_TO_CASH_ACCOUNT, a.role) && (a.books_entity === "greenway" || a.books_entity === "atm"),
  );
  const out: { role: string; count: number; oldest: string | null }[] = [];
  for (const a of business) {
    let count = 0;
    let oldest: string | null = null;
    for (let from = 0; ; from += 1000) {
      const { data, error: cErr } = await db.from("plaid_transactions").select("transaction_id, date")
        .eq("account_id", a.account_id).eq("pending", false).eq("removed", false).is("gl_match_id", null).gte("date", since)
        .order("transaction_id").range(from, from + 999);
      if (cErr) throw new Error(cErr.message);
      for (const t of (data ?? []) as { transaction_id: string; date: string }[]) {
        count += 1;
        if (!oldest || t.date < oldest) oldest = t.date;
      }
      if (!data || data.length < 1000) break;
    }
    if (!count) continue;
    const prev = out.find((o) => o.role === a.role);
    if (prev) {
      prev.count += count;
      if (oldest && (!prev.oldest || oldest < prev.oldest)) prev.oldest = oldest;
    } else out.push({ role: a.role as string, count, oldest });
  }
  return out;
}

/** GW-091. What staff owe by the lists: open tabs the books cover, and supply-run cash not yet settled. */
async function readStaffTabs(db: Admin, since: string) {
  const [tabs, runs] = await Promise.all([
    allRows<{ amount_minor: number; taken_at: string }>((a, b) => db.from("employee_product_loans").select("amount_minor, taken_at").eq("status", "open").order("id").range(a, b)),
    allRows<{ amount_minor: number }>((a, b) => db.from("supply_runs").select("amount_minor").is("settled_at", null).gte("business_day", since).order("id").range(a, b)),
  ]);
  const mine = tabs.filter((t) => pacificDayKey(t.taken_at) >= since);
  const sum = (rows: { amount_minor: number }[]) => rows.reduce((s, r) => s + Number(r.amount_minor), 0);
  return { openTabCents: sum(mine), openTabCount: mine.length, openAdvanceCents: sum(runs) };
}

async function readIntercompanyOpen(db: Admin) {
  const proposals = (await listTransferProposals()).filter((p) => !p.refusal && p.sourceRefA);
  if (proposals.length === 0) return { count: 0, oldest: null };
  const refs = proposals.map((p) => p.sourceRefA);
  const have = new Set<string>();
  for (let i = 0; i < refs.length; i += 200) {
    const { data, error } = await db.from("gl_journals").select("source_ref").in("source_ref", refs.slice(i, i + 200)).in("status", ["draft", "posted"]);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { source_ref: string }[]) have.add(r.source_ref);
  }
  const open = proposals.filter((p) => !have.has(p.sourceRefA));
  return { count: open.length, oldest: open.map((p) => p.journalDate).sort()[0] ?? null };
}

/** GW-069. Only weeks after the first day of sales count (the week engine knows them). */
async function readCcrs() {
  const [sold, weeks] = await Promise.all([readSoldNotReported("prod"), getWeeklyOverview({ lookbackWeeks: 8 })]);
  return {
    heldLines: sold.lines,
    heldCents: sold.cents,
    heldWeeks: sold.weeks.length,
    overdueWeeks: weeks.weeks.filter((w) => w.status === "overdue").map((w) => `${w.week.start} to ${w.week.end}`),
  };
}

async function readConversion(db: Admin) {
  const { data, error } = await db.from("gl_conversion_config").select("cutover_date, parallel_run_end").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("The conversion settings row is missing.");
  // A failed read must turn the check grey, never "not posted yet".
  const { data: ent, error: entErr } = await db.from("gl_entities").select("id").eq("code", "greenway").maybeSingle();
  if (entErr) throw new Error(entErr.message);
  if (!ent) throw new Error("The Greenway books are missing.");
  const { count, error: obErr } = await db.from("gl_opening_balances").select("id", { count: "exact", head: true }).eq("entity_id", (ent as { id: string }).id).eq("status", "posted");
  if (obErr) throw new Error(obErr.message);
  const d = data as { cutover_date: string; parallel_run_end: string };
  return { cutoverDate: d.cutover_date, parallelEnd: d.parallel_run_end, greenwayOpeningPosted: (count ?? 0) > 0 };
}

/** Set only when every open item is a rate change that has not started yet. */
function taxWaitUntil(tax: TaxRateReport): string | undefined {
  const open = tax.checks.filter((c) => c.level !== "ok");
  if (tax.level !== "warning" || tax.problems.length > 0 || open.length === 0) return undefined;
  const starts = open.map((c) => c.next?.effectiveFrom);
  return starts.every((d): d is string => !!d) ? [...starts].sort()[0] : undefined;
}

/** Drawers since the cut-over with no closing entry, and ones closed but never reconciled. */
async function readDrawers(db: Admin, since: string, todayIso: string): Promise<{ noEntry: DrawerRef[]; notReconciled: DrawerRef[] }> {
  const rows = await allRows<{ id: string; status: string; business_day: string }>((a, b) =>
    db.from("drawer_sessions").select("id, status, business_day").in("status", ["closed", "reconciled", "verified"]).gte("business_day", since).order("id").range(a, b),
  );
  const finished = rows.filter((r) => r.status !== "closed");
  const entries = await chunkedIn<string, { source_ref: string }>(finished.map((r) => tillCloseSourceRef(r.id)), async (chunk, from, to) => {
    const { data, error } = await db.from("gl_journals").select("source_ref").in("source_ref", chunk).in("status", ["draft", "posted"]).order("id").range(from, to);
    if (error) throw new Error(error.message);
    return (data ?? []) as { source_ref: string }[];
  });
  const have = new Set(entries.map((e) => e.source_ref));
  const refs = (list: typeof rows) => list.map((r) => ({ id: r.id, day: r.business_day })).sort((x, y) => x.day.localeCompare(y.day));
  return {
    noEntry: refs(finished.filter((r) => !have.has(tillCloseSourceRef(r.id)))),
    notReconciled: refs(rows.filter((r) => r.status === "closed" && daysBetween(r.business_day, todayIso) >= DRAWER_RECONCILE_DAYS)),
  };
}

async function readPayeesToSetUp(db: Admin, todayIso: string): Promise<string[]> {
  const [rules, history] = await Promise.all([loadVendorRules(db), loadPastCharges(db, todayIso)]);
  if (!rules.ok) throw new Error(rules.error);
  if (!history.ok) throw new Error(history.error);
  return payeesToSetUp(history.value, rules.value).map((p) => p.payee);
}

async function readPayrollSetup(db: Admin) {
  const [schedule, people, banked] = await Promise.all([
    loadPaySchedule(db),
    loadPayrollHubFacts(db),
    // A count only: the account numbers never leave the database.
    db.from("employees").select("id", { count: "exact", head: true }).eq("active", true).not("bank_account_number", "is", null),
  ]);
  if (banked.error) throw new Error(banked.error.message);
  return {
    scheduleSet: schedule !== null,
    activeEmployees: people.activeEmployees,
    missingPay: people.missingPayNames,
    missingW4: people.missingW4Names,
    withoutBank: people.activeEmployees - (banked.count ?? 0),
  };
}

/** Payday to payday, with the holiday rule applied. Payroll here starts 2027-01-01. */
async function readPaydays(db: Admin, todayIso: string): Promise<{ past: string[]; next: string | null } | null> {
  const s = await loadPaySchedule(db);
  if (!s) return null;
  const from = todayIso > PAYROLL_STARTS ? todayIso : PAYROLL_STARTS;
  const days = planPeriods(s, PAYROLL_STARTS, `${Number(from.slice(0, 4)) + 1}-02-01`).map((p) => p.payDate).filter((d) => d >= PAYROLL_STARTS);
  return { past: days.filter((d) => d <= todayIso), next: days.find((d) => d >= from) ?? null };
}

async function readPayrollRates(db: Admin, todayIso: string) {
  const days = await readPaydays(db, todayIso);
  if (!days?.next) return { payday: null, missing: [], note: null };
  const load = await loadRateRegistry();
  if (!load.ok) throw new Error(load.message);
  const ready = payDateReadiness(days.next, load.registry);
  return { payday: days.next, missing: ready.rates.filter((r) => !r.onFile).map((r) => r.label), note: load.note };
}

async function readPayrollMoney(db: Admin, todayIso: string): Promise<Pick<BooksHealthFacts, "payRuns" | "payrollPayments">> {
  const [days, owing] = await Promise.all([readPaydays(db, todayIso), loadPayrollOwing(todayIso, db)]);
  if (!owing.ok) throw new Error(owing.error);
  // A run paid a day or two off the schedule (a holiday, a late start) still covers its payday.
  const covered = (d: string) => owing.value.runs.some((r) => Math.abs(daysBetween(r.payDate, d)) <= 3);
  const open = openObligations(owing.value.obligations);
  const say = (o: Obligation): PaymentDue => ({ label: KIND_SPEC[o.kind].label, forWhat: o.forWhat, dueDate: o.dueDate, cents: o.remainingCents, how: KIND_SPEC[o.kind].how });
  return {
    payRuns: { nextPayday: days?.next ?? null, missing: (days?.past ?? []).filter((d) => !covered(d)) },
    payrollPayments: { late: open.late.map(say), due: open.due.map(say) },
  };
}

/** Only the two sets of books that take daily entries. */
const CLOSING_BOOKS: readonly string[] = ["greenway", "atm"];

async function readOpenMonths(since: string, todayIso: string) {
  const out: { books: string; month: string; drafts: number }[] = [];
  for (let year = Number(since.slice(0, 4)); year <= Number(todayIso.slice(0, 4)); year += 1) {
    const res = await listPeriods(year);
    if (!res.ok) throw new Error(res.message);
    for (const p of res.rows) {
      if (p.status !== "open" || !CLOSING_BOOKS.includes(p.entityCode)) continue;
      if (p.endDate < since || daysBetween(p.endDate, todayIso) <= CLOSE_AFTER_DAYS) continue;
      out.push({ books: p.entityCode, month: p.startDate.slice(0, 7), drafts: p.drafts });
    }
  }
  return out.sort((a, b) => a.month.localeCompare(b.month) || b.books.localeCompare(a.books));
}

/** GW-109. A replacement carries the same reference, so a reference with only reversed entries is unanswered. */
async function readReversedOpen(db: Admin): Promise<{ examples: string[]; count: number }> {
  type Row = { source_ref: string; journal_no: number | null; memo: string };
  const gone = await allRows<Row>((a, b) =>
    db.from("gl_journals").select("source_ref, journal_no, memo").eq("status", "reversed").not("source_kind", "in", "(manual,reversal)").not("source_ref", "is", null).order("id").range(a, b),
  );
  const refs = [...new Set(gone.map((r) => r.source_ref))];
  const alive = await chunkedIn<string, { source_ref: string }>(refs, async (chunk, from, to) => {
    const { data, error } = await db.from("gl_journals").select("source_ref").in("source_ref", chunk).in("status", ["draft", "posted"]).neq("source_kind", "reversal").order("id").range(from, to);
    if (error) throw new Error(error.message);
    return (data ?? []) as { source_ref: string }[];
  });
  const have = new Set(alive.map((r) => r.source_ref));
  const open = new Map(gone.filter((r) => !have.has(r.source_ref)).map((r) => [r.source_ref, r]));
  return { count: open.size, examples: [...open.values()].slice(0, 3).map((r) => `#${r.journal_no ?? "?"} ${r.memo}`.slice(0, 70)) };
}

/** GW-108. Which tax payments the books have, by the return they paid. */
async function readSalesTaxPayments(db: Admin, booksStart: string, todayIso: string) {
  const rows = await allRows<{ source_ref: string }>((a, b) =>
    db.from("gl_journals").select("source_ref").in("status", ["draft", "posted"]).or("source_ref.like.excise-remit:%,source_ref.like.dor-remit:%").order("id").range(a, b),
  );
  return taxPaymentsMissing({ todayIso, booksStart, refs: rows.map((r) => r.source_ref), liqDue: liqDueDate, dorDue: dorDueDate });
}

export async function getBooksHealth(): Promise<BooksHealthReport> {
  const db = createSupabaseAdminClient();
  const todayIso = pacificToday();

  const [trialBalance, chartFlags, drafts, conversion, refused, manifests, intercompanyOpen, preview, tax] = await Promise.all([
    safe(() => readTrialBalance(db)),
    safe(() => readChartFlags(db)),
    safe(() => readDrafts(db)),
    safe(() => readConversion(db)),
    safe(async () => (await readUnbooked(db)).refused),
    safe(() => listUnbilledManifests(500)),
    safe(() => readIntercompanyOpen(db)),
    safe(() => previewOpeningInventory("greenway")),
    loadTaxRateReport(),
  ]);

  const since = "cutoverDate" in conversion ? conversion.cutoverDate : "2026-11-01";
  const [unmatchedBank, drawers, payees, payrollSetup, payrollRates, payrollMoney, openMonths, staffTabs, ccrs, reversedOpen, cashOnHand, refundGaps, correctionGaps, accessoryGaps, salesTaxPayments, unreconciled] = await Promise.all([
    safe(() => readUnmatchedBank(db, since)),
    safe(() => readDrawers(db, since, todayIso)),
    safe(() => readPayeesToSetUp(db, todayIso)),
    safe(() => readPayrollSetup(db)),
    safe(() => readPayrollRates(db, todayIso)),
    safe(() => readPayrollMoney(db, todayIso)),
    safe(() => readOpenMonths(since, todayIso)),
    safe(() => readStaffTabs(db, since)),
    safe(() => readCcrs()),
    safe(() => readReversedOpen(db)),
    safe(() => readCashOnHand(db, trialBalance, todayIso)),
    safe(() => readRefundDaysWithoutEntry(db, todayIso)),
    safe(() => readCorrectionDaysWithoutEntry(db, todayIso)),
    safe(() => readAccessoryGaps(db)),
    // An unread start date must not be replaced by a guess here.
    "error" in conversion ? Promise.resolve(conversion) : safe(() => readSalesTaxPayments(db, since, todayIso)),
    "error" in conversion ? Promise.resolve(conversion) : safe(() => readUnreconciled(db, since, todayIso)),
  ]);

  const facts: BooksHealthFacts = {
    todayIso,
    trialBalance,
    chartFlags,
    drafts,
    unmatchedBank,
    unreconciled,
    refundDaysMissing: "error" in refundGaps ? refundGaps : { days: refundGaps.map((g) => g.day), totalCents: refundGaps.reduce((s, g) => s + g.refundCents, 0) },
    correctionDaysMissing: correctionGaps,
    accessoryGaps,
    refusedSales: "error" in refused ? refused : { count: refused.length, totalCents: refused.reduce((s, r) => s + r.totalCents, 0) },
    unbilledManifests: "error" in manifests ? manifests : { count: manifests.length, examples: manifests.slice(0, 3).map((m) => `${m.vendor || "vendor"} ${m.manifestNumber}`) },
    intercompanyOpen,
    staffTabs,
    ccrs,
    reversedOpen,
    shelf:
      "error" in preview
        ? preview
        : !preview.ok
          ? { error: preview.message }
          : !preview.plan.ok
            ? { error: `the shelf could not be valued: ${preview.plan.message}` }
            : { shelfCents: preview.plan.totalInventoryCents, openingPosted: preview.worksheetPosted },
    taxRates:
      "error" in tax
        ? tax
        : {
            level: tax.level,
            problems: [
              ...tax.checks.filter((c) => c.level !== "ok").map((c) => `${c.label}: ${c.message}`),
              ...tax.problems.map((p) => p.message),
            ],
            waitUntil: taxWaitUntil(tax),
          },
    cutover: conversion,
    drawers,
    payeesToSetUp: payees,
    payrollSetup,
    payrollRates,
    payRuns: "error" in payrollMoney ? payrollMoney : payrollMoney.payRuns,
    payrollPayments: "error" in payrollMoney ? payrollMoney : payrollMoney.payrollPayments,
    salesTaxPayments,
    openMonths,
    cashOnHand,
  };
  return buildBooksHealth(facts);
}
