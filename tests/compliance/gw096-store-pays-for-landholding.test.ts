import { beforeEach, describe, expect, it, vi } from "vitest";

const single = vi.fn(async () => ({ ok: true, journalId: "j1", journalNo: null, status: "draft", outcome: "created", code: "GL_DRAFT_CREATED", message: "" }));
const pair = vi.fn(async () => ({ ok: true, code: "GL_INTERCOMPANY_OK", message: "", data: { half_a: { journal_id: "a", status: "draft", outcome: "created" }, half_b: { journal_id: "b", status: "draft", outcome: "created" } } }));
vi.mock("@/lib/accounting/posting-service", () => ({ submitJournal: single, submitIntercompanyPair: pair }));

const { recordBankExpenseLines } = await import("@/lib/accounting/bank-expense-service");
const { eventKindForSourceRef } = await import("@/lib/accounting/bank-match-service");
const { submitCompanyPlan } = await import("@/lib/accounting/related-company-service");
const { planLoanDraw, planLoanPayment } = await import("@/lib/accounting/loan-journal-core");
const { planAssetAcquisition } = await import("@/lib/accounting/fixed-asset-journal-core");
const { __fixtureVendorRule } = await import("@/lib/accounting/vendor-rule-core");

type Line = { accountCode: string; amountCents: number; costClass?: string };
const sum = (ls: Line[]) => ls.reduce((s, l) => s + l.amountCents, 0);
const due = (ls: Line[]) => sum(ls.filter((l) => l.accountCode === "36000"));
const sent = () => (pair.mock.calls as unknown as [{ linesA: Line[]; linesB: Line[]; entityA: string; entityB: string; sourceRefA: string; sourceRefB: string }][])[0][0];
const STORE = { accountId: "6048", role: "main", booksEntity: "greenway" };
const bank = (merchant: string, amountCents: number) => ({ transactionId: "t1", amountCents, date: "2026-12-18", merchantName: merchant, name: merchant, pending: false });

beforeEach(() => vi.clearAllMocks());

describe("GW-096: a bill the store pays for the landholding company", () => {
  // The bank's own words for each, read from the live feed 12/25/2026.
  it.each([["Puget Sound Energy", "70020"], ["Astound Broadband", "70020"], ["INTERNET ASTOUND TEL", "70020"], ["Waste Management", "70060"]])("%s becomes two balanced entries", async (merchant, account) => {
    const run = await recordBankExpenseLines([bank(merchant, 22461)], STORE);
    expect(run).toMatchObject({ recorded: 1, refused: 0 });
    expect(single).not.toHaveBeenCalled();
    const p = sent();
    expect([p.entityA, p.entityB]).toEqual(["greenway", "landholding"]);
    expect([sum(p.linesA), sum(p.linesB)]).toEqual([0, 0]);
    expect([due(p.linesA), due(p.linesB)]).toEqual([22461, -22461]);
    expect(p.linesB[0]).toMatchObject({ accountCode: account, amountCents: 22461, costClass: "separate_business" });
    expect(p.linesA.map((l) => l.accountCode).sort()).toEqual(["10200", "36000"]);
  });

  it("the bank line matches the store's half, and only that one", async () => {
    await recordBankExpenseLines([bank("Waste Management", 100)], STORE);
    expect(eventKindForSourceRef(sent().sourceRefA)).toEqual({ txn: "t1", kind: "vendor_payment" });
    expect(eventKindForSourceRef(sent().sourceRefB)).toBeNull();
  });

  it("the store's own bill stays one entry, and the ATM's bank fee stays with the ATM business", async () => {
    await recordBankExpenseLines([bank("Leafly", 500)], STORE);
    await recordBankExpenseLines([bank("ACCOUNT ANALYSIS CHARGE", 619)], { accountId: "6228", role: "atm", booksEntity: "atm" });
    expect(pair).not.toHaveBeenCalled();
    const calls = single.mock.calls as unknown as [{ entityCode: string; lines: Line[] }][];
    expect(calls.map((c) => c[0].entityCode)).toEqual(["greenway", "atm"]);
    expect(calls[1][0].lines[1].accountCode).toBe("10300");
  });

  it("a landholding rule the owner made applies to the store's account", async () => {
    const rules = [__fixtureVendorRule({ matchValue: "ROOF CO", account: "70030", entity: "landholding", costClass: "separate_business" })];
    await recordBankExpenseLines([bank("Roof Co", 900)], STORE, undefined, { rules });
    expect(sent().linesB[0].accountCode).toBe("70030");
  });
});

describe("GW-128: loans and equipment use the right company's bank", () => {
  const payment = { id: "p1", paidDate: "2026-12-01", amountCents: 1000, principalCents: 900, interestCents: 100, escrowCents: null, feesCents: null };
  const plan = (entityCode: "greenway" | "atm" | "landholding") => {
    const r = planLoanPayment({ entityCode, loanName: "Building", payment });
    if (!r.ok) throw new Error(r.message);
    return r.plan;
  };
  it("store 10200, ATM 10300", async () => {
    expect(plan("greenway").lines.at(-1)!.accountCode).toBe("10200");
    expect(plan("atm").lines.at(-1)!.accountCode).toBe("10300");
    await submitCompanyPlan(plan("atm"));
    expect(single).toHaveBeenCalledTimes(1);
    expect(pair).not.toHaveBeenCalled();
  });
  it("landholding payment, money in, and equipment are each a pair that nets to zero", async () => {
    const draw = planLoanDraw({ entityCode: "landholding", loanId: "l1", loanName: "Building", receivedOn: "2026-12-01", amountCents: 5000 });
    const asset = planAssetAcquisition({ entityCode: "landholding", assetTag: "ROOF-1", description: "Roof", propertyClass: "land", costCents: 700, acquiredOn: "2026-12-01", paidFrom: "bank" });
    for (const p of [plan("landholding"), draw.ok ? draw.plan : null, asset.ok ? asset.plan : null]) {
      pair.mockClear();
      expect((await submitCompanyPlan(p as never)).ok).toBe(true);
      const s = sent();
      expect(sum(s.linesA) + sum(s.linesB) + due(s.linesA) + due(s.linesB)).toBe(0);
      expect(s.linesB.every((l) => l.accountCode !== "10200")).toBe(true);
    }
    expect(single).not.toHaveBeenCalled();
  });
  it("equipment bought on credit never touches a bank", async () => {
    const r = planAssetAcquisition({ entityCode: "landholding", assetTag: "ROOF-1", description: "Roof", propertyClass: "land", costCents: 700, acquiredOn: "2026-12-01", paidFrom: "payable" });
    if (r.ok) await submitCompanyPlan(r.plan);
    expect(single).toHaveBeenCalledTimes(1);
  });
});
