/**
 * src/app/api/cron/shop-duty-nag/route.ts  (D-LIST-2 S5)
 *
 * Owner (verbatim): "give me the option to have the system text the on shift
 * employees every set frequency until they have been done and checked off the
 * list."
 *
 * Every 15 minutes ("6-59/15 * * * *" UTC: :06, :21, :36, :51) this asks
 * runShopDutyNag whether a reminder text is owed right now. It sends only when
 * the owner turned texts ON (My day > Manage), the Pacific time is inside the
 * owner's hours, this tick starts a new slot of the owner's frequency (15 min
 * to 3 hours), and at least one 📱 duty is due or overdue and not checked off.
 * It goes only to employees clocked in with a mobile number on file. Each
 * slot is claimed once in compliance_reminder_log (stage shop_duty_nag), so a
 * retried tick never double-texts. Off (the default) means every tick is a
 * cheap no-op.
 *
 * Auth: same fail-closed posture as /api/cron/merch-stock (CRON_SECRET
 * Bearer, else a staff session; production with no secret -> 503).
 */
import { NextRequest, NextResponse } from "next/server";
import { shouldRefuseWhenSecretMissing } from "@/lib/security/fail-closed";
import { getJobStarterSession } from "@/lib/auth/job-session";
import { watchJob } from "@/lib/platform/job-watch-store";
import { constantTimeEqual } from "@/lib/pos/offline-unlock-core";
import { runShopDutyNag } from "@/lib/registers/shop-duties-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function authorize(req: NextRequest): Promise<NextResponse | null> {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret) {
    const header = req.headers.get("authorization") ?? "";
    if (constantTimeEqual(header, `Bearer ${secret}`)) return null;
  } else if (shouldRefuseWhenSecretMissing(secret)) {
    const session = await getJobStarterSession(req).catch(() => null);
    if (session) return null;
    return NextResponse.json({ error: "CRON_SECRET is not configured; refusing unauthenticated cron calls." }, { status: 503 });
  } else {
    console.warn("[cron/shop-duty-nag] CRON_SECRET unset, allowing (dev only).");
    return null;
  }
  const session = await getJobStarterSession(req).catch(() => null);
  if (session) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

async function run(req: NextRequest) {
  const denied = await authorize(req);
  if (denied) return denied;
  const out = await runShopDutyNag();
  if (out.failed > 0) console.error(`[cron/shop-duty-nag] ${out.failed} text(s) failed: ${out.why}`);
  return NextResponse.json(out);
}

/** GW-116: records when this job last finished, so a stopped job is noticed. */
export async function GET(req: NextRequest) {
  return watchJob("shop-duty-nag", req, run);
}
