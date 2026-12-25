/**
 * USAGE-5 · preview builds are OFF for every branch except `main`.
 *
 * Vercel bills builds per CPU-minute, and the GitHub deployments API showed
 * 10–24 Preview builds a day on `greenway_website` while PRs were open. The
 * fix is one block in `vercel.json` (`git.deploymentEnabled`), and the
 * behaviour was MEASURED on throwaway branches before it was adopted: the
 * probe commit produced zero deployments and zero commit statuses; a control
 * commit pushed seconds later produced a Preview deployment.
 *
 * This file pins the block so a future "cleanup" cannot silently switch the
 * preview bill back on, and pins the AGENTS.md rule that tells the next
 * session the PR-time Vercel check no longer exists (so nobody pushes empty
 * commits hunting for it).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.resolve(__dirname, "../..", rel), "utf8");

type VercelConfig = {
  git?: { deploymentEnabled?: boolean | Record<string, boolean> };
  crons?: { path: string; schedule: string }[];
};

describe("USAGE-5 · vercel.json disables automatic deployments off `main`", () => {
  const cfg = JSON.parse(read("vercel.json")) as VercelConfig;

  it("keeps the git block in the documented object form (branch → boolean)", () => {
    const enabled = cfg.git?.deploymentEnabled;
    expect(enabled).toBeDefined();
    // `false` would also stop previews, but it would stop PRODUCTION too.
    expect(typeof enabled).toBe("object");
    for (const [branch, value] of Object.entries(enabled as Record<string, boolean>)) {
      expect(typeof branch).toBe("string");
      expect(typeof value).toBe("boolean");
    }
  });

  it("`main` still deploys and every other branch is matched by a `false` rule", () => {
    const enabled = cfg.git?.deploymentEnabled as Record<string, boolean>;
    expect(enabled.main).toBe(true);
    // Vercel: "If a branch matches multiple rules and at least one rule is
    // `true`, a deployment will occur." So the ONLY `true` may be `main`.
    const trueRules = Object.entries(enabled).filter(([, v]) => v === true).map(([k]) => k);
    expect(trueRules).toEqual(["main"]);
    // And the catch-all must be present and `false`, otherwise unspecified
    // branches default to `true` (docs: "any unspecified branch is set to true").
    expect(enabled["**"]).toBe(false);
  });

  it("did not disturb the cron list (rule 12 cadences are pinned elsewhere)", () => {
    const crons = cfg.crons ?? [];
    expect(crons.length).toBe(26); // 26 since GW-110 added the Saturday-night and Sunday-noon CCRS reminder runs; 24 since D-LIST-2 S5 added /api/cron/shop-duty-nag (every 15 minutes at :06; texts on-shift staff the open shop duties, OFF by default, an off tick is one settings read, each slot claimed once in compliance_reminder_log); D232 M-6 added /api/cron/merch-stock (every 6 hours at :40; copies Printful US stock onto the published merch variants with the compare-and-set catalog write; a catalog with no products makes no Printful call). D221 M4 added /api/cron/media-describe (every 10 minutes at :08; the media library vision + SEO worker, lease by compare-and-set, budget cap; an idle tick is one read). D206 added /api/cron/coa-trust-all (every 5 minutes at :01; the overnight re-read-every-COA-and-trust-it job, lease by compare-and-set; an idle tick is one read). D193 added /api/cron/db-vitals (every 10 minutes at :09; database vital signs, clears stuck app connections at Partner Level 2, one email per restart claimed in compliance_reminder_log). D178 S1 added /api/cron/exception-retry (every 5 minutes at :03; retries register exceptions that are system faults, each row claimed by compare-and-swap, at most 6 tries; a quiet tick is one read). G-71a added /api/cron/platform-health (daily 14:25 UTC = 6:25 AM PST / 7:25 AM PDT; asks the database whether the server can still reach every table and function the code uses, records the run, one email per Pacific day claimed in compliance_reminder_log). Fix Phase 3.2a (G-17) added /api/cron/inbound-reconcile (every 15 minutes at :07; the vendor_intake@ mailbox check that pulls in any manifest email the webhook missed, claimed, retried by compare-and-set, alerts claimed once). Fix Phase 1.6b (G-24) added /api/cron/expired-quarantine (daily 11:20 UTC = 4:20 AM PDT / 3:20 AM PST, before the 8 AM open; moves expired edible / liquid edible / tincture / capsule / RSO lots to Quarantine, compare-and-set on active, audited). R19 S13 added /api/cron/lookup-jobs; R46 added /api/cron/content-schedule; R50 A4 added /api/cron/cutover-watch; R41 S0 added /api/cron/ach-approvals-reminder (D-7 daily reminder); R41 S5 added /api/cron/ach-deadline-1pm (1 pm Pacific deadline-day nudge); R41 S9 added /api/cron/ach-funding-8am (8 am Pacific settlement-day funding reminder); R41 S11 added /api/cron/ofac-screening (daily 13:30 UTC OFAC sanctions screen of every payee; never blocks a payment); CCRS S-18a added /api/cron/ccrs-mail (every 5 minutes at :04; reads CCRS's emails from the submitting mailbox, drafts only); R41 S16 added /api/cron/ach-bank-watch (daily 14:15 UTC watch of the Timberland Main account from the Plaid feed; never blocks a payment); R41 S17 added /api/cron/ach-notice-mail (hourly at :50; looks for the Fed's encrypted ACH notice emails; OFF by default, an off tick makes no Google call; never blocks a payment)
    const byPath = new Map(crons.map((c) => [c.path, c.schedule]));
    expect(byPath.get("/api/cron/leafly-menu-sync")).toBe("*/15 * * * *");
    expect(byPath.get("/api/cron/leafly-ack-sweep")).toBe("*/2 * * * *");
    expect(byPath.has("/api/cron/ach-funding-8am")).toBe(true);
  });
});

describe("USAGE-5 · the standing rules describe the new merge gate", () => {
  const agents = read("AGENTS.md").replace(/\s+/g, " ");

  it("rule 13 says previews are off and names the vercel.json block", () => {
    expect(agents).toContain("Preview deployments are OFF for every branch except `main` (USAGE-5)");
    expect(agents).toContain('"deploymentEnabled": {"main": true, "**": false}');
  });

  it("the merge gate no longer waits for a Vercel PR check and requires the post-merge production read", () => {
    expect(agents).toContain("Merge gate while staging is paused and previews are off:");
    expect(agents).toContain("There is no Vercel PR check to wait for");
    expect(agents).toContain("now mandatory rather than optional");
    // The command the next session must run after every merge.
    expect(agents).toContain(
      "gh api repos/mblyman89/GREENWAY-WEBSITE/commits/<sha>/status --jq '.statuses[]|select(.context==\"Vercel – greenway_website\")|.state'",
    );
  });

  it("forbids the two reflexes that would re-create the bill", () => {
    expect(agents).toContain("Do **not** \"fix\" the missing PR check by pushing empty commits");
    expect(agents).toContain("do **not** remove the block to get a preview");
  });
});
