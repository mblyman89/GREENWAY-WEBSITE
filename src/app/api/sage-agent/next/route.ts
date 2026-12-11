/**
 * POST /api/sage-agent/next - A2. The Greenway Sage Agent (Windows tray app on
 * the Sage 50 server) checks in every ~60 s: heartbeat + Sage access status in,
 * at most one claimed job out. Auth: "Authorization: Bearer <agent key>"
 * (sha256 stored, 0378). Outbound-only from the server; no CORS.
 */
import { NextResponse } from "next/server";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { agentNext, authenticateAgent } from "@/lib/accounting/sage-agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

export async function POST(req: Request) {
  if (!isSupabaseServiceConfigured) return NextResponse.json({ error: "not configured" }, { status: 503, headers: H });
  const device = await authenticateAgent(req.headers.get("authorization")).catch(() => null);
  if (!device) return NextResponse.json({ error: "This agent key is unknown or revoked. Pair again in Sage Bridge → Sage agent." }, { status: 401, headers: H });
  let body: { version?: unknown; status?: unknown } = {};
  try {
    const t = await req.text();
    if (t.length > 16_000) throw new Error("too large");
    body = t ? JSON.parse(t) : {};
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400, headers: H });
  }
  return NextResponse.json(await agentNext(device, body), { headers: H });
}
