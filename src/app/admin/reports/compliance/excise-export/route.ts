/**
 * GET /admin/reports/compliance/excise-export?month=&year=&extra=&penalty=&credits=
 *
 * Generates and downloads the filled LIQ-1295 .xlsx for a reporting month.
 * Admin-gated (settings.manage). Logs an excise_return_batches record.
 */
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import {
  buildLiq1295Xlsx,
  makeLiq1295FileName,
  logExciseReturnBatch,
} from "@/lib/compliance/excise-return";
import { resolveExciseReturn } from "@/lib/compliance/excise-draft";
import { pacificParts } from "@/lib/reports/timezone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await requirePermission("settings.manage");
  const url = new URL(request.url);
  // GW-013 family: defaults follow the STORE's calendar (Pacific), not UTC —
  // after 4/5 PM Pacific on a month's last day, UTC is already in next month.
  const nowPT = pacificParts(new Date());
  const month = Number(url.searchParams.get("month")) || nowPT.month;
  const year = Number(url.searchParams.get("year")) || nowPT.year;

  // D-LIST-2 S1: never a blank 500 page — on any failure, go back to the
  // excise page with a readable error banner.
  try {
    return await buildDownload(session.profile.id, month, year);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Could not build the LIQ-1295 file.";
    console.error("[excise-export] failed", e);
    const back = new URL(`/admin/reports/excise?month=${month}&year=${year}`, url.origin);
    back.searchParams.set("error", `Download failed: ${msg}`.slice(0, 300));
    return Response.redirect(back.toString(), 303);
  }
}

async function buildDownload(actorId: string, month: number, year: number): Promise<Response> {
  // The download reflects the employee's saved draft (header/flags/box overrides
  // + payment reconciliation), merged over the live computed figures.
  const { data } = await resolveExciseReturn(month, year);

  const fileName = makeLiq1295FileName(data.identity.licenseNumber, month, year);
  const buffer = await buildLiq1295Xlsx(data);

  const logged = await logExciseReturnBatch(data, fileName, actorId);
  if (!logged.ok) throw new Error(`The record of this download could not be saved (${logged.message}). Try again.`);
  await recordAudit({
    actorId,
    action: "excise.return_generated",
    entityType: "excise_return_batches",
    entityId: fileName,
    after: { month, year, amount_to_pay: data.boxes.box10_amountToPay },
  });

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
