/**
 * GW-142: a payday moved for a holiday, a final check, and a payroll this
 * system worked out itself. The REAL store over the REAL postgrest-js client.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest, type Row } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return { createSupabaseAdminClient: () => new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch }) };
});

const { evaluateRunGuardrails } = await import("@/lib/payroll/payroll-store");

const line = (id: string, run_id: string, net: number, over: Row = {}): Row => ({
  id, run_id, employee_id: "e1", employee_name: "Dana", net_pay_cents: net, gross_pay_cents: net, taxes_cents: 0, deductions_cents: 0,
  bank_routing: "021000021", bank_account_number: "123", bank_account_type: "checking", oasdi_wages_cents: net, ...over,
});

beforeEach(() => {
  st.db = new FakePostgrest();
  // Christmas 2027 is observed on Friday 12/24, so payday is Thursday 12/23: 13 days after 12/10.
  st.db.tables.set("payroll_runs", [
    { id: "old", pay_date: "2027-12-10", status: "submitted", gl_journal_id: "j0", source_document_id: null },
    { id: "new", pay_date: "2027-12-23", status: "draft", gl_journal_id: "j1", source_document_id: null },
  ]);
  st.db.tables.set("payroll_run_lines", [line("l0", "old", 90000), line("l1", "new", 91000)]);
  st.db.tables.set("pay_periods", [{ id: "p1", pay_date: "2027-12-10" }, { id: "p2", pay_date: "2027-12-23" }]);
  st.db.tables.set("gl_journals", [{ id: "j0", status: "posted" }, { id: "j1", status: "posted" }]);
});

const run = async () => (await evaluateRunGuardrails("new"))!;
const codes = async () => (await run()).report.findings.map((f) => f.code);

describe("GW-142", () => {
  it("a payday moved to Thursday passes, with nothing to upload", async () => {
    const r = await run();
    expect(r.report.findings).toEqual([]);
    expect(r.isPayRun).toBe(true);
  });

  it("a second payment that is not a payday on the calendar is refused", async () => {
    st.db.rows("pay_periods").pop();
    expect(await codes()).toEqual(["PERIOD_CADENCE", "EMPLOYEE_CADENCE"]);
    expect((await run()).report.canBeExtraCheck).toBe(true);
  });

  it("the same payday twice is refused, and no reason can release it", async () => {
    st.db.rows("payroll_runs")[0].pay_date = "2027-12-23";
    const { report } = await run();
    expect(report.hasHardBlock).toBe(true);
    expect(report.canBeExtraCheck).toBe(false);
  });

  it("a payroll that is not standing in the books still needs its source document", async () => {
    st.db.rows("gl_journals")[1].status = "reversed";
    expect(await codes()).toEqual(["SOURCE_DOCUMENT"]);
  });

  it("one line typed by hand means the whole run needs its source document", async () => {
    st.db.rows("payroll_run_lines").push(line("l2", "new", 5000, { employee_id: "e2", oasdi_wages_cents: null }));
    expect(await codes()).toEqual(["SOURCE_DOCUMENT"]);
  });

  it("an unread pay calendar stops the file", async () => {
    st.db.before = (req) => (req.url.pathname.endsWith("/pay_periods") ? { status: 500, body: { message: "down" } } : undefined);
    await expect(run()).rejects.toThrow(/pay calendar could not be read/);
  });
});
