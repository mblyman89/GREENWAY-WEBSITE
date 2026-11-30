/**
 * /api/label-printer — D289. The shop Pi's label agent
 * (pi-agent/greenway_label_printer.py) talks to this one URL.
 *
 *   POST {action:"poll", status?, agentVersion?}
 *        → { printer:{host,port}, job: null | {token,title,labels,media,parts,blobs} }
 *   POST {action:"done", token, ok, note?, status?} → { ok }
 *
 * Auth: the label poll token (Admin → Equipment → Label printer) as
 * "Authorization: Bearer <token>". Constant-time compare. Fails closed in
 * production when no token is set (503), like /api/cloudprnt (S-9). Not
 * behind the admin middleware (matcher is /admin/:path*).
 */
import { NextResponse, type NextRequest } from "next/server";
import { shouldRefuseWhenSecretMissing } from "@/lib/security/fail-closed";
import { timingSafeEqualStr } from "@/lib/security/constant-time";
import { mediaByKey, type PrinterStatus } from "@/lib/printing/brother-raster-core";
import {
  claimNextLabelJob,
  finishLabelJob,
  getLabelPrinterSettings,
  recordLabelHeartbeat,
  type LabelPrinterSettings,
} from "@/lib/printing/label-printer-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function bearer(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

/** Only the fields we expect, clipped, so the Pi can't write arbitrary JSON into the settings row. */
function cleanStatus(raw: unknown): LabelPrinterSettings["last_status"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : "");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(255, Math.round(v))) : 0);
  const mediaType = r.mediaType === "continuous" || r.mediaType === "die-cut" ? r.mediaType : "none";
  const status: PrinterStatus & { at: string; reachable: boolean; error: string | null } = {
    ok: r.ok === true,
    model: str(r.model, 30),
    mediaWidthMm: num(r.mediaWidthMm),
    mediaLengthMm: num(r.mediaLengthMm),
    mediaType,
    errors: Array.isArray(r.errors) ? r.errors.filter((e): e is string => typeof e === "string").slice(0, 8).map((e) => e.slice(0, 80)) : [],
    statusType: str(r.statusType, 40),
    reachable: r.reachable === true,
    error: typeof r.error === "string" ? r.error.slice(0, 200) : null,
    at: new Date().toISOString(),
  };
  return status;
}

export async function POST(req: NextRequest) {
  const settings = await getLabelPrinterSettings();
  const expected = settings?.poll_token ?? "";
  if (!expected) {
    if (shouldRefuseWhenSecretMissing(expected)) {
      return NextResponse.json({ error: "label printer token not configured (Admin → Equipment → Label printer → Generate token)" }, { status: 503 });
    }
  } else if (!timingSafeEqualStr(bearer(req), expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const status = cleanStatus(body.status);
  const agentVersion = typeof body.agentVersion === "string" ? body.agentVersion : null;
  await recordLabelHeartbeat(settings, { status, agentVersion });

  if (body.action === "done") {
    const token = typeof body.token === "string" ? body.token.slice(0, 80) : "";
    if (!token) return NextResponse.json({ error: "token required" }, { status: 400 });
    const ok = await finishLabelJob(token, { ok: body.ok === true, note: typeof body.note === "string" ? body.note : null });
    return NextResponse.json({ ok });
  }

  if (body.action !== "poll") return NextResponse.json({ error: "unknown action" }, { status: 400 });

  const printer = { host: settings?.printer_host ?? null, port: settings?.printer_port ?? 9100 };
  const job = await claimNextLabelJob();
  if (!job) return NextResponse.json({ printer, job: null });
  const media = mediaByKey(job.media_key);
  return NextResponse.json({
    printer,
    job: {
      token: job.job_token,
      title: job.title,
      labels: job.labels,
      summary: job.summary,
      media: media ? { key: media.key, form: media.form, widthMm: media.widthMm, lengthMm: media.lengthMm } : null,
      parts: job.payload.parts,
      blobs: job.payload.blobs,
    },
  });
}
