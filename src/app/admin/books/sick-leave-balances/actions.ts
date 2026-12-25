/**
 * GW-071: save the sick leave rules, and hand-made balance entries. Owner only.
 */
"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { planPolicy } from "@/lib/payroll/pay-run-sick-core";
import { addSickEntry, saveSickPolicy } from "@/lib/payroll/sick-leave-admin-store";

const URL_PATH = "/admin/books/sick-leave-balances";

export type SickFormState = { readonly problems: readonly string[] };

export async function saveSickPolicyAction(_prev: SickFormState, form: FormData): Promise<SickFormState> {
  const session = await requireBooksAccess();
  const text = (k: string) => String(form.get(k) ?? "");
  const plan = planPolicy({
    hoursWorkedPerHourEarned: text("per"),
    carryoverHours: text("carryover"),
    usableAfterDays: text("wait"),
    incrementMinutes: text("increment"),
    noteAfterDays: text("note"),
  });
  if (!plan.ok) return { problems: plan.problems };
  const saved = await saveSickPolicy(plan.row);
  if (!saved.ok) return { problems: [`Nothing was saved: ${saved.message}`] };

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "payroll.sick_policy_saved",
    entityType: "sick_leave_policy",
    entityId: "1",
    after: plan.row,
  });
  revalidatePath(URL_PATH);
  revalidatePath("/admin/books/pay-run");
  redirect(`${URL_PATH}?saved=1`);
}

export async function addSickEntryAction(_prev: SickFormState, form: FormData): Promise<SickFormState> {
  const session = await requireBooksAccess();
  const text = (k: string) => String(form.get(k) ?? "");
  const entry = { employeeId: text("employee_id"), kind: text("kind"), hours: text("hours"), reason: text("reason") };
  const saved = await addSickEntry({ ...entry, actorId: session.profile.id });
  if (!saved.ok) return { problems: saved.problems };

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "payroll.sick_entry_added",
    entityType: "sick_leave_ledger",
    entityId: saved.id,
    after: { ...entry, minutes: saved.minutes },
  });
  revalidatePath(URL_PATH);
  redirect(`${URL_PATH}?saved=1`);
}
