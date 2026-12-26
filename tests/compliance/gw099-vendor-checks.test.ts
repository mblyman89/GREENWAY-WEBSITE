/**
 * GW-099: a paper check the bank paid is tied to the bills it paid, once, on the
 * day the bank paid it, and the vendor reports follow.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planVendorCheck, suggestBills, __runVendorCheckCoreTests, type OpenBill, type VendorCheckPlan } from "@/lib/accounting/vendor-check-core";
import { buildOpenBills, type ApLine } from "@/lib/accounting/reports/ap-core";
import { payeeFor } from "@/lib/accounting/reports/history-core";
import { planDiscard } from "@/lib/accounting/draft-discard-core";

const bill = (n: string, openCents: number, date = "2026-11-05"): OpenBill => ({ key: `manifest:${n}`, from: "books", vendor: "Grow Co", ref: n, date, openCents });
const billLine = (b: OpenBill, no: number): ApLine => ({ journal_date: b.date!, journal_no: no, source_ref: b.key, memo: `Bill \u2014 ${b.vendor} \u2014 invoice INV-${b.ref}`, description: null, debit_cents: 0, credit_cents: b.openCents });
const paidLines = (p: VendorCheckPlan, no: number): ApLine[] =>
  p.lines.filter((l) => l.accountCode === "30000").map((l) => ({ journal_date: p.journalDate, journal_no: no, source_ref: p.sourceRef, memo: p.memo, description: l.description, debit_cents: l.amountCents, credit_cents: 0 }));
const plan = (r: ReturnType<typeof planVendorCheck>) => { if (!r.ok) throw new Error(r.message); return r.plan; };

describe("GW-099 paper checks", () => {
  it("runs its own checks", () => expect(__runVendorCheckCoreTests()).toBeGreaterThan(15));

  it("closes both bills when one check pays two, and payables fall by the check", () => {
    const a = bill("111", 10_000), b = bill("222", 25_000);
    const owed = [billLine(a, 1), billLine(b, 2)];
    expect(buildOpenBills(owed, "2026-12-31").openTotalCents).toBe(35_000);
    const p = plan(planVendorCheck({ transactionId: "t1", number: "7174", date: "2026-12-10", amountCents: 35_000 }, [a, b], "2026-11-01"));
    const after = buildOpenBills([...owed, ...paidLines(p, 3)], "2026-12-31");
    expect(after.openTotalCents).toBe(0);
    expect(after.ties).toBe(true);
    expect(after.docs.filter((d) => d.openCents !== 0)).toEqual([]);
  });

  it("dates a check typed in January by the December day the bank paid it", () => {
    const p = plan(planVendorCheck({ transactionId: "t1", number: "7174", date: "2026-12-30", amountCents: 10_000 }, [bill("111", 10_000)], "2026-11-01"));
    expect(p.journalDate).toBe("2026-12-30");
    expect(p.sourceRef).toBe("check-paid:t1");
  });

  it("takes a bill from Sage's list out of the opening balance, not out of a new bill", () => {
    const old: OpenBill = { key: "sage:V1|A9", from: "sage", vendor: "Grow Co", ref: "A9", date: null, openCents: 5_000 };
    const opening: ApLine = { journal_date: "2027-01-01", journal_no: 1, source_ref: "opening-balance:greenway", memo: "Opening", description: null, debit_cents: 0, credit_cents: 8_000 };
    const p = plan(planVendorCheck({ transactionId: "t2", number: "7180", date: "2027-01-05", amountCents: 5_000 }, [old], "2027-01-01"));
    const r = buildOpenBills([opening, ...paidLines(p, 2)], "2027-01-31");
    expect([r.openTotalCents, r.ties, r.docs.length]).toEqual([3_000, true, 1]);
  });

  it("suggests nothing when two bills or two checks could answer", () => {
    const c = { transactionId: "t1", number: "1001", date: "2026-11-12", amountCents: 100 };
    expect(suggestBills([c], [bill("1", 100), bill("2", 100)]).size).toBe(0);
    expect(suggestBills([c, { ...c, transactionId: "t2" }], [bill("1", 100)]).size).toBe(0);
  });

  it("names the vendor and check number in Payment History", () => {
    const p = plan(planVendorCheck({ transactionId: "t1", number: "7174", date: "2026-12-10", amountCents: 100 }, [bill("111", 100)], "2026-11-01"));
    expect(payeeFor({ no: 1, date: p.journalDate, kind: "bank", ref: p.sourceRef, memo: p.memo, lines: [] } as unknown as Parameters<typeof payeeFor>[0], [])).toEqual({ payee: "Grow Co", method: "Check #7174" });
  });

  it("can be thrown away as a draft, and files only drafts behind the books gate", () => {
    expect(planDiscard({ sourceKind: "bank", sourceRef: "check-paid:t1" } as Parameters<typeof planDiscard>[0]).ok).toBe(true);
    const svc = readFileSync("src/lib/accounting/vendor-check-service.ts", "utf8");
    expect(svc).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    expect(svc).toContain("submitJournal(");
    const act = readFileSync("src/app/admin/books/vendor-payments/actions.ts", "utf8");
    for (const f of ["fileVendorCheckAction", "fileSuggestedChecksAction"]) {
      const body = act.slice(act.indexOf(`function ${f}`), act.indexOf(`function ${f}`) + 900);
      expect(body).toMatch(/require\w+\(/);
      expect(body).toMatch(/audit/i);
    }
  });
});
