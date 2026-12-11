# Non-cannabis, merch and ATM revenue in reports and taxes

## Owner request (verbatim)
> I need your help connecting the non cannabis sales and the merch sales to all of the various reports and dashboards and places that would use this data in the system. I also need the atm revenue to be shown in the reports and to be included in the sales tax calculation. it is an additional b&o tax on other revenue less than 50k per year or something like that. maybe just give me a way to enter the rate I use somewhere appropriate in the back office. in accounting, or admin or settings or wherever is the most enterprise grade professional place to add it so the system has that info to use. we have non cannabis sales, merch sales, and atm fee revenue, but they do not show up in the reports nor do they show up in the taxes owed to the state from those sales/ fees. please recon the code to figure out why it is not working properly and then work on fixing it all so it properly and accurately tracking the non cannabis and merch sales and at fees where needed.

## Root causes (verified in code)
1. **Non-cannabis / in-store merch reported as cannabis.** Every report gets a sold line's category from `loadLatestMenuFacts` (`src/lib/menu/latest-menu-facts.ts`), which read `menu_items` only. Other Inventory lines are keyed `nc-<uuid>` and keypad lines `pos-custom-<merch|accessories>`; neither is ever in `menu_items`, so the category was `""` and `isCannabisCategory("")` returns **true**. Those sales were counted as cannabis: backed out at the cannabis rate, given a 37% excise that was never charged, and listed as "Uncategorized". This hit the tax, sales, COGS, Sage export, Sage 50, disposition and benchmark reports. (CCRS Sale.csv and the LIQ-1295 already skipped them or fell back correctly.)
2. **ATM B&O never calculated.** `src/lib/accounting/bo-tax-core.ts` already had the B&O math and the filed rates (Retailing 0.004710, Service and Other 0.015000), but nothing used it. No rates were stored anywhere, and the tax report never read `atm_settlements`.
3. **COGS for Other Inventory was $0.** Those lines have no `inventory_lots` row.

## Fixes
- `src/lib/noncannabis/report-facts-core.ts` (pure, self-tested) plus the shared loader now answer `nc-` and `pos-custom-` keys from `noncannabis_products`, so **every** consumer sees them as `accessories` / `merch` (non-cannabis, sales tax only). The WA tax report also falls back to the `order_lines.category` snapshot.
- Migration **0381** adds `bo_retailing_rate_millionths` and `bo_service_rate_millionths` to `tax_settings`. You enter them on **Settings → Tax → B&O tax rates**, typed exactly as DOR prints them. Each change is audited.
- **Reports → Tax** has a new B&O section: a Retailing line (in-store pre-tax sales) and a Service and Other Activities line (ATM surcharge only, read for the date range). It shows the B&O owed and "Sales + excise + B&O" owed to the state, and has a CSV/XLSX export (`view=bo`). The export refuses to build if any read was incomplete.
- **Online merch** (greenwaymerch.com, Greenway Merchandising LLC) appears on Reports → Tax as its own block. It is **not** added to the store totals, because that LLC files its own DOR return.
- COGS costs Other Inventory lines from the catalog's unit cost, using the same source as the sale journal.

## Open questions for the owner
- The B&O Service rate label on the filed return is "Less Than $1,000,000 in the Prior Year". The request mentioned "less than 50k". The rate is editable, so enter whatever your return shows. We did not build a small-business credit calculation.
- Should the Retailing B&O base include anything beyond in-store taxable sales? Today it uses the pre-tax in-store base, cannabis and non-cannabis.
