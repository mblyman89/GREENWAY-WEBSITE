"use server";

/** PS1: save Form 940 / W-3 totals typed from Sage or the filed return. Books access, audited. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { parseAnnualForm, type AnnualForm } from "@/lib/payroll/annual-compare-core";
import { saveAnnualComparison } from "@/lib/payroll/annual-compare-store";

const PATHS: Record<AnnualForm, string> = { "940": "/admin/books/form-940", w3: "/admin/books/form-w2" };

export async function saveAnnualComparisonAction(fd: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const form: AnnualForm = String(fd.get("form")) === "w3" ? "w3" : "940";
  const year = Number(fd.get("year"));
  const source = String(fd.get("source")) === "filed" ? "filed" : "sage";
  const path = PATHS[form];
  const back = (k: "cmp_msg" | "cmp_err", t: string): never =>
    redirect(`${path}?year=${year}&${k}=${encodeURIComponent(t)}#annual-compare`);
  if (!Number.isInteger(year) || year < 2020 || year > 2100) back("cmp_err", "Pick a valid year first.");
  const parsed = parseAnnualForm(form, (k) => String(fd.get(k) ?? ""));
  if (!parsed.ok) back("cmp_err", `Nothing was saved. ${parsed.errors.join(" ")}`);
  const figures = parsed.ok ? parsed.figures : {};
  let failure: string | null = null;
  try {
    await saveAnnualComparison(year, form, source, figures, session.profile.id);
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (failure) back("cmp_err", failure);
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.annual_compare.save",
    entityType: "annual_form",
    entityId: `${year}-${form}-${source}`,
    after: figures,
  }).catch(() => {});
  revalidatePath(path);
  back("cmp_msg", `Saved the ${source === "sage" ? "Sage" : "filed"} ${form === "w3" ? "W-3" : "940"} figures for ${year}. Comparison only - nothing was filed or booked.`);
}
