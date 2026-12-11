"use server";

/** WA1: save the Washington quarterly figures typed from Sage or the filed returns. Books access, audited. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { WA_COMPARE_FIELDS, parseWaCell, type WaCompareKey } from "@/lib/payroll/wa-compare-core";
import { saveWaComparison } from "@/lib/payroll/wa-compare-store";

const PATH = "/admin/books/wa-quarterly";

export async function saveWaComparisonAction(fd: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const year = Number(fd.get("year"));
  const quarter = Number(fd.get("q"));
  const source = String(fd.get("source")) === "filed" ? "filed" : "sage";
  const back = (k: "wa_msg" | "wa_err", t: string): never =>
    redirect(`${PATH}?year=${year}&q=${quarter}&${k}=${encodeURIComponent(t)}#wa-compare`);
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || ![1, 2, 3, 4].includes(quarter)) back("wa_err", "Pick a valid quarter first.");
  const figures: Partial<Record<WaCompareKey, number>> = {};
  const errors: string[] = [];
  for (const f of WA_COMPARE_FIELDS) {
    const r = parseWaCell(f, String(fd.get(f.key) ?? ""));
    if (!r.ok) errors.push(r.error);
    else if (r.value !== null) figures[f.key] = r.value;
  }
  if (errors.length) back("wa_err", `Nothing was saved. ${errors.join(" ")}`);
  let failure: string | null = null;
  try {
    await saveWaComparison(year, quarter, source, figures, session.profile.id);
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (failure) back("wa_err", failure);
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.wa_compare.save",
    entityType: "wa_quarter",
    entityId: `${year}-Q${quarter}-${source}`,
    after: figures,
  }).catch(() => {});
  revalidatePath(PATH);
  back("wa_msg", `Saved the ${source === "sage" ? "Sage" : "filed"} figures for Q${quarter} ${year}. Comparison only - nothing was filed or booked.`);
}
