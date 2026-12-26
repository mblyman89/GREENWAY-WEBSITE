"use client";

/** GW-154: turn taxing cash tips on or off from a chosen payday. All rules are in tip-switch-core.ts. */
import { useState, useTransition } from "react";

import { TIP_SWITCH_FACTS, type TipSwitchRow } from "@/lib/payroll/tip-switch-core";
import { setTipSwitchAction, type ExtraPayActionResult } from "./actions";

const FIELD = "mt-1 w-full rounded-[var(--admin-radius-sm)] border border-white/15 bg-black/30 px-3 py-2 text-sm text-[var(--admin-text)]";

export function TipSwitchCard({
  payday,
  on,
  paydays,
  history,
  problem,
}: {
  payday: string;
  /** Null when the switch could not be read. Never shown as off. */
  on: boolean | null;
  paydays: readonly string[];
  history: readonly TipSwitchRow[];
  problem: string | null;
}) {
  const [result, setResult] = useState<ExtraPayActionResult | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-[var(--admin-text)]">
        {on === null ? "The switch could not be read." : on ? `On for the ${payday} payday. Cash tips are taxed with these checks.` : `Off for the ${payday} payday. Tips are tracked, not taxed.`}
      </p>
      <details className="text-sm text-[var(--admin-text-muted)]">
        <summary className="cursor-pointer text-[var(--admin-text)]">What the law says</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {TIP_SWITCH_FACTS.map((f) => (
            <li key={f.source}>
              {f.text} <span className="text-[var(--admin-text-faint)]">({f.source})</span>
            </li>
          ))}
        </ul>
      </details>
      {problem ? (
        <p className="text-sm text-[var(--admin-danger)]">{problem}</p>
      ) : (
        <form className="grid gap-3 sm:grid-cols-2" action={(fd) => start(async () => setResult(await setTipSwitchAction(fd)))}>
          <label className="text-xs text-[var(--admin-text-muted)]">
            Tax cash tips
            <select name="taxTips" defaultValue={on ? "off" : "on"} className={FIELD}>
              <option value="on">Turn on</option>
              <option value="off">Turn off</option>
            </select>
          </label>
          <label className="text-xs text-[var(--admin-text-muted)]">
            Starting with payday
            <select name="fromPayday" required defaultValue="" className={FIELD}>
              <option value="" disabled>Pick a payday</option>
              {paydays.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-[var(--admin-text-muted)] sm:col-span-2">
            Why
            <input name="reason" required minLength={3} maxLength={300} className={FIELD} />
          </label>
          <p className="text-xs text-[var(--admin-text-muted)] sm:col-span-2">
            Fix any tip count before you post a payday. A count fixed later does not change a check that is already in the books.
          </p>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="rounded-[var(--admin-radius-sm)] border border-white/20 px-4 py-2 text-sm font-semibold text-[var(--admin-text)] disabled:opacity-50">
              {busy ? "Saving" : "Save"}
            </button>
          </div>
        </form>
      )}
      {result ? (
        <p role="status" className={`text-sm ${result.ok ? "text-[var(--admin-accent)]" : "text-[var(--admin-danger)]"}`}>{result.message}</p>
      ) : null}
      {history.length > 0 ? (
        <ul className="divide-y divide-white/8 text-xs text-[var(--admin-text-muted)]">
          {[...history].reverse().map((h) => (
            <li key={h.savedSeq} className="py-1">
              {h.taxTips ? "On" : "Off"} from {h.fromPayday}, {h.setByName}: {h.reason}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
