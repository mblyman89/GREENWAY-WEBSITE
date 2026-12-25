"use client";

/** GW-102: add a bonus or holiday pay to a paycheck, or take one back. All rules are in pay-run-extra-core.ts. */
import { useState, useTransition } from "react";

import { EXTRA_KINDS, EXTRA_KIND_TEXT, type ExtraKind, type ExtraLine } from "@/lib/payroll/pay-run-extra-core";
import { addExtraPayAction, takeBackExtraPayAction, type ExtraPayActionResult } from "./actions";

const FIELD = "mt-1 w-full rounded-[var(--admin-radius-sm)] border border-white/15 bg-black/30 px-3 py-2 text-sm text-[var(--admin-text)]";

export function ExtraPayCard({
  periodId,
  people,
  lines,
  notReady,
}: {
  periodId: string;
  people: readonly { id: string; name: string }[];
  lines: readonly ExtraLine[];
  notReady: string | null;
}) {
  const [kind, setKind] = useState<ExtraKind>("gift_bonus");
  const [result, setResult] = useState<ExtraPayActionResult | null>(null);
  const [busy, start] = useTransition();
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  if (notReady) return <p className="text-sm text-[var(--admin-gold)]">{notReady}</p>;
  return (
    <div className="space-y-4">
      {lines.length > 0 ? (
        <ul className="divide-y divide-white/8">
          {lines.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm text-[var(--admin-text)]">
              <span>
                {nameOf.get(l.employeeId) ?? "Somebody not in this run"}: {EXTRA_KIND_TEXT[l.kind].label} ${(l.amountCents / 100).toFixed(2)}, {l.note}
              </span>
              <button
                type="button"
                disabled={busy}
                className="rounded-[var(--admin-radius-sm)] border border-white/20 px-3 py-1 text-xs"
                onClick={() => {
                  const reason = window.prompt("Why are you taking this line back?");
                  if (reason) start(async () => setResult(await takeBackExtraPayAction(periodId, l.id, reason)));
                }}
              >
                Take back
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="grid gap-3 sm:grid-cols-2"
        action={(fd) => start(async () => setResult(await addExtraPayAction(periodId, fd)))}
      >
        <label className="text-xs text-[var(--admin-text-muted)]">
          Who
          <select name="employeeId" required defaultValue="" className={FIELD}>
            <option value="" disabled>Pick a person</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--admin-text-muted)]">
          What kind
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as ExtraKind)} className={FIELD}>
            {EXTRA_KINDS.map((k) => (
              <option key={k} value={k}>{EXTRA_KIND_TEXT[k].label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--admin-text-muted)]">
          Amount before taxes
          <input name="amount" inputMode="decimal" required placeholder="100.00" className={FIELD} />
        </label>
        <label className="text-xs text-[var(--admin-text-muted)]">
          What it is for
          <input name="note" required maxLength={300} className={FIELD} />
        </label>
        <p className="text-xs text-[var(--admin-text-muted)] sm:col-span-2">{EXTRA_KIND_TEXT[kind].help}</p>
        {kind === "holiday_pay" ? (
          <label className="text-xs text-[var(--admin-text-muted)]">
            Holiday hours paid
            <input name="hours" inputMode="decimal" required placeholder="8" className={FIELD} />
          </label>
        ) : null}
        {kind === "earned_bonus" ? (
          <label className="flex items-center gap-2 text-sm text-[var(--admin-text)] sm:col-span-2">
            <input type="checkbox" name="thisPeriodOnly" /> This bonus is for work in this pay period only
          </label>
        ) : null}
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-[var(--admin-radius-sm)] bg-[var(--admin-accent)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
          >
            {busy ? "Saving" : "Add to this paycheck"}
          </button>
        </div>
      </form>
      {result ? (
        <p role="status" className={`text-sm ${result.ok ? "text-[var(--admin-accent)]" : "text-[var(--admin-danger)]"}`}>{result.message}</p>
      ) : null}
    </div>
  );
}
