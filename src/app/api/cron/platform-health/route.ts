/**
 * src/app/api/cron/platform-health/route.ts  (slice G-71a, owner message 12)
 *
 * Daily database health check. Asks the database (0331
 * platform_db_contract_check) whether the server can still reach every table
 * and function the code uses, records the run, and emails staff once per
 * Pacific day: an all clear, or what broke and the exact fix.
 *
 * Why: in R-RET (owner message 10) Supabase's 2026-10-30 grant change silently
 * broke customer returns and nobody knew until a return failed at the counter.
 * This check would have caught it the morning after the change.
 *
 * Scheduled by vercel.json ("25 14 * * *" UTC = 6:25am PST / 7:25am PDT,
 * before the store opens). Vercel Cron sends `Authorization: Bearer
 * ${CRON_SECRET}`. Same fail-closed auth as /api/cron/regulatory-watch. Safe
 * to call twice: the daily email is claimed in compliance_reminder_log
 * (UNIQUE dedupe_key), so a second call records a run but sends nothing.
 *
 * G-71b: the same run also sends the monthly platform review (once per
 * Pacific month, standing rule 16) and the 30/7/1-day and overdue warnings
 * for open items in the platform changes register. No extra cron.
 *
 * D182 (S5): the same run then builds the NIGHT WATCH morning report (after
 * the health check, so the report reads this morning's result) and sends it
 * by email / text only if the owner has switched those on at
 * /admin/registers/night-watch (both OFF by default). Claimed once per
 * Pacific day (night-watch:daily:<day>). Still no extra cron.
 *
 * D232 M-2: the same run also checks Merch Health (H-1..H-19, greenwaymerch
 * .com: Printful, Stripe, feed, email, stock, storage), in parallel with the
 * database check so the 60 s budget holds. It records a run and emails staff
 * only when the set of red checks changed (plus a Monday digest), claimed
 * once per Pacific day (merch-health:daily:<day>). Still no extra cron.
 */
import { NextRequest, NextResponse } from "next/server";
import { shouldRefuseWhenSecretMissing } from "@/lib/security/fail-closed";
import { getJobStarterSession } from "@/lib/auth/job-session";
import { watchJob } from "@/lib/platform/job-watch-store";
import { constantTimeEqual } from "@/lib/pos/offline-unlock-core";
import { runPlatformHealthCheck } from "@/lib/platform/platform-health-store";
import { runPlatformReview } from "@/lib/platform/platform-review-store";
import { runNightWatch } from "@/lib/registers/night-watch-store";
import { runMerchHealth } from "@/lib/merch/merch-health-server";
import { pruneScanEvents } from "@/lib/pos/scan-log-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
    console.warn("[cron/platform-health] CRON_SECRET unset, allowing (dev only).");
    return null;
  }

  const session = await getJobStarterSession(req).catch(() => null);
  if (session) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

async function run(req: NextRequest) {
  const denied = await authorize(req);
  if (denied) return denied;

  const merchRun = runMerchHealth({ source: "cron" })
    .then((m) => ({ status: m.report.status, summary: m.report.summary, saved: m.saved, alert: m.alert, notes: m.notes }))
    .catch((e: unknown) => ({ status: "failed" as const, notes: [e instanceof Error ? e.message : String(e)] }));
  const out = await runPlatformHealthCheck({ source: "cron" });
  const review = await runPlatformReview().catch((e: unknown) => ({
    review: "failed" as const,
    deadlines: [],
    notes: [e instanceof Error ? e.message : String(e)],
  }));
  const nightWatch = await runNightWatch()
    .then((w) => ({ status: w.report.status, items: w.report.items.length, sent: w.sent, why: w.why, notes: w.notes }))
    .catch((e: unknown) => ({ status: "failed" as const, notes: [e instanceof Error ? e.message : String(e)] }));
  const merchHealth = await merchRun;
  // register-scan-fixes A: 180-day retention for pos_scan_events (rule 18). Error read, never thrown.
  const scanLogPrune = await pruneScanEvents().catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
  return NextResponse.json({
    ok: true,
    nightWatch,
    merchHealth,
    scanLogPrune,
    status: out.report.status,
    summary: out.report.summary,
    problems: out.report.problems.length,
    saved: out.saved,
    alert: out.alert,
    notes: out.notes,
    review,
  });
}

/** GW-116: records when this job last finished, so a stopped job is noticed. */
export async function GET(req: NextRequest) {
  return watchJob("platform-health", req, run);
}

// Vercel Cron uses GET; POST supported for manual triggers.
export async function POST(req: NextRequest) {
  return GET(req);
}
