/**
 * src/app/api/cron/content-schedule/route.ts   (R46-S1)
 *
 * The worker behind "Schedule: go live Friday 9 AM / come down Sunday 11 PM"
 * in the website editors, and behind Releases (R46-S2).
 *
 * It decides nothing itself:
 *   - WHAT is due and whether a failure retries -> content-schedule-core.ts
 *     (pure, self-tested);
 *   - HOW a change is made -> applyScheduledChange in
 *     content-schedule-server.ts, which calls the SAME publish functions as
 *     the editors' Publish buttons.
 *
 * SCHEDULING (AGENTS rule 12). vercel.json runs this every 5 minutes (288
 * ticks a day; pinned in vercel.json and by
 * tests/compliance/leafly-certification.test.ts L-34 cadence map). The
 * editor snaps every time UP to the same 5-minute grid, so "9:00 AM" is
 * applied by the 9:00 tick (Vercel Pro has per-minute precision). UTC is
 * irrelevant here: the rows hold UTC instants converted from Pacific when the
 * owner scheduled them (rule 9), so there is no Pacific arithmetic in the
 * cron expression. An idle tick is one indexed query on
 * content_schedule_due_idx and returns skipped "nothing_due".
 *
 * A tick is a REQUEST TO CONSIDER WORKING, never a lock:
 *   - each row is claimed with a compare-and-swap on (status, attempts);
 *   - a doubled tick loses the CAS and counts it under lostClaims;
 *   - a run killed mid-row leaves it "running": after 10 minutes the next
 *     tick retries it (publishing is idempotent), at most 3 attempts;
 *   - a skipped tick only delays a change by 5 minutes.
 *
 * AUTH. The same fail-closed preamble as /api/cron/lookup-jobs (copied, not
 * shared, for the reason recorded in leafly-ack-sweep):
 *   - CRON_SECRET set            -> Bearer must match, else staff session.
 *   - Production + secret unset  -> staff session or 503. Never open.
 *   - Development + unset        -> warn and continue, for local testing.
 *
 * NEWSLETTER QUEUE (D237 N-2, G-112). The same tick also works queued
 * newsletter broadcasts (newsletter_send_recipients, batches of 100) for up
 * to 50 seconds, so no new cron is added (the cron list is pinned). The
 * Send button starts the queue itself; this tick finishes whatever is left
 * and picks up a send whose worker was cut off (4-minute lease). It never
 * throws and never changes this route's status code.
 *
 * SUNDAY CADENCE (D237 N-3, G-113). Before the queue, the tick sends every
 * newsletter the owner or an admin approved whose send time has come (same
 * sendNewsletter as the Send button), and on the reminder day emails the
 * reminder list once if no newsletter is ready. Blog posts are schedule
 * targets too (runContentScheduleTick, kind blog_post).
 */
import { NextRequest, NextResponse } from "next/server";
import { shouldRefuseWhenSecretMissing } from "@/lib/security/fail-closed";
import { getJobStarterSession } from "@/lib/auth/job-session";
import { watchJob } from "@/lib/platform/job-watch-store";
import { constantTimeEqual } from "@/lib/pos/offline-unlock-core";
import { runContentScheduleTick } from "@/lib/cms/content-schedule-server";
import { runNewsletterQueue } from "@/lib/cms/newsletter-queue-server";
import { runNewsletterCadenceTick } from "@/lib/cms/newsletter-cadence-server";

export const dynamic = "force-dynamic";
/** 25 rows a tick, each a few small queries: far below this. */
export const maxDuration = 120;

async function authorize(req: NextRequest): Promise<NextResponse | null> {
  const secret = process.env.CRON_SECRET ?? "";

  if (secret) {
    const header = req.headers.get("authorization") ?? "";
    if (constantTimeEqual(header, `Bearer ${secret}`)) return null; // cron OK
  } else if (shouldRefuseWhenSecretMissing(secret)) {
    const session = await getJobStarterSession(req).catch(() => null);
    if (session) return null;
    return NextResponse.json(
      { error: "CRON_SECRET is not configured; refusing unauthenticated cron calls." },
      { status: 503 },
    );
  } else {
    console.warn("[cron/content-schedule] CRON_SECRET unset \u2014 allowing (dev only).");
    return null;
  }

  const session = await getJobStarterSession(req).catch(() => null);
  if (session) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

async function run(req: NextRequest) {
  const denied = await authorize(req);
  if (denied) return denied;
  // Never throws. A change that fails is recorded on its own row (retried,
  // then "failed" with the reason on the Schedule page); only an unreadable
  // database is a 500, so the logs stay quiet when the system is healthy.
  const result = await runContentScheduleTick();
  const newsletterCadence = await runNewsletterCadenceTick().catch((e: unknown) => ({
    ok: false,
    sent: 0,
    failed: 0,
    reminded: false,
    error: e instanceof Error ? e.message : String(e),
  }));
  const newsletterQueue = await runNewsletterQueue({ budgetMs: 50_000 }).catch((e: unknown) => ({
    ok: false,
    sends: 0,
    batches: 0,
    error: e instanceof Error ? e.message : String(e),
  }));
  return NextResponse.json({ ...result, newsletterCadence, newsletterQueue }, { status: result.ok ? 200 : 500 });
}

/** GW-116: records when this job last finished, so a stopped job is noticed. */
export async function GET(req: NextRequest) {
  return watchJob("content-schedule", req, run);
}

// Vercel Cron uses GET. POST runs the same path.
export async function POST(req: NextRequest) {
  return GET(req);
}
