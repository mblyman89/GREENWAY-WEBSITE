/**
 * BA-14: a bank line pays off what a pay run left owing, and the 941 and 940 see it.
 *
 * Michael, verbatim: "If a task is lingering, help me fix it. Tell me where I
 * need to go, what I need to do and why."
 *
 * The REAL stores over the REAL postgrest-js client against FakePostgrest. Only
 * submitJournal is replaced, by one that answers the way gl_submit_journal does.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

type Line = { accountCode: string; amountCents: number };
type Sent = { sourceKind: string; sourceRef: string; journalDate: string; memo: string; lines: Line[] };
const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest, sent: [] as unknown[], today: "2027-01-20" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/reports/timezone", async (orig) => ({ ...((await orig()) as object), pacificToday: () => st.today }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
      return { from: (t: string) => pg.from(t), rpc: (fn: string, args: Record<string, unknown>) => pg.rpc(fn, args) };
    },
  };
});
vi.mock("@/lib/accounting/posting-service", () => ({
  submitJournal: vi.fn(async (j: Sent) => {
    if (st.db.rows("gl_journals").some((r) => r.source_ref === j.sourceRef)) {
      return { ok: true, journalId: "x", journalNo: null, status: "draft", outcome: "duplicate", code: "OK", message: "ok" };
    }
    st.sent.push(j);
    const id = `p${st.sent.length}`;
    st.db.rows("gl_journals").push({ id, source_kind: j.sourceKind, source_ref: j.sourceRef, journal_date: j.journalDate, status: "draft", memo: j.memo });
    j.lines.forEach((l, i) => st.db.rows("gl_journal_lines").push({ id: `${id}-${i}`, journal_id: id, account_id: `a-${l.accountCode}`, amount_cents: l.amountCents }));
    return { ok: true, journalId: id, journalNo: null, status: "draft", outcome: "created", code: "OK", message: "ok" };
  }),
}));

const { federalDepositsForQuarter, futaForYear, loadPayrollOwing, loadPayrollPaymentScreen, recordPayrollPayment } = await import("@/lib/payroll/payroll-payment-store");
const { alreadyExplained } = await import("@/lib/accounting/bank-expense-service");
const { eventKindForSourceRef } = await import("@/lib/accounting/bank-match-service");
const { loadForm940Filled } = await import("@/lib/payroll/form-940-facts-store");
const { loadForm941 } = await import("@/lib/payroll/form-941-store");
const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");

const rows = (t: string) => st.db.rows(t);
const sent = () => st.sent as Sent[];
const Q1 = { year: 2027, quarter: 1 } as const;
const read = (p: string) => readFileSync(p, "utf8");

function txn(id: string, name: string, cents: number, date: string) {
  rows("plaid_transactions").push({ transaction_id: id, account_id: "chk", amount_cents: cents, date, merchant_name: null, name, pending: false, removed: false, personal_finance_category_detailed: "GOVERNMENT_AND_NON_PROFIT_TAX_PAYMENT" });
}
function payRun(id: string, payDate: string) {
  rows("payroll_runs").push({ id, pay_date: payDate, gl_journal_id: `j-${id}`, status: "posted", label: null });
  rows("gl_journals").push({ id: `j-${id}`, source_kind: "payroll", source_ref: id, journal_date: payDate, status: "posted", memo: "" });
  rows("gl_journal_lines").push({ id: `l-${id}`, journal_id: `j-${id}`, account_id: "a-31300", amount_cents: -15_212 });
  rows("payroll_run_lines").push({
    id: `rl-${id}`, run_id: id, employee_id: "e1", employee_name: "Pat", net_pay_cents: 150_000, bank_routing: null, bank_account_number: null,
    gross_pay_cents: 200_000, oasdi_wages_cents: 200_000, medicare_wages_cents: 200_000, futa_wages_cents: 200_000, wa_suta_wages_cents: 200_000,
    federal_income_tax_cents: 14_700, oasdi_employee_cents: 12_400, medicare_employee_cents: 2_900, addl_medicare_employee_cents: 0,
    oasdi_employer_cents: 12_400, medicare_employer_cents: 2_900, futa_employer_cents: 1_200, wa_suta_employer_cents: 800,
    wa_pfml_employee_cents: 1_500, wa_cares_employee_cents: 1_160, wa_lni_employee_cents: 1_300, wa_pfml_employer_cents: 0, wa_lni_employer_cents: 3_100,
  });
}
/** 14,700 + 2 x 15,300 */
const DEPOSIT = 45_300;
const record = (over: Partial<Parameters<typeof recordPayrollPayment>[0]> = {}) =>
  recordPayrollPayment({ transactionId: "irs1", choice: "federal_941:2027-01-08", confirmation: "270712345", extraIsPenalty: false, ...over });

beforeEach(() => {
  st.db = new FakePostgrest();
  st.sent.length = 0;
  st.today = "2027-01-20";
  for (const t of ["gl_bank_matches", "plaid_transactions", "pay_periods"]) rows(t);
  rows("gl_entities").push({ id: "e-g", code: "greenway" });
  for (const code of ["10200", "31000", "31100", "31200", "31300", "41000", "71040", "75050"]) rows("gl_accounts").push({ id: `a-${code}`, code, name: code, active: true });
  rows("gl_conversion_config").push({ id: 1, cutover_date: "2026-11-01" });
  rows("plaid_accounts").push({ account_id: "chk", role: "main", books_entity: "greenway", active: true });
  payRun("r1", "2027-01-08");
  payRun("r2", "2027-01-22");
  txn("irs1", "USATAXPYMT IRS CCD", DEPOSIT, "2027-01-13");
});

describe("recording a payment", () => {
  it("suggests the payday the amount matches, and files one balanced draft", async () => {
    const screen = await loadPayrollPaymentScreen();
    if (!screen.ok) throw new Error(screen.error);
    expect(screen.value.waiting.map((w) => w.suggestion?.obligationId)).toEqual(["federal_941:2027-01-08"]);

    const r = await record();
    expect(r).toMatchObject({ ok: true, sourceRef: "payroll-payment:federal_941:2027-01-08:irs1" });
    expect(sent()).toHaveLength(1);
    expect(sent()[0].lines.map((l) => [l.accountCode, l.amountCents])).toEqual([["31100", 30_000], ["31200", 15_300], ["10200", -DEPOSIT]]);
    expect(sent()[0].memo).toContain("270712345");

    const after = await loadPayrollPaymentScreen();
    if (!after.ok) throw new Error(after.error);
    expect(after.value.waiting).toEqual([]);
    expect(after.value.obligations.find((o) => o.id === "federal_941:2027-01-08")?.status).toBe("paid");
  });

  it("refuses the same line twice", async () => {
    await record();
    expect((await record({ choice: "federal_941:2027-01-22" })).message).toContain("already has an entry");
    expect(sent()).toHaveLength(1);
  });

  it("asks about a penalty instead of guessing, then books it apart", async () => {
    rows("plaid_transactions")[0].amount_cents = DEPOSIT + 2_265;
    expect(await record()).toMatchObject({ ok: false, penaltyWouldFix: true });
    expect(sent()).toHaveLength(0);
    expect((await record({ extraIsPenalty: true })).ok).toBe(true);
    expect(sent()[0].lines).toContainEqual(expect.objectContaining({ accountCode: "75050", amountCents: 2_265 }));
  });

  it("will not file an ESD payment as L&I", async () => {
    txn("esd1", "ESD ACH 6 STATE OF WA-ESD CCD", 1_600, "2027-04-12");
    st.today = "2027-04-13";
    expect((await record({ transactionId: "esd1", choice: "wa_lni:2027Q1" })).ok).toBe(false);
    expect((await record({ transactionId: "esd1", choice: "wa_esd:2027Q1" })).ok).toBe(true);
  });

  it("reads child support from the pay run's own entry", async () => {
    const owing = await loadPayrollOwing();
    expect(owing.ok && owing.value.obligations.find((o) => o.id === "child_support:2027-01-08")?.owedCents).toBe(15_212);
  });

  it("a reversed payment gives the bank line back, and a reversed pay run owes nothing", async () => {
    await record();
    const db = createSupabaseAdminClient();
    const before = await alreadyExplained(db, ["irs1"]);
    expect(before.ok && before.value.has("irs1")).toBe(true);
    Object.assign(rows("gl_journals").find((j) => j.source_kind === "bank")!, { status: "reversed" });
    const after = await alreadyExplained(db, ["irs1"]);
    expect(after.ok && after.value.has("irs1")).toBe(false);
    Object.assign(rows("gl_journals").find((j) => j.id === "j-r2")!, { status: "reversed" });
    const owing = await loadPayrollOwing();
    expect(owing.ok && owing.value.runs.map((r) => r.payDate)).toEqual(["2027-01-08"]);
  });

  it("does nothing when a read fails", async () => {
    st.db.before = (q) => (q.table === "gl_journal_lines" ? { status: 500, body: { message: "down" } } : undefined);
    const r = await record();
    expect(r.ok).toBe(false);
    expect(r.message).toContain("Nothing was recorded");
    expect(sent()).toHaveLength(0);
  });

  it("the bank match knows what kind of payment it was", () => {
    expect(eventKindForSourceRef("payroll-payment:net_pay:2027-01-08:t")).toEqual({ txn: "t", kind: "payroll_funding" });
    expect(eventKindForSourceRef("payroll-payment:federal_941:2027-01-08:t")).toEqual({ txn: "t", kind: "tax_payment" });
  });
});

describe("the returns", () => {
  it("941 line 13 is what was recorded, and the missing payday is named", async () => {
    expect((await federalDepositsForQuarter(Q1)).cents).toBeNull();
    await record();
    const loaded = await loadForm941(Q1);
    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.deposits.cents).toBe(DEPOSIT);
    expect(loaded.deposits.unpaid.map((o) => o.target)).toEqual(["2027-01-22"]);
    expect((await federalDepositsForQuarter({ year: 2027, quarter: 2 })).unpaid).toEqual([]);
  });

  it("a failed read is said out loud, not shown as nothing deposited", async () => {
    st.db.before = (q) => (q.table === "gl_accounts" ? { status: 500, body: { message: "down" } } : undefined);
    const d = await federalDepositsForQuarter(Q1);
    expect(d.cents).toBeNull();
    expect(d.error).toContain("down");
  });

  it("940 Part 5 comes from the pay runs", async () => {
    expect(await futaForYear(2027)).toMatchObject({ error: null, depositedCents: null, quarterly: { q1Cents: 2_400, q2Cents: 0, q3Cents: 0, q4Cents: 0 } });
    expect((await futaForYear(2028)).quarterly).toBeNull();
  });

  describe("GW-152: the yearly 940 can be finished", () => {
    const codes = async () => {
      const f = await loadForm940Filled(2027);
      if (!f.ok) throw new Error(f.message);
      return f.result.ok ? [] : f.result.refusals.map((r) => r.code);
    };
    const line = async (l: string) => {
      const f = await loadForm940Filled(2027);
      if (!f.ok || !f.result.ok) throw new Error(JSON.stringify(f));
      return f.result.ret.lines.find((x) => x.line === l)!.amountCents;
    };
    beforeEach(async () => {
      st.today = "2028-01-10";
      rows("form_940_facts");
      rows("payroll_rate_notices").push({ agency: "esd", rate_year: 2027, revision: 1, total_rate: 400, part_a: 370, part_b: 30, notice_date: "2026-12-10", correction_reason: null, entered_at: "2026-12-20T00:00:00Z" });
      txn("esd1", "ESD ACH 6 STATE OF WA-ESD CCD", 1_600, "2027-04-12");
    });
    const facts = () => rows("form_940_facts").push({ tax_year: 2027, credit_reduction_milli_pct: 0, other_deposits_cents: 0 });

    it("a full year paid on time finishes with line 12 equal to line 8", async () => {
      expect((await record({ transactionId: "esd1", choice: "wa_esd:2027Q1" })).ok).toBe(true);
      facts();
      expect(await codes()).toEqual([]);
      expect(await line("12")).toBe(2_400);
      expect(await line("8")).toBe(2_400);
      expect(await line("14")).toBe(2_400);
    });

    it("a missing fact still stops the form and names it", async () => {
      expect(await codes()).toEqual(["CREDIT_REDUCTION_UNKNOWN", "DEPOSITS_UNKNOWN"]);
      facts();
      rows("payroll_rate_notices").length = 0;
      expect(await codes()).toEqual(["STATE_PAYMENTS_UNKNOWN", "EXPERIENCE_RATE_UNKNOWN"]);
    });

    it("does not finish before the year is over", async () => {
      facts();
      st.today = "2027-12-20";
      expect(await codes()).toEqual(["STATE_PAYMENTS_UNKNOWN"]);
    });

    it("a person with no state wages is asked about, never assumed", async () => {
      facts();
      for (const l of rows("payroll_run_lines")) l.wa_suta_wages_cents = 0;
      expect(await codes()).toEqual(["STATE_EXCLUSION_UNKNOWN"]);
    });

    it("GW-101: an officer left out of state unemployment. The staff's credit covers them, or line 10 says what is owed", async () => {
      facts();
      expect((await record({ transactionId: "esd1", choice: "wa_esd:2027Q1" })).ok).toBe(true);
      for (const l of rows("payroll_run_lines")) Object.assign(l, { wa_suta_wages_cents: 0, wa_suta_excluded: true });
      const staff = { ...rows("payroll_run_lines")[0], id: "rl-staff", employee_id: "e2", employee_name: "Staff", wa_suta_excluded: false, gross_pay_cents: 2_000_000, wa_suta_wages_cents: 2_000_000, futa_wages_cents: 700_000, futa_employer_cents: 4_200 };
      rows("payroll_run_lines").push(staff);
      expect(await codes()).toEqual([]);
      expect((await line("10")) ?? 0).toBe(0);
      expect(await line("12")).toBe(6_600); // 0.6% of $7,000 staff + $4,000 officer
      // $1,000 of staff pay earns too little credit: 5.4% x $5,000 = $270.00, less 5.03% x $1,000 = $50.30, less the $14.80 of the
      // $16.00 paid that counts (ESD's 0.03% administrative part does not).
      Object.assign(staff, { gross_pay_cents: 100_000, wa_suta_wages_cents: 100_000, futa_wages_cents: 100_000, futa_employer_cents: 600 });
      expect(await line("10")).toBe(20_490);
    });

    it("a failed read stops it and says so", async () => {
      facts();
      st.db.before = (q) => (q.table === "form_940_facts" ? { status: 500, body: { message: "down" } } : undefined);
      const f = await loadForm940Filled(2027);
      expect(f.ok).toBe(false);
      expect(!f.ok && f.message).toContain("down");
    });

    it("the save is gated and the table is locked down", () => {
      expect(read("src/components/admin/books/form-940-actions.ts")).toContain("await requireBooksAccess()");
      const sql = read("supabase/migrations/0408_form_940_facts.sql");
      expect(sql).toContain("enable row level security");
      expect(sql).toContain("grant select, insert, update on table public.form_940_facts to service_role;");
    });
  });
});

describe("the screen is wired", () => {
  it("is gated on the page and in the action, and reachable", () => {
    expect(read("src/app/admin/books/payroll-payments/page.tsx")).toContain("await requireBooksAccess()");
    expect(read("src/app/admin/books/payroll-payments/actions.ts")).toContain("await requireBooksAccess()");
    expect(read("src/components/admin/admin-nav-data.ts")).toContain('"/admin/books/payroll-payments"');
    expect(read("src/app/admin/payroll-center/page.tsx")).toContain('"/admin/books/payroll-payments"');
    for (const f of ["form-941", "form-941/sheet"]) expect(read(`src/app/admin/books/${f}/page.tsx`)).toContain("<MissingDepositsNote deposits=");
    for (const f of ["form-940", "form-940/sheet"]) expect(read(`src/app/admin/books/${f}/page.tsx`)).toContain("await loadForm940Filled(year)");
  });
});
