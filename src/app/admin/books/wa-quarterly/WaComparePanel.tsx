/**
 * src/app/admin/books/wa-quarterly/WaComparePanel.tsx   (WA1)
 * "Compare with Sage / with what you filed" for the four Washington returns.
 * Ours comes from buildWaQuarter (passed in); theirs is typed by Michael.
 */
import { Card, CardHeader } from "@/components/admin/ui";
import type { WaQuarterResult } from "@/lib/payroll/wa-quarterly-core";
import { WA_COMPARE_FIELDS, compareWaQuarter, oursFromReturn, waOffHint, type WaCompareRow } from "@/lib/payroll/wa-compare-core";
import { loadWaComparisons, type WaSource } from "@/lib/payroll/wa-compare-store";
import { saveWaComparisonAction } from "./actions";

const VERDICT: Record<WaCompareRow["verdict"], { label: string; cls: string }> = {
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

export async function WaComparePanel({ year, quarter, result, msg, err }: { year: number; quarter: number; result: WaQuarterResult; msg?: string; err?: string }) {
  const ours = result.ok ? oursFromReturn(result.value) : null;
  const loaded = await loadWaComparisons(year, quarter);
  return (
    <div id="wa-compare">
    <Card>
      <CardHeader
        title={`Compare with Sage, or with what you filed (Q${quarter} ${year})`}
        subtitle="Type the quarter totals from Sage's payroll reports, or from the filed ESD / Paid Leave / L&I confirmations, and each line is laid beside the return computed above. Nothing here files, pays or books anything."
      />
      <div className="mb-3 rounded-md border border-sky-500/25 bg-sky-500/[0.05] p-3 text-sm text-sky-50/90">
        <p><b>Why compare?</b> During the parallel run Sage is still the system of record. If every line matches (or differs only by a cent of rounding), the back office&apos;s Washington returns are ready to rely on. A <b>Different</b> line tells you which side to fix, and why, before the due date.</p>
        <p className="mt-1"><b>Where to find Sage&apos;s figures:</b> Reports & Forms → Payroll → <i>Quarterly Earnings Report</i> (gross, hours), <i>State Quarterly Payroll Report</i> or <i>Tax Liability Report</i> (SUI/ESD), and the payroll field totals for WA PFML, WA Cares (LTC) and L&I (Payroll Register filtered to the quarter, Totals). Each line below says where to read it.</p>
        <p className="mt-1">Leave a box blank if you don&apos;t have that figure; it shows as “Not entered”, never as zero.</p>
      </div>
      {msg ? <p className="mb-2 rounded bg-emerald-900/40 p-2 text-sm">{msg}</p> : null}
      {err ? <p className="mb-2 rounded bg-red-900/40 p-2 text-sm">{err}</p> : null}
      {!result.ok ? <p className="mb-2 text-sm text-amber-300">The return could not be computed for this quarter (see above), so every line shows “Not computed here”. You can still type and keep the figures.</p> : null}
      {!loaded.ok ? (
        <p className="text-sm text-[var(--admin-danger)]">{loaded.message}</p>
      ) : (
        (["sage", "filed"] as WaSource[]).map((source) => {
          const theirs = loaded.bySource[source].figures;
          const rows = compareWaQuarter(ours, theirs);
          const off = rows.filter((r) => r.verdict === "off");
          const entered = rows.filter((r) => r.verdict !== "not_entered").length;
          return (
            <details key={source} open={source === "sage" || entered > 0} className="mb-4 rounded-md border border-[var(--admin-border)] p-3">
              <summary className="cursor-pointer font-semibold">
                {source === "sage" ? "Sage's quarterly reports" : "What was filed (EAMS / Paid Leave / L&I confirmations)"}
                <span className="ml-2 text-xs text-[var(--admin-text-muted)]">
                  {entered === 0 ? "nothing entered yet" : `${entered} entered · ${off.length} different`}
                  {loaded.bySource[source].updatedAt ? ` · saved ${loaded.bySource[source].updatedAt!.slice(0, 10)}` : ""}
                </span>
              </summary>
              <form action={saveWaComparisonAction} className="mt-2">
                <input type="hidden" name="year" value={year} />
                <input type="hidden" name="q" value={quarter} />
                <input type="hidden" name="source" value={source} />
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-[var(--admin-text-muted)]">
                        <th className="pr-2">Agency</th><th className="pr-2">Line</th><th className="pr-2 text-right">Computed here</th><th className="pr-2">{source === "sage" ? "Sage says" : "Filed"}</th><th className="pr-2 text-right">Difference</th><th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.field.key} className="border-t border-[var(--admin-border)] align-top">
                          <td className="pr-2 text-xs">{r.field.agency}</td>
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
                  {off.map((r) => <li key={r.field.key}><b>{r.field.label}:</b> {waOffHint(r.field.key)}</li>)}
                </ul>
              ) : null}
            </details>
          );
        })
      )}
      <p className="text-xs text-[var(--admin-text-faint)]">
        Tolerances: hours and employee count must match exactly; money may differ by {WA_COMPARE_FIELDS.find((f) => f.key === "esd-ui")!.tolerance}¢ (ESD, L&I) or {WA_COMPARE_FIELDS.find((f) => f.key === "wa-cares")!.tolerance}¢ (Paid Leave, WA Cares, which Sage rounds per paycheck).
      </p>
    </Card>
    </div>
  );
}
