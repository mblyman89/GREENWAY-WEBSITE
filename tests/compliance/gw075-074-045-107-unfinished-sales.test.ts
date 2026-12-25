import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canFinishExpiredSale, classifyExceptionReason } from "@/lib/pos/exception-retry-core";
import { refundDaysWithoutEntry } from "@/lib/accounting/refund-catch-up-core";
import { sumReturnDeductions } from "@/lib/tax/return-deductions-core";
import { aggregateBox1Returns } from "@/lib/compliance/excise-return-core";
import { buildTaxMonths } from "@/lib/compliance/taxes-owed-core";

const read = (p: string) => readFileSync(p, "utf8");
const SYNC = read("src/lib/pos/sync-store.ts");
const GATE = read("src/lib/orders/completion-gate.ts");
const PARKED = 'Completion gate refused the synced sale: Sale blocked: "Shot" (expired 10/16/2026) is past the expiry date.';

describe("GW-075: a paid sale lands in the books and the owner is told", () => {
  it("the register hands the gate a callback; the back office does not", () => {
    expect(SYNC).toContain("onPaidProblem: (p) => paidProblems.push(p)");
    expect(GATE).toContain("if (blocked && !opts.onPaidProblem) return blocked;");
    expect(read("src/app/admin/orders/actions.ts")).not.toContain("onPaidProblem");
  });
  it("problems are written after the sale completed, on the order, in the audit log and to the owner", () => {
    const done = SYNC.indexOf('const completed = await setOrderStatus(order.id, "completed"');
    const note = SYNC.indexOf('action: "pos.paid_sale_problem"');
    expect(done).toBeGreaterThan(0);
    expect(note).toBeGreaterThan(done);
    expect(SYNC).toContain("`pos-paid-problem:${envelope.clientUuid}`");
    expect(SYNC).toContain("`pos-parked:${clientUuid}`");
  });
  it("only a built, paid sale parked for expired stock can be finished, never a recall, hours or limit", () => {
    const base = { status: "exception", eventType: "sale", orderId: "o", exceptionReason: PARKED };
    expect(canFinishExpiredSale(base)).toBe(true);
    for (const exceptionReason of ["Completion gate refused the synced sale: Sale blocked: recalled product", "Completion gate refused the synced sale: outside sales hours", "Completion gate refused the synced sale: over the limit", null]) {
      expect(canFinishExpiredSale({ ...base, exceptionReason })).toBe(false);
    }
    expect(canFinishExpiredSale({ ...base, orderId: null })).toBe(false);
    expect(canFinishExpiredSale({ ...base, status: "processed" })).toBe(false);
    expect(classifyExceptionReason(PARKED, { eventType: "sale", orderId: "o" }).managerRetry).toBe(false);
  });
  it("finishing runs the same gate, keeps the sale's own day, and is the owner's button", () => {
    const f = SYNC.slice(SYNC.indexOf("export async function finishExpiredParkedSale"), SYNC.indexOf("export type AutoRetryResult"));
    expect(f).toContain("await runCompletionGate(");
    expect(f).toContain("overridePermitted: false");
    expect(f).toContain("completedAtIso: replayCompletedAtIso(raw.occurred_at");
    const act = read("src/app/admin/registers/exceptions/actions.ts");
    expect(act).toMatch(/"finish_paid"\) \{\s+const done = isOwner/);
  });
});

describe("GW-074 / GW-045: the morning job catches up refunds and unbooked sales", () => {
  it("finds finished days with no entry, once", () => {
    const ev = [{ day: "2026-11-02", refundCents: 4000 }, { day: "2026-12-26", refundCents: 100 }];
    expect(refundDaysWithoutEntry(ev, new Set(), "2026-12-26").map((d) => d.day)).toEqual(["2026-11-02"]);
    expect(refundDaysWithoutEntry(ev, new Set(["refunds:2026-11-02"]), "2026-12-26")).toEqual([]);
  });
  it("the daily route runs it, with the owner's own functions", () => {
    expect(read("src/app/api/cron/ach-bank-watch/route.ts")).toContain("await catchUpBooks()");
    const s = read("src/lib/accounting/refund-catch-up-service.ts");
    expect(s).toContain("draftRefundsForDay(d.day)");
    expect(s).toContain("repostUnbooked({ max: 40 })");
  });
});

describe("GW-107: refunds come off the DOR figures like they do off the LIQ-1295", () => {
  const row = { refundMinor: 4000, soldForMinor: 4000, salesTaxMinor: 254, exciseMinor: 1012, saleType: "RecreationalRetail", saleDay: "2026-12-05", returnMonth: "2026-12" };
  it("a full refund takes the same base off both returns", () => {
    expect(sumReturnDeductions([row]).baseMinor).toBe(aggregateBox1Returns([row]).returnsMinor);
  });
  it("a partial refund is flagged, not deducted", () => {
    const d = sumReturnDeductions([{ ...row, refundMinor: 2000 }]);
    expect([d.baseMinor, d.salesTaxMinor, d.partialCount]).toEqual([0, 0, 1]);
  });
  it("one reader feeds both", () => {
    expect(read("src/lib/reports/wa-tax.ts")).toContain("readReturnsForTax(");
    const x = read("src/lib/compliance/excise-return.ts");
    expect(x).toContain("readReturnsForTax(");
    expect(x).not.toContain('.from("customer_returns")');
  });
  it("what is owed goes down and the money check does not move", () => {
    const m = { month: "2026-11", label: "Nov 2026", exciseTaxMinor: 370000, salesTaxMinor: 93000, stateSalesTaxMinor: 65000, localSalesTaxMinor: 28000, totalBaseMinor: 1000000, cannabisBaseMinor: 1000000, nonCannabisBaseMinor: 0, orders: 100, returns: { salesTaxMinor: 254, exciseTaxMinor: 1012 } };
    const [c] = buildTaxMonths({ months: [m], taken: [{ month: "2026-11", takenMinor: 1463000, lines: 100 }], done: {}, todayIso: "2026-12-05" });
    expect(c!.totalOwedMinor).toBe(463000 - 1266);
    expect(c!.gapMinor).toBe(0);
  });
});
