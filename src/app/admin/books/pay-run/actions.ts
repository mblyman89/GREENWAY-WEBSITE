/**
 * src/app/admin/books/pay-run/actions.ts   (slice books-86)
 *
 * The writes this screen can perform: send a computed payroll to the ledger, and
 * add or take back a bonus or holiday pay line (GW-102).
 *
 * Thin on purpose. Every decision lives in payroll-posting-core.ts (pure,
 * tested) and every database call in payroll-posting-service.ts. A server
 * action cannot be unit tested in this repository, so anything decided here
 * would be a rule nothing checks — and on a payroll screen that is how somebody
 * gets booked at the wrong amount.
 *
 * The period id is re-validated and the whole run re-read inside the service.
 * Nothing the browser sends is trusted beyond which period was clicked.
 */

"use server";

import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { checkExtraEntry } from "@/lib/payroll/pay-run-extra-core";
import { addExtraPay, takeBackExtraPay } from "@/lib/payroll/pay-run-extra-store";
import { saveTipChoice } from "@/lib/payroll/tip-switch-store";
import { postPayrollRun, type PayrollPostOutcome } from "@/lib/accounting/payroll-posting-service";

export async function postPayrollAction(periodId: string): Promise<PayrollPostOutcome> {
  const result = await postPayrollRun(periodId);

  if (result.ok) {
    // The entry lands as a draft, so the drafts screen genuinely changes.
    revalidatePath("/admin/books/drafts");
    revalidatePath("/admin/books/pay-run");
    // Posting also saves the run and rebuilds everybody's year to date.
    revalidatePath("/admin/books/ytd");
    revalidatePath("/admin/payroll");
  }

  return result;
}

/* GW-102. Bonuses and holiday pay. The rules are in pay-run-extra-core.ts. */

export type ExtraPayActionResult = { readonly ok: boolean; readonly message: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function refreshPayScreens() {
  revalidatePath("/admin/books/pay-run");
  revalidatePath("/admin/payroll-center/pay-preview");
}

export async function addExtraPayAction(periodId: string, form: FormData): Promise<ExtraPayActionResult> {
  const session = await requireBooksAccess();
  const employeeId = String(form.get("employeeId") ?? "");
  if (!UUID.test(periodId) || !UUID.test(employeeId)) return { ok: false, message: "Pick a person first." };
  const entry = checkExtraEntry({
    kind: String(form.get("kind") ?? ""),
    amount: String(form.get("amount") ?? ""),
    hours: String(form.get("hours") ?? ""),
    note: String(form.get("note") ?? ""),
    thisPeriodOnly: form.get("thisPeriodOnly") === "on",
  });
  if (!entry.ok) return entry;
  const saved = await addExtraPay({ periodId, employeeId, kind: entry.kind, amountCents: entry.amountCents, minutes: entry.minutes, note: entry.note, actorId: session.profile.id });
  if (!saved.ok) return saved;
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.extra_pay.add",
    entityType: "pay_period",
    entityId: periodId,
    after: { employeeId, kind: entry.kind, amountCents: entry.amountCents, minutes: entry.minutes, note: entry.note },
  }).catch(() => {});
  refreshPayScreens();
  return { ok: true, message: "Added. The paycheck below now includes it, with taxes taken out." };
}

export async function takeBackExtraPayAction(periodId: string, lineId: string, reason: string): Promise<ExtraPayActionResult> {
  const session = await requireBooksAccess();
  const why = String(reason ?? "").trim().slice(0, 300);
  if (!UUID.test(periodId) || !UUID.test(lineId)) return { ok: false, message: "That line was not found. Reload the page." };
  if (why.length < 3) return { ok: false, message: "Write a short reason for taking it back." };
  const saved = await takeBackExtraPay({ periodId, lineId, reason: why, actorId: session.profile.id });
  if (!saved.ok) return saved;
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.extra_pay.take_back",
    entityType: "pay_period",
    entityId: periodId,
    after: { lineId, reason: why },
  }).catch(() => {});
  refreshPayScreens();
  return { ok: true, message: "Taken back. The paycheck below no longer includes it." };
}

/* GW-154. The switch for taxing cash tips. The rules are in tip-switch-core.ts. */
export async function setTipSwitchAction(form: FormData): Promise<ExtraPayActionResult> {
  const session = await requireBooksAccess();
  const saved = await saveTipChoice({
    taxTips: String(form.get("taxTips") ?? ""),
    fromPayday: String(form.get("fromPayday") ?? ""),
    reason: String(form.get("reason") ?? ""),
    actorId: session.profile.id,
    actorName: session.profile.full_name ?? session.email,
  });
  if (!saved.ok) return saved;
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.tip_switch.set",
    entityType: "payroll_tip_switch",
    entityId: saved.fromPayday,
    after: { taxTips: saved.taxTips, fromPayday: saved.fromPayday, reason: saved.reason },
  }).catch(() => {});
  refreshPayScreens();
  return { ok: true, message: `Saved. Cash tips are ${saved.taxTips ? "taxed" : "not taxed"} starting with the ${saved.fromPayday} payday.` };
}
