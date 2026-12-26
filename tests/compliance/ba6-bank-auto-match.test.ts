import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  ATM_SETTLE_LAG_DAYS,
  atmSettleTerminal,
  pairAtmSettlements,
  pairSweeps,
  parseSweepRef,
  type AtmSettleEntry,
  type AutoBankLine,
  type SweepEntry,
} from "@/lib/accounting/bank-auto-match-core";

const settle = (id: string, date: string, surcharge: number, dispensed: number, matchedTransactionId: string | null = null): AtmSettleEntry => ({
  journalId: id,
  journalDate: date,
  sourceRef: `atm-settle:HG26499:${date}`,
  inLegsCents: [surcharge, dispensed].filter((v) => v > 0),
  matched: matchedTransactionId ? [{ transactionId: matchedTransactionId, cents: surcharge }] : [],
});
const line = (id: string, role: string, date: string, amountCents: number, name = "DLY SETTLE MVNT - HG26499 CCD", matched = false): AutoBankLine => ({
  transactionId: id,
  role,
  date,
  amountCents,
  name,
  matched,
});

describe("BA-6 ATM settled days", () => {
  it("reads the terminal from the ref, refuses anything else", () => {
    expect(atmSettleTerminal("atm-settle:hg26499:2026-11-01")).toBe("HG26499");
    expect(atmSettleTerminal("till-close:abc")).toBeNull();
    expect(atmSettleTerminal("atm-settle:HG26499")).toBeNull();
  });

  it("matches the surcharge line to the entry and the dispensed line to its own leg", () => {
    const r = pairAtmSettlements([settle("j1", "2026-11-01", 19250, 730000)], [
      line("t-disp", "atm", "2026-11-02", -730000),
      line("t-sur", "atm", "2026-11-02", -19250),
    ]);
    expect(r.pairs).toEqual([
      { journalId: "j1", transactionId: "t-sur", eventKind: "atm_vault" },
      { journalId: "j1", transactionId: "t-disp", eventKind: "atm_vault" },
    ]);
    // With the surcharge already matched, only the dispensed line is new.
    expect(pairAtmSettlements([settle("j1", "2026-11-01", 19250, 730000, "t-sur")], [
      line("t-disp", "atm", "2026-11-02", -730000), line("t-sur", "atm", "2026-11-02", -19250, undefined, true),
    ]).pairs.map((p) => p.transactionId)).toEqual(["t-disp"]);
  });

  it("never pairs a wrong sign, a wrong terminal, an early line or one past the window", () => {
    const e = [settle("j1", "2026-11-10", 1000, 0)];
    expect(pairAtmSettlements(e, [line("a", "atm", "2026-11-11", 1000)]).pairs).toEqual([]); // money out
    expect(pairAtmSettlements(e, [line("b", "atm", "2026-11-11", -1000, "DLY SETTLE MVNT - ZZ999 CCD")]).pairs).toEqual([]);
    expect(pairAtmSettlements(e, [line("c", "atm", "2026-11-09", -1000)]).pairs).toEqual([]); // before the day
    expect(pairAtmSettlements(e, [line("d", "atm", `2026-11-${10 + ATM_SETTLE_LAG_DAYS + 1}`, -1000)]).pairs).toEqual([]);
    expect(pairAtmSettlements(e, [line("e", "main", "2026-11-11", -1000)]).pairs).toEqual([]); // not the ATM account
  });

  it("uses each bank line once; equal days pair oldest first, deterministically", () => {
    const r = pairAtmSettlements([settle("j2", "2026-11-02", 500, 0), settle("j1", "2026-11-01", 500, 0)], [
      line("t2", "atm", "2026-11-03", -500),
      line("t1", "atm", "2026-11-02", -500),
    ]);
    expect(r.pairs.map((p) => `${p.journalId}=${p.transactionId}`)).toEqual(["j1=t1", "j2=t2"]);
  });

  it("an entry that is already matched keeps its line; a matched line is never reused", () => {
    const r = pairAtmSettlements([settle("j1", "2026-11-01", 500, 0, "t1"), settle("j2", "2026-11-01", 500, 0)], [
      line("t1", "atm", "2026-11-02", -500, undefined, true),
      line("t2", "atm", "2026-11-02", -500),
    ]);
    expect(r.pairs).toEqual([{ journalId: "j2", transactionId: "t2", eventKind: "atm_vault" }]);
    const r2 = pairAtmSettlements([settle("j3", "2026-11-01", 500, 0)], [line("t9", "atm", "2026-11-02", -500, undefined, true)]);
    expect(r2.pairs).toEqual([]);
  });
});

describe("BA-6 ATM sweeps", () => {
  it("parses the two halves of a sweep ref", () => {
    expect(parseSweepRef("atm-sweep:2026-11-02:6048:1722801#1:atm")).toEqual({ date: "2026-11-02", to: "6048", cents: 1722801, occurrence: 1, side: "atm" });
    expect(parseSweepRef("atm-sweep:2026-11-02:6048:1722801#1:greenway")?.side).toBe("greenway");
    expect(parseSweepRef("atm-load:2026-11-02:100#1:atm")).toBeNull();
    expect(parseSweepRef("atm-sweep:2026-11-02:6048:0#1:atm")).toBeNull();
  });

  it("matches the ATM half to money out of 6228 and the Greenway half to money into 6048", () => {
    const entries: SweepEntry[] = [
      { journalId: "ja", journalDate: "2026-11-02", sourceRef: "atm-sweep:2026-11-02:6048:1722801#1:atm", matchedTransactionId: null },
      { journalId: "jg", journalDate: "2026-11-02", sourceRef: "atm-sweep:2026-11-02:6048:1722801#1:greenway", matchedTransactionId: null },
    ];
    const lines = [
      line("out", "atm", "2026-11-02", 1722801, "TRANSFER FROM X6228 TO X6048"),
      line("in", "main", "2026-11-02", -1722801, "TRANSFER FROM X6228 TO X6048"),
    ];
    expect(pairSweeps(entries, lines)).toEqual([
      { journalId: "ja", transactionId: "out", eventKind: "own_transfer" },
      { journalId: "jg", transactionId: "in", eventKind: "own_transfer" },
    ]);
  });

  it("two identical transfers on one day pair one each; a distribution is an owner draw", () => {
    const e = (n: number): SweepEntry => ({ journalId: `j${n}`, journalDate: "2026-11-04", sourceRef: `atm-sweep:2026-11-04:6048:999500#${n}:atm`, matchedTransactionId: null });
    const p = pairSweeps([e(2), e(1)], [
      line("b", "atm", "2026-11-04", 999500, "TRANSFER FROM X6228 TO X6048"),
      line("a", "atm", "2026-11-04", 999500, "TRANSFER FROM X6228 TO X6048"),
    ]);
    expect(p.map((x) => `${x.journalId}=${x.transactionId}`)).toEqual(["j1=a", "j2=b"]);
    const d = pairSweeps(
      [{ journalId: "jd", journalDate: "2026-11-05", sourceRef: "atm-sweep:2026-11-05:3557:524250#1:atm", matchedTransactionId: null }],
      [line("x", "atm", "2026-11-05", 524250, "TRANSFER FROM X6228 TO X3557")],
    );
    expect(d).toEqual([{ journalId: "jd", transactionId: "x", eventKind: "owner_draw" }]);
  });

  it("refuses a different destination, amount, direction or a date far away", () => {
    const e: SweepEntry[] = [{ journalId: "j", journalDate: "2026-11-02", sourceRef: "atm-sweep:2026-11-02:6048:100#1:atm", matchedTransactionId: null }];
    expect(pairSweeps(e, [line("a", "atm", "2026-11-02", 100, "TRANSFER FROM X6228 TO X3557")])).toEqual([]);
    expect(pairSweeps(e, [line("b", "atm", "2026-11-02", 101, "TRANSFER FROM X6228 TO X6048")])).toEqual([]);
    expect(pairSweeps(e, [line("c", "atm", "2026-11-02", -100, "TRANSFER FROM X6228 TO X6048")])).toEqual([]);
    expect(pairSweeps(e, [line("d", "atm", "2026-11-20", 100, "TRANSFER FROM X6228 TO X6048")])).toEqual([]);
  });
});

describe("BA-6 wiring", () => {
  const svc = readFileSync("src/lib/accounting/bank-match-service.ts", "utf8");
  const health = readFileSync("src/lib/accounting/books-health.ts", "utf8");
  const core = readFileSync("src/lib/accounting/bank-auto-match-core.ts", "utf8");
  it("the existing Auto-match button runs the ATM pairing through the same SQL door", () => {
    const body = svc.slice(svc.indexOf("export async function autoMatchPosted"));
    expect(body).toContain("planAtmPairing(db)");
    expect(body).toContain('rpc("gl_post_bank_match"');
    expect(svc).not.toContain("createSupabaseAdminClient");
  });
  it("the core is pure", () => {
    expect(core).not.toMatch(/server-only|supabase|from "@\/lib\/supabase/);
  });
  it("Books Health does not count a dispensed-cash line its settled day explains", () => {
    expect(health).toContain("planAtmPairing(");
    expect(health).toContain("explained.has(t.transaction_id)");
  });
});
