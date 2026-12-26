/**
 * src/app/api/cron/lookup-jobs/route.ts   (bible SLICE S13, Phase 2, Ring 1)
 *
 * The worker behind "Look up all N products on this manifest".
 *
 * The button only writes a job (lookup_jobs + one lookup_job_items row per
 * product). THIS route does the work, on the server, on a schedule, so the
 * batch keeps going after the person closes the tab (bible S13 acceptance:
 * "survives closing the tab"). It decides nothing itself:
 *
 *   - WHAT to do and WHEN to stop -> lookup-job-core.ts (pure, self-tested).
 *   - HOW one product is looked up -> runOneItem in lookup-job-server.ts,
 *     which calls the SAME recall / lookup / attach functions as the row's
 *     AI Lookup + Save selected. One code path; a fix to one fixes both.
 *
 * SCHEDULING (AGENTS rule 12). vercel.json runs this every minute (1,440
 * ticks a day; the expression is pinned in vercel.json and by
 * tests/compliance/leafly-certification.test.ts and cannot be quoted here
 * because its characters would close this comment). An idle tick costs one
 * indexed query on lookup_jobs_open_idx and returns skipped "no_job".
 *
 * A tick is a REQUEST TO CONSIDER WORKING, never a lock:
 *   - the job lease is taken with a compare-and-swap on lease_token;
 *   - LOOKUP_LEASE_MS (840 s) outlives maxDuration (800 s), so a live run is
 *     never overtaken, and the ticks that land while it runs see "leased";
 *   - each product is claimed with a compare-and-swap on (status, attempts);
 *   - a run killed mid-product leaves the item "running": the next lease
 *     requeues it once, then fails it with a plain reason;
 *   - a doubled tick loses the lease CAS and returns "leased";
 *   - a skipped tick only delays the batch by one minute.
 *
 * TIME. maxDuration 800 s is the Vercel Pro maximum with Fluid compute (docs
 * "Vercel Functions Limits", last updated 2026-08-24, read 2026-10-01). Work
 * stops being STARTED at LOOKUP_TICK_BUDGET_MS (760 s) minus one worst-case
 * product (LOOKUP_ITEM_WORST_MS, 300 s: the web lookup's own 290 s abort
 * plus reads and writes), so a product is only started when it can finish,
 * and at most LOOKUP_MAX_ITEMS_PER_TICK (12) per run.
 *
 * FLAG. MANIFEST_BATCH_LOOKUP (default on). Off: returns before any database
 * read. AI_API_KEY unset or ATTACH_FACTS_V2 off: returns before any write.
 *
 * R74 S13 (no new cron). When a tick had no product to look up, it runs the
 * automatic onboarding Start of rebuilt Cultivera manifests
 * (runCultiveraAutoStart, 600 s budget, its own lease in site_settings).
 *
 * D244 E-5 (no new cron). When nothing else ran, it drafts products queued by
 * "Draft with AI" on the Bulk AI page (runBulkAiV2, 540 s budget, its own
 * lease in site_settings).
 *
 * D244 R-4 (no new cron). A minute whose enrichment drafted nothing then
 * indexes photos for semantic search (runMediaEmbedTick, its own lease,
 * 120 s; an idle state is one site_settings read). The 540 s live budget
 * counts from before the overnight tick, so live + index stay inside 800 s.
 *
 * D244 R-3 (no new cron). On the same idle tick, the OVERNIGHT enrichment
 * batch (runEnrichBatchTick, 420 s budget, its own lease) polls Google,
 * saves finished drafts and sends queued products as one Gemini batch. A
 * tick where it sent or saved something leaves the live drafts for the
 * next minute (both budgets together would not fit the 800 s route).
 *
 * D247 (no new cron). Last, when the time left still fits its budget plus one
 * worst-case rebuild, it finishes the BACKGROUND MENU UPDATES queued by
 * onboarding Approve clicks (runMenuRestageQueue, its own lease; an empty
 * queue costs one site_settings read). The click itself starts that work
 * after its response; this is the safety net for a run that was cut off.
 *
 * AUTH. The same fail-closed preamble as /api/cron/leafly-ack-sweep (copied,
 * not shared, for the reason recorded there):
 *   - CRON_SECRET set            -> Bearer must match, else staff session.
 *   - Production + secret unset  -> staff session or 503. Never open.
 *   - Development + unset        -> warn and continue, for local testing.
 */
import { NextRequest, NextResponse } from "next/server";
import { shouldRefuseWhenSecretMissing } from "@/lib/security/fail-closed";
import { getJobStarterSession } from "@/lib/auth/job-session";
import { watchJob } from "@/lib/platform/job-watch-store";
import { constantTimeEqual } from "@/lib/pos/offline-unlock-core";
import { runLookupJobsTick } from "@/lib/catalog/lookup-job-server";
import { runGeminiBatchTick } from "@/lib/ai/gemini-batch-server";
import { runCultiveraAutoStart } from "@/lib/inventory/cultivera-auto-start";
import { AUTO_START_CRON_BUDGET_MS } from "@/lib/inventory/cultivera-auto-start-core";
import { runMailReadBg } from "@/lib/pos/cultivera-mail-read-bg";
import { MAIL_READ_BG_BUDGET_MS } from "@/lib/pos/cultivera-mail-read-bg-core";
import { runBulkAiV2 } from "@/lib/enrichment/bulk-ai-v2-server";
import { BULK_AI_V2_BUDGET_MS } from "@/lib/enrichment/bulk-ai-v2-core";
import { runEnrichBatchTick } from "@/lib/enrichment/enrich-batch-server";
import { ENRICH_BATCH_TICK_BUDGET_MS } from "@/lib/enrichment/enrich-batch-core";
import { runMediaEmbedTick } from "@/lib/media/media-embed-server";
import { MEDIA_EMBED_TICK_BUDGET_MS } from "@/lib/media/media-embed-core";
import { runMenuRestageQueue } from "@/lib/pos/menu-restage-queue";
import { MENU_RESTAGE_CRON_BUDGET_MS, MENU_RESTAGE_LEASE_SLACK_MS } from "@/lib/pos/menu-restage-queue-core";
import { runPdfGeminiRead } from "@/lib/pos/pdf-gemini-read";
import { PDF_READ_CRON_BUDGET_MS, PDF_READ_LEASE_SLACK_MS } from "@/lib/pos/pdf-gemini-read-core";

export const dynamic = "force-dynamic";

/** = LOOKUP_TICK_MAX_DURATION_S in lookup-job-core.ts (pinned equal by tests). */
export const maxDuration = 800;
/** D244 R-4: the photo indexer only uses time left before this mark (20 s headroom under maxDuration). */
const ROUTE_END_MS = 780_000;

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
    console.warn("[cron/lookup-jobs] CRON_SECRET unset \u2014 allowing (dev only).");
    return null;
  }

  const session = await getJobStarterSession(req).catch(() => null);
  if (session) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

async function run(req: NextRequest) {
  const denied = await authorize(req);
  if (denied) return denied;
  const routeStart = Date.now();

  // Never throws. A product that fails is recorded on its own row and the
  // batch carries on; only a broken run (database unreadable) is a 500, so
  // the logs stay quiet when the system is healthy.
  // R74 S34: with AI_LOOKUP_ENGINE=batch, poll / ingest / submit Gemini
  // batches (a few quick calls); the live tick below then stands down.
  const batch = await runGeminiBatchTick({ budgetMs: 180_000 });
  const result = await runLookupJobsTick();
  // R74 S13: a tick that had no product to look up (no job, or every job leased by another run)
  // carries on the automatic onboarding Start of rebuilt Cultivera manifests. No new cron. Its
  // own lease means one run at a time; an idle state costs one read of one site_settings row.
  // R74 S34: a minute that submitted or ingested a batch has used its time.
  if (batch.submitted > 0 || batch.ingested > 0) {
    const restage = await restageIfTime(routeStart);
    return NextResponse.json({ ...result, batch, autoStart: null, mailRead: null, bulkAi: null, restage }, { status: 200 });
  }
  let autoStart: Awaited<ReturnType<typeof runCultiveraAutoStart>> | null = null;
  if (result.ok && result.skipped) {
    autoStart = await runCultiveraAutoStart({ budgetMs: AUTO_START_CRON_BUDGET_MS, trigger: "worker" });
  }
  // R74 S20: a tick that had no lookup AND whose automatic start did not run reads the kept vendor
  // documents in the background ("Read everything in the background"). No new cron. Its own lease
  // means one run at a time; an idle state costs one read of one site_settings row.
  let mailRead: Awaited<ReturnType<typeof runMailReadBg>> | null = null;
  if (result.ok && result.skipped && !(autoStart?.ok && autoStart.run)) {
    mailRead = await runMailReadBg({ budgetMs: MAIL_READ_BG_BUDGET_MS, trigger: "worker" });
  }
  // D244 E-5: a tick with no lookup, no automatic start and no background reading drafts queued
  // products with AI ("Draft with AI" on the Bulk AI page). No new cron. Its own lease means one
  // run at a time; an empty queue costs one read of one site_settings row.
  const idle = result.ok && result.skipped && !(autoStart?.ok && autoStart.run) && !(mailRead?.ok && !mailRead.skipped);
  let enrichBatch: Awaited<ReturnType<typeof runEnrichBatchTick>> | null = null;
  const enrichStart = Date.now();
  if (idle) enrichBatch = await runEnrichBatchTick({ budgetMs: ENRICH_BATCH_TICK_BUDGET_MS });
  // D244 R-3: the live run gets only what the overnight tick left, so both stay inside the 800 s route.
  const liveBudgetMs = Math.max(0, BULK_AI_V2_BUDGET_MS - (Date.now() - enrichStart));
  const batchWorked = Boolean(enrichBatch?.ok && !enrichBatch.skipped && (enrichBatch.sent > 0 || enrichBatch.stored > 0 || enrichBatch.failedAnswers > 0));
  let bulkAi: Awaited<ReturnType<typeof runBulkAiV2>> | null = null;
  if (idle && !batchWorked && liveBudgetMs > 0) {
    bulkAi = await runBulkAiV2({ budgetMs: liveBudgetMs, trigger: "worker" });
  }
  // D244 R-4: a minute whose enrichment drafted nothing indexes photos for semantic search. No new
  // cron. Its own lease means one run at a time; an idle state costs one read of one site_settings row.
  const enrichWorked = batchWorked || Boolean(bulkAi?.ok && !bulkAi.skipped && (bulkAi.drafted > 0 || bulkAi.failed > 0));
  let mediaEmbed: Awaited<ReturnType<typeof runMediaEmbedTick>> | null = null;
  const embedBudgetMs = Math.min(MEDIA_EMBED_TICK_BUDGET_MS, ROUTE_END_MS - (Date.now() - routeStart));
  if (idle && !enrichWorked && embedBudgetMs >= 30_000) mediaEmbed = await runMediaEmbedTick({ budgetMs: embedBudgetMs });
  const restage = await restageIfTime(routeStart);
  // D247 (A): a quiet minute with time left reads unreadable vendor PDFs with Gemini ("Start reading"
  // on Vendors -> Ledger). No new cron. Its own lease means one run at a time; an idle state costs
  // one read of one site_settings row. Menu updates (above) always go first.
  let pdfRead: Awaited<ReturnType<typeof runPdfGeminiRead>> | null = null;
  if (idle && !enrichWorked && ROUTE_END_MS - (Date.now() - routeStart) >= PDF_READ_CRON_BUDGET_MS + PDF_READ_LEASE_SLACK_MS) {
    pdfRead = await runPdfGeminiRead({ budgetMs: PDF_READ_CRON_BUDGET_MS, trigger: "worker" });
  }
  return NextResponse.json({ ...result, batch, autoStart, mailRead, enrichBatch, bulkAi, mediaEmbed, restage, pdfRead }, { status: result.ok ? 200 : 500 });
}

/** GW-116: records when this job last finished, so a stopped job is noticed. */
export async function GET(req: NextRequest) {
  return watchJob("lookup-jobs", req, run);
}

/**
 * D247: the background menu updates, only when the route still has room for the budget plus one
 * worst-case rebuild started at its very end (the lease slack), so the 800 s route is never overrun.
 */
async function restageIfTime(routeStart: number): Promise<Awaited<ReturnType<typeof runMenuRestageQueue>> | null> {
  const left = ROUTE_END_MS - (Date.now() - routeStart);
  if (left < MENU_RESTAGE_CRON_BUDGET_MS + MENU_RESTAGE_LEASE_SLACK_MS) return null;
  return runMenuRestageQueue({ budgetMs: MENU_RESTAGE_CRON_BUDGET_MS, trigger: "worker" });
}

// Vercel Cron uses GET. POST runs the same consider-and-maybe-work path.
export async function POST(req: NextRequest) {
  return GET(req);
}
