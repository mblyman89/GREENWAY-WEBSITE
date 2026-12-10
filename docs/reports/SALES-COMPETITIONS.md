# Sales competitions (vendor / brand SPIFFs)

Owner: "vendors want to reward the employees with the highest sales of their products/brands ... a competition
report setup page ... pick a time period ... start tracking."

## Research summary (how the big players do it)
- **SparkPlug** (in ~23% of US dispensaries) and **ENDVR**: three formats (leaderboard contest, per-unit commission,
  team/individual goal); qualifying products picked by brand / category / SKU; standings straight from the POS
  (never self-reported); live leaderboards; participation insight; results paid fast; 2+ week windows work best;
  minimum thresholds are budtenders' #1 complaint (so the minimum is optional and off by default); never change
  terms mid-run (so results are frozen at finalize).
- Xactly / Spiff / Hoopla: rule = dimensions OR-within / AND-across, metric, window, eligible roster, ties share rank.

## Data (verified 2026-12-10)
- Register sales: `orders` (origin=register, status completed) + `order_lines`; seller = `pos_sale_events.employee_id`
  (event_type=sale, 100% of sales carry it, all map to `employees`).
- Vendor / brand / type / category: `inventory_lots` by `order_lines.ccrs_inventory_external_id` (97% of lines).
- Size: `order_lines.unit_grams`. Returns: `customer_returns.order_line_id` (refund + qty netted off the seller).

## Ledger
- **C1** migration 0374 `sales_competitions` (service role only, archive never delete, final_results frozen) +
  `competitions-core.ts` (rules, qualification, standings, phase, validation; 32 self-tests).
- **C2** Reports > **Competitions** tab: list (phase, dates, metric, plain-English rule), setup form (name, dates,
  metric = net sales / units / tickets, leaderboard or goal, optional minimum, sponsor vendor + note, staff-facing
  rules, multi-pick vendors / brands / categories / inventory types / sizes / eligible employees, name-contains,
  exact POS keys, full-price-only, 1st-3rd prizes), detail page with live leaderboard (rank, score, units, net,
  tickets, goal %, prize), Finalize & freeze (writes final_results), cancel / reopen / archive. View = reports.view;
  setup = promotions.manage (owner/admin/manager). Every write audited (`competition.*`).

## C3 research: fair scoring (beyond cannabis)

Owner: "a score that combines total sales and total units ... Sundays we sell 3-4 times ... Tuesdays are our slowest
... some of them have an unfair advantage getting to work the busiest days ... make it fair for everyone."

How enterprise sales-performance platforms handle this:
- **Weighted scorecards, indexed to a target (Ambition, Xactly, Spiff, Salesforce Spiff/ICM).** Each metric is
  turned into "% of target", then weighted (e.g. 80% revenue + 20% deals) into one 0-100+ score. Ambition: "you
  cannot assign point values directly to metrics ... to maintain a 1-100+ system so users intuitively understand
  their performance." **What we built:** the composite score is weighted net sales + units, each indexed so
  100 = the team average for the window. A $10 unit and a $60 unit are comparable that way, and no one has to
  guess targets up front.
- **Normalize by opportunity, not raw totals (retail workforce management: StoreForce, Reflexis, Legion, Zebra).**
  Retail ranks associates on rates: sales per labor hour (SPLH), conversion, average ticket, units per transaction,
  attach / penetration rate. StoreForce warns against "attributing the result entirely to employees. Traffic,
  pricing, promotions ... also influence productivity" and says "an associate's sales results depend partly on
  traffic, shift assignment." **Built:** "per hour worked" (time clock, with a minimum-hours gate so a 2-hour shift
  can't win on a tiny sample) and "per 100 customers rung" (attach-rate style: the share of their own customers
  who bought the product).
- **Traffic / seasonality indexing (day-of-week weighting).** Quota and forecasting tools spread a monthly target by
  a day-of-week index, then judge each day against its own expected volume. **Built:** "busy-day adjusted". Each
  sale is weighted by average-day ÷ that-weekday's average from the store's last 12 weeks. On today's data,
  Sunday averages about $12.6k against a ~$8k average day, so a Sunday unit counts about 0.6 and a slow-day unit
  counts more than 1. The weights are shown on the leaderboard and frozen at finalize.

Which one to choose (guidance for the owner):
- **Per hour worked** is the most common enterprise answer. It also corrects for full-time vs part-time, but it
  rewards working the busy days a little, since busy hours have more customers.
- **Per 100 customers rung** removes both schedule and traffic effects. It measures how often the employee sells the
  product to the people they actually served, which is how SparkPlug-style attach contests are judged.
- **Busy-day adjusted** keeps "total" contests (more is better) while taking the Sunday advantage out.
- Any of these can be combined with the composite score.

- **C3** (no migration: options live in `rules.scoring` jsonb): `normalizeScoring`, `weekdayFactors`,
  `computeStandings` scoring options, `describeScoring`; store `loadScoringInputs` (12-week daily totals,
  `time_punches` work minutes); form "Score by: Composite" + sales weight + "Make it fair across schedules" +
  minimum hours; leaderboard shows the adjusted score next to the real units / net sales, the hours or customer
  column, the busy-day weights, and "No time-clock hours" / "Under N h worked". 49 self-tests.

## C4 - hover help + in-stock menus (no migration)

- Setup form: "?" hover tips (native `title`) on composite weight, fairness, per-hour minimum hours,
  goal and minimum to qualify. The goal is **per employee** (Goal format: everyone who reaches it wins;
  the competition page shows each person's Goal % and "Goal hit ✓"); label renamed "Goal per employee (Goal format only)".
- `loadCompetitionChoices()` now also returns `inStock` (vendor/brand ids, categories, types from
  `inventory_lots` with `on_hand_qty > 0`, same single paged read as before). The form's vendor, sponsor,
  brand, category and type menus show only in-stock items **plus anything the competition already picked**,
  so editing an old competition never drops its rules. Name lookups on list/detail pages still use the full lists.
- Sizes (from sales) and employees are unchanged.

## C5 - visible, editable selections + composite guide (no migration)

- "Which sales count" boxes (vendors, brands, categories, types, sizes, eligible employees) now use
  `PickList.tsx`, a client dual-pane picker (transfer-list pattern): search + checkboxes on top, an
  **Included (n)** chip list below with × to remove and "Clear all", and "Add all n" for a search result
  (e.g. type "pre-roll" then add every match). Brand search also matches the vendor name.
- It posts the same hidden fields (`vendorIds`, `brandIds`, ...), so `saveCompetitionAction` and the stored
  `rules` are unchanged. Picks that are no longer listed (sold out) still show and can be removed.
- Editing a live competition (Edit on its page) shows what's included; saving recalculates the board
  from the start date (live boards are computed on read; finalized ones stay frozen).
- Composite weight: an in-form "How this number works" disclosure, backed by 3 self-tests locking the
  worked example below (floor 49 -> 52).

### Composite weight, worked example

Grade = person / team average × 100. Score = grade_sales × w% + grade_units × (100 − w)%.
Team: Ana $3,000/60u, Ben $1,500/150u, Cara $2,250/105u, Dan $1,250/45u (avg $2,000 / 90u).

| w (sales %) | Ana (150/67) | Ben (75/167) | Cara (113/117) | Dan (63/50) | Winner |
|---|---|---|---|---|---|
| 100 | 150 | 75 | 113 | 63 | Ana (pure dollars) |
| 70 | 125 | 103 | 114 | 59 | Ana |
| 50 | 108 | 121 | 115 | 56 | Ben |
| 30 | 92 | 139 | 115 | 54 | Ben |
| 0 | 67 | 167 | 117 | 50 | Ben (pure units) |
