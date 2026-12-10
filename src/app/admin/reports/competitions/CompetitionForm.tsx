/**
 * COMP C2 - the competition setup form (server component, plain form post).
 * Every product dimension is optional; picks inside one box are OR, boxes are AND.
 */
import { Button, Input, Select } from "@/components/admin/ui";
import { METRIC_LABEL, COMPETITION_METRICS, FAIRNESS_MODES, FAIRNESS_LABEL } from "@/lib/reports/competitions-core";
import type { CompetitionChoices, CompetitionRow } from "@/lib/reports/competitions-store";
import { saveCompetitionAction } from "./actions";
import { PickList } from "./PickList";

const box = "rounded-xl border border-white/10 bg-white/[0.02] p-4";
const lbl = "flex flex-col gap-1 text-xs";
const cap = "font-semibold text-[var(--admin-text-faint)]";

/** Goal / minimum are dollars only when the score itself is plain dollars (see actions.ts). */
function scoreIsDollars(c: CompetitionRow | null): boolean {
  const sc = c?.rules.scoring;
  const f = sc?.fairness ?? "none";
  return (c?.metric ?? "net_sales") === "net_sales" && !sc?.composite && (f === "none" || f === "weekday");
}

/** COMP C4 - hover help: a small "?" whose browser tooltip explains the field. */
function Tip({ text }: { text: string }) {
  return (
    <span title={text} aria-label={text} className="ml-1 cursor-help rounded-full border border-white/25 px-1 text-[0.6rem] text-white/60">?</span>
  );
}

/** COMP C4 - menus list only what is in stock now, plus anything this competition already picked. */
function onShelf<T>(xs: T[], key: (x: T) => string, stock: string[], picked: readonly string[] | undefined | null): T[] {
  const keep = new Set([...stock, ...(picked ?? [])]);
  return xs.filter((x) => keep.has(key(x)));
}

function fromStore(c: CompetitionRow | null, v: number | null): string {
  if (v == null) return "";
  return scoreIsDollars(c) ? String(v / 100) : String(v);
}

export function CompetitionForm({ choices, c, todayYmd }: { choices: CompetitionChoices; c: CompetitionRow | null; todayYmd: string }) {
  const r = c?.rules ?? {};
  const prize = (p: number) => c?.prizes.find((x) => x.place === p)?.label ?? "";
  const st = choices.inStock;
  const vendors = onShelf(choices.vendors, (v) => v.id, st.vendorIds, [...(r.vendorIds ?? []), ...(c?.sponsor_vendor_id ? [c.sponsor_vendor_id] : [])]);
  const vendorName = new Map(choices.vendors.map((v) => [v.id, v.label]));
  const brands = onShelf(choices.brands, (b) => b.id, st.brandIds, r.brandIds);
  const categories = onShelf(choices.categories, (x) => x, st.categories, r.categories);
  const inventoryTypes = onShelf(choices.inventoryTypes, (x) => x, st.inventoryTypes, r.inventoryTypes);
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
          <span className={cap}>Composite weight on sales (%)<Tip text={"How much of the composite score comes from dollars sold vs. units sold. 50 = half and half; 70 = 70% dollars, 30% units. Each half is compared to the team average (100 = average), so a person at 120 on sales and 80 on units with 50% scores 100. Only used when Score by = Composite."} /></span>
          <Input name="sales_weight" inputMode="numeric" defaultValue={String(c?.rules.scoring?.composite?.salesWeight ?? 50)} placeholder="50" />
          <details className="text-[0.65rem] text-white/50">
            <summary className="cursor-pointer text-white/60">How this number works</summary>
            <div className="mt-1 space-y-1">
              <p>The slider decides which matters more: dollars or units. Each person gets a sales grade and a units grade, where 100 = the team average (150 = 50% above average). The score blends the two grades.</p>
              <p>Team avg $2,000 / 90 units. Ana: $3,000, 60 units (grades 150 / 67). Ben: $1,500, 150 units (75 / 167).</p>
              <p>70 → Ana 125, Ben 103 (dollars win). 50 → Ben 121, Ana 108. 30 → Ben 139, Ana 92 (units win).</p>
              <p>Use 70+ to push premium/high-ticket items, 50 for a balanced push, 30 or less for a unit push (e.g. moving pre-rolls).</p>
            </div>
          </details>
        </label>
        <label className={`${lbl} sm:col-span-2`}>
          <span className={cap}>Make it fair across schedules<Tip text={"None = raw totals. Busy-day adjusted = slow days (e.g. Tuesdays) count more and busy days (e.g. Sundays) count less, using the store's last 12 weeks. Per 100 customers = score divided by customers rung. Per hour worked = score divided by clocked hours."} /></span>
          <Select name="fairness" defaultValue={c?.rules.scoring?.fairness ?? "none"}>
            {FAIRNESS_MODES.map((m) => (
              <option key={m} value={m}>{FAIRNESS_LABEL[m]}</option>
            ))}
          </Select>
          <span className="text-[0.65rem] text-white/40">Busy-day adjusted uses the store&apos;s own last 12 weeks: a day that sells 2x average counts half.</span>
        </label>
        <label className={lbl}>
          <span className={cap}>Per hour: minimum hours to qualify<Tip text={"Only used when fairness = Per hour worked. Anyone clocked in fewer hours than this in the competition window is not ranked, so a 2-hour shift with one big sale can't beat a full-time week. Default 8 hours."} /></span>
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
          <span className={cap}>Goal per employee (Goal format only)<Tip text={"A per-employee target, not a team total. Only used when Format = Goal: every employee who reaches it wins. The competition page shows each person's Goal % and 'Goal hit \u2713'. Dollars when scoring plain net sales; otherwise the same number as the score column."} /></span>
          <Input name="goal_value" inputMode="decimal" defaultValue={fromStore(c, c?.goal_value ?? null)} placeholder="e.g. 500" />
        </label>
        <label className={lbl}>
          <span className={cap}>Minimum to qualify (optional)<Tip text={"Per employee. Anyone whose score is below this is shown 'Below minimum' and can't place or win. Leave blank for no minimum."} /></span>
          <Input name="min_qualifying" inputMode="decimal" defaultValue={fromStore(c, c?.min_qualifying ?? null)} placeholder="none" />
        </label>
        <label className={lbl}>
          <span className={cap}>Sponsored by vendor</span>
          <Select name="sponsor_vendor_id" defaultValue={c?.sponsor_vendor_id ?? ""}>
            <option value="">(house competition)</option>
            {vendors.map((v) => (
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
          (Brand A <em>and</em> Pre-roll <em>and</em> 1 g). Tick items to add them; each box lists what is included
          with an × to remove. Vendor, brand, category and type lists show only what is in stock now (plus anything already picked).
          Changes take effect when you save, and the leaderboard recalculates from the start date.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <PickList
            name="vendorIds"
            title="Vendors"
            help="Only vendors with product in stock right now (plus any already picked)."
            options={vendors.map((v) => ({ value: v.id, label: v.label }))}
            initial={r.vendorIds ?? []}
            emptyMeaning="Any vendor"
          />
          <PickList
            name="brandIds"
            title="Brands"
            help="Only brands in stock right now (plus any already picked). Search also matches the vendor name."
            options={brands.map((b) => ({ value: b.id, label: b.label, hint: b.vendorId ? vendorName.get(b.vendorId) : undefined }))}
            initial={r.brandIds ?? []}
            emptyMeaning="Any brand"
          />
          <PickList
            name="categories"
            title="Categories"
            options={categories.map((x) => ({ value: x, label: x }))}
            initial={r.categories ?? []}
            emptyMeaning="Any category"
          />
          <PickList
            name="inventoryTypes"
            title="Inventory types"
            options={inventoryTypes.map((x) => ({ value: x, label: x }))}
            initial={r.inventoryTypes ?? []}
            emptyMeaning="Any type"
          />
          <PickList
            name="sizesGrams"
            title="Sizes"
            help="Package sizes seen in sales over the last 180 days."
            options={choices.sizesGrams.map((g) => ({ value: String(g), label: `${g} g` }))}
            initial={(r.sizesGrams ?? []).map(String)}
            emptyMeaning="Any size"
          />
          <PickList
            name="eligible"
            title="Eligible employees"
            options={choices.employees.map((e) => ({ value: e.id, label: e.active ? e.label : `${e.label} (inactive)` }))}
            initial={c?.eligible_employee_ids ?? []}
            emptyMeaning="Everyone"
          />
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
