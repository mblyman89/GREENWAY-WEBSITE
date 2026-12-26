# Ledger reachability census

**This file is generated.** Edit `src/lib/accounting/ledger-census-data.ts` and re-run
`npx tsx scripts/compliance/build-census-doc.ts`. A stale copy fails a test.

## What this is

Every event in the business that moves money, and an honest answer to one question
for each: does it actually reach the accounting books? Not *should* it, and not *is
there code for it* -- does a real click by a real person land a real journal entry.

The answer is measured, never assumed. Each cell cites what was checked.

## The headline

> 40 money events that should reach the books. 2 cannot reach them at all. 2 have nothing that builds the entry, so wiring alone will not fix them. 6 are proven on all six layers. 4 carry a layer this census could not measure, and say so.

| | count |
|---|---:|
| Money events catalogued | 40 |
| Proven on all six layers | 6 |
| Cannot reach the books at all | 2 |
| Have nothing that even builds the entry | 2 |
| Layers that could not be measured | 4 |

## The six layers

A thing can be broken in six different places between a click and a correct set of
books. Each is checked separately, because each fails separately.

| layer | question | why it is checked on its own |
|---|---|---|
| `exists` | Is the journal entry built anywhere? | The cheapest layer. A pure test proves the arithmetic agrees with itself, which is necessary and nowhere near sufficient. |
| `reachable` | Can a real action in the app actually reach it? | The books-69 and books-70 finding in one line: a perfect core that no screen calls posts nothing. Nothing pure can see this, because purity is the absence of the wiring in question. |
| `correct` | Is the entry balanced, with the right accounts and 280E class? | Balanced, real accounts, and the 280E cost class carried — because a balanced entry into the wrong account is still wrong, and in this industry the wrong cost class changes the tax owed. |
| `accepted` | Does the real database accept it? | Cannot be simulated. A journal with source_kind 'manual' touching control account 10300 is refused by migration 0172 and passes every pure test ever written. |
| `idempotent` | Does running it twice leave the books unchanged? | The ledger keys on entity:source_kind:source_ref. A ref that is not unique per event does not double-post, it silently MERGES two events — and the books still balance afterwards, which is what makes it dangerous. |
| `married` | Is the bank feed matched to it instead of booked again? | The same dollar arrives from two sources: the system that spent it and the bank feed that saw it leave. Booking both is an error that survives an audit, because each number is individually correct and the bank still reconciles. |

Legend: `yes` proven, `NO` missing, `part` partial, `n/a` not applicable, `?` unmeasured.

## Where the gaps are, by layer

| layer | rows missing |
|---|---:|
| `exists` | 2 of 40 |
| `reachable` | 2 of 40 |
| `correct` | 1 of 40 |
| `accepted` | 3 of 40 |
| `idempotent` | 1 of 40 |
| `married` | 11 of 40 |

## Sales, and the tax you collect on someone else's behalf

| event | exists | reachable | correct | accepted | idempotent | married | defect |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `retail_sale` | yes | yes | part | part | part | n/a | D-31 |
| `excise_liability_split` | yes | yes | yes | yes | yes | n/a | D-32 |
| `discount_and_comp` | yes | yes | part | yes | yes | n/a | D-31 |
| `refund_or_return` | yes | yes | yes | part | yes | n/a | D-31 |

### `revenue_and_tax_collected.retail_sale`

A customer buys product at the counter and pays. The price on the shelf already includes both taxes.

- Accounts: `10110`, `50010`, `32000`, `32100`
- Builds the entry: `src/lib/accounting/sale-journal-core.ts#buildSaleJournal`
- Posts the entry: `src/lib/accounting/sale-posting-service.ts#postSaleForOrder`

- **exists: PRESENT** -- books-77 built sale-journal-core.ts#buildSaleJournal; grep -rn 'sourceKind: "pos_sale"' src/ -> 2 hits, both in that builder (the revenue half and the COGS half).
- **reachable: PRESENT** -- books-82 wired it. orders-store.ts#setOrderStatus calls sale-posting-service.ts#postSaleForOrder on the transition into 'completed' — the same status revenue-basis.ts pins revenue to — and that service posts the revenue half via posting-service.ts#submitJournal. tests/compliance/sale-posting-wiring.test.ts asserts the call, the completion gate and the pre-decrement ordering; each was mutation-probed and fails when broken.
- **correct: PARTIAL** -- Both halves pass the real ledger-core.ts#validateJournalDraft with zero issues, balance to the cent, and reconstitute the tax-inclusive price exactly across a sweep of all 21 categories. 8 of 8 mutants caught. books-82 closed the costing half: sale-cogs-core.ts#costSaleFromDraws now sources line cost from the actual FIFO lot draw, replanned with the decrement's own buildLotDecrementPlan. STILL PARTIAL: the draw is reconstructed rather than read back from the decrement, which persists no machine-readable per-lot draw (D-65).
- **accepted: PARTIAL** -- pos_sale is in AUTOPOSTABLE_SOURCE_KINDS (posting-core.ts:112) and the 0172 GL_CONTROL_ACCOUNT refusal is gated on source_kind='manual', so a pos_sale entry may legitimately touch 32000/32100. Never yet presented to a live gl_post_journal().
- **idempotent: PARTIAL** -- sourceRef is the POS order ref, and the COGS half uses '<ref>#cogs' so the two halves cannot collide on the natural key. Untested against a live unique index.
- **married: NOT_APPLICABLE** -- Cash and card settlement are separate events, censused below. _The sale itself has no second arrival. The DEPOSIT of its proceeds does, and that is a different row._

**If this stays broken:** This is the single largest number in the business. books-77 built the entry that records it: revenue NET of excise, and both taxes EXTRACTED from the tax-inclusive shelf price into trust liabilities rather than added on top. It is still not WIRED, so today the books remain empty of sales — the gap moved from 'nothing computes this' to 'nothing calls it'.

### `revenue_and_tax_collected.excise_liability_split`

The 37% cannabis excise inside a tax-inclusive price is separated from the retail sales tax, because they are owed to different places.

- Accounts: `32000`, `32100`
- Builds the entry: `src/lib/accounting/sale-journal-core.ts#buildSaleJournal`
- Posts the entry: `src/lib/accounting/sale-posting-service.ts#postSaleForOrder`

- **exists: PRESENT** -- sale-journal-core.ts extractTaxes: excise = round(paid x 3700 / (10000 + 3700 + the sale day's sales tax)), sales tax on the excise-exclusive base; credits 32000 and 32100 separately.
- **reachable: PRESENT** -- books-82: orders-store.ts#setOrderStatus -> postSaleForOrder on completion. MEASURED 2026-12 (BK17): 6,388 pos_sale lines on 32000 and 6,400 on 32100.
- **correct: PRESENT** -- The split is DERIVED from the paid price (both rates are statutory), so the orders table needs no excise column. Accessories carry sales tax and no excise (asserted in the builder self-test). Sub-cent rounding goes to revenue, never a trust account.
- **accepted: PRESENT** -- Thousands of pos_sale journals accepted by gl_submit_journal and posted under the POS-SALE template (0382).
- **idempotent: PRESENT** -- sourceRef = the order id; a re-post returns 'duplicate'.
- **married: NOT_APPLICABLE** -- An accrual of tax collected is not a bank movement. _The excise PAYMENT to DOR is a bank movement and is censused separately._

**If this stays broken:** 32000 is TRUST money — collected on the state's behalf, never Michael's. Booking it as revenue overstates income and understates a liability the state can audit.

### `revenue_and_tax_collected.discount_and_comp`

A discount, loyalty redemption or comped item reduces what is collected.

- Accounts: `50900`, `50000`
- Builds the entry: `src/lib/accounting/sale-journal-core.ts#buildSaleJournal`
- Posts the entry: `src/lib/accounting/sale-posting-service.ts#postSaleForOrder`

- **exists: PRESENT** -- BK17 re-measure: the sale journal books revenue on the price actually paid (order_lines.price_minor_units, AFTER discount and loyalty), so every discount already reduces 50xxx revenue and both trust taxes.
- **reachable: PRESENT** -- Same path as retail_sale (postSaleForOrder on completion). MEASURED 2026-12: 10,148 of 13,456 order lines carry regular_price > price (≈$81.8k off list) and $11.4k of loyalty; all of it is inside the posted net revenue.
- **correct: PARTIAL** -- Net presentation (ASC 606-10-32: price concessions reduce the transaction price) is correct for the return and the books. 50900 Discounts & Comps stays unused by design: the gross-vs-discount view is a REPORT built from order_lines (regular_price - price, loyalty_discount), not a second ledger line. A $0 cannabis comp is refused by the builder (RCW 69.50.357, NON_POSITIVE_PRICE).
- **accepted: PRESENT** -- Inside the accepted pos_sale journals (POS-SALE template, 0382).
- **idempotent: PRESENT** -- sourceRef = order id, as retail_sale.
- **married: NOT_APPLICABLE** -- A discount never moves cash. _There is no bank line for money that was never collected._

**If this stays broken:** Without this, gross revenue and net revenue are the same number, which hides margin erosion and misstates the excise base.

### `revenue_and_tax_collected.refund_or_return`

A customer returns product, or a sale is voided after tender.

- Accounts: `50910`, `10110`, `10100`, `32000`, `32100`
- Builds the entry: `src/lib/accounting/refund-journal-core.ts#buildRefundDayJournal`
- Posts the entry: `src/lib/accounting/refund-posting-service.ts#draftRefundsForDay`

- **exists: PRESENT** -- Fix Phase 2.8 (G-48) built buildRefundDayJournal: one entry per business day for every void and customer return, debit 50910 Returns & Refunds with the pre-tax amount, debit 32000 and 32100 with the excise and sales tax that came back, credit 10110 Till for refunds paid from the drawer and 10100 Vault for refunds paid from the safe.
- **reachable: PRESENT** -- The owner presses Draft refunds on /admin/books/drafts: src/app/admin/books/drafts/actions.ts draftRefundsAction (requireBooksAccess first) calls refund-posting-service.ts draftRefundsForDay, which reads the day's refunds with readDayRefunds (the same read the drawer reconcile uses), builds the entry and calls submitJournal WITHOUT autoPost.
- **correct: PRESENT** -- The taxes come out with the same extractTaxes divisors the sale entry uses, per category, so a refund reverses exactly what the sale booked; non-cannabis lines reverse no excise. A day with any refund not tied to the drawer or the safe is refused whole, as is an unknown category. Fix Phase 2.8b: the same press drafts a second entry, refunds:<day>#cogs (refund-cogs-core.ts buildRefundCogsJournal), debit the category inventory account 2xxxx and credit its COGS account 6xxxx for every unit back on the shelf: a void reverses the sale's own order:<id>#cogs entry exactly, a return uses its lot's unit cost x quantity, an unknown cost refuses the cost entry, and a destroyed return keeps its cost in COGS because destruction posts no journal.
- **accepted: PARTIAL** -- Deliberately a draft: G-48 says "awaiting owner approval", so the entry waits on /admin/books/drafts for the owner's Post (approveAndPostJournal, owner-only). Not yet round-tripped against the live ledger.
- **idempotent: PRESENT** -- sourceRef refunds:<day> (refundDaySourceRef), so a second press returns duplicate and writes nothing. A refund added to a day after its entry was drafted makes different content under the same ref, which the ledger refuses (GL_POST_CONFLICT) - it never writes a second entry. The cost entry has its own ref, refunds:<day>#cogs, with the same rules.
- **married: NOT_APPLICABLE** -- Cash refunds leave the till, not the bank. _Card refunds appear in the settlement row, which is censused there._

**If this stays broken:** Refunds reduce the excise Michael owes. Not booking them means overpaying trust tax, and there is no record to claim it back with.

## Inventory and cost of goods sold

| event | exists | reachable | correct | accepted | idempotent | married | defect |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `cogs_on_sale` | yes | yes | part | part | part | n/a | D-33 |
| `cutover_inventory_load` | part | yes | ? | part | yes | n/a | D-48 |
| `cultivera_manifest_import` | part | yes | part | part | part | NO | D-49 |
| `inventory_receipt` | yes | yes | yes | yes | yes | NO | D-34 |
| `inventory_audit_adjustment` | yes | yes | yes | yes | yes | n/a | -- |
| `freight_in` | yes | yes | yes | part | yes | part | D-34 |

### `cost_of_goods_sold.cogs_on_sale`

Product leaves the shelf, so its cost has to move from asset to expense.

- Accounts: `60010`, `20010`
- Builds the entry: `src/lib/accounting/sale-journal-core.ts#buildSaleJournal`
- Posts the entry: `src/lib/accounting/sale-posting-service.ts#postSaleForOrder`

- **exists: PRESENT** -- books-77: buildSaleJournal returns cogsJournal alongside revenueJournal and there is no way to ask for the revenue half alone. Re-measured the old 'cogs-position-core -> 0 importers' claim: 5 files mention the name but grep for a real 'from ".../cogs-position-core"' -> 0, so the original 0 was right and is now stated precisely.
- **reachable: PRESENT** -- books-82 wired it with retail_sale, as predicted — the two shipped together. postSaleForOrder posts the COGS half under sourceRef 'order:<id>#cogs', distinct from the revenue half's '#revenue' so the ledger's own (entity, kind, ref) idempotency cannot collapse them.
- **correct: PARTIAL** -- Debits 6xxxx and credits the mirrored 2xxxx on the same category slug via coa-core helpers, carries cost_class 'cogs_direct' as 0173 requires (GL_COST_CLASS_REQUIRED), and refuses with UNIT_COST_UNKNOWN rather than booking a sale at zero cost. books-82 supplied the missing half: sale-cogs-core.ts extends the FIFO lot draw by inventory_lots.unit_cost_minor_units and REFUSES (LOT_COST_MISSING) rather than averaging over an uncosted lot. Split costs were measured exact across 500 three-way splits. STILL PARTIAL for the D-65 reconstruction gap.
- **accepted: PARTIAL** -- Passes validateJournalDraft against 0173-shaped accounts with zero issues. Not yet presented to a live gl_post_journal().
- **idempotent: PARTIAL** -- sourceRef '<orderRef>#cogs'. Untested against a live unique index.
- **married: NOT_APPLICABLE** -- COGS is an internal reclass. _No cash moves, so no bank line can duplicate it._

**If this stays broken:** Under IRC 280E, COGS is the ONLY deduction a cannabis retailer gets. An unbooked COGS is tax paid on gross receipts instead of gross profit — the most expensive single gap in this census. books-77 closed the arithmetic and bound it to the sale so it cannot be forgotten; the wiring remains.

### `cost_of_goods_sold.cutover_inventory_load`

THE CUT-OVER. Inventory is counted on 2026-10-31 after close and loaded into this platform on 2026-11-01 before open, carrying its value from Cultivera. This is the single largest asset number the books will ever receive, and it arrives once.

- Accounts: `20000`, `20010`, `20890`, `40400`
- Builds the entry: `src/lib/accounting/cutover-inventory-core.ts#buildCutoverInventoryPlan`
- Posts the entry: `src/lib/accounting/opening-balance-service.ts#approveOpeningInventory`

- **exists: PARTIAL** -- books-72 WROTE THE BUILDER: cutover-inventory-core.ts, a pure leaf with zero imports. buildCutoverInventoryPlan() turns a counted lot list into a balanced opening-balance line set — per-category 200xx debits and ONE 40400 credit — and returns a refusal rather than a half-usable result. Gated twice: __runCutoverInventoryCoreTests() in run-pure-selftests.ts, plus 45 vitest assertions in tests/compliance/cutover-inventory-core.test.ts that check parity against coa-core.INVENTORY_CATEGORIES, vendor-bill-core.CATEGORY_SLOTS and the real 0173 seed text. PARTIAL, not COMPLETE, because the builder is only the ENTRY: no migration, no UI, no server action and no posting call exist, so nothing can present its output to gl_opening_balances yet. inventoryAccountForCategory (vendor-bill-core.ts:966) already solved the ACCOUNT side; books-71 measured the CATEGORY side solved too (transform.ts CATEGORY_MAP covers 52 of 52 Cultivera categories, 100.00% of value, $0.00 to 20890 quarantine). books-73 THEN GAVE THE LEDGER ITS OWN MAP on Michael's decision: 'the ledger should use its own accounts and not the website map.' ledger-category-map-core.ts is a second pure leaf (zero imports) mapping 53 Cultivera categories to 16 block-2 accounts, with the four D-50 overrides applied (RSO 20150, Tincture 20180, Infused Blunt 20100, Blunt 20070 = $6,900.07 re-routed), NO fallback account, and CATEGORY_UNKNOWN naming anything it has not seen. Gated twice (self-tests + 42 vitest assertions) and hardened by 39 mutants, 39 dead, 0 survivors. BA-2 (2026-12) added the missing UI and server action (see reachable). Still PARTIAL: the worksheet rows exist only once Michael presses Approve on the opening date, and the 2027-01-01 cut-over config (bible I-01) is owner-applied.
- **reachable: PRESENT** -- BA-2 WIRED IT, because Michael asked for the wiring in so many words: 'the system knows what we brought over from Cultivera. We did a full store audit scanning every product. Can you build it so I can just approve the beginning inventory balances and they move into the correct places in the books?' The Opening inventory panel on src/app/admin/books/conversion/page.tsx previews the live shelf (opening-balance-service.ts#previewOpeningInventory: inventory_lots with stock, samples left out, plus ACTIVE noncannabis_products) through buildCutoverInventoryPlan, filing each lot with the SAME mapper receiving and sales use (receipt-category-core.ts#mapLotCategory, pos-catalog-core.ts#ncRegisterCategory). approveOpeningInventoryAction in src/app/admin/books/conversion/actions.ts (requireBooksAccess, typed APPROVE, recordAudit) calls approveOpeningInventory, which inserts the 200xx debits and the single 40400 credit into gl_opening_balances as 'staged' through the session client (RLS is_owner). It never posts: gl_bless_opening_balances is still the only door to the journal, and that journal is still a draft needing approval. History: books-73 deferred this on 'we are not ready to migrate inventory over yet'; the quote above lifts that deferral.
- **correct: UNKNOWN** -- The account side is determined: 0173 seeds 21 per-category inventory accounts under control account 20000, and gl_guard_inventory_manual (0173:316) REFUSES any source_kind='manual' line touching a 2xxxx asset, so this load must be source_kind 'opening_balance', 'inventory' or 'purchase' by database law, never a typed journal. _Michael's Cultivera export has now been MEASURED (books-71 recon, scripts/recon/cultivera-measure.py): INVENTORIES.xlsx carries a usable non-zero Cost on 3,917 of 3,917 rows, zero blanks, zero zeros, zero negatives, extending to $176,824.62 and cross-verified by parsing the raw sheet XML. So per-unit cost EXISTS. THE LANDED-VS-INVOICE QUESTION IS NOW CLOSED by the owner directly: 'The cost from Cultivera is the invoice cost. There isn't any other cost associated with inventory purchases unfortunately... All that matters is the cost from the spreadsheet is the all inclusive cost for that product.' So the builder adds nothing to it. ONE unknown remains and it is not a code question: the 2026-10-31 physical count has not happened, so the actual quantities do not exist yet. Rule 1: the census will not invent the largest asset figure on the balance sheet. (Employee hours capitalised into COGS were explicitly excluded from this slice by the owner and are NOT modelled.) books-73 CLOSED THE BARCODE QUESTION: 41 barcodes repeat, 6 groups at DIFFERENT costs, and Michael said 'keep both layers.' So the builder keys on Id (3,917 distinct, 0 duplicates), never Barcode, and no cost is averaged. It already behaved this way, so the answer confirms the build rather than changing it._
- **accepted: PARTIAL** -- Migration 0186 already moves the opening-balance date to 2026-10-31, matching Michael's stated cut-over, and records that the old hard-coded 2025-12-31 would have stamped it TEN MONTHS EARLY while balancing. 0176:76 lists 'inventory_count' as a valid evidence_kind, so the worksheet is designed to accept exactly this row. BA-2 presents it (opening-balance-service.ts#approveOpeningInventory); PARTIAL until the owner approves the real closing shelf and blesses the worksheet.
- **idempotent: PRESENT** -- BA-2: every row the approval writes carries evidence_kind 'inventory_count' and evidence_ref 'inventory-snapshot:<date> <time> PT' (cutover-inventory-core.ts#SNAPSHOT_REF_PREFIX). Approving again inserts the new snapshot first and then deletes every OTHER unposted snapshot row, so exactly one snapshot is ever on the worksheet and a failure cannot leave it with none. Once blessed, approval refuses (worksheet posted), gl_ob_guard_frozen (0176) refuses edits to posted rows, and gl_bless_opening_balances returns GL_OB_ALREADY_BLESSED on a second press. cutover-core.ts#reviewOpeningBalances also warns CUT_INVENTORY_TWICE if a Sage inventory row sits beside the count.
- **married: NOT_APPLICABLE** -- No bank row corresponds to a cut-over count. _This product was already bought and paid for under Cultivera and Sage. Its cash left the bank before this platform existed, so there is no second arrival to reconcile against._

**If this stays broken:** This is the number every subsequent COGS figure is measured from. Book it as a PURCHASE and the books invent an accounts-payable balance to vendors who were already paid, overstating liabilities and understating equity by the entire value of the shelf. Book it at the wrong value and every 280E cost-of-goods deduction for the life of the business inherits the error, and the balance sheet balances either way.

### `cost_of_goods_sold.cultivera_manifest_import`

AFTER cut-over: a Cultivera / WCIA transfer data link (or a batch of hundreds) is imported, staging a manifest whose lots later go on the shelf.

- Accounts: `20000`, `20890`, `30000`
- Builds the entry: `src/lib/accounting/vendor-bill-core.ts#buildBillJournal`
- Posts the entry: `src/lib/accounting/purchase-books-service.ts#retryManifestBill`

- **exists: PARTIAL** -- The import parses cost: intake-parser.ts:375-380 computes unit_cost_minor_units as round(linePrice / qty * 100), and 0023/0028 store it on inventory_lots. But ccrs-manifest-csv-core.ts:495 hard-codes 'unit_cost_minor_units: null' for the CCRS CSV shape, because a CCRS transfer file carries no price. So cost survives the URL/PDF path and is absent on the CSV path. books-71 recon adds a second measured source of this hole: PRODUCTS.xlsx, the Cultivera catalog export, has Vendor Price BLANK on 3,311 of 3,311 rows, so the catalog side carries no cost either. Cost can only come from the INVENTORIES export or from purchase history.
- **reachable: PRESENT** -- Two callers of the ONE bill door (vendor-bill-service.ts#postManifestVendorBill): finalizeManifestAction at intake (books-83), and BK16's /admin/books/purchases -> retryBillAction -> purchase-books-service.ts#retryManifestBill, which lists every accepted post-cutover delivery with no manifest:<n> journal and its last refusal. A CCRS CSV delivery (no price, ccrs-manifest-csv-core.ts:495) still refuses BILL_NO_BILLABLE_LOTS until unit costs are entered; it now has a visible queue and a retry instead of a one-shot refusal on the timeline.
- **correct: PARTIAL** -- buildBillJournal resolves cannabis lines to the CATEGORY subaccount via inventoryAccountForCategory and falls back to 20890 quarantine on an unknown category rather than guessing (vendor-bill-core.ts:1140-1146). That is the right shape. Untested against a manifest, because no manifest has ever been handed to it.
- **accepted: PARTIAL** -- MEASURED 2026-12 (BK16): manifest_events shows 61 BILL_OK (manifest:<n> journals accepted by gl_submit_journal) and 5 refusals (4 BILL_CATEGORY_REFUSED, 1 BILL_NO_BILLABLE_LOTS). PARTIAL because the priceless CSV path is still refused.
- **idempotent: PARTIAL** -- billSourceRef yields 'manifest:<n>', which is the correct key for a manifest-derived entry. The import itself de-duplicates URLs client-side and reports 'already imported', so the STAGING side is idempotent; the posting side has never run.
- **married: MISSING** -- The vendor is paid later by ACH and that payment arrives again through Plaid; 0067_vendor_manifest_payments.sql computes the owed total as SUM(received_qty * unit_cost_minor_units) but nothing books either side.

**If this stays broken:** Every post-cut-over delivery puts sellable product on the shelf with no corresponding asset or liability in the books. Inventory on hand grows, the ledger does not, and the gap is invisible because both systems are internally consistent. On the CCRS CSV path the cost is NULL, so even once wired that path would post a zero-value receipt unless it refuses instead.

### `cost_of_goods_sold.inventory_receipt`

A vendor delivery is received and the product goes on the shelf.

- Accounts: `20000`, `30000`
- Builds the entry: `src/lib/accounting/vendor-bill-core.ts#buildBillJournal`
- Posts the entry: `src/lib/accounting/vendor-bill-service.ts#postManifestVendorBill`

- **exists: PRESENT** -- vendor-bill-core.ts exports a journal builder with account mappings and 280E cost classes.
- **reachable: PRESENT** -- books-83 wired it. finalizeManifestAction (src/app/admin/inventory/intake/actions.ts) calls vendor-bill-service.ts#postManifestVendorBill when a finalize activates at least one lot; that service reads the manifest's non-rejected lots, builds via buildBillJournal and posts through posting-service.ts#submitJournal. There is no separate bill-entry screen by design: vendor-payments/actions.ts records that an accepted manifest IS the WCIA invoice. tests/compliance/vendor-bill-wiring.test.ts asserts the call, the activated>0 gate and the rendered refusal; 8 mutations, 8 caught.
- **correct: PRESENT** -- Builder balances in its own self-tests, and every account it targets (including capitalisation codes 21500/21600/21700) is seeded: 0173 for the operating chart, 0178 for the fixed-asset block.
- **accepted: PRESENT** -- books-83: postManifestVendorBill posts through submitJournal, which calls the gl_submit_journal door and returns its refusal verbatim. Migration 0187's gl_post_vendor_bill remains uncalled; the entry reaches the ledger through the same door every other slice uses, so the 0187 door is redundant rather than missing.
- **idempotent: PRESENT** -- vendor-bill-core.ts#billSourceRef builds a real key: `manifest:<n>` when the bill came from an accepted manifest, else `bill:<vendor>:<invoice>`. books-83 made it live: re-finalizing a manifest returns outcome 'duplicate' and writes nothing. The ref differs from the receipt's `<n>#receipt`, so the two events cannot be mistaken for each other.
- **married: MISSING** -- Receiving goods creates a payable; paying it later is the bank event. No link exists between the two.

**If this stays broken:** Inventory purchases are the input to COGS. If receipts are not booked, the 20000 control account stays at zero and no COGS figure can be trusted.

### `cost_of_goods_sold.inventory_audit_adjustment`

A physical count finds more or less product than the system expected.

- Accounts: `20000`, `20810`, `60810`
- Builds the entry: `src/lib/inventory/inventory-audit-store.ts#postAuditSession`
- Posts the entry: `src/lib/inventory/inventory-audit-store.ts#postAuditSession`

- **exists: PRESENT** -- inventory-audit-store.ts:458 calls submitJournal with sourceKind 'inventory'.
- **reachable: PRESENT** -- One of only two live ledger writers in the whole platform, reached from the inventory audit screen.
- **correct: PRESENT** -- audit-posting-accounts.ts derives account codes from INVENTORY_CATEGORIES rather than a literal map, and a structural test enforces that.
- **accepted: PRESENT** -- Posts through submitJournal, which is the door migration 0174 governs.
- **idempotent: PRESENT** -- sourceRef is `audit:${sessionId}`, unique per session.
- **married: NOT_APPLICABLE** -- A count adjustment moves no money. _Nothing in the bank feed can correspond to a shrink write-off._

**If this stays broken:** This is the one path that already works end to end. It is the template the wiring slices should copy.

### `cost_of_goods_sold.freight_in`

An inbound delivery charge that belongs in the cost of the product.

- Accounts: `60800`, `30000`
- Builds the entry: `src/lib/accounting/freight-bill-core.ts#planFreightBill`
- Posts the entry: `src/lib/accounting/purchase-books-service.ts#draftFreightBill`

- **exists: PRESENT** -- BK16: freight-bill-core.ts#planFreightBill builds Dr 60800 (cogs_direct) / Cr 30000 or 10200; vendor-bill-core's freight_in kind also targets 60800.
- **reachable: PRESENT** -- BK16: /admin/books/purchases -> draftFreightAction -> draftFreightBill -> submitJournal (draft).
- **correct: PRESENT** -- 60800 is seeded cogs_direct (0173:643, Reg. 1.471-3(b)); the line carries cogs_direct, the AP/bank line 'none'.
- **accepted: PARTIAL** -- Submitted as a draft; Michael approves it on Waiting to Post.
- **idempotent: PRESENT** -- sourceRef freight:<reference>:<carrier>; a second submit returns 'duplicate'.
- **married: PARTIAL** -- When paid from the bank, the Plaid debit is matched to this journal on /admin/books/bank; the page warns not to also record it as a bank expense.

**If this stays broken:** Freight-in is 280E-deductible as part of inventory cost. Booked as an operating expense instead, it becomes non-deductible and raises tax owed.

## Buying from vendors, and paying them

| event | exists | reachable | correct | accepted | idempotent | married | defect |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `purchase_order_commitment` | NO | NO | n/a | n/a | n/a | n/a | D-35 |
| `goods_received` | yes | yes | part | yes | part | NO | D-61 |
| `vendor_bill_recorded` | yes | yes | yes | yes | yes | NO | D-34 |
| `expense_classified_to_account_and_entity` | yes | yes | part | part | ? | n/a | D-56 |
| `vendor_paid_by_ach` | yes | yes | part | part | yes | part | D-36 |
| `operating_expense_from_bank` | yes | yes | yes | part | yes | n/a | D-37 |
| `card_bill_paid` | yes | yes | yes | part | yes | n/a | D-78 |

### `vendor_cycle.purchase_order_commitment`

A purchase order is approved and sent to a vendor.

- Accounts: `20800`, `30000`
- Builds the entry: **nothing**
- Posts the entry: **nothing**

- **exists: MISSING** -- 12 po-* modules under src/lib/purchasing/; grep for submitJournal or gl_post across all of them -> 0 hits.
- **reachable: MISSING** -- Zero ledger references in purchasing/.
- **correct: NOT_APPLICABLE** -- GAAP: an unfulfilled PO is a commitment, not a transaction. _A plain PO should NOT hit the ledger. Michael asked whether POs are 'properly booked' — the correct answer is that the RECEIPT is booked, not the order. This row exists so that answer is recorded rather than rediscovered._
- **accepted: NOT_APPLICABLE** -- Nothing should be presented. _No entry is due at commitment._
- **idempotent: NOT_APPLICABLE** -- No entry, no ref. _No entry is due at commitment._
- **married: NOT_APPLICABLE** -- No money has moved. _No entry is due at commitment._

**If this stays broken:** The gap is not the missing entry — it is that nothing connects an approved PO to the receipt that SHOULD post. In-transit inventory (20800) is the account that would carry it if goods ship before they arrive.

### `vendor_cycle.goods_received`

A delivery physically arrives and its cost becomes inventory.

- Accounts: `20010`, `20800`, `20890`
- Builds the entry: `src/lib/accounting/receipt-journal-core.ts#buildReceiptJournal`
- Posts the entry: `src/lib/accounting/receipt-service.ts#postManifestReceipt`

- **exists: PRESENT** -- receipt-journal-core.ts debits the category inventory account (or 20890 for an unmapped line) and credits 20800, balanced.
- **reachable: PRESENT** -- books-81 wired it. setManifestLifecycleAction (src/app/admin/inventory/intake/actions.ts) calls receipt-service.ts#postManifestReceipt when status flips to 'received'; that service translates lots, calls buildReceiptJournal, and posts via posting-service.ts#submitJournal. tests/compliance/receipt-wiring.test.ts asserts the call, the 'received' gate and the ordering, and all three were mutation-probed to confirm they fail when broken.
- **correct: PARTIAL** -- Balanced and integer-only; the receipt and the bill were added together and measured to net 20800 to 0 with inventory debited once (books-79). NOT PRESENT: the bill's goodsAlreadyReceived flag defaults false, so D-61 is still reachable by omission until a caller passes it. Also D-64: inventory_lots.category is free text, so receipt-category-core.ts refuses the whole delivery rather than guess an account, which is safe but blocks receiving on any spelling it does not know.
- **accepted: PRESENT** -- The receipt does not need a bespoke SQL door: postManifestReceipt posts through posting-service.ts#submitJournal, which calls the generic rpc('gl_submit_journal') door from migration 0174.
- **idempotent: PARTIAL** -- sourceRef is `${receiptRef}#receipt`, deterministic and distinct from the bill's manifest:/bill: keys, and it is now genuinely supplied by postManifestReceipt. NOT PRESENT: re-flipping a manifest to 'received' has not been measured end-to-end against gl_submit_journal's duplicate handling, so the guarantee is designed but unproven.
- **married: MISSING** -- receivedCentsForMatch feeds vendor-bill-core.ts#threeWayMatch, but nothing calls either, so the receipt and the invoice remain unlinked.

**If this stays broken:** This is where cost is born. Until it runs, inventory_lots.unit_cost_minor_units stays null and buildSaleJournal refuses with UNIT_COST_UNKNOWN, so no sale can post at all — and under 280E an unknown cost eventually becomes a lost deduction.

### `vendor_cycle.vendor_bill_recorded`

An invoice arrives from a vendor and becomes a payable.

- Accounts: `30000`, `20000`
- Builds the entry: `src/lib/accounting/vendor-bill-core.ts#buildBillJournal`
- Posts the entry: `src/lib/accounting/vendor-bill-service.ts#postManifestVendorBill`

- **exists: PRESENT** -- vendor-bill-core.ts builds a full bill journal with cost classes.
- **reachable: PRESENT** -- books-83 wired it into finalizeManifestAction (src/app/admin/inventory/intake/actions.ts), gated on a finalize that activated at least one lot so a wholly rejected manifest never invents a payable.
- **correct: PRESENT** -- Balanced, every account seeded across 0173/0178, and books-83 closed D-61 on the live path: vendor-bill-service derives goodsAlreadyReceived from the LEDGER via receipt-evidence.ts, and REFUSES (BILL_RECEIPT_EVIDENCE_UNKNOWN) when the ledger cannot be read rather than defaulting to false. The builder's own default is still false, which is why the D-61 entry stays open as a builder-level trap for any future caller that bypasses this service.
- **accepted: PRESENT** -- Posts through posting-service.ts#submitJournal, i.e. the gl_submit_journal door, and surfaces its refusal to the screen. 0187's gl_post_vendor_bill stays uncalled and is now redundant.
- **idempotent: PRESENT** -- billSourceRef prefers the manifest number as the strongest external key and falls back to vendor+invoice. Live since books-83: a second finalize returns 'duplicate' and writes nothing.
- **married: MISSING** -- The bill and its later ACH payment are two events; nothing links them.

**If this stays broken:** Without payables, the balance sheet shows no money owed and cash-basis and accrual-basis results diverge silently.

### `vendor_cycle.expense_classified_to_account_and_entity`

A card swipe or bank debit at a named vendor has to become a specific account, on a specific entity's books, with a specific tax character.

- Accounts: `70010`, `70020`, `70030`, `70040`, `71010`, `76010`
- Builds the entry: `src/lib/accounting/expense-classification-core.ts#classifyExpense`
- Posts the entry: `src/lib/accounting/bank-expense-service.ts#recordBankExpenseLines`

- **exists: PRESENT** -- expense-classification-core.ts exports classifyExpense and the parameterized classifyIn; 50 tests in tests/compliance/expense-classification-core.test.ts plus a registered self-test in scripts/compliance/run-pure-selftests.ts.
- **reachable: PRESENT** -- books-88 finished this. It was claimed PRESENT in books-84 on the strength of recordBankExpenseLines calling classifyExpense({ merchant }) on every settled row -- true, but one link short of the owner: NOTHING CALLED THE SERVICE, so no merchant was ever classified in practice (D-70, found by Michael refreshing his ATM feed and getting no drafts). The full chain is now bank/page.tsx -> RecordBankExpensesPanel -> bank/actions.ts#recordBankExpensesAction -> recordBankExpenses -> recordBankExpenseLines -> classifyExpense -> submitJournal. Asserted by a reachability trap that walks src/ for a caller of the SERVICE and excludes this census file, because citing yourself is how a poster counts as reached while being dead. BA-12: gl_account_rules now has a reader and a screen (vendor-rule-store.ts, Bank > Vendor rules). The owner's rules are placed in front of SEED_EXPENSE_RULES by classifyWithVendorRules, and one he approved can post by itself through its own gl_posting_templates row.
- **correct: PARTIAL** -- MEASURED from Michael's five Sage exports (550 rows, $368,276.34; 60 distinct vendors). PARTIAL is itself the measurement: 54 of 60 vendors map to exactly one G/L account and are seeded; the other 6 hit two or three accounts in his own history (LIQUOR & CANNABIS BOARD, MICHAEL LYMAN, OFFICE DEPOT, SECRETARY OF THE STATE, STAPLES, VENTURE LIFE AND HEALTH) and are REFUSED as MERCHANT_AMBIGUOUS, so the classifier cannot finish 6/60 of vendors alone. Any vendor outside the seeded 54 returns MERCHANT_UNKNOWN: there is no fallback account, because a silent 76010 would be indistinguishable from a correct answer in every report (rule 48). Entity assignment is read from Michael's own account suffixes -- 81001/81002/81003-LYMAN utilities, maintenance and property tax, 121 rows / $61,109.02 -- not from judgement. Chart facts are drift-tested against migration 0173; the reseller COGS bar is mutation-verified across all 14 barred accounts (6/6 mutants caught, D-58). books-101 REMOVED THE CLASSIFIER'S VOTE ON THE ENTITY: it used to be the only thing deciding whose books a cost landed on, so classifyExpense({merchant:'AMAZON'}) returned entity 'greenway' whoever swiped and a personal charge posted into a 280E business (D-80). The ENTITY now comes from the funding account's books_entity tag (migration 0213), which the owner sets; the classifier still chooses the ACCOUNT and the COST CLASS, which is what merchant text can actually know. When the two disagree about which business, planBankExpense refuses ACCOUNT_BOOKS_MISMATCH rather than preferring either. Held by mutate-slice-books-101.py, 21 mutations, 21 caught.
- **accepted: PARTIAL** -- A door now accepts the decision: the classified account becomes the debit line of a 'bank' journal. The entry lands as a DRAFT, and books-85 built the path that drains drafts -- /admin/books/drafts plus approveAndPostJournal(), which calls gl_post_journal (D-67, closed). Still PARTIAL rather than PRESENT for one honest reason: no entry from this wire has been posted against a live database yet. The logic is swept and mutation-tested; the round trip is not proven. This reaches PRESENT on the first real post, not before.
- **idempotent: UNKNOWN** -- The module is pure and deterministic -- no clock, no randomness, no I/O, all asserted by test; normalizeMerchant is idempotent and first-match-wins is pinned, so the same vendor text always yields the same account, entity, cost class and provenance across repeated runs. _Deterministic is NOT the same as idempotent, and recording it as PRESENT here would conflate them. Idempotence is a property of POSTING -- classify the same bank line twice and the ledger still shows one entry -- and this module never posts, so the property is untested rather than satisfied. It resolves when a caller carries the decision through a door with a source_ref; the ref will have to come from the bank transaction id, because merchant text repeats every month._
- **married: NOT_APPLICABLE** -- classifyExpense takes merchant text and returns a decision; it never sees a bank feed and has no second arrival to reconcile against. _Classification decides how ONE arrival is characterised. The same dollar arriving twice -- once from the system that spent it, once from the Plaid debit that saw it leave -- is the payment event's problem, and it is already tracked on vendor_cycle.vendor_paid_by_ach. Marking this layer PRESENT here would double-count a control that lives elsewhere._

**If this stays broken:** This is the row that decides which entity's books a cost lands on and whether it is COGS or 280E-disallowed -- the two facts that set Michael's taxable income. A wrong cogs_direct on store rent or wages is the line an auditor pulls first: Reg. 1.471-3(b) allows a reseller only invoice price plus the cost of acquiring possession, and 263A(a)(2) bars capitalising anything 280E disallows. The classifier refuses that combination outright rather than letting it balance.

### `vendor_cycle.vendor_paid_by_ach`

Greenway pays a vendor by ACH through the system, and days later the bank debit shows up in Plaid.

- Accounts: `30000`, `10200`
- Builds the entry: `src/lib/accounting/vendor-payment-journal-core.ts#planVendorPayment`
- Posts the entry: `src/lib/accounting/vendor-payment-service.ts#draftVendorPayment`

- **exists: PRESENT** -- BK15: vendor-payment-journal-core.ts#planVendorPayment builds Dr 30000 / Cr 10200 (10100 for cash) from one vendor_manifest_payments row; tests in tests/compliance/bk15-vendor-payments.test.ts.
- **reachable: PRESENT** -- BK15: /admin/books/vendor-payments -> draftVendorPaymentAction -> vendor-payment-service.ts#draftVendorPayment -> submitJournal (draft).
- **correct: PARTIAL** -- Balanced and pays down AP only when the manifest bill (manifest:<number>) is already drafted or posted. The payment date is the day the payment was RECORDED (created_at, Pacific); the table has no separate settlement date.
- **accepted: PARTIAL** -- Submitted as a draft through submitJournal; Michael approves it on Waiting to Post.
- **idempotent: PRESENT** -- sourceRef vendor-pay:<payment id>; a second click returns 'duplicate'.
- **married: PARTIAL** -- src/lib/payments/vendor-reconcile-core.ts#reconcileVendorPayments already matches system payments to bank withdrawals with a tolerance. It returns matches and posts nothing. BK15: the payment journal is the book side; the Plaid debit is matched to it on /admin/books/bank (no second entry).

**If this stays broken:** This is the exact double-booking risk Michael described. Both the system payment and the Plaid debit are individually correct, so booking both balances the books and doubles the expense.

### `vendor_cycle.operating_expense_from_bank`

A card or bank charge appears in the Plaid feed with no corresponding event inside the system.

- Accounts: `76040`, `10200`
- Builds the entry: `src/lib/accounting/bank-expense-core.ts#planBankExpense`
- Posts the entry: `src/lib/accounting/bank-expense-service.ts#recordBankExpenses`

- **exists: PRESENT** -- books-84. bank-expense-core.ts turns one settled Plaid row plus the owner-set account role into a balanced two-line entry; bank-expense-service.ts reads the feed and submits it. 24 tests, 12/12 mutants killed. Migration 0189's reconciliation suite (gl_post_bank_match et al, wired in BK9 via bank-match-service.ts) is REDUNDANT here rather than missing: matching means 'this bank row and this EXISTING journal are the same money', and this family has no in-system counterpart to match to, so the entry must be created first.
- **reachable: PRESENT** -- books-88 built the door. recordBankExpenses(plaidAccountId) reads plaid_accounts + plaid_transactions and calls submitJournal, and that much was true in books-84 -- but the books-84 test asserted only that the SERVICE calls submitJournal, never that anything calls the service, and nothing did (D-70). The other three posters survived because each hangs off an event the system already raises (a sale, an intake, an audit); a bank feed raises none, which is precisely why this one was forgotten. The door is deliberately a button the owner presses on /admin/books/bank, not a background job: classification refuses unknown and ambiguous merchants by name, and a refusal nobody is looking at is a refusal nobody acts on. Asserted by a reachability trap covering all four posting services that walks src/ and excludes this census file.
- **correct: PRESENT** -- The two failure modes that still BALANCE are both gated. SIGN: plaid-money-core.ts:18-20 defines POSITIVE amount_cents as money LEAVING, so the expense is debited +amountCents and the funding account credited -amountCents; mutants M1/M2 invert this and are caught. 280E: migration 0172 check (7) demands a real cost class on the expense line and 'none' on the balance-sheet line, so the two lines deliberately differ; mutant M5 unifies them and is caught.
- **accepted: PARTIAL** -- Entries are created as DRAFTS. 'bank' is in AUTOPOSTABLE_SOURCE_KINDS, but auto-post also requires an approved template and no template rows are seeded, so nothing auto-posts in practice. The draft is no longer stranded: books-85 shipped the review screen and the approve/post service (D-67, closed), and 'bank' is one of the source kinds gl_guard_journal_approval exempts from a second signature, so it posts on one click. PARTIAL and not PRESENT because no bank entry has yet made that round trip against a live database.
- **idempotent: PRESENT** -- sourceRef is the Plaid transaction_id, unique in plaid_transactions and stable for a settled row, so submitJournal's (entity, sourceKind, sourceRef) key makes a re-run return outcome 'duplicate'. Pending rows are refused precisely because their id is NOT stable: Plaid replaces them on settlement. Mutant M10 makes the ref date-dependent, caught.
- **married: NOT_APPLICABLE** -- The bank feed IS the only source for this event. _There is no in-system counterpart to marry, which is what makes this family safe to auto-post and the right place to start wiring._

**If this stays broken:** These are the expenses Michael's CPA needs categorised for the return. It is also the lowest-risk wiring target, because nothing else can duplicate it.

### `vendor_cycle.card_bill_paid`

The shop credit card's statement is paid from the operating account. The purchases were already expensed at the swipe, so this moves the liability, not the P&L.

- Accounts: `33000`, `10200`
- Builds the entry: `src/lib/accounting/card-payment-core.ts#planCardPayment`
- Posts the entry: `src/lib/accounting/bank-expense-service.ts#recordBankExpenseLines`

- **exists: PRESENT** -- books-99. card-payment-core.ts recognises Plaid's LOAN_PAYMENTS_CREDIT_CARD_PAYMENT category and builds DR 33000 / CR 10200, touching no expense account. Before it existed the row was classified on merchant text and expensed a second time (D-78).
- **reachable: PRESENT** -- Same door as the expense path: recordBankExpenseLines offers every row to planCardPayment BEFORE planBankExpense, reached from the button on /admin/books/bank via bank-expense-service.ts. The category column is named in that service's select literal, without which the guard sees undefined and the defect returns; mutate-slice-books-99.py mutations 13-15 sever exactly that path and are caught.
- **correct: PRESENT** -- The failure modes all BALANCE. DIRECTION: paying the bill must DEBIT 33000 (owe less) and CREDIT 10200; mutation 8 reverses it and is caught. DOUBLE COUNT: the same payment arrives on both feeds with opposite signs, so the card-side mirror is declined CARD_SIDE_MIRROR and planBankExpense refuses the row ahead of its direction check; mutations 2 and 11 are caught. GREED: BANK_FEES_INTEREST_CHARGE is a real expense and must still post; mutation 5 swallows it, caught.
- **accepted: PARTIAL** -- Created as a DRAFT, exactly like every other bank-feed entry, and approved on /admin/books/bank. PARTIAL because no card payment has yet made the round trip against a live database; Michael is opening the card now.
- **idempotent: PRESENT** -- sourceRef is `card-payment:${transactionId}`, so submitJournal's (entity, sourceKind, sourceRef) key returns 'duplicate' on a re-run. The prefix keeps it distinct from the expense entry for the same id. Mutation 16 nulls the ref and is caught.
- **married: NOT_APPLICABLE** -- Both sides of this entry are bank-fed: the payment leaves the checking feed and lands on the card feed. _There is no in-system counterpart. The card feed's own copy is the mirror, and it is deliberately declined rather than matched, because booking both would pay the liability down twice._

**If this stays broken:** Without this entry every card purchase is deducted twice and 33000 grows forever. An inflated deductible total is the first thing a 280E examination tests.

## Paying people, and the taxes that go with it

| event | exists | reachable | correct | accepted | idempotent | married | defect |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `payroll_run_accrued` | yes | yes | yes | yes | yes | NO | D-68 |
| `net_pay_disbursed` | yes | yes | yes | part | yes | part | D-38 |
| `payroll_tax_remitted` | yes | yes | yes | part | yes | yes | D-38 |
| `garnishment_remitted` | yes | yes | yes | part | yes | yes | D-38 |

### `payroll_cycle.payroll_run_accrued`

A payroll run is calculated: gross wages, employee withholding, employer taxes, and the split between shop labour and inventory-handling labour.

- Accounts: `71010`, `71040`, `61000`, `31000`, `31100`, `31200`, `31300`
- Builds the entry: `src/lib/accounting/payroll-cogs-core.ts#buildPayrollJournal`
- Posts the entry: `src/lib/accounting/payroll-posting-service.ts#postPayrollRun`

- **exists: PRESENT** -- payroll-cogs-core.ts#buildPayrollJournal builds a complete payroll journal including the 61000 allocable-labour split.
- **reachable: PRESENT** -- books-86 wired it. The chain is payroll-posting-core.ts#planPayrollPosting -> payroll-posting-service.ts#postPayrollRun -> app/admin/books/pay-run/actions.ts#postPayrollAction, rendered by PostPayrollButton.tsx on /admin/books/pay-run. A test in ledger-census.test.ts re-derives this chain from disk and asserts the builder has exactly ONE caller, so a cut wire fails a gate.
- **correct: PRESENT** -- Balanced and 280E-classed in its own self-tests, which are registered in run-pure-selftests.ts. payroll-posting-core.ts adds 51 tests and a 16-mutation probe (mutate-slice-books-86.py, 16/16 caught).
- **accepted: PRESENT** -- postPayrollRun calls supabase.rpc('gl_post_payroll_run') on a createBooksClient() session, so auth.uid() is the signed-in human and is_owner() can pass. Refusals are translated by gl-refusal-core.ts#explainGlRefusal, which already carries plain-English text for GL_NOT_OWNER and every GL_PAYROLL_* code.
- **idempotent: PRESENT** -- payrollSourceRef gives a stable key (payroll:entity:start:end:paydate), so a second click is refused as a duplicate. BA-11 saves the run first (pay-run-persist-store.ts#saveComputedPayRun) and sends its id, so gl_post_payroll_run raises GL_PAYROLL_RUN_CHANGED when the money behind an already-posted run changes.
- **married: MISSING** -- src/lib/payroll/payroll-reconcile-core.ts#reconcilePayroll matches runs to bank withdrawals and posts nothing. Accruing payroll and clearing it against the ACH debit are two different slices; this row is the accrual.

**If this stays broken:** Wages are the largest expense after product. The 61000 split is also a 280E matter: labour that handles inventory is deductible through COGS, and labour that sells is not. That logic is now reachable from the screen. What remains is clearing the accrual against the bank.

### `payroll_cycle.net_pay_disbursed`

Net pay leaves the operating account by ACH, then the debit appears in the Plaid feed.

- Accounts: `31000`, `10200`
- Builds the entry: `src/lib/payroll/payroll-payment-core.ts#planPayment`
- Posts the entry: `src/lib/payroll/payroll-payment-store.ts#recordPayrollPayment`

- **exists: PRESENT** -- payroll-payment-core.ts#planPayment debits 31000 and credits the bank.
- **reachable: PRESENT** -- BA-14: /admin/books/payroll-payments lists the bank line and recordPayrollPaymentAction submits the draft. The whole ACH file or one person's check can be recorded.
- **correct: PRESENT** -- A payment larger than what is still owed for that payday is refused.
- **accepted: PARTIAL** -- Entries are drafts. No 2027 payroll has run yet, so none has made the round trip.
- **idempotent: PRESENT** -- sourceRef is payroll-payment:<kind>:<payday or quarter>:<bank line id>, and a line that already has an entry is refused by alreadyExplained.
- **married: PARTIAL** -- The entry is made from the bank line itself. payroll-reconcile-core.ts still compares the ACH file with the bank separately, and the two are not joined.

**If this stays broken:** Exactly the workflow Michael described: 'tracked through the system, paid via ACH through the system, then the expense will show up in the system via Plaid.' Booking both arrivals would double payroll expense.

### `payroll_cycle.payroll_tax_remitted`

Withheld and employer payroll taxes are paid to the IRS, ESD and L&I.

- Accounts: `31100`, `31200`, `10200`
- Builds the entry: `src/lib/payroll/payroll-payment-core.ts#planPayment`
- Posts the entry: `src/lib/payroll/payroll-payment-store.ts#recordPayrollPayment`

- **exists: PRESENT** -- payroll-payment-core.ts#planPayment debits 31100 before 31200.
- **reachable: PRESENT** -- BA-14: /admin/books/payroll-payments lists the bank line and recordPayrollPaymentAction submits the draft. The choices are limited to what that agency could have been paid for.
- **correct: PRESENT** -- Anything over what is owed asks first, and a penalty goes to 75050 rather than into the tax.
- **accepted: PARTIAL** -- Entries are drafts. No 2027 payroll has run yet, so none has made the round trip.
- **idempotent: PRESENT** -- sourceRef is payroll-payment:<kind>:<payday or quarter>:<bank line id>, and a line that already has an entry is refused by alreadyExplained.
- **married: PRESENT** -- The entry is made from the bank line itself, and the same record fills in 941 line 13 and 940 line 13.

**If this stays broken:** Withheld tax is trust money. If the liability is never relieved, 31100 grows forever and the balance sheet shows tax owed that was in fact paid.

### `payroll_cycle.garnishment_remitted`

A child-support or garnishment withholding is forwarded to the agency.

- Accounts: `31300`, `10200`
- Builds the entry: `src/lib/payroll/payroll-payment-core.ts#planPayment`
- Posts the entry: `src/lib/payroll/payroll-payment-store.ts#recordPayrollPayment`

- **exists: PRESENT** -- payroll-payment-core.ts#planPayment debits 31300.
- **reachable: PRESENT** -- BA-14: /admin/books/payroll-payments lists the bank line and recordPayrollPaymentAction submits the draft. DSHS bank lines are recognised by paymentKindFromBankText.
- **correct: PRESENT** -- The amount owed is read from the 31300 lines of the pay run's own entry.
- **accepted: PARTIAL** -- Entries are drafts. No 2027 payroll has run yet, so none has made the round trip.
- **idempotent: PRESENT** -- sourceRef is payroll-payment:<kind>:<payday or quarter>:<bank line id>, and a line that already has an entry is refused by alreadyExplained.
- **married: PRESENT** -- The entry is made from the bank line itself.

**If this stays broken:** Garnishments carry legal exposure separate from tax. A missing remittance record is the hardest kind of gap to defend to a court.

## Cash, banks and the ATM

| event | exists | reachable | correct | accepted | idempotent | married | defect |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `till_open_from_vault` | yes | yes | yes | n/a | yes | n/a | D-39 |
| `till_close_to_safe` | yes | yes | yes | n/a | yes | NO | D-39 |
| `cash_deposit_to_bank` | yes | yes | part | NO | yes | part | D-39 |
| `seal_deposit_bag` | yes | yes | yes | n/a | yes | NO | D-77 |
| `employee_supply_advance` | yes | yes | yes | n/a | yes | n/a | D-77 |
| `till_over_short` | yes | yes | yes | n/a | yes | n/a | D-39 |
| `atm_vault_load` | yes | yes | part | NO | yes | part | D-40 |
| `atm_surcharge_income` | yes | yes | yes | part | yes | part | D-40 |
| `intercompany_transfer` | yes | yes | part | part | yes | NO | D-41 |

### `cash_and_banking.till_open_from_vault`

A shift starts: the float moves from the vault into a drawer.

- Accounts: `10110`, `10100`
- Builds the entry: `src/lib/accounting/register-cash-journal-core.ts#buildTillOpenJournal`
- Posts the entry: `src/lib/accounting/cash-moves-service.ts#draftTillOpen`

- **exists: PRESENT** -- books-93 built buildTillOpenJournal: 10110 debited, 10100 credited, two lines, sums to zero. A transfer, never income.
- **reachable: PRESENT** -- BK12: /admin/books/cash-moves 'Float came from vault' (draftTillOpenAction), owner gated and audited. The OWNER states the float came from the vault, so nothing is guessed. Before BK12: STILL MISSING after books-94, deliberately. That slice wired the CLOSE only: grep submitJournal under src/lib/registers/ now finds drawer-posting-service.ts, but nothing calls buildTillOpenJournal. openDrawer in store.ts records the float it counted and NOT where that cash came from, so whether the vault was drawn down is unknown - and guessing it would credit 10100 for money that may never have moved.
- **correct: PRESENT** -- Michael's stated float of 5 tens, 10 fives, 50 ones and one roll each of quarters/dimes/nickels/pennies reconciles to $167.50 exactly, and a denomination count that disagrees with the stated float is REFUSED rather than averaged.
- **accepted: NOT_APPLICABLE** -- Cash moving between two accounts Michael already owns. _APPROVAL_EXEMPT_SOURCE_KINDS includes bank. A vault-to-till transfer changes no total and creates no obligation, so there is nothing for an approver to weigh._
- **idempotent: PRESENT** -- cash-moves-core.ts#tillOpenSourceRef fixes till-open:<drawer session id>.
- **married: NOT_APPLICABLE** -- The money never leaves the building. _There is no bank record of cash moving from a safe to a drawer._

**If this stays broken:** Without it the $1,502.50 of float on hand is invisible to the balance sheet, so cash on hand reads low by that amount every single day.

### `cash_and_banking.till_close_to_safe`

A shift ends: the drawer is counted and its takings, and the drops made during the shift, are booked to the safe.

- Accounts: `10100`, `10110`, `50920`
- Builds the entry: `src/lib/accounting/register-cash-journal-core.ts#buildTillCloseJournal`
- Posts the entry: `src/lib/registers/drawer-posting-service.ts#postDrawerCloseForSession`

- **exists: PRESENT** -- books-98 fixed D-77: the close debits 10100 Vault - the SAFE - not 10400. Its own line always said "to safe"; the account did not agree until now. 10400 is reached only by sealing a numbered bag. books-93 built buildTillCloseJournal: the safe debited what physically left the drawer, 10110 relieved, the difference to 50920.
- **reachable: PRESENT** -- books-94: reconcileDrawerAction in actions.ts calls postDrawerCloseForSession, which submits with autoPost. grep submitJournal under src/lib/registers/ now finds it. The post is placed AFTER the reconcile succeeded and its outcome is written to the audit log and shown on /admin/registers.
- **correct: PRESENT** -- The close does NOT re-book cash sales - sale-journal-core already debits 10110 once per sale - so the two cannot double-count. A drawer counted below its own float is booked with its real over/short (GW-090); a $0.00 count is refused as probably untyped. 43 of 43 mutations caught. Fix Phase 2.4 (G-12, F-02-1): mid-shift drops are booked to 10100 on this same entry - the close relieves 10110 by counted - float + drops - so a dropped shift nets 10110 to zero instead of leaving the dropped cash stranded in Tills.
- **accepted: NOT_APPLICABLE** -- sourceKind bank is approval-exempt. _The drawer count is itself the human act. A second approval would delay the deposit without adding a second pair of eyes to the cash._
- **idempotent: PRESENT** -- sourceRef is till-close:<sessionId>, keyed on the SHIFT and not on the register-plus-date, because two shifts on one register in one day is normal and a date key would silently merge them. A replay returns outcome duplicate and writes nothing twice.
- **married: MISSING** -- The safe is where the deposit is built from. books-98 added the numbered bag that will carry a day's cash to the bank, but the bank-side match on bag id is not wired yet.

**If this stays broken:** This is the entry that keeps 10110 honest. Every cash sale debits the till; if nothing ever credits it, the books claim the drawers hold more money every day forever.

### `cash_and_banking.cash_deposit_to_bank`

Till cash is counted, moved to the vault, and deposited at the bank.

- Accounts: `10200`, `10400`, `10100`
- Builds the entry: `src/lib/accounting/deposit-clearing-core.ts#buildDepositClearingJournal`
- Posts the entry: `src/lib/accounting/deposit-clearing-service.ts#clearDepositForBankRow`

- **exists: PRESENT** -- books-95 built buildDepositClearingJournal: it debits 10200 and credits 10400 when the bank confirms the money arrived. Since D-77 the drawer close no longer fills 10400 (it debits 10100 Vault); the 10400 debit is the seal, buildSealBagJournal, which is the row cash_and_banking.seal_deposit_bag. Corrected in Fix Phase 2.5 (F-03-3).
- **reachable: PRESENT** -- Fix Phase 2.5 (G-14): until then only a test called clearDepositForBankRow. Now the owner presses Clear against bags on a money-in line on /admin/books/bank: src/app/admin/books/bank/actions.ts clearBankDepositAction (requireBooksAccess first) calls src/lib/accounting/bank-deposit-door-service.ts clearBankDepositLine, which re-reads the line and refuses any account whose role is not main, then calls clearDepositForBankRow, which reads the real 10400 balance and calls submitJournal with autoPost.
- **correct: PARTIAL** -- The sign is delegated to plaidToLedgerCashCents, the one sanctioned crossing. books-96 fixed D-76, so a banked day retires and the pool ages honestly; 36/36 books-95 mutations and 36/36 books-96 mutations are caught. 10900 Cash Clearing is still seeded and unused.
- **accepted: MISSING** -- Never presented.
- **idempotent: PRESENT** -- sourceRef deposit-clear:<transactionId>, so a second attempt on the same bank row returns duplicate and writes nothing. The builder also refuses a row the caller already knows is matched.
- **married: PARTIAL** -- books-96: the deposit is attributed to the BUSINESS DAYS it banked, oldest first, with one credit line per day naming that day - so one bank credit ties to named Z-reports. It is still NOT attributed to named register SESSIONS: two tills on one day are folded together because the feed does not say how the bag was composed. Cash older than 30 days now POSTS with a warning rather than being refused, by the owner's decision.

**If this stays broken:** In a cash business this is the reconciliation regulators look at first. Without it there is no audit trail from till to bank.

### `cash_and_banking.seal_deposit_bag`

Safe cash is counted into a numbered deposit bag and sealed.

- Accounts: `10400`, `10100`
- Builds the entry: `src/lib/accounting/register-cash-journal-core.ts#buildSealBagJournal`
- Posts the entry: `src/lib/accounting/seal-bag-posting-service.ts#postSealForBag`

- **exists: PRESENT** -- books-98 built buildSealBagJournal: 10400 Undeposited Funds debited, 10100 Vault credited, with the bag number written onto both lines and the memo. safe-bag-core enforces the lifecycle around it.
- **reachable: PRESENT** -- Fix Phase 2.6 (G-04, G-14): until then no screen sealed a bag. Now an employee presses Seal on /admin/registers/deposit-bags: src/app/admin/registers/deposit-bags/actions.ts sealBagAction (orders.manage, the sealer's PIN, checkSeal: morning recount by a different employee first, D24) saves the seal once, then calls src/lib/accounting/seal-bag-posting-service.ts postSealForBag, which re-reads the sealed bag, calls buildSealBagJournal dated on the bag's business day and calls submitJournal with autoPost. A failed post leaves the bag sealed and shows NOT POSTED with a retry button (retrySealPostAction).
- **correct: PRESENT** -- 20/20 books-98 mutations caught, including both DOOR probes that strip the bag number from the memo and from the lines. A bag with no id, a zero bag and a fractional bag are all refused.
- **accepted: NOT_APPLICABLE** -- sourceKind bank is approval-exempt. _Counting the bag IS the human act, and it is witnessed. A second approval would delay the bank run without adding a second pair of eyes to the cash._
- **idempotent: PRESENT** -- sourceRef seal-bag:<bagId> (deposit-bag-flow-core sealSourceRef), so a retry or a second press returns duplicate and writes nothing. The seal itself is a conditional update (status counted and sealed_at null), and migration 0316 lets seal_journal_id be filled once.
- **married: MISSING** -- This is the entry that will END the guesswork: the bag number is also on the bank's deposit slip, so a Plaid credit can be matched to counted cash by evidence rather than by date. Fix Phase 2.6 wired the seal and the owner's bank-run record (banked_on), but the bank clearing still matches by business day, oldest first (deposit-clearing-core), and nothing yet reads the bag number off the bank line or fills deposit_confirmed_on. Kept MISSING on purpose.

**If this stays broken:** Without the bag layer a deposit is matched to the cash it came from by FIFO on date alone. That is a convention, not a fact: two bags sealed on one day, or a bag held over a weekend, cannot be told apart.

### `cash_and_banking.employee_supply_advance`

An employee takes cash from the master till for supplies and later returns a receipt and the change.

- Accounts: `12100`, `10100`
- Builds the entry: `src/lib/accounting/register-cash-journal-core.ts#buildSupplyAdvanceJournal`
- Posts the entry: `src/lib/accounting/supply-run-posting-service.ts#postAdvanceForRun`

- **exists: PRESENT** -- books-98 built both halves. buildSupplyAdvanceJournal debits 12100 Employee Advances Receivable and credits 10100 - NOT an expense, because nothing has been bought yet. buildSupplySettleJournal books the expense at the receipt amount, returns the change to the safe, and clears 12100 to zero.
- **reachable: PRESENT** -- Fix Phase 2.7c (G-11, owner D17): until then no screen recorded a supply run. Now /admin/registers/supply-runs: src/app/admin/registers/supply-runs/actions.ts cashOutAction (orders.manage, the taker's PIN and a manager or lead's PIN, checkCashOut) saves the run, then calls src/lib/accounting/supply-run-posting-service.ts postAdvanceForRun, which re-reads the run, calls buildSupplyAdvanceJournal dated on the run's business day and calls submitJournal with autoPost. settleAction (a different employee's PIN receives the receipt and change, checkSettle) saves the settle once, then calls postSettleForRun, which calls buildSupplySettleJournal and puts the cost class on the expense line (settleLinesWithCostClass). A failed post shows NOT POSTED with a retry button (retrySupplyPostAction).
- **correct: PRESENT** -- An advance with no employee name is refused - the balance is a claim on a person, so an unnamed one is meaningless. A receipt larger than the advance is refused rather than sign-flipped, because that is a reimbursement owed TO the employee.
- **accepted: NOT_APPLICABLE** -- sourceKind bank is approval-exempt. _The two PINs at cash-out (taker plus a manager or lead) and the different employee's PIN at settle ARE the human acts, the same two signatures form 8.4 asks for. A third approval in the books queue would add no new pair of eyes on the cash._
- **idempotent: PRESENT** -- sourceRef supply-advance:<runId> and supply-settle:<runId> (supply-run-core advanceSourceRef / settleSourceRef), so a retry or a second press returns duplicate and writes nothing. The settle is a conditional update (settled_at null), and migration 0318 lets advance_journal_id and settle_journal_id be filled once.
- **married: NOT_APPLICABLE** -- The cash never touches the bank. _Money moves from the safe to a person and back. There is no bank record of either leg._

**If this stays broken:** Expensing the cash as it leaves the till records a purchase that has not happened, against an account nobody chose, for an amount that changes when the change comes back - and nothing ever asks for the receipt, because no account is left carrying the employee's name.

### `cash_and_banking.till_over_short`

A till count does not match what the system says it should be.

- Accounts: `50920`, `10110`
- Builds the entry: `src/lib/accounting/register-cash-journal-core.ts#buildTillCloseJournal`
- Posts the entry: `src/lib/registers/drawer-posting-service.ts#postDrawerCloseForSession`

- **exists: PRESENT** -- books-93: the close builder emits a 50920 line whenever the count differs from expectation, and omits it entirely when it does not.
- **reachable: PRESENT** -- books-94: the over/short line rides on the same posted close entry. postDrawerCloseForSession fires at RECONCILE, not at blind close, because over/short is genuinely unknown until a manager supplies the expected figure - see reconcileDrawerAction in actions.ts.
- **correct: PRESENT** -- 50920 is seeded as an INCOME account, so an over is a credit and a short is a debit; both the amount and the wording are asserted, because a correct number under a backwards word is worse than a wrong one.
- **accepted: NOT_APPLICABLE** -- sourceKind bank is approval-exempt; it rides the close entry. _The manager's reconcile IS the acceptance. Asking the same person to approve the entry their own count produced adds a click, not a check._
- **idempotent: PRESENT** -- Same till-close:<sessionId> ref as the close entry it rides on, so the shortage cannot be booked twice by a double-submitted form.
- **married: NOT_APPLICABLE** -- A shortage never reaches a bank. _There is no second arrival for money that went missing._

**If this stays broken:** Over/short is the earliest signal of both honest error and theft. Unbooked, the difference silently distorts revenue instead.

### `cash_and_banking.atm_vault_load`

Cash is loaded into the ATM from the vault account.

- Accounts: `10300`, `10100`
- Builds the entry: `src/lib/accounting/cash-moves-core.ts#planAtmVaultLoad`
- Posts the entry: `src/lib/accounting/cash-moves-service.ts#draftAtmLoad`

- **exists: PRESENT** -- BK12: cash-moves-core.ts#planAtmVaultLoad builds the pair (greenway Dr 36000 / Cr 10100; atm Dr 10300 / Cr 36000). Before BK12: books-69 built src/lib/atm/atm-classification-core.ts, which CLASSIFIES debits. It does not build journals.
- **reachable: PRESENT** -- BK12: /admin/books/cash-moves 'Draft the ATM load' (draftAtmLoadAction) submits the pair via submitIntercompanyPair, owner gated and audited. Before BK12: store.ts#listAtmClassificationProposals returns proposals for review and posts nothing. books-89 closed the SETTLEMENT half of D-40 and deliberately did NOT close this one: settlements had a finished builder waiting for a door, whereas a vault load has no builder at all — atm-classification-core.ts decides what a debit IS and does not construct a journal. Wiring a door to nothing would be theatre. Stated out loud per standing rule 133(f) rather than left to look like an oversight.
- **correct: PARTIAL** -- The classifier is effective-dated, proven by 80 tests, and 18/18 mutants were killed. Classification is proven; the journal is not built.
- **accepted: MISSING** -- 10300 is a control account; migration 0172 REFUSES a 'manual' journal touching it, so this must post as sourceKind 'atm'.
- **idempotent: PRESENT** -- Ref is a v5 uuid of atm-load:<date>:<cents>#<n>; a second press is a duplicate.
- **married: PARTIAL** -- The classifier reads the Plaid feed directly, so there is one arrival rather than two. Vault-load pairing across two accounts is not modelled.

**If this stays broken:** The ATM is a separate entity with its own tax position. Michael's own $5,242.50 personal transfer is the case that proves classification matters: misclassified, it becomes a deduction that is not real.

### `cash_and_banking.atm_surcharge_income`

A customer pays the ATM fee, which is income to the ATM entity.

- Accounts: `51000`, `10300`
- Builds the entry: `src/lib/atm/atm-posting-core.ts#buildAtmSettlementProposal`
- Posts the entry: `src/lib/atm/atm-settlement-service.ts#postAtmSettlements`

- **exists: PRESENT** -- books-69 built buildAtmSettlementProposal, which debits 10300 for the money that arrived and credits 51000 for the fee portion. The previous verdict here said 'No builder targets 51000', which was wrong from the moment books-69 shipped: the builder existed and the census had not been re-read. Corrected in books-89 by measuring the file rather than trusting the row.
- **reachable: PRESENT** -- books-89 built the door (D-40). The chain, stated link by link per standing rule 133: /admin/atm?tab=transactions -> components/admin/atm/PostAtmSettlementsPanel.tsx -> app/admin/atm/actions.ts#postAtmSettlementsAction (gated on requireBooksAccess, not the page's finances.view, because this writes to the ledger) -> atm-settlement-service.ts#postAtmSettlements -> buildAtmSettlementProposals -> posting-service.ts#submitJournal. Asserted by the reachability trap in tests/compliance/posting-services-are-reachable.test.ts, which walks src/ for a real caller and excludes this census file, because a poster: string is a claim and not a call.
- **correct: PRESENT** -- The fee is credited to 51000 in the ATM entity, so it is NOT cannabis revenue and not subject to 280E, and it is the .015 service-rate B&O base. The dispensed-cash leg debits and credits 10300 for the same figure deliberately: netting them would still balance and would destroy the only record of how much cash the machine handed out, which is the failure mode that announces itself to nobody. A test asserts the service passes the core's lines through unchanged in sign, count and description. Note ledger-core.ts:770 uses code 70100 named 'ATM Fee Income' in a self-test FIXTURE; the seeded account is 51000 and the fixture is not a production mapping.
- **accepted: PARTIAL** -- Entries are created as DRAFTS and appear on /admin/books/drafts. autoPost is never requested, because every proposal carries postable: false — 'ATM cash movements are reconciled against a physical count, by a person.' PARTIAL and not PRESENT because no ATM settlement has yet made the round trip against a live database.
- **idempotent: PRESENT** -- sourceRef is atm-settle:<TERMINAL>:<date>, built from the pair migration 0156 already declares unique for atm_settlements, and the terminal is upper-cased and trimmed so one machine on one day cannot produce two keys. PAI reports overlap by design, so this button WILL be pressed twice; a test proves the second press returns duplicate rather than doubling a separate entity's revenue.
- **married: PARTIAL** -- The entry is built from the PAI settlement report. The same money also arrives in the Timberland feed as a deposit, and nothing links the two yet — that is bank matching, which exists (migration 0189) but has no caller for this source. Recorded rather than claimed.

**If this stays broken:** This is real taxable income in a non-cannabis entity, so it is NOT subject to 280E and is the ATM entity's B&O base at the .015 service rate.

### `cash_and_banking.intercompany_transfer`

Money moves between Michael's entities — for example the vendor payment made out of account 6228.

- Accounts: `36000`, `10200`
- Builds the entry: `src/lib/accounting/posting-service.ts#submitIntercompanyPair`
- Posts the entry: `src/lib/accounting/intercompany-service.ts#draftTransfer`

- **exists: PRESENT** -- submitIntercompanyPair exists and gl_submit_intercompany_pair exists in SQL.
- **reachable: PRESENT** -- /admin/books/intercompany lists ATM-account (6228) transfers classified by atm-sweep-core and 'Draft' (draftTransferAction) submits the pair, owner gated and audited.
- **correct: PARTIAL** -- 36000 Due To / From Related Entity is seeded and the paired door enforces both sides. books-76 CLOSES the question this row was waiting on. It asked whether the money is expected to be repaid, and Michael answered: 'I want to classify the cash in the atm as a loan.' So the account is decided -- 36000, not 41100 -- and the target is no longer UNKNOWN. It is PARTIAL rather than PRESENT because deciding the label is not the same as earning it: 26 C.F.R. 1.482-2(a)(1)(ii)(B) says the regime 'does not apply to so much of an alleged indebtedness which is not in fact a bona fide indebtedness, even if the stated rate of interest thereon would be within the safe haven rates', and names the two substitutes as a contribution to capital or a distribution -- exactly the 41100/41000 pair this row was choosing between. related-party-loan-core.ts#assessBonaFide sorts the facts and returns UNDETERMINED on Michael's stated terms, because two facts (is the balance tracked, was demand ever made) have never been put to him. Two facts DO favour him and were measured, not assumed: cash goes back, and the balance cycles both ways, which is the books-74 measuring-instrument test passing. Michael also offered to write a contract; CONTRACT_REQUIREMENTS states what it must contain, and the highest-value item is stating the rate as a FORMULA (the applicable Federal short-term rate) so it stays inside the 100-130% safe haven automatically. See D-59, D-60, D-55 and docs/ENTITY-STRUCTURE-AND-280E.md.
- **accepted: PARTIAL** -- BK11 presents the pair as drafts; Michael posts both halves from Waiting to Post.
- **idempotent: PRESENT** -- The ref uuid and both source refs derive from sweepNaturalKey (date, destination, amount, occurrence), so a second press is a duplicate, not a second pair.
- **married: MISSING** -- Both sides appear in two Plaid feeds; nothing links them.

**If this stays broken:** Intercompany errors move taxable income between entities with different rates and different 280E exposure. This is also the one row that needs a decision from Michael before it can be wired.

## Period-end, assets, loans and everything else

| event | exists | reachable | correct | accepted | idempotent | married | defect |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `manual_journal` | yes | yes | yes | yes | n/a | n/a | -- |
| `bo_tax_accrual` | yes | yes | yes | part | yes | n/a | D-42 |
| `excise_tax_remitted` | yes | yes | part | part | yes | NO | D-32 |
| `fixed_asset_acquired` | yes | yes | yes | part | yes | NO | D-43 |
| `depreciation_booked` | yes | yes | yes | part | yes | n/a | D-43 |
| `loan_activity` | yes | yes | part | part | yes | NO | D-44 |
| `crypto_activity` | NO | NO | NO | NO | NO | ? | D-45 |
| `period_close` | yes | yes | part | part | part | n/a | D-46 |
| `reversal` | yes | yes | part | part | yes | n/a | D-46 |
| `opening_balance` | yes | yes | ? | part | yes | n/a | D-47 |

### `periodic_and_other.manual_journal`

Michael or the bookkeeper types a journal entry by hand.

- Accounts: `10200`, `76040`
- Builds the entry: `src/lib/accounting/journal-entry-service.ts#submitManualJournal`
- Posts the entry: `src/app/admin/books/journal/actions.ts#submitJournalAction`

- **exists: PRESENT** -- journal-entry-service.ts#submitManualJournal builds and submits.
- **reachable: PRESENT** -- src/app/admin/books/journal/actions.ts:68 calls it from the journal screen.
- **correct: PRESENT** -- Runs the advisor (evaluateJournalDraft) and refuses on ADV_BLOCKED before submitting.
- **accepted: PRESENT** -- Posts through submitJournal with autoPost false, so a human posts it.
- **idempotent: NOT_APPLICABLE** -- sourceRef is null for a hand-typed entry; migration 0174 section 1 explicitly allows this for 'manual'. A repeating entry passes repeat:<id>:<month>, so one month cannot be made twice. _A hand-keyed entry has no external event to key on. Two identical entries may be two genuine entries, so the ledger must not silently merge them._
- **married: NOT_APPLICABLE** -- A manual entry has no system-side counterpart. _Nothing automatic produced it, so nothing can duplicate it._

**If this stays broken:** The second of two working paths, and the safety valve: anything not yet wired can be entered by hand without corrupting the ledger.

### `periodic_and_other.bo_tax_accrual`

Washington B&O tax is accrued on the period's gross receipts — .00471 retailing for Greenway, .015 for the ATM service entity.

- Accounts: `75040`, `32200`
- Builds the entry: `src/lib/accounting/bo-tax-core.ts#boAccrualEntry`
- Posts the entry: `src/lib/accounting/wa-dor-service.ts#accrueBo`

- **exists: PRESENT** -- bo-tax-core.ts exports boAccrualEntry and boPaymentEntry.
- **reachable: PRESENT** -- /admin/books/wa-taxes: 'Draft the B&O accrual' (accrueBoAction) and 'Draft the DOR payment' (fileDorPaymentAction), owner gated and audited.
- **correct: PRESENT** -- Rates are held in MILLIONTHS to avoid the rounding drift a percentage would introduce; proven in its own self-tests.
- **accepted: PARTIAL** -- 'accrual' is deliberately NOT in AUTOPOSTABLE_SOURCE_KINDS; BK10 files a draft the owner posts from Waiting to Post.
- **idempotent: PRESENT** -- sourceRef bo-accrual:YYYY-MM:<entity>; gl_submit_journal returns the original on a re-run.
- **married: NOT_APPLICABLE** -- An accrual moves no money. _The PAYMENT is the bank event, and boPaymentEntry is its builder._

**If this stays broken:** B&O is owed on gross receipts whether or not there is profit. The calculation is already correct and simply unreachable — a cheap win.

### `periodic_and_other.excise_tax_remitted`

The 37% excise held in trust is paid to the LCB.

- Accounts: `32000`, `10200`
- Builds the entry: `src/lib/accounting/excise-remit-core.ts#planExciseRemit`
- Posts the entry: `src/lib/accounting/excise-remit-service.ts#fileExciseRemittance`

- **exists: PRESENT** -- BK6 (F-03): planExciseRemit debits 32000 and credits 10200 for the amount paid, refusing without paid status, confirmation, amount and date (Q-13).
- **reachable: PRESENT** -- saveExciseDraftAction on /admin/reports/excise calls fileExciseRemittance when the LIQ-1295 is saved as paid.
- **correct: PARTIAL** -- Clears the trust liability with no expense line. 12300 overpayment handling is not yet modelled; an overpayment would leave 32000 debit-balanced.
- **accepted: PARTIAL** -- Filed as a draft; the owner posts it from Books -> Drafts.
- **idempotent: PRESENT** -- One source ref per period: excise-remit:YYYY-MM.
- **married: MISSING** -- Not yet matched to the Plaid line (C-04).

**If this stays broken:** If the liability is never relieved, 32000 grows without limit and the books show trust tax outstanding that was in fact paid.

### `periodic_and_other.fixed_asset_acquired`

Equipment, a vehicle or a leasehold improvement is bought and capitalised.

- Accounts: `21600`, `30000`, `10200`
- Builds the entry: `src/lib/accounting/fixed-asset-journal-core.ts#planAssetAcquisition`
- Posts the entry: `src/lib/accounting/fixed-asset-service.ts#draftAssetAcquisition`

- **exists: PRESENT** -- BK13: fixed-asset-journal-core.ts#planAssetAcquisition assembles Dr 21xxx (accountCodeForClass) / Cr 10200 or 30000. Before BK13: fixed-assets-core.ts maps asset classes to codes 21000-21900 and computes MACRS schedules. It resolves the ACCOUNT for an asset class; no function in it assembles a journal.
- **reachable: PRESENT** -- /admin/books/fixed-assets 'Draft the acquisition' (draftAcquisitionAction), owner gated and audited.
- **correct: PRESENT** -- MEASURED: all ten target accounts 21000-21900 ARE seeded, by migration 0178_fixed_assets.sql via gl_upsert_account. 0178 also installs gl_guard_no_land_depreciation and gl_check_accumulated_depreciation, so the codes and the guards agree with the module.
- **accepted: PARTIAL** -- BK13 presents the acquisition as a draft; Michael posts it from Waiting to Post.
- **idempotent: PRESENT** -- sourceRef fa-acq:<entity>:<TAG>; a second press is a duplicate.
- **married: MISSING** -- Asset purchases are paid by ACH or card and arrive again in Plaid.

**If this stays broken:** Capitalising an asset instead of expensing it is a GAAP requirement and, under 280E, usually the difference between a cost that is eventually recovered and one that is lost. The chart and the MACRS maths are both ready; only the wire is missing.

### `periodic_and_other.depreciation_booked`

Monthly or annual depreciation is recorded against the asset.

- Accounts: `78010`, `21900`
- Builds the entry: `src/lib/accounting/fixed-asset-journal-core.ts#planDepreciation`
- Posts the entry: `src/lib/accounting/fixed-asset-service.ts#draftDepreciation`

- **exists: PRESENT** -- BK13: fixed-asset-journal-core.ts#planDepreciation builds Dr 78010 / Cr 21900 from depreciationForYearCents (39-year table) or the owner's schedule figure. Before BK13: grep -rn 'sourceKind: "depreciation"' src/ -> 0 hits. fixed-assets-core computes MACRS schedules but no function assembles a journal from them.
- **reachable: PRESENT** -- /admin/books/fixed-assets 'Draft the depreciation' (draftDepreciationAction), owner gated and audited.
- **correct: PRESENT** -- Both sides exist: 78010 Depreciation Expense (0173) and 21900 Accumulated Depreciation (0178). 0178 also installs gl_guard_no_land_depreciation, so the database itself refuses to depreciate land.
- **accepted: PARTIAL** -- BK13 drafts it for human review. 'depreciation' is never autopostable: posting-core.ts:128 states 'Depreciation is a schedule and a judgment, not an observed event.'
- **idempotent: PRESENT** -- sourceRef depr:<entity>:<TAG>:<year>; re-running a year is a duplicate.
- **married: NOT_APPLICABLE** -- Depreciation moves no money. _There is no bank line for a non-cash allocation._

**If this stays broken:** The accounts, the guards and the MACRS schedule maths are all in place. What is missing is the monthly entry that uses them, so no asset has ever been depreciated in the books.

### `periodic_and_other.loan_activity`

A loan is drawn or repaid, splitting principal from interest.

- Accounts: `34000`, `36000`, `85010`, `10200`
- Builds the entry: `src/lib/accounting/loan-journal-core.ts#planLoanPayment`
- Posts the entry: `src/lib/accounting/loan-posting-service.ts#draftLoanPayment`

- **exists: PRESENT** -- BK14: loan-journal-core.ts#planLoanPayment (Dr 34000 principal / Dr 85010 interest / Dr 12200 escrow / Cr 10200, split as the lender stated it, never estimated) and #planLoanDraw (Dr 10200 / Cr 34000), sourceKind 'loan'. The no-term related-party ATM loan stays on 36000 via the intercompany doors. Before BK14: grep -rn 'sourceKind: "loan"' src/ -> still 0 hits, so no loan POSTS. books-76 adds the half that had to come first: loanControlAccountFor decides WHICH control account holds a related-party balance, and imputedInterestRequirement decides what interest the law requires. A poster that did not know the answer to either would have been guessing at both.
- **reachable: PRESENT** -- /admin/books/loans 'Draft' per recorded manual_loan_payments row (draftLoanPaymentAction) and 'Draft loan received' (draftLoanDrawAction), owner gated and audited. Before BK14: grep -rn 'loanControlAccountFor' src/app -> 0 callers. grep -rn 'sourceKind: "loan"' src/ -> 1 hit, and it is this census row describing itself, not a poster.
- **correct: PARTIAL** -- 34000, 36000 and 85010 are all seeded. src/lib/plaid/liabilities-core.ts reads liability data and posts nothing. books-76 settles the routing on measured grounds: 34000's chart comment in migration 0173 is 'CONTROL, driven by the loan subledger and its amortization schedule', and Michael's ATM loan has no term, hence no schedule, hence no subledger to drive it -- so it routes to 36000 and 34000 is reserved for loans that have both a maturity date and a repayment schedule. The interest leg is why this is PARTIAL and not PRESENT: D-59 measured that loan-core.ts returns ZERO schedule rows and ZERO interest for a zero-term loan, and FEDERAL_SHORT_TERM_RATES is empty on purpose, so 85010 cannot yet be given a number. imputedInterestRequirement refuses with a named code instead of inventing one.
- **accepted: PARTIAL** -- BK14 presents each payment as a draft; Michael posts it from Waiting to Post.
- **idempotent: PRESENT** -- sourceRef loan-pay:<payment id> and loan-draw:<loan id>.
- **married: MISSING** -- Loan payments arrive in Plaid as a single debit covering both parts.

**If this stays broken:** Only the interest portion is deductible, and under 280E even that depends on the entity. Booking the whole payment to either account misstates both the liability and the deduction. For a RELATED-PARTY loan the exposure is worse and runs the other way: 26 C.F.R. 1.482-2(a)(2)(iii)(B)(2) imputes interest at 100% of the AFR even when none is charged, so interest income appears in the ATM entity (taxable, B&O at the .015000 service rate) while the matching expense lands in Greenway where 280E disallows it. The imputation is not a wash. See D-59 and D-60.

### `periodic_and_other.crypto_activity`

A crypto position changes value or is disposed of.

- Accounts: `80030`, `80040`
- Builds the entry: **nothing**
- Posts the entry: **nothing**

- **exists: MISSING** -- 35 files under src/lib/crypto/; grep -rn 'sourceKind: "crypto"' -> 0 hits.
- **reachable: MISSING** -- No crypto path reaches the ledger.
- **correct: MISSING** -- 80030 Realized and 80040 Unrealized Investment Gain/(Loss) are seeded and unused.
- **accepted: MISSING** -- Never presented.
- **idempotent: MISSING** -- An on-chain transaction hash is a perfect natural ref and is unused.
- **married: UNKNOWN** -- Whether fiat on/off-ramps appear in a connected Plaid account. _Depends on which exchange accounts Michael has linked. Not measurable from the source tree._

**If this stays broken:** Personal-entity activity that affects the 1040 rather than the business return. Lowest priority of anything in this census, and recorded so it is not mistaken for an oversight.

### `periodic_and_other.period_close`

A month or year is closed and locked so figures can no longer move.

- Accounts: `40300`, `40400`
- Builds the entry: `src/lib/accounting/period-service.ts#closePeriod`
- Posts the entry: `src/lib/accounting/period-service.ts#closePeriod`

- **exists: PRESENT** -- BK7: closePeriod calls gl_close_period, which refuses while drafts remain in the period; reopenPeriod calls gl_reopen_period with a reason.
- **reachable: PRESENT** -- /admin/books/periods Close / Reopen buttons (closePeriodAction, owner gated, audited).
- **correct: PARTIAL** -- Locks the month. The year-end reclass of income to 40300 Retained Earnings is not yet an automated entry.
- **accepted: PARTIAL** -- The owner closes each month by hand.
- **idempotent: PARTIAL** -- Closing a closed period is refused by gl_close_period; not mutation-probed.
- **married: NOT_APPLICABLE** -- A close moves no money. _It is a reclass within equity._

**If this stays broken:** Without a close, a prior period can silently change after the CPA has filed from it. That is the difference between books and a spreadsheet.

### `periodic_and_other.reversal`

A posted entry is found to be wrong and must be reversed, not deleted.

- Accounts: `10200`, `76040`
- Builds the entry: `src/lib/accounting/period-service.ts#reverseJournal`
- Posts the entry: `src/lib/accounting/period-service.ts#reverseJournal`

- **exists: PRESENT** -- BK7: reverseJournal calls gl_reverse_journal, which writes a draft mirror with opposite signs and links it to the original.
- **reachable: PRESENT** -- /admin/books/periods Reverse form (reverseJournalAction, owner gated, audited).
- **correct: PARTIAL** -- Mirror built in SQL; cost-class preservation not independently tested in TS.
- **accepted: PARTIAL** -- The reversal is a draft the owner posts from Books -> Drafts.
- **idempotent: PRESENT** -- gl_reverse_journal refuses a journal that is already reversed.
- **married: NOT_APPLICABLE** -- A reversal is an internal correction. _No bank line corresponds to a correction of a prior entry._

**If this stays broken:** Once real posting begins, the first mistake will need reversing. There is currently no way to correct a posted entry except by hand-keying the opposite, with no link between the two.

### `periodic_and_other.opening_balance`

Historical balances are loaded when the books are first stood up.

- Accounts: `40400`, `10200`
- Builds the entry: `src/lib/accounting/opening-balance-service.ts#stageOpeningRow`
- Posts the entry: `src/lib/accounting/opening-balance-service.ts#blessOpeningBalances`

- **exists: PRESENT** -- Migration 0176 supplies gl_opening_balances, gl_ob_validate_row, gl_bless_opening_balances and gl_close_opening_balance_equity. BK8 adds opening-balance-service.ts, which stages rows and calls both functions.
- **reachable: PRESENT** -- /admin/books/conversion now has Stage row / Exclude / Remove forms and the Post opening balances (typed POST confirm) and Close 40400 buttons (actions.ts, owner gated, audited).
- **correct: UNKNOWN** -- 40400 Opening Balance Equity is seeded for exactly this purpose. _The opening figures come from the Sage trial balance at 2026-10-31, which Michael enters. Standing rule 1: the census will not invent them._
- **accepted: PARTIAL** -- The owner enters and posts the worksheet; not yet done.
- **idempotent: PRESENT** -- gl_bless_opening_balances returns already_blessed with the original journal on a second press.
- **married: NOT_APPLICABLE** -- Opening balances predate the bank feed. _There is no Plaid history for a balance carried in from Sage._

**If this stays broken:** Everything else in the census assumes a starting point. Until opening balances are loaded, even perfectly wired activity produces a balance sheet that starts from zero.

## What nothing can build yet

These rows are not a wiring job. There is no code that produces the journal entry at
all, so the work is to write it, then wire it.

- `vendor_cycle.purchase_order_commitment` (D-35)
- `periodic_and_other.crypto_activity` (D-45)

## Where a builder already exists and nothing calls it

The cheapest real progress available. The accounting logic is written and tested; only
the path from the screen to the ledger is absent.


## What is deliberately not posted

A `n/a` is a decision, not an omission, and it is recorded so nobody wires it by
mistake later.

- `revenue_and_tax_collected.retail_sale` / `married`: The sale itself has no second arrival. The DEPOSIT of its proceeds does, and that is a different row.
- `revenue_and_tax_collected.excise_liability_split` / `married`: The excise PAYMENT to DOR is a bank movement and is censused separately.
- `revenue_and_tax_collected.discount_and_comp` / `married`: There is no bank line for money that was never collected.
- `revenue_and_tax_collected.refund_or_return` / `married`: Card refunds appear in the settlement row, which is censused there.
- `cost_of_goods_sold.cogs_on_sale` / `married`: No cash moves, so no bank line can duplicate it.
- `cost_of_goods_sold.cutover_inventory_load` / `married`: This product was already bought and paid for under Cultivera and Sage. Its cash left the bank before this platform existed, so there is no second arrival to reconcile against.
- `cost_of_goods_sold.inventory_audit_adjustment` / `married`: Nothing in the bank feed can correspond to a shrink write-off.
- `vendor_cycle.purchase_order_commitment` / `correct`: A plain PO should NOT hit the ledger. Michael asked whether POs are 'properly booked' — the correct answer is that the RECEIPT is booked, not the order. This row exists so that answer is recorded rather than rediscovered.
- `vendor_cycle.purchase_order_commitment` / `accepted`: No entry is due at commitment.
- `vendor_cycle.purchase_order_commitment` / `idempotent`: No entry is due at commitment.
- `vendor_cycle.purchase_order_commitment` / `married`: No entry is due at commitment.
- `vendor_cycle.expense_classified_to_account_and_entity` / `married`: Classification decides how ONE arrival is characterised. The same dollar arriving twice -- once from the system that spent it, once from the Plaid debit that saw it leave -- is the payment event's problem, and it is already tracked on vendor_cycle.vendor_paid_by_ach. Marking this layer PRESENT here would double-count a control that lives elsewhere.
- `vendor_cycle.operating_expense_from_bank` / `married`: There is no in-system counterpart to marry, which is what makes this family safe to auto-post and the right place to start wiring.
- `vendor_cycle.card_bill_paid` / `married`: There is no in-system counterpart. The card feed's own copy is the mirror, and it is deliberately declined rather than matched, because booking both would pay the liability down twice.
- `cash_and_banking.till_open_from_vault` / `accepted`: APPROVAL_EXEMPT_SOURCE_KINDS includes bank. A vault-to-till transfer changes no total and creates no obligation, so there is nothing for an approver to weigh.
- `cash_and_banking.till_open_from_vault` / `married`: There is no bank record of cash moving from a safe to a drawer.
- `cash_and_banking.till_close_to_safe` / `accepted`: The drawer count is itself the human act. A second approval would delay the deposit without adding a second pair of eyes to the cash.
- `cash_and_banking.seal_deposit_bag` / `accepted`: Counting the bag IS the human act, and it is witnessed. A second approval would delay the bank run without adding a second pair of eyes to the cash.
- `cash_and_banking.employee_supply_advance` / `accepted`: The two PINs at cash-out (taker plus a manager or lead) and the different employee's PIN at settle ARE the human acts, the same two signatures form 8.4 asks for. A third approval in the books queue would add no new pair of eyes on the cash.
- `cash_and_banking.employee_supply_advance` / `married`: Money moves from the safe to a person and back. There is no bank record of either leg.
- `cash_and_banking.till_over_short` / `accepted`: The manager's reconcile IS the acceptance. Asking the same person to approve the entry their own count produced adds a click, not a check.
- `cash_and_banking.till_over_short` / `married`: There is no second arrival for money that went missing.
- `periodic_and_other.manual_journal` / `idempotent`: A hand-keyed entry has no external event to key on. Two identical entries may be two genuine entries, so the ledger must not silently merge them.
- `periodic_and_other.manual_journal` / `married`: Nothing automatic produced it, so nothing can duplicate it.
- `periodic_and_other.bo_tax_accrual` / `married`: The PAYMENT is the bank event, and boPaymentEntry is its builder.
- `periodic_and_other.depreciation_booked` / `married`: There is no bank line for a non-cash allocation.
- `periodic_and_other.period_close` / `married`: It is a reclass within equity.
- `periodic_and_other.reversal` / `married`: No bank line corresponds to a correction of a prior entry.
- `periodic_and_other.opening_balance` / `married`: There is no Plaid history for a balance carried in from Sage.

