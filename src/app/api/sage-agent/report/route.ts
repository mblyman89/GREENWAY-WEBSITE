/**
 * POST /api/sage-agent/report - A2. The agent reports per-entry results for the
 * job it claimed ({jobId, results:[{i, ok, error?}]}) or a fatal Sage error
 * ({jobId, fatal}). A posted entry never flips back (no double posting).
 */
import { NextResponse } from "next/server";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { agentReport, authenticateAgent } from "@/lib/accounting/sage-agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

export async function POST(req: Request) {
  if (!isSupabaseServiceConfigured) return NextResponse.json({ error: "not configured" }, { status: 503, headers: H });
  const device = await authenticateAgent(req.headers.get("authorization")).catch(() => null);
  if (!device) return NextResponse.json({ error: "unknown or revoked agent key" }, { status: 401, headers: H });
  let body: { jobId?: unknown; results?: unknown; fatal?: unknown };
  try {
    const t = await req.text();
    if (t.length > 1_000_000) throw new Error("too large");
    body = JSON.parse(t);
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400, headers: H });
  }
  const r = await agentReport(device, body);
  return NextResponse.json(r, { status: r.ok ? 200 : 409, headers: H });
}
