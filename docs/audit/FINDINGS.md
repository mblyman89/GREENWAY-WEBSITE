# Audit Findings Log

> Conventions: see `README.md`. IDs are permanent (`GW-###`). Newest findings appended at
> the bottom of their severity section. Every finding carries: where (file:line at the
> commit noted), what, why it matters, recommendation, and status.

**Log opened:** 2026-07-20 · main @ `a61aa816`

---

## 🔴 Critical

### GW-010 — Compliance exports compute tax on the tax-INCLUSIVE stored price, overstating CCRS/Sage tax figures ~46% on cannabis lines
- **Where:** `src/lib/compliance/ccrs-sales.ts:337–364` (Sale.csv builder:
  `baseCents = soldUnit * qty` with `soldUnit = l.price_minor_units`, then
  `applyBps(baseCents, …)` for SalesTax and excise "OtherTax"),
  `src/lib/accounting/sage50.ts:254–263` and
  `src/lib/accounting/sage-exports.ts:346–360` (same pattern),
  `src/lib/inventory/disposition.ts:575–618` (return-correction snapshots, same
  pattern), `src/lib/reports/wa-tax.ts:359–372` (calls `normalizeTaxableBase`
  but see below), `src/lib/reports/tax.ts:60` (`taxBaseMode: "pre_tax"` default)
  and `:31` (doc comment calling `pre_tax` "today's behavior"), versus
  `supabase/migrations/0007_slice7_orders.sql:138` ("Authoritative
  engine-discounted unit price **(tax-inclusive)**"). All at `41d908b3`.
- **What:** The stored line price (`order_lines.price_minor_units`) is the
  tax-INCLUSIVE out-the-door card price — that is the system's documented,
  verified pricing model (`src/lib/orders/order-pricing-core.ts:11,37,39`). But
  the compliance and accounting consumers treat it as a PRE-tax base and apply
  the tax rates directly on top of it. Worked example, one cannabis line sold
  at $10.00: the register actually collects total $10.00 = base $6.84 + tax
  $3.16 (excise ≈ $2.53, sales tax ≈ $0.63). The Sale.csv row for that same
  line reports SalesTax `applyBps(1000, 930)` = $0.93 and OtherTax
  `applyBps(1000, 3700)` = $3.70 — tax computed on $10.00 instead of $6.84,
  overstated by the full 46.3% wedge (9.3% on non-cannabis lines). Three
  compounding problems: (a) only `wa-tax.ts` even calls the corrective
  `normalizeTaxableBase`; the CCRS, Sage, and disposition builders never do, so
  flipping `tax_settings.tax_base_mode` to `'tax_inclusive'` in the DB fixes
  ONE of five consumers; (b) the default mode is `'pre_tax'` and the `auto`
  detector (`tax.ts:137–159`) inspects order HEADERS, which always fit
  `total = subtotal + tax` exactly (the header subtotal is already backed out),
  so auto-detection answers "pre-tax" even though the LINE prices are
  inclusive — the heuristic tests the wrong field's semantics; (c) Sale.csv
  `UnitPrice` is printed from the tax-inclusive regular price
  (`ccrs-sales.ts:344`), while the owner's own guide says UnitPrice is the
  price of one unit "**before** discount/tax"
  (`docs/CCRS_SELF_REPORTING_GUIDE.md:78`).
- **Why it matters:** Every weekly CCRS Sale.csv upload would tell the LCB the
  store collected ~46% more excise and sales tax than it actually did, and the
  monthly LIQ-1295 (whose Box 1 correctly uses the backed-out pre-tax
  subtotal, `src/lib/compliance/excise-return.ts:119–131`) would then claim a
  much SMALLER excise figure than the Sale.csv rows imply for the same month —
  an internally inconsistent story handed to the regulator, plus Sage books
  carrying wrong tax-liability lines, plus return corrections snapshotting the
  same wrong numbers forever. The medical path is NOT affected
  (`src/lib/medical/medical-sale-core.ts:196–204` backs out with the category
  divisor, correctly), which proves the right pattern already exists in the
  codebase.
- **Recommendation:** One focused slice: derive the pre-tax line base in every
  compliance/accounting consumer the same way the medical engine does
  (inclusive price ÷ category divisor — cannabis 1.463, non-cannabis 1.093),
  or equivalently route them all through `normalizeTaxableBase` with the mode
  resolved from line semantics rather than header fit. Also print Sale.csv
  UnitPrice as the pre-tax regular unit, fix the misleading `tax.ts:31` doc
  comment and the `DEFAULT_TAX_SETTINGS` default, and add pure self-tests
  asserting that Σ(Sale.csv line taxes) reconciles with the order header's
  `estimated_tax_minor_units` within rounding. No DB migration required.
- **Status:** FIXED (PR #631) — shared pre-tax back-out in
  `src/lib/reports/tax-base-core.ts` (exemption-aware still-due rate, proven
  identical to the cart's category divisors by embedded self-test); routed
  through it: `ccrs-sales.ts` (incl. pre-tax UnitPrice + pre-tax Discount),
  `sage50.ts`, `sage-exports.ts`, `disposition.ts`, `wa-tax.ts` (header-fit
  auto-detection no longer consulted). `DEFAULT_TAX_SETTINGS.taxBaseMode` now
  `tax_inclusive`; doc comment fixed; golden Sale fixture regenerated with
  hand-verified pre-tax figures. Verified by TEST-PLAN T-135/T-136.

---

### GW-036 — Infused prerolls/blunts/flower counted against the 28 g FLOWER limit instead of the 7 g CONCENTRATE limit
- **Where:** `src/lib/compliance/sales-limits-core.ts` (`categoryToBucket`):
  the four infused website categories (`infused-flower`, `infused-preroll`,
  `infused-blunt`, `infused-preroll-pack`) all returned `"usable"` — the
  1 oz (28 g) flower bucket. Found by the owner while testing the register.
- **What:** Infused products are "cannabis mix infused" under
  WAC 314-55-010(8) — flower combined with concentrate for inhalation. The
  applicable single-transaction cap is the 7 g concentrate limit of
  WAC 314-55-095(1)(d)(i)(C) (21 g medical), not the 28 g useable-cannabis
  limit. With the wrong bucket, the register would happily complete a
  recreational sale of, say, 20 one-gram infused prerolls (20 g "flower",
  under 28 g) — nearly 3× the lawful concentrate maximum.
- **Why it matters:** Selling over the statutory limit is an LCB violation
  with license consequences. This is the exact class of error the limit
  engine exists to prevent, and it silently under-enforced on a whole
  product family the store carries.
- **Fix shipped in the same slice:** the four infused categories now map to
  the CONCENTRATE bucket (whole unit weight counts — conservative, since
  labels don't state the flower/concentrate split and under-counting
  concentrate is the enforcement risk). Every other category mapping was
  re-audited against the WAC text scraped from apps.leg.wa.gov: flower
  family → usable ✓, carts/dabs/RSO → concentrate ✓, solid edibles →
  16 oz ✓, liquids/tinctures/topicals → 72 oz ✓, accessories/merch/
  paraphernalia → not limited ✓. Staff-facing copy updated everywhere the
  buckets are explained (admin sales-limits page, register meter label, AI
  budtender knowledge base).
- **Status:** FIXED (PR #644) — verified by TEST-PLAN T-055 (new) and
  T-047; pinned by 18 new self-tests + vitest mirrors.

<!-- AUDIT-2026-12:START CRITICAL, generated: edit bible/findings.json -->

### GW-037 — The two ways of working out cost of goods had no screen to compare them
- **Where:** `src/lib/accounting/s-corporation-year-core.ts`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Built in PR #2041.
- **Why it matters:** The owner keeps his grandfather's method for the return (OD-28) and must be able to see the other.
- **Recommendation:** Prove its numbers after 1/1/2027.
- **Status:** FIXED (PR #2041); numbers to be proven after opening inventory

### GW-038 — There is no opening inventory in the books
- **Where:** `src/lib/accounting/migration-stock-core.ts`; `docs/accounting-bible`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Stock that was on the shelf on 11/1 was loaded for selling, but its cost was never entered in the ledger. As it sells, cost of goods is charged against an inventory balance that never held it.
- **Why it matters:** Inventory in the books is far below the shelf, and could go negative. The opening number is also the starting point for the 280E cost of goods calculation.
- **Recommendation:** Owner decision 12/25: there is no year-end count. The full scan of every item on October 1, carried forward by the system, is the basis; a full count follows in January or February. On 12/31 after the last sale, press Approve on Books, Leaving Cultivera and Sage, Opening inventory. It saves the shelf at cost, by product group. Post it only after GW-134 is done. Then prove tie-out 10: shelf at cost equals the inventory accounts, per product group. When the later count is finished, book the difference and keep the signed count sheets (26 U.S.C. 471(b), opened 12/25).
- **Status:** OPEN

### GW-039 — No bank or card account has been reconciled
- **Where:** `supabase/migrations/0189_bank_matching.sql:556` · `v_cutover`; `src/lib/accounting/bank-match-core.ts:398` · `LINE_IN_THE_SAND`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** Every feed line since 11/1 is unmatched, no rules exist, no opening balance is entered and no reconciliation has been started.
- **Why it matters:** Until the bank agrees to the books, nothing else in the books is proven.
- **Recommendation:** Fix the doors in order: GW-080, GW-096, GW-097, GW-098, GW-099, then GW-113. Then the owner enters opening balances and reconciles month by month, 12/31/2026 first.
- **Status:** PARTLY FIXED; the screen, the database and the Books Health check work. It closes when the 12/31/2026 statements are signed off

### GW-040 — The November LIQ-1295 is not marked as filed
- **Where:** `src/lib/compliance/excise-return.ts`. Fix card: `bible/22-taxes.md`.
- **What:** The owner mailed it by certified mail on 12/21/2026.
- **Why it matters:** The record here still looks open.
- **Recommendation:** Nothing in code.
- **Status:** OPEN (owner)

### GW-041 — 2026 federal payroll deposits were made late and in batches
- **Where:** `src/lib/accounting/ledger-census-data.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Deposits run through Sage were sent several paydays at a time.
- **Why it matters:** The IRS charges 2% to 10% for late deposits.
- **Recommendation:** Nothing to fix here for 2026. From 1/1/2027 the due date shows on each pay run and on the calendar. Test that the reminder arrives.
- **Status:** OPEN

### GW-063 — Last year's profit was not carried to retained earnings
- **Where:** `src/lib/accounting`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** Fixed in PR #2041.
- **Why it matters:** The 2027 balance sheet would have been out by the whole 2026 profit.
- **Recommendation:** Prove on 1/1/2027 with live numbers.
- **Status:** FIXED (PR #2041)

### GW-064 — A one-month income statement printed the year to date
- **Where:** `src/lib/accounting`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** Fixed in PR #2041.
- **Why it matters:** The number was wrong for any single month.
- **Recommendation:** None.
- **Status:** FIXED (PR #2041)

### GW-065 — There was no printable pay statement
- **Where:** `src/lib/accounting/reports/report-catalog.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Built in PR #2041.
- **Why it matters:** WAC 296-126-040 requires one each payday.
- **Recommendation:** Compare one with a Sage stub in January.
- **Status:** FIXED (PR #2041)

### GW-066 — Supabase runs new database files by itself when code is merged
- **Where:** `supabase/migrations`. Fix card: `bible/16-database.md`.
- **What:** The Supabase project has 'Deploy to production' turned on for the main branch. A migration file that reaches main can run on the live database without the owner pressing anything.
- **Why it matters:** The owner's rule is that only he runs migrations. A file merged for later review could change live tables at once.
- **Recommendation:** Owner turns the switch off. Until then, do not merge any pull request with a migration unless the owner has already run it. #2042 waits for this.
- **Status:** FIXED (owner turned the switch off 12/25; the check on #2054 reads "skipped")

### GW-067 — Sales tax goes to 9.4% on 1/1/2027 and the rate is written into the code as 9.3%
- **Where:** `src/lib/orders/order-pricing-core.ts`; `src/lib/accounting/sale-journal-core.ts`; `src/lib/pos/receipt-tax-core.ts`; `src/lib/reports/tax-base-core.ts`; `src/lib/reports/tax.ts:278` · `getTaxSettings`; `src/lib/checkout/estimator-core.ts`; `src/lib/medical/medical-sale-core.ts`; `src/lib/leafly/order-cart-core.ts`; `src/lib/inventory/price-correction-core.ts`; `src/lib/accounting/refund-journal-core.ts`. Fix card: `bible/22-taxes.md`.
- **What:** Kitsap County adds 0.1% on 1/1/2027, so the combined Port Orchard rate becomes 9.4%. The register, receipts, ledger, refunds, estimator, Leafly and medical code all use the constant 930 (650 + 280). The tax reports instead read the `tax_settings` row. Changing the setting alone would make the reports use 9.4% while the register and the books still use 9.3%. Neither side knows which rate applied on which date.
- **Why it matters:** From the first sale of 2027 every receipt would show the wrong sales tax, the sales tax liability would be short, and the DOR return would not match the ledger. The amount is small (about 0.1% of pre-tax sales, roughly $170 a month at current volume) but it is wrong on every receipt.
- **Recommendation:** Add ONE dated rate schedule (rate, effective date, source) in a pure core. Reuse the pattern of `TAX_RATE_REGISTRY` and `rateForPeriod` in tax-rate-verification-core.ts; do not invent a second one. Pick the rate by the sale's Pacific completion date. A refund uses the ORIGINAL sale's date. An offline sale uses the time it was rung up, not the time it synced. Make every consumer above ask that function. Remove 930, 280, 1.463, 1.093, 14630 and 10930 as literals outside it. The iPad bundle must carry both rates and their dates, because a register can be open and offline across midnight. Make `tax_settings` read the same schedule, or show a warning when the row disagrees with it. Ship before 1/1/2027. If it cannot ship in time, the owner must not change the setting alone.
- **Status:** FIXED (PR #2044, 85714ed)

### GW-068 — 895 cannabis sale lines ($17,292.86) were sold but never reported to the state
- **Where:** `src/lib/compliance/ccrs-batch.ts:531` · `readRestockItems`; `src/lib/compliance/ccrs-lot-product-core.ts:28` · `LOT_PRODUCT_NOT_IN_MENU_REASON`; `src/lib/compliance/ccrs-ledger-core.ts`; `src/app/api/pos/menu/route.ts:591` · `LOTS WITH NO MENU PRODUCT`; `src/lib/pos/register-fix-later-core.ts`; `src/app/admin/inventory/fix-later/page.tsx`; `src/lib/compliance/ccrs-held-back-fix-core.ts`. Fix card: `bible/24-ccrs-audit.md`.
- **What:** The register sells any stocked lot, even when it was never approved in Product Onboarding (the owner's rule: 'Everything must sell'). CCRS files only carry products that are on the published menu. So the lot is withheld, and every sale of it is withheld with it. The upload succeeds and the week is marked submitted. Held sales are only sent if that same week is rebuilt after the product is approved.
- **Why it matters:** The state's sales total is lower than the register's total and lower than the LIQ-1295, every week, and the gap is growing. Deliveries are held for the same reason.
- **Recommendation:** FIRST, no code: approve the unlisted lots in Product Onboarding, then rebuild the current week and every earlier week with held rows. Then build the CCRS Product, Inventory and Sale rows from the lot's own received facts when there is no menu card. The manifest already gives name, category and weight. Read the CCRS bible before touching this. Rebuild must resend late held sales automatically, the way held transfers already catch up. At the register keep selling (owner rule). In the back office, show 'sold but not reportable' with dollars on the dashboard the same day.
- **Status:** FIXED (PR #2048, merged in #2054)

### GW-070 — Federal unemployment tax (FUTA) is calculated about nine times too high
- **Where:** `src/lib/payroll/payroll-withholding-core.ts:1343` · `computeFutaForPeriod`; `src/lib/payroll/payroll-withholding-core.ts:941` · `FUTA_MAX_CREDIT_MILLI_PCT`; `src/lib/payroll/payroll-tax-authorities.ts:457` · `IRC_3302_FUTA_CREDIT`; `src/lib/payroll/payroll-withholding-guidance-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The code gives a credit equal to the state rate actually paid (0.40%). The law gives the credit as if the employer paid the highest state rate or 5.4%, whichever is lower. With state tax paid on time the credit is 5.4% and the net tax is 0.6%.
- **Why it matters:** Each employee would show $392.00 a year instead of $42.00. For nine people that is $3,528.00 instead of $378.00, booked as an expense and deposited. It would not match Sage or Form 940.
- **Recommendation:** Set the credit to 5.4% when state tax is paid on time and there is no credit reduction. Keep the late-payment (90%) and credit-reduction branches. The state rate must still be known for SUTA, but must not change FUTA. Correct the wrong self-test, the guidance text and the comment. Form 940 code already uses 0.6%; make the two tie. Ship before the first payday, 1/8/2027.
- **Status:** FIXED (PR #2045)

### GW-071 — Sick leave is never earned automatically, and approved sick leave is never paid
- **Where:** `src/lib/payroll/sick-leave-core.ts:383` · `accrueForPeriod`; `src/lib/payroll/sick-leave-store.ts:487` · `decideRequest`; `src/lib/payroll/pay-run-store.ts`; `src/lib/payroll/pay-run-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** `accrueForPeriod` is written and tested but nothing calls it, so no accrual rows are ever saved. Approving a request writes the time used to the sick leave ledger, but the pay run never reads it, so the hours are not on the paycheck.
- **Why it matters:** WAC 296-128-620(1) (opened 12/25) requires at least one hour for every 40 worked, a statement of the balance each month, and payment at the normal rate. A denied or unpaid claim is an L&I complaint.
- **Recommendation:** When a pay run is finalized, write one accrual row per employee from that period's worked hours. Key it by run and employee so it can run twice safely. Add approved, unpaid sick time to the pay run as its own earning line, and mark the request paid with the run id. Undo both if the run is voided. Load opening balances from Sage before the first run. Print the balance on the pay statement. Built 12/25: a payday owes every approved day not yet paid, from the first pay period this system pays (12/21/2026). Days are stamped with the pay period before the books are touched, so a retry never pays twice. Accrual rows have one id per person per period.
- **Status:** FIXED (PR #2046, 42544a6)

### GW-072 — Any staff login can change or delete sales, inventory and other records directly in the database
- **Where:** `supabase/migrations/0001_slice1_foundation.sql:133` · `is_staff`; `orders_staff_all` (database); `supabase/migrations/0007_slice7_orders.sql:173` · `orders_staff_all`. Fix card: `bible/16-database.md`.
- **What:** 122 tables have a policy that lets any active staff profile read, add, change and delete rows (`for all using (is_staff())`). `is_staff()` is true for every active profile, including readonly. The app's own screens check permissions, but the public database key is in the browser, so a signed-in person can skip the screens.
- **Why it matters:** A cashier's login could delete an order, change its total, or edit an inventory count, with no permission check and usually no audit row. An auditor would call this a missing control over the sales records themselves.
- **Recommendation:** One migration, written as a loop over pg_policies: for each `for all ... is_staff()` policy, drop it and create `for select using (is_staff())` with the same name plus `_read`. Revoke insert, update, delete, truncate on all public tables from anon and authenticated. Grant back only the three tables above, plus loyalty_signups insert for anon if it is still used. Leave service_role as is, except for the truncate change in GW-089. Before writing it, re-run the user-write scan: `node scripts/audit-bible/scan.cjs` and look for a session client followed by insert, update, upsert or delete. Add a selftest that fails when a new migration creates a `for all using (is_staff())` policy.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-073 — An admin can make himself owner
- **Where:** `staff_admin_write` (database); `supabase/migrations/0001_slice1_foundation.sql:175` · `staff_admin_write`. Fix card: `bible/16-database.md`.
- **What:** The policy on staff_profiles lets an admin change any row, including the `role` on his own.
- **Why it matters:** It defeats the rule that financials are owner-only. Every ledger guard trusts that role.
- **Recommendation:** Replace the policy: SELECT only for sessions; role changes go through the server action, which already checks who is asking. Add a trigger: a role may only be changed to or from 'owner' by an owner or by the service role. Same treatment for any table that grants authority (ACH approvers, cash custodians).
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-074 — Refunds have never reached the ledger
- **Where:** `src/lib/accounting/refund-posting-service.ts:356` · `draftRefundsForDay`; `src/app/admin/books/drafts/actions.ts:28` · `draftRefundsForDay`; `src/lib/accounting/refund-journal-core.ts`; `src/lib/accounting/refund-cogs-core.ts`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** The code that turns a day's refunds into an entry is written and tested, but the only thing that calls it is a button on the Drafts page. It has never been pressed. No scheduled job and no sale step does it.
- **Why it matters:** Revenue, excise and sales tax are overstated by every refund, and till cash in the books is higher than the real cash.
- **Recommendation:** Today, no code: press the button for each refund day. The list of days is in s3_returns; the page shows them. Then post refunds at the moment they happen, the way postSaleForOrder does for sales, using the same day function so there is one path. Cost side: a restocked item goes back to inventory at its original cost; a destroyed item does not (see GW-078). Add a daily catch-up and a Books Health line: 'refunds without an entry'.
- **Status:** FIXED (PR #2052, merged in #2054); drafts are made the next morning, the owner approves them

### GW-075 — Seven sales that customers paid for never completed
- **Where:** `src/lib/orders/completion-gate.ts:61` · `expiredBlockRefusal`; `src/lib/orders/completion-gate.ts:113` · `runCompletionGate`; `src/lib/inventory/expired-stock-store.ts:54` · `readExpiredActiveLots`; `src/app/api/pos/menu/route.ts`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** The register lets the clerk sell the item and takes the money. When the sale reaches the server, the completion check refuses an expired edible and parks the sale. The money is in the drawer but there is no completed order, no ledger entry, no CCRS row and no stock reduction.
- **Why it matters:** Cash without a sale, unreported excise and sales tax, and a state report that is short. The check protects the state's rule against expired edibles, but it runs too late to protect anything.
- **Recommendation:** First run docs/sql false-expiry fix (dry run, then real), then finish the seven from Sync Exceptions. Refuse BEFORE payment: the register menu already carries expired lots. Block an expired edible at scan with a manager message, online and offline. After payment never refuse. Complete the sale, record the violation, and alert the owner, because the product already left the store. This matches 'Everything must sell. No exceptions. We will fix it all later.' Same for loyalty checks: complete the sale and record the points problem.
- **Status:** FIXED (PR #2052, merged in #2054)

### GW-079 — The vault in the books only grows: ATM loads and bank deposits never take cash out of it
- **Where:** `src/lib/accounting/cash-moves-service.ts:51` · `draftAtmLoad`; `src/lib/accounting/seal-bag-posting-service.ts:57` · `postSealForBag`; `src/lib/accounting/deposit-clearing-service.ts:172` · `undepositedBalanceMinor`; `src/lib/accounting/bank-deposit-door-service.ts`. Fix card: `bible/18-drawers-and-cash.md`.
- **What:** Closing a drawer moves cash from the till to the vault. The three steps that take it out again (seal a deposit bag, load the ATM, clear the deposit at the bank) all have code, and none has run once.
- **Why it matters:** The balance sheet says the store holds over a quarter of a million dollars in the vault that is not there. For a cash business under audit this is the first number an examiner would ask about.
- **Recommendation:** Fix the deposit door (GW-080) first. Old bags: ba5b_seal_and_bank_old_bags.sql ran 12/25 and matched what it promised. Old loads: ba5c_draft_atm_loads.sql ran 12/26 (UTC): 96 pairs, $253,220.00, two more than on 12/24 because the machine was filled since. They wait on the Drafts page. New loads: draft one pair per load after each ATM sync, through draftAtmLoad. Do not post for the owner. Deposit bags: sealing should be part of the closing screen, not a separate task nobody does. Add to Books Health: vault balance against the last safe count, and ATM cash against the machine's own balance. Owner, 12/25: somebody recounted the older waiting bags, but nobody knows who. The recounter is left blank. Do not enter a name. Owner, corrected later on 12/25: bag DG62640576 is probably still at home with nothing taken out. He will check. An earlier note here said it was opened and used; do not rely on that. If it is whole: recount it, then seal it on the Deposit bags screen. If cash is missing: record the amount and what for, then seal what is left. Do not force a match either way. New practice from 12/25: take the twenties for the ATM first, then bag the rest and keep the bag whole. For some weeks deposits will not match bags one to one. Build: a 'cash taken from the safe' step (amount, purpose, who, witness, receipt) that offers ATM, business expense with a receipt, moved to another deposit, or owner draw. Each books its own entry, so an opened bag still explains itself.
- **Status:** PARTLY FIXED (PR #2049, merged in #2054); 16 old bags sealed 12/25; 96 old ATM loads drafted 12/26 UTC; 9 bags wait

### GW-080 — The bank deposit clearing screen can never work
- **Where:** `src/lib/accounting/deposit-clearing-service.ts:172` · `undepositedBalanceMinor`; `src/lib/accounting/deposit-clearing-service.ts:93` · `UNDEPOSITED_ACCOUNT`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** It filters gl_journal_lines on a column called `account_code`. That column does not exist; the line stores `account_id`. The read fails, the function returns null, and the screen refuses. The read is not paged past 1,000 rows either.
- **Why it matters:** No bank deposit can be matched to the cash it came from.
- **Recommendation:** Add `gl_accounts!inner(code)` to the select and filter with `.eq('gl_accounts.code', UNDEPOSITED_ACCOUNT)`. bank-match-service.ts and refund-posting-service.ts already do it this way. Also filter on the store's entity, and decide how a reversed clearing is treated (today only `posted` is read). Read in pages with the project's existing paging helper. Then run scripts/audit-bible/columns.cjs, which exists to find this kind of mistake.
- **Status:** FIXED (PR #2049, merged in #2054)

### GW-081 — A salaried person is paid $0.00 with no warning
- **Where:** `src/lib/payroll/timesheet-core.ts:175` · `SALARY_WITH_PUNCHES`; `src/lib/payroll/timesheet-core.ts:453` · `computePeriodHours`; `src/lib/payroll/pay-run-store.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The timesheet engine returns $0 gross for an exempt, salaried employee and says the salary is calculated elsewhere. Nothing calculates it. The pay run takes the $0 as the gross pay.
- **Why it matters:** An S-corporation officer who works must receive reasonable wages. A silent $0 paycheck is the worst outcome: it looks finished.
- **Recommendation:** Add the salary per period to the pay record and use it as gross. Until then refuse the run with a plain message naming the person.
- **Status:** FIXED (PR #2045)

### GW-082 — The payroll entry will be refused, because managers have no saved time split and there is no screen to enter one
- **Where:** `src/lib/accounting/payroll-posting-service.ts:152` · `readAllocations`; `src/lib/accounting/payroll-posting-core.ts:237` · `PayrollPostingRefusal`; `gl_payroll_allocations` (database). Fix card: `bible/21-payroll-audit.md`.
- **What:** An employee whose cost-of-goods share is not 0% or 100% needs a documented split in `gl_payroll_allocations`. The table is empty and no screen writes to it. The refusal itself is right: an undocumented split would not survive a 280E audit.
- **Why it matters:** The first payroll on 1/8 can be paid but not booked.
- **Recommendation:** Build one screen: employee, role, percent, start date, document, how it was measured. Reuse the attachment feature from PR #2042 for the study. Show the missing splits on the payroll checklist before the run, not after it.
- **Status:** FIXED (PR #2045)

### GW-088 — A posted ledger line can be moved to another entry
- **Where:** `supabase/migrations/0209_factory_reset.sql:138` · `gl_guard_posted_lines`. Fix card: `bible/16-database.md`.
- **What:** The guard on ledger lines looks only at the NEW journal number when a line is changed. If a posted line is moved to a draft entry, the new number is a draft, so the guard lets it go. The posted entry is then short a line.
- **Why it matters:** The one promise of the ledger is that posted entries never change. This breaks it. It needs the server key or a bug to happen, not a staff login.
- **Recommendation:** In gl_guard_posted_lines, on UPDATE and DELETE check OLD.journal_id as well as NEW.journal_id. Refuse if either is posted, reversed or in a closed period.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-096 — Bills paid for the landholding company cannot be recorded at all
- **Where:** `src/lib/accounting/bank-expense-core.ts:182` · `ACCOUNT_BOOKS_MISMATCH`; `src/lib/accounting/expense-classification-core.ts:329` · `SEED_EXPENSE_RULES`; `src/lib/accounting/posting-service.ts:444` · `submitIntercompanyPair`; `src/lib/accounting/intercompany-service.ts`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The rules correctly say that power, internet, garbage, water, repairs and county tax belong to the landholding company. The bank line is on the store's account. The screen refuses any line whose company is not the account's company, so the bill cannot be entered by any path.
- **Why it matters:** These costs are deductible for the landholding company and trapped by 280E if they land in the store. That is the owner's stated reason for the arrangement. Today they are in neither set of books.
- **Recommendation:** When the rule's company differs from the account's company, call submitIntercompanyPair instead of refusing. Store: debit 36000, credit 10200. Landholding: debit the expense, credit 36000. Both halves are approved together (GW-114). Add a seed rule for Astound to landholding internet. Add a yearly settle-up step: the landholding company repays the store, or rent is set off. Without it 36000 only grows, and an unpaid balance can be read as the store paying the owner's other company. Ask the CPA which. Keep the bills in the landholding company's name where possible. Owner's record of the arrangement should be one written page (lease or expense agreement).
- **Status:** FIXED (PR #2051, merged in #2054); the yearly settle-up is a question for the CPA

### GW-109 — After an entry is reversed, the correct version cannot be posted
- **Where:** `supabase/migrations/0174_gl_posting_service.sql:19` · `idempotency`; `gl_reverse_journal` (database); `gl_submit_journal` (database). Fix card: `bible/23-ledger-and-reports.md`.
- **What:** Each automatic entry has a key that stops it from posting twice. Reversing an entry leaves its key in use. If the corrected version has the same amounts, the system answers 'already recorded' and returns the reversed entry. If the amounts are different, it refuses with GL_POST_CONFLICT and tells you to reverse the original, which you already did.
- **Why it matters:** The normal way to fix a mistake, reverse and post again, leaves the sale or bill out of the books, silently when the amounts are the same.
- **Recommendation:** In gl_submit_journal, when the found journal is reversed, allow a new one with the key plus `#r2`, `#r3` and so on, and link it to the reversed one. Do not clear the key from the reversed entry. Every service that looks up an entry by source_ref must take the one that is not reversed. Check: alreadyExplained, sale posting, refund posting, purchase bills, payroll. Report 'reversed and not replaced' on Books Health.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-123 — Any staff login can delete lab certificates and state records, and can read the Sage payroll uploads
- **Where:** `coa_bucket_staff_write` (database); `intake_docs_staff_write` (database); `pos_raw_staff_write` (database); `sage_imports_staff_write` (database); `medforms_bucket_staff_write` (database). Fix card: `bible/16-database.md`.
- **What:** File storage has its own rules, separate from the tables. Seven private or public folders let every active staff login, including read-only, add, change and delete files: lab certificates (coa), delivery paperwork (intake-docs), old register data (pos-raw), Sage uploads (sage-imports), medical forms, media and announcer sounds. The Sage folder should be owner only.
- **Why it matters:** Lab certificates and delivery paperwork are records the state can ask for, for five years. One bad or stolen login could erase them. The Sage folder holds the owner's own accounting files, which staff must not see.
- **Recommendation:** In one migration, drop the staff write rule on every folder. The server key does the writing. Change `sage-imports` reads to `is_owner()`. Keep staff read on coa and intake-docs only if a screen reads them with the person's own login. Otherwise drop it too. Ship it with GW-072; it is the same mistake in a second place.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-134 — Posting the opening balances on top of the November and December entries would count them twice
- **Where:** `src/lib/accounting/cutover-inventory-core.ts:731` · `openingPostBlockers`; `src/lib/accounting/opening-balance-service.ts:147` · `readOpeningBlockers`; `supabase/migrations/0186_cutover_config.sql:175` · `gl_opening_balance_date`; `supabase/migrations/0403_year_end_step.sql:130` · `gl_year_end_step`; `docs/accounting-bible/15-master-plan.md`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** The plan is: November and December are practice, and at year end the practice entries are cleared and the opening date is moved from 10/31/2026 to 12/31/2026. That step (bible 15, I-01) was never built. The Post button did not check for it, and the opening inventory panel judged the shelf against 10/31.
- **Why it matters:** The 12/31 balances already contain every November and December purchase, sale and payment. With both in the books, inventory, cash, equity and cost of goods would be wrong from the first day of 2027, and the entry would carry the wrong date.
- **Recommendation:** Done: posting is refused while the date is wrong, while any earlier entry remains, or while the shelf was read on another day. The reasons are shown beside the button. The panel now judges the shelf against 12/31/2026. Done: the year-end step (0403) is on the Conversion page. It shows what it will clear and keep, and every reason it may not run. The database refuses it before 1/1/2027, for anyone but the owner, and while any 2026 month is closed. Done: in one transaction it copies each practice entry with its lines to an archive that nobody can change, clears them, moves the opening date to 12/31/2026 and locks 2026. A second press does nothing. Done: after it, no entry dated before 2027 can be added except the opening entry. The lists of missing bills, sales, refunds and ATM loads start at the first day of the books. A 2026 sale returned, tab settled or bill paid in 2027 still finds how it was booked, from the archive. Owner: press it once, on or after 1/1/2027, before posting the opening balances.
- **Status:** FIXED: the year-end step is built. The owner presses it on or after 1/1/2027

### GW-136 — Payroll could be posted for hours nobody approved, and hours could change after they were paid
- **Where:** `src/lib/payroll/hours-edit-store.ts:12` · `openHoursForEdit`; `src/lib/payroll/pay-run-checks-core.ts:102` · `tooEarlyToApprove`; `src/lib/payroll/pay-run-checks-core.ts:117` · `planHoursEdit`; `src/lib/accounting/payroll-posting-core.ts:223` · `PAYROLL_HOURS_NOT_APPROVED`; `src/lib/staffing/store.ts:821` · `updatePunchTimes`; `src/lib/staffing/store.ts:858` · `createManualPunch`; `src/app/admin/staffing/actions.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Posting never asked whether the pay period was approved. A pay period could be approved before it was over. A manager could change a punch in an approved or already paid period and nothing said so. The change log kept the new times but not the old ones.
- **Why it matters:** Approval is the main control over wages. An unapproved or later-changed punch means the paycheck, the books and the time card disagree. WAC 296-126-050(2)(a) (opened 12/25) requires three years of hours worked, rates and amounts paid.
- **Recommendation:** Posting stops unless the period is approved. Approval is refused until the day after the period ends. A punch in a period already in the books cannot be edited. In an approved period it can, and the approval comes off so it must be approved again. The change log now keeps the old times beside the new ones.
- **Status:** FIXED (PR #2057)

### GW-138 — The pay run never compared a wage with the minimum wage
- **Where:** `src/lib/payroll/pay-run-checks-core.ts:27` · `belowMinimumWage`; `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Any hourly rate was accepted, even one below the Washington minimum. The first payday, 1/8/2027, includes 1/1 to 1/3, when the minimum rises from $17.13 to $17.73.
- **Why it matters:** RCW 49.46.020 sets the minimum and RCW 49.46.090 makes the employer liable for the difference, plus the employee's legal fees. An agreement to work for less is no defence.
- **Recommendation:** Each day worked is compared with the minimum in force on that day. One day below it stops that check, with the date and the rate needed.
- **Status:** FIXED (PR #2057)

### GW-139 — Consumer debt and student loan orders could be entered but were never taken from the check
- **Where:** `src/lib/payroll/garnishment-store.ts:273` · `WAGE_ORDER_KINDS_PRICED`; `src/lib/payroll/pay-run-checks-core.ts:75` · `orderOnPayday`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The order form offers both kinds. The pay run left them out without a message. It also ignored an order's own start and end dates.
- **Why it matters:** A court can make an employer that does not answer a writ pay the debt itself (RCW 6.27.200, opened 12/25). Taking money before or after the order's dates is a wage claim. RCW 6.27.150 and 6.27.350(1).
- **Recommendation:** Both kinds are now calculated. An order is taken only between its dates. A kind the engine cannot price stops the check. Still open, small: the 60-day expiry warning on the entry form does not cover student loans.
- **Status:** FIXED (PR #2057)

### GW-143 — A wrong payroll run could not be voided, and the tax returns counted runs that were never posted or were reversed
- **Where:** `src/lib/payroll/runs-in-books-core.ts:32` · `sortRuns`; `src/lib/payroll/runs-in-books-store.ts:18` · `loadRunsInBooks`; `src/lib/payroll/payroll-void-core.ts:25` · `checkPayrollVoid`; `src/lib/accounting/payroll-void-service.ts:54` · `voidPayrollRun`; `src/components/admin/payroll/VoidPayrollCard.tsx`; `src/components/admin/payroll/RunsNotCountedNote.tsx`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Many messages said to void a run, but no button or code did it. The 941, 940, W-2, state returns and year-to-date totals left out only voided runs. So a saved draft, or a run whose ledger entry was reversed, still counted as wages. The tax payments page counted only posted runs, so the two disagreed.
- **Why it matters:** Wages would be reported, and tax paid, on a payroll that never happened. The returns would not match the books. It also pushes later checks past yearly limits too early.
- **Recommendation:** One rule decides which runs count: it has an entry in the books and that entry is not reversed. The 941, 940, W-2, state returns, ESD file, year to date, sick leave, holiday hours and payments all use it. The return screens name every payroll left out and why, and every payroll counted whose entry still waits for approval. The ESD file stops if a payroll was left out. Payroll, open the run, 'Void this payroll' (owner only, with a reason). It voids an unsent bank file, takes the entry out of the books, gives back sick days and staff tabs, rebuilds year to date, and marks the run void last. If it stops half way, pressing it again carries on. It refuses when the bank has the file, when a payment is recorded, when a later payday is in the books, or when that quarter's 941 is filed. Each message says what to do instead. Posting the payday again makes a new run. The void one stays as a record.
- **Status:** FIXED (PR #2058)

### GW-149 — The legal name typed at payroll setup was thrown away, so no W-2 could be made
- **Where:** `src/lib/payroll/payroll-onboarding-store.ts:379` · `saveEmployeePayrollSetup`; `src/lib/payroll/w2-identity-core.ts`; `src/lib/payroll/w2-identity-store.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Setup asks for the legal first and last name and then never saved them. No other screen could enter them. The W-2, the state wage file and the new hire report all stop without them. The new hire report also showed blank company boxes when the company profile could not be read.
- **Why it matters:** W-2s are due January 31. The new hire report is due within 20 days of the hire. Social Security matches the name and the number together.
- **Recommendation:** Payroll setup now saves the legal name. A card on Payroll setup lists everybody. Each name is typed from the Social Security card and ticked before it is saved. A wrong name stops the whole save. A company profile that cannot be read stops the new hire report.
- **Status:** FIXED (PR #2059)
<!-- AUDIT-2026-12:END -->

---

## 🟠 Moderate

### GW-001 — Offline-queue persistence writes are unprotected; a full localStorage crashes the register loop
- **Where:** `src/app/pos/RegisterShell.tsx:404–410` (queue/sequence persist effect), at `a61aa816`.
- **What:** The effect that persists the offline queue calls
  `window.localStorage.setItem(LS_QUEUE, …)` and `setItem(LS_SEQ, …)` with **no
  try/catch**. Every OTHER localStorage write in the shell (theme, medical
  test-mode, menu cache, held sale, last receipt, active-sale snapshot) is
  wrapped in try/catch with a documented degrade path; these two — arguably the
  most important writes in the file — are not. The provisioning write at
  `RegisterShell.tsx:721` (`setItem(LS_DEVICE, …)`) is also unguarded.
- **Why it matters:** If storage quota is exhausted (e.g. a long offline stretch
  growing the queue, or iOS pressure), `setItem` throws inside a `useEffect`,
  which unmounts the React tree — the register white-screens **every time the
  queue changes**, potentially mid-shift. The in-memory queue is lost on the
  resulting reload back to whatever last persisted. Amplifier: a permanently
  rejected/401 state lets the queue grow without bound (no cap or size alarm),
  marching toward exactly this failure.
- **Recommendation:** Wrap both writes in try/catch; on failure surface a
  persistent banner ("Register storage is full — call a manager; do NOT keep
  ringing sales offline") and keep the in-memory queue serving. Consider a
  queue-length watermark banner (e.g. >200 pending) as an early warning.
- **Status:** FIXED (PR #639) — all three unguarded writes are wrapped:
  the queue/sequence persist effect and the provisioning write (now routed
  through one guarded `persistCreds` path). On failure the in-memory queue
  keeps serving and a PERSISTENT storage alert (separate state from the
  routine banner, so a sync message can never dismiss it) tells the human
  exactly what is at risk; it self-clears only when a write succeeds again.
  The recommended early-warning watermark also shipped:
  `queueDepthWarning` (pure, `register-client-core.ts`) fires a loud
  call-a-manager line at ≥200 pending events, well before quota is a real
  risk. Alert precedence: storage failure > depth warning > routine banner.
  Verified by TEST-PLAN T-151/T-152 (long outage / offline restart).

### GW-002 — A register re-bind is never persisted; after a restart, lock-screen punches carry the stale register id and are rejected
- **Where:** `src/app/pos/RegisterShell.tsx:757` (`onUnlocked` updates `creds`
  in memory only) vs `RegisterShell.tsx:721` (the ONLY `setItem(LS_DEVICE, …)`,
  at provisioning), at `a61aa816`.
- **What:** When an unlock reveals the server moved this device to a different
  register, the shell updates the in-memory `creds.registerId` — but never
  rewrites `gw-pos-device`. After the next app restart, boot re-loads the OLD
  register id. Envelopes built before the next successful unlock — notably
  **clock in/out punches from the lock screen** (`onPunch`,
  `RegisterShell.tsx:790`) — carry the stale `registerId`, and the server
  rejects them: `checkEnvelopeForDevice` (`src/lib/pos/sync-core.ts:35`) refuses
  any envelope whose registerId doesn't match the device's current binding.
- **Why it matters:** Punches are payroll facts. A rejected punch is kept and
  surfaced on the device, but it never becomes a time-clock entry — an employee
  who "clocked in" at the lock screen is silently not clocked in until a manager
  notices the rejected row. Trigger conditions are realistic: manager re-binds
  an iPad between registers, then the iPad restarts/reloads.
- **Recommendation:** Persist the corrected creds inside `onUnlocked` (same
  swap-safe write as provisioning), and/or have the empty-batch heartbeat
  refresh the stored `registerId`.
- **Status:** FIXED (PR #640) — BOTH recommendations shipped. (1)
  `onUnlocked` now persists the corrected creds through the guarded
  `persistCreds` path (GW-001) the moment a re-bind is revealed. (2) The
  sync route's ACK response now carries the device's CURRENT binding (same
  shape as the empty-batch heartbeat), and `flush()` self-heals the stored
  `registerId` on every successful flush — so even a device that is never
  unlocked (lock-screen punches only) converges to the correct register
  within one sync cycle, and a restart can never resurrect a stale id.
  Verified by TEST-PLAN T-026 (lock-screen punches) after a re-bind +
  restart.

### GW-003 — Side effects inside a React state updater can duplicate rejected-row records
- **Where:** `src/app/pos/RegisterShell.tsx:457–466` (`flush()` ACK handling), at `a61aa816`.
- **What:** `setQueue((q) => { … setRejected(…); setBanner(…); return applied.remaining; })`
  performs `setRejected`/`setBanner` **inside** the `setQueue` updater. React
  requires updater functions to be pure; React is permitted to invoke an updater
  more than once (and does, deliberately, in development Strict Mode).
- **Why it matters:** A double-invoked updater appends the same rejected rows to
  the `rejected` list twice. The duplicated rows are then **persisted** to
  `gw-pos-queue` by the persist effect, inflating the "N rejected — manager
  reviews in the back office" count and cluttering review. No money/ledger
  impact (rejected rows never re-send), but it is a genuine correctness bug
  waiting on a re-invocation.
- **Recommendation:** Compute `applyAcks` from `queueRef.current` BEFORE calling
  setState, then issue three sibling setState calls with plain values.
- **Status:** FIXED (PR #641) — rejected rows are computed ONCE outside any
  updater from `queueRef.current` (exact: a rejected ack can only match a
  row from `toSend`, which was read from the same ref at flush start, and
  `flushingRef` bars concurrent flushes). `setRejected`/`setBanner` are now
  sibling calls with plain values. `setQueue` keeps a functional updater so
  a sale enqueued during the fetch await survives, but the updater is now
  PURE (`applyAcks` is deterministic — re-invocation is idempotent, no side
  effects). GW-008 (the same impure-updater family in SaleFlow's favorites
  `togglePin`) was fixed in the same slice. Verified by TEST-PLAN T-064.

### GW-011 — Completion side effects race: no compare-and-swap on status, and the inventory/loyalty idempotency latches are check-then-insert with no unique index
- **Where:** `src/lib/orders/orders-store.ts:287–291` (status read) and
  `:331–334` (the update filters only on `id`, not `status`, so it is not a
  compare-and-swap), then `:370–377` (inventory decrement) and `:383–392`
  (loyalty accrual) both keyed on the earlier in-memory `fromStatus`;
  `src/lib/inventory/sale-decrement.ts:54–60` (marker check) vs `:191` (marker
  insert at the END of the work) with only a NON-unique index on
  `order_events` (`supabase/migrations/0007_slice7_orders.sql:161`);
  `src/lib/loyalty/loyalty-store.ts:261–267` (earn check-then-insert) with only
  non-unique indexes on `loyalty_ledger`
  (`supabase/migrations/0039_loyalty_engine.sql:139–140`);
  `src/lib/pos/void-store.ts:194–200` (restock marker, same pattern). All at
  `41d908b3`.
- **What:** Two requests completing the SAME order at the same time (e.g. a
  POS sync retry racing a back-office click, or pickup-store racing admin)
  both read `fromStatus = "ready"`, both update to `completed`, and both run
  the side effects. Each side effect's "have I already run?" latch is a SELECT
  followed much later by an INSERT, and the database has no unique constraint
  to make the second insert fail — so under a race, inventory can be
  decremented twice and loyalty points earned twice for one order. The same
  check-then-insert shape guards the void restock. Real mitigations already in
  place: the ingest ledger's `client_uuid` is DB-unique
  (`supabase/migrations/0120_pos_foundation.sql:51`), so a RETRIED sync flush
  can never create a second order — this race needs two DIFFERENT actors
  completing the same order in the same instant, which is rare in a
  single-store shop but not impossible (serverless functions overlap freely).
- **Why it matters:** A double decrement silently understates on-hand
  inventory (an LCB-auditable figure) and a double earn overpays points. The
  loyalty cache self-heals its BALANCE from the ledger
  (`loyalty-store.ts` `applyLedger`), but duplicate earn ROWS would both
  count, so the balance would still be doubled. Severity stays Moderate
  because the window is small, requires concurrent completion of one order,
  and no money leaves the drawer — but it is exactly the kind of latent bug
  the audit exists to catch before scale.
- **Recommendation:** One slice, three cheap fixes: (1) make the status flip a
  true compare-and-swap (`.update(patch).eq("id", id).eq("status",
  fromStatus)`) and only fire side effects when the update actually changed a
  row; (2) add partial unique indexes —
  `order_events (order_id, event_type)` where event_type in
  ('inventory_decremented','sale_void_restocked'), and
  `loyalty_ledger (order_id, kind)` where kind='earn' — then INSERT the marker
  FIRST and treat a 23505 as "already done"; (3) leave the existing SELECT
  checks in place as fast paths. Requires one small owner-applied migration.
- **Status:** FIXED (PR #636) — all three recommendations implemented plus a
  claim-first hardening pass. (1) `setOrderStatus` now does a true
  compare-and-swap: `.update(patch).eq("id", id).eq("status", fromStatus)`;
  on a CAS miss it re-reads the row and classifies via the new pure helper
  `classifyStatusCasMiss` — if the other actor made the SAME transition the
  call converges (returns success, skips side effects); otherwise it refuses
  in plain English naming the current status. (2) Migration
  `0129_concurrency_guards.sql` adds the partial unique indexes
  (`order_events (order_id, event_type)` for
  'inventory_decremented'/'sale_void_restocked'; `loyalty_ledger (order_id)`
  where kind='earn'), deduping any pre-existing double rows first and
  recomputing loyalty caches from the ledger. (3) The inventory-decrement,
  void-restock, and loyalty-earn markers are now INSERTED FIRST as claims;
  a 23505 unique violation means "already done" and the work is skipped. If a
  decrement fails partway AFTER claiming, the latch is deliberately KEPT
  (releasing it could double-apply the already-written portions) and stamped
  with a note directing staff to reconcile with a cycle count. Until 0129 is
  run the code degrades gracefully: without the unique indexes the claims
  still narrow the race window to pre-fix behavior, never worse.

### GW-012 — Inventory quantity updates are read-modify-write with no guard, so two overlapping sales/restocks can silently lose an update
- **Where:** `src/lib/inventory/sale-decrement.ts:121` (variant
  `inventory_level`) and `:166–170` (lot `on_hand_qty`);
  `src/lib/pos/void-store.ts:227–228` and `:257–261` (restock);
  `src/lib/inventory/disposition.ts:255–258` and `:291–294`
  (adjustment posting). `inventory_lots.on_hand_qty` is plain `numeric` with
  no check constraint (`supabase/migrations/0023_pos_inventory_lots.sql:102`).
  All at `41d908b3`.
- **What:** Every quantity change is computed in JavaScript from a previously
  SELECTed value and then written back with an unconditional UPDATE. Two
  DIFFERENT orders selling from the same lot at the same moment can both read
  `on_hand_qty = 10`, compute 9 and 8 respectively, and the later write wins —
  the lot shows 8 (or 9) instead of 7. Unlike GW-011 this does not need the
  same order twice; any two concurrent sales of the same product suffice.
  Nothing prevents the column from going negative either.
- **Why it matters:** On-hand counts drift from reality under everyday
  concurrency (two registers, or a register racing a manual adjustment), and
  inventory accuracy is both an operations problem and an LCB audit exposure.
  Moderate rather than Critical because a single-store, low-register-count
  deployment makes collisions uncommon and cycle counts catch drift — but the
  bug is structural and will fire eventually.
- **Recommendation:** Replace the read-modify-write with atomic SQL deltas —
  either a small RPC (`update inventory_lots set on_hand_qty = on_hand_qty -
  $delta where id = $1 and on_hand_qty >= $delta`) or PostgREST's ability to
  express the same via an RPC function; add a `check (on_hand_qty >= 0)`
  constraint (or handle the conditional-update miss as an oversell exception).
  Same treatment for `menu_variants.inventory_level`. One migration + one
  code slice; fold into the GW-011 concurrency slice.
- **Status:** FIXED (PR #636, same slice as GW-011) — migration
  `0129_concurrency_guards.sql` adds two locked-row delta functions,
  `apply_lot_delta(p_lot_id, p_delta, p_clamp, p_actor, p_auto_status)` and
  `apply_variant_delta(p_variant_id, p_delta)`, which compute
  `qty + delta` inside the database under the row lock so concurrent writers
  combine instead of overwriting; it also floors any existing negative lots
  at zero and adds the `check (on_hand_qty >= 0)` constraint. New server
  helper `src/lib/inventory/atomic-quantity.ts` calls the RPCs and, if the
  functions don't exist yet (migration not run), falls back to the legacy
  absolute write — pre-fix behavior, never worse. Every read-modify-write
  site named in this finding now goes through it: sale decrement (variant +
  lot, clamped at 0 with automatic sold_out flip), void restock (flips
  sold_out back to active), disposition posting (STRICT mode — a reduction
  that would go negative is refused and its just-inserted adjustment row is
  rolled back so the ledger never lies), plus a bonus site the finding
  missed: cycle-count variance posting in
  `src/lib/inventory/cycle-counts.ts`.

### GW-013 — LIQ-1295 excise return uses UTC month bounds while every other report buckets by Pacific time
- **Where:** `src/lib/compliance/excise-return-core.ts:139–142` (`monthRange`
  builds `Date.UTC(year, month-1, 1)` bounds; the doc comment even says
  "Reporting-period UTC bounds"), consumed at
  `src/lib/compliance/excise-return.ts:117–125` for Box 1; contrast
  `src/lib/reports/wa-tax.ts:143` (`pacificMonthKey`) and
  `docs/PERIOD_BASIS.md:4` ("Pacific-time bucketing for month/day"), and the
  CCRS builder which correctly uses the Pacific day. At `41d908b3`.
- **What:** A sale completed between 4/5 PM and midnight Pacific on the last
  day of a month lands in the NEXT month's LIQ-1295 Box 1, while the wa-tax
  report and CCRS rows put the same sale in the CURRENT month. Every evening
  of a month-boundary day is affected (roughly 7–8 busy hours of sales shift
  one period).
- **Why it matters:** The amounts are all correct in aggregate — nothing is
  lost — but the monthly excise return will not reconcile against the wa-tax
  report or the CCRS uploads for boundary days, which is precisely the
  cross-check an auditor (or the owner) would run. Same family as GW-009 and
  fixable with the same known Pacific-day helper pattern.
- **Recommendation:** Compute the month's `[from, to)` instants from the
  Pacific calendar (first millisecond of the 1st, Pacific, converted to UTC
  instants) instead of `Date.UTC`, mirroring `pacificMonthKey`. Also note Box 2
  already selects by `sale_date` (a DATE), which GW-009 covers — fix both in
  one "Pacific period basis" slice.
- **Status:** FIXED (PR #637) — `monthRange` now derives the `[from, to)`
  instants from the PACIFIC calendar via the repo's existing
  `pacificWallTimeToUtcISO` helper (Intl-based; DST-correct — the self-tests
  pin PST 08:00Z vs PDT 07:00Z bounds and both transition months), matching
  the wa-tax report and CCRS Sale.csv period basis exactly. The finding's
  scenario is now a pinned test: a 9 PM Pacific sale on the last day of May
  stays in May's return. Bonus (same family): the excise page's
  default-to-previous-month and the export route's fallback month/year were
  ALSO computed from the UTC clock — after 4/5 PM Pacific on a month's last
  day they pointed at the wrong period; both now use `pacificParts`. Box 2's
  `sale_date` window slices the Pacific-anchored instants, so its calendar
  labels stay correct. No migration needed.

### GW-014 — LIQ-1295 Box 1 sums the WHOLE-order subtotal, so non-cannabis (merch/accessory) sales inflate reported cannabis sales
- **Where:** `src/lib/compliance/excise-return.ts:119–131` — Box 1 =
  Σ `orders.subtotal_minor_units` over completed orders in the month. The
  header subtotal is the backed-out pre-tax figure for EVERY line
  (`src/lib/orders/order-pricing-core.ts:143–149` accumulates cannabis and
  non-cannabis lines alike). At `41d908b3`.
- **What:** LIQ-1295 Box 1 is "Total sales of cannabis products." An order
  containing a $15 t-shirt or a $5 lighter contributes that item's pre-tax
  value to Box 1 too, and Box 5 then computes 37% excise on it — overpaying
  excise on non-cannabis revenue. Today the store sells mostly cannabis so the
  distortion is small, but the POS explicitly supports non-cannabis categories
  and B39 keypad merch lines.
- **Why it matters:** Direction of error is overpayment (the "safe" direction
  legally, expensive for the owner), and it breaks the identity the auditor
  expects: Box 1 should ≈ Σ cannabis-line pre-tax bases from the same month's
  Sale.csv. Moderate: real money over time, but no compliance exposure.
- **Recommendation:** Build Box 1 from ORDER LINES (cannabis-category lines
  only, pre-tax via the category divisor — the same per-line base GW-010
  standardizes), not the order header. Fold into the GW-010 tax-base slice so
  Sale.csv, wa-tax, and LIQ-1295 all derive from one shared per-line base
  helper.
- **Status:** FIXED (PR #637, same slice as GW-013) — Box 1 is now built from
  ORDER LINES exactly as recommended: new pure `aggregateBox1Lines` in
  `excise-return-core.ts` sums ONLY cannabis-classified lines, each backed
  out to its pre-tax base through the shared GW-010 helper
  (`tax-base-core.preTaxLineBaseMinor`) with per-line WAC 314-55-090(2)
  exemption rates honored. Classification uses the SAME
  `isCannabisCategory` + category rules + menu-snapshot lookup (with the
  ccrs-sales line-snapshot fallback for keypad/custom lines) as the wa-tax
  report — the self-tests pin the reconciliation identity Box 1 ≡ Σ per-line
  wa-tax cannabis bases. Non-cannabis (merch/accessory) dollars excluded
  from Box 1 are now surfaced on the excise page and as a warning so the
  owner can see exactly what was kept out of the 37% excise. Line fetches
  are chunked+paginated (S-7) so busy months never truncate. Order counting
  gained the standard legacy `placed_at` fallback (docs/PERIOD_BASIS.md)
  the old header query lacked. No migration needed.

### GW-017 — Staff invites are broken end-to-end: no redirect target on the invite email, and NO set-password page exists anywhere in the app
- **Where:** `src/app/admin/users/actions.ts:203`
  (`admin.auth.admin.inviteUserByEmail(email)` — called with NO `redirectTo`
  option; the option exists in the SDK,
  `@supabase/auth-js@2.108.2` `GoTrueAdminApi.d.ts:131–136`), the SDK's own
  warning that PKCE is NOT supported for invites (`GoTrueAdminApi.d.ts:78`),
  `src/app/auth/callback/route.ts:65–70` (the only place a session can be
  established from an email link — handles both `?code=` and
  `?token_hash=&type=`), `src/components/admin/LoginForm.tsx:66–73` (the
  magic-link path, which DOES pass
  `emailRedirectTo: …/auth/callback?next=/admin` at `:71`), and the promises
  in the UI: `src/app/admin/users/actions.ts:230` ("They'll get an email to
  set a password") and `src/app/admin/users/page.tsx:89,120` ("they get an
  email to set a password" / "They receive a secure email invite to set their
  password"). Verified by exhaustive grep: `supabase.auth.updateUser` appears
  ZERO times under `src/` — there is no page or action anywhere that can set
  a password. All at `184f6fca`.
- **What:** Two independent breaks. (1) **The email link lands in the wrong
  place.** Because no `redirectTo` is passed, the invite email's link
  redirects to whatever Site URL is configured in the Supabase dashboard —
  NOT to `/auth/callback`. Invite links use the legacy token flow (the SDK
  documents that PKCE is unsupported for invites), so the tokens arrive in
  the URL fragment on whatever page the Site URL points at. The browser
  Supabase client is configured for PKCE
  (`@supabase/ssr` `createBrowserClient.js:40` sets `flowType: "pkce"`), and
  GoTrueClient throws `"Not a valid PKCE flow url."` when it meets an
  implicit-flow fragment (`GoTrueClient.js:3185`), so the invited person
  lands on a page, nothing happens, and they are not signed in. This exactly
  matches the owner's report ("when I add a new user and email them the
  login setup, it fails — it happened to me too"). (2) **Even a perfect
  redirect could not finish the job**, because the app has no set-password
  screen: an invited user who does get a session has no way to choose a
  password, despite three pieces of UI copy promising exactly that. The
  historical "login loop" the owner hit himself was the same class of bug,
  partially fixed by adding `/auth/callback` (PR #36) — but only the LOGIN
  magic-link path was pointed at it, never the invite path.
- **Why it matters:** The owner cannot onboard employees — his stated
  immediate need. The workaround that exists today (and how the owner
  "got around it" himself): the invite DOES create the account, so the
  invited person can go to `/admin/login`, switch to "email me a sign-in
  link", and that email goes through `/auth/callback` correctly. But they
  will never have a password until a set-password page ships. This is a CODE
  problem AND a dashboard-config dependency together; it will NOT fix itself
  at deployment.
- **Recommendation:** One small slice: (a) pass
  `redirectTo: ${siteUrl}/auth/callback?next=/admin/account/set-password`
  to `inviteUserByEmail`; (b) build that set-password page (a form calling
  `supabase.auth.updateUser({ password })` for the already-authenticated
  invitee); (c) owner dashboard actions (cannot be verified from the repo,
  see LENS-02 doc §5): set Site URL to the production domain and add
  `https://<domain>/auth/callback` to the Redirect URL allowlist; (d) keep
  the UI copy honest with whatever ships.
- **Status:** FIXED (PR #632) — `inviteUserByEmail` now passes
  `redirectTo: ${siteBase}/admin/account/set-password` (site base resolved
  from `NEXT_PUBLIC_SITE_URL` with an `x-forwarded-host` fallback via the
  pure `resolveSiteBase` in `src/lib/auth/set-password-core.ts`). Because
  invite links use the legacy token flow, the tokens arrive in the URL
  FRAGMENT — so the new `/admin/account/set-password` page is a client page
  (`SetPasswordForm.tsx`) that reads the fragment BEFORE the PKCE-only
  browser client can choke on it, establishes the session with
  `setSession()`, then sets the password via
  `supabase.auth.updateUser({ password })` and lands the invitee in /admin.
  Expired/incomplete links get friendly errors pointing at the magic-link
  fallback. The existing UI copy ("they get an email to set a password") is
  now true. Dashboard half still owner-action: Site URL + Redirect URL
  allowlist must include `https://<domain>/admin/account/set-password`
  (OWNER-TASKLIST §2 / CUTOVER C-041). Verified by TEST-PLAN T-012.

### GW-018 — The public login page can CREATE staff accounts: magic-link form omits `shouldCreateUser: false`, and a DB trigger auto-provisions every new auth user as an ACTIVE readonly staff profile
- **Where:** `src/components/admin/LoginForm.tsx:66–73`
  (`supabase.auth.signInWithOtp({ email, options: { emailRedirectTo … } })` —
  no `shouldCreateUser: false`; verified by grep, `shouldCreateUser` appears
  ZERO times under `src/`),
  `supabase/migrations/0001_slice1_foundation.sql:147–159`
  (`handle_new_auth_user` trigger inserts a `staff_profiles` row for every
  new auth user) with defaults `role 'readonly'` (`0001:26`) and
  `active true` (`0001:27`), and `src/lib/auth/roles.ts:70,91` (readonly
  holds `dashboard.view` and `reports.view`). At `184f6fca`.
- **What:** `signInWithOtp` defaults to creating a user when the email is
  unknown. `/admin/login` is a public page. So — unless the Supabase project
  has "allow new users to sign up" turned OFF (a dashboard setting that
  CANNOT be verified from the repo; marked UNVERIFIED) — any stranger can
  type their own email into the "email me a sign-in link" form, click the
  link, and arrive as an ACTIVE `readonly` staff member with dashboard and
  reports access. No admin approval step exists in this path; the
  auto-created profile is born active.
- **Why it matters:** `reports.view` exposes the store's sales, tax, and
  export surfaces. If project signups are enabled, this is effectively an
  open door to business data (it would be graded Critical); if signups are
  disabled at the project level, the code is still one dashboard-toggle away
  from that state, with nothing in the repo enforcing or even documenting
  the dependency.
- **Recommendation:** Belt and braces: (a) add
  `shouldCreateUser: false` to the login form's `signInWithOtp` call —
  invited/existing users still get their link, unknown emails get nothing;
  (b) change the trigger default so auto-provisioned profiles are born
  `active = false` (invites already set the intended role/active explicitly
  via the upsert at `src/app/admin/users/actions.ts:216–218`, so onboarding
  is unaffected); (c) owner: confirm "allow new users to sign up" is OFF in
  the Supabase Auth settings (see LENS-02 doc §5).
- **Status:** FIXED (PR #633) — (a) `LoginForm.tsx` magic-link path now
  passes `shouldCreateUser: false`; the server's refusal for unknown emails
  (`otp_disabled`, "Signups not allowed for otp" — verified in
  supabase/auth `internal/api/otp.go`) is folded into the SAME neutral
  "check your email" screen a real staffer sees via the new pure
  `classifyMagicLinkError` (`src/lib/auth/login-messages-core.ts`), so the
  public form can't be used to probe which emails have staff accounts
  (anti-enumeration hardening on top of the fix; the leak is documented in
  supabase/auth issue #1547). Rate limits and real errors stay visible.
  (b) NEW migration `0127_staff_profiles_inactive_by_default.sql` (manual,
  idempotent): `handle_new_auth_user` now provisions `active = false`, and
  the column default flips to `false` — invites and the bootstrap-owner path
  set role/active explicitly so both are unaffected; the file ends with a
  read-only owner review query for existing active profiles. (c) remains an
  owner dashboard action (signups OFF), now a checkbox in OWNER-TASKLIST §2.
  Verified by TEST-PLAN T-011.

### GW-019 — Four tables have NO row-level security at all: `kb_product_categories`, `noncannabis_products`, `noncannabis_sku_sequences`, `noncannabis_adjustments`
- **Where:** `supabase/migrations/0070_kb_product_categories.sql:19`,
  `supabase/migrations/0076_noncannabis_products.sql:26,65`, and
  `supabase/migrations/0111_noncannabis_inventory_ops.sql:52` create the
  tables; no `enable row level security` (and no revoke/grant mitigation)
  exists for them in any migration — verified by script across all
  migrations: 159 tables created, 155 with RLS enabled, exactly these 4
  without. At `184f6fca`.
- **What:** In Supabase, a table without RLS is fully readable AND writable
  through the auto-generated PostgREST API by anyone holding the public anon
  key — which ships in the browser bundle by design
  (`src/lib/supabase/env.ts:6`). The app itself always reaches these tables
  through the service-role client (e.g. `src/lib/noncannabis/store.ts:87`),
  so no app feature depends on the missing policies — the exposure is purely
  the direct-API side door.
- **Why it matters:** `noncannabis_products` carries wholesale COST
  (`cost_minor_units`, `0076:43`) and pricing; `noncannabis_adjustments` is
  an inventory audit trail; an anonymous caller could read margins or
  corrupt glassware inventory counts and SKU sequences. Not a cannabis
  compliance surface, but real business data with anonymous write access.
- **Recommendation:** One migration: enable RLS on all four tables with the
  same staff-read/staff-write policies the neighboring tables use (pattern
  at `0040_medical_doh.sql:134–138`); the service-role client bypasses RLS,
  so nothing in the app changes.
- **Status:** FIXED (PR #638) — NEW migration
  `0130_security_rls_hardening.sql` (manual, idempotent) enables RLS on all
  four tables with LEAST-PRIVILEGE policies (stricter than the recommended
  staff-read/staff-write): `kb_product_categories` staff-read /
  service-role-write; `noncannabis_products` and `noncannabis_adjustments`
  manager+-read (cost/margin + ledger data, mirroring `roles.ts`
  `inventory.manage`) / service-role-write; `noncannabis_sku_sequences` no
  policies at all (service-role-only). The `kb_noncannabis_catalog` view
  (0076) is flipped to `security_invoker = on` so it can no longer bypass
  the table's new RLS. Every claim proven against a real Postgres 15 with
  Supabase-like roles (anon/authenticated/service_role + auth.uid()):
  before-fix exploits reproduced, after-fix denials + service-role
  passthrough all green, applied twice for idempotency. REGRESSION GUARD:
  new pure module `src/lib/security/rls-coverage-core.ts` parses every
  migration (static + dynamic `foreach` RLS forms, comment-aware) and
  `tests/compliance/rls-coverage.test.ts` fails CI if ANY table is ever
  created without RLS again — the auditor's one-time script is now a
  permanent tripwire. Verified by TEST-PLAN T-124.

### GW-020 — The `employees` table (hashed PINs, pay data, encrypted bank columns) is readable AND writable by EVERY active staff account, including readonly, via RLS
- **Where:** `supabase/migrations/0037_staffing_timeclock.sql:144–149`
  (`employees_staff_read … using (public.is_staff())` and
  `employees_staff_write … for all using (public.is_staff())`), columns:
  `clock_pin` (`0037:40`), `bank_routing`/`bank_account_number`/
  `bank_account_type` added by `supabase/migrations/0057_payroll_ach.sql:28–31`.
  Contrast: the payroll tables from the same migration are admin-only
  (`0057:130–136`), and the app layer restricts staffing management to
  owner/admin/manager (`src/lib/auth/roles.ts:94`). At `184f6fca`.
- **What:** `is_staff()` is true for ANY active profile of ANY role
  (`0001_slice1_foundation.sql:133–136`) — including `readonly` and the
  auto-provisioned profiles from GW-018. Such an account can bypass the
  admin UI entirely and hit PostgREST directly with its own session token to
  SELECT every employee row (wage/pay fields, scrypt-hashed PINs, bank
  columns) or UPDATE them (e.g. change a pay rate or null out a PIN hash).
  Mitigations verified: PINs are scrypt-hashed (`src/lib/security/pin-hash.ts`)
  and bank numbers are AES-256-GCM encrypted at rest when
  `DATA_ENCRYPTION_KEY` is set (`src/lib/staffing/store.ts:166–168`) — but
  encryption is OPT-IN (`src/lib/security/at-rest-crypto.ts:16`, plaintext
  passthrough when the key is unset).
- **Why it matters:** Workforce PII and payroll-adjacent data should not be
  one curl command away from the lowest-privilege login. The write policy is
  the sharper edge: a disgruntled `staff`-role user could silently edit
  employee records without any admin UI audit event.
- **Recommendation:** One migration: split the policies — reads for
  staffing managers (`role in ('owner','admin','manager')`, mirroring
  `roles.ts:94`) or at minimum drop the broad write policy to admin-only
  like payroll; the app reaches this table through the service-role client
  (staffing stores), so tightening RLS does not break the UI. Also fold
  "confirm `DATA_ENCRYPTION_KEY` is set in production" into the Cutover
  Checklist.
- **Status:** FIXED (PR #638, same migration as GW-019) —
  `0130_security_rls_hardening.sql` goes past the recommendation in four
  layers (defense in depth): (1) `employees` read tightens to a new
  `is_manager()` helper (owner/admin/manager, mirroring `roles.ts:94`) and
  the write policy is REMOVED entirely — all writes go through the app's
  service-role actions, which check `staffing.manage` and record audit
  events; even an owner session token can no longer edit the roster via the
  API. (2) COLUMN-LEVEL privileges: table SELECT is revoked from
  anon/authenticated and granted back on every column EXCEPT `clock_pin` and
  the three `bank_*` columns — so "banking columns have exactly one read
  path" (T-124) is enforced by the database itself, and any FUTURE column is
  born unreadable until explicitly granted (fail-closed). (3) A
  database-level audit trigger (`trg_employees_audit`) records every
  insert/update/delete on `employees` into `audit_logs` with
  REDACTED snapshots — sensitive values never enter the log, only a
  `_sensitive_changed` list naming which protected columns changed; no code
  path can skip it. (4) `audit_logs` itself becomes need-to-know
  (admin-read, matching the audit page's `users.manage` gate) and
  append-only — UPDATE/DELETE revoked even from `service_role`, so history
  cannot be rewritten with a leaked key. The sibling workforce tables come
  along: `shifts`/`time_punches` lose their broad write policies (a punch
  can no longer be forged with a session token; staff read stays for the
  time clock), and the 0117 HR-file tables tighten to manager+ read. All 49
  live-Postgres proofs pass (before-exploits reproduced, after-denials,
  service-role passthrough, audit redaction, idempotent double-apply).
  `DATA_ENCRYPTION_KEY` was already CUTOVER-CHECKLIST C-051. Verified by
  TEST-PLAN T-124.

### GW-023 — A sale stranded mid-processing stays `pending` forever, the register's retry is told "duplicate" and deletes its copy, and no sweeper exists — silent sale loss on a serverless crash
- **Where:** Insert-then-process: `src/lib/pos/sync-store.ts:196–209`
  (ledger row inserted with default status `pending` per
  `supabase/migrations/0120_pos_foundation.sql:65–66`) before `processSale`
  (`sync-store.ts:315–835`, ~29 sequential awaits) runs; success is only
  recorded at the END (`markProcessed`, `:834`). Duplicate mapping:
  `:214–227` — a retried event whose existing row is still `pending` is acked
  `"duplicate"`. The device treats `duplicate` as durable and DELETES its
  queue copy (`src/lib/pos/sync-core.ts:310–312` `ackMeansDurablyAccepted`;
  `register-client-core.ts:83–125` `applyAcks`). No reprocessor/sweeper for
  stuck `pending` rows exists anywhere (verified by grep); the only reader is
  the day report, which just counts them ("Still processing",
  `day-report-core.ts:93–95,324`). The sync route sets no `maxDuration`
  (`src/app/api/pos/sync/route.ts`). At `00ebb3dd`.
- **What:** If the Vercel function dies between the ledger insert and
  `markProcessed` — timeout on a slow cold start, deploy-time kill, OOM,
  Supabase blip mid-chain — the row is stranded at `pending`. The register
  retries the event on its next flush, the server sees the unique-violation,
  reads the existing row, and answers `"duplicate"` (because only
  `exception` is special-cased). The register then deletes the sale from its
  offline queue. Result: cash was taken, the customer left, and the sale
  never materialized an order — no inventory decrement, no X/Z presence, no
  CCRS line — and nothing will ever retry it.
- **Why it matters:** This is the one gap in an otherwise excellent
  exactly-once design. Every OTHER failure mode was handled (exceptions never
  drop, rejects stay on-device, idempotent replay), but a mid-processing crash
  converts a real sale into a permanently invisible row. The day report's
  "Still processing" count is the only breadcrumb, and it disappears from
  attention after close.
- **Recommendation:** Two small changes close it completely: (1) in the
  duplicate path (`:214–227`), when the existing row is still `pending` and
  older than a threshold (say 2 minutes), RE-RUN processing for it instead of
  acking duplicate — the chain is already idempotent enough to resume (latches,
  atomic claims); (2) add a sweeper (the existing daily cron can host it) that
  finds `pending` rows older than N minutes and reprocesses or escalates them
  to `exception` so they land in the manager queue. Also set an explicit
  `maxDuration` on the sync route.
- **Status:** FIXED (PR #634) — belt, braces, and a steel net. (1) Duplicate
  path: a retried event whose row is still `pending` is now classified by the
  pure `classifyPendingRetry` (`pending-recovery-core.ts`): younger than
  2 minutes → NO ack (the register keeps the row and retries — `applyAcks`
  leaves un-acked rows queued, so no device change was needed); stale with no
  order and attempts remaining → the full processing chain RE-RUNS on the
  existing ledger row; stale with an order already materialized, or after 3
  recovery attempts → escalates to the manager exception queue with a written
  reason — never silent, never a blind re-run over a half-built order.
  (2) Sweeper: `sweepStalePendingEvents()` piggybacks on the existing daily
  cron (`/api/cron/compliance-reminders` — Vercel Hobby allows one daily
  cron), healing rows stuck ≥10 minutes even if that register never flushes
  again; every recovery is audited (`register.sync_recovery`). (3) Migration
  **0128**: `pos_sale_events.recovery_attempts` (the poison-event cap) and
  `orders.pos_client_uuid` + UNIQUE index — the DATABASE now refuses a second
  order for the same register event no matter how the code crashes (existing
  POS orders backfilled from the staff-note breadcrumb; the code also stamps
  `order_id` onto the ledger row immediately after the order insert, so a
  crash later in the chain leaves a breadcrumb the classifier trusts).
  (4) The sync route sets `maxDuration = 60` so slow cold starts stop
  causing the strand in the first place. Verified by TEST-PLAN T-060/T-063
  (exactly-once under outage/flake) and the new T-067 (stranded-sale
  recovery drill).

### GW-024 — Order email + receipt-print queueing are fire-and-forget on a serverless runtime with no `waitUntil`: work can be silently dropped when the function freezes
- **Where:** `src/app/api/orders/route.ts:175–181` (`notifyOrderPlaced(…)
  .catch(() => {})`) and `:185–206` (`queueOrderReceipt(…).catch(() => {})`)
  — the response returns immediately after; no `waitUntil` exists anywhere in
  `src` except the service-worker (`sw-core.ts`). At `00ebb3dd`.
- **What:** On Vercel, a function may be frozen as soon as the response is
  sent. The un-awaited promises (Resend fetch; Supabase insert of the print
  job) then may never complete. Some fraction of website orders would save
  correctly but produce NO staff email, NO customer email, and NO queued
  receipt — with `.catch(() => {})` guaranteeing no log either.
- **Why it matters:** Staff email is how the store learns a pickup order came
  in when nobody is watching the admin orders page. A silently-lost
  notification is a customer standing at the counter with no order pulled.
- **Recommendation:** Await both calls before responding (they are quick:
  one HTTP call, one insert — worst case adds ~1s to order placement), or use
  `waitUntil` from `next/server` (Vercel supports it via
  `request.waitUntil`/`after()`) so the platform keeps the function alive.
  Keep the `.catch` so failures still never block the customer, but log them.
- **Status:** FIXED (PR #635) — both post-order work blocks (notify emails +
  receipt-print queue) now run inside `after()` from `next/server` (verified
  exported by the installed Next 16.2.9): the platform keeps the function
  alive until the work finishes, while the customer's 201 response still
  returns immediately. Every branch logs: success logs one confirmation
  line, failure logs the reason (`console.error` inside the `after` blocks —
  no more `.catch(() => {})`). Bonus: `queueOrderReceipt` is now passed the
  real internal `orderId` (previously always `null`), so receipt print jobs
  are linked to their order; the internal id is threaded through
  `PlacedOrderResult` and explicitly stripped from the customer-facing
  response. Exercised by TEST-PLAN T-006 and T-104.

### GW-029 — Every “Back to …” link in the back office is bare: all 33 of them wipe the filters/search you had on the list page
- **Where:** Scripted sweep of every `href` whose text says “Back …” across
  `src/app/admin`: **33 found, 0 carry a query string.** Representative:
  `src/app/admin/orders/[id]/page.tsx:74` (`href="/admin/orders"`),
  `src/app/admin/products/[key]/page.tsx:63`,
  `src/app/admin/menu-imports/[id]/page.tsx:96`,
  `src/app/admin/inventory/intake/page.tsx:171` — full list in
  `LENS-04-UX-FLOW.md §2`. At `9f9880ba`.
- **What:** The list pages themselves are built RIGHT — all 143 admin pages
  are server components and 102 of them read filters from the URL
  (`searchParams`), so the address bar already holds your filter state and
  the browser Back button preserves it. But every in-app “Back to orders” /
  “← All products” link is a hard link to the bare list route, and the
  row-links INTO detail pages (`orders/page.tsx:182`) don’t pass the current
  query along, so there is nothing for the detail page to send you back to.
  Filter to “New”, search “sarah”, open an order, click “Back to orders” —
  filter and search are gone; owner reports this “almost everywhere,” and
  the sweep confirms it is literally everywhere.
- **Why it matters:** This is the single biggest workflow tax in the back
  office. Working a queue (orders, exceptions, intake, drafts) means
  re-applying the same filter after EVERY item — the owner’s “combatant
  bottleneck.” The industry-standard fix (state in the URL) is already 90%
  built; only the links discard it.
- **Recommendation:** One mechanical pattern, applied everywhere: (1) list
  pages append their current query string to each row/detail link as
  `?back=<urlencoded current qs>`; (2) a tiny shared `BackLink` component
  reads `back` from `searchParams` and renders
  `href={`/admin/orders?${back}`}` (falling back to the bare route);
  (3) breadcrumb links to list pages do the same. Server-component friendly,
  no client state, works with the existing URL-state architecture. Spec with
  code-level detail in `DESIGN-SYSTEM-SPEC.md §5`.
- **Status:** FIXED (PR #645) — exactly the recommended pattern, applied
  everywhere. New pure core `src/lib/admin/back-link-core.ts`
  (`withBackParam` / `backHref` / `currentQueryString`, 28 embedded
  self-tests + vitest mirror) and shared server component
  `src/components/admin/ux/BackLink.tsx`. Safety rails beyond spec: `back`
  only ever restores a QUERY STRING onto the caller's own fallback route
  (path/protocol/host injection rejected), and one-shot flash params
  (`saved`, `error`, `created`, `resolved`, …35 keys) are stripped so stale
  banners never resurrect. 40 pages wired (every back-style link found by
  scripted sweep — the audit's 33 plus drift), and 9 list pages with real
  filter state thread `withBackParam` into their row/detail links,
  including multi-level chains (purchasing menus → item). Manual test:
  T-163.

### GW-030 — The button system is fragmented: a canonical brand Button exists, but ~274 raw buttons bypass it — 92 white-text vs 85 black-text, 39 transparent/outline, 29 hard-coded off-palette colors
- **Where:** Canonical component: `src/components/admin/ui/Button.tsx:45–55`
  (5 solid variants, ALL black ink on brand fills, pill/uppercase — the
  owner-approved system from `docs/TODO_BEAUTIFICATION.md`). Scripted sweep
  of `src/app/admin` + `src/components/admin`: 274 raw `<button>` elements
  plus ~91 button-styled links do NOT use it. Classifier results: **92
  white-text vs 85 black-text** (the exact inconsistency the owner
  reported), **39 transparent/outline** (the style the beautification round
  supposedly killed), **29 hard-coded non-brand hex fills**, including
  off-palette `bg-sky-400` and `bg-fuchsia-400`
  (`src/app/admin/vendors/[id]/page.tsx:223,:261,:543`,
  `:508` `bg-[#5ec1ff]`), a rogue lowercase pill
  (`src/app/admin/products/[key]/page.tsx:164`), and `bg-red-600` instead of
  the brand `--admin-danger` (`src/app/admin/settings/reset/page.tsx:142`).
  89 files carry at least one flagged element. At `9f9880ba`.
- **What:** The B1 “button unification” slice converted the shared component
  and the worst pages, but the long tail of ad-hoc buttons was never swept.
  Every ad-hoc button is a page that drifts from the brand: different
  radius, different casing, different color meanings (green sometimes has
  white text, sometimes black; blue and fuchsia mean nothing in the brand
  vocabulary).
- **Why it matters:** This IS the owner’s “some buttons are white-text,
  some are less flashy” report, quantified. Consistent button grammar is
  what makes an interface learnable — staff should know green=go,
  orange=main action, gold=save, red=danger *without reading*.
- **Recommendation:** A mechanical migration sweep, file-by-file, replacing
  every ad-hoc button/link-button with `<Button>` (or its documented chip
  classes for in-table density), using the mapping table in
  `DESIGN-SYSTEM-SPEC.md §3` — including a new PURPLE `special` variant for
  AI/crawler actions (due the sky/fuchsia buttons a home in the palette,
  per the owner’s wish for a purple). Visual before/after:
  `docs/audit/lens4-visuals/01…04.png`.
- **Status:** FIXED (PR #646) — full mechanical sweep landed. Every flagged
  raw button in the back office now goes through the canonical `<Button>`
  (or the exported `CHIP_ACTION` / `CHIP_NEUTRAL` classes for compact
  in-row/in-table actions). The `special` PURPLE variant
  (`--admin-purple: #c084fc`, black ink at 7.95:1) was added for
  "the machine does something for you" actions — every AI advisor,
  crawler, GrowFlow-sync, Ask/Analyze/Suggest/Generate button is now
  purple; the off-palette sky/fuchsia/`#5ec1ff` buttons are gone.
  `bg-red-600` now uses the brand `danger` variant, the rogue lowercase
  pill uses `<Button size="sm">`, and per mapping rule 13 every raw brand
  hex touched in the sweep was converted to its `var(--admin-*)` token in
  the same commit. The only intentional exemption is `AdminTopNav`'s two
  ghost chips (nav chrome, mapping rule 11). Guarded by
  `scripts/audit/button-sweep-inventory.py` (repo) and exercised by
  T-164 (TEST-PLAN §12.8).

### GW-031 — Twelve buttons put WHITE text on the solid brand green: 1.76:1 contrast — unreadable in bright light and a WCAG failure
- **Where:** Scripted contrast sweep (WCAG 2.2 relative-luminance math):
  `#ffffff` on `#7ed957` = **1.76:1** (AA requires 4.5:1 for text; even
  large-text/UI needs 3:1). All 12 sites:
  `src/app/admin/medical/page.tsx:67`,
  `src/app/admin/integrations/page.tsx:113,:140`,
  `src/app/admin/knowledge-base/faqs/page.tsx:93`,
  `src/app/admin/knowledge-base/about/page.tsx:93`,
  `src/app/admin/inventory/drafts/page.tsx:134`,
  `src/app/admin/inventory/intake/page.tsx:405` (file-upload control),
  `src/app/admin/vendors/[id]/page.tsx:155`,
  `src/components/admin/medical/GuidedIntakeWizard.tsx:447`,
  `src/components/admin/medical/MedicalPanel.tsx:107`,
  `src/components/admin/medical/CardPrintButton.tsx:14`,
  `src/components/admin/medical/DohProductRegistry.tsx:146`. At `9f9880ba`.
  Contrast: the canonical Button already gets this right — black ink on
  every brand fill (green 11.95:1, orange 8.29:1, gold 14.97:1, red 6.86:1
  — all PASS).
- **What:** These are exactly the “white text in buttons when all the other
  buttons have black text” the owner flagged — and they’re not just
  inconsistent, they’re objectively hard to read. Notably 5 of the 12 are
  in the medical suite, where a bariatric-bright dispensary counter is the
  worst place for low-contrast labels.
- **Why it matters:** Readability failures cause mis-taps and slow staff
  down; WCAG 1.4.3 is the codified floor for “can a human read this.”
- **Recommendation:** `text-white` → `text-black` on all 12 (or migrate the
  whole element to `<Button variant="confirm">`, which is the same fix with
  consistency thrown in). One-line changes; zero logic risk.
- **Status:** FIXED (PR #647; 6 of 12 already fixed by the GW-030 sweep in
  PR #646). Every site now shows BLACK ink on brand fills: the medical hub
  and customer medical-panel intake CTAs, plus the Leafly/WeedMaps
  integration links, migrated to `<Button variant="confirm">` (black ink
  by construction); the drafts status pill and the intake PDF file-picker
  flipped `text-white` → `text-black` in place. Contrast recomputed by
  script (verify_fix_gw031.py, WCAG 2.2 math): white-on-green 1.76:1 FAIL
  → black-on-green 11.95:1 PASS. A repo-wide guard in the same script
  asserts NO solid green/gold fill under src/app/admin or
  src/components/admin pairs with solid white ink. Exercised by T-165
  (TEST-PLAN §12.8, the bright-light readability check).

<!-- AUDIT-2026-12:START MODERATE, generated: edit bible/findings.json -->

### GW-042 — There were no 1099 vendor totals
- **Where:** `src/lib/accounting/reports/report-catalog.ts`. Fix card: `bible/22-taxes.md`.
- **What:** Built in PR #2041.
- **Why it matters:** 1099-NEC forms are due 2/1/2027.
- **Recommendation:** Nothing for 2026. The 2027 report depends on GW-099.
- **Status:** FIXED (PR #2041)

### GW-043 — 79 draft entries have waited since November
- **Where:** `src/app/admin/books/drafts/actions.ts`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** They are not in any report until approved.
- **Why it matters:** November and December reports are incomplete.
- **Recommendation:** The tolerance change to $25 (docs/sql ba5) lets the 44 post by themselves.
- **Status:** OPEN

### GW-044 — Drawers are $4,477.17 short since 11/1, mostly from typing mistakes on a few days
- **Where:** `src/app/admin/registers`; `src/lib/accounting/register-cash-journal-core.ts:286` · `TILL_CLOSE_COUNT_ZERO`. Fix card: `bible/18-drawers-and-cash.md`.
- **What:** The larger differences are counts typed wrong, not missing money: a pair of opposite errors, or a count typed as zero. Each needs a recount note.
- **Why it matters:** Over/short is a real expense account. An unexplained shortage of this size is an audit question, and the real shortages are hidden behind the typing errors.
- **Recommendation:** Give the owner a one-screen list of sessions over $25 with a 'correct the count' button that keeps the original number and the reason. At closing, ask 'Are you sure?' when the difference is over $100 or the count is 0.
- **Status:** OPEN

### GW-048 — The business credit card is not updated by any scheduled job
- **Where:** `src/app/api/cron/ach-bank-watch/route.ts`; `src/lib/platform/job-watch-core.ts:86` · `oldFeeds`; `src/lib/platform/job-watch-store.ts:53` · `loadBusinessFeeds`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The card feed updates only when someone presses refresh.
- **Why it matters:** A forgotten refresh leaves a gap in the card history.
- **Recommendation:** Done: the morning bank job refreshes every connection that holds a business account, the card included. Done: Platform health shows when each one last updated, and the daily email warns after 3 days.
- **Status:** FIXED: refreshed every morning

### GW-049 — Two $35,000 tax payments look like personal estimated tax
- **Where:** `src/lib/accounting`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** They were paid from the store account in 2026.
- **Why it matters:** An S corporation shareholder's own tax is a draw, not a store expense.
- **Recommendation:** Book to 41000 once the owner confirms.
- **Status:** OPEN

### GW-050 — Building bills are paid by the store for the landholding company
- **Where:** `src/lib/accounting`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** Question answered by the owner 12/25: PSE, Astound and Waste Management belong to the landholding company; the store pays them.
- **Why it matters:** See GW-096.
- **Recommendation:** Fix GW-096.
- **Status:** SETTLED (decision made; build is GW-096)

### GW-052 — S corporation papers are missing from the system
- **Where:** `src/lib/accounting/s-corporation-year-core.ts`. Fix card: `bible/22-taxes.md`.
- **What:** Election letter, retained earnings detail and Form 7203 for each shareholder.
- **Why it matters:** Basis decides whether draws are taxed.
- **Recommendation:** Nothing in code.
- **Status:** OPEN (owner)

### GW-053 — Accessory purchases never reach the ledger
- **Where:** `src/lib/accounting/sage-alignment-core.ts`; `src/lib/accounting/ledger-census-data.ts`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Accessories are sold with a cost, but buying them does not add to the accessories inventory account.
- **Why it matters:** The account is negative and accessory profit is unreliable. Accessories are the one line 280E may not touch, so the cost is worth recording well.
- **Recommendation:** Use the existing vendor bill door for accessory suppliers. Or book the card purchase to accessories inventory when the vendor is a known supplier.
- **Status:** FIXED (GW-053 slice): an accessory invoice drafts its bill (inventory Dr, A/P Cr), payments clear it incl. shop card 7977, Books Health lists invoices with no bill and stock added by hand

### GW-055 — No backup has ever been restored to prove it works
- **Where:** `docs/audit`. Fix card: `bible/25-jobs-and-operations.md`.
- **What:** Backups exist at Supabase but have not been tested.
- **Why it matters:** WAC 314-55-087 asks for five years of records.
- **Recommendation:** Restore one backup to a separate project, count the rows of 10 tables, note the time it took.
- **Status:** OPEN

### GW-056 — Reports did not open down to the entry behind a number
- **Where:** `src/app/admin/books`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** Statement lines now open their entries (PR #2041). Attaching receipts waits for PR #2042 and migration 0393.
- **Why it matters:** Every number should lead to its paper.
- **Recommendation:** Merge #2042 after the owner runs 0393 or turns off automatic deploys.
- **Status:** PARTLY FIXED (PR #2041; #2042 waiting)

### GW-057 — Payroll summary, payroll taxes and employer cost reports were missing
- **Where:** `src/lib/accounting/reports/report-catalog.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Built in PR #2041.
- **Why it matters:** Sage has them.
- **Recommendation:** Check them against the first run.
- **Status:** FIXED (PR #2041)

### GW-061 — The system description has no accounting chapters
- **Where:** `docs/audit/bible`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** The LCB expects records to be kept and explained for five years (WAC 314-55-087).
- **Why it matters:** An examiner may ask how a number is made.
- **Recommendation:** After the fixes, write a 10-page 'How our books work' for an examiner.
- **Status:** OPEN

### GW-069 — A CCRS week is marked clean while rows were held back
- **Where:** `src/lib/compliance/ccrs-week-store.ts:121` · `resolveWeek`; `src/lib/compliance/ccrs-batch.ts:1180` · `E41_LEDGER_WITHHELD`. Fix card: `bible/24-ccrs-audit.md`.
- **What:** The week's status comes from the state's error file. Rows we never sent do not appear there, so the week shows 'clean'. `total_records` also does not match the rows filed.
- **Why it matters:** This is why GW-068 went unnoticed for seven weeks.
- **Recommendation:** Store rows built, filed, held (count and dollars) and excluded with reasons on the week row. Show the week as 'Submitted, 243 rows held' until held is zero. Add the weekly tie-out to the CCRS page and to Books Health.
- **Status:** FIXED (PR #2048, merged in #2054)

### GW-078 — Inventory corrections never reach the ledger
- **Where:** `src/lib/inventory/disposition.ts`; `src/lib/accounting/sage-exports.ts`; `src/lib/accounting/sale-posting-service.ts`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Count corrections, shrink, damage, returns to stock and destruction change the shelf but post no entry.
- **Why it matters:** The inventory account drifts away from the shelf with every correction, and shrink is missing from cost of goods, which is the one thing 280E lets the store deduct.
- **Recommendation:** Post an entry per adjustment: inventory against a shrink cost account in COGS. Reuse the category map that sale posting uses. Import repairs belong to opening inventory (GW-038), not to shrink. Separate them by reason. Start at 1/1/2027; do not backfill 2026 one by one. The 12/31 count replaces them.
- **Status:** FIXED. From 1/1/2027 each morning's job drafts one entry per finished day for shrink, damage, theft, destruction and count corrections: 60810 against the lot's inventory account. Paid samples and vendor returns are named and left out. 2026 is not backfilled.

### GW-083 — Managers and read-only logins can open financial reports the owner reserved for himself
- **Where:** `src/lib/auth/roles.ts:72` · `reports.view`; `src/app/admin/reports/benchmarks/page.tsx`; `src/app/admin/reports/cogs/actions.ts`; `src/app/admin/reports/actions.ts`. Fix card: `bible/15-access.md`.
- **What:** The books screens are owner-only and correct (71 screens call requireBooksAccess). The older reports under /admin/reports use the permission `reports.view`, which owner, admin, manager and readonly all hold. Those pages include cost of goods, net income, taxes owed, benchmarks and AI cost.
- **Why it matters:** The owner decided on 2026-08-17 that financials are owner-only and that an admin may only pay vendors and employees. Two doors to the same numbers have different locks.
- **Recommendation:** Done 12/25: cost of goods (page, actions and CSV export), net income and the AI briefing need financials.view, which only an owner holds. The tabs are hidden from everyone else. Left open on purpose: taxes owed, sales tax and excise stay on reports.view because the owner decided that earlier (D183). Done 12/25, owner decision: benchmarks (page and export), forecast (page and AI outlook) and AI cost are owner only. Tabs, menu row and links are hidden from everyone else.
- **Status:** FIXED: cost, income, benchmarks, forecast and AI cost are owner only

### GW-084 — Any staff login can start the scheduled jobs
- **Where:** `src/app/api/cron/coa-trust-all/route.ts:27` · `authorize`; `src/app/api/cron/ach-notice-mail/route.ts:40` · `authorize`; `src/app/api/cron/ach-funding-8am/route.ts:51` · `authorize`. Fix card: `bible/15-access.md`.
- **What:** Each of the 24 cron routes accepts either the cron secret or ANY active staff session. The second path was meant for a manual 'run now'. It does not check the role. POST does the same as GET.
- **Why it matters:** A budtender's or content editor's login can start jobs that send bank notices, sync the ATM, trust lab results or resend CCRS mail. Most are safe to repeat, but the audit trail would say 'cron'.
- **Recommendation:** Done 12/25: all 24 job routes take the secret, or an owner or admin login. A manager or budtender login is refused. Done 12/25: a job started by hand writes an audit row with the person who started it. Done 12/25: the secret is compared in constant time.
- **Status:** FIXED 12/25

### GW-085 — Public forms have no speed limit in the code
- **Where:** `src/app/api/orders/route.ts`; `src/app/api/loyalty-signup/route.ts`; `src/app/api/unsubscribe`; `src/app/api/announcer`; `src/app/api/estimator/route.ts`; `src/app/api/vitals`; `src/app/api/clicks`; `src/lib/security/pin-throttle-store.ts`. Fix card: `bible/15-access.md`.
- **What:** Anyone on the internet can post to these routes as fast as they like. PIN entry has a proper throttle; these do not.
- **Why it matters:** Fake orders would hold real stock and fill the order screen. Sign-ups would fill the loyalty list. Each request costs money at Vercel and Supabase.
- **Recommendation:** Check Vercel Firewall first. A rule there may be enough and costs no code. Otherwise reuse the pin-throttle-store pattern with a scope per IP and route. Limit orders tightly (for example 5 in 10 minutes per phone and IP), counters loosely.
- **Status:** OPEN

### GW-087 — Sick leave requests and the inbound email log can be read by any signed-in account
- **Where:** `supabase/migrations/0198_sick_leave_and_garnishments.sql:97` · `sick_leave_requests`; `supabase/migrations/0062_inbound_email_log.sql:1` · `inbound_email_log`. Fix card: `bible/16-database.md`.
- **What:** Both have a read policy for `authenticated`, which means any account in the login system, not only active staff.
- **Why it matters:** Sick leave reasons are private employee information. The email log holds vendor and state mail.
- **Recommendation:** Change both to is_manager() (or the employee's own row for sick leave). Search every policy for `auth.role() = 'authenticated'` or `to authenticated using (true)` and list each with a reason.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-090 — A drawer that closes below its starting float is never booked
- **Where:** `src/lib/accounting/register-cash-journal-core.ts:286` · `TILL_CLOSE_COUNT_ZERO`; `src/lib/accounting/register-cash-journal-core.ts:303` · `floatLowByMinor`. Fix card: `bible/18-drawers-and-cash.md`.
- **What:** The close entry is refused when the count is under the float, and nothing tells the owner that the day has no entry.
- **Why it matters:** Two days are missing from the cash accounts.
- **Recommendation:** Done: a close below the float is booked. Only the drops reach the vault, the till account ends at the counted cash, over/short is counted minus expected. Over $5.00 it waits as a draft, as before. Done: a count of exactly $0.00 with a float is refused and says to correct the count. Books Health already lists both days (Every drawer close is in the books). Owner: correct the 11/1 count, then press Send to the books on both drawers. Still by hand: a top-up of a low drawer from the safe needs its own entry; Float came from vault books the whole float, not the difference.
- **Status:** FIXED 12/25

### GW-091 — Staff tabs are booked as cash received, and paying one posts nothing
- **Where:** `src/lib/pos/employee-loan-store.ts:147` · `settleEmployeeLoan`; `src/app/admin/staffing/employee-tabs/actions.ts:36` · `settleLoanAction`; `src/lib/accounting/staff-tab-posting-service.ts:114` · `postTab`. Fix card: `bible/18-drawers-and-cash.md`.
- **What:** A purchase on a staff tab is a completed sale, so the ledger puts the total in the till. No cash was received. Marking the tab paid only changes its status.
- **Why it matters:** Till cash is overstated and there is no record in the books that the employee owes the store. A tab taken from wages would also need written permission (GW-102).
- **Recommendation:** A tab sale debits 12100 Employee Advances Receivable, not the till. Cash paid on a tab goes to the safe (10100). Forgiven goes to 71070. Taken out of pay credits 12100 inside the payroll entry. Voiding an unpaid tab sale hands back no cash and cancels the tab. A return waits until the tab is paid. Tabs sold before the fix move from till cash to 12100 with the button on Employee Tabs, or docs/sql/gw091_staff_tabs_to_receivable.sql. Books Health compares the list with the books.
- **Status:** FIXED (PR #2047, merged in #2054)

### GW-093 — Seventeen returned items have waited for destruction since 11/2
- **Where:** `src/lib/inventory/destruction-lot-status-core.ts:50` · `OPEN_DESTRUCTION_STATUSES`; `src/lib/inventory/disposition.ts:188` · `pending_quarantine`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Returns marked 'destroy' create a destruction record that starts in quarantine. No one has moved any of them on.
- **Why it matters:** Marijuana waste must be recorded and made unusable under WAC 314-55-097. Items that sit unfinished look like missing product.
- **Recommendation:** Add a count of overdue destructions to the daily owner list. Show the exact next step on each one.
- **Status:** FIXED 12/26/2026 (branch destroy-queue): the Admin home page counts destructions waiting 7 days or more (a store reminder; WAC 314-55-097 sets no number of days), every open one shows its next step and days waiting, none can fall off the list, and several done together are recorded with one form

### GW-094 — The system adds units to sell more than the shelf count
- **Where:** `src/lib/accounting/sale-posting-service.ts:45` · `AUTO_TOP_UP_NOTE`; `src/lib/accounting/sale-posting-service.ts:678` · `findTopUpLot`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** When a sale is larger than the lot's count, the system adds the missing units so that the sale can go through (owner decision D261). Each top-up is inventory nobody received.
- **Why it matters:** Cost of goods includes units with no purchase behind them. In CCRS a lot can be sold for more than it held, which the state can see (one lot: 16 sold from 15).
- **Recommendation:** Keep selling (owner rule). Treat each top-up as a question: open a count task for that lot the same day. On the correction, post the cost difference to shrink, so the total cost can never exceed what was bought. Report top-ups by vendor and by receiver. Repeats mean a receiving mistake.
- **Status:** FIXED. A product sold past its lot is proposed for a count (Audits, Exceptions) until it is counted, its added cost comes back out of cost of goods from 1/1/2027, and Counts lists the added units by vendor.

### GW-095 — A few vendor bills do not match their invoices
- **Where:** `src/app/admin/books/drafts/actions.ts`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Receipts and bills agree in total, but four differ from the paper.
- **Why it matters:** A bill entered too high overpays the vendor; one too low is chased later.
- **Recommendation:** At receiving, make the printed total a required field and show the difference before posting.
- **Status:** FIXED for new deliveries; two past bills need the owner

### GW-097 — Personal charges on the business card have no rule
- **Where:** `src/lib/accounting/vendor-rule-core.ts:271` · `isPersonalRule`; `src/lib/accounting/expense-classification-core.ts:174` · `RULE_OWNER_DRAW_ACCOUNT`; `src/components/admin/books/RecordBankExpensesPanel.tsx`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The owner confirmed that two payees on the business MasterCard are personal. They must go to owner draws (41000). One charge can be sent to draws by hand today (codeOneBankLine). There is no way to say 'always personal', so each new one waits.
- **Why it matters:** Personal costs in business expenses are one of the first things an examiner looks for.
- **Recommendation:** Done: 'Always personal' on a bank or card line opens the rule form ready to save. The rule lives in the database, not in code. Done: the entry says 'Personal (owner draw)' instead of the payee's name. Done: a personal rule never posts by itself. Each charge waits in Drafts.
- **Status:** FIXED: one press on the line, then a saved rule

### GW-098 — Card refunds have nowhere to go
- **Where:** `src/lib/accounting/bank-expense-core.ts:130` · `isCardRefund`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The expense door accepts only money going out. A refund on the card is refused.
- **Why it matters:** Expenses stay too high and the card can never reconcile.
- **Recommendation:** Done: a refund on a card debits the card and credits the payee's expense account. No rule: pick the account by hand like any charge. It always waits as a draft. Money coming into a bank account is still refused here; it can be a deposit or a loan. Not done: linking to the original purchase. The draft says to check that both went to the same account.
- **Status:** FIXED 12/25

### GW-099 — Paper checks cannot be matched to the bills they pay
- **Where:** `src/lib/accounting/vendor-payment-service.ts:74` · `draftVendorPayment`; `src/lib/accounting/vendor-payment-service.ts:50` · `listVendorPaymentsForBooks`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The vendor payment door books payments made in the app. The store pays most vendors by check from Sage, so there is no payment record. The door also dates a payment by when it was typed, not by the check date.
- **Why it matters:** Unpaid bills in the books will show about $178,000 as still owed, most of it already paid.
- **Recommendation:** Add 'this check paid these bills' to the bank line: pick the vendor, tick the bills, post to accounts payable. Checks for bills before 11/1 go to the opening payables balance. Date the entry by the check date, or the clearing date if unknown. Never by created_at. Import the Sage check register once to fill the payee for the 115.
- **Status:** FIXED (PR #2077); payments typed on the print-checks page are still dated by the day they were typed, and none exist yet

### GW-100 — The WA Cares exemption is ignored
- **Where:** `src/lib/payroll/pay-run-core.ts:644` · `employeeClaimsWaCaresExemption`; `src/lib/payroll/pay-run-core.ts:643` · `waCaresExemptionApprovalDocumentId`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The pay run always passes 'no exemption', even if one is recorded on the employee.
- **Why it matters:** 0.58% would be taken from someone the state has exempted, and must be paid back.
- **Recommendation:** Read the exemption and its approval document from the employee record and pass them in. The engine already handles them.
- **Status:** FIXED (PR #2045)

### GW-101 — Corporate officers may not be covered by state unemployment, and there is no setting for it
- **Where:** `src/lib/payroll/payroll-withholding-core.ts:1343` · `computeFutaForPeriod`; `src/lib/payroll/pay-run-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** RCW 50.04.165 says officer services are not covered employment unless the company elects to cover all officers under RCW 50.24.160. The app always charges SUTA.
- **Why it matters:** The company could pay and report state unemployment tax for officers who are not covered, or owe a written notice it never gave.
- **Recommendation:** Add an officer flag and an 'elected coverage' setting with a document. If not elected: no SUTA for officers. FUTA still applies, and the credit rules for uncovered wages were checked in the 2026 Form 940 instructions (line 10 worksheet).
- **Status:** FIXED IN CODE (GW-101 slice, 0409): ready for ESD's answer

### GW-102 — Holiday pay, bonuses, tips, tab deductions and other voluntary deductions cannot go on a paycheck
- **Where:** `src/lib/payroll/pay-run-core.ts:220` · `PayRunEmployeeInput`; `src/lib/payroll/pay-run-store.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Gross pay is worked hours times rate. There is no input for other earnings or deductions, and tips are not included in FICA or W-2 wages.
- **Why it matters:** A December bonus or a tab paid by payroll would have to be handled outside the system, so it would be missing from W-2s.
- **Recommendation:** Add typed earning and deduction lines (taxable or not, in overtime or not). Washington limits what may be deducted from wages. Keep a written authorization, signed BEFORE the deduction, for a lawful purpose and for the employee's benefit (WAC 296-126-028, opened 12/25; its example is goods bought from the employer). Done 12/25: staff tabs older than the set number of days come out of the paycheck by themselves, only with the written permission saved at the register, whole tabs only, never more than the check. Done 12/25: the owner adds a gift bonus, an earned bonus or holiday pay on the Pay Run (0397). Each joins gross once, so taxes, the books, the W-2, the pay statement and the state hours all see it. An earned bonus adds the extra overtime half (29 CFR 778.209(b), 778.110(b)). Done 12/25: cash tips can be taxed on the paycheck when the owner turns it on (GW-154). Still open: other voluntary deductions such as health insurance, and an earned bonus for longer than one pay period.
- **Status:** PARTLY FIXED (PR #2053, #2054, and the tip switch GW-154): tabs, bonuses, holiday pay and tips done; other deductions open

### GW-103 — The W-2 Social Security check only works for 2026
- **Where:** `src/lib/payroll/form-w2-core.ts:863` · `box4CeilingCentsFor`; `src/lib/payroll/ytd-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** `box4CeilingCentsFor` returns null for any year except 2026, so the over-withholding check is skipped for 2027. The year-to-date code also defaults to the 2026 wage base.
- **Why it matters:** The first W-2s this system makes will be for 2027, without that safety check.
- **Recommendation:** Derive the limit from the rates registry for the year asked for. Remove the 2026 default in ytd-core. Make the year required.
- **Status:** FIXED (PR #2045)

### GW-104 — The first payroll cannot run yet: setup data is missing
- **Where:** `src/lib/payroll/pay-run-store.ts`; `src/lib/payroll/rate-notice-core.ts`; `src/lib/payroll/payday-ready-core.ts:56` · `paydayItems`; `src/lib/payroll/payday-ready-store.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Bank details, W-2 names, and the 2027 L&I, ESD and paid family leave rate notices are not entered.
- **Why it matters:** Pay date is 1/8/2027.
- **Recommendation:** Done 12/25: the Pay Run screen opens with a checklist for the next payday. It says what is done, what stops the run and what can wait, and names each person. No change to the pay run itself: it refuses correctly.
- **Status:** PARTLY FIXED 12/25: the checklist is built, the data still has to be typed in

### GW-105 — Long shifts show almost no meal breaks, and some punches are clearly wrong
- **Where:** `src/lib/payroll/timesheet-core.ts:453` · `computePeriodHours`; `src/lib/payroll/timesheet-core.ts:165` · `LONGEST_PUNCH_MINUTES`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Employees rarely clock a meal break. Some shifts were never clocked out and run for more than 15 hours.
- **Why it matters:** WAC 296-126-092 requires a 30-minute meal period on shifts over five hours. Without a record, the employer has to prove it was given, and missed meals must be paid.
- **Recommendation:** Warn the employee and manager at 4.5 hours, unless the person asked to work through lunch. Ask at clock-out: 'Did you get your 30-minute meal?' and store the answer, unless the person asked to work through lunch. Done 12/25: a punch or break longer than 16 hours stops that person's hours until a manager corrects it. Done 12/25: each person's request to work through lunch is recorded, with a form to sign (GW-155).
- **Status:** FIXED (GW-105 slice): a clock-out after more than 5 hours with no lunch needs a yes or no, kept on the punch; the register and Time Clock say when lunch is due

### GW-106 — An LIQ-1295 can be produced from sales that failed to load
- **Where:** `src/lib/compliance/excise-return.ts:129` · `computeExciseReturnForMonth`; `src/lib/compliance/excise-return.ts:441` · `logExciseReturnBatch`; `src/lib/reports/tax.ts:343` · `readCannabisCategorySet`. Fix card: `bible/22-taxes.md`.
- **What:** If the orders query fails, the function adds a warning and carries on, so Box 1 is $0.00 and the return still builds and exports. The medical-exemption read ignores its error. `getTaxSettings` falls back to defaults without saying so. `logExciseReturnBatch` ignores a failed insert, so there may be no record that a return was exported.
- **Why it matters:** A zero or short return looks finished. The warning is text the owner can miss.
- **Recommendation:** Done 12/25: when any read behind a box fails, no form is made, the download and send buttons are off, and the page says why. It no longer says 'no sales' then. Done 12/25: the medical lines, license details, saved draft and cannabis category list now report a failed read. The state sales tax report and the CCRS sales file stop on a failed category list too. Done 12/25: a download with no saved record stops. A sent email whose record failed says it was sent and not to send it again. No change needed in getTaxSettings: its rates come from code, and a failed medical read already means 'not endorsed'.
- **Status:** FIXED 12/25

### GW-107 — The DOR figures do not subtract refunds, but the LIQ-1295 does
- **Where:** `src/lib/reports/wa-tax.ts`; `src/lib/compliance/excise-return.ts:129` · `computeExciseReturnForMonth`; `src/lib/compliance/taxes-owed-core.ts:100` · `buildTaxMonths`. Fix card: `bible/22-taxes.md`.
- **What:** The LIQ-1295 calculation subtracts returns (by the date of the return). The DOR sales tax and B&O figures do not, so the two returns for the same month start from different sales.
- **Why it matters:** The store overpays sales tax and B&O by a little each month, and the two returns do not agree with each other or with a ledger that books refunds.
- **Recommendation:** Subtract refunds in wa-tax.ts using the same reader the excise return uses. Do not write a second one. Date basis must match GW-074 (refund day). Show returns as their own deduction line, because the DOR return asks for deductions separately. A partial refund is NOT automatically deductible under WAC 458-20-278. Flag it for review.
- **Status:** FIXED (PR #2052, merged in #2054)

### GW-108 — No tax payment has ever been booked, so the tax liability only grows
- **Where:** `src/lib/accounting/excise-remit-service.ts`; `src/lib/accounting/wa-dor-service.ts:82` · `fileDorPayment`; `src/lib/accounting/wa-dor-service.ts:60` · `accrueBo`. Fix card: `bible/22-taxes.md`.
- **What:** The doors to book the LIQ-1295 payment, the DOR payment and the B&O accrual exist and are correct, but none has been used. The November LIQ-1295 has no payment confirmation number, and the door waits for one.
- **Why it matters:** The balance sheet shows every dollar of excise and sales tax since 11/1 as still owed, even after it is paid.
- **Recommendation:** No code change needed to use the doors. Enter the confirmation numbers and book them. Add a Books Health line: 'a filed return has no payment entry' after 5 days.
- **Status:** FIXED (PR #2078): Books Health names every excise and DOR payment due more than 5 days ago with no entry

### GW-110 — Four of the first seven CCRS weeks were uploaded late, and the on-time flag uses the wrong date
- **Where:** `src/lib/compliance/ccrs-week-store.ts:35` · `on_time`; `src/lib/compliance/ccrs-late-weeks-core.ts`. Fix card: `bible/24-ccrs-audit.md`.
- **What:** `on_time` is worked out from the day the owner pressed the button in our system, not the day the Sale file was uploaded. Two weeks that were on time are recorded as late.
- **Why it matters:** The record you would show an inspector is wrong in both directions.
- **Recommendation:** Use the upload time of the last required file for that week. Backfill the flag from stored upload times with a dry-run script in docs/sql. Remind on Saturday night and Sunday noon while the week is not uploaded.
- **Status:** FIXED (PR #2048, merged in #2054)

### GW-113 — Bank matching has a fixed start date and leaves out the credit card
- **Where:** `supabase/migrations/0189_bank_matching.sql:556` · `v_cutover`; `src/lib/accounting/bank-match-core.ts:398` · `LINE_IN_THE_SAND`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The database function has 2026-01-01 written in it, and it only accepts four cash accounts (10200, 10300, 10400, 10900). The Citi card account 33000 is not among them.
- **Why it matters:** The card can never be reconciled, although it holds many of the expenses.
- **Recommendation:** Read the date from gl_cutover_date(). Accept 33000 with the sign turned around, because a card is money owed. Same change in bank-match-core.ts, tested against the same cases.
- **Status:** FIXED; card statements have a screen on Bank, Reconcile

### GW-115 — The known unbooked bank lines since 11/1
- **Where:** `src/lib/accounting/bank-expense-service.ts:173` · `recordBankExpenseLines`; `src/lib/accounting/bank-expense-service.ts:435` · `alreadyExplained`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** Not a code fault: a worklist, so nothing is forgotten when the doors open.
- **Why it matters:** Each of these is a real transaction missing from the books.
- **Recommendation:** Work through the list with the owner after the fixes. `alreadyExplained` ignores whether the linked entry was reversed. After a reversal the line looks explained forever. Add the reversed filter its payroll twin already has.
- **Status:** OPEN

### GW-116 — Nobody is told when a scheduled job stops running
- **Where:** `src/app/api/cron/platform-health/route.ts`; `src/lib/platform/platform-health-store.ts`; `src/lib/platform/job-watch-core.ts:65` · `lateJobs`; `src/lib/platform/job-watch-store.ts:32` · `watchJob`; `supabase/migrations/0402_job_last_runs.sql`. Fix card: `bible/25-jobs-and-operations.md`.
- **What:** 24 jobs run daily or more often. None writes 'I ran'. The health email does not list them, and if the health job itself stops, no email looks like good news.
- **Why it matters:** ATM sync, CCRS mail, expired stock and bank notices could stop for weeks.
- **Recommendation:** Done: every job records when it last finished and when it last worked. Done: the daily health email and the Platform health page name a job that is late or keeps failing. The limits come from the schedule itself. Done: the reminders job checks the health job, so the health email stopping is noticed too. Optional: an outside monitor. If every scheduled job stopped at once, nothing inside the site could say so.
- **Status:** FIXED: late and failing jobs are named in the daily email

### GW-126 — Every staff login can read customer birthdays, patient numbers and the Sage upload summaries
- **Where:** `medical_exempt_sales` (database); `patient_auth_staff_all` (database); `sage_import_uploads_staff_read` (database); `sage_chat_messages_staff_read` (database). Fix card: `bible/16-database.md`.
- **What:** The read rule on 193 tables is 'any active staff', which includes the content editor and read-only roles. Most are shop data. These are not: `customers` and `orders` (birthdays), `loyalty_signups` (birthdays and unsubscribe tokens), `patient_authorizations` and `medical_exempt_sales` (patient numbers), `sage_import_uploads` and `sage_chat_messages` (the owner's accounting files and questions).
- **Why it matters:** Private customer and medical data should be seen only by people who need it. Accounting is owner only by your decision.
- **Recommendation:** In the GW-072 migration, give these tables narrower read rules: owner for the two Sage tables, manager for customers and medical. Check that no browser code reads them with the person's own login before narrowing. Review the full list of 193 in the same slice, using `coverage.csv` pass 1.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-127 — The security migration 0392 is live, but its file is not on the main branch
- **Where:** `supabase/migrations/0391_discard_draft.sql`; `docs/MIGRATIONS_TO_RUN.md`. Fix card: `bible/16-database.md`.
- **What:** Migration 0392 was run by the owner and is working. Its file exists only on the `attachments-1` branch, inside pull request #2042, which is on hold. The main branch stops at 0391.
- **Why it matters:** A database rebuilt from main, or a test copy made from it, would be missing the lockdown of employee data. The next person would also reuse the number 0392.
- **Recommendation:** Bring the 0392 file, its check script and its row in MIGRATIONS_TO_RUN.md to main in their own pull request, without 0393. It is written to be safe to run twice, so the automatic deploy (GW-066) would do no harm. Still, turn that switch off first.
- **Status:** FIXED (PR #2050, merged in #2054); its file reaches main with that PR

### GW-128 — Loans and equipment for the ATM or landholding company are booked to the store's bank account
- **Where:** `src/lib/accounting/loan-journal-core.ts`; `src/lib/accounting/fixed-asset-journal-core.ts`; `src/app/admin/books/loans/page.tsx`; `src/app/admin/books/fixed-assets/page.tsx`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The loan and fixed-asset screens let the owner pick any of the three companies, but the bank side is always account 10200 (the store's operating bank). A loan payment or purchase for the ATM business never touches its own bank, 10300. One for the landholding company credits a bank account that company does not have, and no 36000 entry shows that the store paid.
- **Why it matters:** The landholding company would show negative cash, the store's bank would not reconcile to the real one, and the amount owed between the companies would be missing. The building and its loan are where this matters most, because the landholding company's costs are the ones kept outside 280E.
- **Recommendation:** Choose the bank by company: greenway 10200, atm 10300. For landholding, draft two linked entries: store Dr 36000 / Cr 10200, and landholding Dr the loan, interest or asset / Cr 36000. Reuse the builder made for GW-096. Loan money received for landholding is the mirror image. Change the label 'From the bank (10200)' on the fixed-asset screen to name the account that will be used.
- **Status:** FIXED (PR #2051, merged in #2054)

### GW-129 — Two garnishments on one paycheck can take more than the legal limit
- **Where:** `src/lib/payroll/garnishment-core.ts`; `src/lib/payroll/net-pay-core.ts`; `src/lib/payroll/garnishment-store.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Each order is limited correctly by itself. When there are several, the only combined limit is the whole of disposable pay. So two ordinary creditor orders take 25% each, and two support orders can take the entire check.
- **Why it matters:** Federal law limits the total taken, not each order. The employer could owe the employee money that was wrongly withheld.
- **Recommendation:** Track the total taken so far on the check, and limit each later order to what its own combined limit leaves. Ordinary orders (creditor, consumer debt, student loan): nothing more once 25% or more has already been taken. Support: total taken may not pass 50% to 65%, as the order states. Count tax levies that come first toward the total, as example (i) in 29 CFR 870.11(b)(2) does. Read the Washington rules for several creditor writs and for child support before coding. They were not checked in this audit.
- **Status:** FIXED (PR #2045)

### GW-131 — L&I hours for a salaried person are not worked out until the owner picks a method
- **Where:** `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`; `src/lib/payroll/pay-run-salary-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** A salaried check has no hours from the time clock, so no L&I premium is worked out on it. The pay run says so on that person's line.
- **Why it matters:** L&I is charged on hours. WAC 296-17-31021(2) lets an employer report a salaried person's actual hours or an assumed 160 hours a month, but the choice is the employer's and must be used the same way all year.
- **Recommendation:** Record on the employee: not covered, actual hours, or 160 a month. Use it on the pay run and on the L&I quarterly report.
- **Status:** OPEN

### GW-132 — The Washington quarterly return refuses any quarter with a part hour in it
- **Where:** `src/lib/payroll/wa-quarterly-core.ts:601` · `buildWaQuarter`; `src/lib/payroll/wa-quarterly-store.ts:234` · `loadWaQuarter`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The return stops with a refusal when anybody's hours for the quarter are not a whole number. Real time punches almost never add up to a whole number.
- **Why it matters:** The first real quarter (due 4/30/2027) could not be built on that screen.
- **Recommendation:** Report each person's ESD hours rounded up to the next whole hour, the same as the upload file. Use the exact hours for the L&I premium until L&I's own rounding rule is confirmed on their form. Built 12/25: ESD hours are worked plus paid sick (WAC 192-310-040); L&I hours are worked only. Each person's quarter is rounded up once.
- **Status:** FIXED (PR #2046, 42544a6)

### GW-133 — Somebody who leaves in the middle of a pay period is left off that pay run
- **Where:** `src/lib/payroll/timesheet-store.ts:380` · `computeTimesheetForPeriod`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The timesheet read active employees only. When a person is marked as left, their hours from earlier in the same period disappear from the timesheet and from the pay run, with no message.
- **Why it matters:** RCW 49.48.010(2) (opened 12/25) requires the wages of a person who leaves to be paid at the end of the established pay period. Missing them is a wage claim.
- **Recommendation:** Include everyone who clocked in during the period, active or not. Read punches in pages so a busy period can never be cut short.
- **Status:** FIXED (PR #2046, 42544a6)

### GW-135 — The store site cannot take the newest Next.js security release until the register menu download is changed
- **Where:** `src/app/api/pos/menu/route.ts:128` · `gzipSync`; `tests/compliance/r74-s43-pos-menu-transport.test.ts:19` · `D264`. Fix card: `bible/15-access.md`.
- **What:** Next.js 16.4.5 fixes seven moderate problems, but from that version it removes the compression the register menu download adds itself. The iPads would then fall back to their old saved menu. A test holds the store site at 16.4.3 on purpose.
- **Why it matters:** Most of the seven are about cached pages being shown to the wrong visitor, and the store site does use that cache. An old menu on the iPads means wrong prices and stock.
- **Recommendation:** Send the register menu in pieces that fit without its own compression, prove it on one iPad, then take the newest 16.4 release.
- **Status:** OPEN

### GW-137 — A W-4 that could not be read stopped the headline but not the Post button
- **Where:** `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`. Fix card: `bible/21-payroll-audit.md`.
- **What:** When somebody's W-4 record failed to load, the page warned, but the check was still worked out and could be posted.
- **Why it matters:** The employer owes the federal tax it should have withheld. 26 CFR 31.3402(f)(2)-1 sets what to use when there is no valid W-4; a failed read is not that case.
- **Recommendation:** An unreadable W-4 is a stop on that person's check, by name.
- **Status:** FIXED (PR #2057)

### GW-140 — Hours are paid at today's rate, not the rate on the day worked
- **Where:** `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`; `src/lib/payroll/timesheet-core.ts:453` · `computePeriodHours`; `src/lib/payroll/timesheet-store.ts:380` · `computeTimesheetForPeriod`; `src/lib/payroll/pay-rate-core.ts:43` · `rateOnDay`; `src/lib/payroll/pay-rate-store.ts:70` · `saveRaise`. Fix card: `bible/21-payroll-audit.md`.
- **What:** There is one current rate per person. A raise in the middle of a period pays every day at the new rate. The pay record keeps the hire date as its start date, and an old rate gets no end date, so the day of a raise cannot be found later. Replacing a rate or a W-4 is two writes; if the second fails, the person has none.
- **Why it matters:** WAC 296-126-050(2)(a) requires the rates of pay to be kept three years. With two rates in one week, overtime uses their weighted average (29 CFR 778.115). An old pay statement worked out again shows the new rate.
- **Recommendation:** Payroll setup has a Raises section: a new rate and its first day. The old rate ends the day before and is kept (0398). Each hour is paid at the rate of its day. A shift over midnight is cut at midnight. Overtime in a week with two rates uses the weighted average. The minimum wage check and sick pay use the rate of that day. The pay statement prints each rate. A raise cannot start inside a payday already in the books. Approved hours it touches need approval again. The setup form saves the W-4 and pay record in one database step, and cannot change a rate that is on file. Pay statements are still worked out again from the punches. They stay the same because paid days cannot change, and a difference is called out on the page.
- **Status:** FIXED (PR #2060); live since 12/25

### GW-141 — A W-4 claiming exemption never ran out
- **Where:** `src/lib/payroll/pay-run-core.ts:130` · `chooseW4`; `src/lib/payroll/pay-run-core.ts:176` · `exemptW4LastDay`. Fix card: `bible/21-payroll-audit.md`.
- **What:** An exempt W-4 was used for good. Nothing asked for a new one each year.
- **Why it matters:** IRS Publication 15 section 9: an exempt W-4 lasts one year. Without a new one by February 15 the employer must withhold as single with no other entries, and owes the tax if it does not.
- **Recommendation:** After February 15 of the next year the pay run stops using it, withholds as single, and says so on the line. From January 1 the line asks for a new one.
- **Status:** FIXED (PR #2058)

### GW-142 — A holiday payday or a final check was refused by the bank file, with no way past it
- **Where:** `src/lib/payroll/payroll-guardrails-core.ts:37` · `CADENCE_DAYS`; `src/lib/payroll/payroll-guardrails-core.ts:157` · `evaluatePayrollGuardrails`; `src/lib/payroll/payroll-store.ts:652` · `generatePayrollNacha`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The bank file needed 14 full days between paydays, for the run and for each person, and nobody could override it. Paying a day early because of a bank holiday made 13. A final check a few days after a payday was refused too. It also demanded an uploaded Sage register even for a payroll this system worked out itself.
- **Why it matters:** RCW 49.48.010 requires final pay by the end of the pay period. A late payroll is a wage complaint. The rule was the owner's own fraud control, so it should be loosened with care, not removed.
- **Recommendation:** Two paydays that are both on the pay calendar may be as close as 10 days, so a holiday move passes. The same period twice, or an off-calendar payment, is still refused. The owner can release a final or corrected check for up to 3 people by typing a reason. The reason is kept with the bank file. A posted payroll this system calculated is its own source document. No Sage register is needed.
- **Status:** FIXED (PR #2058)

### GW-144 — The bank file screen could change what a calculated paycheck comes to
- **Where:** `src/lib/payroll/pay-run-persist-core.ts:252` · `achEditRefusal`; `src/lib/payroll/payroll-store.ts:446` · `savePayrollLines`. Fix card: `bible/21-payroll-audit.md`.
- **What:** On a payroll the system worked out, the bank file screen refused changes to gross, taxes and deductions but let the net be typed over.
- **Why it matters:** The bank would pay one amount while the books and the pay statement show another. It is also the easiest way for a dishonest person to raise one deposit.
- **Recommendation:** The net is refused too, unless it puts a wrong net back to gross less taxes and deductions. Bank details can still be changed there.
- **Status:** FIXED (PR #2057)

### GW-145 — The Washington quarterly return charged WA Cares on people the state has exempted
- **Where:** `src/lib/payroll/wa-quarterly-core.ts:601` · `buildWaQuarter`; `src/lib/payroll/wa-quarterly-store.ts:234` · `loadWaQuarter`. Fix card: `bible/21-payroll-audit.md`.
- **What:** GW-100 fixed the paycheck and the upload file. The quarterly total still used everybody's wages.
- **Why it matters:** The return would be higher than what was withheld, and the company would pay the difference. ESD's Employer Toolkit v26.1 (December 2026) page 19 leaves exempt employees out.
- **Recommendation:** Use the WA Cares wages saved on each pay line, which are zero for an exempt person.
- **Status:** FIXED (PR #2057)

### GW-146 — The Paid Leave upload stopped reporting wages above the Social Security limit
- **Where:** `src/lib/payroll/esd-upload-store.ts:184` · `buildEsdUpload`; `src/lib/payroll/esd-paid-leave-csv-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The GrossWages column carried the capped Paid Leave wages. Once somebody passed $192,300 the rest of their pay was left out.
- **Why it matters:** ESD's Toolkit v26.1 page 19: over the cap you 'must stop withholding premiums' but 'continue to report their wages'. WA Cares has no cap, so its premium would have been too low.
- **Recommendation:** Send all gross wages. ESD applies the cap itself.
- **Status:** FIXED (PR #2057)

### GW-150 — An owner's health premium had no screen, so it could not reach his W-2
- **Where:** `src/lib/payroll/form-w2-store.ts:601` · `loadW2s`; `src/lib/payroll/w2-identity-core.ts:65` · `checkPremium`; `src/lib/payroll/form-w2-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The W-2 reads an owner's company-paid health premium, but nothing could enter it or say which employee is an owner. An owner with a premium and no payday that year got no W-2. The HSA note said company HSA money is never taxable, which is wrong for an owner of more than 2%.
- **Why it matters:** A premium the company pays for an owner of more than 2% is pay in box 1, not in boxes 3 and 5. He can deduct it on his own return only if the company paid it and it is on the W-2 (IRS Notice 2008-1). Company HSA money for him is also part of his pay (IRS Notice 2005-8).
- **Recommendation:** A card on Payroll setup marks the owner and saves the yearly premium, with where the figure came from. It refuses a premium he paid himself. A W-2 is made for an owner with a premium even without a payday.
- **Status:** FIXED (PR #2059)

### GW-151 — The W-2 does not show overtime premium or cash tips in box 12
- **Where:** `src/lib/payroll/form-w2-core.ts:147` · `BOX_12_CODE_SPECS`; `src/lib/payroll/form-w2-store.ts:601` · `loadW2s`. Fix card: `bible/21-payroll-audit.md`.
- **What:** From 2026 the W-2 has two new box 12 codes: TT for the extra half of time-and-a-half, and TP for cash tips. Tips also need a job code in box 14b, and the old box 14 is now 14a. This system leaves box 12 empty and has no such codes.
- **Why it matters:** Employees use these figures to deduct overtime and tips on their own return (2026 IRS instructions for W-2 and W-3, codes TP and TT, box 14b).
- **Recommendation:** Done 12/25: each pay run saves the overtime premium and any cash tips it taxed. Done 12/25: the W-2 shows TT for the overtime premium, and TP for tips taxed on the paycheck. Neither goes on the W-3. Still open: box 14b, the job code for tips. It matters only once tips are taxed. Cannabis tips do not count for the tip deduction today, so the code would be 000 (91 FR 19026, opened 12/25).
- **Status:** PARTLY FIXED (with GW-154): codes TT and TP done; box 14b open

### GW-152 — The yearly unemployment return (Form 940) can never be finished on screen
- **Where:** `src/lib/payroll/form-940-store.ts:138` · `loadForm940`; `src/app/admin/books/form-940/page.tsx`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Form 940 stops until it has the state unemployment tax paid on time and late, the state taxable wages, the state rate, the credit reduction rate, the weeks with an employee, and whether each person is covered by the state. The page asks for them, but no screen saves them. The page only passes in the deposits and the quarters.
- **Why it matters:** The first return from this system is for 2027, due 1/31/2028. Without the state facts the 5.4% credit cannot be worked out, and the form stays unfinished.
- **Recommendation:** Fill in what the books already know: the state rate, state taxable wages, state payments by date, and weeks with pay. Give the few remaining facts a place to be typed and saved for the year: credit reduction, last year's figures, and who is not covered.
- **Status:** FIXED: the books fill in the form; the credit reduction and any other deposit are typed once a year (0408). State tax never paid now goes through the worksheet too.

### GW-153 — Schedule B (Form 941) refused to print in many ordinary quarters over a cent or two
- **Where:** `src/lib/payroll/form-941-schedule-b-core.ts:98` · `scheduleBLiability`; `src/app/admin/books/form-941/sheet/page.tsx`. Fix card: `bible/21-payroll-audit.md`.
- **What:** Line 7 of the 941 rounds each person's taxes on their own. Schedule B rounded once for the whole store. The two could differ by a cent or two, and the schedule then refused to print and called it a real disagreement.
- **Why it matters:** The daily tax sheet must match line 12 exactly. Without it, a semiweekly depositor's return is not complete.
- **Recommendation:** The store's share of the tax is now what line 12 leaves after the money withheld. That is allowed only up to one cent per person plus one. A bigger gap still refuses.
- **Status:** FIXED (PR #2063)

### GW-154 — Cash tips are tracked but never taxed on the paycheck, and staff have no monthly tip report to sign
- **Where:** `src/lib/payroll/tip-switch-core.ts:88` · `tipsForRun`; `src/lib/payroll/tip-switch-store.ts`; `src/app/admin/books/pay-run/TipSwitchCard.tsx`; `src/app/admin/staffing/tips/statement/page.tsx`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The drawer count records every tip. None of it reached payroll, the 941, the W-2 or the state reports. Staff signed a paper saying they report tips on their own 1040.
- **Why it matters:** Federal law has staff report tips of $20 or more a month to the store in writing by the 10th of the next month (26 USC 6053(a)). The store then withholds tax and pays its own 7.65% (26 USC 3102(c), 3111). A signed paper does not change that. The IRS can bill the store its 7.65% later (26 USC 3121(q)), and can charge staff half of the unpaid tax as a penalty (26 USC 6652(b)).
- **Recommendation:** Done: a switch on the Pay Run screen, with a start payday, a reason and a history. It starts off, and nothing changes while it is off. Done: when on, tips add to income tax, Social Security, Medicare and both unemployment taxes. They stay out of Paid Leave, WA Cares, gross pay and take-home pay. Done: when on, a pay run with a missing tip count stops. It never uses zero. Done: a monthly tip report on the Tip Tracker for each person to check and sign.
- **Status:** FIXED, OFF BY OWNER'S CHOICE: the switch is built and starts off

### GW-155 — Staff agreed to work through lunch, but nothing recorded who agreed
- **Where:** `src/lib/staffing/lunch-choice-core.ts:39` · `worksThroughLunch`; `src/lib/staffing/lunch-choice-store.ts`; `src/app/admin/staffing/lunch/page.tsx`; `supabase/migrations/0401_lunch_choices.sql`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The owner says all employees agreed to work through lunch. The agreement was only spoken, so every long shift showed as a missed lunch.
- **Why it matters:** Washington allows it when the employee and the employer both agree, and the employee can end it at any time. L&I recommends a written request (WAC 296-126-092; L&I policy ES.C.6.1 question 8). Without a record the store has to prove it from memory. The paid 10-minute rest breaks can never be given up (question 9).
- **Recommendation:** Done: a store switch and one choice per person, each with a first day, a note and a history. Both must be on. No choice can be made for past days. Done: only the owner can turn a lunch off. A manager can turn one back on, because that is the employee's right. Done: a request form for each person to print and sign. Done: the no-lunch warnings leave out people who asked, on all six screens. A lunch under 30 minutes and an open break still show. Pay is not touched.
- **Status:** FIXED: the switch is built and starts off
<!-- AUDIT-2026-12:END -->

---

## 🟡 Low

### GW-004 — PIN lookup scrypt-verifies against every active employee on each attempt
- **Where:** `src/lib/staffing/store.ts:117` (`getEmployeeByPin`), at `a61aa816`.
- **What:** Each PIN attempt loads ALL active employees with PINs and runs a
  ~25 ms scrypt verify per candidate until a match (hashed PINs can't be looked
  up by equality — this is inherent to salted hashing).
- **Why it matters:** At the store's scale (10 employees) worst case is
  ~250 ms — fine. It sets a scaling ceiling (100 employees ≈ 2.5 s per unlock)
  and each attempt costs server CPU. Not a problem before cutover; worth knowing.
- **Recommendation:** None needed now. If staff count ever grows large, add a
  non-secret bucketing hint (e.g. first digit stored separately) or move to a
  per-employee identifier + PIN model.
- **Status:** OPEN (accept as-is for current scale)

### GW-008 — Favorites persist writes localStorage inside a state updater, unguarded
- **Where:** `src/app/pos/SaleFlow.tsx:1899–1904` (`togglePin` in CartScreen), at `a61aa816`.
- **What:** Pinning/unpinning a favorite calls
  `window.localStorage.setItem(FAVORITES_KEY, …)` INSIDE the `setFavorites`
  functional updater. Two issues: (a) the write is not wrapped in try/catch, so
  a `QuotaExceededError` (or Safari private-mode write refusal) throws inside
  React's render/update path and can crash the cart screen mid-sale; (b) React
  updaters are expected to be pure — under StrictMode double-invocation the
  side effect runs twice (harmless here since the write is idempotent, but the
  same impure-updater pattern caused GW-003 in RegisterShell).
- **Why it matters:** Severity is low because the payload is tiny (a short
  array of variantIds), the write is idempotent, and a crash here loses no
  money — the queue and active-sale snapshot live elsewhere. But a thrown
  quota error during a sale would blank the register screen at the worst
  moment (and localStorage quota pressure is exactly the failure mode GW-001
  describes for the queue key on the same origin).
- **Recommendation:** Move the `setItem` out of the updater (e.g. an effect on
  `favorites`, or compute `next` before `setFavorites`) and wrap it in
  try/catch that degrades to "pin didn't stick" instead of throwing. Fix
  alongside GW-001/GW-003 as one "safe localStorage writes" slice.
- **Status:** FIXED (PR #641, same slice as GW-003) — exactly the
  recommended shape: `toggleFavorite` computes `next` BEFORE setState (pure
  updater gone), and the `setItem` is wrapped in try/catch that degrades to
  "the pin doesn't survive a restart" while the session keeps the pin from
  state. Completes the safe-localStorage-writes family (GW-001 PR #639,
  GW-003 this PR).

### GW-009 — Medical card validity and exempt-sale dates use the UTC day, not the store's Pacific day
- **Where:** `src/lib/medical/tax.ts:181` (`cardValidity` compares
  `expirationDate < new Date().toISOString().slice(0, 10)`),
  `src/lib/medical/store.ts:383` (`sale_date` stamped with the same UTC
  `toISOString().slice(0, 10)` pattern), `src/lib/orders/completion-gate.ts:178`
  (`saleDate` for the exemption plan built the same way), and
  `supabase/migrations/0040_medical_doh.sql:89` (`sale_date date ... default
  current_date`, which is the DB server's UTC day). All at `a61aa816`.
- **What:** The store operates on America/Los_Angeles time, but these four
  spots use the UTC calendar day. Between 4/5 PM Pacific and midnight Pacific,
  UTC is already "tomorrow." Two effects: (a) a medical card expiring TODAY is
  treated as already expired for evening sales (fail-safe: the patient loses
  the exemption a few hours early, never keeps it too long); (b) exempt-sale
  ledger rows for evening sales are stamped with tomorrow's date, so a sale
  rung at 6 PM Pacific on the last day of the month lands in NEXT month's
  medical ledger, LIQ-1295 excise return, and CCRS `RecreationalMedical`
  period.
- **Why it matters:** Severity stays Low because the drift direction is
  fail-safe for card validity (never honors an expired card) and the ledger
  drift is a boundary-day reporting-period wobble, not a money error — the
  amounts are correct, just occasionally attributed to the adjacent day. The
  returns/voids code already solved this exact problem with a Pacific-day
  helper, so the fix is a known pattern, not new invention.
- **Recommendation:** One small slice: introduce/reuse a `pacificDay()` helper
  (the same `Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" })`
  pattern the returns/void windows use) at all four spots. No backfill needed —
  historical rows are off by at most one day at period boundaries and the
  owner has not yet cut over.
- **Status:** FIXED (PR #650) — all four spots now use the store's Pacific
  calendar day via the repo's existing Intl-based helpers
  (`pacificDayKey`/`pacificToday` in `src/lib/reports/timezone.ts`):
  `cardValidity` compares against the Pacific day (pinned self-tests: a card
  expiring June 30 is honored at 7 PM Pacific June 30 — 02:00Z July 1 — and
  refused the next Pacific morning), `recordExemptSale` both validates AND
  now writes `sale_date` explicitly as the Pacific day (no longer relying on
  the DB default), and the completion gate's exemption plan uses
  `pacificToday()`. The 0040 `default current_date` is re-pointed at the
  Pacific calendar day by migration
  `0131_pacific_sale_date_default.sql` (idempotent; proved against a live
  Postgres 15; owner runs manually — belt-and-suspenders only, since the
  app now writes the date explicitly). Value-add (same family): the
  card-issuance validator and days-until-expiry math in
  `medical-authorization-core.ts` used the same UTC-day pattern and now use
  the Pacific day too. Exercised by TEST-PLAN T-168.

### GW-015 — Internal Sales/COGS/Customers/Analytics revenue uses "non-cancelled" orders, so never-completed and no-show orders count as revenue
- **Where:** `src/lib/reports/sales.ts:243`, `src/lib/reports/cogs.ts:341`,
  `src/lib/reports/customers.ts:188`, `src/lib/reports/analytics.ts:137–140`
  (all filter only `status !== "cancelled"`), versus the compliance reports
  which all require `status = "completed"` (e.g.
  `src/lib/compliance/excise-return.ts:123`, `src/lib/reports/wa-tax.ts`,
  `src/lib/compliance/ccrs-sales.ts`). At `41d908b3`.
- **What:** A website order that is placed but never picked up (`no_show`), or
  a POS-sync order stuck in `ready` because the completion gate refused it
  (an exception order carrying device-claimed totals), still counts toward
  gross revenue, AOV, COGS revenue, and customer classification on the
  internal dashboards.
- **Why it matters:** Internal-only — no regulator sees these tabs — but the
  owner's dashboard "gross" will not tie to the tax report's completed-basis
  gross, which invites confusion (and the exception-order case means an
  UNVERIFIED money header can leak into a chart). Low severity: no external
  filing is wrong.
- **Recommendation:** Either switch these reports to completed-only (matching
  `docs/PERIOD_BASIS.md`) or clearly label the basis on each tab and exclude
  `no_show`. Decide once, apply to all four.
- **Status:** FIXED (PR #652). Decided ONCE in a new pure module
  `src/lib/reports/revenue-basis.ts` (`isRevenueOrder` = completed-only;
  12 embedded self-tests + vitest mirror) and applied to all FOUR cited
  sites — sales.ts, cogs.ts, customers.ts (window filter AND the
  new-vs-returning history lookback), analytics.ts — PLUS forecast.ts,
  which the audit missed but had the identical pattern (full-repo sweep).
  Rationale: no online payment is captured, so a never-completed order
  never collected a cent. Day bucketing intentionally stays `placed_at`
  (operational basis) — only the STATUS filter changed; the dashboards'
  gross now ties to the tax report's completed basis on the status axis.
  UI labels updated ("Gross (completed orders)", chart subtitle, AI
  insights line); `docs/PERIOD_BASIS.md` + `docs/audit/bible/10-reports.md`
  rewritten to match. Manual test T-172.

### GW-016 — Two different grams-per-ounce constants live in the codebase (28 statutory vs 28.35 metric)
- **Where:** `src/lib/compliance/sales-limits-core.ts:28`
  (`GRAMS_PER_OUNCE = 28` — the WA statutory equivalence used for actual limit
  ENFORCEMENT), `src/lib/pos/variant-grams-core.ts:30` (also 28), versus
  `src/lib/medical/tax.ts:206–215` (medical limits computed as `3 * 28.35`
  etc.) and `src/lib/medical/purchase-limit-display-core.ts:13` (28.35,
  display-only conversion that rounds back to whole ounces), and
  `src/lib/compliance/employee-sample-core.ts:78` (28.3495). At `41d908b3`.
- **What:** WA rules define the recreational limit as 28 g = 1 oz, and the
  enforcement path correctly uses 28. The medical-limit table uses the true
  metric conversion 28.35, so a 3-oz medical allowance is enforced as 85.05 g
  rather than 84 g. The display helper divides by 28.35 and rounds, so the
  patient-facing ounce figures come out right either way.
- **Why it matters:** The recreational enforcement (the licence-critical path)
  is correct and conservative. The medical table's extra ~1 g per oz of
  headroom is defensible (DOH expresses medical limits in ounces, and 28.35 is
  the honest conversion) but the inconsistency is undocumented and a future
  editor could "fix" the wrong constant in the wrong direction.
- **Recommendation:** Keep both values but name them
  (`STATUTORY_GRAMS_PER_OUNCE = 28`, `METRIC_GRAMS_PER_OUNCE = 28.35`) in one
  shared module with a comment explaining which law uses which, and import
  from there everywhere. Pure refactor, no behavior change required (or, if
  the owner prefers maximum conservatism, use 28 in the medical table too).
- **Status:** FIXED (PR #650) — exactly the recommendation: new shared PURE
  module `src/lib/compliance/grams-per-ounce.ts` naming all THREE values
  (`STATUTORY_GRAMS_PER_OUNCE = 28` for WAC 314-55-095 limit enforcement,
  `METRIC_GRAMS_PER_OUNCE = 28.35` for the DOH medical-allowance table +
  display, `AVOIRDUPOIS_GRAMS_PER_OUNCE = 28.3495` for real measured
  weights) with a which-law-uses-which doc block, 9 embedded self-tests
  (pinning the exact values, the 84 g vs 85.05 g consequences, and the
  strictest-wins ordering) + vitest mirror. All five cited sites import
  from it, plus — sweep value-add — the four other hard-coded conversions
  the audit didn't list: `pos/transform.ts` (×2, feeds the limit engine),
  `specials/cart-discount.ts`, `promotions/discount-engine-core.ts` (all
  statutory 28), `compliance/ccrs-batch.ts` and `menu/card-cannabinoids.ts`
  (avoirdupois). Zero behavior change — pure naming refactor, verified by
  the untouched test suites. Exercised by TEST-PLAN T-169.

### GW-021 — Two admin search boxes interpolate the raw search term into a PostgREST `or(…ilike…)` filter without escaping
- **Where:** `src/lib/equipment/store.ts:138–139` (`const like = `%${opts.q}%``
  into `query.or(...)`) and `src/lib/loyalty/signups-store.ts:166–175` (same
  pattern across five columns). Contrast with the sites that DO sanitize:
  `src/lib/vendors/store.ts:54` (escapes `%`, strips commas),
  `src/lib/medical/sale-store.ts:59` (strips `%_,`), and
  `src/lib/purchasing/vendor-platform-store.ts:67,122` (`escapeLike`). At
  `184f6fca`.
- **What:** The term is embedded in PostgREST filter SYNTAX, so a comma,
  parenthesis, or `%` in the search box changes the filter grammar instead
  of being searched for. This is NOT SQL injection (Supabase parameterizes
  the SQL); the blast radius is a broken/over-broad filter or a
  pattern-complexity slowdown, behind a staff login in both cases.
- **Why it matters:** Searching equipment for `50%,off` or a loyalty signup
  for a name containing a comma returns wrong results or an error — a
  papercut, but the codebase already owns the fix.
- **Recommendation:** Reuse the existing `escapeLike` helper (or hoist it to
  a shared module) at both call sites.
- **Status:** FIXED (PR #649) — hoisted to ONE shared, self-tested module,
  `src/lib/supabase/postgrest-escape.ts` (`escapeLikeWildcards` /
  `escapeIlikeOrTerm` / `ilikeContains`; 18 embedded self-tests in the pure
  runner + vitest mirror `tests/compliance/postgrest-escape.test.ts`).
  Fixed the two cited sites (equipment assets, loyalty-signups queue) AND —
  a full-repo sweep found more — the same fix applied to customers search
  (`customers/store.ts`), returns order-lookup
  (`inventory/disposition.ts`), inventory-lots search
  (`inventory/store.ts`), non-cannabis products search
  (`noncannabis/store.ts`, `.ilike()` wildcards), and the loyalty
  email-match `.or()` (`signup-customer-store.ts`, `_` in an email is a
  LIKE wildcard). The three pre-existing local one-offs (vendors,
  medical sale registry, vendor-platform memory) were migrated onto the
  shared module so every search box now behaves identically. Exercised by
  TEST-PLAN T-166.

### GW-025 — Order notification email is sent blind: the Resend response status is never checked
- **Where:** `src/lib/orders/notify.ts:39` (`await fetch(RESEND_ENDPOINT, …)`
  with no `res.ok` check anywhere in the file), at `00ebb3dd`.
- **What:** `sendEmail` awaits the fetch but ignores the response. A 401 (bad
  key), 422 (unverified from-address), or 429 (rate limit) from Resend looks
  exactly like success — no log line, no error, nothing. Contrast: the
  newsletter/loyalty senders and the webhook ingest paths all inspect status.
- **Why it matters:** When order emails stop arriving, there is no signal
  anywhere to distinguish "env not configured" (deliberate silent skip) from
  "Resend rejected every call" (misconfiguration). Combined with GW-024 the
  whole notification path is a black box.
- **Recommendation:** Check `res.ok`; on failure log status + response body
  (Vercel logs) so misconfiguration is diagnosable. Optionally write a row to
  `order_events` so it is visible in the back office.
- **Status:** FIXED (PR #635, same slice as GW-024) — `sendEmail` now checks
  `res.ok` and returns a structured `EmailSendOutcome`
  (sent/failed/skipped + a compact `HTTP <status> — <body snippet>` detail
  via `describeSendFailure`, capped at 180 chars); it never rejects. The
  pure `summarizeNotifyOutcomes` (`notify-outcome-core.ts`, 16 embedded
  self-tests + vitest mirror) turns the outcomes into one diagnosable log
  line AND — the recommendation's "optionally" made mandatory — a
  plain-English warning written onto the order's back-office timeline
  (`order_events`, actor "system · email monitor") whenever a send FAILS.
  A failed STAFF alert gets the loudest note ("treat this page as the only
  alert") because that is the customer-at-the-counter case; legitimate
  skips (env not configured, guest without email) stay quiet. Exercised by
  TEST-PLAN T-006.

### GW-032 — Active filter chips are grey-on-grey whispers: the selected filter barely differs from the unselected ones
- **Where:** The chip pattern repeats on at least 5 list pages:
  `src/app/admin/orders/page.tsx:138–143` (active =
  `bg-[var(--admin-accent-soft)]` — a 14%-alpha tint),
  `src/app/admin/loyalty-signups/page.tsx:256`,
  `src/app/admin/reports/page.tsx:88`,
  `src/app/admin/reports/forecast/page.tsx:93,:137`,
  `src/components/admin/reports/ReportTabs.tsx:46` (active tab =
  `bg-[#7ed957]/15`). At `9f9880ba`.
- **What:** The ACTIVE state is a soft green tint on a dark surface —
  visible if you look for it, invisible at a glance. Owner asked for the
  brand colors to be USED, prominently. A wrong mental model of “which
  filter am I on” is also an error vector (staff acting on the wrong list).
- **Why it matters:** Selected-state prominence is bread-and-butter visual
  hierarchy: the current state of the screen should be its loudest fact.
- **Recommendation:** Active chip = SOLID brand green with black ink
  (`bg-[var(--admin-accent)] text-black`), inactive stays muted. Verified
  visually in the harness (`lens4-visuals/03-….png`) — the solid chip is
  unmissable without shouting. Same treatment for ReportTabs’ active tab.
- **Status:** FIXED (PR #656) — the recommendation implemented exactly: on
  every cited site the ACTIVE chip/tab is now a SOLID brand fill with black
  ink (`bg-[var(--admin-accent)] text-black`; the forecast horizon chips use
  the solid gold they already leaned on), inactive stays muted. Bonus, from
  the same owner feedback (“dark grey buttons look like part of the page”):
  the shared Button `neutral` variant traded its invisible dark chip for a
  soft ORANGE tint with an orange ring (solid orange on hover), and the
  in-table `CHIP_NEUTRAL` recipe now wears the brand gold tint — secondary
  actions read as buttons at a glance. Manual test T-176.

### GW-033 — List pages silently truncate at 200–500 rows with no count, no pagination, no “showing N of M”
- **Where:** `src/lib/orders/orders-store.ts:194` (`limit(filter.limit ??
  200)`), `src/lib/inventory/store.ts:48` (`limit(opts?.limit ?? 500)`),
  `src/lib/customers/store.ts:28` (500) — and the orders, inventory, and
  customers pages render whatever comes back with no total count or “more
  exists” indicator. Contrast: products DOES say “Showing first 300 of N”
  (`src/app/admin/products/page.tsx:426`) and vendors has real pagination
  (`src/app/admin/vendors/page.tsx:246`). At `9f9880ba`.
- **What:** Once the store passes ~200 orders or ~500 customers/lots, the
  oldest rows just stop appearing, with nothing telling staff the list is
  clipped. Search still works (it queries the DB), so the failure is subtle:
  “scroll to find it” quietly becomes “it isn’t there.”
- **Why it matters:** At real retail volume (hundreds of orders/week) this
  bites within the first month of cutover. The two good patterns (products’
  count line, vendors’ pager) already exist in-repo.
- **Recommendation:** Every list query returns `{ rows, total }`; every list
  page shows “Showing X of Y — refine or page” with URL-param pagination
  (`?page=2` — consistent with the URL-state architecture and GW-029’s
  back-links).
- **Status:** FIXED (PR #658). Server-side pagination on all three cited
  lists: new pure module `src/lib/admin/list-window-core.ts` (page clamping,
  0-based inclusive `.range()` windows, "Showing X–Y of Z" labels; 24
  embedded self-tests wired into the pure runner + a vitest mirror) and a
  shared `ListPager` server component in the ux kit. `listOrdersPaged` /
  `listLotsPaged` / `listCustomersPaged` return `{ rows, total }` via
  `count: "exact"` + `.range()`, and the orders, inventory, and customers
  pages fetch the requested `?page=` window, clamp-and-refetch stale
  past-the-end pages, and render an exact count line plus Prev/Next pagers
  (top and, when multi-page, bottom). Filter/search params are preserved in
  page links; changing a filter resets to page 1.

### GW-027 — The register promises "manager reviews in the back office" for REJECTED rows, but no back-office page shows them
- **Where:** Register status bar copy `src/app/pos/RegisterShell.tsx:2225`
  ("N rejected — manager reviews in the back office"); rejected rows are kept
  only in THAT device's localStorage queue (`applyAcks` keeps non-durable acks,
  `src/lib/pos/register-client-core.ts:83–125`); the admin exception queue
  reads only server-side ledger rows with `status='exception'`
  (`src/lib/pos/sync-store.ts:1087,1107,1130`;
  `src/app/admin/registers/exceptions/page.tsx`). At `00ebb3dd`.
- **What:** "Rejected" means the server refused the event BEFORE it entered
  the ledger (bad envelope, unknown device, schema missing). Those rows never
  exist server-side, so the back office cannot list them — the only place they
  are visible is the register's own status bar and banner. The UI copy tells
  staff a manager will see them in the back office, which is not true; a
  manager must physically go to that iPad.
- **Why it matters:** A persistent rejected row (e.g. after a device re-bind
  problem, GW-002) can sit unnoticed on one device while everyone believes the
  back office has it. The data itself is safe (kept on-device, GW-001 caveat
  aside) but the review workflow the copy promises does not exist.
- **Recommendation:** Either (a) soften the copy to "review on this register",
  or better (b) have the register report its rejected-row count/summaries
  through the existing heartbeat sync so the admin registers page can show
  "Register 2 has 3 rejected rows on-device."
- **Status:** FIXED (PR #653) — recommendation (b) implemented end-to-end,
  plus the copy fix from (a). A pure policy module
  (`src/lib/pos/rejected-report-core.ts`, 15 self-tests + vitest mirror)
  defines the report: `{ count, note }` where the note names the OLDEST
  rejected row's event type + reason (clamped to 300 chars). The register
  sends it with EVERY sync flush — including an empty-batch heartbeat when
  the count changes with nothing queued — and the sync route sanitizes it
  (bounded count, hostile input refused) and stamps it onto the device row
  (`pos_devices.rejected_count/rejected_note/rejected_reported_at`,
  migration 0132; the write is best-effort and tolerates the migration
  being unapplied). Admin → Register Activity now shows a "Rejected events
  on registers" section and the POS devices page shows a red panel per
  affected device. The register status bar now tells the truth:
  "N rejected — kept on this register; back office has been notified."
  Verified by T-173.

<!-- AUDIT-2026-12:START LOW, generated: edit bible/findings.json -->

### GW-045 — Two completed sales have no ledger entry ($76.20)
- **Where:** `src/lib/accounting/sale-posting-service.ts`; `src/lib/orders/orders-store.ts:1030` · `postSaleForOrder`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** GWY-73CCE8 ($51.20) was refused by the books and GWY-PMLA3F ($25.00) was never sent. The sale screen does not stop for a posting failure, which is right, but nothing retries it by itself.
- **Why it matters:** This is the entire difference in tie-out 1.
- **Recommendation:** Repost both on /admin/books/unbooked-sales. Add a daily retry of completed orders without an entry (the exception-retry job is the natural home).
- **Status:** FIXED (PR #2052, merged in #2054)

### GW-046 — The store's checking account pays a personal Visa
- **Where:** `src/lib/accounting`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The owner confirmed 12/24 it is personal.
- **Why it matters:** It must never become a business expense.
- **Recommendation:** Nothing. Keep as an owner draw.
- **Status:** NOT-A-BUG (owner confirmed: owner draw)

### GW-047 — The store's checking account pays Synchrony and Capital One
- **Where:** `src/lib/accounting`. Fix card: `bible/20-bank-and-cards.md`.
- **What:** The owner confirmed 12/24 they are personal.
- **Why it matters:** Same as GW-046.
- **Recommendation:** Nothing. Keep as owner draws.
- **Status:** NOT-A-BUG (owner confirmed: owner draw)

### GW-051 — Some purchases post without the owner's review
- **Where:** `src/lib/accounting/posting-service.ts`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** An accepted manifest posts its bill at once.
- **Why it matters:** This is how the owner asked it to work; the bill comes from the state's manifest.
- **Recommendation:** Keep. Show a weekly list of bills posted without review.
- **Status:** ACCEPTED-RISK

### GW-054 — About $31,000 of cost went through the wrong product group
- **Where:** `src/lib/accounting/sale-posting-service.ts`. Fix card: `bible/19-inventory-and-cogs.md`.
- **What:** Some lots are grouped differently when bought and when sold.
- **Why it matters:** Total cost of goods is right. Group margins are not.
- **Recommendation:** No work now, by owner decision. The 12/31 opening count by group resets it.
- **Status:** ACCEPTED-RISK

### GW-058 — The same small helpers are written more than once
- **Where:** `src/lib/accounting`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** Date and money helpers exist in several files.
- **Why it matters:** A fix in one place misses the others.
- **Recommendation:** Replace as files are touched. Do not do a big rewrite.
- **Status:** OPEN

### GW-059 — Finished code that nothing uses
- **Where:** `src/lib/accounting/period-close-core.ts`; `src/lib/accounting/basis-aaa-core.ts`; `src/lib/accounting/cogs-position-core.ts`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** These have tests but no screen or job.
- **Why it matters:** The owner paid for a close checklist and shareholder basis that he cannot open.
- **Recommendation:** Connect period-close-core to the close button (GW-119). Give basis a screen before the first 2027 draw. Delete cogs-position-core if the COGS screen replaced it.
- **Status:** OPEN

### GW-060 — A few display screens can still hide a failed read
- **Where:** `src/lib/reports`. Fix card: `bible/25-jobs-and-operations.md`.
- **What:** They show 0 or an empty list when the database read failed.
- **Why it matters:** A zero looks like a fact.
- **Recommendation:** Use the project's Loaded pattern: 'could not read' is not zero.
- **Status:** OPEN

### GW-062 — The merchandise company has no books here
- **Where:** `merch-site`. Fix card: `bible/22-taxes.md`.
- **What:** Greenway Merchandising LLC takes card payments on its own website.
- **Why it matters:** Its sales tax and B&O are separate from the store's.
- **Recommendation:** Separate set of books using the same engine, with its own company id.
- **Status:** OPEN (planned after the audit)

### GW-076 — The tax on a sale is worked out two ways that can differ by up to three cents
- **Where:** `src/lib/accounting/sale-journal-core.ts:67` · `roundingResidualCents`; `src/lib/orders/order-pricing-core.ts`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** The register rounds tax per line. The ledger rounds the whole order. Totals always match; the split between revenue, excise and sales tax can differ by up to 3 cents.
- **Why it matters:** The tax accounts will never tie to the penny to the receipts. The amount is trivial and goes both ways.
- **Recommendation:** Post the tax amounts the receipt printed instead of recalculating them, and keep the recalculation as a check with a 3 cent limit.
- **Status:** OPEN

### GW-089 — Some reference fields of a posted entry can still be edited, and three books tables can be emptied by the server key
- **Where:** `gl_guard_posted_journal` (database); `line_fingerprint` (database). Fix card: `bible/16-database.md`.
- **What:** The guard on posted entries protects amounts, date and status, but not source_ref, idempotency_key, assumption_note, intercompany_ref or line_fingerprint. The service role also has TRUNCATE on audit_logs, gl_journals and gl_journal_lines. Row triggers do not fire on TRUNCATE.
- **Why it matters:** Changing source_ref or the idempotency key would let the same sale post twice, or hide where an entry came from.
- **Recommendation:** Add the five columns to the immutable list. Revoke truncate on audit_logs, gl_journals, gl_journal_lines, gl_accounts and gl_periods from service_role; add a statement trigger that refuses TRUNCATE.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-092 — Many cash drops have no witness recorded
- **Where:** `src/lib/atm/atm-drop-match-core.ts:85` · `witnessPolicy`. Fix card: `bible/18-drawers-and-cash.md`.
- **What:** The witness is optional by policy and often left out.
- **Why it matters:** The witness is the main proof that a drop was really made.
- **Recommendation:** Owner sets the policy to required, or accepts the risk in writing here.
- **Status:** OPEN

### GW-111 — The website price estimator shows medical prices when its settings cannot be read
- **Where:** `src/app/api/estimator/route.ts:76` · `endorsed: false, exciseActive: false`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** If the settings read fails, the fallback says the store IS medically endorsed and the excise exemption is active. The normal path says the opposite, correctly.
- **Why it matters:** The store is not endorsed. A customer could be shown a price without excise that the store cannot give.
- **Recommendation:** Set both fallback values to false.
- **Status:** FIXED 12/25

### GW-114 — One half of an entry between two companies can be approved without the other
- **Where:** `src/lib/accounting/posting-service.ts:444` · `submitIntercompanyPair`; `gl_submit_intercompany_pair` (database); `src/app/admin/books/drafts/actions.ts:80` · `postDraftAction`; `src/app/admin/books/drafts/actions.ts:39` · `bulkPostDraftsAction`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** Creating the pair is safe: the database writes both drafts in one transaction. But the Drafts screen approves each entry by itself, and gl_post_journal does not look for the partner. If the second approval is refused or forgotten, one company has the entry and the other does not.
- **Why it matters:** The companies would then disagree about what they owe each other (tie-out 18).
- **Recommendation:** Approving one half approves both, in one database transaction. Discarding already works this way (0391); copy it. Reversing one half reverses both. Books Health: list any intercompany_ref whose halves have different statuses.
- **Status:** FIXED (PR #2050, merged in #2054); live since 12/25

### GW-117 — The Social Security wage limit defaults to 2026 when the year is not passed
- **Where:** `src/lib/payroll/ytd-core.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The year-to-date helper has `wageBaseCents = OASDI_WAGE_BASE_2026_CENTS` as its default argument.
- **Why it matters:** A forgotten argument in January gives last year's limit with no error.
- **Recommendation:** Make the year a required argument.
- **Status:** FIXED (PR #2045)

### GW-118 — One cannabis sale line is in no file and in no held list
- **Where:** `src/lib/compliance/ccrs-batch.ts`. Fix card: `bible/24-ccrs-audit.md`.
- **What:** One $40.00 line in the week of 11/08 has no lot on it, was not filed, and was not recorded as held.
- **Why it matters:** A dropped row should always leave a reason.
- **Recommendation:** Every sale line that is not written to a file must create a held row with a reason, including 'no lot'.
- **Status:** FIXED (PR #2048, merged in #2054)

### GW-119 — Smaller ledger points
- **Where:** `gl_reverse_journal` (database); `supabase/migrations/0172_gl_foundation.sql:206` · `locked`; `gl_close_period` (database). Fix card: `bible/23-ledger-and-reports.md`.
- **What:** (a) A second press of Reverse can leave a stray draft. (b) gl_reverse_journal has 2026-01-01 written in it instead of the cut-over date. (c) Periods can be 'closed' but the stronger 'locked' state is never set by anything. (d) Closing a period checks only for drafts, not for unposted sales, unreconciled banks or missing refunds.
- **Why it matters:** Month-end close is weaker than Sage's: it does not prove the month is complete.
- **Recommendation:** (a) Return the existing reversal. (b) Use gl_cutover_date(). (c) Set 'locked' after the tax return is filed; owner only; no reopening. (d) Connect the finished but unused period-close-core.ts checklist (GW-059) to the close button.
- **Status:** PARTLY FIXED (PR #2050, merged in #2054); the month checklist is not tied to the close button yet

### GW-120 — The books status page is out of date
- **Where:** `src/lib/accounting/ledger-census-data.ts`; `src/lib/accounting/ledger-census-core.ts`. Fix card: `bible/23-ledger-and-reports.md`.
- **What:** The census lists which money flows reach the ledger, written by hand. Several entries say PARTIAL or MISSING for things now built, or describe doors that never ran.
- **Why it matters:** The owner would read it as today's truth.
- **Recommendation:** Update the entries from chapters 17 to 23. Better: show the live count of entries per flow next to each one, so a door that has never been used says so.
- **Status:** OPEN

### GW-121 — Crypto prices are never saved
- **Where:** `src/lib/crypto/crypto-store.ts:589` · `price_asof`. Fix card: `bible/25-jobs-and-operations.md`.
- **What:** The update writes a column that crypto_balances does not have. The error is skipped, so the dollar value is not saved either.
- **Why it matters:** The crypto page shows no or old values. Not part of the store's books.
- **Recommendation:** Add the column by migration, or stop writing it. Do not skip the error.
- **Status:** OPEN

### GW-125 — The Leafly webhook key is stored without encryption
- **Where:** `src/lib/integrations/integration-credentials-store.ts:45` · `SECRET_COLUMNS`. Fix card: `bible/15-access.md`.
- **What:** The other integration keys are encrypted in the database. `leafly_hmac_key` was added later (migration 0225) and was never added to the list of secret columns.
- **Why it matters:** That key proves an online order really came from Leafly. Anyone who can read the row could forge orders. An admin login can read the row.
- **Recommendation:** Done: `leafly_hmac_key` and `leafly_order_integration_key` are in `SECRET_COLUMNS`. Reading accepts both forms. Save the integrations page once so the stored value is encrypted. Add a test that every key column in the row type is either in the list or named as not secret.
- **Status:** FIXED 12/25 (owner: press Save once on Integrations)

### GW-147 — Form 941 has no line for the extra Medicare tax on pay over $200,000
- **Where:** `src/lib/payroll/form-941-core.ts:286` · `fractionsOfCents`; `src/lib/payroll/form-941-store.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The pay run withholds the extra 0.9% correctly. The 941 has no line 5d, so the amount looks like a rounding error too large to accept, and the return refuses.
- **Why it matters:** It refuses rather than files a wrong figure, so it is safe, but the return cannot be finished in that quarter.
- **Recommendation:** Add line 5d: Medicare wages above $200,000 in the calendar year times 0.9%, and include it in 5e and in the line 7 comparison.
- **Status:** OPEN

### GW-148 — Some payroll screens hid a read that failed, or left out people who left
- **Where:** `src/lib/payroll/timesheet-store.ts:615` · `loadTimesheetProgress`; `src/lib/payroll/time-card-store.ts`; `src/app/admin/staffing/actions.ts`. Fix card: `bible/21-payroll-audit.md`.
- **What:** The timesheet progress panel hid a failed calculation. A failed read of a break reason was ignored. The time card page read active employees only and did not read in pages. The time clock treated a failed check for an open shift as no open shift, so it could have opened a second one. The bank file list treated a failed read as no file.
- **Why it matters:** A blank looks like 'nothing to do'. The pay run itself is not affected: it includes people who left (GW-133) and stops on a failed read.
- **Recommendation:** Each screen now says in words what it could not read. The clock refuses to punch until it can check for an open shift. Time cards include people who left but worked in the period, and read in pages. The search for a live bank file, and the list of payrolls, stop on a failed read.
- **Status:** FIXED (PR #2058)
<!-- AUDIT-2026-12:END -->

---

## 🔵 Hardening

### GW-005 — The durable PIN throttle depends on migration 0123; the fallback is materially weaker on serverless
- **Where:** `src/lib/security/pin-throttle-store.ts` (fallback posture),
  `src/lib/security/pin-hash.ts` (in-memory window), at `a61aa816`.
- **What:** When the `pin_throttle` table is missing (migration 0123 unapplied)
  or unreadable, the throttle falls back to a per-process in-memory window that
  is (a) **global, not per-device-scope**, and (b) **per serverless instance** —
  on Vercel, attempts landing on different lambda instances each get their own
  window, so the effective brute-force protection under fallback is much weaker
  than 5-per-60s.
- **Why it matters:** The design is sound (fallback ≥ legacy protection), but the
  REAL protection assumes 0123 is applied. There is no runtime signal telling
  the owner the durable throttle is active.
- **Recommendation:** Add "confirm migration 0123 applied" to the Cutover
  Checklist (owner applies migrations manually); consider logging one warning
  per boot when the durable table is missing so it shows in Vercel logs.
- **Status:** OPEN

### GW-006 — Device key rests in plaintext localStorage on the iPad
- **Where:** `src/app/pos/RegisterShell.tsx:97` (`LS_DEVICE`), at `a61aa816`.
- **What:** `gw-pos-device` holds the device key in the clear. This is a
  deliberate, reasonable PWA design (the key must survive restarts to work
  offline; there is no OS keychain in a web app), and the blast radius is
  bounded: the key only authenticates THIS device row, is scrypt-hashed
  server-side, and revocation/rotation kills it instantly.
- **Why it matters:** Anyone with unsupervised access to the iPad's browser
  context could copy the key and sync forged (but device-bound, envelope-
  validated) events from elsewhere until revoked.
- **Recommendation:** Operational, not code: run the registers in iOS Guided
  Access/single-app mode, keep iPads physically controlled, and rotate device
  keys if an iPad ever leaves the store's custody. Note for the Capacitor app:
  move the key into the iOS Keychain.
- **Status:** OPEN (operational mitigation; revisit at Capacitor packaging)

### GW-022 — CloudPRNT poll token is compared with plain `===`, not a constant-time compare
- **Where:** `src/app/api/cloudprnt/route.ts:75` (`if (provided === expected)
  return null;`). Contrast: every other secret comparison in the codebase
  uses `timingSafeEqual` (`src/lib/security/pin-hash.ts:17,47`, webhook
  verifiers). At `184f6fca`.
- **What:** The printer-poll endpoint authenticates the Star printer by a
  shared token; a plain string compare short-circuits on the first differing
  character, which in theory leaks match-length via response timing. The
  endpoint already fails closed in production when the token is unset (S-9),
  so this is a polish item, not a hole — practical exploitation over the
  open internet against a V8 string compare is largely theoretical.
- **Why it matters:** Consistency: the codebase's own standard is
  constant-time comparison for every bearer secret; this is the one
  stray site.
- **Recommendation:** Length-check then `timingSafeEqual` on the UTF-8
  bytes, same as `verifyPin` does.
- **Status:** FIXED (PR #649) — new shared helper `timingSafeEqualStr` in
  `src/lib/security/constant-time.ts` (length-check then
  `crypto.timingSafeEqual` over UTF-8 bytes, exactly the `verifyPin`
  pattern; empty/missing values never match; 14 embedded self-tests in the
  pure runner + vitest mirror `tests/compliance/constant-time.test.ts`).
  Applied at the cited CloudPRNT site AND at the one other stray `===`
  secret compare the sweep found: the inbound-email webhook token check
  (`src/app/api/webhooks/inbound-email/route.ts`). Exercised by TEST-PLAN
  T-167.

### GW-026 — A receipt print job that can never print retries forever every 2 minutes; `attempts` is counted but never capped, and the `failed` status exists but nothing ever sets it
- **Where:** `src/lib/printing/printer-store.ts:186–196` (claimNextJob
  re-claims any `printing` job stale >2 min), `:205` (`attempts:
  job.attempts + 1` — incremented, never checked), `:27–33` (`"failed"` in
  the status union), `:246` (cancelJob is the ONLY code that references
  `failed`, and only to read it). At `00ebb3dd`.
- **What:** The stale-reclaim is good design (a dropped confirmation doesn't
  strand the queue), but there is no upper bound. A poison job — e.g. a
  payload the printer rejects every time — is re-claimed every 2 minutes
  forever, and because claimNextJob takes the OLDEST job first, it sits at
  the head of the line blocking newer receipts behind it until someone
  manually cancels it from the staff UI.
- **Why it matters:** One bad job can quietly stall all receipt printing;
  the schema already anticipated the fix (`attempts` column since 0047,
  `failed` status in the type) — it's just never wired.
- **Recommendation:** In claimNextJob, when `job.attempts` reaches a cap
  (e.g. 5), set status `failed` instead of re-claiming, and surface failed
  jobs on the equipment page (cancelJob already handles them).
- **Status:** FIXED (PR #651). New PURE policy module
  `src/lib/printing/print-retry-core.ts` (MAX_PRINT_ATTEMPTS = 5,
  MAX_FAILS_PER_CLAIM = 10 per poll, `hasExhaustedPrintAttempts`,
  human-readable `retryCapNote`; 16 embedded self-tests + vitest mirror).
  `claimNextJob` now fails an over-cap candidate (status-guarded update to
  `failed` with the error note) and loops to the next candidate — bounded
  per poll — so a poison job can no longer block the queue. The Equipment
  printer tab surfaces failures: new "Failed" stat card, error note shown
  in the queue row, and a new audited `requeueJobAction` / `requeueJob`
  (failed → queued with attempts reset) alongside the existing cancel.
  Diagnostics copy updated to mention re-queue. Manual tests T-170/T-171.

### GW-028 — The 24-hour order "reservation window" is written but never read: nothing expires an order or releases its hold
- **Where:** `src/lib/orders/orders-store.ts:50` (24h
  `reservationExpiresAt` computed), `:65` (written); the only other
  reference in the entire codebase is the type declaration
  (`src/lib/orders/types.ts:75`). No job, query, or UI reads it. At
  `00ebb3dd`.
- **What:** Every website order stores a reservation-expiry timestamp, but
  no code ever consults it — orders never auto-expire, and marking a
  customer a no-show is a purely manual action on the admin orders page.
  The code comment honestly calls it a "soft reservation window: 24h
  advisory hold," so this is working as designed — but the design leaves
  stale `new` orders accumulating until staff clean them up.
- **Why it matters:** GW-015 already showed never-completed orders leak
  into internal revenue reports; stale unexpired orders are the feedstock
  for that. An owner reading the schema would reasonably believe a 24-hour
  auto-release exists when it does not.
- **Recommendation:** Either enforce it (the daily cron can flip `new`
  orders past `reservation_expires_at` to `no_show`/`expired` and note it in
  `order_events`) or drop the column to stop implying behavior that doesn't
  exist. Enforcing pairs naturally with the GW-015 fix.
- **Status:** FIXED (PR #654) — enforced. A pure policy module
  (`src/lib/orders/reservation-expiry-core.ts`, self-tested + vitest
  mirror) pins the rule: only orders still at `new` (never acknowledged)
  auto-expire; a broken/missing timestamp NEVER expires (fail-safe); the
  window stays 24h. `expireStaleReservations()` in orders-store runs on
  the existing daily cron (piggybacked like the GW-023 sweep) and closes
  qualifying orders as `no_show` through the full `setOrderStatus` path —
  lifecycle gate, GW-011 CAS (an order staff grab mid-sweep is skipped),
  a plain-English `order_events` note naming the machine actor, and the
  Task S-a loyalty-code release. Inventory is untouched by design (stock
  only decrements at completion, so an expired order holds nothing).
  Because no-shows are excluded from revenue since GW-015, expired orders
  can never pollute the money reports. The checkout confirmation now
  tells customers about the 24-hour hold. Verified by T-174.

### GW-034 — Brand colors are hard-coded as raw hex in ~82 class sites instead of the tokens, so a palette tune-up can’t happen in one place
- **Where:** Scripted sweep: 82 button/chip class strings hard-code
  `#7ed957`/`#ff7f00`/`#ffd700` instead of `var(--admin-accent)` /
  `var(--admin-orange)` / `var(--admin-gold)`; e.g.
  `src/app/admin/vendors/[id]/page.tsx:186,:393,:444`,
  `src/app/admin/products/[key]/page.tsx:98,:164,:284`,
  `src/components/admin/reports/ReportTabs.tsx:46`,
  `src/app/admin/loyalty-signups/page.tsx:256`. The tokens exist precisely
  so “change a value here, the whole product moves”
  (`src/app/globals.css:36–44`). At `9f9880ba`.
- **What:** Two sources of truth for the same green. If the owner ever
  tunes the palette (the light POS theme did exactly this — a deeper green
  `#178a5c` at `globals.css:169`), the 82 hard-coded sites won’t move.
- **Why it matters:** Maintainability of the beauty the owner wants: one
  knob, not eighty-three.
- **Recommendation:** Fold into the GW-030 sweep (same files, same lines):
  hex → token as each button is migrated.
- **Status:** FIXED (PR #657) — scripted repo-wide sweep: all 306 remaining
  raw-hex class sites across 54 admin files now use the tokens
  (`var(--admin-accent)` / `var(--admin-gold)` / `var(--admin-orange)`); the
  two ad-hoc hover shades (`#94e570`, `#e6c200`) became `hover:brightness-110`
  (the Button primitive's own idiom). The ONE deliberate exception is
  `charts/theme.ts` — SVG fill/stroke attributes can't consume CSS `var()`,
  so every chart reads that single documented object (Charts.tsx's private
  hex copies now import from it too). A negative regression check in the
  lens-4 verifier fails the build if a raw brand hex ever reappears outside
  the chart island. One knob, as recommended. Manual test T-177.

### GW-035 — The flow-keeping toolkit is built but barely wired: StickyActionBar used ZERO times, ConfirmDialog once, InfoHint once
- **Where:** `src/components/admin/ux/` contains a genuinely excellent
  toolkit: `ScrollKeeper.tsx` (scroll restore after server-action saves —
  wired admin-wide via layout, works), `StickyActionBar.tsx` (**0
  usages**), `ConfirmDialog.tsx` (**used in only ONE file** —
  `ContentBulkBar.tsx`, two dialogs), `InfoHint.tsx` (**1
  usage**) — against `HelpPanel` (84 usages — the hand-holding the owner
  loves), `EmptyState` (44), and `Toast` (35), which ARE wired. At
  `9f9880ba`.
- **What:** Long editor pages (vendor 593 lines, intake review 909 lines)
  scroll the primary Save/Finalize action off-screen — the exact problem
  StickyActionBar was built to solve — and destructive actions mostly rely
  on browser `confirm()` or nothing while a styled ConfirmDialog sits
  unused. The right furniture was built and left in the box.
- **Why it matters:** “Lazy-river” flow is mostly about never hunting for
  the button you need (sticky bar), never fearing a mis-click (confirm
  dialog), never losing your place (ScrollKeeper — already delivered).
- **Recommendation:** Wire StickyActionBar into the 6 longest editor pages
  (intake review 909 lines, purchasing/new 647, employee 603, vendor 593,
  promotions, blog editor); route destructive buttons through ConfirmDialog
  as part of the GW-030 sweep.
- **Status:** FIXED (SLICE 34A). StickyActionBar wired into the intake
  review (pinned Finalize), vendor profile (Save profile), employee file
  (Save basics), promotion editor (Cancel/Save), and blog editor (Save
  changes); purchasing/new verified as already shipping its own native
  sticky order bar (builder-table.tsx) carrying the create actions. All 7
  bare `window.confirm`/`confirm()` sites replaced with ConfirmDialog:
  SectionCard, CarouselSlideCard, FaqItemCard (delete section/slide/Q&A),
  LoyaltyCustomizer (retire tier), ScheduleBuilder (remove shift),
  IdeaNotebook (delete idea), and TaxSettingsForm — where the S-19 excise
  deviation now requires typing CONFIRM (an upgrade over the old browser
  popup; the server still enforces its own guard). Manual test T-187.

<!-- AUDIT-2026-12:START HARDENING, generated: edit bible/findings.json -->

### GW-077 — The completion check does not look at lab results
- **Where:** `src/lib/orders/completion-gate.ts:113` · `runCompletionGate`; `src/app/api/pos/menu/route.ts`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** A comment in the menu route says the completion gate stops a sale of a lot that failed testing. It does not: nothing in the gate reads lab results. If reading lab results fails while the menu is built, those lots are still offered.
- **Why it matters:** Selling a lot that failed testing would break WAC 314-55-102. Nothing has failed so far, so this is a missing backstop, not an event.
- **Recommendation:** In the menu route, treat a failed lab read as 'unknown' and show the lot with a warning, but block a known fail. In the gate, record (not refuse, after payment) a sale of a failed lot and alert. Correct the comment. List the 63 lots with an empty result for the owner to check against the certificate.
- **Status:** OPEN

### GW-086 — A deactivated owner email could become owner again by itself
- **Where:** `src/lib/auth/session.ts:170` · `staff.first_owner_created`. Fix card: `bible/15-access.md`.
- **What:** On every page load, if the signed-in email is on the bootstrap list and its profile is missing, inactive or not owner, the session code sets it to active owner. A deliberate deactivation of that person can be undone by their next sign-in.
- **Why it matters:** It matters only if a bootstrap email account is lost or stolen.
- **Recommendation:** Done 12/25: the first-owner setup runs only when the staff table was read and has no active owner at all. Done 12/25: it writes an audit row when it happens.
- **Status:** FIXED 12/25

### GW-112 — The duplicate check for offline voids looks at a column that does not exist
- **Where:** `src/lib/pos/offline-reversal-store.ts:94` · `after_json->>clientUuid`. Fix card: `bible/17-sales-to-ledger.md`.
- **What:** It searches `audit_logs.after`, but the column is `after_json`. The error is ignored, so the check never finds anything.
- **Why it matters:** A void that is sent twice is still stopped, because processVoidSale re-checks whether the sale can be voided. The second one is refused or flagged, not refunded twice. The safety net is just missing.
- **Recommendation:** Done: it searches `after_json->>clientUuid`, and a failed search stops the void instead of being ignored. Done: searched all of src for other `after->>` uses. There were none.
- **Status:** FIXED

### GW-122 — Some database calls cannot be checked by the scripts
- **Where:** `scripts/audit-bible/columns.cjs`; `scripts/audit-bible/rpcs.cjs`. Fix card: `bible/25-jobs-and-operations.md`.
- **What:** Where a table or column name is built while the program runs, the checker cannot read it.
- **Why it matters:** GW-080, GW-112 and GW-121 were all wrong column names. More could hide in these places.
- **Recommendation:** Work through the list the scripts print. Run both scripts in the test suite, so a wrong name fails the build.
- **Status:** OPEN

### GW-124 — A crafted sign-in link can send a person to another website
- **Where:** `src/lib/security/same-site-path-core.ts:8` · `sameSitePath`; `src/app/auth/callback/route.ts:21` · `sameSitePath`; `src/app/api/admin/preview/disable/route.ts:7` · `sameSitePath`; `src/app/api/admin/preview/enable/route.ts:11` · `sameSitePath`. Fix card: `bible/15-access.md`.
- **What:** After sign-in the system goes to the address in `next`. The check refuses addresses that begin with two slashes, but browsers treat slash-backslash and slash-tab-slash the same way, and those get through.
- **Why it matters:** Someone could send staff a real-looking link that ends on a copy of the login page.
- **Recommendation:** Done 12/25: one shared check (same-site-path-core.ts) builds the address against our own site and refuses anything that leaves it. All three routes use it.
- **Status:** FIXED 12/25
<!-- AUDIT-2026-12:END -->

---

## 🟢 Enhancement

### GW-007 — Offline PIN unlock (register unusable offline until unlocked)
- **Where:** `src/app/pos/RegisterShell.tsx:1597` (offline unlock error copy), at `a61aa816`.
- **What:** Unlock requires the server, so a register that locks (2-minute idle)
  during an internet outage cannot ring OFFLINE sales until connectivity
  returns — the offline-queue machinery is ready, but nobody can get past the
  PIN pad. The UI copy already promises the fix: "Offline PIN cache ships with
  the Capacitor app."
- **Why it matters:** An outage longer than 2 idle minutes turns "offline-first
  POS" into "offline until it locks." Rush-hour outage + auto-lock = line stops.
- **Recommendation:** Ship the planned offline PIN cache (short-TTL, hashed,
  device-bound) either in the Capacitor app or as a carefully-scoped PWA
  feature. Until then: document for staff that during an outage the register
  should be kept awake/in use.
- **Status:** RESOLVED 2026-11-04 (D161–D168): device-bound offline PIN verifiers (PBKDF2 600k + per-device HMAC key, PIN never stored, this-device-only keychain), roster re-check, 4xx-is-final fallback, throttle/wipe, clock-rollback and offline-window limits, owner policy and reset, `offline_auth` audit re-judged at sync (migration 0339). SOP-01 §4.40.
