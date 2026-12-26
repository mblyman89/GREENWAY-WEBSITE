import "server-only";
/**
 * GW-134: the two doors to the year-end step (0403). Owner's own session, so
 * the database checks who is asking.
 */
import { createBooksClient } from "@/lib/supabase/books-client";
import { explainGlRefusal } from "@/lib/accounting/gl-refusal-core";
import { yearEndPhraseOk, yearEndView, YEAR_END_PHRASE, type YearEndView } from "@/lib/accounting/year-end-step-core";

export async function readYearEndPreview(): Promise<YearEndView> {
  const db = await createBooksClient();
  const { data, error } = await db.rpc("gl_year_end_preview");
  if (error) return { ...yearEndView(null), headline: `The preview could not be read, so nothing can be pressed. ${error.message}` };
  return yearEndView(data);
}

export async function runYearEndStep(typed: string): Promise<{ ok: boolean; message: string }> {
  if (!yearEndPhraseOk(typed)) return { ok: false, message: `Type exactly ${YEAR_END_PHRASE}. Nothing was changed.` };
  const db = await createBooksClient();
  const { data, error } = await db.rpc("gl_year_end_step", { p_confirm: typed.trim() });
  if (error) {
    const r = explainGlRefusal(error.message);
    return { ok: false, message: r.recognised ? `${error.message.replace(/^[A-Z_]+: /, "")}` : `${error.message} Look at this page again before pressing: if it still shows the preview, nothing was changed.` };
  }
  return { ok: true, message: String((data as { message?: string } | null)?.message ?? "Done. Read the page to confirm.") };
}
