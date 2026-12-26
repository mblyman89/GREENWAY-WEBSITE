# Audit chapter 17: Sales, from the register to the ledger

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

Every sale since 11/1/2026: what the customer paid, what the books recorded, tax inside the price, refunds, and sales that got stuck.

## 2. How it works, with anchors

```
iPad cart ─► payment ─► POST /api/pos/sync ─► sync-store ─► runCompletionGate ─► setOrderStatus("completed")
                                                 │ refused?                         │
                                                 ▼                                  ├─► postSaleForOrder ─► ledger (2 entries)
                                         pos_sale_events 'exception'                ├─► stock reduced (lots)
                                         (cron exception-retry, every 5 min)        └─► CCRS Sale rows, weekly (chapter 24)
```

**The two entries for a sale** (`src/lib/accounting/sale-journal-core.ts`, posted by `sale-posting-service.ts#postSaleForOrder`):

| Key (`source_ref`) | Debit | Credit |
|---|---|---|
| `order:<id>#revenue` | 10110 Tills, what the customer paid | 50xxx Sales by group; 32000 Excise (37%); 32100 Sales tax |
| `order:<id>#cogs` | 60xxx Cost by group | 20xxx Inventory by group |

**Tax math, tax-included price P in cents:** excise = round(P × 3700 / 14630); sales tax = round(P × 930 / 14630); revenue = P minus both. Non-cannabis uses 930 / 10930. The rate changes on 1/1/2027 (GW-067, chapter 22).

**The refund entry** (`refund-journal-core.ts`, one draft per day, `refunds:<day>`): debit 50910, 32000, 32100; credit 10110 (drawer) or 10100 (safe). Cost side `refund-cogs-core.ts`: only a restocked item goes back to inventory.

**What the completion gate checks, in order** (`completion-gate.ts` header): already completed; sales hours; recall hold; expired stock; price recompute; loyalty code; medical card; high-THC medical rule; sales limits; exempt-sale record. It does NOT check lab results (GW-077).

**When posting to the ledger fails** the sale still completes. It then shows on `/admin/books/unbooked-sales`, which can re-post it. This is the right order: the customer has left with the product.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| **Tie-out 1.** Register sales = ledger sales | Orders 8,508, $443,455.12. Ledger 8,506, $443,378.92. Difference $76.20 = two known sales | `s3_tie1`, `s3_x24` | Partly GW-045 |
| No sale posted twice | 0 | `s3_dup` | Pass |
| Every amount equal, order by order | 0 different | `s3_tie1` | Pass |
| Order total = sum of lines | 0 different | `s3_tie1` | Pass |
| Entry date = Pacific sale date | 0 different | `s3_tie1` | Pass |
| **Tie-out 2 and 3.** Tax in the ledger = tax on receipts | Within 3 cents per order on 3,418 orders, $34.92 in total absolute | `s3_tie1` | **Finding** GW-076 |
| Excise and sales tax totals | Excise $111,602.39; sales tax $28,227.86; net revenue $303,548.67 | `s3_acct` | Pass |
| Refunds in the ledger | 0 of 21 ($622.59) | `s3_returns`, `s3_refj` | **Finding** GW-074 |
| Every paid sale completes | 7 parked, $659.25; plus one on 12/24, $39.00 | `s3_exc`, `s3_ready` | **Finding** GW-075 |
| Sales flagged but booked | 606 with a FLAG note (topped-up lot, or cost by barcode) | `s3_ev` | See GW-094 |
| Medical exempt sales | None recorded, as expected: not endorsed | `s3_med` | Pass |
| Voids | None since 11/1 | `s12_void` | Pass |
| Failed lab lots sold | 0 failed lots ever | `s12_lab` | Pass, backstop missing GW-077 |

## 4. What is right (do not break it)

- Sale entries are created in pairs. There is no way to post revenue without cost.
- The key `order:<id>#revenue` makes a repeat post harmless. 17,012 entries, no duplicates.
- `orders.pos_client_uuid` is unique, so an offline sale sent twice is one order.
- Tax liabilities never touch an income account.
- The $76.20 difference is explained to the cent.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-074: Refunds have never reached the ledger

**Status:** FIXED (PR #2052, merged in #2054); drafts are made the next morning, the owner approves them

**Anchors**

- `src/lib/accounting/refund-posting-service.ts:348` · `draftRefundsForDay`
- `src/app/admin/books/drafts/actions.ts:28` · `draftRefundsForDay`
- `src/lib/accounting/refund-journal-core.ts`
- `src/lib/accounting/refund-cogs-core.ts`

**What happens.** The code that turns a day's refunds into an entry is written and tested, but the only thing that calls it is a button on the Drafts page. It has never been pressed. No scheduled job and no sale step does it.

**Why it matters.** Revenue, excise and sales tax are overstated by every refund, and till cash in the books is higher than the real cash.

**Proof.** Live 12/24: 21 refunds since 11/1 for $622.59 (Nov 12 for $378.09, Dec 9 for $244.50), containing excise $157.46 and sales tax $39.55. Refund journals: 0. The same $622.59 shows in the till account tie-out (chapter 18).

**What a fix touches.** GW-107 must use the same refund date. LIQ-1295 already subtracts refunds, so the ledger will move TOWARD the return.

**Fix**

1. Today, no code: press the button for each refund day. The list of days is in s3_returns; the page shows them.
2. Then post refunds at the moment they happen, the way postSaleForOrder does for sales, using the same day function so there is one path.
3. Cost side: a restocked item goes back to inventory at its original cost; a destroyed item does not (see GW-078).
4. Add a daily catch-up and a Books Health line: 'refunds without an entry'.

**Tests that must fail before the fix**

- A register refund creates one posted entry and pressing the button afterwards adds nothing.
- A refund of a December sale made in January uses December's tax rate (GW-067).
- Till tie-out returns to zero.

**Owner does.** Books, Drafts, 'Draft refunds for a day': do each day with a refund, then approve.

---

### 🔴 GW-075: Seven sales that customers paid for never completed

**Status:** FIXED (PR #2052, merged in #2054)

**Anchors**

- `src/lib/orders/completion-gate.ts:61` · `expiredBlockRefusal`
- `src/lib/orders/completion-gate.ts:113` · `runCompletionGate`
- `src/lib/inventory/expired-stock-store.ts:54` · `readExpiredActiveLots`
- `src/app/api/pos/menu/route.ts`

**What happens.** The register lets the clerk sell the item and takes the money. When the sale reaches the server, the completion check refuses an expired edible and parks the sale. The money is in the drawer but there is no completed order, no ledger entry, no CCRS row and no stock reduction.

**Why it matters.** Cash without a sale, unreported excise and sales tax, and a state report that is short. The check protects the state's rule against expired edibles, but it runs too late to protect anything.

**Proof.** Live 12/24, 7 orders for $659.25: 4AHCP6 $22.00 (12/8), ZN6X5Q $11.00 (12/10), SDW3E3 $135.90 (12/12), 7XWVH5 $117.60 (12/15), X6GHLD $44.00 (12/15), UFMTLM $136.00 (12/16), RVUMAS $192.75 (12/20). The expiry dates behind them look false: the import wrote a lab-test date as an expiry (43 lots, data fix written, not run). One more from 12/24, GW-HFBB-MT74 $39.00, is parked on a loyalty check.

**What a fix touches.** Completion gate callers (register sync, pickup, back office), CCRS rows, ledger posting.

**Fix**

1. First run docs/sql false-expiry fix (dry run, then real), then finish the seven from Sync Exceptions.
2. Refuse BEFORE payment: the register menu already carries expired lots. Block an expired edible at scan with a manager message, online and offline.
3. After payment never refuse. Complete the sale, record the violation, and alert the owner, because the product already left the store. This matches 'Everything must sell. No exceptions. We will fix it all later.'
4. Same for loyalty checks: complete the sale and record the points problem.

**Tests that must fail before the fix**

- Scan an expired edible: refused before tender.
- An offline sale of an expired edible arrives: completed, flagged, posted, reported.
- No sale event with a tender can end in a parked state without an owner alert the same hour.

**Owner does.** Run the false-expiry data fix, then complete the seven parked sales and the 12/24 one.

---

### 🟡 GW-045: Two completed sales have no ledger entry ($76.20)

**Status:** FIXED (PR #2052, merged in #2054)

**Anchors**

- `src/lib/accounting/sale-posting-service.ts`
- `src/lib/orders/orders-store.ts:1030` · `postSaleForOrder`

**What happens.** GWY-73CCE8 ($51.20) was refused by the books and GWY-PMLA3F ($25.00) was never sent. The sale screen does not stop for a posting failure, which is right, but nothing retries it by itself.

**Why it matters.** This is the entire difference in tie-out 1.

**Proof.** Tie-out 1, 11/1 to 12/24: 8,508 completed orders, $443,455.12; 8,506 revenue entries, $443,378.92; difference $76.20 = these two. No duplicates and no wrong amounts.

**Fix**

1. Repost both on /admin/books/unbooked-sales.
2. Add a daily retry of completed orders without an entry (the exception-retry job is the natural home).

**Tests that must fail before the fix**

- A sale whose posting failed is posted by the next daily run, once.

**Owner does.** Books, Unbooked Sales: repost the two.

---

### 🟡 GW-076: The tax on a sale is worked out two ways that can differ by up to three cents

**Status:** OPEN

**Anchors**

- `src/lib/accounting/sale-journal-core.ts:67` · `roundingResidualCents`
- `src/lib/orders/order-pricing-core.ts`

**What happens.** The register rounds tax per line. The ledger rounds the whole order. Totals always match; the split between revenue, excise and sales tax can differ by up to 3 cents.

**Why it matters.** The tax accounts will never tie to the penny to the receipts. The amount is trivial and goes both ways.

**Proof.** 3,418 of 8,506 orders differ, never by more than 3 cents, $34.92 in absolute total.

**What a fix touches.** Do this together with GW-067; both touch the same function.

**Fix**

1. Post the tax amounts the receipt printed instead of recalculating them, and keep the recalculation as a check with a 3 cent limit.

**Tests that must fail before the fix**

- Ledger excise and sales tax for a day equal the sum printed on receipts, exactly.

---

### 🟡 GW-111: The website price estimator shows medical prices when its settings cannot be read

**Status:** FIXED 12/25

**Anchors**

- `src/app/api/estimator/route.ts:76` · `endorsed: false, exciseActive: false`

**What happens.** If the settings read fails, the fallback says the store IS medically endorsed and the excise exemption is active. The normal path says the opposite, correctly.

**Why it matters.** The store is not endorsed. A customer could be shown a price without excise that the store cannot give.

**Proof.** Read in code 12/25, line 74 against line 63.

**Fix**

1. Set both fallback values to false.

**Tests that must fail before the fix**

- Settings read throws: context.medical.endorsed is false.

---

### 🔵 GW-077: The completion check does not look at lab results

**Status:** OPEN

**Anchors**

- `src/lib/orders/completion-gate.ts:113` · `runCompletionGate`
- `src/app/api/pos/menu/route.ts`

**What happens.** A comment in the menu route says the completion gate stops a sale of a lot that failed testing. It does not: nothing in the gate reads lab results. If reading lab results fails while the menu is built, those lots are still offered.

**Why it matters.** Selling a lot that failed testing would break WAC 314-55-102. Nothing has failed so far, so this is a missing backstop, not an event.

**Proof.** Live 12/25: 0 failed lots ever; 0 active in-stock lots without a lab link; 63 of 2,739 active in-stock lots have a result whose pass or fail is empty.

**Fix**

1. In the menu route, treat a failed lab read as 'unknown' and show the lot with a warning, but block a known fail.
2. In the gate, record (not refuse, after payment) a sale of a failed lot and alert.
3. Correct the comment.
4. List the 63 lots with an empty result for the owner to check against the certificate.

**Tests that must fail before the fix**

- Lot with passed = false is not in the register menu.
- Lab read fails: lots remain, marked unchecked.

---

### 🔵 GW-112: The duplicate check for offline voids looks at a column that does not exist

**Status:** FIXED

**Anchors**

- `src/lib/pos/offline-reversal-store.ts:94` · `after_json->>clientUuid`

**What happens.** It searches `audit_logs.after`, but the column is `after_json`. The error is ignored, so the check never finds anything.

**Why it matters.** A void that is sent twice is still stopped, because processVoidSale re-checks whether the sale can be voided. The second one is refused or flagged, not refunded twice. The safety net is just missing.

**Proof.** Column names compared with the live schema 12/25. No void sales since 11/1.

**Fix**

1. Done: it searches `after_json->>clientUuid`, and a failed search stops the void instead of being ignored.
2. Done: searched all of src for other `after->>` uses. There were none.

**Tests that must fail before the fix**

- Same offline void sent twice: second returns 'already done'.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **Live tests on a real iPad** (offline all day, midnight crossing, printer out): not done in this audit; chapters 01 to 04 describe earlier tests.
- **Discount stacking:** order math tied out for all 8,508 real orders, but not every possible combination was tried.
- **Website orders** were included in the tie-out; the public checkout page was not clicked through.
- **Merchandise website** belongs to another company (GW-062) and was only listed.

## 7. What SHOULD never happen

- Money in a drawer with no completed order behind it.
- A sale refused after the customer has paid.
- Two revenue entries for one order.
- A refund that changes only one of: drawer, stock, ledger, CCRS, tax return.
