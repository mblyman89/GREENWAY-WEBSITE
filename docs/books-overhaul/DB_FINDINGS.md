# Database findings (read-only queries, prod Supabase gidjmpjexowzorfdfbss, 2026-12-13)

Query helper: tools/q.sh / tools/q2.sh (Management API, owner dashboard token). Raw outputs kept in audit/*.json.

## DB-1  Ledger integrity — GOOD
- 13,543 journals. Every journal nets to zero (0 unbalanced). Posted lines net to 0 per entity (greenway 49,968 lines; atm 168).
- Breakdown: pos_sale posted 13,264 (Nov 1→Dec 13); purchase posted 122 (61 `manifest:` bills + 61 `#receipt` goods receipts);
  bank/till-close posted 95 + **draft 46**; atm bank/atm-settle posted 42 (Nov 1→Dec 12) — 0386 is applied and ATM autopost works.

## DB-2  Drafts queue — page broken, 46 till-close drafts invisible  (SEVERITY: HIGH)
- /admin/books/drafts shows "The books refused this entry: column gl_journal_lines.account_code does not exist".
- Cause: `src/lib/accounting/approval-service.ts:245` selects `account_code` from gl_journal_lines; the table has `account_id` (FK to gl_accounts). Needs `gl_accounts!inner(code,name)` join.
- All 46 drafts are till-close over/short entries (Nov 1→Dec 11), total debits $97,111.11. They did not autopost because the TILL-CLOSE template's tolerance was exceeded (over/short ≠ 0).
- CPA flags inside them: SHORT $1,853.00 (Reg 2, 11-01), SHORT $1,290.00 (Reg 1, 11-15), SHORT $579.80 (Reg 2, 11-15) — need investigation before posting. Remaining 43 are < $100.
- Effect on TB: 10110 Tills shows $156,604.68 — cash never moved out of the tills for those 46 closes (and deposits to bank not booked, see DB-5).

## DB-3  The "5 blocked purchases" (EndProduct)  (SEVERITY: HIGH — AP understated)
Purchases → Books lists accepted manifests since 11-01 without a `manifest:<no>` journal. Current list (6 rows):

| Manifest | Vendor | Accepted | Last refusal | Lots | Cost basis* |
|---|---|---|---|---|---|
| POS-IMPORT-a474040b | Cultivera POS migration | 11-01 | none | — | my raw SQL only; the app correctly excludes it (payload_kind filter). Page shows 5. |
| 12075358321394116 | Edgemont Group dba Sungrown | 11-02 | BILL_CATEGORY_REFUSED (32 lots EndProduct) | 32 | |
| 01M624SC4JCCB917 | Bellevue Cannabis Co | 11-03 | BILL_CATEGORY_REFUSED (27 lots) | 27 | |
| 15525378051200700 | Free Rain Farms | 11-03 | BILL_CATEGORY_REFUSED (37 lots) | 37 | |
| 20195430774761170 | Botanical Arts | 11-09 | BILL_NO_BILLABLE_LOTS — all 6 lots free samples. CORRECT, should not be listed as a problem | 6 | $0 |
| WA413287.TRCHWA | Grow Op Farms | 11-25 | BILL_CATEGORY_REFUSED (1 lot) | 76 | |

- The refusals are STALE: they were written before fix D160 (mapLotCategory now files "EndProduct" by state inventory_type). I ran today's mapper over all 178 lots (audit/blocked_lots.json): **177 of 178 now map cleanly**. Only 1 still refuses:
  - Grow Op Farms lot 9abc8eca… "Chronberry Crunch LR Panda Rosin", inventory_type **"Non-Solvent based Concentrate"** ($15.00 unit) → mapper has no rule for that state type. Fix: map "non-solvent based concentrate" → concentrate (rosin/hash). One-line rule + test.
- So the real fix is: (1) add the non-solvent rule, (2) press "Retry bill" for the 4 category manifests (re-runs postManifestVendorBill), (3) stop listing free-sample manifests and migration import as "unbilled".
- The refusal message is ~30 KB of repeated text per manifest (one paragraph per lot). Must be summarised ("32 lots: EndProduct / Concentrate for Inhalation → cartridge …").

## DB-4  Inventory accounts with NEGATIVE balances  (SEVERITY: HIGH — balance sheet not credible)
20020 Popcorn −792.88; 20050 Preroll −2,397.88; 20080 Inf. Preroll −2,560.35; 20090 Inf. Preroll Pack −2,204.72; 20100 Inf. Blunt −192.64;
20120 Cartridge −9,848.41; 20170 Edible Liquid −1,791.65; 20190 Topical −650.86; 20200 Accessories −620.00.
- Cause (likely, to confirm): COGS relieved at sale for goods whose purchase bill never posted (DB-3 manifests, Cultivera migration stock with no opening balance — DB-6), and/or category mismatch between receipt slug and sale slug.

## DB-5  No bank account activity in Greenway  (SEVERITY: HIGH)
- 10200 Bank — Operating has NO posted lines. Vault 10100 = $185,740.12. Deposits (seal-bag / deposit-clear) and vendor payments never posted to the bank. AP 30000 = −$143,764.76 open (no payments booked).
- A CFO cannot reconcile cash: vault + tills = $342k of "cash on hand" is not real.

## DB-6  No opening balances  (SEVERITY: MEDIUM)
- gl_opening_balances is empty. Books start 2026-11-01 with no opening inventory, cash, AP, equity. Migration (Cultivera) stock was sold through COGS without an opening inventory balance → contributes to DB-4.

## DB-7  No expenses / payroll / taxes paid in GL  (SEVERITY: MEDIUM — expected at this stage)
- No 7xxxx operating expense accounts have activity; no payroll; excise 32000 (−$86,288.70) and sales tax 32100 (−$21,780.63) liabilities never relieved by payments.

## DB-8  Periods
- All periods 2026-01→2027-12 open for both entities; none closed. Nov 2026 should be closable once DB-2/3/5 resolved.

## DB-9  ATM entity — GOOD
- 42 settled days posted via ATM-SETTLE; 10300 = $5,910 = surcharge income 51000. Cash dispensed lines net to zero on 10300 (by design).
