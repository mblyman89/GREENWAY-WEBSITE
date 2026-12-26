"use server";

/** GW-140: a new hourly rate and the first day it counts. */
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { saveRaise } from "@/lib/payroll/pay-rate-store";
import { dollarsToMilliCents } from "@/lib/payroll/rate-notice-core";

export type RateSaveResult = { ok: boolean; lines: string[] };

/** Saves each row in turn. One that is refused does not stop the others, and says why. */
export async function saveRaisesAction(input: { rows: readonly { id: string; rate: string }[]; startsOn: string; note: string }): Promise<RateSaveResult> {
  const session = await requireBooksAccess();
  const rows = Array.isArray(input?.rows) ? input.rows.slice(0, 200) : [];
  if (rows.length === 0) return { ok: false, lines: ["Type a new rate next to at least one person."] };
  const startsOn = String(input.startsOn ?? "");
  const lines: string[] = [];
  let ok = true;
  let reopened = 0;
  for (const r of rows) {
    const milliCents = dollarsToMilliCents(String(r.rate ?? ""));
    const res = await saveRaise({ employeeId: String(r.id), milliCents, startsOn, note: String(input.note ?? "") });
    if (!res.ok) {
      ok = false;
      lines.push(res.message);
      continue;
    }
    reopened += res.value.reopened;
    lines.push(`${res.value.name}: saved, starting ${startsOn}.`);
    await recordAudit({
      actorId: session.profile.id,
      action: "payroll.rate.save",
      entityType: "employee",
      entityId: String(r.id),
      before: res.value.before,
      after: { milliCents, startsOn, kind: res.value.kind },
    }).catch(() => {});
  }
  if (reopened > 0) lines.push("Hours that were already approved for these days need your approval again.");
  for (const p of ["/admin/books/payroll-setup", "/admin/books/pay-run", "/admin/books/timesheets"]) revalidatePath(p);
  return { ok, lines };
}
