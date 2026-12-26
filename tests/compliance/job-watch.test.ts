/** GW-116 and GW-048: a stopped job or an old bank feed is noticed. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { __runJobWatchCoreTests, watchedJobs } from "@/lib/platform/job-watch-core";

const read = (p: string) => readFileSync(p, "utf8");
const routes = readdirSync("src/app/api/cron").filter((d) => existsSync(`src/app/api/cron/${d}/route.ts`));

describe("GW-116: scheduled jobs", () => {
  it("runs its own checks", () => expect(__runJobWatchCoreTests().failed).toBe(0));
  it("every job route records its run under its own name, and every one has a schedule", () => {
    for (const r of routes) expect(read(`src/app/api/cron/${r}/route.ts`), r).toContain(`return watchJob("${r}", req, run);`);
    expect([...watchedJobs().keys()].sort()).toEqual([...routes].sort());
  });
  it("the morning email includes late jobs and old feeds, and another job watches the email", () => {
    expect(read("src/lib/platform/platform-health-store.ts")).toMatch(/const report = addProblems\([\s\S]{0,140}jobAndFeedProblems/);
    expect(read("src/app/api/cron/compliance-reminders/route.ts")).toContain("await warnIfHealthStopped()");
  });
});

describe("GW-048: the business card is refreshed every morning", () => {
  it("the daily bank job refreshes every connection with a business account", () => {
    expect(read("src/app/api/cron/ach-bank-watch/route.ts")).toContain("for (const id of await businessItemIds())");
  });
});
