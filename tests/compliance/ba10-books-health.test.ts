import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { buildBooksHealth, type BooksHealthFacts, type TbRow } from "@/lib/accounting/books-health-core";
import { adminNav } from "@/components/admin/admin-nav-data";

const ROOT = process.cwd();
const tb = (entity: string, code: string, balanceCents: number, extra: Partial<TbRow> = {}): TbRow => ({
  entity, code, name: code, type: "asset", normalBalance: "debit", isContra: false, balanceCents, isAbnormal: false, ...extra,
});

/** A fully green set of facts; each test breaks one thing. */
function green(): BooksHealthFacts {
  return {
    todayIso: "2027-01-05",
    trialBalance: [tb("greenway", "20010", 100_000), tb("greenway", "40400", -100_000, { type: "equity", normalBalance: "credit" })],
    chartFlags: [{ code: "10200", name: "Bank — Operating", type: "asset", isContra: false, normalBalance: "debit" }],
    drafts: [],
    unmatchedBank: [],
    unreconciled: [],
    refundDaysMissing: { days: [], totalCents: 0 },
    correctionDaysMissing: [],
    accessoryGaps: { invoices: [], byHand: { units: 0, lines: 0 } },
    refusedSales: { count: 0, totalCents: 0 },
    unbilledManifests: { count: 0, examples: [] },
    intercompanyOpen: { count: 0, oldest: null },
    staffTabs: { openTabCents: 0, openTabCount: 0, openAdvanceCents: 0 },
    reversedOpen: { count: 0, examples: [] },
    ccrs: { heldLines: 0, heldCents: 0, heldWeeks: 0, overdueWeeks: [] },
    shelf: { shelfCents: 100_000, openingPosted: true },
    taxRates: { level: "ok", problems: [] },
    cutover: { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: true },
    drawers: { noEntry: [], notReconciled: [] },
    payeesToSetUp: [],
    payrollSetup: { scheduleSet: true, activeEmployees: 9, missingPay: [], missingW4: [], withoutBank: 9 },
    payrollRates: { payday: "2027-01-08", missing: [], note: null },
    payRuns: { nextPayday: "2027-01-08", missing: [] },
    payrollPayments: { late: [], due: [] },
    salesTaxPayments: [],
    openMonths: [],
    cashOnHand: { vaultCents: 100_000, safeCountCents: 100_000, unsealedBagCents: 0, bagsToSeal: 0, oldestBag: null, atm: null },
  };
}
const find = (f: BooksHealthFacts, key: string) => buildBooksHealth(f).checks.find((c) => c.key === key)!;

describe("BA-10 Books Health core", () => {
  it("all green facts give an all-green report with no steps", () => {
    const r = buildBooksHealth(green());
    expect(r.overall).toBe("ok");
    expect(r.criticalCount + r.warningCount + r.unknownCount).toBe(0);
    for (const c of r.checks) expect(c.steps).toEqual([]);
    expect(r.checks.length).toBe(29); // GW-053 accessory bills, GW-078 inventory corrections, GW-039 statements, BA-15 added 7, then GW-108 tax payments, GW-091 tabs, GW-069 CCRS, GW-109 reversed entries, GW-079 cash, GW-074 refunds
  });

  it("GW-053: accessory stock added with no invoice is named", () => {
    const f = green();
    f.accessoryGaps = { invoices: [], byHand: { units: 4, lines: 1 } };
    expect(find(f, "accessory_bills").summary).toContain("4 accessory units were added as Received with no invoice");
  });

  it("every check that is not green has numbered steps and at least one link to a books/admin screen", () => {
    const f = green();
    f.trialBalance = [tb("greenway", "20800", -334_735), tb("greenway", "20120", -967_074), tb("greenway", "20890", 500), tb("greenway", "x", 1_301_309)];
    f.chartFlags = [{ code: "10300", name: "Bank — ATM Vault Account", type: "asset", isContra: true, normalBalance: "credit" }];
    f.drafts = [{ kind: "bank", count: 73, oldest: "2026-11-01" }];
    f.unmatchedBank = [{ role: "main", count: 173, oldest: "2026-11-02" }];
    f.refusedSales = { count: 1, totalCents: 2_500 };
    f.unbilledManifests = { count: 2, examples: ["A 1", "B 2"] };
    f.intercompanyOpen = { count: 3, oldest: "2026-11-04" };
    f.shelf = { shelfCents: 13_952_694, openingPosted: false };
    f.taxRates = { level: "critical", problems: ["Local sales tax: stored 2.8%, law 2.9%"] };
    f.cutover = { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: false };
    const r = buildBooksHealth(f);
    for (const c of r.checks.filter((x) => x.level !== "ok")) {
      expect(c.steps.length, c.key).toBeGreaterThanOrEqual(2);
      expect(c.links.length, c.key).toBeGreaterThan(0);
      for (const l of c.links) expect(l.href.startsWith("/admin/"), l.href).toBe(true);
    }
    // worst first
    const ranks = r.checks.map((c) => ({ critical: 3, warning: 2, unknown: 1, ok: 0 })[c.level]);
    expect([...ranks].sort((a, b) => b - a)).toEqual(ranks);
  });

  it("every link points at a page that exists (anchors and query strings aside)", () => {
    const f = green();
    f.trialBalance = { error: "x" };
    f.chartFlags = { error: "x" };
    f.drafts = { error: "x" };
    f.unmatchedBank = { error: "x" };
    f.refusedSales = { error: "x" };
    f.unbilledManifests = { error: "x" };
    f.intercompanyOpen = { error: "x" };
    f.shelf = { error: "x" };
    f.taxRates = { error: "x" };
    f.cutover = { error: "x" };
    const hrefs = new Set<string>();
    for (const variant of [green(), f]) for (const c of buildBooksHealth(variant).checks) for (const l of c.links) hrefs.add(l.href);
    // the not-green variant from the test above carries the rest
    const g = green();
    g.trialBalance = [tb("greenway", "20800", -1), tb("greenway", "20890", 1), tb("greenway", "20120", -1)];
    g.chartFlags = [{ code: "10300", name: "b", type: "asset", isContra: true, normalBalance: "credit" }];
    g.drafts = [{ kind: "bank", count: 1, oldest: "2026-11-01" }];
    g.unmatchedBank = [{ role: "main", count: 1, oldest: "2026-11-02" }];
    g.refusedSales = { count: 1, totalCents: 1 };
    g.unbilledManifests = { count: 1, examples: [] };
    g.intercompanyOpen = { count: 1, oldest: null };
    g.shelf = { shelfCents: 999_999, openingPosted: true };
    g.taxRates = { level: "warning", problems: ["x"] };
    g.cutover = { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: false };
    for (const c of buildBooksHealth(g).checks) for (const l of c.links) hrefs.add(l.href);
    for (const h of hrefs) {
      const path = h.split(/[?#]/)[0];
      expect(existsSync(join(ROOT, "src/app", path, "page.tsx")), h).toBe(true);
    }
  });

  it("a read that failed is grey (unknown), never green", () => {
    const f = green();
    f.trialBalance = { error: "permission denied" };
    const r = buildBooksHealth(f);
    expect(r.checks.find((c) => c.key === "tb_balanced")!.level).toBe("unknown");
    expect(r.checks.find((c) => c.key === "in_transit")!.level).toBe("unknown");
    expect(r.overall).toBe("unknown");
  });

  it("trial balance: an entity whose lines do not net to zero is red", () => {
    const f = green();
    f.trialBalance = [tb("atm", "10300", 738_750), tb("atm", "51000", -738_000)];
    const c = find(f, "tb_balanced");
    expect(c.level).toBe("critical");
    expect(c.summary).toContain("atm");
    expect(c.summary).toContain("$7.50");
  });

  it("chart setup: a contra/credit-normal 10xxx bank account is red and points at the SQL file", () => {
    const f = green();
    f.chartFlags = [
      { code: "10300", name: "Bank — ATM Vault Account", type: "asset", isContra: true, normalBalance: "credit" },
      { code: "21900", name: "Accumulated Depreciation", type: "asset", isContra: true, normalBalance: "credit" },
    ];
    const c = find(f, "chart_setup");
    expect(c.level).toBe("critical");
    expect(c.summary).toContain("10300");
    expect(c.summary).not.toContain("21900"); // a real contra-asset is fine
    expect(c.steps.join(" ")).toContain("docs/sql/ba10_bank_accounts_debit_normal.sql");
    expect(existsSync(join(ROOT, "docs/sql/ba10_bank_accounts_debit_normal.sql"))).toBe(true);
  });

  it("the SQL fix is the 0178 correction (is_contra false, is_control true) and touches no journal", () => {
    const sql = readFileSync(join(ROOT, "docs/sql/ba10_bank_accounts_debit_normal.sql"), "utf8");
    expect(sql).toContain("gl_upsert_account('10200','Bank — Operating','asset',\n    false,true,'cash'");
    expect(sql).toContain("gl_upsert_account('10300','Bank — ATM Vault Account','asset',\n    false,true,'cash'");
    expect(sql).not.toMatch(/gl_journal|delete from|truncate/i);
    const m0178 = readFileSync(join(ROOT, "supabase/migrations/0178_fixed_assets.sql"), "utf8");
    expect(m0178).toContain("false,true,'cash',false,'none',array['atm','greenway'],false,'10000',null");
  });

  it("drafts: amber within a week, red when the oldest is older", () => {
    const f = green();
    f.drafts = [{ kind: "purchase", count: 3, oldest: "2027-01-02" }];
    expect(find(f, "drafts").level).toBe("warning");
    f.drafts = [{ kind: "bank", count: 73, oldest: "2026-11-01" }, { kind: "purchase", count: 3, oldest: "2026-12-14" }];
    const c = find(f, "drafts");
    expect(c.level).toBe("critical");
    expect(c.summary).toContain("76 drafts");
    expect(c.summary).toContain("2026-11-01");
  });

  it("in transit: −$3,347.35 (receipts posted, bills still drafts) is red with the drafts link", () => {
    const f = green();
    f.trialBalance = [...(f.trialBalance as TbRow[]), tb("greenway", "20800", -334_735)];
    const c = find(f, "in_transit");
    expect(c.level).toBe("critical");
    expect(c.summary).toContain("−$3,347.35");
    expect(c.links.map((l) => l.href)).toContain("/admin/books/drafts?kind=purchase");
  });

  it("negative inventory is amber before the opening inventory is posted, red after", () => {
    const f = green();
    f.trialBalance = [tb("greenway", "20120", -967_074), tb("greenway", "20010", 967_074)];
    f.shelf = { shelfCents: 0, openingPosted: false };
    expect(find(f, "negative_inventory").level).toBe("warning");
    expect(find(f, "negative_inventory").links[0].href).toBe("/admin/books/conversion#opening-inventory");
    f.shelf = { shelfCents: 0, openingPosted: true };
    expect(find(f, "negative_inventory").level).toBe("critical");
  });

  it("books vs shelf: within max($50, 0.5%) is green; outside is red once the opening is posted", () => {
    const f = green();
    f.trialBalance = [tb("greenway", "20010", 10_000_000)];
    f.shelf = { shelfCents: 10_040_000, openingPosted: true }; // $400 off on $100,400 → tolerance $502
    expect(find(f, "books_vs_shelf").level).toBe("ok");
    f.shelf = { shelfCents: 10_100_000, openingPosted: true };
    expect(find(f, "books_vs_shelf").level).toBe("critical");
    f.shelf = { shelfCents: 10_100_000, openingPosted: false };
    expect(find(f, "books_vs_shelf").level).toBe("warning");
  });

  it("bank: unmatched lines older than 30 days are red, with Auto-match steps", () => {
    const f = green();
    f.unmatchedBank = [{ role: "main", count: 173, oldest: "2026-11-02" }, { role: "atm", count: 127, oldest: "2026-11-02" }];
    const c = find(f, "bank_unmatched");
    expect(c.level).toBe("critical");
    expect(c.summary).toContain("300 settled lines");
    expect(c.steps.join(" ")).toContain("Auto-match");
  });

  it("cut-over: amber during the parallel run, red after it ends without opening balances", () => {
    const f = green();
    f.cutover = { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: false };
    f.todayIso = "2026-12-24";
    expect(find(f, "cutover").level).toBe("warning");
    f.todayIso = "2027-01-02";
    expect(find(f, "cutover").level).toBe("critical");
  });

  it("tax rates pass the rate check's own level and first problem through", () => {
    const f = green();
    f.taxRates = { level: "warning", problems: ["Local sales tax changes to 2.9% on 2027-01-01"] };
    const c = find(f, "tax_rates");
    expect(c.level).toBe("warning");
    expect(c.summary).toContain("2.9%");
    expect(c.links[0].href).toBe("/admin/settings/tax");
  });
});

describe("BA-10 Books Health is reachable and owner-gated", () => {
  it("is in the Accounting menu under Daily work, after Waiting to Post", () => {
    const acc = adminNav.filter((i) => i.group === "Accounting");
    const i = acc.findIndex((x) => x.href === "/admin/books/health");
    expect(i).toBe(2);
    expect(acc[1].href).toBe("/admin/books/drafts");
    expect(acc[i].subgroup).toBe("Daily work");
  });
  it("the page calls requireBooksAccess and only reads", () => {
    const src = readFileSync(join(ROOT, "src/app/admin/books/health/page.tsx"), "utf8");
    expect(src).toContain("await requireBooksAccess();");
    expect(src).not.toMatch(/"use server"|<form/);
    const reader = readFileSync(join(ROOT, "src/lib/accounting/books-health.ts"), "utf8");
    expect(reader).not.toMatch(/\.(insert|update|upsert|delete)\(|\.rpc\(/);
  });
});
