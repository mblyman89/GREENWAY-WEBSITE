/**
 * GW-143: undo a payroll nobody was paid from, and count each payroll once.
 *
 * The audit's own tests: "post, reverse, repost counts once" and "a saved run
 * that was never posted is not on the 941, and the screen says so".
 * The REAL stores over the REAL postgrest-js client against FakePostgrest. Only
 * the ledger's own functions are stood in for, by ones that answer as they do.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest, type Row } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest, role: "owner", postFails: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/reports/timezone", async (orig) => ({ ...((await orig()) as object), pacificToday: () => "2027-01-20" }));
vi.mock("@/lib/auth/session", () => ({ requireStaff: async () => ({ profile: { id: OWNER, role: st.role } }) }));
const client = async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
  return {
    from: (t: string) => pg.from(t),
    rpc: async (fn: string, a: Record<string, string>) => {
      if (fn === "gl_reverse_journal") {
        const waiting = rows("gl_journals").find((j) => j.reverses === a.p_journal_id && j.status === "draft");
        if (waiting) return { data: waiting.id, error: null };
        const id = `rev-${rows("gl_journals").length}`;
        const of = rows("gl_journals").find((j) => j.id === a.p_journal_id)!;
        rows("gl_journals").push({ id, status: "draft", reverses: a.p_journal_id, source_kind: "reversal", source_ref: of.source_ref, journal_date: of.journal_date });
        return { data: id, error: null };
      }
      if (fn === "ach_file_void") {
        rows("ach_files").find((f) => f.id === a.p_file_id)!.status = "voided";
        return { data: "payroll", error: null };
      }
      throw new Error(`unexpected rpc ${fn}`);
    },
  };
};
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
      return { from: (t: string) => pg.from(t), rpc: async (fn: string, a: Record<string, string>) => (await client()).rpc(fn, a) };
    },
  };
});
vi.mock("@/lib/supabase/books-client", () => ({ createBooksClient: () => client() }));
vi.mock("@/lib/accounting/approval-service", () => ({
  discardDraft: async (id: string) => {
    st.db.tables.set("gl_journals", rows("gl_journals").filter((j) => j.id !== id));
    // The foreign key is "on delete set null".
    for (const r of rows("payroll_runs")) if (r.gl_journal_id === id) r.gl_journal_id = null;
    return { ok: true, message: "gone" };
  },
  approveAndPostJournal: async (id: string) => {
    if (st.postFails) return { ok: false, message: "the period is closed." };
    const j = rows("gl_journals").find((r) => r.id === id)!;
    j.status = "posted";
    rows("gl_journals").find((r) => r.id === j.reverses)!.status = "reversed";
    return { ok: true, message: "posted" };
  },
}));

const { voidPayrollRun } = await import("@/lib/accounting/payroll-void-service");
const { saveComputedPayRun } = await import("@/lib/payroll/pay-run-persist-store");
const { __fixturePayRunLine } = await import("@/lib/payroll/pay-run-persist-core");
const { loadForm941 } = await import("@/lib/payroll/form-941-store");
const { loadPayrollOwing } = await import("@/lib/payroll/payroll-payment-store");
const { rebuildYtdFromLines } = await import("@/lib/payroll/ytd-store");
const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
const { payTag } = await import("@/lib/payroll/pay-run-tabs-core");
const { __runPayrollVoidTests } = await import("@/lib/payroll/payroll-void-core");
const { __runRunsInBooksTests } = await import("@/lib/payroll/runs-in-books-core");

const P1 = "aaaaaaaa-0000-4000-8000-000000000001";
const DANA = "bbbbbbbb-0000-4000-8000-000000000001";
const OWNER = "cccccccc-0000-4000-8000-000000000001";
const FILE = "dddddddd-0000-4000-8000-000000000001";
const PAYDAY = "2027-01-08";
const rows = (t: string) => st.db.rows(t) as Row[];
const run = (id: string) => rows("payroll_runs").find((r) => r.id === id)!;

async function save() {
  const r = await saveComputedPayRun({ periodId: P1, periodLabel: "Jan 8", payDateIso: PAYDAY, fingerprint: "f1", lines: [__fixturePayRunLine({ employeeId: DANA, employeeName: "Dana" })], actorId: OWNER });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.runId;
}
/** Post what was saved, the way gl_post_payroll_run stamps it. */
async function post(status = "posted") {
  const id = await save();
  const j = `j-${rows("gl_journals").length}`;
  rows("gl_journals").push({ id: j, status, source_kind: "payroll", source_ref: "payroll:greenway:1", journal_date: PAYDAY });
  Object.assign(run(id), { gl_journal_id: j, gl_content_fingerprint: "f1" });
  await rebuildYtdFromLines([DANA], 2027);
  return id;
}
const doVoid = (runId = P1, over: Partial<Parameters<typeof voidPayrollRun>[0]> = {}) => voidPayrollRun({ runId, reason: "Wrong hours for Dana", nobodyPaid: true, ...over });
async function wages941() {
  const r = await loadForm941({ year: 2027, quarter: 1 });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}
const ytdWages = () => Number(rows("payroll_ytd_accumulators").find((r) => r.employee_id === DANA)?.oasdi_wages_cents ?? 0);

beforeEach(() => {
  st.db = new FakePostgrest();
  st.role = "owner";
  st.postFails = false;
  for (const t of ["gl_journals", "gl_journal_lines", "gl_accounts", "payroll_run_lines", "payroll_ytd_accumulators", "ach_files", "filed_form_941_totals", "plaid_accounts", "plaid_transactions"]) rows(t);
  st.db.defaults.set("payroll_runs", () => ({ id: st.db.nextId(), status: "draft", gl_journal_id: null, gl_content_fingerprint: null }));
  st.db.uniques.push({ table: "payroll_ytd_accumulators", name: "ytd_one", columns: ["employee_id", "tax_year"] });
  rows("pay_periods").push({ id: P1, label: "Jan 8", start_date: "2026-12-21", end_date: "2027-01-03", pay_date: PAYDAY, status: "planned", tax_year: 2027 });
  rows("sick_leave_ledger").push(
    { id: "s1", employee_id: DANA, entry_kind: "usage", minutes: -480, pay_period_id: P1, paid_rate_milli_cents_per_hour: 2_000_000, paid_amount_cents: 16_000 },
    { id: "s2", employee_id: DANA, entry_kind: "accrual", minutes: 60, pay_period_id: P1 },
    { id: "s3", employee_id: DANA, entry_kind: "accrual", minutes: 60, pay_period_id: "other" },
  );
  rows("employee_product_loans").push(
    { id: "t1", employee_id: DANA, status: "deducted", settle_note: payTag(P1), settled_by: OWNER },
    { id: "t2", employee_id: DANA, status: "deducted", settle_note: payTag("other"), settled_by: OWNER },
  );
});

describe("GW-143", () => {
  it("the rules in the pure cores hold", () => {
    expect(__runPayrollVoidTests().failed).toBe(0);
    expect(__runRunsInBooksTests().failed).toBe(0);
  });

  it("post, void, post again: the 941 and the year count it once", async () => {
    await post();
    const once = await wages941();
    expect(once.runCount).toBe(1);
    const wages = ytdWages();
    expect(wages).toBeGreaterThan(0);

    expect(await doVoid()).toMatchObject({ ok: true, payDate: PAYDAY });
    expect(run(P1)).toMatchObject({ status: "void", updated_by: OWNER });
    expect(ytdWages()).toBe(0);

    const again = await post();
    expect(again).not.toBe(P1);
    expect(run(P1).status).toBe("void");
    expect((await wages941()).runCount).toBe(1);
    expect(ytdWages()).toBe(wages);
  });

  it("an entry reversed by hand leaves the return too, and the screen names it", async () => {
    await post();
    rows("gl_journals")[0].status = "reversed";
    const r = await wages941();
    expect(r.runCount).toBe(0);
    expect(r.leftOutRuns).toMatchObject([{ id: P1, payDate: PAYDAY, why: "its entry was reversed" }]);
  });

  it("a payroll saved but never posted is on no return, and the screen names it", async () => {
    await save();
    const r = await wages941();
    expect(r.runCount).toBe(0);
    expect(r.leftOutRuns).toHaveLength(1);
  });

  it("the payments page and the 941 see the same payrolls", async () => {
    await post();
    const db = createSupabaseAdminClient();
    const before = await loadPayrollOwing("2027-01-20", db);
    expect(before.ok && before.value.obligations.length).toBeGreaterThan(0);
    await doVoid();
    const after = await loadPayrollOwing("2027-01-20", db);
    expect(after.ok && after.value.obligations.length).toBe(0);
  });

  it("gives back this payday's sick days and tabs, and no other's", async () => {
    await post();
    await doVoid();
    expect(rows("sick_leave_ledger").find((r) => r.id === "s1")).toMatchObject({ pay_period_id: null, paid_amount_cents: null });
    expect(rows("sick_leave_ledger").map((r) => r.id)).toEqual(["s1", "s3"]);
    expect(rows("employee_product_loans")).toMatchObject([{ status: "open", settle_note: null }, { status: "deducted" }]);
  });

  it("throws away an entry nobody approved yet", async () => {
    await post("draft");
    expect((await doVoid()).ok).toBe(true);
    expect(rows("gl_journals")).toHaveLength(0);
    expect(run(P1).status).toBe("void");
  });

  it("stops half way without calling it void, and a second press finishes it", async () => {
    await post();
    st.postFails = true;
    const r = await doVoid();
    expect(r).toMatchObject({ ok: false });
    expect(r.message).toContain("not void yet");
    expect(run(P1).status).not.toBe("void");
    st.postFails = false;
    expect((await doVoid()).ok).toBe(true);
    // One payroll entry and one reversal, not two.
    expect(rows("gl_journals")).toHaveLength(2);
  });

  it("voids a bank file that was never sent, and refuses one that was", async () => {
    await post();
    rows("ach_files").push({ id: FILE, kind: "payroll", source_id: P1, status: "uploaded" });
    const before = JSON.stringify([...st.db.tables]);
    expect((await doVoid()).message).toContain("Timberland");
    expect(JSON.stringify([...st.db.tables])).toBe(before);
    rows("ach_files")[0].status = "released";
    expect((await doVoid()).ok).toBe(true);
    expect(rows("ach_files")[0].status).toBe("voided");
  });

  it("changes nothing for a filed quarter, a manager, or a read that fails", async () => {
    await post();
    const before = JSON.stringify([...st.db.tables]);
    st.role = "manager";
    expect((await doVoid()).message).toContain("Only the owner");
    st.role = "owner";
    st.db.before = (q) => (q.table === "ach_files" ? { status: 500, body: { message: "timed out" } } : undefined);
    expect((await doVoid()).message).toContain("nothing was changed");
    st.db.before = null;
    expect(JSON.stringify([...st.db.tables])).toBe(before);
    rows("filed_form_941_totals").push({ id: "x", tax_year: 2027, quarter: 1 });
    expect((await doVoid()).message).toContain("941-X");
    expect(run(P1).status).not.toBe("void");
  });
});
