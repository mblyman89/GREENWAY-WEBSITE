/**
 * GW-079: cash loaded into the ATM leaves the vault in the books, once.
 * The REAL service over the REAL postgrest-js client against FakePostgrest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest, pairs: [] as { ref: string; sourceRefA: string; journalDate: string; linesA: { accountCode: string; amountCents: number }[] }[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return { createSupabaseAdminClient: () => new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch }) };
});
vi.mock("@/lib/registers/store", () => ({ getRegister: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/accounting/posting-service", () => ({
  submitJournal: vi.fn(),
  submitIntercompanyPair: vi.fn(async (p: (typeof st.pairs)[number]) => {
    st.pairs.push(p);
    st.db.rows("gl_journals").push({ id: p.sourceRefA, source_ref: p.sourceRefA });
    return { ok: true, message: "drafted" };
  }),
}));

const { draftMissingAtmLoads } = await import("@/lib/accounting/cash-moves-service");
const { atmLoadsToDraft } = await import("@/lib/accounting/cash-moves-core");
const { buildBooksHealth } = await import("@/lib/accounting/books-health-core");

const load = (id: string, load_date: string, cents: number, at = `${load_date}T09:00:00Z`) => ({ id, load_date, loaded_at: at, cash_load_cents: cents });

beforeEach(() => {
  st.pairs.length = 0;
  st.db = new FakePostgrest();
  st.db.tables.set("gl_journals", []);
  st.db.tables.set("gl_conversion_config", [{ id: 1, cutover_date: "2026-11-01" }]);
  st.db.tables.set("atm_cash_loads", [load("a", "2026-12-01", 260_000), load("b", "2026-12-01", 260_000, "2026-12-01T18:00:00Z"), load("old", "2026-10-28", 316_000)]);
});

describe("GW-079 ATM loads", () => {
  it("drafts one pair per load since the cut-over, and nothing the second time", async () => {
    expect(await draftMissingAtmLoads()).toEqual({ drafted: 2, refused: 0, note: null });
    expect(st.pairs.map((p) => p.sourceRefA)).toEqual(["atm-load:2026-12-01:260000#1:greenway", "atm-load:2026-12-01:260000#2:greenway"]);
    expect(st.pairs[0].linesA.find((l) => l.accountCode === "10100")?.amountCents).toBe(-260_000);
    expect(await draftMissingAtmLoads()).toEqual({ drafted: 0, refused: 0, note: null });
    expect(st.pairs).toHaveLength(2);
  });
  it("GW-134: after the year-end step it never asks for a practice month", async () => {
    st.db.tables.set("gl_conversion_config", [{ id: 1, cutover_date: "2027-01-01" }]);
    expect(await draftMissingAtmLoads()).toEqual({ drafted: 0, refused: 0, note: null });
    expect(st.pairs).toHaveLength(0);
  });
  it("drafts nothing when the entries cannot be read", async () => {
    st.db.before = (r) => (r.table === "gl_journals" ? { status: 500, body: { message: "down" } } : undefined);
    const r = await draftMissingAtmLoads();
    expect(r.drafted).toBe(0);
    expect(r.note).toMatch(/could not be read/);
    expect(st.pairs).toHaveLength(0);
  });
  it("numbers same-day loads by time, whatever order they arrive in", () => {
    const rows = [load("z", "2026-12-02", 100, "2026-12-02T20:00:00Z"), load("y", "2026-12-02", 100, "2026-12-02T08:00:00Z")];
    expect(atmLoadsToDraft(rows, new Set(["atm-load:2026-12-02:100#1:greenway"]))).toEqual([{ loadDate: "2026-12-02", amountCents: 100, occurrence: 2 }]);
  });
});

describe("GW-079 Books Health", () => {
  const u = { error: "x" };
  const at = (cashOnHand: object) =>
    buildBooksHealth({
      todayIso: "2027-01-05", trialBalance: u, chartFlags: u, drafts: u, unmatchedBank: u, unreconciled: u, refusedSales: u, unbilledManifests: u, intercompanyOpen: u, shelf: u, taxRates: u,
      cutover: { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: true }, drawers: u, payeesToSetUp: u, payrollSetup: u, payrollRates: u, payRuns: u, payrollPayments: u, salesTaxPayments: u, openMonths: u,
      refundDaysMissing: u, correctionDaysMissing: u, accessoryGaps: u, staffTabs: u, reversedOpen: u, ccrs: u,
      cashOnHand: { vaultCents: 300_000, safeCountCents: 100_000, unsealedBagCents: 200_000, bagsToSeal: 0, oldestBag: null, atm: null, ...cashOnHand },
    }).checks.find((c) => c.key === "cash_on_hand")!;
  it("is green when the vault is the safe count plus the unsealed bags", () => expect(at({}).level).toBe("ok"));
  it("is red when the books hold cash that is not there", () => {
    const c = at({ vaultCents: 25_745_536 });
    expect(c.level).toBe("critical");
    expect(c.summary).toContain("$257,455.36");
  });
  it("allows card money still on its way to the ATM bank account", () => {
    const atm = { booksCents: 900_000, machineCents: 100_000, bankCents: 700_000, inTransitCents: 100_000 };
    expect(at({ atm }).level).toBe("ok");
    expect(at({ atm: { ...atm, inTransitCents: 0 } }).level).toBe("critical");
  });
});
