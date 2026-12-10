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
