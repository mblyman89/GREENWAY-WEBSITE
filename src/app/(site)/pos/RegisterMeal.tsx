"use client";

/**
 * GW-105: the meal question at clock-out, and the "lunch is due" note. The
 * rules are in meal-answer-core.ts; the server decides who is asked.
 */
import { useEffect, useState } from "react";

import { MEAL_QUESTION, mealWarning } from "@/lib/staffing/meal-answer-core";

export function RegisterMealQuestion({ onAnswer, onCancel }: { onAnswer: (answer: "yes" | "no") => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-label={MEAL_QUESTION}>
      <div className="w-full max-w-md rounded-2xl border border-[var(--pos-border)] bg-[var(--pos-surface)] p-5 text-center shadow-2xl">
        <h2 className="text-lg font-bold">{MEAL_QUESTION}</h2>
        <p className="mt-1 text-sm text-[var(--pos-text-muted)]">You worked more than 5 hours with no lunch on the clock.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {(["yes", "no"] as const).map((a) => (
            <button key={a} type="button" onClick={() => onAnswer(a)} className="pos-tile min-h-14 rounded-xl border-2 border-[var(--pos-border)] bg-[var(--pos-surface-2)] px-4 py-3 text-base font-bold">
              {a === "yes" ? "Yes" : "No"}
            </button>
          ))}
        </div>
        <button type="button" onClick={onCancel} className="mt-4 px-4 py-2 text-sm underline">Cancel. I am not clocking out</button>
      </div>
    </div>
  );
}

export function RegisterLunchDue({ warnAt }: { warnAt: string | null | undefined }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  const text = now === null ? null : mealWarning(warnAt, now);
  if (!text) return null;
  return (
    <p role="status" className="mb-4 rounded-lg border border-[var(--pos-warn-border)] bg-[var(--pos-warn-soft)] px-4 py-3 text-sm font-semibold text-[var(--pos-warn)]">
      {text} Tap MORE, then Clock out for a break.
    </p>
  );
}
