"use server";

/** GW-152: save the two Form 940 facts that have to be looked up. Books access, audited. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { checkFacts } from "@/lib/payroll/form-940-facts-core";
import { loadForm940Facts, saveForm940Facts } from "@/lib/payroll/form-940-facts-store";
import { pacificToday } from "@/lib/reports/timezone";

const PATH = "/admin/books/form-940";

export async function saveForm940FactsAction(fd: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const year = Number(fd.get("year"));
  const back = (k: "facts_msg" | "facts_err", t: string): never => redirect(`${PATH}?year=${year}&${k}=${encodeURIComponent(t)}#form-940-facts`);
  const check = checkFacts(
    { year, creditReduction: String(fd.get("credit_reduction") ?? ""), otherDeposits: String(fd.get("other_deposits") ?? ""), checkedList: fd.get("checked_list") === "on" },
    pacificToday(),
  );
  if (!check.ok) return back("facts_err", `Nothing was saved. ${check.errors.join(" ")}`);
  const before = await loadForm940Facts(year);
  if (!before.ok) return back("facts_err", `Nothing was saved. ${before.message}`);
  const saved = await saveForm940Facts(year, check.facts, session.profile.id);
  if (!saved.ok) return back("facts_err", saved.message);
  await recordAudit({ actorId: session.profile.id, action: "payroll.form_940_facts.save", entityType: "form_940_facts", entityId: String(year), before: before.facts, after: check.facts }).catch(() => {});
  revalidatePath(PATH);
  back("facts_msg", `Saved for ${year}. The form above uses them now. Nothing was filed.`);
}
