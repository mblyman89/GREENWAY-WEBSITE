"use client";

/** GW-101: what ESD said about the officers. All rules are in officer-coverage-core.ts. */
import { useState, useTransition } from "react";

import { OFFICER_COVERAGE_FACTS, type OfficerCoverage } from "@/lib/payroll/officer-coverage-core";
import type { OfficerCard } from "@/lib/payroll/officer-coverage-store";
import { saveOfficerCoverageAction, type SaveNoticeResult } from "./actions";

const FIELD = "mt-1 w-full rounded-[var(--admin-radius-sm)] border border-white/15 bg-black/30 px-3 py-2 text-sm text-[var(--admin-text)]";
const LABEL = "text-xs text-[var(--admin-text-muted)]";

export function OfficerCoverageCard({ card, problem, now, today }: { card: OfficerCard; problem: string | null; now: OfficerCoverage; today: string }) {
  const [result, setResult] = useState<SaveNoticeResult | null>(null);
  const [busy, start] = useTransition();
  const name = (id: string) => card.people.find((p) => p.id === id)?.name ?? "Someone no longer active";
  return (
    <div className="mt-3 space-y-4">
      {problem ? (
        <p className="text-sm text-[var(--admin-danger)]">{problem}</p>
      ) : (
        <p className="text-sm font-semibold text-[var(--admin-text)]">
          {now.kind === "unknown"
            ? "Not answered yet. Every check is charged state unemployment tax, officers too."
            : now.kind === "covered"
              ? "Officers are covered. They are charged like everyone else."
              : `Officers are not covered: ${now.officerIds.map(name).join(", ")}. No state unemployment tax on their checks.`}
        </p>
      )}
      <details className="text-sm text-[var(--admin-text-muted)]">
        <summary className="cursor-pointer text-[var(--admin-text)]">What the rules say</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {OFFICER_COVERAGE_FACTS.map((f) => (
            <li key={f.text}>
              {f.text} <span className="text-[var(--admin-text-faint)]">({f.source})</span>
            </li>
          ))}
        </ul>
      </details>
      {problem ? null : (
        <form className="grid gap-3 sm:grid-cols-2" action={(fd) => start(async () => setResult(await saveOfficerCoverageAction(fd)))}>
          <p className="text-sm text-[var(--admin-text)] sm:col-span-2">
            <b>What to do:</b> ask ESD, &ldquo;Did our company elect unemployment coverage for its corporate officers?&rdquo; Email status@esd.wa.gov or call 855-829-9243. Then record the answer here.
          </p>
          <label className={LABEL}>
            ESD said the officers are
            <select name="covered" required defaultValue="" className={FIELD}>
              <option value="" disabled>Pick one</option>
              <option value="no">Not covered</option>
              <option value="yes">Covered (we elected it)</option>
            </select>
          </label>
          <label className={LABEL}>
            Starting with payday
            <select name="fromPayday" required defaultValue="" className={FIELD}>
              <option value="" disabled>Pick a payday</option>
              {card.starts.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
          <fieldset className="sm:col-span-2">
            <legend className={LABEL}>Who the officers are</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--admin-text)]">
              {card.people.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input type="checkbox" name="officer" value={p.id} /> {p.name}
                </label>
              ))}
            </div>
          </fieldset>
          <label className={LABEL}>
            Day ESD answered
            <input type="date" name="answerDate" required max={today} className={FIELD} />
          </label>
          <label className={LABEL}>
            What they said, and how (letter, email, call)
            <input name="answer" required minLength={3} maxLength={300} className={FIELD} />
          </label>
          <p className={`${LABEL} sm:col-span-2`}>
            Only the first payday of a quarter is listed, because ESD takes one answer per quarter. If a quarter already has a payday in the books, ask ESD how to correct that quarter.
          </p>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="rounded-[var(--admin-radius-sm)] border border-white/20 px-4 py-2 text-sm font-semibold text-[var(--admin-text)] disabled:opacity-50">
              {busy ? "Saving" : "Save ESD's answer"}
            </button>
          </div>
        </form>
      )}
      {result ? <p role="status" className={`text-sm ${result.ok ? "text-[var(--admin-accent)]" : "text-[var(--admin-danger)]"}`}>{result.ok ? result.message : result.errors.join(" ")}</p> : null}
      {card.rows.length > 0 ? (
        <ul className="divide-y divide-white/8 text-xs text-[var(--admin-text-muted)]">
          {[...card.rows].reverse().map((h) => (
            <li key={h.savedSeq} className="py-1">
              {h.covered ? "Covered" : "Not covered"} from {h.fromPayday}. ESD answered {h.answerDate}: {h.answer} ({h.setByName})
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
