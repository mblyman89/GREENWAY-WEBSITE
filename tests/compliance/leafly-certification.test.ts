/**
 * SLICE L-4 — the menu-certification gate, asserted against Leafly's LIVE spec.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * `assessMenuCertificationReadiness()` decides whether to tell the owner "you are ready to
 * ask Leafly for menu certification". Getting that wrong is expensive in both directions:
 *
 *   - A FALSE READY sends a request that Leafly rejects on review. Certification requires
 *     two business days' notice, a human reads the logged request activity, and a failed
 *     review costs most of a week before the next attempt.
 *   - A FALSE NOT-READY is just as bad in a quieter way: the owner sits and waits on a
 *     blocker we invented. Finding L-20 is exactly that failure mode, caught here.
 *
 * So the gate is not tested against my summary of Leafly's checklist. It is tested against
 * the vendored OpenAPI document, which is Leafly's own published text, retrieved live and
 * md5-recorded in docs/leafly-specs/SOURCES.md. Where my readiness report and the spec
 * disagreed, the spec won and the report was corrected.
 *
 * This file also holds the promise made in `page.tsx`: it reads `vercel.json` and fails if
 * `LEAFLY_SCHEDULED_SYNC_EXISTS` and reality disagree in EITHER direction.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  GREENWAY_IN_STOCK_MAJORITY_FRACTION,
  LEAFLY_CERTIFICATION_NOTICE_BUSINESS_DAYS,
  LEAFLY_IN_STOCK_REQUIREMENT_TEXT,
  __runLeaflyCertificationTests,
  assessMenuCertificationReadiness,
  type MenuCertificationInputs,
} from "@/lib/leafly/certification-core";
import {
  DAILY_HOUR_DEFAULT,
  INTRADAY_CHOICES,
  INTRADAY_DUE_TOLERANCE_MINUTES,
  INTRADAY_MINUTES_MIN,
} from "@/lib/leafly/schedule-core";
import type { LeaflyReconcileResult } from "@/lib/leafly/readback-core";

const ROOT = process.cwd();

function readText(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}
function readJson(rel: string): Record<string, unknown> {
  return JSON.parse(readText(rel)) as Record<string, unknown>;
}

const openapi = readJson(path.join("docs", "leafly-specs", "menu-integration-v2.openapi.json"));
const specText = String((openapi.info as Record<string, unknown> | undefined)?.description ?? "");

/**
 * The spec description is hard-wrapped markdown, so a sentence Leafly wrote on one logical
 * line can be split across two physical ones ("...and not\n    the use of manual tools").
 * Our criterion strings are single-line. Comparing them against the raw text therefore
 * fails on whitespace alone, which says nothing about whether the wording matches.
 *
 * Collapsing runs of whitespace to a single space makes the comparison test the WORDS,
 * which is the thing that matters. Nothing else is altered: no case folding, no
 * punctuation stripping, so a genuine wording change still fails.
 */
const specFlat = specText.replace(/\s+/g, " ");

/** A reconcile result with nothing wrong, for fixtures. */
const cleanReconcile: LeaflyReconcileResult = {
  ok: true,
  scope: "full",
  sentItemCount: 10,
  readbackItemCount: 10,
  comparedItemCount: 10,
  missingFromLeafly: [],
  extraAtLeafly: [],
  untouchedAtLeafly: null,
  issues: [],
  unverifiable: [],
};

/**
 * The ONLY fixture in this file that passes every criterion. Everything else mutates one
 * field off this, so each test proves exactly one thing.
 */
const allGood: MenuCertificationInputs = {
  credentialsConfigured: true,
  environment: "sandbox",
  authSucceeded: true,
  recentPushStatuses: [200, 200],
  reconcile: cleanReconcile,
  itemCount: 10,
  variantCount: 20,
  inStockVariantCount: 18,
  inStockItemCount: 10,
  ownerAttestsNoManualTools: true,
  scheduledSyncEnabled: true,
};

function statusOf(inputs: MenuCertificationInputs, id: string) {
  return assessMenuCertificationReadiness(inputs).criteria.find((c) => c.id === id)?.status;
}

describe("L-4 · the gate grades Leafly's published checklist and nothing else", () => {
  it("the vendored spec really contains a certification checklist", () => {
    expect(specText).toContain("#### Certification Checklist");
    expect(specText).toContain("verifying the logged activity");
  });

  it("grades exactly five criteria — none invented, none dropped", () => {
    expect(assessMenuCertificationReadiness(allGood).criteria).toHaveLength(5);
  });

  it("every criterion's wording traces to Leafly's spec", () => {
    // Each criterion quotes Leafly. Assert a distinctive phrase from each against the
    // live spec text so a reworded criterion cannot silently stop matching the source.
    const phrases = [
      "successfully authenticates",
      "200-level",
      "manual tools (e.g., postman or curl)",
      "Full menu updates across items at a cadence of once per day",
      "most items are in stock",
    ];
    for (const phrase of phrases) {
      expect(specFlat).toContain(phrase);
    }
  });

  it("the five criterion ids are stable and unique", () => {
    // The admin UI and the audit trail branch on these.
    const ids = assessMenuCertificationReadiness(allGood).criteria.map((c) => c.id);
    expect(ids).toEqual(["auth", "responses", "no_manual_tools", "cadence", "data_quality"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("two business days' notice is Leafly's requirement, not a guess", () => {
    expect(LEAFLY_CERTIFICATION_NOTICE_BUSINESS_DAYS).toBe(2);
    expect(assessMenuCertificationReadiness(allGood).noticeBusinessDays).toBe(2);
  });
});

/**
 * FINDING L-20 — the paraphrase that would have blocked a legitimate request.
 *
 * My readiness report condensed Leafly's "Variants contain inventory that reflect most
 * items are in stock" into "most variants in stock". The graded unit changed from item to
 * variant, which inverts the result for any shop that stocks its products in one size.
 */
describe("L-4 · finding L-20: in-stock is graded per ITEM, in Leafly's words", () => {
  it("the requirement string is Leafly's, character for character, and is IN the spec", () => {
    expect(LEAFLY_IN_STOCK_REQUIREMENT_TEXT).toBe(
      "Variants contain inventory that reflect most items are in stock",
    );
    expect(specFlat).toContain(LEAFLY_IN_STOCK_REQUIREMENT_TEXT);
  });

  it("the spec says 'most items', and never 'most variants'", () => {
    // The direct proof that the paraphrase was wrong.
    expect(specText).toContain("most items are in stock");
    // Checked on the flattened text as well: if the phrase were ever wrapped as
    // "most\nvariants" the raw check would pass vacuously.
    expect(specFlat).not.toContain("most variants");
    expect(specText).not.toContain("most variants");
  });

  it("Leafly's publishing rule confirms one in-stock size publishes an item", () => {
    // This is WHY the item is the right unit, not merely that the words say so.
    expect(specText).toContain(
      "Items are published to the consumer site automatically if they're",
    );
    expect(specText).toContain("received via the API with inventory associated");
  });

  it("every product stocked in one size PASSES, though only 33% of variants are", () => {
    // The exact scenario the paraphrase got backwards.
    expect(
      statusOf(
        { ...allGood, itemCount: 10, inStockItemCount: 10, variantCount: 30, inStockVariantCount: 10 },
        "data_quality",
      ),
    ).toBe("pass");
  });

  it("...and the whole gate reports ready for that shop", () => {
    // Proves the corrected unit actually unblocks the owner end to end, not just in one
    // criterion's status field.
    const r = assessMenuCertificationReadiness({
      ...allGood,
      itemCount: 10,
      inStockItemCount: 10,
      variantCount: 30,
      inStockVariantCount: 10,
    });
    expect(r.readyToRequest).toBe(true);
    expect(r.blockers).toHaveLength(0);
  });

  it("most products sold out FAILS, even if every remaining size is stocked", () => {
    // The converse. Grading variants here would have wrongly PASSED (9 of 9 = 100%).
    expect(
      statusOf(
        { ...allGood, itemCount: 20, inStockItemCount: 3, variantCount: 9, inStockVariantCount: 9 },
        "data_quality",
      ),
    ).toBe("fail");
  });

  it("the finding text quotes Leafly and disowns our own threshold", () => {
    const finding =
      assessMenuCertificationReadiness({
        ...allGood,
        itemCount: 20,
        inStockItemCount: 3,
      }).criteria.find((c) => c.id === "data_quality")?.finding ?? "";
    expect(finding).toContain(LEAFLY_IN_STOCK_REQUIREMENT_TEXT);
    expect(finding).toContain("ours, not");
    expect(finding).toContain("3 of 20");
    // And it must not reintroduce the paraphrase.
    expect(finding).not.toContain("most variants in stock");
  });

  it("the majority threshold is ours, is a floor, and the boundary is exact", () => {
    expect(GREENWAY_IN_STOCK_MAJORITY_FRACTION).toBe(0.5);
    // Exactly half passes; one below fails.
    expect(statusOf({ ...allGood, itemCount: 20, inStockItemCount: 10 }, "data_quality")).toBe("pass");
    expect(statusOf({ ...allGood, itemCount: 20, inStockItemCount: 9 }, "data_quality")).toBe("fail");
  });
});

describe("L-4 · the gate fails CLOSED", () => {
  it("no credentials fails authentication and blocks", () => {
    const r = assessMenuCertificationReadiness({ ...allGood, credentialsConfigured: false });
    expect(statusOf({ ...allGood, credentialsConfigured: false }, "auth")).toBe("fail");
    expect(r.readyToRequest).toBe(false);
  });

  it("credentials saved but never used is UNKNOWN, not a pass", () => {
    // The distinction that keeps the gate honest: untested is not the same as working.
    expect(statusOf({ ...allGood, authSucceeded: null }, "auth")).toBe("unknown");
    expect(
      assessMenuCertificationReadiness({ ...allGood, authSucceeded: null }).readyToRequest,
    ).toBe(false);
  });

  it("a rejected token exchange fails", () => {
    expect(statusOf({ ...allGood, authSucceeded: false }, "auth")).toBe("fail");
  });

  it("an empty request log cannot pass — Leafly grades logged activity", () => {
    expect(statusOf({ ...allGood, recentPushStatuses: [] }, "responses")).toBe("fail");
  });

  it("earlier errors that were CORRECTED pass, exactly as Leafly's wording allows", () => {
    expect(statusOf({ ...allGood, recentPushStatuses: [400, 500, 200] }, "responses")).toBe("pass");
  });

  it("but the most recent request must succeed", () => {
    expect(statusOf({ ...allGood, recentPushStatuses: [200, 200, 400] }, "responses")).toBe("fail");
  });

  it("chronological order is load-bearing, not cosmetic", () => {
    // Same statuses, opposite order, opposite verdict. If the caller ever forgets to
    // reverse the newest-first log, this is the behaviour that changes.
    expect(statusOf({ ...allGood, recentPushStatuses: [400, 200] }, "responses")).toBe("pass");
    expect(statusOf({ ...allGood, recentPushStatuses: [200, 400] }, "responses")).toBe("fail");
  });

  it("only 2xx counts — Leafly says '200-level', so 3xx is NOT a success", () => {
    // ADDED BECAUSE A MUTATION SURVIVED. Widening the success test to `<= 399` passed
    // every existing case, because no fixture used a 3xx status at all. Leafly's wording
    // is "Successful (200-level) responses are being solicited from the Menu API" -- a
    // 301 or 304 is not that. In practice a 3xx here means the request was redirected
    // and the menu was never stored, which is precisely the silent failure this
    // criterion exists to catch.
    expect(specFlat).toContain("Successful (200-level) responses");
    for (const redirect of [300, 301, 302, 304, 307, 308, 399]) {
      expect(statusOf({ ...allGood, recentPushStatuses: [redirect] }, "responses")).toBe("fail");
    }
  });

  it("the 2xx boundary is exact at both ends", () => {
    for (const ok of [200, 201, 204, 299]) {
      expect(statusOf({ ...allGood, recentPushStatuses: [ok] }, "responses")).toBe("pass");
    }
    for (const notOk of [199, 300, 400, 401, 429, 500]) {
      expect(statusOf({ ...allGood, recentPushStatuses: [notOk] }, "responses")).toBe("fail");
    }
  });

  it("a 3xx among earlier pushes still counts as an error that was corrected", () => {
    // Consistency check: if 3xx is a failure, it must be reported as one of the
    // "errors ... corrected on subsequent requests", not ignored.
    const finding =
      assessMenuCertificationReadiness({
        ...allGood,
        recentPushStatuses: [302, 200],
      }).criteria.find((c) => c.id === "responses")?.finding ?? "";
    expect(finding).toContain("302");
  });

  it("no scheduled sync fails the cadence criterion", () => {
    expect(statusOf({ ...allGood, scheduledSyncEnabled: false }, "cadence")).toBe("fail");
  });

  it("a never-reconciled menu cannot claim data quality", () => {
    // A 200 from Leafly means "accepted", not "stored what you meant".
    expect(statusOf({ ...allGood, reconcile: null }, "data_quality")).toBe("fail");
  });

  it("a reconcile with errors fails data quality", () => {
    const bad: LeaflyReconcileResult = {
      ...cleanReconcile,
      ok: false,
      issues: [
        { severity: "error", code: "image_dropped", itemId: "SKU-1", message: "Photo missing." },
      ],
    };
    expect(statusOf({ ...allGood, reconcile: bad }, "data_quality")).toBe("fail");
  });

  it("an empty menu fails data quality", () => {
    expect(
      statusOf(
        { ...allGood, itemCount: 0, inStockItemCount: 0, variantCount: 0, inStockVariantCount: 0 },
        "data_quality",
      ),
    ).toBe("fail");
  });

  it("an all-default/empty input set is not ready, with reasons", () => {
    const r = assessMenuCertificationReadiness({
      credentialsConfigured: false,
      environment: "sandbox",
      authSucceeded: null,
      recentPushStatuses: [],
      reconcile: null,
      itemCount: 0,
      variantCount: 0,
      inStockVariantCount: 0,
      inStockItemCount: 0,
      ownerAttestsNoManualTools: null,
      scheduledSyncEnabled: false,
    });
    expect(r.readyToRequest).toBe(false);
    expect(r.blockers.length).toBeGreaterThan(0);
    // Every blocker must be actionable prose, not a code.
    for (const b of r.blockers) expect(b.length).toBeGreaterThan(20);
  });

  it("every non-passing criterion carries a remedy, and passing ones do not", () => {
    const r = assessMenuCertificationReadiness({
      ...allGood,
      credentialsConfigured: false,
      scheduledSyncEnabled: false,
      reconcile: null,
    });
    for (const c of r.criteria) {
      if (c.status === "pass") expect(c.remedy).toBe("");
      else expect(c.remedy.length).toBeGreaterThan(20);
    }
  });

  it("the headline never says 'ready' when it is not", () => {
    const r = assessMenuCertificationReadiness({ ...allGood, credentialsConfigured: false });
    expect(r.headline.toLowerCase()).toContain("not ready");
  });
});

describe("L-4 · the manual-tools criterion is attested, never auto-passed", () => {
  it("unanswered is 'attest' — not a pass and not a failure", () => {
    // The app cannot see what tool made a past request, and this criterion is
    // retroactive. Guessing either way is the single most expensive wrong answer.
    expect(statusOf({ ...allGood, ownerAttestsNoManualTools: null }, "no_manual_tools")).toBe(
      "attest",
    );
  });

  it("'attest' still blocks readiness — only a real pass unblocks", () => {
    expect(
      assessMenuCertificationReadiness({ ...allGood, ownerAttestsNoManualTools: null })
        .readyToRequest,
    ).toBe(false);
  });

  it("admitting Postman/curl use fails and points at Ben Scott", () => {
    const c = assessMenuCertificationReadiness({
      ...allGood,
      ownerAttestsNoManualTools: false,
    }).criteria.find((x) => x.id === "no_manual_tools");
    expect(c?.status).toBe("fail");
    expect(c?.remedy).toContain("Ben Scott");
  });

  it("the disqualifying wording is Leafly's own", () => {
    const c = assessMenuCertificationReadiness(allGood).criteria.find(
      (x) => x.id === "no_manual_tools",
    );
    // Compared against the whitespace-flattened spec because Leafly hard-wraps this
    // sentence mid-clause. The words must match exactly; only line breaks are forgiven.
    expect(c?.leaflyRequirement ?? "@@missing@@").toBe(
      "Request signatures indicate the presence of an automated application and not the " +
        "use of manual tools (e.g., postman or curl)",
    );
    expect(specFlat).toContain(c?.leaflyRequirement ?? "@@nope@@");
  });
});

describe("L-4 · environment is a blocker but NOT a sixth criterion", () => {
  it("production blocks readiness without adding a criterion", () => {
    const r = assessMenuCertificationReadiness({ ...allGood, environment: "production" });
    expect(r.readyToRequest).toBe(false);
    expect(r.criteria).toHaveLength(5);
    expect(r.blockers.join(" ")).toContain("PRODUCTION");
  });

  it("sandbox with everything satisfied is the only way to reach ready", () => {
    const r = assessMenuCertificationReadiness(allGood);
    expect(r.readyToRequest).toBe(true);
    expect(r.blockers).toHaveLength(0);
    expect(r.headline).toContain("2 business days");
  });
});

/**
 * The promise made in `src/app/admin/integrations/leafly/page.tsx`:
 *
 *   "tests/compliance/leafly-certification.test.ts asserts vercel.json still has no
 *    Leafly cron, so the day somebody adds one that test fails and points here."
 *
 * `LEAFLY_SCHEDULED_SYNC_EXISTS` is a hand-maintained constant, and a hand-maintained
 * constant about infrastructure drifts the moment someone ships the infrastructure. This
 * ties it to the file that decides the truth.
 */
describe("L-4 · the cadence constant cannot drift from vercel.json", () => {
  const vercel = readJson("vercel.json");
  const crons = (vercel.crons ?? []) as { path?: string; schedule?: string }[];
  const pageSource = readText(path.join("src", "app", "admin", "integrations", "leafly", "page.tsx"));

  it("vercel.json declares crons in the expected shape", () => {
    expect(Array.isArray(crons)).toBe(true);
    for (const c of crons) {
      expect(typeof c.path).toBe("string");
      expect(typeof c.schedule).toBe("string");
    }
  });

  // SLICE L-7. This block previously read:
  //
  //     it("no declared cron syncs Leafly", ...)  expect(leaflyCrons).toEqual([])
  //
  // That was correct when written and is now false: L-7 added the cron, which is
  // exactly the event the L-4 comment predicted ("the day somebody adds one that
  // test fails and points here"). It failed, it pointed here, and this is the
  // update. The gate is not weakened -- it is inverted and tightened, because a
  // cron that exists can be wrong in more ways than a cron that does not.
  //
  // SLICE L-33 ADDED THE SECOND ONE, and this is the same event happening a
  // second time. The test failed, it pointed here, and this is the update.
  //
  // The two crons do unrelated jobs and must not be confused:
  //   • leafly-menu-sync  — pushes the MENU to Leafly (L-7, cadence graded by
  //                         Leafly's certification checklist).
  //   • leafly-ack-sweep  — acknowledges inbound ORDERS whose arrival webhook
  //                         was missed (L-33), so they are not auto-cancelled.
  //
  // The gate is tightened rather than relaxed: it now pins BOTH paths by name
  // and asserts they are distinct, so a third Leafly cron — or a rename that
  // silently points the sweep at the menu sync — still fails here.
  it("exactly two declared crons touch Leafly, and they do different jobs", () => {
    const leaflyCrons = crons.filter((c) => (c.path ?? "").toLowerCase().includes("leafly"));
    expect(leaflyCrons).toHaveLength(2);
    const paths = leaflyCrons.map((c) => c.path).sort();
    expect(paths).toEqual(["/api/cron/leafly-ack-sweep", "/api/cron/leafly-menu-sync"]);
  });

  it("the Leafly order-acknowledge sweep route exists and delegates", () => {
    // Same reasoning as the menu-sync route test below: a cron pointing at a
    // path with no handler deploys happily and 404s on every tick forever, which
    // looks like a working schedule in vercel.json and is not one.
    const routePath = path.join("src", "app", "api", "cron", "leafly-ack-sweep", "route.ts");
    expect(existsSync(path.join(ROOT, routePath))).toBe(true);
    const routeSource = readText(routePath);
    // It must delegate, not re-decide. The selection rule is a pure core with
    // a large exhaustive self-test (18,000+ assertions since L-34);
    // reimplementing any of it in the route throws that away.
    expect(routeSource).toContain("sweepUnacknowledgedLeaflyOrders");
    // Fail-closed like every other cron on this project.
    expect(routeSource).toContain("shouldRefuseWhenSecretMissing");
    expect(routeSource).toContain("CRON_SECRET");
  });

  it("the Leafly cron route actually exists on disk", () => {
    // A cron pointing at a path with no route handler deploys happily and 404s
    // once a day forever, which looks like a working schedule in vercel.json and
    // is not one.
    const routePath = path.join("src", "app", "api", "cron", "leafly-menu-sync", "route.ts");
    expect(existsSync(path.join(ROOT, routePath))).toBe(true);
    const routeSource = readText(routePath);
    // It must delegate, not re-decide. The whole value of the pure core is lost
    // if timing logic gets reimplemented in the route.
    expect(routeSource).toContain("runScheduledLeaflySync");
    // And it must be fail-closed like every other cron on this project.
    expect(routeSource).toContain("shouldRefuseWhenSecretMissing");
    expect(routeSource).toContain("CRON_SECRET");
  });

  // SLICE L-34 — VERCEL PRO. This block previously read "every cron schedule
  // runs at most once per day (Vercel Hobby limit)" and pinned the minute and
  // hour fields to plain integers. That was a MEASURED constraint on Hobby and
  // it did its job: the day the cadence was raised it failed and pointed here.
  // The project is now on Vercel Pro (required for deploying this project at
  // all -- see AGENTS.md "Vercel plan"). Vercel's cron documentation for Pro:
  // minimum interval once per minute, per-minute scheduling precision, 100
  // cron jobs per project.
  //
  // The gate is NOT deleted, it is replaced with a stricter one. Instead of
  // "integers only", every expression is PARSED and the number of runs per day
  // is computed, and each cron is pinned to the cadence it was designed for.
  // A typo ("*/2" landing on the menu sync), an accidental every-minute
  // expression, or a sub-daily compliance cron all fail here by name.
  function countField(field: string, lo: number, hi: number): number | null {
    // Supports the forms this project uses: "*", "*/N", "N". Anything else
    // (lists, ranges, names) returns null so the test fails loudly rather
    // than guessing what the expression means.
    if (field === "*") return hi - lo + 1;
    const step = /^\*\/(\d+)$/.exec(field);
    if (step) {
      const n = Number.parseInt(step[1]!, 10);
      if (!(n >= 1)) return null;
      return Math.floor((hi - lo) / n) + 1;
    }
    // R50 A4: "A-B/N" (a step over a range), so a 5-minute cron can be
    // offset off another 5-minute cron's minutes (2-59/5 = :02, :07, ...).
    const ranged = /^(\d+)-(\d+)\/(\d+)$/.exec(field);
    if (ranged) {
      const [a, b, n] = [ranged[1], ranged[2], ranged[3]].map((x) => Number.parseInt(x!, 10)) as [number, number, number];
      if (!(n >= 1) || a < lo || b > hi || a > b) return null;
      return Math.floor((b - a) / n) + 1;
    }
    if (/^\d+$/.test(field)) {
      const v = Number.parseInt(field, 10);
      return v >= lo && v <= hi ? 1 : null;
    }
    return null;
  }
  /** The only weekly schedules allowed (GW-110: CCRS reminders, Saturday 7-8 pm and Sunday noon Pacific, summer and winter). */
  const WEEKLY_OK = new Set(["0 3-4/1 * * 0", "0 19-20/1 * * 0"]);
  function runsPerDay(schedule: string): number | null {
    const parts = schedule.trim().split(/\s+/);
    if (parts.length !== 5) return null;
    const [minute, hour, dom, month, dow] = parts as [string, string, string, string, string];
    // GW-110: one weekday (0-6) is a weekly job; the runs are per day it is on.
    if (dom !== "*" || month !== "*" || !(dow === "*" || (WEEKLY_OK.has(schedule) && /^[0-6]$/.test(dow)))) return null;
    const m = countField(minute, 0, 59);
    const h = countField(hour, 0, 23);
    if (m === null || h === null) return null;
    return m * h;
  }
  function stepMinutes(schedule: string): number | null {
    const [minute, hour] = schedule.trim().split(/\s+/);
    const step = /^\*\/(\d+)$/.exec(minute ?? "");
    if (!step || hour !== "*") return null;
    return Number.parseInt(step[1]!, 10);
  }

  it("the cron parser used below is itself correct (test the test)", () => {
    expect(runsPerDay("0 16 * * *")).toBe(1);
    expect(runsPerDay("*/2 * * * *")).toBe(720);
    expect(runsPerDay("*/15 * * * *")).toBe(96);
    expect(runsPerDay("* * * * *")).toBe(1440);
    expect(runsPerDay("0 * * * *")).toBe(24);
    expect(runsPerDay("1,2 3 * * *")).toBeNull();
    expect(runsPerDay("0 3 * * 1")).toBeNull();
    expect(runsPerDay("0 99 * * *")).toBeNull();
    expect(runsPerDay("*/0 * * * *")).toBeNull();
    expect(runsPerDay("0 3 * *")).toBeNull();
    expect(runsPerDay("2-59/5 * * * *")).toBe(288); // :02 :07 ... :57
    expect(runsPerDay("0-59/5 * * * *")).toBe(288);
    expect(runsPerDay("2-30/5 * * * *")).toBe(6 * 24); // :02 :07 :12 :17 :22 :27
    expect(runsPerDay("5-2/5 * * * *")).toBeNull();
    expect(runsPerDay("2-60/5 * * * *")).toBeNull();
    expect(runsPerDay("2-59/0 * * * *")).toBeNull();
    expect(runsPerDay("0 20-21/1 * * *")).toBe(2); // R41 S5: 20:00 and 21:00 UTC
    expect(stepMinutes("*/2 * * * *")).toBe(2);
    expect(stepMinutes("0 12 * * *")).toBeNull();
  });

  it("every cron schedule parses and respects the Vercel Pro limits (L-34)", () => {
    // Pro: at most 100 cron jobs; nothing more frequent than once per minute.
    expect(crons.length).toBeLessThanOrEqual(100);
    for (const c of crons) {
      const n = runsPerDay(c.schedule ?? "");
      expect(n, `cron "${c.path}" schedule "${c.schedule}" must parse`).not.toBeNull();
      expect(n!, `cron "${c.path}"`).toBeGreaterThanOrEqual(1);
      expect(n!, `cron "${c.path}"`).toBeLessThanOrEqual(1440);
    }
  });

  it("each cron runs at exactly its designed cadence (L-34)", () => {
    // The two Leafly crons and the S13 batch lookup worker are the only
    // sub-daily jobs (the worker runs every minute and an idle tick is one
    // indexed query; R19 S13). Everything else is a
    // once-a-day report or sync and has no reason to run more often --
    // compliance reminders and the regulatory watch in particular must not
    // start emailing the owner 96 times a day because of a copy-paste.
    const expected: Record<string, number> = {
      "/api/cron/leafly-ack-sweep": 720, // every 2 minutes
      "/api/cron/leafly-menu-sync": 96, //  every 15 minutes
      "/api/cron/lookup-jobs": 1440, //    every minute (S13 batch lookup worker)
      "/api/cron/content-schedule": 288, // every 5 minutes (R46 scheduled publish; editor snaps times to the same grid)
      "/api/cron/ach-deadline-1pm": 2, //  20:00 and 21:00 UTC = 1 pm Pacific in PDT / PST (R41 S5); the pure planner sends only from 1:00 pm Pacific to the 4:00 pm cutoff, each file claimed once
      "/api/cron/ach-funding-8am": 2, //  15:00 and 16:00 UTC = 8 am Pacific in PDT / PST (R41 S9); the pure planner sends only from 8:00 am Pacific to the 9:00 am funding deadline on the settlement day, each file claimed once
      "/api/cron/cutover-watch": 288, //   every 5 minutes at :02, :07 ... (offset off content-schedule's minutes; R50 A4: harvest / import failure alerts; each alert claimed once, an idle tick sends nothing)
      "/api/cron/ccrs-mail": 288, //       every 5 minutes at :04, :09 ... (CCRS S-18a: reads CCRS's confirmation / error-CSV emails from the submitting mailbox; each Gmail id stored once, a quiet tick writes nothing)
      "/api/cron/inbound-reconcile": 96, // every 15 minutes at :07, :22, :37, :52 (Fix Phase 3.2a G-17: the vendor_intake@ mailbox check; pulls in any email the webhook missed under the insert-first delivery claim, retries temporary failures by compare-and-set, each alert claimed once; a quiet tick writes nothing)
      "/api/cron/exception-retry": 288, // every 5 minutes at :03, :08 ... (D178 S1: retries register exceptions that are system faults; each row claimed by compare-and-swap, at most 6 tries; a quiet tick is one read and writes nothing)
      "/api/cron/db-vitals": 144, //      every 10 minutes at :09, :19 ... (D193 DB health B: database vital signs; clears stuck app connections at Partner Level 2; one email per restart or per hour of trouble, each claimed first; a healthy tick is one small read)
      "/api/cron/coa-trust-all": 288, // every 5 minutes at :01, :06 ... (D206: the overnight "re-read every COA and trust it" job; lease by compare-and-set; an idle tick is one read and writes nothing)
      "/api/cron/media-describe": 144, // every 10 minutes at :08, :18 ... (every 5-minute offset is taken; shares :08 only with exception-retry's one-read tick) (D221 M4: the media library vision + SEO worker; lease by compare-and-set, budget cap, an idle tick is one read and writes nothing)
      "/api/cron/merch-stock": 4, //      every 6 hours at :40 (D232 M-6 G-83: copies Printful US stock onto the published merch variants; one Printful read per garment, compare-and-set write, audited as cron:merch-stock)
      "/api/cron/ach-notice-mail": 24, //  hourly at :50 (R41 S17: the Fed's encrypted ACH notice emails; OFF by default and an off tick is one settings read with no Google call; each Gmail id stored once, each owner email claimed once per stored email)
      "/api/cron/shop-duty-nag": 96, //   every 15 minutes at :06, :21, :36, :51 (D-LIST-2 S5: texts on-shift staff the open shop duties at the owner's frequency, 15 min to 3 h; OFF by default and an off tick is one settings read; each slot claimed once in compliance_reminder_log)
    };
    for (const c of crons) {
      const want = WEEKLY_OK.has(c.schedule ?? "") ? 2 : (expected[c.path ?? ""] ?? 1);
      if (WEEKLY_OK.has(c.schedule ?? "")) expect(c.path).toBe("/api/cron/compliance-reminders");
      expect(runsPerDay(c.schedule ?? ""), `cron "${c.path}" schedule "${c.schedule}"`).toBe(want);
    }
  });

  it("the menu-sync tick is fine enough for every interval the owner can pick (L-34)", () => {
    // The owner's intraday choices start at INTRADAY_MINUTES_MIN. A tick
    // coarser than that silently turns "every 15 minutes" into "every hour"
    // (which is exactly what happened on Hobby: one tick a day, whatever the
    // setting said). The tick must also divide 60 so it lands in every hour,
    // which is what lets the configured daily-full hour be honoured year-round
    // in both PDT and PST without the catch-up rule.
    const leafly = crons.find((c) => (c.path ?? "").includes("leafly-menu-sync"));
    const step = stepMinutes(leafly?.schedule ?? "");
    expect(step).not.toBeNull();
    expect(step!).toBeLessThanOrEqual(INTRADAY_MINUTES_MIN);
    expect(60 % step!).toBe(0);
    for (const choice of INTRADAY_CHOICES) {
      // Every offered interval is a whole number of ticks, so the tolerance
      // window (INTRADAY_DUE_TOLERANCE_MINUTES) is the only slack needed.
      expect(choice % step!, `interval ${choice} vs tick ${step}`).toBe(0);
    }
    expect(INTRADAY_DUE_TOLERANCE_MINUTES).toBeLessThan(step!);
    // DAILY_HOUR_DEFAULT is still imported and meaningful: with an hourly-or-
    // finer tick every Pacific hour is visited, including this one.
    expect(DAILY_HOUR_DEFAULT).toBeGreaterThanOrEqual(0);
    expect(DAILY_HOUR_DEFAULT).toBeLessThanOrEqual(23);
  });

  it("the ack-sweep tick gives every order several chances inside Leafly's window (L-34)", () => {
    // Leafly auto-cancels an order it has not seen acknowledged by
    // `acknowledgeBy`. The sweep only acts on orders at least
    // SWEEP_GRACE_MS old and at least SWEEP_DEADLINE_MARGIN_MS before the
    // deadline. At a 2-minute tick that is several attempts per order rather
    // than a once-a-day lottery (see scripts/recon/l34-cadence-probe.mts).
    const sweep = crons.find((c) => (c.path ?? "").includes("leafly-ack-sweep"));
    const step = stepMinutes(sweep?.schedule ?? "");
    expect(step).not.toBeNull();
    expect(step!).toBeGreaterThanOrEqual(1);
    expect(step!).toBeLessThanOrEqual(3);
  });

  it("AGENTS.md records the Vercel Pro rule, and it agrees with vercel.json (L-34)", () => {
    // The standing rule is what the next session reads first. If it says one
    // cadence and vercel.json says another, the next person "fixes" the wrong
    // one. So the rule's stated cadences are checked against the parsed file.
    const agents = readText("AGENTS.md");
    expect(agents).toMatch(/\*\*Vercel plan: PRO \(required\)/);
    expect(agents).toMatch(/once per minute/);
    expect(agents).toMatch(/Delivery is best effort/);
    expect(agents).toMatch(/\$0\.60 per million/);
    const flat = agents.replace(/\s+/g, " ");
    const sweep = crons.find((c) => c.path === "/api/cron/leafly-ack-sweep");
    const menu = crons.find((c) => c.path === "/api/cron/leafly-menu-sync");
    expect(flat).toContain(`\`leafly-ack-sweep\` every ${stepMinutes(sweep?.schedule ?? "")} min`);
    expect(flat).toContain(`\`leafly-menu-sync\` every ${stepMinutes(menu?.schedule ?? "")} min`);
    // The owner was explicit that the plan change does NOT alter how code
    // reaches main. Rules 6 and 7 must still be there, verbatim in substance.
    expect(agents).toContain("gh pr merge <n> --rebase --delete-branch --admin");
    expect(agents).toContain("Every commit MUST be authored `Greenway Dev <dev@greenwaymarijuana.com>`");
  });

  it("the page's constant matches reality in BOTH directions", () => {
    // The whole point. If someone adds a Leafly cron and forgets the constant, this
    // fails. If someone flips the constant without adding a cron, this also fails.
    const declared = /const LEAFLY_SCHEDULED_SYNC_EXISTS = (true|false);/.exec(pageSource);
    expect(declared).not.toBeNull();
    const constantSaysYes = declared?.[1] === "true";
    const realitySaysYes = crons.some((c) => (c.path ?? "").toLowerCase().includes("leafly"));
    expect(constantSaysYes).toBe(realitySaysYes);
  });

  it("the page feeds that constant into the cadence criterion", () => {
    // Guards against the constant existing but being ignored — which is how the original
    // `syncMode === "post" || syncMode === "put"` bug produced a permanent false pass.
    expect(pageSource).toContain("scheduledSyncEnabled: LEAFLY_SCHEDULED_SYNC_EXISTS");
  });

  it("the page does not derive cadence from syncMode", () => {
    // syncMode only ever chooses POST vs PUT for a hand-triggered push. Deriving cadence
    // from it is always true, i.e. a meaningless pass. Never again.
    expect(pageSource).not.toMatch(/scheduledSyncEnabled:\s*settings\.syncMode/);
  });

  it("the page counts in-stock ITEMS, not variants, for the gate (finding L-20)", () => {
    expect(pageSource).toContain("inStockItemCount");
    expect(pageSource).toMatch(/item\.variants\.some\(\(v\) => v\.inventoryLevel > 0\)/);
  });
});

describe("L-4 · the certification gate never throws", () => {
  it("survives nonsense numbers without crashing", () => {
    const nonsense: MenuCertificationInputs[] = [
      { ...allGood, itemCount: -5, inStockItemCount: -5 },
      { ...allGood, variantCount: 0, inStockVariantCount: 99 },
      { ...allGood, itemCount: 0, inStockItemCount: 99 },
      { ...allGood, recentPushStatuses: [0, -1, 99999] },
    ];
    for (const inputs of nonsense) {
      expect(() => assessMenuCertificationReadiness(inputs)).not.toThrow();
      const r = assessMenuCertificationReadiness(inputs);
      expect(r.criteria).toHaveLength(5);
      expect(r.headline.length).toBeGreaterThan(10);
    }
  });
});

describe("L-4 · the pure self-tests are wired in", () => {
  it("certification-core self-tests all pass", () => {
    const r = __runLeaflyCertificationTests();
    expect(r.failed).toBe(0);
    expect(r.passed).toBeGreaterThan(60);
  });
});
