/**
 * src/app/api/cron/compliance-reminders/route.ts  (Task W)
 *
 * Daily cron endpoint that plans + sends the CCRS deadline reminders
 * (weekly upload: Thursday heads-up → Saturday wrap → Sunday DUE →
 * overdue-daily; monthly LIQ-1295: due-soon → due-today → overdue-daily).
 * Idempotent — compliance_reminder_log dedupe means re-runs never double-send.
 *
 * Scheduled by vercel.json ("0 16 * * *" UTC ≈ 8–9am Pacific). Vercel Cron
 * invokes with `Authorization: Bearer ${CRON_SECRET}` when CRON_SECRET is set
 * in the project env.
 *
 * AUTH (fail-closed posture, same as the webhooks — see
 * src/lib/security/fail-closed.ts):
 *   - Production + CRON_SECRET unset  → 503 refuse (never an open endpoint).
 *   - CRON_SECRET set                 → Bearer token must match, else 401.
 *   - Development + unset             → warn-and-continue for local testing.
 *
 * A signed-in staff member may also trigger it manually (e.g. a "run
 * reminders now" button) — any valid staff session is accepted.
 */
import { NextRequest, NextResponse } from "next/server";
import { shouldRefuseWhenSecretMissing } from "@/lib/security/fail-closed";
import { getJobStarterSession } from "@/lib/auth/job-session";
import { watchJob } from "@/lib/platform/job-watch-store";
import { warnIfHealthStopped } from "@/lib/platform/platform-health-store";
import { constantTimeEqual } from "@/lib/pos/offline-unlock-core";
import { runComplianceReminders } from "@/lib/notifications/compliance-reminders";
import { sweepStalePendingEvents } from "@/lib/pos/sync-store";
import { expireStaleReservations } from "@/lib/orders/orders-store";
import { runCcrsWatchdogDaily } from "@/lib/compliance/ccrs-mail-store";

export const dynamic = "force-dynamic";
// Sends a handful of emails/pushes sequentially; give it room beyond the
// default 10s just in case the providers are slow.
export const maxDuration = 60;

async function authorize(req: NextRequest): Promise<NextResponse | null> {
  const secret = process.env.CRON_SECRET ?? "";

  if (secret) {
    const header = req.headers.get("authorization") ?? "";
    if (constantTimeEqual(header, `Bearer ${secret}`)) return null; // cron OK
  } else if (shouldRefuseWhenSecretMissing(secret)) {
    // Production with no secret: check for a staff session before refusing,
    // so the manual admin trigger still works.
    const session = await getJobStarterSession(req).catch(() => null);
    if (session) return null;
    return NextResponse.json(
      { error: "CRON_SECRET is not configured; refusing unauthenticated cron calls." },
      { status: 503 },
    );
  } else {
    // Development without a secret — allow (matches webhook dev posture).
    console.warn("[cron/compliance-reminders] CRON_SECRET unset — allowing (dev only).");
    return null;
  }

  // Secret set but header didn't match — fall back to a staff session
  // (manual trigger from the Command Center).
  const session = await getJobStarterSession(req).catch(() => null);
  if (session) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

async function run(req: NextRequest) {
  const refusal = await authorize(req);
  if (refusal) return refusal;

  const result = await runComplianceReminders();

  // GW-023 — piggyback the stranded-sale sweeper on the daily cron (written
  // when the project was on Vercel Hobby, which allowed only daily crons; the
  // project is on Pro since L-34, and giving this sweep its own sub-daily
  // cron is an owner decision recorded in AGENTS.md "Vercel plan"). Finds pos_sale_events rows
  // stuck at `pending` for 10+ minutes and re-processes or escalates them to
  // the manager exception queue. Never throws; a sweep hiccup must not
  // break the reminders.
  const posSweep = await sweepStalePendingEvents();

  // GW-028 — enforce the 24h order reservation window on the same daily
  // cron: website orders still sitting at `new` past their window are
  // closed as no_show through the full setOrderStatus path (lifecycle
  // gate, CAS, order_events note, loyalty release). Never throws; a sweep
  // hiccup must not break the reminders.
  const reservationSweep = await expireStaleReservations().catch(
    (e: unknown) => ({ ok: false, expired: 0, skipped: 0, error: e instanceof Error ? e.message : String(e) }),
  );

  // S-18c — the CCRS watchdog's daily look: has the 5-minute ccrs-mail cron
  // stopped running? (A dead cron cannot report itself.) Also re-checks files
  // with no CCRS answer. Claimed once per outage / file; never throws.
  const ccrsWatchdog = await runCcrsWatchdogDaily().catch(
    (e: unknown) => ({ planned: 0, sent: 0, alreadyClaimed: 0, undelivered: 0, unsentNoChannel: 0, notes: [e instanceof Error ? e.message : String(e)] }),
  );

  // GW-116: the health email reports every other job. This one reports the health email.
  const healthWatch = await warnIfHealthStopped().catch((e: unknown) => ({ problems: 0, sent: false, note: e instanceof Error ? e.message : String(e) }));
  if (healthWatch.note) console.error(`[cron/compliance-reminders] health watch: ${healthWatch.note}`);

  return NextResponse.json(
    { ...result, posSweep, reservationSweep, ccrsWatchdog, healthWatch },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** GW-116: records when this job last finished, so a stopped job is noticed. */
export async function GET(req: NextRequest) {
  return watchJob("compliance-reminders", req, run);
}

export async function POST(req: NextRequest) {
  return GET(req);
}
