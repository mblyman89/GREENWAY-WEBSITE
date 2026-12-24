/**
 * BA-13: the ESD and L&I rates typed in from the notices reach every pay run.
 *
 * Michael, verbatim: "I have the new rates somewhere for esd and lni, I'll find
 * the notices and enter them into the system where they get entered."
 *
 * The REAL store over the REAL postgrest-js client against FakePostgrest.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({
  db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest,
  status: null as number | null,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/accounting/books-access", () => ({ requireBooksAccess: vi.fn(async () => ({ profile: { id: "cccccccc-0000-4000-8000-000000000001" } })) }));
vi.mock("@/lib/auth/audit", () => ({ recordAudit: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const f = (async (...a: Parameters<typeof fetch>) =>
        st.status ? new Response(JSON.stringify({ code: "57014", message: "canceling statement" }), { status: st.status }) : st.db.fetch(...a)) as typeof fetch;
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: f });
      return { from: (t: string) => pg.from(t), rpc: (fn: string, args: Record<string, unknown>) => pg.rpc(fn, args) };
    },
  };
});

const { loadRateNotices, loadRateRegistry, saveRateNotice, RATE_NOTICES_MIGRATION_MISSING } = await import("@/lib/payroll/rate-notice-store");
const { saveRateNoticeAction } = await import("@/app/admin/books/payroll-rates/actions");
const { __runRateNoticeCoreTests } = await import("@/lib/payroll/rate-notice-core");
const { payDateReadiness, payRunRatesOn } = await import("@/lib/payroll/net-pay-ui-core");
const { waResolveRates } = await import("@/lib/payroll/wa-quarterly-ui-core");
const { recordAudit } = await import("@/lib/auth/audit");

const T = "payroll_rate_notices";
const read = (p: string) => readFileSync(join(__dirname, "../..", p), "utf8");
const esd = { agency: "esd" as const, rateYear: 2027, total: "0.44", partA: "0.41", partB: "0.03", noticeDate: "2026-12-10", correctionReason: "", confirmed: false };
const lni = { ...esd, agency: "lni" as const, total: "0.57000", partA: "0.16500", partB: "0.40500" };

beforeEach(() => {
  st.db = new FakePostgrest();
  st.status = null;
  st.db.tables.set(T, []);
  st.db.uniques.push({ table: T, name: "payroll_rate_notices_revision_key", columns: ["agency", "rate_year", "revision"] });
  st.db.defaults.set(T, () => ({ entered_at: "2026-12-22T20:00:00Z" }));
  vi.mocked(recordAudit).mockClear();
});

describe("rate notices", () => {
  it("passes its pure self-tests", () => {
    expect(__runRateNoticeCoreTests().passed).toBeGreaterThanOrEqual(19);
  });

  it("typing both notices makes the first 2027 payday computable, and the numbers are the notice's", async () => {
    const before = await loadRateRegistry();
    if (!before.ok) throw new Error(before.message);
    expect(payRunRatesOn("2027-01-08", before.registry).missingRates).toHaveLength(3);
    expect(payDateReadiness("2027-01-08", before.registry).missingCount).toBe(5);

    expect((await saveRateNoticeAction(esd)).ok).toBe(true);
    expect((await saveRateNoticeAction(lni)).ok).toBe(true);
    const after = await loadRateRegistry();
    if (!after.ok) throw new Error(after.message);
    expect(payRunRatesOn("2027-01-08", after.registry).missingRates).toEqual([]);
    expect(payDateReadiness("2027-01-01", after.registry).canRun).toBe(true);
    const wa = waResolveRates(after.registry, "2027-03-31");
    expect(wa.ok && [wa.rates.sutaUiMilliPct, wa.rates.sutaEafMilliPct, wa.rates.lniEmployeeMilliCentsPerHour, wa.rates.lniEmployerMilliCentsPerHour]).toEqual([410, 30, 16_500, 40_500]);
    expect(recordAudit).toHaveBeenCalledTimes(2);
  });

  it("a correction keeps the old notice and puts the new one in force", async () => {
    await saveRateNoticeAction(esd);
    const fixed = { ...esd, total: "0.45", partA: "0.42" };
    expect((await saveRateNoticeAction(fixed)).ok).toBe(false);
    expect((await saveRateNoticeAction({ ...fixed, correctionReason: "misread the 2 as a 1" })).ok).toBe(true);
    expect(st.db.rows(T).map((r) => [r.revision, r.part_a])).toEqual([[1, 410], [2, 420]]);
    const r = await loadRateRegistry();
    const v = r.ok && r.registry.lookupValue("wa_suta_total", "2027-06-01", "milli_percent");
    expect(v && v.ok && v.value).toBe(450);
  });

  it("the server refuses what the screen refuses, and writes nothing", async () => {
    const r = await saveRateNoticeAction({ ...esd, total: "0.45" });
    expect(!r.ok && r.errors.join(" ")).toMatch(/two parts add to 0\.44%/);
    expect(st.db.rows(T)).toHaveLength(0);
  });

  it("two tabs saving the same revision: the second is told, nothing is overwritten", async () => {
    const n = { agency: "esd" as const, rateYear: 2027, revision: 1, totalRate: 440, partA: 410, partB: 30, noticeDate: "2026-12-10", correctionReason: null };
    expect((await saveRateNotice(n, "a")).ok).toBe(true);
    const second = await saveRateNotice({ ...n, partA: 400, totalRate: 430 }, "b");
    expect(!second.ok && second.message).toMatch(/another tab/);
    expect(st.db.rows(T)).toHaveLength(1);
  });

  it("before the migration the built-in rates still work and it says what to apply", async () => {
    st.db.missing.add(T);
    const r = await loadRateRegistry();
    expect(r.ok && r.note).toBe(RATE_NOTICES_MIGRATION_MISSING);
    expect(r.ok && payDateReadiness("2026-12-18", r.registry).canRun).toBe(true);
    expect((await saveRateNoticeAction(esd)).ok).toBe(false);
  });

  it("any other read failure stops the caller instead of falling back to the built-in rates", async () => {
    st.status = 400;
    expect((await loadRateNotices()).ok).toBe(false);
    expect((await loadRateRegistry()).ok).toBe(false);
  });

  it("every screen that computes from rates reads the notices", () => {
    for (const p of [
      "src/lib/payroll/pay-run-store.ts",
      "src/app/admin/books/net-pay/page.tsx",
      "src/app/admin/books/wa-quarterly/page.tsx",
      "src/app/admin/books/wa-quarterly/confirmation/page.tsx",
      "src/app/admin/books/wa-quarterly/sheet/page.tsx",
      "src/app/admin/books/payroll-rates/page.tsx",
    ]) expect(read(p), p).toContain("await loadRateRegistry()");
    expect(read("src/app/admin/books/payroll-setup/page.tsx")).toContain("rateRowsWithNotices(");
    expect(read("src/app/admin/books/payroll-rates/page.tsx")).toContain("await requireBooksAccess()");
  });

  it("the table can be read and added to, never edited", () => {
    const sql = read("supabase/migrations/0390_payroll_rate_notices.sql");
    expect(sql).toContain("grant select, insert on table public.payroll_rate_notices to service_role;");
    expect(sql).not.toMatch(/grant[^;]*(update|delete)/i);
  });
});
