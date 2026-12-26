/**
 * BA-12: the owner's vendor rules decide the account, and an approved one posts.
 *
 * Michael, verbatim: "creating ways for me to match expenses to vendors and
 * their ledger accounts so future expenses can be auto booked. Like recurring
 * utilities".
 *
 * The REAL stores over the REAL postgrest-js client against FakePostgrest. Only
 * submitJournal is replaced, by one that answers the way gl_submit_journal does.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

type Sent = { sourceRef: string | null; autoPost?: boolean; journalDate: string; lines: { accountCode: string; amountCents: number }[] };
const st = vi.hoisted(() => ({
  db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest,
  sent: [] as unknown[],
  refuseAuto: null as string | null,
}));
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
vi.mock("@/lib/accounting/posting-service", () => ({
  submitJournal: vi.fn(async (j: Sent) => {
    if (j.autoPost && st.refuseAuto) return { ok: false, code: st.refuseAuto, message: "refused" };
    st.sent.push(j);
    st.db.rows("gl_journals").push({ id: `j${st.sent.length}`, source_kind: "bank", source_ref: j.sourceRef, status: "draft" });
    return { ok: true, journalId: `j${st.sent.length}`, journalNo: st.sent.length, status: j.autoPost ? "posted" : "draft", outcome: "created", code: "OK", message: "ok" };
  }),
}));

const { approveAutoPost, loadPastCharges, loadVendorRules, saveVendorRule, setVendorRuleActive } = await import("@/lib/accounting/vendor-rule-store");
const { codeOneBankLine, recordApprovedPayees, recordBankExpenses } = await import("@/lib/accounting/bank-expense-service");
const { pacificToday } = await import("@/lib/reports/timezone");

const OWNER = "cccccccc-0000-4000-8000-000000000001";
const today = pacificToday();
const ago = (d: number) => new Date(Date.parse(`${today}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
const rows = (t: string) => st.db.rows(t);
const sent = () => st.sent as Sent[];

function txn(id: string, name: string, cents: number, date: string, over: Record<string, unknown> = {}) {
  rows("plaid_transactions").push({
    transaction_id: id, account_id: "chk", amount_cents: cents, date, merchant_name: name, name, pending: false, removed: false,
    personal_finance_category_detailed: "RENT_AND_UTILITIES_INTERNET_AND_CABLE", ...over,
  });
}
const CARD = { personal_finance_category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" };
const astound = { matchKind: "merchant_exact" as const, payee: "Harbor Fiber", account: "73040", entity: "greenway" as const };
const approve = async (max = 30_000) => approveAutoPost((rows("gl_account_rules")[0] as { id: string }).id, 25, max, OWNER);

beforeEach(() => {
  st.db = new FakePostgrest();
  st.sent.length = 0;
  st.refuseAuto = null;
  for (const t of ["gl_account_rules", "gl_posting_templates", "gl_journals", "gl_bank_matches"]) rows(t);
  st.db.defaults.set("gl_account_rules", () => ({ times_applied: 0, last_applied_at: null }));
  rows("gl_entities").push({ id: "e-g", code: "greenway" }, { id: "e-a", code: "atm" });
  for (const [code, name] of [["73040", "Internet & Telephone"], ["70020", "Utilities"], ["76010", "Office Supplies"], ["41000", "Distributions"]]) {
    rows("gl_accounts").push({ id: `a-${code}`, code, name, active: true });
  }
  rows("gl_conversion_config").push({ id: 1, cutover_date: ago(100) });
  rows("plaid_accounts").push(
    { account_id: "chk", role: "main", books_entity: "greenway", active: true },
    { account_id: "shopcard", role: "credit", books_entity: "greenway", active: true },
    { account_id: "homecard", role: "credit", books_entity: "personal", active: true },
  );
  txn("t1", "HARBOR FIBER", 20_312, ago(61));
  txn("t2", "HARBOR FIBER", 20_343, ago(31));
  txn("t3", "HARBOR FIBER", 20_400, ago(1));
});

describe("saving a rule", () => {
  it("files that vendor's charges from then on, as drafts", async () => {
    expect((await recordBankExpenses("chk")).refused).toBe(3);
    expect(await saveVendorRule(astound, OWNER)).toMatchObject({ ok: true });
    const run = await recordBankExpenses("chk");
    expect(run).toMatchObject({ ok: true, recorded: 3, refused: 0, error: null });
    expect(sent().every((s) => !s.autoPost && s.lines[0].accountCode === "73040")).toBe(true);
    expect(run.outcomes[0]).toMatchObject({ kind: "recorded", rulePayee: "HARBOR FIBER", status: "draft" });
    expect(rows("gl_account_rules")[0]).toMatchObject({ times_applied: 3, entity_id: "e-g", source: "owner" });
  });

  it("saving the same vendor again changes the rule instead of adding one, and drops its approval", async () => {
    await saveVendorRule(astound, OWNER);
    expect((await approve()).ok).toBe(true);
    const r = await saveVendorRule({ ...astound, account: "70020" }, OWNER);
    expect(r.message).toContain("switched off");
    expect(rows("gl_account_rules")).toHaveLength(1);
    expect(rows("gl_posting_templates")[0]).toMatchObject({ is_active: false });
  });

  it("refuses a tax payee and writes nothing", async () => {
    expect((await saveVendorRule({ ...astound, payee: "Internal Revenue Service" }, OWNER)).ok).toBe(false);
    expect(rows("gl_account_rules")).toHaveLength(0);
  });

  it("a rule turned off stops filing and stops posting", async () => {
    await saveVendorRule(astound, OWNER);
    await approve();
    await setVendorRuleActive((rows("gl_account_rules")[0] as { id: string }).id, false);
    expect(rows("gl_posting_templates")[0]).toMatchObject({ is_active: false });
    expect((await recordBankExpenses("chk")).recorded).toBe(0);
  });
});

describe("automatic posting", () => {
  it("GW-098: a card refund from an approved payee waits as a draft and lowers the same expense", async () => {
    await saveVendorRule(astound, OWNER);
    await approve();
    rows("plaid_transactions").push({ ...rows("plaid_transactions")[0], transaction_id: "back", account_id: "shopcard", amount_cents: -20_312, date: ago(1) });
    const run = await recordBankExpenses("shopcard");
    expect(run).toMatchObject({ recorded: 1, refused: 0 });
    expect(run.outcomes[0]).toMatchObject({ status: "draft", note: expect.stringContaining("refund on the card") });
    expect(sent()[0].autoPost).toBeFalsy();
    expect(sent()[0].lines.map((l) => [l.accountCode, l.amountCents])).toEqual([["73040", -20_312], ["33000", 20_312]]);
  });

  it("asks to post only when there are two earlier charges to compare with", async () => {
    await saveVendorRule(astound, OWNER);
    await approve();
    await recordBankExpenses("chk");
    expect(Object.fromEntries(sent().map((s) => [s.sourceRef, s.autoPost === true]))).toEqual({ t1: false, t2: false, t3: true });
  });

  it("falls back to a draft, with the reason, when the database refuses", async () => {
    st.refuseAuto = "GL_AUTOPOST_OVER_CEILING";
    await saveVendorRule(astound, OWNER);
    await approve(100);
    const run = await recordBankExpenses("chk");
    expect(run.recorded).toBe(3);
    const o = run.outcomes.find((x) => x.transactionId === "t3");
    expect(o).toMatchObject({ kind: "recorded", status: "draft" });
    expect(o?.kind === "recorded" && o.note).toContain("Waiting for you");
  });

  it("the daily run touches approved vendors only, and nothing at all without one", async () => {
    txn("other", "SOMEBODY NEW", 5_000, ago(2));
    await saveVendorRule(astound, OWNER);
    expect(await recordApprovedPayees()).toEqual({ ok: true, filed: 0, drafts: 0, errors: [] });
    expect(sent()).toHaveLength(0);
    await approve();
    expect(await recordApprovedPayees()).toMatchObject({ ok: true, filed: 3, drafts: 2, errors: [] });
    expect(sent().map((s) => s.sourceRef).sort()).toEqual(["t1", "t2", "t3"]);
    expect(await recordApprovedPayees()).toMatchObject({ ok: true, filed: 0 });
  });
});

describe("lines that already have an answer", () => {
  it("skips a line matched to another entry", async () => {
    await saveVendorRule(astound, OWNER);
    rows("gl_bank_matches").push({ id: "m1", transaction_id: "t2", superseded_at: null });
    const run = await recordBankExpenses("chk");
    expect(run).toMatchObject({ recorded: 2, duplicates: 1 });
    expect(sent().map((s) => s.sourceRef)).not.toContain("t2");
  });

  it("writes nothing when it cannot tell what is already filed", async () => {
    await saveVendorRule(astound, OWNER);
    st.db.before = (r) => (r.table === "gl_bank_matches" ? { status: 500, body: { message: "down" } } : undefined);
    const run = await recordBankExpenses("chk");
    expect(run.ok).toBe(false);
    expect(run.error).toContain("Nothing was written");
    expect(sent()).toHaveLength(0);
  });
});

describe("whose card was paid", () => {
  it("shop card pays the card down, own card is a draw, and an unseen card is asked about", async () => {
    rows("plaid_transactions").length = 0;
    txn("p1", "PAYMENT CITI CARD ONLINE WEB", 650_766, ago(20), CARD);
    txn("p2", "PAYMENT CITI CARD ONLINE WEB", 120_000, ago(20), CARD);
    txn("p3", "SYNCHRONY BANK PAYMENT", 17_669, ago(20), CARD);
    txn("m1", "PAYMENT THANK YOU", -650_766, ago(19), { ...CARD, account_id: "homecard" });
    txn("m2", "PAYMENT THANK YOU", -120_000, ago(19), { ...CARD, account_id: "shopcard" });
    const run = await recordBankExpenses("chk");
    const to = Object.fromEntries(sent().map((s) => [s.sourceRef, s.lines[0].accountCode]));
    expect(to).toEqual({ "card-payment:p1": "41000", "card-payment:p2": "33000" });
    expect(run.outcomes.find((o) => o.transactionId === "p3")).toMatchObject({ kind: "refused", code: "CARD_NOT_IDENTIFIED", byHand: "personal" });
    expect((await codeOneBankLine("p3", "76010")).ok).toBe(false);
    expect((await codeOneBankLine("p3", "41000")).ok).toBe(true);
    expect(sent()[2]).toMatchObject({ sourceRef: "card-payment:p3" });
    expect(sent()[2].lines.map((l) => [l.accountCode, l.amountCents])).toEqual([["41000", 17_669], ["10200", -17_669]]);
  });
});

describe("GW-097: always personal", () => {
  const personal = { ...astound, account: "41000" };

  it("sends the next charge to owner draws as a draft, without the payee's name", async () => {
    expect(await saveVendorRule(personal, OWNER)).toMatchObject({ ok: true });
    expect(rows("gl_account_rules")[0]).toMatchObject({ cost_class: "none", account_id: "a-41000" });
    expect(await recordBankExpenses("chk")).toMatchObject({ recorded: 3, refused: 0 });
    expect(sent().every((j) => !j.autoPost && j.lines[0].accountCode === "41000")).toBe(true);
    expect(JSON.stringify(sent())).not.toMatch(/harbor/i);
    expect(JSON.stringify(sent()[0])).toContain("Personal (owner draw)");
  });

  it("cannot be set to post by itself", async () => {
    await saveVendorRule(personal, OWNER);
    expect((await approve()).ok).toBe(false);
    expect(rows("gl_posting_templates")).toHaveLength(0);
  });
});

describe("filing one line by hand", () => {
  it("files a draft once, and refuses the second time", async () => {
    expect((await codeOneBankLine("t1", "76010")).ok).toBe(true);
    expect(sent()[0]).toMatchObject({ sourceRef: "t1" });
    expect(sent()[0].autoPost).toBeFalsy();
    expect((await codeOneBankLine("t1", "70020")).message).toContain("already has an entry");
  });

  it("refuses taxes, old lines, withdrawn lines and accounts not offered", async () => {
    txn("irs", "INTERNAL REVENUE SERVICE", 9_000, ago(3));
    txn("old", "ACME", 9_000, ago(200));
    txn("gone", "ACME", 9_000, ago(3), { removed: true });
    for (const [id, a] of [["irs", "76010"], ["old", "76010"], ["gone", "76010"], ["t1", "10200"], ["nope", "76010"]]) {
      expect((await codeOneBankLine(id, a)).ok).toBe(false);
    }
    expect(sent()).toHaveLength(0);
  });
});

describe("reading everything", () => {
  it("reads past the 1,000-row page", async () => {
    for (let i = 0; i < 1100; i += 1) txn(`x${String(i).padStart(4, "0")}`, "ACME", 100, ago(5));
    expect((await recordBankExpenses("chk")).scanned).toBe(1103);
    const h = await loadPastCharges();
    expect(h.ok && h.value.length).toBe(1103);
  });

  it("a failed rule read is an error, never an empty list", async () => {
    st.db.before = (r) => (r.table === "gl_account_rules" ? { status: 500, body: { message: "down" } } : undefined);
    expect(await loadVendorRules()).toMatchObject({ ok: false });
  });
});
