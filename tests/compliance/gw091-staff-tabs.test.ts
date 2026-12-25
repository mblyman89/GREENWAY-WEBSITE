/**
 * GW-091 (staff tabs) and the tab half of GW-102 (taking them out of pay).
 *
 * The owner's words (0302): "keep track of these unpaid for products and then
 * deduct it from their pay if over n number of days old".
 *
 * The REAL stores over the REAL postgrest-js client against FakePostgrest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest, type Row } from "./helpers/fake-postgrest";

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

const { buildSaleJournal } = await import("@/lib/accounting/sale-journal-core");
const { buildRefundDayJournal } = await import("@/lib/accounting/refund-journal-core");
const { __runStaffTabJournalTests, tieStaffTabs } = await import("@/lib/accounting/staff-tab-journal-core");
const { postTab } = await import("@/lib/accounting/staff-tab-posting-service");
const { __runPayRunTabsTests, payTag, pickTabs, tabDeductions } = await import("@/lib/payroll/pay-run-tabs-core");
const { loadTabFacts, markTabsDeducted } = await import("@/lib/payroll/pay-run-tabs-store");
const { readSaleTab, settleEmployeeLoan } = await import("@/lib/pos/employee-loan-store");
const { tabRefundRule } = await import("@/lib/pos/employee-loan-core");
const { voidRefundMinor } = await import("@/lib/pos/void-sale-core");
const { buildDrawerFigure } = await import("@/lib/registers/drawer-figure-core");
const { splitRefunds } = await import("@/lib/registers/eod-sheet-core");

const SAM = "bbbbbbbb-0000-4000-8000-000000000001";
const PERIOD = "aaaaaaaa-0000-4000-8000-000000000001";
const loan = (id: string, over: Row = {}): Row => ({
  id,
  employee_id: SAM,
  order_id: `order-${id}`,
  amount_minor: 2_275,
  status: "open",
  taken_at: "2026-11-18T20:00:00Z",
  settled_at: null,
  settle_note: null,
  ack_text: "I authorize this deduction from my pay",
  ...over,
});

type Line = { account_code: string; amount_cents: number };
let entries: { ref: string; lines: Line[] }[] = [];
/** Journals already in the books: source ref -> account code -> cents. */
let journals: Record<string, Record<string, number>> = {};
let refuse = false;

beforeEach(() => {
  entries = [];
  journals = {};
  refuse = false;
  st.db = new FakePostgrest();
  st.db.tables.set("employees", [{ id: SAM, full_name: "Sam" }]);
  st.db.before = (r) => {
    if (r.table === "gl_submit_journal") {
      if (refuse) return { status: 500, body: { message: "database down" } };
      const b = r.body as { p_source_ref: string; p_lines: Line[] };
      const duplicate = b.p_source_ref in journals;
      if (!duplicate) {
        entries.push({ ref: b.p_source_ref, lines: b.p_lines });
        journals[b.p_source_ref] = Object.fromEntries(b.p_lines.map((l) => [l.account_code, l.amount_cents]));
      }
      return { status: 200, body: { outcome: duplicate ? "duplicate" : "posted", journal_id: "j", journal_no: 1, status: "draft" } };
    }
    if (r.table === "gl_journals" && r.method === "GET") {
      return {
        status: 200,
        body: Object.entries(journals).map(([ref, lines]) => ({
          id: ref,
          source_ref: ref,
          gl_journal_lines: Object.entries(lines).map(([code, amount_cents]) => ({ amount_cents, gl_accounts: { code } })),
        })),
      };
    }
  };
});
const on = (lines: Line[], code: string) => lines.filter((l) => l.account_code === code).reduce((s, l) => s + l.amount_cents, 0);

describe("GW-091 the sale", () => {
  it("A tab sale leaves till cash unchanged", () => {
    const r = buildSaleJournal({
      saleDate: "2026-12-05",
      orderRef: "o",
      posTotalCents: 3_575,
      tender: "employee_tab",
      lines: [{ categorySlug: "flower", quantity: 1, paidCents: 3_575, unitCostCentsTotal: 1_000 }],
    });
    if (r.kind !== "built") throw new Error("must build");
    expect(r.revenueJournal.lines.some((l) => l.accountCode === "10110")).toBe(false);
    expect(r.revenueJournal.lines.find((l) => l.accountCode === "12100")?.amountCents).toBe(3_575);
  });
  it("the register's record decides, the tab is the second witness, and a failed read is never cash", async () => {
    st.db.tables.set("pos_sale_events", [{ order_id: "a", payload: { paymentMethod: "employee_tab" } }, { order_id: "b", payload: { paymentMethod: "cash" } }]);
    st.db.tables.set("employee_product_loans", [loan("t", { order_id: "c" })]);
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    expect(await readSaleTab(admin, "a")).toEqual({ isTab: true, loan: null });
    expect(await readSaleTab(admin, "b")).toEqual({ isTab: false });
    expect(await readSaleTab(admin, "c")).toMatchObject({ isTab: true, loan: { id: "t" } });
    st.db.before = () => ({ status: 500, body: { message: "database down" } });
    await expect(readSaleTab(admin, "b")).rejects.toThrow("database down");
  });
});

describe("GW-091 the list and the books", () => {
  it("Receivable equals the open tabs list", async () => {
    // Two old tabs booked as till cash, one new one booked right.
    st.db.tables.set("employee_product_loans", [loan("a"), loan("b", { amount_minor: 4_550 }), loan("c", { amount_minor: 1_000 })]);
    journals = { "order-a": { "10110": 2_275 }, "order-b": { "10110": 4_550 }, "order-c": { "12100": 1_000 } };
    for (const id of ["a", "b", "c"]) expect((await postTab(id)).kind).not.toBe("failed");
    expect(entries.map((e) => e.ref)).toEqual(["employee-tab:a:owed", "employee-tab:b:owed"]);
    const books = Object.values(journals).reduce((s, j) => s + (j["12100"] ?? 0), 0);
    expect(tieStaffTabs({ openTabCents: 7_825, openAdvanceCents: 0, booksCents: books }).gapCents).toBe(0);
    // Pressing again books nothing.
    for (const id of ["a", "b", "c"]) await postTab(id);
    expect(entries).toHaveLength(2);
  });
  it("paid in cash goes to the safe, and an old tab is moved to money owed first", async () => {
    st.db.tables.set("employee_product_loans", [loan("a")]);
    journals = { "order-a": { "12100": 2_275 } };
    expect((await settleEmployeeLoan("a", "paid", null, null)).ok).toBe(true);
    expect((await postTab("a")).kind).toBe("posted");
    expect(entries).toHaveLength(1);
    expect(on(entries[0].lines, "10100")).toBe(2_275);
    expect(on(entries[0].lines, "12100")).toBe(-2_275);
    expect(on(entries[0].lines, "10110")).toBe(0);
  });
  it("forgiving an old till tab nets to a cost and no cash", async () => {
    st.db.tables.set("employee_product_loans", [loan("a", { status: "forgiven", settled_at: "2026-12-26T20:00:00Z", settle_note: "gift" })]);
    journals = { "order-a": { "10110": 2_275 } };
    await postTab("a");
    const all = entries.flatMap((e) => e.lines);
    expect(on(all, "12100")).toBe(0);
    expect(on(all, "10110")).toBe(-2_275);
    expect(on(all, "71070")).toBe(2_275);
  });
  it("a cash-paid tab from before the fix needs no entry, and a failure is said out loud", async () => {
    st.db.tables.set("employee_product_loans", [loan("a", { status: "paid", settled_at: "2026-11-27T20:00:00Z" }), loan("b")]);
    journals = { "order-a": { "10110": 2_275 }, "order-b": { "10110": 2_275 } };
    expect((await postTab("a")).kind).toBe("none");
    refuse = true;
    expect((await postTab("b")).kind).toBe("failed");
  });
});

describe("GW-091 voids and returns", () => {
  it("voiding an unpaid tab hands back no cash and clears what was owed", () => {
    expect(voidRefundMinor(3_575, true)).toEqual({ ok: true, refundMinor: 0 });
    expect(voidRefundMinor(3_575)).toEqual({ ok: true, refundMinor: 3_575 });
    const r = buildRefundDayJournal({
      businessDay: "2026-12-05",
      refunds: [{ source: "void", sourceId: "o", label: "Void", saleDay: "2026-12-05", refundCents: 3_575, paidFrom: "tab", lines: [{ categorySlug: "flower", paidCents: 3_575 }] }],
    });
    if (r.kind !== "journal") throw new Error(JSON.stringify(r));
    expect(r.journal.lines.find((l) => l.accountCode === "12100")?.amountCents).toBe(-3_575);
    expect(r.journal.lines.some((l) => l.accountCode === "10110" || l.accountCode === "10100")).toBe(false);
  });
  it("an unpaid tab is never refunded in cash; a paid one is", () => {
    // A tab sale whose tab record was never saved: still no cash came in.
    expect(tabRefundRule(null)).toBe("no_cash");
    const rule = (status: "open" | "paid" | "deducted" | "forgiven") => tabRefundRule({ status } as never);
    expect(rule("open")).toBe("no_cash");
    expect(rule("paid")).toBe("cash");
    expect(rule("deducted")).toBe("cash");
    expect(rule("forgiven")).toBe("blocked");
  });
  it("a tab void never blocks a drawer or the night sheet", () => {
    const refund = { source: "void" as const, sourceId: "o", refundMinor: 0, tabMinor: 3_575, paidFrom: null, drawerSessionId: null };
    const f = buildDrawerFigure({ sessionId: "d", openingMinor: 30_000, closingMinor: 30_000, dropsMinor: 0, saleEvents: [], dayRefunds: [refund], readsComplete: true });
    expect(f.blockers).toEqual([]);
    expect(f.overShortMinor).toBe(0);
    expect(splitRefunds([refund])).toMatchObject({ unattributedCount: 0, unattributedMinor: 0 });
  });
});

describe("GW-102 taking a tab out of pay", () => {
  const facts = async () => {
    const r = await loadTabFacts([SAM], "2027-01-08");
    expect(r.readFailed).toBeNull();
    return r.facts!;
  };
  const pick = async (periodId: string, payDateIso: string, alreadyPosted = false) => {
    const f = await facts();
    return pickTabs({ tabs: f.tabsByEmployee.get(SAM) ?? [], periodId, payDateIso, deductDays: f.deductDays, alreadyPosted, netCents: 50_000 });
  };
  it("comes out once: the same payday keeps it, the next one does not", async () => {
    st.db.tables.set("employee_product_loans", [loan("a"), loan("b", { status: "paid" })]);
    const first = await pick(PERIOD, "2027-01-08");
    expect(first.taken.map((t) => t.id)).toEqual(["a"]);
    const mark = { periodId: PERIOD, payDateIso: "2027-01-08", people: new Map([[SAM, first.taken]]), actorId: "me" };
    expect(await markTabsDeducted(mark)).toEqual({ ok: true });
    expect(st.db.rows("employee_product_loans")[0]).toMatchObject({ status: "deducted", settle_note: expect.stringContaining(payTag(PERIOD)) });
    expect((await pick(PERIOD, "2027-01-08", true)).taken.map((t) => t.id)).toEqual(["a"]);
    expect((await pick("another", "2027-01-22")).taken).toEqual([]);
  });
  it("a tab settled another way at the same moment stops the payday", async () => {
    st.db.tables.set("employee_product_loans", [loan("a")]);
    const first = await pick(PERIOD, "2027-01-08");
    st.db.rows("employee_product_loans")[0].status = "paid";
    expect((await markTabsDeducted({ periodId: PERIOD, payDateIso: "2027-01-08", people: new Map([[SAM, first.taken]]), actorId: "me" })).ok).toBe(false);
  });
  it("Sage paydays take nothing, and a failed read stops the run", async () => {
    st.db.tables.set("employee_product_loans", [loan("a")]);
    expect((await loadTabFacts([SAM], "2026-12-24")).facts!.tabsByEmployee.size).toBe(0);
    st.db.before = () => ({ status: 500, body: { message: "database down" } });
    expect((await loadTabFacts([SAM], "2027-01-08")).readFailed).toContain("database down");
  });
  it("the written permission travels with the deduction", () => {
    const [d] = tabDeductions([{ id: "a", employeeId: SAM, amountCents: 2_275, status: "open", takenDay: "2026-11-18", settleNote: null, ackText: "yes" }]);
    expect(d).toMatchObject({ amountCents: 2_275, writtenAuthorizationOnFile: true });
  });
});

it("pure self-tests", () => {
  expect(__runStaffTabJournalTests().failed).toBe(0);
  expect(__runPayRunTabsTests().failed).toBe(0);
});
