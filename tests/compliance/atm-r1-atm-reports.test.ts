/**
 * ATM-R1 — the ATM business in the Reports Center.
 * Owner (verbatim, 2026-12-13): "Before we move on to payroll, I would like to
 * add the atm business activity to the reports and to make sure that the atm
 * is fully connected everywhere it needs to be to allow my viewing the atm
 * reports."
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  atmActivityToCsv,
  bookStateFor,
  buildAtmActivity,
  defaultAtmGroupBy,
  type AtmJournalFact,
  type AtmSettlementFact,
} from "@/lib/accounting/reports/atm-activity-core";
import { REPORT_CATALOG } from "@/lib/accounting/reports/report-catalog";
import { entityParams, reportEntity } from "@/lib/accounting/reports/report-period-core";
import { atmSettlementSourceRef } from "@/lib/atm/atm-posting-core";

const day = (d: string, sur: number | null, disp: number | null, trx = 10, wd = 8): AtmSettlementFact => ({
  settlementDate: d,
  terminalId: "HG26499",
  totalTrx: trx,
  withdrawalTrx: wd,
  dispensedCents: disp,
  surchargeCents: sur,
});
const j = (d: string, status: string, no: number): AtmJournalFact => ({ sourceRef: atmSettlementSourceRef("HG26499", d), status, journalNo: no });

const SETTLE = [
  day("2026-10-30", 1000, 40000), // Sage era
  day("2026-11-01", 1500, 50000), // booked
  day("2026-11-02", 2000, 60000), // draft
  day("2026-11-03", 2500, 70000), // not filed
  day("2026-11-04", null, 70000), // missing figure
  day("2026-12-01", 3000, 80000), // booked
];
const JOURNALS = [j("2026-11-01", "posted", 11), j("2026-11-02", "draft", 12), j("2026-12-01", "posted", 13)];
const LOADS = [
  { loadDate: "2026-11-01", cashLoadCents: 200000 },
  { loadDate: "2026-11-01", cashLoadCents: 50000 },
  { loadDate: "2026-12-02", cashLoadCents: 100000 },
  { loadDate: null, cashLoadCents: 999999 },
];
const INCOME = [
  { journal_date: "2026-11-01", debit_cents: 0, credit_cents: 1500 },
  { journal_date: "2026-12-01", debit_cents: 0, credit_cents: 3000 },
];

const build = (over: Partial<Parameters<typeof buildAtmActivity>[0]> = {}) =>
  buildAtmActivity({ settlements: SETTLE, loads: LOADS, journals: JOURNALS, incomeLines: INCOME, cutover: "2026-11-01", from: "2026-10-01", to: "2026-12-31", groupBy: "day", ...over });

describe("ATM-R1 book state per day", () => {
  const m = new Map(JOURNALS.map((x) => [x.sourceRef, x]));
  it("posted → booked with its journal number", () => expect(bookStateFor(SETTLE[1], "2026-11-01", m)).toEqual({ state: "booked", journalNo: 11 }));
  it("draft → waiting for approval", () => expect(bookStateFor(SETTLE[2], "2026-11-01", m).state).toBe("draft"));
  it("no journal after cut-over → not filed", () => expect(bookStateFor(SETTLE[3], "2026-11-01", m).state).toBe("not_filed"));
  it("missing PAI figure → cannot file (never invent a zero)", () => expect(bookStateFor(SETTLE[4], "2026-11-01", m).state).toBe("cannot_file"));
  it("before cut-over → Sage era, not owed to these books", () => expect(bookStateFor(SETTLE[0], "2026-11-01", m).state).toBe("before_cutover"));
  it("terminal id case/space does not break the match", () => {
    expect(bookStateFor({ ...SETTLE[1], terminalId: " hg26499 " }, "2026-11-01", m).state).toBe("booked");
  });
  it("a reversed day with no re-post is not in the books", () => {
    const r = new Map([[JOURNALS[0].sourceRef, { ...JOURNALS[0], status: "reversed" }]]);
    expect(bookStateFor(SETTLE[1], "2026-11-01", r).state).toBe("not_filed");
  });
});

describe("ATM-R1 activity totals and tie-out", () => {
  const a = build();
  it("sums the machine figures in cents", () => {
    expect(a.totals.surchargeCents).toBe(10000);
    expect(a.totals.dispensedCents).toBe(370000);
    expect(a.totals.withdrawals).toBe(48);
    expect(a.totals.days).toBe(6);
  });
  it("sums loads in range and skips undated loads", () => {
    expect(a.totals.loadedCents).toBe(350000);
    expect(a.totals.loads).toBe(3);
  });
  it("a load on a day with no settlement still gets a row", () => {
    expect(a.rows.find((r) => r.key === "2026-12-02")?.loadedCents).toBe(100000);
  });
  it("booked surcharge ties to 51000", () => {
    expect(a.bookedSurchargeCents).toBe(4500);
    expect(a.ledgerSurchargeCents).toBe(4500);
    expect(a.ties).toBe(true);
  });
  it("unbooked = draft + not filed + missing, never the Sage era", () => {
    expect(a.unbookedSurchargeCents).toBe(2000 + 2500);
  });
  it("flags the missing-figure day", () => expect(a.problems.some((p) => p.includes("missing"))).toBe(true));
  it("a 51000 mismatch is a problem, not silence", () => {
    const b = build({ incomeLines: [{ journal_date: "2026-11-01", debit_cents: 0, credit_cents: 1499 }] });
    expect(b.ties).toBe(false);
    expect(b.problems.some((p) => p.includes("does not match"))).toBe(true);
  });
  it("an unreadable ledger says so (null, not zero)", () => {
    const b = build({ incomeLines: null });
    expect(b.ledgerSurchargeCents).toBeNull();
    expect(b.ties).toBeNull();
    expect(b.problems.some((p) => p.includes("could not be read"))).toBe(true);
  });
  it("respects the period", () => {
    const b = build({ from: "2026-11-02", to: "2026-11-30" });
    expect(b.totals.surchargeCents).toBe(4500);
    expect(b.totals.loadedCents).toBe(0);
  });
  it("a duplicated settlement row is counted once", () => {
    const b = build({ settlements: [...SETTLE, day("2026-11-01", 1500, 50000)] });
    expect(b.totals.surchargeCents).toBe(10000);
  });
  it("averages per withdrawal", () => expect(a.avgSurchargeCents).toBe(Math.round(10000 / 48)));
});

describe("ATM-R1 month rows", () => {
  const a = build({ groupBy: "month" });
  it("groups by month and clamps to the period", () => {
    expect(a.rows.map((r) => r.key)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(a.rows[0].from).toBe("2026-10-01");
    expect(a.rows[2].to).toBe("2026-12-31");
  });
  it("a month shows its worst state", () => {
    expect(a.rows[1].state).toBe("cannot_file");
    expect(a.rows[2].state).toBe("booked");
    expect(a.rows[0].state).toBe("before_cutover");
  });
  it("month counts add up to the days", () => expect(a.rows[1].counts).toMatchObject({ booked: 1, draft: 1, not_filed: 1, cannot_file: 1 }));
  it("defaults to months over ~2 months", () => {
    expect(defaultAtmGroupBy("2026-01-01", "2026-12-31")).toBe("month");
    expect(defaultAtmGroupBy("2026-12-01", "2026-12-31")).toBe("day");
  });
});

describe("ATM-R1 CSV", () => {
  it("has the header, rows, total and tie lines in dollars", () => {
    const csv = atmActivityToCsv(build(), "Oct 1 – Dec 31, 2026", "day");
    const lines = csv.trim().split("\r\n");
    expect(lines[1]).toBe("Day,Transactions,Withdrawals,Cash dispensed,Surcharge earned,Cash loaded,Loads,In the books");
    expect(csv).toContain("Total,60,48,3700.00,100.00,3500.00,3,");
    expect(csv).toContain("Surcharge in the books (51000),45.00");
    expect(csv).toContain("Surcharge not yet filed,45.00");
  });
});

describe("ATM-R1 entity switch", () => {
  it("only atm or the store; anything else is the store", () => {
    expect(reportEntity("atm")).toBe("atm");
    expect(reportEntity("personal")).toBe("greenway");
    expect(reportEntity(undefined)).toBe("greenway");
    expect(entityParams("greenway")).toEqual({});
    expect(entityParams("atm")).toEqual({ entity: "atm" });
  });
  for (const f of ["pl-by-month", "pl-compare", "cash-flow", "journal"]) {
    it(`${f} reads the chosen books and shows the switch`, () => {
      const src = readFileSync(`src/app/admin/books/reports/${f}/page.tsx`, "utf8");
      expect(src).toContain("reportEntity(sp.entity)");
      expect(src).toContain("entitySwitch={entity}");
      expect(src).not.toMatch(/load\w+\("greenway"/);
    });
  }
  it("the CSV route lets only the four general reports switch books, and serves ATM Activity", () => {
    const src = readFileSync("src/app/admin/books/reports/csv/route.ts", "utf8");
    expect(src).toContain('new Set(["pl_by_month", "pl_compare", "cash_flow", "journal"])');
    expect(src).toContain('report === "atm_activity"');
  });
});

describe("ATM-R1 wiring", () => {
  const g = REPORT_CATALOG.find((x) => x.id === "atm");
  it("the Reports Center has an ATM business group, all ready", () => {
    expect(g).toBeDefined();
    expect(g!.reports.every((r) => r.status === "ready" && r.href)).toBe(true);
  });
  it("every ATM catalog link points at a real page and the ATM books", () => {
    for (const r of g!.reports) {
      const path = r.href!.split("?")[0];
      const file = path === "/admin/atm" ? "src/app/admin/atm/page.tsx" : `src/app${path}/page.tsx`;
      expect(existsSync(file), file).toBe(true);
      if (r.id !== "atm_activity" && r.id !== "atm_machine") expect(r.href).toContain("entity=atm");
    }
  });
  it("the ATM screen links to its reports", () => {
    expect(readFileSync("src/app/admin/atm/page.tsx", "utf8")).toContain("/admin/books/reports?q=ATM");
  });
  it("the report is read-only and books-gated", () => {
    const page = readFileSync("src/app/admin/books/reports/atm-activity/page.tsx", "utf8");
    expect(page).toContain("await requireBooksAccess()");
    const store = readFileSync("src/lib/accounting/reports/atm-activity-store.ts", "utf8");
    expect(store).not.toMatch(/\.(insert|update|upsert|delete)\(/);
    expect(store).toContain('"server-only"');
  });
});
