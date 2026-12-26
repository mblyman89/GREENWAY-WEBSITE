"use server";

/** GW-155. Who works through lunch. The rules are in lunch-choice-core.ts. */
import { revalidatePath } from "next/cache";

import { recordAudit } from "@/lib/auth/audit";
import { isOwnerRole } from "@/lib/auth/roles";
import { requirePermission } from "@/lib/auth/session";
import { saveLunchChoice } from "@/lib/staffing/lunch-choice-store";

export type LunchResult = { readonly ok: boolean; readonly message: string };

export async function setLunchChoiceAction(form: FormData): Promise<LunchResult> {
  const session = await requirePermission("staffing.manage");
  const str = (k: string) => String(form.get(k) ?? "");
  const saved = await saveLunchChoice({
    who: str("who"),
    lunch: str("lunch"),
    fromDay: str("fromDay"),
    signedOn: str("signedOn"),
    note: str("note"),
    theyAsked: form.get("theyAsked") === "yes",
    isOwner: isOwnerRole(session.profile.role),
    actorId: session.profile.id,
    actorName: session.profile.full_name ?? session.email,
  });
  if (!saved.ok) return saved;
  await recordAudit({
    actorId: session.profile.id,
    action: "staffing.lunch_choice.set",
    entityType: "lunch_choices",
    entityId: saved.employeeId ?? "store",
    after: { skipsLunch: saved.skipsLunch, fromDay: saved.fromDay, signedOn: saved.signedOn, note: saved.note },
  }).catch(() => {});
  revalidatePath("/admin/staffing/lunch");
  revalidatePath("/admin/staffing/hours");
  return { ok: true, message: `Saved. Starting ${saved.fromDay}, ${saved.skipsLunch ? "working through lunch is allowed" : "lunch breaks are back to normal"}${saved.employeeId ? " for this person" : " for the store"}.` };
}
