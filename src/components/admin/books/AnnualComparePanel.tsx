/**
 * src/components/admin/books/AnnualComparePanel.tsx   (PS1)
 * "Compare with Sage / with what you filed" for Form 940 and the W-3 totals.
 * Shared by /admin/books/form-940 and /admin/books/form-w2 (same shape as WA1's panel).
 */
import { Card, CardHeader } from "@/components/admin/ui";
import { ANNUAL_FIELDS, annualOffHint, compareAnnual, type AnnualFigures, type AnnualForm, type AnnualRow } from "@/lib/payroll/annual-compare-core";
import { loadAnnualComparisons, type AnnualSource } from "@/lib/payroll/annual-compare-store";
import { saveAnnualComparisonAction } from "./annual-compare-actions";

const VERDICT: Record<AnnualRow["verdict"], { label: string; cls: string }> = {
  match: { label: "Match", cls: "text-emerald-300" },
  within: { label: "Rounding", cls: "text-emerald-200" },
  off: { label: "Different", cls: "text-amber-300 font-semibold" },
  not_entered: { label: "Not entered", cls: "text-[var(--admin-text-faint)]" },
  not_computed: { label: "Not computed here", cls: "text-[var(--admin-text-faint)]" },
};

function show(measure: "money" | "count", v: number | null): string {
  if (v === null) return "—";
  if (measure === "count") return v.toLocaleString("en-US");
  const s = v < 0 ? "-" : "";
  return `${s}$${(Math.abs(v) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
const toInput = (measure: "money" | "count", v: number | undefined) => (v === undefined ? "" : measure === "count" ? String(v) : (v / 100).toFixed(2));

const TITLE: Record<AnnualForm, string> = { "940": "Form 940", w3: "W-3 (all W-2s together)" };

export async function AnnualComparePanel({ form, year, ours, msg, err }: { form: AnnualForm; year: number; ours: AnnualFigures | null; msg?: string; err?: string }) {
  const loaded = await loadAnnualComparisons(year, form);
  return (
    <div id="annual-compare">
      <Card>
        <CardHeader
          title={`Compare ${TITLE[form]} with Sage, or with what you filed (${year})`}
          subtitle="Type the totals from Sage's form preview, or from the return you filed, and each line is laid beside the figure computed here. Nothing here files, pays or books anything."
        />
        <div className="mb-3 rounded-md border border-sky-500/25 bg-sky-500/[0.05] p-3 text-sm text-sky-50/90">
          <p><b>Why compare?</b> While Sage is still the system of record, a matching return here proves the back office is ready to rely on. A <b>Different</b> line comes with a hint on which setting to check.</p>
          <p className="mt-1"><b>Where to find Sage&apos;s figures:</b> File → Print Forms → Payroll Tax Forms → pick the {form === "940" ? "Federal Form 940" : "W-3 Transmittal"} → <i>Preview</i>. Copy the boxes below. Leave a box blank if you don&apos;t have it; blank shows as “Not entered”, never as zero.</p>
        </div>
        {msg ? <p className="mb-2 rounded bg-emerald-900/40 p-2 text-sm">{msg}</p> : null}
        {err ? <p className="mb-2 rounded bg-red-900/40 p-2 text-sm">{err}</p> : null}
        {ours === null ? <p className="mb-2 text-sm text-amber-300">The return could not be computed for this year (see above), so every line shows “Not computed here”. You can still type and keep the figures.</p> : null}
        {!loaded.ok ? (
          <p className="text-sm text-[var(--admin-danger)]">{loaded.message}</p>
        ) : (
          (["sage", "filed"] as AnnualSource[]).map((source) => {
            const theirs = loaded.bySource[source].figures;
            const rows = compareAnnual(form, ours, theirs);
            const off = rows.filter((r) => r.verdict === "off");
            const entered = rows.filter((r) => r.verdict !== "not_entered").length;
            return (
              <details key={source} open={source === "sage" || entered > 0} className="mb-4 rounded-md border border-[var(--admin-border)] p-3">
                <summary className="cursor-pointer font-semibold">
                  {source === "sage" ? "Sage's form preview" : "What was filed"}
                  <span className="ml-2 text-xs text-[var(--admin-text-muted)]">
                    {entered === 0 ? "nothing entered yet" : `${entered} entered · ${off.length} different`}
                    {loaded.bySource[source].updatedAt ? ` · saved ${loaded.bySource[source].updatedAt!.slice(0, 10)}` : ""}
                  </span>
                </summary>
                <form action={saveAnnualComparisonAction} className="mt-2">
                  <input type="hidden" name="form" value={form} />
                  <input type="hidden" name="year" value={year} />
                  <input type="hidden" name="source" value={source} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-[var(--admin-text-muted)]">
                          <th className="pr-2">Line</th><th className="pr-2 text-right">Computed here</th><th className="pr-2">{source === "sage" ? "Sage says" : "Filed"}</th><th className="pr-2 text-right">Difference</th><th>Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.field.key} className="border-t border-[var(--admin-border)] align-top">
                            <td className="pr-2" title={r.field.where}>{r.field.label}<div className="text-[11px] text-[var(--admin-text-faint)]">{r.field.where}</div></td>
                            <td className="pr-2 text-right font-mono">{show(r.field.measure, r.ours)}</td>
                            <td className="pr-2"><input name={r.field.key} defaultValue={toInput(r.field.measure, theirs[r.field.key])} inputMode="decimal" className="w-28 rounded border border-[var(--admin-border)] bg-transparent px-2 py-0.5 text-right font-mono text-sm" /></td>
                            <td className="pr-2 text-right font-mono">{r.diff === null ? "—" : show(r.field.measure, r.diff)}</td>
                            <td className={VERDICT[r.verdict].cls}>{VERDICT[r.verdict].label}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button className="mt-2 rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500">Save and compare</button>
                </form>
                {off.length ? (
                  <ul className="mt-3 list-disc pl-5 text-sm text-amber-200">
                    {off.map((r) => <li key={r.field.key}><b>{r.field.label}:</b> {annualOffHint(form, r.field.key)}</li>)}
                  </ul>
                ) : null}
              </details>
            );
          })
        )}
        <p className="text-xs text-[var(--admin-text-faint)]">
          Tolerances: counts and deposits must match exactly; wages may differ by 1¢ and taxes by {ANNUAL_FIELDS[form].find((f) => f.tolerance === 2) ? "2¢" : "1¢"} of rounding.
        </p>
      </Card>
    </div>
  );
}
