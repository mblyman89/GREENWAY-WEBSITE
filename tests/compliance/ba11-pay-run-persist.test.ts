/**
 * BA-11: posting a pay run saves it, and the year is built from what was saved.
 *
 * Michael, verbatim: "Always reuse, never build duplicate logic."
 *
 * The REAL stores over the REAL postgrest-js client against FakePostgrest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
      return { from: (t: string) => pg.from(t), rpc: (fn: string, args: Record<string, unknown>) => pg.rpc(fn, args) };
    },
  };
});

const { saveComputedPayRun } = await import("@/lib/payroll/pay-run-persist-store");
const { __fixturePayRunLine } = await import("@/lib/payroll/pay-run-persist-core");
const { loadYtdBeforePayDate, rebuildYtdFromLines } = await import("@/lib/payroll/ytd-store");
const { savePayrollLines } = await import("@/lib/payroll/payroll-store");

const P1 = "aaaaaaaa-0000-4000-8000-000000000001";
const P2 = "aaaaaaaa-0000-4000-8000-000000000002";
const DANA = "bbbbbbbb-0000-4000-8000-000000000001";
const LEE = "bbbbbbbb-0000-4000-8000-000000000002";
const OWNER = "cccccccc-0000-4000-8000-000000000001";

const line = (id: string, name: string) => __fixturePayRunLine({ employeeId: id, employeeName: name });
const save = (o: Partial<Parameters<typeof saveComputedPayRun>[0]> = {}) =>
  saveComputedPayRun({ periodId: P1, periodLabel: "Jan 8", payDateIso: "2027-01-08", fingerprint: "f1", lines: [line(DANA, "Dana"), line(LEE, "Lee")], actorId: OWNER, ...o });
const rows = (t: string) => (st.db.tables.get(t) ?? []) as Record<string, unknown>[];

/** Give every saved run its entry in the books, as posting does (GW-143). */
const inBooks = () => {
  for (const r of rows("payroll_runs")) {
    r.gl_journal_id = `j-${r.id}`;
    if (!rows("gl_journals").some((j) => j.id === r.gl_journal_id)) rows("gl_journals").push({ id: r.gl_journal_id, status: "posted" });
  }
};

beforeEach(() => {
  st.db = new FakePostgrest();
  for (const t of ["gl_journals", "payroll_runs", "payroll_run_lines", "payroll_ytd_accumulators", "ach_files"]) st.db.tables.set(t, []);
  st.db.defaults.set("payroll_runs", () => ({ status: "draft", gl_journal_id: null, gl_content_fingerprint: null }));
});

describe("saving", () => {
  it("writes one run under the period's id and a full tax split per person", async () => {
    const r = await save();
    expect(r).toMatchObject({ ok: true, runId: P1, changedSincePosted: false });
    expect(rows("payroll_runs")).toHaveLength(1);
    expect(rows("payroll_runs")[0]).toMatchObject({ id: P1, total_net_cents: 150_000, total_gross_cents: 200_000, entry_count: 2 });
    expect(rows("payroll_run_lines").find((l) => l.employee_id === DANA)).toMatchObject({ oasdi_wages_cents: 100_000, federal_income_tax_cents: 10_914, wa_suta_employer_cents: 640 });
  });

  it("pressing Post twice leaves one set of rows", async () => {
    await save();
    await save();
    expect(rows("payroll_runs")).toHaveLength(1);
    expect(rows("payroll_run_lines")).toHaveLength(2);
  });

  it("a run already in the books with other figures is not touched", async () => {
    await save();
    Object.assign(rows("payroll_runs")[0], { gl_journal_id: "j1", gl_content_fingerprint: "old" });
    const before = JSON.stringify(rows("payroll_run_lines"));
    expect(await save({ lines: [line(DANA, "Dana")] })).toMatchObject({ ok: true, changedSincePosted: true, employeeIds: [] });
    expect(JSON.stringify(rows("payroll_run_lines"))).toBe(before);
  });

  it("somebody taken off the payroll loses their computed line and is still rebuilt", async () => {
    await save();
    const r = await save({ lines: [line(DANA, "Dana")] });
    expect(rows("payroll_run_lines")).toHaveLength(1);
    expect(r.ok && [...r.employeeIds].sort()).toEqual([DANA, LEE]);
  });
});

describe("the year", () => {
  it("counts only earlier paydays, so re-opening a posted payroll does not count itself", async () => {
    await save();
    inBooks();
    const same = await loadYtdBeforePayDate([DANA], "2027-01-08");
    expect(same.ok && same.value.get(DANA)?.wages.oasdiWagesCents).toBe(0);
    const next = await loadYtdBeforePayDate([DANA], "2027-01-22");
    expect(next.ok && next.value.get(DANA)?.wages.oasdiWagesCents).toBe(100_000);
  });

  it("starts at zero in a new year and ignores void runs", async () => {
    await save();
    await save({ periodId: P2, payDateIso: "2027-01-22" });
    inBooks();
    const nextYear = await loadYtdBeforePayDate([DANA], "2028-01-07");
    expect(nextYear.ok && nextYear.value.get(DANA)?.wages.oasdiWagesCents).toBe(0);
    rows("payroll_runs").find((r) => r.id === P2)!.status = "void";
    const feb = await loadYtdBeforePayDate([DANA], "2027-02-05");
    expect(feb.ok && feb.value.get(DANA)?.wages.oasdiWagesCents).toBe(100_000);
  });

  it("rebuilding twice lands on the same stored total", async () => {
    st.db.uniques.push({ table: "payroll_ytd_accumulators", name: "ytd_one", columns: ["employee_id", "tax_year"] });
    await save();
    inBooks();
    await rebuildYtdFromLines([DANA, LEE], 2027);
    expect(await rebuildYtdFromLines([DANA, LEE], 2027)).toEqual({ ok: true, value: 2 });
    expect(rows("payroll_ytd_accumulators")).toHaveLength(2);
    expect(rows("payroll_ytd_accumulators")[0]).toMatchObject({ tax_year: 2027, oasdi_wages_cents: 100_000 });
  });
});

describe("the ACH screen afterwards", () => {
  const typed = (net: number, taxes = 20_000) => [DANA, LEE].map((id) => ({ employeeId: id, employeeName: id === DANA ? "Dana" : "Lee", netPayCents: net, grossPayCents: 100_000, taxesCents: taxes, deductionsCents: 5_000, accountType: "checking" as const, routing: "325170628", accountNumber: "12345" }));

  it("saving bank details keeps the tax split", async () => {
    await save();
    const r = await savePayrollLines(P1, typed(75_000));
    expect(r).toMatchObject({ ok: true });
    expect(rows("payroll_run_lines")).toHaveLength(2);
    expect(rows("payroll_run_lines").every((l) => l.oasdi_wages_cents === 100_000 && !!l.bank_routing)).toBe(true);
  });

  it("refuses to change what was withheld", async () => {
    await save();
    const r = await savePayrollLines(P1, typed(74_999, 20_001));
    expect(r.ok).toBe(false);
    expect(rows("payroll_run_lines").every((l) => l.taxes_cents === 20_000)).toBe(true);
  });
});
