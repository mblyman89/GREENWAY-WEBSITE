/**
 * GW-082: save a documented time split. Owner only.
 */
"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { planLaborSplit } from "@/lib/accounting/labor-split-core";
import { saveLaborSplit } from "@/lib/accounting/labor-split-store";
import { recordAudit } from "@/lib/auth/audit";
import { pacificToday } from "@/lib/reports/timezone";

const URL_PATH = "/admin/books/labor-splits";

export type SaveSplitState = { readonly problems: readonly string[] };

export async function saveLaborSplitAction(_prev: SaveSplitState, form: FormData): Promise<SaveSplitState> {
  const session = await requireBooksAccess();
  const text = (k: string) => String(form.get(k) ?? "");
  const roles = form.getAll("role").map(String);
  const percents = form.getAll("percent").map(String);

  const plan = planLaborSplit({
    employeeId: text("employee_id"),
    effectiveFrom: text("effective_from"),
    shares: roles.map((roleCode, i) => ({ roleCode, percent: percents[i] ?? "" })),
    documentRef: text("document_ref"),
    basisNote: text("basis_note"),
    daysOfRecords: text("days_of_records"),
    contemporaneous: form.get("contemporaneous") === "on",
    taskLevelDetail: form.get("task_level_detail") === "on",
    tiedToManifests: form.get("tied_to_manifests") === "on",
  });
  if (!plan.ok) return { problems: plan.problems };

  const saved = await saveLaborSplit(plan.rows, session.email ?? "Owner", pacificToday());
  if (!saved.ok) return { problems: [saved.message] };

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "payroll.labor_split_saved",
    entityType: "employee",
    entityId: plan.rows[0].employee_id,
    after: { effective_from: plan.rows[0].effective_from, shares: plan.rows.map((r) => [r.labor_role_code, r.share_milli_pct]) },
  });
  revalidatePath(URL_PATH);
  revalidatePath("/admin/books/pay-run");
  redirect(`${URL_PATH}?saved=1`);
}
