/** GW-083, GW-084, GW-086, GW-124: who can open what. */
import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ role: null as string | null, audits: [] as { action: string; entityId?: string | null }[] }));
vi.mock("@/lib/auth/audit", () => ({ recordAudit: async (e: { action: string; entityId?: string | null }) => { st.audits.push(e); } }));
vi.mock("@/lib/auth/session", () => ({
  getStaffSession: async () => (st.role === null ? null : { userId: "u", email: "e@x", profile: { role: st.role, active: true } }),
}));

import { OWNER_REPORT_HREFS, reportTabsFor } from "@/components/admin/reports/ReportTabs";
import { getJobStarterSession } from "@/lib/auth/job-session";
import { can } from "@/lib/auth/roles";
import { __runSameSitePathTests } from "@/lib/security/same-site-path-core";

const src = (p: string) => readFileSync(p, "utf8");
beforeEach(() => { st.role = null; st.audits = []; });

describe("GW-084: starting a scheduled job by hand", () => {
  const req = { url: "https://x/api/cron/ach-funding-8am?k=1" };
  it("is refused for nobody, a manager, an editor and a read-only login", async () => {
    for (const role of [null, "manager", "content_editor", "readonly"]) {
      st.role = role;
      expect(await getJobStarterSession(req), String(role)).toBeNull();
    }
    expect(st.audits).toEqual([]);
  });
  it("works for the owner and an admin, and is written down", async () => {
    for (const role of ["owner", "admin"]) {
      st.role = role;
      expect(await getJobStarterSession(req)).not.toBeNull();
    }
    expect(st.audits.map((a) => `${a.action} ${a.entityId}`)).toEqual(Array(2).fill("cron.started_by_hand /api/cron/ach-funding-8am"));
  });
  it("every job route uses it, so none takes just any login", () => {
    const jobs = readdirSync("src/app/api/cron");
    expect(jobs.length).toBeGreaterThanOrEqual(24);
    for (const j of jobs) {
      const s = src(`src/app/api/cron/${j}/route.ts`);
      expect(s, j).toContain("getJobStarterSession(req)");
      expect(s, j).not.toContain("getStaffSession");
    }
  });
});

describe("GW-083: cost, income, benchmarks, forecast and AI cost are the owner's", () => {
  it("the pages, the export and the AI actions check it themselves", () => {
    for (const f of ["net-income/page.tsx", "cogs/page.tsx", "cogs/export/route.ts", "cogs/actions.ts", "actions.ts", "benchmarks/page.tsx", "benchmarks/export/route.ts", "forecast/page.tsx", "forecast/actions.ts", "../ai-usage/page.tsx"]) {
      const s = src(`src/app/admin/reports/${f}`);
      expect(s, f).toContain('requirePermission("financials.view")');
      expect(s, f).not.toContain('requirePermission("reports.view")');
    }
    expect(can("manager", "financials.view")).toBe(false);
    expect(can("owner", "financials.view")).toBe(true);
  });
  it("the tabs are hidden from everybody else, and nothing else is", () => {
    const owner = reportTabsFor(true, true, true).map((t) => t.href);
    const manager = reportTabsFor(false, false, false).map((t) => t.href);
    for (const h of OWNER_REPORT_HREFS) {
      expect(owner).toContain(h);
      expect(manager).not.toContain(h);
    }
    expect(OWNER_REPORT_HREFS).toEqual(expect.arrayContaining(["/admin/reports/benchmarks", "/admin/reports/forecast"]));
    expect(manager).toContain("/admin/reports/sales");
    expect(manager).toContain("/admin/reports/expiration");
  });
});

describe("GW-086 and GW-124", () => {
  it("nobody becomes owner by signing in while an owner exists, or when that can't be read", () => {
    const s = src("src/lib/auth/session.ts");
    const at = s.indexOf("if (!ownersError && owners.length === 0) {");
    expect(at).toBeGreaterThan(-1);
    expect(s.indexOf(".upsert(")).toBeGreaterThan(at);
  });
  it("a sign-in link can only lead to our own site", () => {
    expect(__runSameSitePathTests().failed).toBe(0);
    for (const f of ["src/app/auth/callback/route.ts", "src/app/api/admin/preview/enable/route.ts", "src/app/api/admin/preview/disable/route.ts"]) {
      expect(src(f), f).toContain("sameSitePath(");
      expect(src(f), f).not.toMatch(/startsWith\("\/\/"\)/);
    }
  });
});
