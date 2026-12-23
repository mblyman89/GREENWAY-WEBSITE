/**
 * tests/compliance/dlist2-s5-shop-duties.test.ts   (D-LIST-2 S5)
 *
 * Owner (verbatim): "Add daily shop related tasks to my day page ... And I can
 * check them off as I complete them." ... "give me the option to have the
 * system text the on shift employees every set frequency until they have been
 * done and checked off the list."
 *
 * Pins: the pure self-test passes; the seed list in 0389 matches the core;
 * history is never deleted; one live check-off per duty per period; supply
 * reports dedupe; texts are OFF by default, claimed once per slot, sent only
 * to people on the clock; the page only reads; owner-only screens are owner
 * gated; the cron is wired and authenticated.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  __runShopDutiesTests,
  buildDutyBoard,
  DEFAULT_NAG,
  planNag,
  SEED_DUTY_KEYS,
  type Duty,
} from "@/lib/registers/shop-duties-core";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const SQL = read("supabase/migrations/0389_shop_duties.sql");

describe("D-LIST-2 S5: My day shop duties", () => {
  it("the pure self-test passes", () => {
    const r = __runShopDutiesTests();
    expect(r.failed).toBe(0);
    expect(r.passed).toBeGreaterThanOrEqual(55);
  });

  it("the migration seeds exactly the core's duty keys", () => {
    const seeded = [...SQL.matchAll(/\(\s*'([a-z]{3}-[a-z0-9-]+)'/g)].map((m) => m[1]);
    expect(new Set(seeded)).toEqual(new Set(SEED_DUTY_KEYS));
    expect(SQL).toMatch(/on conflict \(duty_key\) where duty_key is not null do nothing/);
  });

  it("history is never deleted and a period holds one live check-off", () => {
    expect(SQL).toMatch(/shop_duties_guard/);
    expect(SQL).toMatch(/where undone_at is null/);
    for (const t of ["shop_duties", "shop_duty_completions", "shop_supply_requests"]) {
      expect(SQL).toContain(`alter table public.${t} enable row level security`);
    }
    expect(SQL).toMatch(/status in \('open', ?'ordered'\)/);
  });

  it("texts are off by default and never sent outside the plan", () => {
    expect(DEFAULT_NAG.enabled).toBe(false);
    const duty: Duty = {
      id: "d1", dutyKey: null, category: "facilities", title: "Clean the restroom", detail: null, cadence: "daily",
      weekday: null, monthDay: null, assignee: "staff", href: null, nag: true, sortOrder: 1, active: true,
    };
    const board = buildDutyBoard([duty], [], "2026-03-10");
    const base = { smsReady: true, day: "2026-03-10", hour: 12, minute: 6, board, phones: ["(360) 555-0100"], origin: "https://x.test" };
    expect(planNag({ ...base, settings: DEFAULT_NAG }).send).toBe(false);
    const on = { ...DEFAULT_NAG, enabled: true };
    const plan = planNag({ ...base, settings: on });
    expect(plan.send).toBe(true);
    expect(planNag({ ...base, settings: on, hour: 22 }).send).toBe(false);
    expect(planNag({ ...base, settings: on, phones: [null] }).send).toBe(false);
  });

  it("the store claims each text slot before sending and only texts people on the clock", () => {
    const store = read("src/lib/registers/shop-duties-store.ts");
    expect(store).toContain('import "server-only"');
    expect(store).toMatch(/compliance_reminder_log[\s\S]*sendStaffSms/);
    expect(store).toContain("onTheClock");
    expect(store).not.toMatch(/\.delete\(/);
  });

  it("My day only reads; writes are audited server actions with the right gates", () => {
    const page = read("src/app/admin/registers/my-day/page.tsx");
    expect(page).toContain('requirePermission("orders.manage")');
    expect(page).toContain("PageTabs");
    for (const f of [
      "src/app/admin/registers/my-day/page.tsx",
      "src/components/admin/registers/ShopDutiesBoard.tsx",
      "src/components/admin/registers/ShopSuppliesPanel.tsx",
      "src/components/admin/registers/ShopDutiesManage.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
      expect(src, f).not.toMatch(/"use server"/);
    }
    const actions = read("src/app/admin/registers/my-day/actions.ts");
    expect(actions).toMatch(/^"use server"/m);
    const audits = actions.match(/recordAudit\(/g) ?? [];
    expect(audits.length).toBeGreaterThanOrEqual(7);
    for (const fn of ["saveDutyAction", "saveNagSettingsAction", "sendNagTestAction"]) {
      const body = actions.slice(actions.indexOf(`export async function ${fn}`));
      expect(body.slice(0, 200), fn).toContain("requireBooksAccess()");
    }
  });

  it("the reminder cron is scheduled every 15 minutes and authenticated", () => {
    const v = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };
    expect(v.crons).toContainEqual({ path: "/api/cron/shop-duty-nag", schedule: "6-59/15 * * * *" });
    const route = read("src/app/api/cron/shop-duty-nag/route.ts");
    expect(route).toContain("CRON_SECRET");
    expect(route).toContain("shouldRefuseWhenSecretMissing");
    expect(route).toContain("runShopDutyNag()");
  });

  it("the self-test is registered", () => {
    expect(read("scripts/compliance/run-pure-selftests.ts")).toMatch(/assertRan\("shop-duties-core", __runShopDutiesTests\(\), 55\)/);
  });
});
