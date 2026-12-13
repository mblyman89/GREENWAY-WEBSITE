"use server";

/**
 * register-scan-fixes D: the Lot check tab's "Fix statuses" button. Makes
 * Active / Sold out follow the quantity on every mismatched lot
 * (compare-and-set, one audit row per lot changed: the store writes them).
 * Never changes a quantity.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { fixLotStatuses } from "@/lib/inventory/lot-count-check-store";

export async function fixLotStatusesAction(): Promise<void> {
  const session = await requirePermission("inventory.manage");
  const res = await fixLotStatuses(session.profile.id);
  const q = new URLSearchParams({ tab: "lotcheck" });
  if (res.ok) {
    await recordAudit({
      actorId: session.profile.id,
      actorEmail: session.email,
      action: "inventory_lot.status_fix_run",
      entityType: "inventory_lots",
      entityId: null,
      after: { changed: res.changed },
    });
    q.set("fixed", String(res.changed));
  } else {
    q.set("error", res.error.slice(0, 300));
  }
  revalidatePath("/admin/inventory/scans");
  redirect(`/admin/inventory/scans?${q.toString()}`);
}
