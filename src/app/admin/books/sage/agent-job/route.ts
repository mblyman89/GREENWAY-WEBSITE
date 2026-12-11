/** GET /admin/books/sage/agent-job?id= - download the exact CSV an agent batch carries (manual-import fallback). */
import { requirePermission } from "@/lib/auth/session";
import { agentJobCsv } from "@/lib/accounting/sage-agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  await requirePermission("financials.view");
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("bad id", { status: 400 });
  const job = await agentJobCsv(id);
  if (!job) return new Response("not found", { status: 404 });
  const name = job.label.replace(/[^A-Za-z0-9 _.-]/g, "").replace(/\s+/g, "_").slice(0, 80) || "sage_batch";
  return new Response(job.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
