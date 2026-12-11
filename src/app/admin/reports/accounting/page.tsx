/**
 * src/app/admin/reports/accounting/page.tsx
 *
 * U1 (Sage command center): the old "Accounting (Sage 50)" report tab moved
 * into the Sage Bridge hub at /admin/books/sage. This page now only keeps the
 * owner gate and forwards old bookmarks (with their date range) to the hub's
 * Sales & purchases tab. The actions + download routes in this folder are
 * still used by the hub.
 */
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AccountingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("financials.view");
  const sp = await searchParams;
  const q = new URLSearchParams({ tab: "sales" });
  for (const k of ["from", "to", "range", "year"]) {
    const v = sp[k];
    if (typeof v === "string" && v) q.set(k, v);
  }
  redirect(`/admin/books/sage?${q.toString()}`);
}
