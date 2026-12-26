/**
 * BA-15: Discard a draft, send a drawer to the books, and the walk-through.
 *
 * Owner (2026-12-24): "please move on to the discard
 * button and the guided walk through."
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { __runDraftDiscardCoreTests, isWrittenOnce, planDiscard } from "@/lib/accounting/draft-discard-core";
import {
  buildBooksHealth, buildWalkthrough, WALKTHROUGH, type BooksHealthFacts,
} from "@/lib/accounting/books-health-core";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const pageExists = (href: string) => {
  const path = href.split(/[?#]/)[0].replace(/^\/admin\/registers\/history\/[^/]+$/, "/admin/registers/history/[id]");
  return existsSync(join(ROOT, "src/app", path, "page.tsx"));
};
const ID = "631967ef-1c7b-41b7-b69a-888a57f927b3";

function green(over: Partial<BooksHealthFacts> = {}): BooksHealthFacts {
  return {
    todayIso: "2027-01-20", trialBalance: [], chartFlags: [], drafts: [], unmatchedBank: [], unreconciled: [],
    refundDaysMissing: { days: [], totalCents: 0 }, correctionDaysMissing: [], accessoryGaps: { invoices: [], byHand: { units: 0, lines: 0 } }, refusedSales: { count: 0, totalCents: 0 }, unbilledManifests: { count: 0, examples: [] }, intercompanyOpen: { count: 0, oldest: null },
    staffTabs: { openTabCents: 0, openTabCount: 0, openAdvanceCents: 0 },
    reversedOpen: { count: 0, examples: [] },
    ccrs: { heldLines: 0, heldCents: 0, heldWeeks: 0, overdueWeeks: [] },
    shelf: { shelfCents: 0, openingPosted: true }, taxRates: { level: "ok", problems: [] },
    cutover: { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: true },
    drawers: { noEntry: [], notReconciled: [] }, payeesToSetUp: [],
    payrollSetup: { scheduleSet: true, activeEmployees: 9, missingPay: [], missingW4: [], withoutBank: 0 },
    payrollRates: { payday: "2027-01-22", missing: [], note: null }, payRuns: { nextPayday: "2027-01-22", missing: [] },
    payrollPayments: { late: [], due: [] }, salesTaxPayments: [], openMonths: [], cashOnHand: { vaultCents: 100_000, safeCountCents: 100_000, unsealedBagCents: 0, bagsToSeal: 0, oldestBag: null, atm: null }, ...over,
  };
}
/** Everything new is wrong at once. */
const broken = () =>
  green({
    drawers: { noEntry: [{ id: ID, day: "2026-11-01" }], notReconciled: [{ id: "x", day: "2026-11-25" }] },
    payeesToSetUp: ["PSE", "Costco"],
    payrollSetup: { scheduleSet: false, activeEmployees: 9, missingPay: ["Ann"], missingW4: ["Bo"], withoutBank: 9 },
    payrollRates: { payday: "2027-01-22", missing: ["ESD rate"], note: "Apply migration 0390." },
    payRuns: { nextPayday: "2027-01-22", missing: ["2027-01-08"] },
    payrollPayments: { late: [{ label: "Federal payroll tax (941 deposit)", forWhat: "payday 2027-01-08", dueDate: "2027-01-13", cents: 123_456, how: "Pay it at eftps.gov." }], due: [] },
    openMonths: [{ books: "greenway", month: "2026-11", drafts: 3 }],
  });
const NEW = ["drawers", "vendor_rules", "payroll_setup", "payroll_rates", "pay_run", "payroll_payments", "month_close"];
const check = (f: BooksHealthFacts, key: string) => buildBooksHealth(f).checks.find((c) => c.key === key)!;

describe("BA-15 discard", () => {
  it("core self-tests pass", () => {
    const r = __runDraftDiscardCoreTests();
    expect(r.failed).toBe(0);
    expect(r.passed).toBeGreaterThanOrEqual(20);
  });

  it("the screen and migration 0391 refuse the same written-once entries", () => {
    const sql = read("supabase/migrations/0391_discard_draft.sql");
    const inSql = [...sql.matchAll(/v_ref like '([^']+)'/g)].map((m) => m[1]).sort();
    expect(inSql).toEqual(["%#receipt", "audit:%", "excise-remit:%"]);
    for (const pattern of inSql) expect(isWrittenOnce({ sourceKind: "purchase", sourceRef: pattern.replace("%", "x") }), pattern).toBe(true);
    expect(isWrittenOnce({ sourceKind: "opening_balance", sourceRef: null })).toBe(true);
    expect(isWrittenOnce({ sourceKind: "reversal", sourceRef: "audit:x" })).toBe(false);
  });

  it("every place a discarded draft is made again is a real page", () => {
    const src = read("src/lib/accounting/draft-discard-core.ts");
    const prefixes = [...src.matchAll(/^ {2}\["([a-z-]+:)"/gm)].map((m) => m[1]);
    expect(prefixes.length).toBeGreaterThan(20);
    for (const ref of [...prefixes.map((p) => `${p}x`), `till-close:${ID}`, "bare-line", null]) {
      const plan = planDiscard({ sourceKind: "bank", sourceRef: ref });
      expect(plan.ok, String(ref)).toBe(true);
      if (plan.ok) expect(pageExists(plan.remake.href), plan.remake.href).toBe(true);
    }
  });

  it("the door is called as the signed-in owner, and every try is audited", () => {
    const svc = read("src/lib/accounting/approval-service.ts");
    const body = svc.slice(svc.indexOf("export async function discardDraft"));
    expect(body).toContain("createBooksClient()");
    expect(body.slice(0, body.indexOf('"gl_discard_draft"'))).not.toContain("createSupabaseAdminClient");
    const actions = read("src/app/admin/books/drafts/actions.ts");
    const act = actions.slice(actions.indexOf("export async function discardDraftAction"));
    expect(act).toContain("requireBooksAccess");
    expect(act).toContain("books.drafts.discarded");
    expect(act).toContain("discard_refused");
    expect(read("src/app/admin/books/drafts/DraftQueue.tsx")).toContain("discardDraftAction");
  });

  it("Send to the books is owner only and uses the one drawer poster", () => {
    const actions = read("src/app/admin/registers/actions.ts");
    const act = actions.slice(actions.indexOf("export async function sendDrawerToBooksAction"));
    expect(act).toContain("requireBooksAccess");
    expect(act).toContain("postDrawerCloseForSession");
    expect(read("src/app/admin/registers/history/[id]/page.tsx")).toContain("sendDrawerToBooksAction");
  });
});

describe("BA-15 new health checks", () => {
  it("each one goes off, says what to do, and links to a real page", () => {
    const r = buildBooksHealth(broken());
    for (const key of NEW) {
      const c = r.checks.find((x) => x.key === key)!;
      expect(["critical", "warning"], key).toContain(c.level);
      expect(c.steps.length, key).toBeGreaterThanOrEqual(2);
      expect(c.links.length, key).toBeGreaterThan(0);
      for (const l of c.links) expect(pageExists(l.href), l.href).toBe(true);
    }
  });

  it("a failed read is grey, never green", () => {
    const u = { error: "boom" };
    const r = buildBooksHealth(green({ drawers: u, payeesToSetUp: u, payrollSetup: u, payrollRates: u, payRuns: u, payrollPayments: u, openMonths: u, cashOnHand: u }));
    for (const key of NEW) {
      const c = r.checks.find((x) => x.key === key)!;
      expect(c.level, key).toBe("unknown");
      for (const l of c.links) expect(pageExists(l.href), l.href).toBe(true);
    }
  });

  it("missing rates are amber early and red in the last week", () => {
    const rates = { payday: "2027-01-22", missing: ["ESD rate"], note: null };
    expect(check(green({ todayIso: "2027-01-14", payrollRates: rates }), "payroll_rates").level).toBe("warning");
    expect(check(green({ todayIso: "2027-01-15", payrollRates: rates }), "payroll_rates").level).toBe("critical");
  });

  it("a pay run due today is amber, one that is past is red", () => {
    expect(check(green({ payRuns: { nextPayday: null, missing: ["2027-01-20"] } }), "pay_run").level).toBe("warning");
    expect(check(green({ payRuns: { nextPayday: null, missing: ["2027-01-08"] } }), "pay_run").level).toBe("critical");
  });

  it("missing bank details are mentioned but don't fail: checks are a legal way to pay", () => {
    const c = check(green({ payrollSetup: { scheduleSet: true, activeEmployees: 9, missingPay: [], missingW4: [], withoutBank: 9 } }), "payroll_setup");
    expect(c.level).toBe("ok");
    expect(c.details?.[0]).toContain("9 of 9");
  });
});

describe("BA-15 walk-through", () => {
  const walk = (f: BooksHealthFacts) => buildWalkthrough(buildBooksHealth(f), f.todayIso);

  it("holds every check exactly once", () => {
    const inWalk = WALKTHROUGH.flatMap((p) => p.keys);
    expect(new Set(inWalk).size).toBe(inWalk.length);
    expect([...inWalk].sort()).toEqual(buildBooksHealth(green()).checks.map((c) => c.key).sort());
  });

  it("follows the order the work depends on", () => {
    const order = WALKTHROUGH.flatMap((p) => p.keys);
    const before = (a: string, b: string) => expect(order.indexOf(a), `${a} before ${b}`).toBeLessThan(order.indexOf(b));
    before("sales", "drafts");
    before("drawers", "drafts");
    before("intercompany", "drafts");
    before("drafts", "bank_unmatched");
    before("vendor_rules", "bank_unmatched");
    before("payroll_rates", "pay_run");
    before("pay_run", "payroll_payments");
    expect(order[order.length - 1]).toBe("month_close");
  });

  it("names one next step: first in order, not the reddest", () => {
    const w = walk(green({ payeesToSetUp: ["PSE"], payRuns: { nextPayday: null, missing: ["2027-01-08"] } }));
    expect(w.now?.key).toBe("vendor_rules");
    const states = w.phases.flatMap((p) => p.steps).filter((s) => s.state === "now");
    expect(states.map((s) => s.key)).toEqual(["vendor_rules"]);
    expect(w.phases.flatMap((p) => p.steps).find((s) => s.key === "pay_run")?.state).toBe("todo");
  });

  it("work that can't start yet waits under Later with its first day", () => {
    const f = green({
      todayIso: "2026-12-28",
      taxRates: { level: "warning", problems: ["B&O changes"], waitUntil: "2027-01-01" },
      cutover: { cutoverDate: "2026-11-01", parallelEnd: "2026-12-31", greenwayOpeningPosted: false },
    });
    const w = walk(f);
    const by = new Map(w.phases.flatMap((p) => p.steps).map((s) => [s.key, s]));
    expect(by.get("tax_rates")).toMatchObject({ state: "later", waitUntil: "2027-01-01" });
    expect(by.get("cutover")).toMatchObject({ state: "later", waitUntil: "2027-01-01" });
    expect(w.now).toBeNull();
    expect(walk({ ...f, todayIso: "2027-01-01" }).now?.key).toBe("tax_rates");
  });

  it("an unreadable check is not the next step and is not counted as done", () => {
    const w = walk(green({ trialBalance: { error: "x" }, payeesToSetUp: ["PSE"] }));
    expect(w.now?.key).toBe("vendor_rules");
    expect(w.done).toBeLessThan(w.total);
  });

  it("the page shows it, and still only reads", () => {
    const page = read("src/app/admin/books/health/page.tsx");
    expect(page).toContain('id="walkthrough"');
    expect(page).toContain("buildWalkthrough(");
    expect(page).not.toMatch(/"use server"|<form/);
  });

  it("the cut-over read reports its errors", () => {
    const reader = read("src/lib/accounting/books-health.ts");
    const body = reader.slice(reader.indexOf("async function readConversion"), reader.indexOf("function taxWaitUntil"));
    expect((body.match(/throw new Error/g) ?? []).length).toBe(5);
  });
});
