# Start here: the audit bible

> **Owner, verbatim:** "Anchor and PIN code and logic and such for easy finding later. Write up this audit bible in a way that is best suited for you to read and understand and use when fixing and hardening after the audit is finished. I want this bible to be thick, filled with everything [pertinent] and relevant. Be all inclusive and don't take shortcuts or make assumptions. Validate all your findings and questions and searching."
>
> **Read live:** 12/24 and 12/25/2026 (UTC). **Code:** `89e3eb5`. **No product code was changed by this audit.**

## 1. How to use this when fixing

1. Pick the next item from **Fix order** (section 4).
2. Open its fix card in the chapter. It has the anchors, the proof, the steps, and the tests that must fail first.
3. **Check the claim again** in the code and the database. Things move.
4. Look up what else touches it: [`atlas/tables-to-code.md`](atlas/tables-to-code.md), [`atlas/functions-to-code.md`](atlas/functions-to-code.md), or `atlas/pass-01.md` to `pass-10.md`.
5. Read section 4 of the chapter, "What is right". Do not break it.
6. Write the failing test, fix, run the checks in [chapter 25](25-jobs-and-operations.md).
7. In `findings.json`, set `status` to `FIXED (PR #n, <sha>)`. Then run `node scripts/audit-bible/findings.cjs`.
8. Migrations are run by the owner, never by a merge (GW-066).

**CCRS code:** open `docs/ccrs-bible/00-INDEX.md` first. AGENTS.md requires it.

## 2. What is in here

| File | What it holds |
|---|---|
| `00-START-HERE.md` | This page: order of work, tie-outs, what was not checked |
| [`findings.json`](findings.json) | The one place a finding is edited. Cards, `FINDINGS.md` and the table below are generated from it |
| `01` to `14` | Older chapters on how each area works. Where 15 to 25 disagree, trust 15 to 25 |
| [`15`](15-access.md) Access · [`16`](16-database.md) Database · [`17`](17-sales-to-ledger.md) Sales · [`18`](18-drawers-and-cash.md) Cash · [`19`](19-inventory-and-cogs.md) Inventory · [`20`](20-bank-and-cards.md) Bank · [`21`](21-payroll-audit.md) Payroll · [`22`](22-taxes.md) Taxes · [`23`](23-ledger-and-reports.md) Ledger · [`24`](24-ccrs-audit.md) CCRS · [`25`](25-jobs-and-operations.md) Jobs | This audit: map, checks, what is right, fix cards, what was not checked |
| [`atlas/`](atlas/) | Every screen, action and route with its guard, tables and database functions |
| [`coverage.csv`](coverage.csv) | The 5,065-row checklist, with result and evidence per row |
| [`evidence/queries.md`](evidence/queries.md) | Every live query, read only, so any number can be read again |
| `scripts/audit-bible/` | `scan`, `atlas`, `columns`, `rpcs`, `findings` |

**Levels:** 🔴 critical · 🟠 moderate · 🟡 low · 🔵 hardening · 🟢 improvement.

## 3. The slices

| Slice | Subject | How it was done | Chapter |
|---|---|---|---|
| S0 | Map of the whole system | Parser over every source file: 1,850 entry points | atlas |
| S1 | Migrations | Live tables, functions, triggers and rules compared with every migration file | 16 |
| S2 | Logins and database locks | Every rule and grant read live; attacks tried on a local copy | 15, 16 |
| S3 | Sales to ledger | Every completed sale since 11/1 added up | 17 |
| S4 | Drawers, bags, vault, ATM | Every session, bag and load since 11/1 | 18 |
| S5 | Inventory and cost of goods | Every delivery, bill and cost entry since 11/1 | 19 |
| S6 | Bank and cards | Every bank line since 11/1 | 20 |
| S7 | Payroll | Rules tested against official tables; no real run exists yet | 21 |
| S8 | Taxes | Returns, rates and due dates | 22 |
| S9 | Ledger and reports | Integrity checks over every posted entry | 23 |
| S10 | CCRS | Every sale line compared with every filed file | 24 |
| S11 | Jobs and code names | 24 jobs read; 20,578 names checked against the live database | 25 |
| S12 | Write-up | Findings, anchors, checklist | this page |

## 4. Fix order

Dates first, then risk. Slices are grouped to save build minutes.

| # | Slice | Findings | Why now |
|---|---|---|---|
| 1 | Sales tax 9.4% on 1/1/2027, chosen by date | GW-067 | Wrong tax on every sale from the first one on 1/1 |
| 2 | FUTA credit | GW-070, GW-103, GW-117 | First payday is in early January |
| 3 | CCRS: held sales, honest status, late flag | GW-068, GW-069, GW-110, GW-118 | Sales the state has not been told about |
| 4 | Payroll can run: split screen, salary, sick leave, exemptions, voluntary items | GW-082, GW-081, GW-071, GW-100, GW-102, GW-129 | The first pay run would be refused, or pay $0 |
| 5 | Database and file locks, in one migration | GW-072, GW-073, GW-087, GW-088, GW-089, GW-123, GW-126, GW-127 | One stolen login could erase state records |
| 6 | Correct an entry after reversing it | GW-109, GW-119 | Every later correction depends on it |
| 7 | Bank deposits and vault cash | GW-080, GW-079, GW-113 | The books show $257,455.36 in the vault |
| 8 | Bills for the landholding company, both halves together | GW-096, GW-114, GW-050, GW-128 | Owner's 280E decision; cannot be recorded today |
| 9 | Parked sales and refunds | GW-075, GW-074, GW-107, GW-045 | Income and taxes are off until done |
| 10 | LIQ-1295 stops when sales fail to load | GW-106, GW-040, GW-108 | A wrong return would look fine |
| 11 | Inventory corrections, destruction, accessories, opening stock | GW-078, GW-093, GW-053, GW-038 | Year-end stock and cost of goods |
| 12 | Drawers and tabs | GW-090, GW-091, GW-044, GW-092 | Cash that is not in the books |
| 13 | Card refunds, personal charges, checks, card refresh | GW-097, GW-098, GW-099, GW-048, GW-115 | Needed before the first card reconciliation |
| 14 | Doors: reports, cron, forms, sign-in link, webhook key | GW-083, GW-084, GW-085, GW-086, GW-124, GW-125 | Hardening |
| 15 | Job alarm and a restore test | GW-116, GW-055 | So a stop is noticed |
| 16 | Payroll after the first payday: which runs count and how to void one (done), holiday paydays and final checks (done), yearly exempt W-4 (done), failed reads (done), W-2 names and owner premium (done), dated raises (done), overtime on the W-2 | GW-143, GW-142, GW-141, GW-148, GW-149, GW-150, GW-140, GW-151, GW-147 | GW-151 before the first 2027 W-2 |
| 17 | Everything left | The table below | Batches |

## 5. The numbers that must match

| # | This | Must equal | Result |
|---|---|---|---|
| 1 | Register sales | Sales in the ledger | **$76.20 apart**, two sales, cause known (GW-045) |
| 2 | Excise on receipts | Ledger, LIQ-1295 | Matches within rounding of 3¢ a sale (GW-076). Refunds missing from the ledger (GW-074) |
| 3 | Sales tax on receipts | Ledger, DOR | Same as 2 |
| 4 | Gross sales on the DOR return | Ledger income | **Not proven.** Refunds are treated differently (GW-107) |
| 5 | Sales in CCRS | Register sales | **895 lines, $17,292.86, not reported** (GW-068) |
| 6 | Drawer counts | Expected cash | **$4,477.17 short** in total (GW-044) |
| 7 | Cash bags | Bank deposits | **Fails** (GW-079, GW-080) |
| 8 | Bank and cards in the ledger | Statements | **Not possible yet** (GW-039) |
| 9 | Manifests | Bills and receipts | **Matches** |
| 10 | Inventory in the ledger | Shelf × cost | **Not possible yet:** no opening inventory (GW-038) |
| 11 | Unpaid bills | Bill report, vendor statements | Bills are booked, payments mostly are not (GW-099, GW-115) |
| 12 | Pay run totals | Ledger, bank, year to date | **Not possible yet:** no pay runs |
| 13 | Forms 941 | W-3, 940 | **Not possible yet** |
| 14 | Tax deposits | EFTPS, 941 line 13 | **Not possible yet** |
| 15 | Payroll here | Payroll in Sage | **Starts in January** |
| 16 | Trial balance | Zero | **Zero** |
| 17 | Profit | Change in equity | Fixed in PR #2041; prove on 1/1/2027 |
| 18 | Owed between companies | Opposite sign | $0.00, because nothing can be booked yet (GW-096) |

## 6. Migrations and data fixes

**Migrations:** 0001 to 0397 are live and all their files are on `main`. 0393 to 0397 were run on 12/25 and checked. That day's comparison matched 1,280 live functions, triggers and rules with the files. Two differ, both on purpose on the local copy only: `media_vector_search` and `media_vector_neighbors` are stand-ins there.

| Data fix in `docs/sql/` | State |
|---|---|
| `ba5_till_close_tolerance_25` | Done 12/25: $5 to $25 |
| `ba5b_seal_and_bank_old_bags` | Done 12/25: 16 bags sealed, $109,178.16. 9 bags, $53,692.91, left for a recount |
| `ba5c_draft_atm_loads`, `ba5d_draft_cash_withdrawals` | **Run 12/26 (UTC).** 96 loads, $253,220.00; 4 withdrawals, $14,630.00. All drafts |
| `ba4c_credit_bills_and_check_7182` | Leaves 3 bills in draft |
| `ba10_bank_accounts_debit_normal` | Done |
| `bk1`, `bk2`, `bk3` | Done in effect |
| `lot-status-fix` | Done 12/25 |
| `expiry-false-coa-dates` | Done 12/25 |

## 7. What was not checked

**This audit is not finished in the strict sense of the strategy report.** That plan asks for seven steps on each of 5,065 rows. The money was added up in full. Most code files were not read line by line. See section 8 of this page for the counts.

The main gaps, so nobody assumes otherwise:

- **No real paycheck, no bank statement match, no Sage comparison, no restored backup.** Each needs something that does not exist yet.
- **The state's own CCRS records.** Only our filed files were compared.
- **Screens were not clicked** in a real browser as each role.
- **The merchandise store** was mapped but not audited.
- **Settings outside the code:** Vercel firewall, Supabase sign-up switch, Vercel job history.
- **Tax positions** (280E, officer coverage, Notice 2027-6) belong to the CPA and the agencies.

Each chapter lists its own gaps in section 6, marked `UNVERIFIED`.

<!-- COVERAGE:START -->
## 8. How much of the checklist is done

Counted from `coverage.csv` by `scripts/audit-bible/coverage.py`. **Partly** means one part was checked, such as who can open a screen, but not the rest. **Not checked** includes files that were mapped but not read line by line.

| Pass | Rows | Pass | Finding | Fixed | Not used | Blocked | Partly | Not checked |
|---|---|---|---|---|---|---|---|---|
| 1 Logins and access | 814 | 539 | 128 | 0 | 0 | 1 | 108 | 38 |
| 2 Setup, opening balances and Sage cut-over | 47 | 1 | 4 | 0 | 0 | 6 | 0 | 36 |
| 3 Sales, drawers and cash | 857 | 2 | 24 | 0 | 0 | 0 | 273 | 558 |
| 4 Inventory, purchasing and COGS | 963 | 0 | 14 | 0 | 0 | 0 | 528 | 421 |
| 5 Bank, cards and loans | 140 | 3 | 12 | 0 | 0 | 1 | 39 | 85 |
| 6 Payroll | 372 | 10 | 36 | 19 | 0 | 7 | 176 | 124 |
| 7 Taxes and returns | 124 | 7 | 19 | 1 | 0 | 3 | 44 | 50 |
| 8 Ledger, reports and month-end | 337 | 27 | 33 | 3 | 0 | 5 | 112 | 157 |
| 9 LCB and CCRS compliance | 197 | 0 | 8 | 0 | 0 | 0 | 80 | 109 |
| 10 Everything else | 1,214 | 0 | 16 | 0 | 0 | 0 | 486 | 712 |
| **All** | 5,065 | 589 | 294 | 23 | 0 | 23 | 1,846 | 2,290 |

**Next audit work,** after the fixes in section 4: the calculation and rule files in passes 3, 4 and 5, then the actions, then the screens in a browser.
<!-- COVERAGE:END -->

## 9. Every finding from this audit

Older findings, GW-001 to GW-036, are in [`../FINDINGS.md`](../FINDINGS.md).

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

| | No. | Finding | Chapter | Status |
|---|---|---|---|---|
| 🔴 | GW-037 | The two ways of working out cost of goods had no screen to compare them | [19](19-inventory-and-cogs.md) | FIXED (PR #2041); numbers to be proven after opening inventory |
| 🔴 | GW-038 | There is no opening inventory in the books | [19](19-inventory-and-cogs.md) | OPEN |
| 🔴 | GW-039 | No bank or card account has been reconciled | [20](20-bank-and-cards.md) | PARTLY FIXED; the screen, the database and the Books Health check work. It closes when the 12/31/2026 statements are signed off |
| 🔴 | GW-040 | The November LIQ-1295 is not marked as filed | [22](22-taxes.md) | OPEN (owner) |
| 🔴 | GW-041 | 2026 federal payroll deposits were made late and in batches | [21](21-payroll-audit.md) | OPEN |
| 🔴 | GW-063 | Last year's profit was not carried to retained earnings | [23](23-ledger-and-reports.md) | FIXED (PR #2041) |
| 🔴 | GW-064 | A one-month income statement printed the year to date | [23](23-ledger-and-reports.md) | FIXED (PR #2041) |
| 🔴 | GW-065 | There was no printable pay statement | [21](21-payroll-audit.md) | FIXED (PR #2041) |
| 🔴 | GW-066 | Supabase runs new database files by itself when code is merged | [16](16-database.md) | FIXED (owner turned the switch off 12/25; the check on #2054 reads "skipped") |
| 🔴 | GW-067 | Sales tax goes to 9.4% on 1/1/2027 and the rate is written into the code as 9.3% | [22](22-taxes.md) | FIXED (PR #2044, 85714ed) |
| 🔴 | GW-068 | 895 cannabis sale lines ($17,292.86) were sold but never reported to the state | [24](24-ccrs-audit.md) | FIXED (PR #2048, merged in #2054) |
| 🔴 | GW-070 | Federal unemployment tax (FUTA) is calculated about nine times too high | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🔴 | GW-071 | Sick leave is never earned automatically, and approved sick leave is never paid | [21](21-payroll-audit.md) | FIXED (PR #2046, 42544a6) |
| 🔴 | GW-072 | Any staff login can change or delete sales, inventory and other records directly in the database | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🔴 | GW-073 | An admin can make himself owner | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🔴 | GW-074 | Refunds have never reached the ledger | [17](17-sales-to-ledger.md) | FIXED (PR #2052, merged in #2054); drafts are made the next morning, the owner approves them |
| 🔴 | GW-075 | Seven sales that customers paid for never completed | [17](17-sales-to-ledger.md) | FIXED (PR #2052, merged in #2054) |
| 🔴 | GW-079 | The vault in the books only grows: ATM loads and bank deposits never take cash out of it | [18](18-drawers-and-cash.md) | PARTLY FIXED (PR #2049, merged in #2054); 16 old bags sealed 12/25; 96 old ATM loads drafted 12/26 UTC; 9 bags wait |
| 🔴 | GW-080 | The bank deposit clearing screen can never work | [20](20-bank-and-cards.md) | FIXED (PR #2049, merged in #2054) |
| 🔴 | GW-081 | A salaried person is paid $0.00 with no warning | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🔴 | GW-082 | The payroll entry will be refused, because managers have no saved time split and there is no screen to enter one | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🔴 | GW-088 | A posted ledger line can be moved to another entry | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🔴 | GW-096 | Bills paid for the landholding company cannot be recorded at all | [20](20-bank-and-cards.md) | FIXED (PR #2051, merged in #2054); the yearly settle-up is a question for the CPA |
| 🔴 | GW-109 | After an entry is reversed, the correct version cannot be posted | [23](23-ledger-and-reports.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🔴 | GW-123 | Any staff login can delete lab certificates and state records, and can read the Sage payroll uploads | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🔴 | GW-134 | Posting the opening balances on top of the November and December entries would count them twice | [19](19-inventory-and-cogs.md) | FIXED: the year-end step is built. The owner presses it on or after 1/1/2027 |
| 🔴 | GW-136 | Payroll could be posted for hours nobody approved, and hours could change after they were paid | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🔴 | GW-138 | The pay run never compared a wage with the minimum wage | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🔴 | GW-139 | Consumer debt and student loan orders could be entered but were never taken from the check | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🔴 | GW-143 | A wrong payroll run could not be voided, and the tax returns counted runs that were never posted or were reversed | [21](21-payroll-audit.md) | FIXED (PR #2058) |
| 🔴 | GW-149 | The legal name typed at payroll setup was thrown away, so no W-2 could be made | [21](21-payroll-audit.md) | FIXED (PR #2059) |
| 🟠 | GW-042 | There were no 1099 vendor totals | [22](22-taxes.md) | FIXED (PR #2041) |
| 🟠 | GW-043 | 79 draft entries have waited since November | [23](23-ledger-and-reports.md) | OPEN |
| 🟠 | GW-044 | Drawers are $4,477.17 short since 11/1, mostly from typing mistakes on a few days | [18](18-drawers-and-cash.md) | OPEN |
| 🟠 | GW-048 | The business credit card is not updated by any scheduled job | [20](20-bank-and-cards.md) | FIXED: refreshed every morning |
| 🟠 | GW-049 | Two $35,000 tax payments look like personal estimated tax | [20](20-bank-and-cards.md) | OPEN |
| 🟠 | GW-050 | Building bills are paid by the store for the landholding company | [20](20-bank-and-cards.md) | SETTLED (decision made; build is GW-096) |
| 🟠 | GW-052 | S corporation papers are missing from the system | [22](22-taxes.md) | OPEN (owner) |
| 🟠 | GW-053 | Accessory purchases never reach the ledger | [19](19-inventory-and-cogs.md) | FIXED (GW-053 slice): an accessory invoice drafts its bill (inventory Dr, A/P Cr), payments clear it incl. shop card 7977, Books Health lists invoices with no bill and stock added by hand |
| 🟠 | GW-055 | No backup has ever been restored to prove it works | [25](25-jobs-and-operations.md) | OPEN |
| 🟠 | GW-056 | Reports did not open down to the entry behind a number | [23](23-ledger-and-reports.md) | PARTLY FIXED (PR #2041; #2042 waiting) |
| 🟠 | GW-057 | Payroll summary, payroll taxes and employer cost reports were missing | [21](21-payroll-audit.md) | FIXED (PR #2041) |
| 🟠 | GW-061 | The system description has no accounting chapters | [23](23-ledger-and-reports.md) | OPEN |
| 🟠 | GW-069 | A CCRS week is marked clean while rows were held back | [24](24-ccrs-audit.md) | FIXED (PR #2048, merged in #2054) |
| 🟠 | GW-078 | Inventory corrections never reach the ledger | [19](19-inventory-and-cogs.md) | FIXED. From 1/1/2027 each morning's job drafts one entry per finished day for shrink, damage, theft, destruction and count corrections: 60810 against the lot's inventory account. Paid samples and vendor returns are named and left out. 2026 is not backfilled. |
| 🟠 | GW-083 | Managers and read-only logins can open financial reports the owner reserved for himself | [15](15-access.md) | FIXED: cost, income, benchmarks, forecast and AI cost are owner only |
| 🟠 | GW-084 | Any staff login can start the scheduled jobs | [15](15-access.md) | FIXED 12/25 |
| 🟠 | GW-085 | Public forms have no speed limit in the code | [15](15-access.md) | OPEN |
| 🟠 | GW-087 | Sick leave requests and the inbound email log can be read by any signed-in account | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🟠 | GW-090 | A drawer that closes below its starting float is never booked | [18](18-drawers-and-cash.md) | FIXED 12/25 |
| 🟠 | GW-091 | Staff tabs are booked as cash received, and paying one posts nothing | [18](18-drawers-and-cash.md) | FIXED (PR #2047, merged in #2054) |
| 🟠 | GW-093 | Seventeen returned items have waited for destruction since 11/2 | [19](19-inventory-and-cogs.md) | FIXED 12/26/2026 (branch destroy-queue): the Admin home page counts destructions waiting 7 days or more (a store reminder; WAC 314-55-097 sets no number of days), every open one shows its next step and days waiting, none can fall off the list, and several done together are recorded with one form |
| 🟠 | GW-094 | The system adds units to sell more than the shelf count | [19](19-inventory-and-cogs.md) | FIXED. A product sold past its lot is proposed for a count (Audits, Exceptions) until it is counted, its added cost comes back out of cost of goods from 1/1/2027, and Counts lists the added units by vendor. |
| 🟠 | GW-095 | A few vendor bills do not match their invoices | [19](19-inventory-and-cogs.md) | FIXED for new deliveries; two past bills need the owner |
| 🟠 | GW-097 | Personal charges on the business card have no rule | [20](20-bank-and-cards.md) | FIXED: one press on the line, then a saved rule |
| 🟠 | GW-098 | Card refunds have nowhere to go | [20](20-bank-and-cards.md) | FIXED 12/25 |
| 🟠 | GW-099 | Paper checks cannot be matched to the bills they pay | [20](20-bank-and-cards.md) | FIXED (PR #2077); payments typed on the print-checks page are still dated by the day they were typed, and none exist yet |
| 🟠 | GW-100 | The WA Cares exemption is ignored | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🟠 | GW-101 | Corporate officers may not be covered by state unemployment, and there is no setting for it | [21](21-payroll-audit.md) | FIXED IN CODE (GW-101 slice, 0409): ready for ESD's answer |
| 🟠 | GW-102 | Holiday pay, bonuses, tips, tab deductions and other voluntary deductions cannot go on a paycheck | [21](21-payroll-audit.md) | PARTLY FIXED (PR #2053, #2054, and the tip switch GW-154): tabs, bonuses, holiday pay and tips done; other deductions open |
| 🟠 | GW-103 | The W-2 Social Security check only works for 2026 | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🟠 | GW-104 | The first payroll cannot run yet: setup data is missing | [21](21-payroll-audit.md) | PARTLY FIXED 12/25: the checklist is built, the data still has to be typed in |
| 🟠 | GW-105 | Long shifts show almost no meal breaks, and some punches are clearly wrong | [21](21-payroll-audit.md) | FIXED (GW-105 slice): a clock-out after more than 5 hours with no lunch needs a yes or no, kept on the punch; the register and Time Clock say when lunch is due |
| 🟠 | GW-106 | An LIQ-1295 can be produced from sales that failed to load | [22](22-taxes.md) | FIXED 12/25 |
| 🟠 | GW-107 | The DOR figures do not subtract refunds, but the LIQ-1295 does | [22](22-taxes.md) | FIXED (PR #2052, merged in #2054) |
| 🟠 | GW-108 | No tax payment has ever been booked, so the tax liability only grows | [22](22-taxes.md) | FIXED (PR #2078): Books Health names every excise and DOR payment due more than 5 days ago with no entry |
| 🟠 | GW-110 | Four of the first seven CCRS weeks were uploaded late, and the on-time flag uses the wrong date | [24](24-ccrs-audit.md) | FIXED (PR #2048, merged in #2054) |
| 🟠 | GW-113 | Bank matching has a fixed start date and leaves out the credit card | [20](20-bank-and-cards.md) | FIXED; card statements have a screen on Bank, Reconcile |
| 🟠 | GW-115 | The known unbooked bank lines since 11/1 | [20](20-bank-and-cards.md) | OPEN |
| 🟠 | GW-116 | Nobody is told when a scheduled job stops running | [25](25-jobs-and-operations.md) | FIXED: late and failing jobs are named in the daily email |
| 🟠 | GW-126 | Every staff login can read customer birthdays, patient numbers and the Sage upload summaries | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🟠 | GW-127 | The security migration 0392 is live, but its file is not on the main branch | [16](16-database.md) | FIXED (PR #2050, merged in #2054); its file reaches main with that PR |
| 🟠 | GW-128 | Loans and equipment for the ATM or landholding company are booked to the store's bank account | [20](20-bank-and-cards.md) | FIXED (PR #2051, merged in #2054) |
| 🟠 | GW-129 | Two garnishments on one paycheck can take more than the legal limit | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🟠 | GW-131 | L&I hours for a salaried person are not worked out until the owner picks a method | [21](21-payroll-audit.md) | OPEN |
| 🟠 | GW-132 | The Washington quarterly return refuses any quarter with a part hour in it | [21](21-payroll-audit.md) | FIXED (PR #2046, 42544a6) |
| 🟠 | GW-133 | Somebody who leaves in the middle of a pay period is left off that pay run | [21](21-payroll-audit.md) | FIXED (PR #2046, 42544a6) |
| 🟠 | GW-135 | The store site cannot take the newest Next.js security release until the register menu download is changed | [15](15-access.md) | OPEN |
| 🟠 | GW-137 | A W-4 that could not be read stopped the headline but not the Post button | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🟠 | GW-140 | Hours are paid at today's rate, not the rate on the day worked | [21](21-payroll-audit.md) | FIXED (PR #2060); live since 12/25 |
| 🟠 | GW-141 | A W-4 claiming exemption never ran out | [21](21-payroll-audit.md) | FIXED (PR #2058) |
| 🟠 | GW-142 | A holiday payday or a final check was refused by the bank file, with no way past it | [21](21-payroll-audit.md) | FIXED (PR #2058) |
| 🟠 | GW-144 | The bank file screen could change what a calculated paycheck comes to | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🟠 | GW-145 | The Washington quarterly return charged WA Cares on people the state has exempted | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🟠 | GW-146 | The Paid Leave upload stopped reporting wages above the Social Security limit | [21](21-payroll-audit.md) | FIXED (PR #2057) |
| 🟠 | GW-150 | An owner's health premium had no screen, so it could not reach his W-2 | [21](21-payroll-audit.md) | FIXED (PR #2059) |
| 🟠 | GW-151 | The W-2 does not show overtime premium or cash tips in box 12 | [21](21-payroll-audit.md) | PARTLY FIXED (with GW-154): codes TT and TP done; box 14b open |
| 🟠 | GW-152 | The yearly unemployment return (Form 940) can never be finished on screen | [21](21-payroll-audit.md) | FIXED: the books fill in the form; the credit reduction and any other deposit are typed once a year (0408). State tax never paid now goes through the worksheet too. |
| 🟠 | GW-153 | Schedule B (Form 941) refused to print in many ordinary quarters over a cent or two | [21](21-payroll-audit.md) | FIXED (PR #2063) |
| 🟠 | GW-154 | Cash tips are tracked but never taxed on the paycheck, and staff have no monthly tip report to sign | [21](21-payroll-audit.md) | FIXED, OFF BY OWNER'S CHOICE: the switch is built and starts off |
| 🟠 | GW-155 | Staff agreed to work through lunch, but nothing recorded who agreed | [21](21-payroll-audit.md) | FIXED: the switch is built and starts off |
| 🟡 | GW-045 | Two completed sales have no ledger entry ($76.20) | [17](17-sales-to-ledger.md) | FIXED (PR #2052, merged in #2054) |
| 🟡 | GW-046 | The store's checking account pays a personal Visa | [20](20-bank-and-cards.md) | NOT-A-BUG (owner confirmed: owner draw) |
| 🟡 | GW-047 | The store's checking account pays Synchrony and Capital One | [20](20-bank-and-cards.md) | NOT-A-BUG (owner confirmed: owner draw) |
| 🟡 | GW-051 | Some purchases post without the owner's review | [19](19-inventory-and-cogs.md) | ACCEPTED-RISK |
| 🟡 | GW-054 | About $31,000 of cost went through the wrong product group | [19](19-inventory-and-cogs.md) | ACCEPTED-RISK |
| 🟡 | GW-058 | The same small helpers are written more than once | [23](23-ledger-and-reports.md) | OPEN |
| 🟡 | GW-059 | Finished code that nothing uses | [23](23-ledger-and-reports.md) | OPEN |
| 🟡 | GW-060 | A few display screens can still hide a failed read | [25](25-jobs-and-operations.md) | OPEN |
| 🟡 | GW-062 | The merchandise company has no books here | [22](22-taxes.md) | OPEN (planned after the audit) |
| 🟡 | GW-076 | The tax on a sale is worked out two ways that can differ by up to three cents | [17](17-sales-to-ledger.md) | OPEN |
| 🟡 | GW-089 | Some reference fields of a posted entry can still be edited, and three books tables can be emptied by the server key | [16](16-database.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🟡 | GW-092 | Many cash drops have no witness recorded | [18](18-drawers-and-cash.md) | OPEN |
| 🟡 | GW-111 | The website price estimator shows medical prices when its settings cannot be read | [17](17-sales-to-ledger.md) | FIXED 12/25 |
| 🟡 | GW-114 | One half of an entry between two companies can be approved without the other | [23](23-ledger-and-reports.md) | FIXED (PR #2050, merged in #2054); live since 12/25 |
| 🟡 | GW-117 | The Social Security wage limit defaults to 2026 when the year is not passed | [21](21-payroll-audit.md) | FIXED (PR #2045) |
| 🟡 | GW-118 | One cannabis sale line is in no file and in no held list | [24](24-ccrs-audit.md) | FIXED (PR #2048, merged in #2054) |
| 🟡 | GW-119 | Smaller ledger points | [23](23-ledger-and-reports.md) | PARTLY FIXED (PR #2050, merged in #2054); the month checklist is not tied to the close button yet |
| 🟡 | GW-120 | The books status page is out of date | [23](23-ledger-and-reports.md) | OPEN |
| 🟡 | GW-121 | Crypto prices are never saved | [25](25-jobs-and-operations.md) | OPEN |
| 🟡 | GW-125 | The Leafly webhook key is stored without encryption | [15](15-access.md) | FIXED 12/25 (owner: press Save once on Integrations) |
| 🟡 | GW-147 | Form 941 has no line for the extra Medicare tax on pay over $200,000 | [21](21-payroll-audit.md) | OPEN |
| 🟡 | GW-148 | Some payroll screens hid a read that failed, or left out people who left | [21](21-payroll-audit.md) | FIXED (PR #2058) |
| 🔵 | GW-077 | The completion check does not look at lab results | [17](17-sales-to-ledger.md) | OPEN |
| 🔵 | GW-086 | A deactivated owner email could become owner again by itself | [15](15-access.md) | FIXED 12/25 |
| 🔵 | GW-112 | The duplicate check for offline voids looks at a column that does not exist | [17](17-sales-to-ledger.md) | FIXED |
| 🔵 | GW-122 | Some database calls cannot be checked by the scripts | [25](25-jobs-and-operations.md) | OPEN |
| 🔵 | GW-124 | A crafted sign-in link can send a person to another website | [15](15-access.md) | FIXED 12/25 |

<!-- FINDINGS:END -->
