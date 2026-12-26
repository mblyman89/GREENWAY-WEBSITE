/**
 * GW-149: the legal name typed at setup reaches the W-2 columns.
 * GW-150: an owner can be marked as an owner and his company-paid premium saved.
 *
 * The REAL store and actions over the REAL postgrest-js client.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest, status: null as number | null }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/accounting/books-access", () => ({ requireBooksAccess: vi.fn(async () => ({ profile: { id: "cccccccc-0000-4000-8000-000000000001" } })) }));
vi.mock("@/lib/auth/audit", () => ({ recordAudit: vi.fn(async () => {}) }));
vi.mock("@/lib/reports/timezone", async (orig) => ({ ...((await orig()) as object), pacificToday: () => "2027-01-05" }));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const f = (async (...a: Parameters<typeof fetch>) =>
        st.status ? new Response(JSON.stringify({ code: "57014", message: "canceling statement" }), { status: st.status }) : st.db.fetch(...a)) as typeof fetch;
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: f });
      return { from: (t: string) => pg.from(t) };
    },
  };
});

const { loadW2Board } = await import("@/lib/payroll/w2-identity-store");
const { saveOwnerLinkAction, savePremiumAction, saveW2NamesAction } = await import("@/app/admin/books/payroll-setup/w2-actions");
const { __runW2IdentityTests } = await import("@/lib/payroll/w2-identity-core");
const { recordAudit } = await import("@/lib/auth/audit");

const emp = (id: string, full_name: string, employment_status = "active") => ({
  id, full_name, employment_status, w2_first_name_and_initial: null, w2_last_name: null, w2_name_suffix: null, gl_shareholder_id: null,
});
const person = (id: string) => st.db.rows("employees").find((r) => r.id === id)!;
const premiums = () => st.db.rows("employee_scorp_health_premiums");
const prem = { employeeId: "e1", taxYear: 2027, amount: "7200.10", source: "insurer bills", companyPaid: true };

beforeEach(() => {
  st.db = new FakePostgrest();
  st.status = null;
  st.db.tables.set("employees", [emp("e1", "Dana Reed"), emp("e2", "Lee Cruz"), emp("e3", "Gone Person", "terminated")]);
  st.db.tables.set("gl_shareholders", [
    { id: "s1", name: "Owner A", ownership_milli_pct: 85000, active: true },
    { id: "s2", name: "Owner B", ownership_milli_pct: 2000, active: true },
  ]);
  st.db.tables.set("employee_scorp_health_premiums", []);
  vi.mocked(recordAudit).mockClear();
});

describe("W-2 names", () => {
  it("passes its pure self-tests", () => {
    expect(__runW2IdentityTests()).toEqual({ passed: 18, failed: 0 });
  });

  it("saves only the ticked rows, exactly as typed, and records the change", async () => {
    const res = await saveW2NamesAction([{ id: "e1", first: "Dana M", last: "Reed Jr.", suffix: "" }]);
    expect(res).toEqual({ ok: true, lines: ["1 name saved."] });
    expect(person("e1")).toMatchObject({ w2_first_name_and_initial: "Dana M", w2_last_name: "Reed", w2_name_suffix: "Jr", full_name: "Dana Reed" });
    expect(person("e2").w2_last_name).toBeNull();
    expect(recordAudit).toHaveBeenCalledTimes(1);
  });

  it("one bad name saves nothing at all", async () => {
    const res = await saveW2NamesAction([
      { id: "e1", first: "Dana", last: "Reed", suffix: "" },
      { id: "e2", first: "Lee", last: "", suffix: "" },
    ]);
    expect(res.ok).toBe(false);
    expect(res.lines.join(" ")).toContain("Lee Cruz");
    expect(person("e1").w2_last_name).toBeNull();
  });

  it("a failed read is said, never shown as an empty list", async () => {
    st.status = 500;
    const board = await loadW2Board();
    expect(board.ok).toBe(false);
    expect((await saveW2NamesAction([{ id: "e1", first: "Dana", last: "Reed", suffix: "" }])).ok).toBe(false);
  });

  it("people who left are not listed, and owners of 2% or less are not offered", async () => {
    const board = await loadW2Board();
    if (!board.ok) throw new Error(board.message);
    expect(board.value.people.map((p) => p.id)).toEqual(["e1", "e2"]);
    expect(board.value.owners.map((o) => o.id)).toEqual(["s1"]);
  });

  it("the setup form's save writes the legal name", () => {
    const src = readFileSync(join(__dirname, "../../src/lib/payroll/payroll-onboarding-store.ts"), "utf8");
    expect(src).toContain("readW2Name({ first: input.candidate.legalFirstName, last: input.candidate.legalLastName })");
    expect(src).toContain("const employeePatch: Record<string, string> = { ...legalName };");
  });

  it("the setup page shows both cards, or says why it cannot", () => {
    const src = readFileSync(join(__dirname, "../../src/app/admin/books/payroll-setup/page.tsx"), "utf8");
    expect(src).toContain("<NamesForW2Card board={w2.value} />");
    expect(src).toContain("<OwnerPremiumCard board={w2.value}");
    expect(src).toContain("{w2.message}");
  });
});

describe("the owner's health premium", () => {
  it("still makes a W-2 in a year the owner had no payday", async () => {
    Object.assign(person("e1"), { active: true, ssn_full: "123456789", w2_first_name_and_initial: "Dana", w2_last_name: "Reed", gl_shareholder_id: "s1", w2_void: false });
    premiums().push({ id: "p1", employee_id: "e1", tax_year: 2027, premium_cents: 720010, source_note: "insurer bills" });
    st.db.tables.set("company_profile", [{ suta_state_code: "WA", esd_account_number: "" }]);
    const { loadW2s } = await import("@/lib/payroll/form-w2-store");
    const { boxOf } = await import("@/lib/payroll/form-w2-core");
    const got = await loadW2s(2027);
    if (!got.ok) throw new Error(got.message);
    expect(got.forms).toHaveLength(1);
    expect(boxOf(got.forms[0], "1")?.amountCents).toBe(720010);
    expect(boxOf(got.forms[0], "3")?.amountCents).toBe(0);
    expect(got.employeesWithNoWages).toBe(2);
  });

  it("needs the owner marked first, then saves whole cents", async () => {
    expect((await savePremiumAction(prem)).ok).toBe(false);
    expect(premiums()).toHaveLength(0);
    expect((await saveOwnerLinkAction({ employeeId: "e1", shareholderId: "s1" })).ok).toBe(true);
    expect((await savePremiumAction(prem)).ok).toBe(true);
    expect(premiums()[0]).toMatchObject({ employee_id: "e1", tax_year: 2027, premium_cents: 720010, source_note: "insurer bills" });
  });

  it("saving the same year again corrects the row, never adds a second", async () => {
    await saveOwnerLinkAction({ employeeId: "e1", shareholderId: "s1" });
    await savePremiumAction(prem);
    await savePremiumAction({ ...prem, amount: "7300" });
    expect(premiums()).toHaveLength(1);
    expect(premiums()[0].premium_cents).toBe(730000);
  });

  it("refuses a premium he paid himself, and an owner of 2% or less", async () => {
    await saveOwnerLinkAction({ employeeId: "e1", shareholderId: "s1" });
    expect((await savePremiumAction({ ...prem, companyPaid: false })).ok).toBe(false);
    expect((await saveOwnerLinkAction({ employeeId: "e2", shareholderId: "s2" })).ok).toBe(false);
    expect(premiums()).toHaveLength(0);
  });

  it("the owner cannot be unmarked while a premium is on file", async () => {
    await saveOwnerLinkAction({ employeeId: "e1", shareholderId: "s1" });
    await savePremiumAction(prem);
    expect((await saveOwnerLinkAction({ employeeId: "e1", shareholderId: "" })).ok).toBe(false);
    expect(person("e1").gl_shareholder_id).toBe("s1");
  });
});
