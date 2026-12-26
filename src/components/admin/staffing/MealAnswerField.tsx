/** GW-105: the meal question on a PIN form. Shown after the server asks for it; works without JavaScript. */
import { MEAL_QUESTION } from "@/lib/staffing/meal-answer-core";

export function MealAnswerField() {
  return (
    <fieldset className="rounded-lg border border-[var(--admin-gold)]/40 bg-[var(--admin-gold-soft)] px-4 py-3 text-sm text-[var(--admin-text)]">
      <legend className="px-1 font-semibold">{MEAL_QUESTION}</legend>
      <div className="flex gap-6">
        {(["yes", "no"] as const).map((a) => (
          <label key={a} className="flex min-h-11 items-center gap-2">
            <input type="radio" name="meal" value={a} required /> {a === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
