/**
 * TaxRateCheckPanel (BA-9) - every rate, the stored value, the verified value,
 * the official source, and any scheduled change, with steps when not green.
 * Server component; rendered on Settings -> Tax and Books -> WA taxes.
 */
import type { TaxRateReport, RateLevel } from "@/lib/accounting/tax-rate-verification-core";

const tone: Record<RateLevel, string> = {
  ok: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-200",
  warning: "border-[var(--admin-gold)]/45 bg-[var(--admin-gold)]/[0.08] text-[var(--admin-gold)]",
  critical: "border-[var(--admin-orange)]/55 bg-[var(--admin-orange)]/[0.10] text-[var(--admin-orange)]",
};
const word: Record<RateLevel, string> = { ok: "Verified", warning: "Change coming", critical: "Out of date" };

function linkify(step: string) {
  const parts = step.split(/(https:\/\/\S+|\/admin\/[\w\-/#]+)/g);
  return parts.map((p, i) =>
    /^(https:\/\/|\/admin\/)/.test(p) ? (
      <a key={i} href={p.replace(/[).,]+$/, "")} className="underline" {...(p.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {p.startsWith("http") ? "source" : p.replace(/[).,]+$/, "")}
      </a>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

export function TaxRateCheckPanel({ report, id = "rate-check" }: { report: TaxRateReport | { error: string }; id?: string }) {
  if ("error" in report) {
    return (
      <section id={id} className="rounded-2xl border border-[var(--admin-orange)]/45 p-5 text-sm text-white/80">
        Tax rates could not be read, so they could not be checked: {report.error}
      </section>
    );
  }
  return (
    <section id={id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">Rate check against official sources</h2>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${tone[report.level]}`}>{word[report.level]}</span>
      </div>
      <p className="mt-1 text-xs text-white/55">
        Verified {report.verifiedOn} against the RCW and WA DOR; next full re-check due {report.reviewDue}. The daily
        Regulatory Watch run also asks DOR for the store&apos;s address rate and files any mismatch on{" "}
        <a href="/admin/compliance/regulatory" className="underline">Regulatory Watch</a>.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-xs text-white/75">
          <thead className="text-white/45">
            <tr>
              <th className="py-1 pr-3">Rate</th>
              <th className="py-1 pr-3">In the system</th>
              <th className="py-1 pr-3">Law says today</th>
              <th className="py-1 pr-3">Next change</th>
              <th className="py-1 pr-3">Source</th>
              <th className="py-1">Status</th>
            </tr>
          </thead>
          <tbody>
            {report.checks.map((c) => (
              <tr key={c.key} className="border-t border-white/5 align-top">
                <td className="py-1.5 pr-3 text-white">{c.label}{c.note ? <div className="text-white/40">{c.note}</div> : null}</td>
                <td className="py-1.5 pr-3 font-mono">{c.storedText}</td>
                <td className="py-1.5 pr-3 font-mono">{c.expectedText}</td>
                <td className="py-1.5 pr-3">{c.next ? <><span className="font-mono">{c.next.valueText}</span> on {c.next.effectiveFrom}{" "}<a href={c.next.source.url} target="_blank" rel="noopener noreferrer" className="underline">notice</a></> : "none known"}</td>
                <td className="py-1.5 pr-3"><a href={c.source.url} target="_blank" rel="noopener noreferrer" className="underline">{c.source.label}</a></td>
                <td className="py-1.5"><span className={`rounded-full border px-2 py-0.5 font-bold ${tone[c.level]}`}>{word[c.level]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {[...report.checks.filter((c) => c.level !== "ok"), ...report.problems].map((c, i) => (
        <div key={i} className={`mt-3 rounded-xl border p-3 text-xs ${tone[c.level]}`}>
          <p className="font-bold">{c.message}</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-white/80">
            {c.steps.map((s, j) => <li key={j}>{linkify(s)}</li>)}
          </ol>
        </div>
      ))}
    </section>
  );
}
