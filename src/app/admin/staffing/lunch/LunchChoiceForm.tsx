"use client";

/** GW-155: one small form, used for the store switch and for each person. */
import { useState, useTransition } from "react";

import { setLunchChoiceAction, type LunchResult } from "./actions";

const FIELD = "mt-1 w-full rounded-[var(--admin-radius-sm)] border border-white/15 bg-black/30 px-3 py-2 text-sm text-[var(--admin-text)]";

export function LunchChoiceForm({ who, skipsNow, today, canTurnOff }: { who: string; skipsNow: boolean; today: string; canTurnOff: boolean }) {
  const [result, setResult] = useState<LunchResult | null>(null);
  const [lunch, setLunch] = useState(skipsNow || !canTurnOff ? "normal" : "skip");
  const [busy, start] = useTransition();
  const person = who !== "store";
  const label = "text-xs text-[var(--admin-text-muted)]";
  return (
    <form className="grid gap-3 sm:grid-cols-3" action={(fd) => start(async () => setResult(await setLunchChoiceAction(fd)))}>
      <input type="hidden" name="who" value={who} />
      <label className={label}>
        Change to
        <select name="lunch" value={lunch} onChange={(e) => setLunch(e.target.value)} className={FIELD}>
          {canTurnOff ? <option value="skip">{person ? "Works through lunch" : "Staff may work through lunch"}</option> : null}
          <option value="normal">{person ? "Takes a lunch break" : "Everybody takes a lunch break"}</option>
        </select>
      </label>
      <label className={label}>
        First day
        <input type="date" name="fromDay" required min={today} defaultValue={today} className={FIELD} />
      </label>
      {person && lunch === "skip" ? (
        <label className={label}>
          Date they signed the form (if they have)
          <input type="date" name="signedOn" max={today} className={FIELD} />
        </label>
      ) : null}
      <label className={`${label} sm:col-span-3`}>
        Note
        <input name="note" required minLength={3} maxLength={300} className={FIELD} />
      </label>
      {person && lunch === "skip" ? (
        <label className="flex items-center gap-2 text-sm text-[var(--admin-text)] sm:col-span-3">
          <input type="checkbox" name="theyAsked" value="yes" required /> This person asked for this. Nobody told them to.
        </label>
      ) : null}
      <div className="sm:col-span-3">
        <button type="submit" disabled={busy} className="rounded-[var(--admin-radius-sm)] border border-white/20 px-4 py-2 text-sm font-semibold text-[var(--admin-text)] disabled:opacity-50">
          {busy ? "Saving" : "Save"}
        </button>
      </div>
      {result ? <p role="status" className={`text-sm sm:col-span-3 ${result.ok ? "text-[var(--admin-accent)]" : "text-[var(--admin-danger)]"}`}>{result.message}</p> : null}
    </form>
  );
}
