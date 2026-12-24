/**
 * src/app/admin/books/health/page.tsx   (BA-10)
 *
 * BOOKS HEALTH. One screen: is every check green? If one is not, it says what
 * is wrong, the numbered steps to fix it, and links to the screen where each
 * step is done. Read-only; nothing on this page writes.
 *
 * Owner mandate: "Part of the books health should be making sure all checks
 * are green. And if one isn't, detailed instructions and links to get it in
 * the system for use."
 *
 * Facts come from the existing stores (books-health.ts); the verdicts from the
 * pure, tested scorer (books-health-core.ts).
 */

import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { getBooksHealth } from "@/lib/accounting/books-health";
import type { HealthLevel } from "@/lib/accounting/books-health-core";
import { pacificToday } from "@/lib/reports/timezone";

export const dynamic = "force-dynamic";

const PILL: Record<HealthLevel, string> = {
  critical: "border-red-400/40 bg-red-400/10 text-red-200",
  warning: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  ok: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  unknown: "border-white/20 bg-white/5 text-white/60",
};
const LABEL: Record<HealthLevel, string> = { critical: "Fix now", warning: "Needs attention", ok: "Green", unknown: "Could not check" };

export default async function BooksHealthPage() {
  await requireBooksAccess();
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const report = await getBooksHealth();
  const headline =
    report.overall === "ok"
      ? "Every check is green."
      : `${report.criticalCount} to fix now, ${report.warningCount} needing attention${report.unknownCount ? `, ${report.unknownCount} could not be checked` : ""}, ${report.okCount} green.`;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-white">Books health</h1>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide ${PILL[report.overall]}`}>{LABEL[report.overall]}</span>
          <span className="text-xs text-white/40">Checked {pacificToday()} (live, every time this page opens)</span>
        </div>
        <p className="max-w-3xl text-sm text-white/60">{headline} Worst first. Each check that is not green has numbered steps and the links to do them.</p>
      </header>

      <ol className="space-y-3">
        {report.checks.map((c) => (
          <li key={c.key} id={c.key} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">{c.title}</h2>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide ${PILL[c.level]}`}>{LABEL[c.level]}</span>
            </div>
            <p className="mt-1 text-sm text-white/70">{c.summary}</p>
            {c.details && c.details.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs text-white/50">
                {c.details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            ) : null}
            {c.steps.length > 0 ? (
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-white/80">
                {c.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {c.links.map((l) => (
                <Link key={l.href} href={l.href} className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/70 hover:text-white">
                  {l.label} →
                </Link>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <section className="max-w-3xl rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm text-white/60">
        <h2 className="text-sm font-semibold text-white">How to read this</h2>
        <p className="mt-2">
          Green means the check passed against the live books. Amber means something is waiting on you but nothing is wrong
          yet (for example, a draft written today). Red means a number in a report is wrong until it is fixed. Grey means
          the data could not be read; it is never shown as green. Nothing on this page changes the books: every fix happens
          on the linked screen, which keeps its own checks.
        </p>
      </section>
    </div>
  );
}
