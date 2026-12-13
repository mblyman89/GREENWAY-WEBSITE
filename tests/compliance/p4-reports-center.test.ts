import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

import { resolvePeriod, withPeriod, formatPeriodLabel } from "@/lib/accounting/reports/report-period-core";
import { REPORT_CATALOG, catalogCounts, searchCatalog } from "@/lib/accounting/reports/report-catalog";
import { adminNav } from "@/components/admin/admin-nav-data";

describe("P4 — report period presets (QBO names)", () => {
  const today = "2026-12-11";
  it("defaults to this month", () => {
    expect(resolvePeriod(today, {})).toMatchObject({ preset: "this_month", from: "2026-12-01", to: "2026-12-31" });
  });
  it("last month crosses the year boundary", () => {
    expect(resolvePeriod("2027-01-15", { period: "last_month" })).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("quarters, YTD and last year", () => {
    expect(resolvePeriod(today, { period: "this_quarter" })).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
    expect(resolvePeriod("2027-02-01", { period: "last_quarter" })).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
    expect(resolvePeriod(today, { period: "ytd" })).toMatchObject({ from: "2026-01-01", to: today });
    expect(resolvePeriod(today, { period: "last_year" })).toMatchObject({ from: "2025-01-01", to: "2025-12-31" });
  });
  it("February leap years", () => {
    expect(resolvePeriod("2028-02-10", {}).to).toBe("2028-02-29");
    expect(resolvePeriod("2027-02-10", {}).to).toBe("2027-02-28");
  });
  it("custom needs two real dates in order, else falls back", () => {
    expect(resolvePeriod(today, { period: "custom", from: "2026-11-01", to: "2026-11-15" })).toMatchObject({ preset: "custom", from: "2026-11-01" });
    expect(resolvePeriod(today, { period: "custom", from: "2026-11-15", to: "2026-11-01" }).preset).toBe("this_month");
    expect(resolvePeriod(today, { from: "2026-02-30", to: "2026-03-01" }).preset).toBe("this_month");
    expect(resolvePeriod(today, { period: "bogus" }).preset).toBe("this_month");
  });
  it("labels and links", () => {
    expect(formatPeriodLabel("2026-12-01", "2026-12-31")).toBe("Dec 1 – Dec 31, 2026");
    expect(formatPeriodLabel("2025-12-01", "2026-01-31")).toBe("Dec 1, 2025 – Jan 31, 2026");
    const p = resolvePeriod(today, {});
    expect(withPeriod("/admin/books/ledger", p)).toBe("/admin/books/ledger?from=2026-12-01&to=2026-12-31");
    expect(withPeriod("/x?a=1", p)).toBe("/x?a=1&from=2026-12-01&to=2026-12-31");
  });
});

describe("P4 — catalogue", () => {
  const all = REPORT_CATALOG.flatMap((g) => g.reports);
  it("is grouped like QuickBooks Online", () => {
    expect(REPORT_CATALOG.map((g) => g.title)).toEqual([
      "Business overview",
      "What you owe",
      "Expenses & vendors",
      "Sales & customers",
      "Who owes you",
      "Sales tax & excise",
      "ATM business", // ATM-R1: the ATM's own books (owner, 2026-12-13)
      "For my accountant",
      "Payroll",
    ]);
  });
  it("ids are unique; every ready report links to a page that exists; planned ones have no link", () => {
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    for (const r of all) {
      if (r.status === "ready") {
        expect(r.href, r.id).toBeTruthy();
        const path = r.href!.split("?")[0].replace(/^\//, "src/app/") + "/page.tsx";
        expect(existsSync(path), `${r.id} → ${path}`).toBe(true);
      } else {
        expect(r.href, r.id).toBeNull();
        expect(r.when, r.id).toBeTruthy();
      }
    }
  });
  it("reports marked usesPeriod actually read from/to", () => {
    for (const r of all.filter((x) => x.status === "ready" && x.usesPeriod)) {
      const src = readFileSync(r.href!.split("?")[0].replace(/^\//, "src/app/") + "/page.tsx", "utf8");
      expect(src, r.id).toMatch(/sp\.from/);
      expect(src, r.id).toMatch(/sp\.to/);
    }
  });
  it("counts and search (Sage's Find a Report)", () => {
    const c = catalogCounts();
    expect(c.ready + c.planned + c.later).toBe(all.length);
    expect(searchCatalog("trial").flatMap((g) => g.reports).map((r) => r.id)).toEqual(["trial_balance"]);
    expect(searchCatalog("zzz")).toHaveLength(0);
    expect(searchCatalog("")).toBe(REPORT_CATALOG);
  });
});

describe("P4 — wiring", () => {
  it("page is gated and in the Reports module of the Accounting menu", () => {
    const src = readFileSync("src/app/admin/books/reports/page.tsx", "utf8");
    expect(src).toMatch(/await requireBooksAccess\(\)/);
    const item = adminNav.find((i) => i.href === "/admin/books/reports");
    expect(item?.group).toBe("Accounting");
    expect(item?.subgroup).toBe("Reports");
  });
});

describe("P4 — Reports page tab", () => {
  it("the main Reports page shows a Financial Reports (Books) tab only to books readers", async () => {
    const { reportTabsFor, BOOKS_REPORTS_TAB } = await import("@/components/admin/reports/ReportTabs");
    expect(reportTabsFor(false, false, true)[0]).toBe(BOOKS_REPORTS_TAB);
    expect(reportTabsFor(false, false, false).some((t) => t.href === BOOKS_REPORTS_TAB.href)).toBe(false);
    const layout = readFileSync("src/app/admin/reports/layout.tsx", "utf8");
    expect(layout).toMatch(/showBooksTab = canReadBooks\(session\.profile\.role\)/);
  });
});
