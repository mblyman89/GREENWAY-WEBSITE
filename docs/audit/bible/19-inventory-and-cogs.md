# Audit chapter 19: Inventory, receiving, vendor bills and cost of goods

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

From the state manifest to the shelf to cost of goods sold. Under 280E, cost of goods is the only thing the cannabis side may subtract, so each dollar here is worth more than any other expense.

## 2. How it works, with anchors

```
manifest accepted ─► postManifestVendorBill ─┬─ `manifest:<number>#receipt`   Dr 20xxx by group        Cr 20800 In transit
                                             └─ `manifest:<no>` bill    Dr 20800 (+ freight 60800, discounts 60900)   Cr 30000 Payable
sale              ─► `order:<id>#cogs`                                  Dr 60xxx                 Cr 20xxx
restocked refund  ─► `refunds:<day>#cogs`                               Dr 20xxx                 Cr 60xxx     (button only, GW-074)
count, shrink, damage, destroy ─► `inventory-corrections:<day>` from 1/1/2027   Dr 60810   Cr 20xxx     (draft each morning, GW-078)
```

- Cost comes from the lot's `unit_cost_minor_units`, set at receiving from the state's manifest.
- When a sale is larger than the lot's count, `sale-posting-service.ts#findTopUpLot` picks the newest costed lot of that product and adds units, with the note `Auto top-up (D261):`.
- Receiving, conversions and lot screens: chapter 09 and [`atlas/pass-04.md`](atlas/pass-04.md).

**The two COGS methods.** The owner keeps his grandfather's method for the return (decision OD-28). The books show plain purchase cost; the COGS comparison screen (PR #2041) shows both. The audit found no figure on that screen to test yet, because opening inventory is missing (GW-038).

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| **Tie-out 9.** Manifests = bills + receipts | 80 deliveries, $184,333.45; receipts $174,187.51 plus other debits agree; payables $177,970.32, 76 bills | `s5_man`, `s5_man2`, `s5_glinv` | Pass |
| Bill = vendor's printed total | 4 differences; largest -$79.98 | `s5_dev`, `s5_unposted` | **Finding** GW-095 |
| **Tie-out 10.** Inventory in the ledger = shelf at cost | Shelf about $135,238.67; ledger has no opening balance | `s5_lots`, `s5_invgap` | **Finding** GW-038 |
| Cost of goods | $175,105.02 since 11/1 | `s5_cogs` | Pass for what was posted |
| Corrections reach the ledger | None do | `s5_adj`, `s5_adj2` | **Finding** GW-078 |
| Units rolled forward per lot | Opening + received - sold ± adjustments = on hand, after the top-ups are counted | `s5_roll` | Pass |
| Invented units | 553 top-ups, 634 units, $5,755.19; 48 since 11/1 | `s5_topup` | **Finding** GW-094 |
| Returned goods destroyed | 0 of 17 | `s5_ret2`, `s5_destr` | **Finding** GW-093 |
| Accessories bought = accessories sold | Account about -$1,154.00 | `s6_ncadj` | **Finding** GW-053 |

## 4. What is right (do not break it)

- Receipts and bills tie to manifests with no unexplained difference.
- Every sold unit carries a cost from a real lot. No average or guess is used.
- The in-transit account 20800 separates 'goods arrived' from 'bill arrived'.
- The database refuses a hand-written entry to inventory accounts.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-037: The two ways of working out cost of goods had no screen to compare them

**Status:** FIXED (PR #2041); numbers to be proven after opening inventory

**Anchors**

- `src/lib/accounting/s-corporation-year-core.ts`

**What happens.** Built in PR #2041.

**Why it matters.** The owner keeps his grandfather's method for the return (OD-28) and must be able to see the other.

**Proof.** Screen exists. The 2026 comparison is empty until the opening inventory is entered.

**Fix**

1. Prove its numbers after 1/1/2027.

---

### 🔴 GW-038: There is no opening inventory in the books

**Status:** OPEN

**Anchors**

- `src/lib/accounting/migration-stock-core.ts`
- `docs/accounting-bible`

**What happens.** Stock that was on the shelf on 11/1 was loaded for selling, but its cost was never entered in the ledger. As it sells, cost of goods is charged against an inventory balance that never held it.

**Why it matters.** Inventory in the books is far below the shelf, and could go negative. The opening number is also the starting point for the 280E cost of goods calculation.

**Proof.** Shelf at cost 12/24 about $135,238.67. Cost of goods posted since 11/1: $175,105.02, of which about $63,000 came from opening stock.

**Fix**

1. Owner decision 12/25: there is no year-end count. The full scan of every item on October 1, carried forward by the system, is the basis; a full count follows in January or February.
2. On 12/31 after the last sale, press Approve on Books, Leaving Cultivera and Sage, Opening inventory. It saves the shelf at cost, by product group.
3. Post it only after GW-134 is done.
4. Then prove tie-out 10: shelf at cost equals the inventory accounts, per product group. When the later count is finished, book the difference and keep the signed count sheets (26 U.S.C. 471(b), opened 12/25).

**Tests that must fail before the fix**

- Tie-out 10 is zero on 1/1/2027.

**Owner does.** Full stock count at close on 12/31. Keep the signed sheets for 5 years.

---

### 🔴 GW-134: Posting the opening balances on top of the November and December entries would count them twice

**Status:** FIXED: the year-end step is built. The owner presses it on or after 1/1/2027

**Anchors**

- `src/lib/accounting/cutover-inventory-core.ts:731` · `openingPostBlockers`
- `src/lib/accounting/opening-balance-service.ts:147` · `readOpeningBlockers`
- `supabase/migrations/0186_cutover_config.sql:175` · `gl_opening_balance_date`
- `supabase/migrations/0403_year_end_step.sql:130` · `gl_year_end_step`
- `docs/accounting-bible/15-master-plan.md`

**What happens.** The plan is: November and December are practice, and at year end the practice entries are cleared and the opening date is moved from 10/31/2026 to 12/31/2026. That step (bible 15, I-01) was never built. The Post button did not check for it, and the opening inventory panel judged the shelf against 10/31.

**Why it matters.** The 12/31 balances already contain every November and December purchase, sale and payment. With both in the books, inventory, cash, equity and cost of goods would be wrong from the first day of 2027, and the entry would carry the wrong date.

**Proof.** Read 12/25: `gl_bless_opening_balances` dates the entry from `gl_conversion_config`, last read live as 2026-10-31, and checks nothing about existing entries. The ledger already held $175,105.02 of cost of goods since 11/1. Nothing has been posted, so no harm was done.

**Fix**

1. Done: posting is refused while the date is wrong, while any earlier entry remains, or while the shelf was read on another day. The reasons are shown beside the button. The panel now judges the shelf against 12/31/2026.
2. Done: the year-end step (0403) is on the Conversion page. It shows what it will clear and keep, and every reason it may not run. The database refuses it before 1/1/2027, for anyone but the owner, and while any 2026 month is closed.
3. Done: in one transaction it copies each practice entry with its lines to an archive that nobody can change, clears them, moves the opening date to 12/31/2026 and locks 2026. A second press does nothing.
4. Done: after it, no entry dated before 2027 can be added except the opening entry. The lists of missing bills, sales, refunds and ATM loads start at the first day of the books. A 2026 sale returned, tab settled or bill paid in 2027 still finds how it was booked, from the archive.
5. Owner: press it once, on or after 1/1/2027, before posting the opening balances.

**Tests that must fail before the fix**

- openingPostBlockers self-tests: date not moved, one entry left, shelf read on another day, all clear.
- Year-end step: sales, lots and deliveries are unchanged after it; ledger entries before 2027 are 0.
- scripts/recon/year-end-step-0403-pg-check.sql: posted, reversed and waiting entries are cleared and archived whole, 2027 is kept, every refusal changes nothing, and the opening entry then posts on 12/31/2026.

---

### 🟠 GW-053: Accessory purchases never reach the ledger

**Status:** FIXED (GW-053 slice): an accessory invoice drafts its bill (inventory Dr, A/P Cr), payments clear it incl. shop card 7977, Books Health lists invoices with no bill and stock added by hand

**Anchors**

- `src/lib/accounting/sage-alignment-core.ts`
- `src/lib/accounting/ledger-census-data.ts`

**What happens.** Accessories are sold with a cost, but buying them does not add to the accessories inventory account.

**Why it matters.** The account is negative and accessory profit is unreliable. Accessories are the one line 280E may not touch, so the cost is worth recording well.

**Proof.** 175 lines sold at cost, the account stands at about -$1,154.00.

**Fix**

1. Use the existing vendor bill door for accessory suppliers.
2. Or book the card purchase to accessories inventory when the vendor is a known supplier.

**Tests that must fail before the fix**

- Buying 10 units at $3.00 adds $30.00 and selling one removes $3.00.

**Owner does.** Enter the accessory supplier bills since 11/1.

---

### 🟠 GW-078: Inventory corrections never reach the ledger

**Status:** FIXED. From 1/1/2027 each morning's job drafts one entry per finished day for shrink, damage, theft, destruction and count corrections: 60810 against the lot's inventory account. Paid samples and vendor returns are named and left out. 2026 is not backfilled.

**Anchors**

- `src/lib/inventory/disposition.ts`
- `src/lib/accounting/sage-exports.ts`
- `src/lib/accounting/sale-posting-service.ts`

**What happens.** Count corrections, shrink, damage, returns to stock and destruction change the shelf but post no entry.

**Why it matters.** The inventory account drifts away from the shelf with every correction, and shrink is missing from cost of goods, which is the one thing 280E lets the store deduct.

**Proof.** Since 11/1 at cost: counts -$10,845.19 (including an Oct-30 import repair of -$16,676.14), shrink -$72.00, damage -$8.33, other +$9.00, returned stock +$237.66. Entries: 0.

**Fix**

1. Post an entry per adjustment: inventory against a shrink cost account in COGS. Reuse the category map that sale posting uses.
2. Import repairs belong to opening inventory (GW-038), not to shrink. Separate them by reason.
3. Start at 1/1/2027; do not backfill 2026 one by one. The 12/31 count replaces them.

**Tests that must fail before the fix**

- A shrink of 2 units at $5.00 posts $10.00.
- Re-running posts nothing more.
- A restocked refund and its adjustment do not both add the cost (GW-074).

---

### 🟠 GW-093: Seventeen returned items have waited for destruction since 11/2

**Status:** FIXED 12/26/2026 (branch destroy-queue): the Admin home page counts destructions waiting 7 days or more (a store reminder; WAC 314-55-097 sets no number of days), every open one shows its next step and days waiting, none can fall off the list, and several done together are recorded with one form

**Anchors**

- `src/lib/inventory/destruction-lot-status-core.ts:50` · `OPEN_DESTRUCTION_STATUSES`
- `src/lib/inventory/disposition.ts:188` · `pending_quarantine`

**What happens.** Returns marked 'destroy' create a destruction record that starts in quarantine. No one has moved any of them on.

**Why it matters.** Marijuana waste must be recorded and made unusable under WAC 314-55-097. Items that sit unfinished look like missing product.

**Proof.** 21 returned lines: 4 restocked, 17 to destroy (19 units), 0 completed.

**Fix**

1. Add a count of overdue destructions to the daily owner list.
2. Show the exact next step on each one.

**Owner does.** Destroy the 19 units on camera with a witness, then record all 17 with the 'Record them together' form.

---

### 🟠 GW-094: The system adds units to sell more than the shelf count

**Status:** FIXED. A product sold past its lot is proposed for a count (Audits, Exceptions) until it is counted, its added cost comes back out of cost of goods from 1/1/2027, and Counts lists the added units by vendor.

**Anchors**

- `src/lib/accounting/sale-posting-service.ts:45` · `AUTO_TOP_UP_NOTE`
- `src/lib/accounting/sale-posting-service.ts:678` · `findTopUpLot`

**What happens.** When a sale is larger than the lot's count, the system adds the missing units so that the sale can go through (owner decision D261). Each top-up is inventory nobody received.

**Why it matters.** Cost of goods includes units with no purchase behind them. In CCRS a lot can be sold for more than it held, which the state can see (one lot: 16 sold from 15).

**Proof.** 553 top-ups, 634 units, $5,755.19 at cost. 505 are from before the cut-over; 48 since 11/1 for $521.53.

**What a fix touches.** CCRS adjustment rows for the lot.

**Fix**

1. Keep selling (owner rule). Treat each top-up as a question: open a count task for that lot the same day.
2. On the correction, post the cost difference to shrink, so the total cost can never exceed what was bought.
3. Report top-ups by vendor and by receiver. Repeats mean a receiving mistake.

**Tests that must fail before the fix**

- Sale of 2 from a lot of 1 completes and creates one open count task.

**Owner does.** Look at the vendor list on Counts now and then. A vendor near the top again and again is being received short.

---

### 🟠 GW-095: A few vendor bills do not match their invoices

**Status:** FIXED for new deliveries; two past bills need the owner

**Anchors**

- `src/app/admin/books/drafts/actions.ts`

**What happens.** Receipts and bills agree in total, but four differ from the paper.

**Why it matters.** A bill entered too high overpays the vendor; one too low is chased later.

**Proof.** 80 deliveries, $184,333.45 = receipts $174,187.51 plus the other debits; tie-out 9 passes. Differences: Fire Bros manifest 21915419456650246 $7,529.23 against $7,449.25 (-$79.98); Harmony +$0.08; Nalley +$0.27; Translucency printed total $0.00 against $1,457.82. Bellevue credit -$299.70 is in a draft to 60900 as decided.

**Fix**

1. At receiving, make the printed total a required field and show the difference before posting.

**Tests that must fail before the fix**

- tests/compliance/gw095-invoice-total.test.tsx

**Owner does.** Fix Fire Bros by +$79.98. Read the Translucency invoice.

---

### 🟡 GW-051: Some purchases post without the owner's review

**Status:** ACCEPTED-RISK

**Anchors**

- `src/lib/accounting/posting-service.ts`

**What happens.** An accepted manifest posts its bill at once.

**Why it matters.** This is how the owner asked it to work; the bill comes from the state's manifest.

**Proof.** Read in code; 76 bills, all balanced.

**Fix**

1. Keep. Show a weekly list of bills posted without review.

---

### 🟡 GW-054: About $31,000 of cost went through the wrong product group

**Status:** ACCEPTED-RISK

**Anchors**

- `src/lib/accounting/sale-posting-service.ts`

**What happens.** Some lots are grouped differently when bought and when sold.

**Why it matters.** Total cost of goods is right. Group margins are not.

**Proof.** Carried from the strategy report, 12/24. The owner has asked for category and type mismatches to be ignored.

**Fix**

1. No work now, by owner decision. The 12/31 opening count by group resets it.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **Physical count:** the 12/31 count is the real test of this chapter.
- **Cost on each lot against each paper invoice:** checked in total per manifest, not per line.
- **Conversions** (a lot split or repacked): code read; no test case run.
- **Sage's December inventory value:** needed to explain the difference between the opening count and Sage.

## 7. What SHOULD never happen

- Cost of goods includes a unit nobody bought.
- Inventory in the ledger goes below zero for any group.
- Product is destroyed, returned or lost without an entry and a record.
- A bill is paid for more than the invoice.
