# Sage 50 Quantum Setup Guide: Greenway Summary Model

*For Michael. Written for an accountant who is rusty, not new. Open in the back office at **Accounting → Sage Bridge → 7 · Sage setup guide**.*

## Who this is for (owner context, on record)
- Greenway is an 8-employee Washington cannabis retailer.
- Michael owns the land, the building and the ATM outright.
- Two paper investors: his mom and his grandpa.
- He uses Sage 50 **Quantum**.
- He does **not** want inventory items in Sage. Lots roll, there are no UPCs, and there are no master products.
- He wants to master: receiving, expenses, payments, sales + COGS, payroll + time cards.

## The core idea: the summary model ("Model A")
The back office is the **perpetual inventory system** (lots, costs, weights). Sage is the **general ledger**. Sage receives only totals:

| What happens | Back office does | Sage receives |
|---|---|---|
| Receive product | Manifest → lots at cost | **Purchases** import: vendor invoice, DR inventory 20009, CR AP 30000 |
| Pay a vendor | ACH / check record | **Payments** import, or a bank line coded in Sage Bridge |
| Sell | Register sales by category | **Cash Receipts** per category customer (01-FLOWER …): CR sales 5000x, CR excise 31000, CR sales tax 31001, DR cash 10000 |
| Cost of goods sold | Weighted cost of every unit sold, by category | **Cash Receipt** on the 07- customer: DR COGS 6000x, CR inventory 2000x |
| Expenses | Plaid bank feed → you code each line once; it remembers | **Payments** (vendor) or **General Journal** (everything else) |
| Payroll | Time clock punches | **Time tickets** (TIME.CSV) → Sage Payroll pulls hours |

So you get detailed sales and COGS **by category** without a single Sage inventory item. COGS is exact because it uses real lot costs, which Sage could not know anyway.

## One-time setup, in this order (back up first: File → Back Up)
1. **Chart of accounts:** a trio per category. Sales `5000x`, COGS `6000x`, Inventory `2000x`. Your current set: 50000–50006 / 60000–60006 / 20000–20006, plus 20009 purchases-default.
   - New detailed category (e.g. ROSIN)? Create its trio in Sage first (Maintain → Chart of Accounts), then add the bucket in Reports → Accounting.
   - Then export CHART.CSV and upload it in **Sage Bridge → 3**.
2. **Fixed assets you own:**
   - `Land` (asset, **never depreciated**).
   - `Building` and `ATM Machine` (fixed assets), each with an `Accumulated Depreciation – …` contra account.
   - Depreciation expense is one General Journal entry per year, from your CPA's schedule. Land and building are usually split by the county assessor's ratio.
3. **Investors:** what the paperwork calls them decides the account.
   - Shares/ownership → equity: `Capital – Mom`, `Capital – Grandpa`.
   - A note → loan payable: `Loan from Mom` (long-term liability), with interest expense when paid.
   - Your own money in and out → `Owner Contributions` and `Owner Draws`, never mixed with theirs.
   - If Greenway is an S corporation, distributions must be **pro-rata** to ownership. Confirm with your CPA.
4. **Tax agencies (by hand; they cannot be imported):**
   - Maintain → Sales Taxes → Agencies: `WA_LCB01` (excise 37%), `WA_DOR01` (state), `WA_DOR02` (local).
   - Maintain → Sales Taxes → Codes: a code of **8 characters or fewer** that groups them.
   - Put that code in Reports → Accounting → Sage settings.
5. **Customers as categories:** one customer per category in each family.
   - `01-` = sales, e.g. 01-FLOWER, 01-PREROLL, 01-CONCENTRATE, 01-EDIBLE, 01-LIQUID, 01-TOPICAL, 01-NON CANNABIS.
   - `07-` = COGS, the same categories again.
   - They are bookkeeping "customers," not people.
6. **Vendors:** your cannabis vendors (01-…) plus expense vendors (03-LOWES, 03-PSE …).
   - Add expense vendors in **Sage Bridge → 2 · Setup → Expense vendors**. The Sage Vendor ID must match exactly.
   - Vendor Defaults: payment methods `Cash`, `Check`, `Electronic`.
7. **Banks:** each bank/card is a cash account in Sage (checking 10005-GRNWY, cash on hand 10000-GRNWY, the ATM settlement account, the credit card as a liability). Map each Plaid bank in **Setup → Banks**.
8. **Payroll and time:**
   - Maintain → Employees: the same IDs you type in **Setup → Employees**. Pay Info: hourly rate on Pay Level 1.
   - Maintain → Inventory Items: one item `HOURS`, Item Class **Activity item**. This is the only "item" you need, and it is not inventory.
   - Put `HOURS` and Pay Level `1` in Setup.
9. **Import templates:** save one per file in File → Select Import/Export.
   - Fields tab: tick exactly the columns in the CSV header, in order.
   - Options tab: tick "First row contains headings."
   - Name them `GW Receipts`, `GW Purchases`, `GW Payments`, `GW Bank GJ`, `GW Time`.

## Import order (every time)
Chart → Vendors (if new) → **Purchases** → **Cash Receipts** (sales + COGS) → **Payments** → **bank General Journal** → **Time tickets** → run Payroll.

Lists come before journals because a journal can only point at IDs that already exist.

## Your rhythm
- **Daily/weekly:**
  - Reports → Accounting: download Cash Receipts + Purchases and import them.
  - Sage Bridge → Bank lines: code new lines (suggestions are pre-ticked).
  - Downloads: "Download + mark sent," then import.
- **Each pay period:** download time tickets → import → Payroll → print/ACH.
- **Monthly:**
  - Reconcile every bank in Sage (Tasks → Account Reconciliation).
  - Compare Sage inventory (20000–20009) to the back office inventory valuation. If they differ, book **one** General Journal entry (DR/CR COGS vs inventory) with the reason in the description.
- **Quarterly/yearly:**
  - Excise and sales tax filings tie to 31000/31001 activity.
  - CPA books depreciation.
  - Year-End Wizard after a backup.

## When an import fails
Copy Sage's exact message into **Sage Bridge → 6 · Import doctor**. It explains the cause and the fix (missing account, missing vendor, out of balance, closed period, duplicate, tax code, field length, template).

If it does not recognize the error, the **Sage advisor** on the same tab answers from the verified Sage knowledge base. Ask it things like "how do I set this up so I can import this?"

## Safety rails built in
- Nothing posts to Sage automatically. You always download and import.
- Bank lines get a batch stamp when you use "mark sent," so the same line can never export twice. Exported lines are locked.
- Chart uploads never delete accounts. Accounts missing from a new file are marked inactive.
- Every save and download is audit-logged.
