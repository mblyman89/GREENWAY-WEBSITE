/**
 * COMP C2 - the competition setup form (server component, plain form post).
 * Every product dimension is optional; picks inside one box are OR, boxes are AND.
 */
import { Button, Input, Select } from "@/components/admin/ui";
import { METRIC_LABEL, COMPETITION_METRICS, FAIRNESS_MODES, FAIRNESS_LABEL } from "@/lib/reports/competitions-core";
import type { CompetitionChoices, CompetitionRow } from "@/lib/reports/competitions-store";
import { saveCompetitionAction } from "./actions";

const box = "rounded-xl border border-white/10 bg-white/[0.02] p-4";
const lbl = "flex flex-col gap-1 text-xs";
const cap = "font-semibold text-[var(--admin-text-faint)]";
const multi = "min-h-[9rem] w-full rounded-lg border border-white/10 bg-black/30 p-1 text-xs text-white";

/** Goal / minimum are dollars only when the score itself is plain dollars (see actions.ts). */
function scoreIsDollars(c: CompetitionRow | null): boolean {
  const sc = c?.rules.scoring;
  const f = sc?.fairness ?? "none";
  return (c?.metric ?? "net_sales") === "net_sales" && !sc?.composite && (f === "none" || f === "weekday");
}

function fromStore(c: CompetitionRow | null, v: number | null): string {
  if (v == null) return "";
  return scoreIsDollars(c) ? String(v / 100) : String(v);
}

export function CompetitionForm({ choices, c, todayYmd }: { choices: CompetitionChoices; c: CompetitionRow | null; todayYmd: string }) {
  const r = c?.rules ?? {};
  const prize = (p: number) => c?.prizes.find((x) => x.place === p)?.label ?? "";
  return (
    <form action={saveCompetitionAction} className="space-y-4">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <div className={`${box} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
        <label className={`${lbl} sm:col-span-2`}>
          <span className={cap}>Competition name</span>
          <Input name="name" required maxLength={120} defaultValue={c?.name ?? ""} placeholder="e.g. December Pre-roll Push" />
        </label>
        <label className={lbl}>
          <span className={cap}>Starts (store day)</span>
          <Input type="date" name="starts_on" required defaultValue={c?.starts_on ?? todayYmd} />
        </label>
        <label className={lbl}>
          <span className={cap}>Ends (store day, inclusive)</span>
          <Input type="date" name="ends_on" required defaultValue={c?.ends_on ?? ""} />
        </label>
        <label className={lbl}>
          <span className={cap}>Score by</span>
          <Select name="metric" defaultValue={c?.rules.scoring?.composite ? "composite" : c?.metric ?? "net_sales"}>
            {COMPETITION_METRICS.map((m) => (
              <option key={m} value={m}>{METRIC_LABEL[m]}</option>
            ))}
            <option value="composite">Composite: sales + units together</option>
          </Select>
        </label>
        <label className={lbl}>
          <span className={cap}>Composite weight on sales (%)</span>
          <Input name="sales_weight" inputMode="numeric" defaultValue={String(c?.rules.scoring?.composite?.salesWeight ?? 50)} placeholder="50" />
          <span className="text-[0.65rem] text-white/40">The rest goes to units. Each part is indexed so 100 = team average.</span>
        </label>
        <label className={`${lbl} sm:col-span-2`}>
          <span className={cap}>Make it fair across schedules</span>
          <Select name="fairness" defaultValue={c?.rules.scoring?.fairness ?? "none"}>
            {FAIRNESS_MODES.map((m) => (
              <option key={m} value={m}>{FAIRNESS_LABEL[m]}</option>
            ))}
          </Select>
          <span className="text-[0.65rem] text-white/40">Busy-day adjusted uses the store&apos;s own last 12 weeks: a day that sells 2x average counts half.</span>
        </label>
        <label className={lbl}>
          <span className={cap}>Per hour: minimum hours to qualify</span>
          <Input name="min_hours" inputMode="decimal" defaultValue={c?.rules.scoring?.minHours != null ? String(c.rules.scoring.minHours) : "8"} />
        </label>
        <label className={lbl}>
          <span className={cap}>Format</span>
          <Select name="format" defaultValue={c?.format ?? "leaderboard"}>
            <option value="leaderboard">Leaderboard (top sellers win)</option>
            <option value="goal">Goal (everyone who hits it wins)</option>
          </Select>
        </label>
        <label className={lbl}>
          <span className={cap}>Goal (goal format; $ for plain net sales, otherwise the score)</span>
          <Input name="goal_value" inputMode="decimal" defaultValue={fromStore(c, c?.goal_value ?? null)} placeholder="e.g. 500" />
        </label>
        <label className={lbl}>
          <span className={cap}>Minimum to qualify (optional)</span>
          <Input name="min_qualifying" inputMode="decimal" defaultValue={fromStore(c, c?.min_qualifying ?? null)} placeholder="none" />
        </label>
        <label className={lbl}>
          <span className={cap}>Sponsored by vendor</span>
          <Select name="sponsor_vendor_id" defaultValue={c?.sponsor_vendor_id ?? ""}>
            <option value="">(house competition)</option>
            {choices.vendors.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </Select>
        </label>
        <label className={lbl}>
          <span className={cap}>Sponsor contact / note</span>
          <Input name="sponsor_label" maxLength={120} defaultValue={c?.sponsor_label ?? ""} placeholder="rep name, budget, etc." />
        </label>
        <label className={`${lbl} sm:col-span-2`}>
          <span className={cap}>Rules shown to staff</span>
          <Input name="description" maxLength={2000} defaultValue={c?.description ?? ""} placeholder="What counts, prizes, how winners are paid" />
        </label>
      </div>

      <div className={box}>
        <h3 className="mb-1 text-xs font-black uppercase tracking-[0.14em] text-white/80">Which sales count</h3>
        <p className="mb-3 text-xs text-white/45">
          Leave a box empty for no limit. Picks inside one box are OR (Brand A <em>or</em> Brand B); boxes combine with AND
          (Brand A <em>and</em> Pre-roll <em>and</em> 1 g). Ctrl/Cmd-click to pick several.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={lbl}>
            <span className={cap}>Vendors</span>
            <select name="vendorIds" multiple className={multi} defaultValue={r.vendorIds ?? []}>
              {choices.vendors.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            <span className={cap}>Brands</span>
            <select name="brandIds" multiple className={multi} defaultValue={r.brandIds ?? []}>
              {choices.brands.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            <span className={cap}>Categories</span>
            <select name="categories" multiple className={multi} defaultValue={r.categories ?? []}>
              {choices.categories.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            <span className={cap}>Inventory types</span>
            <select name="inventoryTypes" multiple className={multi} defaultValue={r.inventoryTypes ?? []}>
              {choices.inventoryTypes.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            <span className={cap}>Sizes</span>
            <select name="sizesGrams" multiple className={multi} defaultValue={(r.sizesGrams ?? []).map(String)}>
              {choices.sizesGrams.map((g) => (
                <option key={g} value={String(g)}>{g} g</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            <span className={cap}>Eligible employees (empty = everyone)</span>
            <select name="eligible" multiple className={multi} defaultValue={c?.eligible_employee_ids ?? []}>
              {choices.employees.map((e) => (
                <option key={e.id} value={e.id}>{e.active ? e.label : `${e.label} (inactive)`}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            <span className={cap}>Product name contains (comma separated)</span>
            <Input name="nameContains" defaultValue={(r.nameContains ?? []).join(", ")} placeholder="live resin, rosin" />
          </label>
          <label className={lbl}>
            <span className={cap}>Exact products (POS keys, comma separated)</span>
            <Input name="productKeys" defaultValue={(r.productKeys ?? []).join(", ")} placeholder="optional" />
          </label>
          <label className="flex items-center gap-2 text-xs text-white/70">
            <input type="checkbox" name="fullPriceOnly" defaultChecked={Boolean(r.fullPriceOnly)} /> Only full-price sales count
          </label>
        </div>
      </div>

      <div className={`${box} grid gap-3 sm:grid-cols-3`}>
        {[1, 2, 3].map((p) => (
          <label key={p} className={lbl}>
            <span className={cap}>{p === 1 ? "1st" : p === 2 ? "2nd" : "3rd"} place prize</span>
            <Input name={`prize_${p}`} maxLength={200} defaultValue={prize(p)} placeholder={p === 1 ? "$100 Visa card" : "optional"} />
          </label>
        ))}
      </div>
      <Button type="submit">{c ? "Save changes" : "Start tracking"}</Button>
    </form>
  );
}
