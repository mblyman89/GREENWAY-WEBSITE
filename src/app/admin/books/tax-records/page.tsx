/**
 * /admin/books/tax-records   (TAX-1)
 *
 * Years of filed returns in one private place, and the yardstick they make for
 * the new books. Owner only. Nothing here files, pays or changes the books.
 */
import Link from "next/link";

import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { TaxRecordUploader } from "@/components/admin/books/TaxRecordUploader";
import { Card, CardHeader } from "@/components/admin/ui";
import { Breadcrumbs } from "@/components/admin/ux";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { REMOVE_REASON_MAX, REMOVE_REASON_MIN } from "@/lib/accounting/entry-attachments-core";
import { BIG_CHANGE_PCT, BOOKS_POINTS, FIRST_BOOKS_YEAR, FIRST_TAX_YEAR, TAX_FORMS, TAX_FORM_INFO, buildYardstick, checkYear, fieldsFor, isTaxForm, lineLabel, showFigure, typedFigure, type Figures, type TaxForm, type YearFigures } from "@/lib/accounting/tax-records-core";
import { booksFor1120s, booksForW2, loadTaxRecords, withLinks, type BooksYear } from "@/lib/accounting/tax-records-store";
import { pacificToday } from "@/lib/reports/timezone";

import { removeTaxFileAction, saveTaxFiguresAction } from "./actions";

export const dynamic = "force-dynamic";

const PAGE = "/admin/books/tax-records";
const COMPARE: readonly TaxForm[] = ["f1120s", "k1", "w2", "f1040", "w3", "f940"];
const note = "rounded-xl border px-4 py-3 text-sm";
const warn = `${note} border-orange-400/50 bg-orange-400/10 text-orange-100`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

export default async function TaxRecordsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const thisYear = Number(pacificToday().slice(0, 4));
  const year = Number.isInteger(Number(sp.year)) && Number(sp.year) >= FIRST_TAX_YEAR && Number(sp.year) <= thisYear ? Number(sp.year) : null;
  const form = isTaxForm(sp.form) ? sp.form : null;
  const compare: TaxForm = isTaxForm(sp.compare) && COMPARE.includes(sp.compare) ? sp.compare : form && COMPARE.includes(form) ? form : "f1120s";
  const booksYear = Number(sp.books) >= FIRST_BOOKS_YEAR && Number(sp.books) <= thisYear ? Number(sp.books) : thisYear;

  const [records, books] = await Promise.all([
    loadTaxRecords(),
    compare === "f1120s" ? booksFor1120s(booksYear) : compare === "w2" ? booksForW2(booksYear) : null,
  ]);
  const files = records.ok ? records.value.files : [];
  const byYear = records.ok ? records.value.byYear : new Map<number, YearFigures>();
  const here = year && form ? await withLinks(files.filter((f) => f.tax_year === year && f.form === form)) : [];

  let ours: { figures: Figures; partial: boolean } | null = null;
  let oursNote = "";
  if (books?.ok && books.value) {
    if (compare === "f1120s") {
      const b = books.value as BooksYear;
      if (b.from && b.to) {
        ours = { figures: b.figures, partial: b.partial };
        oursNote = [b.partial ? `Our books for ${booksYear} only hold sales from ${day(b.from)} to ${day(b.to)}, so read the percent of sales, not the dollars.` : "", ...b.problems].filter(Boolean).join(" ");
      } else oursNote = `Our books hold no sales for ${booksYear} yet.`;
    } else ours = { figures: books.value as Figures, partial: false };
  } else if (books?.ok) oursNote = `Our payroll has no W-2 for you in ${booksYear} yet. It will show here after your first ${booksYear === FIRST_BOOKS_YEAR ? "2027 " : ""}paycheck is in the books.`;
  else if (books) oursNote = books.error;

  const yard = buildYardstick({ form: compare, byYear, books: ours ? { year: booksYear, ...ours } : null });
  const allYears = [...new Set([...files.map((f) => f.tax_year), ...byYear.keys(), ...(year ? [year] : [])])].sort((a, b) => b - a);
  const checks = [...byYear.entries()].sort((a, b) => b[0] - a[0]).flatMap(([y, f]) => checkYear(y, f));
  const wrong = checks.filter((c) => !c.ok);
  const typed = year && form ? byYear.get(year)?.[form] ?? {} : {};
  const pct = (v: number | null) => (v === null ? null : <span className="block text-[11px] text-white/45">{v.toFixed(1)}% of sales</span>);
  const link = (q: Record<string, string>) => `${PAGE}?${new URLSearchParams(q).toString()}`;

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Accounting", href: "/admin/books" }, { label: "Past Tax Records" }]} />
      <AdminPageHeader title="Past Tax Records" subtitle="Keep your filed returns here, and use them to judge the new books. Only an owner can open this page." />
      {sp.ok ? <p role="status" className={`${note} border-emerald-400/40 bg-emerald-400/[0.07] text-emerald-100`}>{sp.ok}</p> : null}
      {sp.err ? <p role="alert" className={warn}>{sp.err}</p> : null}
      {!records.ok ? <p role="alert" className={warn}>{records.error}</p> : (
        <>
          <Card>
            <CardHeader title="1. Add your returns" subtitle="Start with the last three years: 1120-S, K-1, your W-2 and your 1040. Older years can wait." />
            <TaxRecordUploader thisYear={thisYear} year={year} form={form} />
          </Card>

          <Card>
            <CardHeader title="2. Type the main figures" subtitle="Pick a box to see its files and type its figures. The papers are kept as they are; the computer does not read them." />
            {allYears.length === 0 ? <p className="text-sm text-white/60">Nothing here yet. Add a file above, or <Link className="underline" href={link({ year: String(thisYear - 1), form: "f1120s" })}>type the {thisYear - 1} 1120-S figures</Link> first.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-white/55"><th className="py-1 pr-3">Year</th>{TAX_FORMS.map((f) => <th key={f} className="py-1 pr-3" title={TAX_FORM_INFO[f].plain}>{TAX_FORM_INFO[f].name}</th>)}</tr></thead>
                  <tbody>
                    {allYears.map((y) => (
                      <tr key={y} className="border-t border-white/10">
                        <th scope="row" className="py-2 pr-3 text-left text-white">{y}</th>
                        {TAX_FORMS.map((f) => {
                          const n = files.filter((x) => x.tax_year === y && x.form === f).length;
                          const has = Object.keys(byYear.get(y)?.[f] ?? {}).length > 0;
                          const words = [n ? `${n} file${n === 1 ? "" : "s"}` : "", has ? "typed" : ""].filter(Boolean).join(", ");
                          return <td key={f} className="py-2 pr-3"><Link href={`${link({ year: String(y), form: f })}#open`} className={`underline-offset-2 hover:underline ${y === year && f === form ? "font-semibold text-[var(--admin-gold)]" : has ? "text-emerald-300" : n ? "text-white" : "text-white/40"}`}>{words || "add"}</Link></td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {year && form ? (
            <div id="open">
              <Card>
                <CardHeader title={`${TAX_FORM_INFO[form].name}, ${year}`} subtitle={TAX_FORM_INFO[form].plain} />
                {here.length === 0 ? <p className="text-sm text-white/60">No file kept for this one yet.</p> : (
                  <ul className="divide-y divide-white/10">
                    {here.map((f) => (
                      <li key={f.id} className="py-2 text-sm">
                        {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="text-white underline underline-offset-2">{f.filename}</a> : <span className="text-white/70">{f.filename} (could not open it just now; refresh to try again)</span>}
                        <span className="ml-2 text-xs text-white/50">{f.quarter ? `Q${f.quarter} · ` : ""}{f.uploaded_by_name ?? "Unknown"} · {new Date(f.uploaded_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium" })}</span>
                        <details className="mt-1 text-xs text-white/60">
                          <summary className="cursor-pointer hover:text-white">Wrong file? Take it off</summary>
                          <form action={removeTaxFileAction} className="mt-2 flex flex-wrap items-center gap-2">
                            <input type="hidden" name="id" value={f.id} /><input type="hidden" name="year" value={year} /><input type="hidden" name="form" value={form} />
                            <input name="reason" required minLength={REMOVE_REASON_MIN} maxLength={REMOVE_REASON_MAX} aria-label="Why is it wrong?" placeholder="Why is it wrong?" className="min-w-[220px] flex-1 rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-white" />
                            <button type="submit" className="rounded-md border border-orange-400/50 px-3 py-1.5 text-orange-100 hover:bg-orange-400/10">Take it off</button>
                          </form>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
                {fieldsFor(form).length > 0 ? (
                  <form action={saveTaxFiguresAction} className="mt-4 border-t border-white/10 pt-4">
                    <input type="hidden" name="year" value={year} /><input type="hidden" name="form" value={form} />
                    <p className="mb-3 text-sm text-white/65">Copy what the return says. Leave a line blank if you do not have it; blank is never counted as zero.</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {fieldsFor(form).map((f) => {
                        const line = lineLabel(f, year);
                        return (
                          <label key={f.key} className="flex items-start justify-between gap-3 text-sm text-white">
                            <span>{f.label}<span className="block text-xs text-white/50">{[line ?? (f.lines.length ? `Find it by its name; the line number was not checked for ${year}.` : ""), f.hint].filter(Boolean).join(" · ")}</span></span>
                            <input name={f.key} inputMode="decimal" autoComplete="off" defaultValue={typedFigure(f.measure, typed[f.key])} className="w-36 shrink-0 rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-right tabular-nums text-white" />
                          </label>
                        );
                      })}
                    </div>
                    <button type="submit" className="mt-4 rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-sm font-semibold text-black">Save figures</button>
                  </form>
                ) : <p className="mt-3 text-sm text-white/60">Only the paper is kept for this form.</p>}
              </Card>
            </div>
          ) : null}

          <div id="compare">
            <Card>
              <CardHeader title="3. Compare" subtitle="Your filed years side by side, with our own figures at the end." />
              <nav className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Which form to compare">
                {COMPARE.map((f) => <Link key={f} href={`${link({ compare: f })}#compare`} aria-current={f === compare ? "page" : undefined} className={`rounded-md border px-3 py-1 ${f === compare ? "border-[var(--admin-gold)] text-[var(--admin-gold)]" : "border-white/15 text-white/70 hover:text-white"}`}>{TAX_FORM_INFO[f].name}</Link>)}
              </nav>
              {oursNote ? <p className="mb-3 text-sm text-white/65">{oursNote}</p> : null}
              {yard.years.length === 0 && !ours ? <p className="text-sm text-white/60">No {TAX_FORM_INFO[compare].name} figures typed yet.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-right text-xs text-white/55"><th className="py-1 pr-3 text-left">Figure</th>{yard.years.map((y) => <th key={y} className="py-1 pr-3">Filed {y}</th>)}{ours ? <th className="py-1 pr-3 text-[var(--admin-gold)]">Our books {booksYear}{ours.partial ? " (part year)" : ""}</th> : null}{ours && yard.years.includes(booksYear) ? <th className="py-1">Ours less filed</th> : null}</tr></thead>
                    <tbody>
                      {yard.rows.map((r) => (
                        <tr key={r.field.key} className="border-t border-white/10 text-right align-top tabular-nums">
                          <th scope="row" className="py-2 pr-3 text-left font-normal text-white">{r.field.label}</th>
                          {r.filed.map((c, i) => <td key={yard.years[i]} className={`py-2 pr-3 ${c.bigChange ? "text-amber-200" : "text-white/85"}`}>{showFigure(r.field.measure, c.cents)}{pct(c.ofSales)}{c.bigChange ? <span className="block text-[11px]">big change</span> : null}</td>)}
                          {r.books ? <td className={`py-2 pr-3 ${r.books.bigChange ? "text-amber-200" : "text-white"}`}>{showFigure(r.field.measure, r.books.cents)}{pct(r.books.ofSales)}{r.books.bigChange ? <span className="block text-[11px]">look at this</span> : null}</td> : null}
                          {ours && yard.years.includes(booksYear) ? <td className="py-2 text-white/85">{showFigure("money", r.gap)}</td> : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-xs text-white/50">&ldquo;Big change&rdquo; means it moved more than {BIG_CHANGE_PCT}% from the year before. &ldquo;Look at this&rdquo; means our share of sales is more than {BOOKS_POINTS} points from your last filed year. Neither one means something is wrong. {compare === "f1120s" ? "Our books follow §280E and do not split every tax line, so some boxes stay blank. Ask your CPA which costs he moves into cost of goods." : ""}</p>
            </Card>
          </div>

          <Card>
            <CardHeader title="4. Do the filed forms agree with each other?" />
            {checks.length === 0 ? <p className="text-sm text-white/60">Checks show here once two forms for the same year have figures.</p> : (
              <>
                <p className="mb-2 text-sm text-white/70">{checks.length - wrong.length} of {checks.length} checks agree.</p>
                <ul className="space-y-2 text-sm">
                  {wrong.map((c, i) => <li key={i} className="rounded-lg border border-orange-400/40 bg-orange-400/[0.07] px-3 py-2 text-orange-100"><b>{c.year}. {c.title}</b><br />{c.detail}</li>)}
                </ul>
                <details className="mt-3 text-sm text-white/60"><summary className="cursor-pointer hover:text-white">Show the ones that agree</summary><ul className="mt-2 space-y-1">{checks.filter((c) => c.ok).map((c, i) => <li key={i}><span className="text-emerald-300">Yes.</span> {c.year}. {c.title}</li>)}</ul></details>
              </>
            )}
            <p className="mt-3 text-xs text-white/50">A filed return is never changed by this page, and it never changes your books. If a check fails, show it to your CPA.</p>
          </Card>
        </>
      )}
    </div>
  );
}
