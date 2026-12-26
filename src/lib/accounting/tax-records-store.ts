/**
 * src/lib/accounting/tax-records-store.ts   (TAX-1)
 *
 * Reads and writes for past tax records (migration 0399: private bucket
 * `tax-records`, tables `tax_record_files` and `tax_record_figures`). Typed
 * figures are never overwritten: each save adds a row and the newest counts.
 * Every read says when it failed.
 */
import "server-only";

import { loadAnnualFiled, saveAnnualComparison } from "@/lib/payroll/annual-compare-store";
import { loadW2s } from "@/lib/payroll/form-w2-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { mustRead } from "@/lib/supabase/must-read";
import type { Got } from "./entry-attachments-store";
import { ATTACHMENT_LINK_SECONDS } from "./entry-attachments-core";
import { buildPlColumns } from "./reports/pl-columns-core";
import { loadPlSource } from "./reports/pl-columns-store";
import { TAX_RECORDS_BUCKET, TAX_RECORDS_PENDING, annualFormOf, booksAs1120s, isTaxForm, readFigures, type Figures, type TaxForm, type YearFigures } from "./tax-records-core";

export type TaxFile = { id: string; tax_year: number; form: TaxForm; quarter: number | null; storage_key: string; filename: string; mime: string; size_bytes: number; uploaded_by_name: string | null; uploaded_at: string };
const COLS = "id, tax_year, form, quarter, storage_key, filename, mime, size_bytes, uploaded_by_name, uploaded_at";
const PAGE = 1000;

async function attempt<T>(work: () => Promise<T>): Promise<Got<T>> {
  if (!isSupabaseServiceConfigured) return { ok: false, error: "The database is not configured.", pending: false };
  try {
    return { ok: true, value: await work() };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const pending = /tax_record_/.test(message) && /does not exist|could not find|schema cache/i.test(message);
    return { ok: false, error: pending ? TAX_RECORDS_PENDING : message, pending };
  }
}

/** Every file kept, and the newest typed figures for each year and form. */
export function loadTaxRecords(): Promise<Got<{ files: TaxFile[]; byYear: Map<number, YearFigures> }>> {
  return attempt(async () => {
    const db = createSupabaseAdminClient();
    const files: TaxFile[] = [];
    for (let from = 0; ; from += PAGE) {
      const page = mustRead("the tax files", await db.from("tax_record_files").select(COLS).is("removed_at", null).order("tax_year").order("uploaded_at").order("id").range(from, from + PAGE - 1)) as TaxFile[];
      files.push(...page);
      if (page.length < PAGE) break;
    }
    const byYear = new Map<number, YearFigures>();
    const put = (year: number, form: TaxForm, figures: Figures) => byYear.set(year, { ...byYear.get(year), [form]: figures });
    for (let from = 0; ; from += PAGE) {
      const page = mustRead("the typed tax figures", await db.from("tax_record_figures").select("tax_year, form, figures").order("saved_seq").range(from, from + PAGE - 1)) as { tax_year: number; form: string; figures: unknown }[];
      for (const r of page) if (isTaxForm(r.form)) put(r.tax_year, r.form, readFigures(r.form, r.figures));
      if (page.length < PAGE) break;
    }
    for (const r of await loadAnnualFiled()) put(r.year, r.form === "940" ? "f940" : "w3", r.figures);
    return { files, byYear };
  });
}

/** The files for one year and form, each with a link that works for ten minutes. */
export async function withLinks(files: readonly TaxFile[]): Promise<(TaxFile & { url: string | null })[]> {
  const bucket = createSupabaseAdminClient().storage.from(TAX_RECORDS_BUCKET);
  return Promise.all(files.map(async (f) => {
    const { data } = await bucket.createSignedUrl(f.storage_key, ATTACHMENT_LINK_SECONDS, f.mime === "image/heic" ? { download: f.filename } : undefined);
    return { ...f, url: data?.signedUrl ?? null };
  }));
}

export function insertTaxFile(row: Omit<TaxFile, "id" | "uploaded_at"> & { uploaded_by: string }): Promise<Got<string>> {
  return attempt(async () => (mustRead("the saved tax file", await createSupabaseAdminClient().from("tax_record_files").insert(row).select("id").single()) as { id: string }).id);
}

export function removeTaxFile(input: { id: string; reason: string; byId: string; byName: string | null }): Promise<Got<boolean>> {
  return attempt(async () => {
    const rows = mustRead(
      "the removed tax file",
      await createSupabaseAdminClient().from("tax_record_files").update({ removed_at: new Date().toISOString(), removed_by: input.byId, removed_by_name: input.byName, removed_reason: input.reason }).eq("id", input.id).is("removed_at", null).select("id"),
    ) as { id: string }[];
    return rows.length === 1;
  });
}

export function saveTaxFigures(input: { year: number; form: TaxForm; figures: Figures; byId: string; byName: string | null }): Promise<Got<true>> {
  return attempt(async () => {
    const annual = annualFormOf(input.form);
    if (annual) await saveAnnualComparison(input.year, annual, "filed", input.figures, input.byId);
    else mustRead("the saved tax figures", await createSupabaseAdminClient().from("tax_record_figures").insert({ tax_year: input.year, form: input.form, figures: input.figures, saved_by: input.byId, saved_by_name: input.byName }).select("id").single());
    return true as const;
  });
}

export type BooksYear = { figures: Figures; from: string | null; to: string | null; partial: boolean; problems: string[] };

/** Our own Profit and Loss for a year, in 1120-S words. */
export function booksFor1120s(year: number): Promise<Got<BooksYear>> {
  return attempt(async () => {
    const span = { from: `${year}-01-01`, to: `${year}-12-31` };
    const source = await loadPlSource("greenway", span.from, span.to);
    if (!source.ok) throw new Error(source.refusal.title);
    const pl = buildPlColumns({ lines: source.lines, accounts: source.accounts, columns: [{ key: "y", label: String(year), ...span }], totalSpan: span });
    const sales = source.lines.filter((l) => source.accounts.some((a) => a.code === l.account_code && a.type === "income")).map((l) => l.journal_date).sort();
    const from = sales[0] ?? null;
    const to = sales.at(-1) ?? null;
    return { figures: booksAs1120s(pl), from, to, partial: !from || !to || from > `${year}-01-07` || to < `${year}-12-24`, problems: pl.problems };
  });
}

/** Our W-2 for the owner. Null when there is none, or when more than one owner is on the payroll. */
export function booksForW2(year: number): Promise<Got<Figures | null>> {
  return attempt(async () => {
    const owners = mustRead("the owner's pay record", await createSupabaseAdminClient().from("employees").select("id").not("gl_shareholder_id", "is", null)) as { id: string }[];
    if (owners.length !== 1) return null;
    const w2 = await loadW2s(year);
    if (!w2.ok) throw new Error(w2.message);
    const form = w2.forms.find((x) => x.employeeId === owners[0].id && !x.isVoid);
    if (!form) return null;
    const box = (n: string) => form.boxes.find((b) => b.box === n)?.amountCents;
    const out: Figures = {};
    for (const n of ["1", "2", "3", "4", "5", "6"]) {
      const v = box(n);
      if (v !== undefined) out[`b${n}`] = v;
    }
    return out;
  });
}
