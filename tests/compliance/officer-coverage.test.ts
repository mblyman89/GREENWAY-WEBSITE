/** GW-101: officers ESD does not cover. No state unemployment tax, everything else unchanged. */
import { readFileSync } from "node:fs";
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

const { __runOfficerCoverageCoreTests } = await import("@/lib/payroll/officer-coverage-core");
const { loadOfficerCoverage } = await import("@/lib/payroll/officer-coverage-store");
const { computePayRunLine } = await import("@/lib/payroll/pay-run-core");
const { payRunRatesOn } = await import("@/lib/payroll/net-pay-ui-core");
const { emptyAccumulator } = await import("@/lib/payroll/ytd-core");
const { buildWaQuarter } = await import("@/lib/payroll/wa-quarterly-core");
const { build5208bWorksheet } = await import("@/lib/payroll/esd-5208-worksheet-core");
const { buildEsdUpload } = await import("@/lib/payroll/esd-upload-store");

const read = (p: string) => readFileSync(p, "utf8");
const context = {
  ...payRunRatesOn("2026-12-24").context,
  stateUnemploymentRateMilliPct: 1_000, sutaRateNoticeDocumentId: "n1",
  lniEmployeeRateMilliCentsPerHour: 10_000, lniEmployerRateMilliCentsPerHour: 10_000, lniRiskClassCode: "6411", lniRateNoticeDocumentId: "n2",
} as Parameters<typeof computePayRunLine>[0]["context"];
const line = (officerNotCovered?: boolean, over: object = {}) =>
  computePayRunLine({
    input: {
      employeeId: "e1", employeeName: "Dana Reed", grossWagesCents: 200_000, hundredthHours: 8_000, timesheetRefusals: [], w4OnFile: null,
      payFrequency: "biweekly", ytd: emptyAccumulator("e1", 2026).wages, orders: [], voluntaryDeductions: [], workweeksInPeriod: 2, officerNotCovered,
    },
    context: { ...context, ...over },
  });

const suta = (l: ReturnType<typeof line>) => (l.taxes!.suta.ok ? l.taxes!.suta.value : null);

beforeEach(() => {
  st.db = new FakePostgrest();
});

describe("the paycheck", () => {
  it("runs its own checks", () => expect(__runOfficerCoverageCoreTests().failed).toBe(0));

  it("no answer, or covered, is the same check as before", () => {
    expect(line(false).taxes).toEqual(line().taxes);
    expect(suta(line())!.employerCents).toBeGreaterThan(0);
  });

  it("not covered: $0.00 of state unemployment, and nothing else moves", () => {
    const on = line().taxes!;
    const off = line(true).taxes!;
    expect(suta(line(true))).toMatchObject({ employerCents: 0, sutaTaxableCents: 0, officerNotCovered: true });
    expect(off.futa).toEqual(on.futa);
    expect(off.pfml).toEqual(on.pfml);
    expect(off.waCares).toEqual(on.waCares);
    expect(off.lni).toEqual(on.lni);
    expect(line(true).netPayCents).toBe(line().netPayCents);
  });

  it("a failed read stops the pay run instead of meaning nobody answered", async () => {
    st.db.before = () => ({ status: 500, body: { message: "down" } });
    expect((await loadOfficerCoverage("2027-01-08")).readFailed).toContain("down");
    expect(read("src/lib/payroll/pay-run-store.ts")).toContain("loadOfficerCoverage(");
  });
});

describe("the Washington quarter", () => {
  const person = (id: string, wagesCents: number, officerNotCovered = false) => ({
    subjectId: id, displayName: id, wagesCents, esdTaxableWagesCents: officerNotCovered ? 0 : wagesCents, pfmlTaxableWagesCents: wagesCents,
    hours: 100, officerNotCovered,
  });
  const quarter = (officer: boolean) => {
    const r = buildWaQuarter({
      quarter: { year: 2026, quarter: 2 },
      rates: {
        sutaUiMilliPct: 370, sutaEafMilliPct: 30, pfmlTotalMilliPct: 1_130, pfmlEmployeeShareMilliPct: 71_430, waCaresMilliPct: 580,
        lniEmployeeMilliCentsPerHour: 16_445, lniEmployerMilliCentsPerHour: 39_485,
      },
      pfml: { employerOwesEmployerShare: false, determinedAverageHeadcount: 10 },
      subjects: [person("officer", 900_000, officer), person("staff", 600_000)],
    });
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.value;
  };

  it("the officer is off the unemployment report and still on the other three", () => {
    const all = quarter(false);
    const q = quarter(true);
    expect(q.wageDetail.map((w) => w.subjectId)).toEqual(["staff"]);
    expect(q.grossWagesCents).toBe(600_000);
    expect(q.headcount).toBe(2);
    expect(q.esdHeadcount).toBe(1);
    expect(q.allWagesCents).toBe(1_500_000);
    expect(q.pfmlWaCaresTotalCents).toBe(all.pfmlWaCaresTotalCents);
    expect(q.totalHours).toBe(all.totalHours);
    expect(JSON.stringify(q.lines)).toContain("1 officer is left off this report");
    expect(() => build5208bWorksheet(q)).not.toThrow();
  });
});

describe("the ESD files", () => {
  it("the officer is left out of the unemployment file and kept in the Paid Leave file", async () => {
    const rows = (t: string) => st.db.rows(t);
    for (const t of ["employee_documents", "sick_leave_ledger", "sick_leave_requests"]) rows(t);
    rows("payroll_runs").push({ id: "r1", pay_date: "2027-01-08", status: "posted", gl_journal_id: "j1" });
    rows("gl_journals").push({ id: "j1", status: "posted" });
    ["officer", "staff"].forEach((id, i) => {
      rows("employees").push({ id, full_name: id, w2_last_name: id, w2_first_name_and_initial: "Pat", w2_name_suffix: null, ssn_full: `40000000${i + 1}`, soc_code: "41-2031", date_of_birth: "1980-01-02", wa_cares_exempt: false });
      rows("payroll_run_lines").push({ id: `l${i}`, run_id: "r1", employee_id: id, employee_name: id, gross_pay_cents: 100_000, cash_tips_cents: 0, wa_suta_wages_cents: i === 0 ? 0 : 100_000, wa_pfml_wages_cents: 100_000, lni_hundredth_hours: 8_000, wa_suta_excluded: i === 0 });
    });
    const file = async (kind: "eams_unemployment" | "paid_leave") => {
      const r = await buildEsdUpload(kind as Parameters<typeof buildEsdUpload>[0], { year: 2027, quarter: 1 });
      if (!r.ok) throw new Error(JSON.stringify(r));
      return r.csv.toLowerCase();
    };
    const eams = await file("eams_unemployment");
    expect(eams).toContain("staff");
    expect(eams).not.toContain("officer");
    expect(await file("paid_leave")).toContain("officer");
  });
});

describe("the save", () => {
  it("is owner only, and the table can only be added to", () => {
    const actions = read("src/app/admin/books/payroll-rates/actions.ts");
    expect(actions.slice(actions.indexOf("saveOfficerCoverageAction"))).toContain("requireBooksAccess()");
    const sql = read("supabase/migrations/0409_officer_coverage.sql");
    expect(sql).toContain("enable row level security");
    expect(sql).toMatch(/grant select, insert on (table )?public\.payroll_officer_coverage to service_role/);
    expect(sql).not.toMatch(/drop table|delete from|truncate/i);
  });
});
