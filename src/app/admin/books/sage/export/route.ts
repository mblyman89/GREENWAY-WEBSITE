/**
 * Sage Bridge downloads (SB4/SB5).
 *   ?kind=bank-payments|bank-journal|bank-receipts [&stamp=1] [&customer=TRANSFER]
 *        confirmed bank lines; stamp=1 marks them exported (batch id). bank-receipts = cash moves
 *        (deposits, transfers between checking accounts, change-fund withdrawals) as Cash Receipts (U2).
 *   ?kind=time&from=YYYY-MM-DD&to=YYYY-MM-DD     TIME.CSV time tickets
 */
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { buildBankExport, buildTimeExport } from "@/lib/accounting/sage-bridge";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const session = await requirePermission("financials.view");
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") ?? "";
  let built;
  if (kind === "bank-payments" || kind === "bank-journal" || kind === "bank-receipts") {
    const k = kind === "bank-payments" ? "payments" : kind === "bank-receipts" ? "receipts" : "journal";
    const customer = (url.searchParams.get("customer") ?? "TRANSFER").replace(/[^A-Za-z0-9 _.&-]/g, "").slice(0, 20);
    built = await buildBankExport(k, url.searchParams.get("stamp") === "1", customer);
  } else if (kind === "time") {
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    if (!YMD.test(from) || !YMD.test(to)) return new Response("from/to must be YYYY-MM-DD", { status: 400 });
    built = await buildTimeExport(from, to);
  } else {
    return new Response("Unknown export kind.", { status: 400 });
  }
  await recordAudit({
    actorId: session.profile.id,
    action: "sage.bridge_export",
    entityType: "accounting",
    entityId: built.fileName,
    after: { kind, rows: built.rowCount, stamped: url.searchParams.get("stamp") === "1", warnings: built.warnings },
  });
  return new Response(built.csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${built.fileName}"` },
  });
}
