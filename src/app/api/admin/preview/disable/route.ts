/**
 * Disable Next.js Draft Mode and return to the given path (now showing the
 * published site). Safe to call by anyone — it only turns preview OFF.
 *
 * GET /api/admin/preview/disable?path=/menu
 */
import { sameSitePath } from "@/lib/security/same-site-path-core";
import { draftMode } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = sameSitePath(url.searchParams.get("path"), "/");

  const dm = await draftMode();
  dm.disable();

  redirect(path);
}
