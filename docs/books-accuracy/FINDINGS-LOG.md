# Book of Accuracy — raw findings log (append-only)

Read-only queries against production Supabase. Nothing changed.

## 2026-12-15 03:05–03:12 UTC — Slice 1: manifests vs drafts
- Q01 `inbound_manifests`: 554 rows total (541 accepted, 9 partially_accepted, 2 in_transit, 1 rejected, 1 dismissed/duplicate).
  By accepted/received date, there are **76 since 2026-11-01** (52 in Nov, 24 in Dec). This matches the owner's "76 manifests". `gl_journal_id` is NULL on all 554, so the link column is never filled.
- Q02 `gl_journals` where source_kind='purchase': **132 posted + 2 draft**.
  - 67 posted `manifest:<no>` = **vendor bills** (Dr 20800 Inventory In Transit and some Dr item inventory / Cr 30000 AP / Cr 60900 purchase discounts).
  - 65 posted `<no>#receipt` = **goods-received** entries (Dr 200x0 item inventory / Cr 20800 In Transit).
  - 2 drafts `manifest:<no>` (Alki Herbal GF41237100009564, Bellevue 01M624SC4JCCB917): the Retry-bill presses.
  - **All 132 posted have posted_by NULL and approved_by NULL. The system posted them itself (autopost); they never pass through Drafts.**
- Q03 all journals by kind (entity / prefix / status / count):
  greenway pos_sale `order` 13,700 posted (all system) · greenway bank `till-close` 107 posted + 59 draft · atm bank `atm-settle` 43 posted · greenway purchase 132 posted + 2 draft.
  **No other journal kinds exist**: no payroll, opex, bank-feed, excise or sales-tax remittance, or opening balances.
- Sandbox reset at ~03:13 (lock error) during a light grep. Lost the local q/ folder; this log was rewritten from the session notes.

### Answer so far to "why only 4–5 on Drafts"
Drafts lists only status='draft'. Most purchase journals are **autoposted** (posted_by NULL), so they skip Drafts. The 4–5 the owner saw were the ones autopost refused (most likely the concentrate-mapping refusals, now retried). Still to confirm: (a) which of the 76 have no journal at all; (b) the code path that autoposts purchases (posting-service.ts:506 `submitJournal({...autoPost:true, templateCode, threeWayMatched})`).

## 2026-12-23 20:20–20:50 UTC — Slice 2: whole-book audit (read-only, supabase_read_only_user)
Owner request (verbatim): "please locate in the repo the books-accuracy branch and read through it to understand where we left off with the books and accounting build. it is mostly built and working. we need to now refine and enhance it so it works correctly. I will give you access to my supabase database so you can query the database to see for yourself what is going on with the data. things like inventory being negative, things like that."

### Q10 Journal census (all entities)
pos_sale posted 16,374 (11-01..12-23) · purchase posted 151 + 3 draft · bank: till-close 128 posted + 73 draft, atm-settle 52 posted. Nothing else exists (no opening balance, bank feed, payroll, opex, tax remittance, AP payment, deposit).

### Q11 Sales completeness — GOOD
8,190 completed orders since 11-01 PT ($423,767.96). 8,188 have posted revenue + COGS; 2 unbooked ($76.20).

### Q12 Purchases — GOOD
81 manifests accepted since 11-01. Every manifest with a posted bill AND a posted receipt nets to $0.00 in 20800.
Exceptions: 3 bill drafts (Alki GF41237100009564 $1,642.05; Two Heads 21285776450149995 $1,705.30; Bellevue 01M624SC4JCCB917 $2,974.70, whose invoice is $2,675 — a $299.70 difference). Their receipts posted, so 20800 = −$3,347.35 = exactly those two drafts.
Missing receipts: Sungrown 12075358321394116, Bellevue 01M624SC4JCCB917, Free Rain 15525378051200700, Grow Op WA413287.TRCHWA (bill only). Botanical Arts 20195430774761170: $0 invoice, no lots, nothing booked.
inbound_manifests.gl_journal_id is NULL everywhere (cosmetic link gap).

### Q13 NEGATIVE INVENTORY — ROOT CAUSES (ledger 20xxx total incl. 20800 = $10,341.70; shelf at cost = $142,200.34)
(a) NO OPENING INVENTORY. gl_opening_balances = 0 rows. $63,021.58 of the $164,940.42 cost sold since 11-01 came from lots received BEFORE 11-01, which were never put on the books. Pre-Nov lots still on the shelf = $59,442.04 at cost.
(b) CATEGORY MISMATCH, sale vs lot. A sale takes cost out of the account for the ORDER LINE's category (order_lines.category). Receipts put cost into the account from mapLotCategory(lot). For $31,267.22 of cost they disagree. Largest:
   sold-as concentrate / received-as disposable-cartridge $5,815 · cartridge / concentrate $4,370 · infused-preroll / infused-flower $3,750 · infused-preroll-pack / infused-flower $2,473 · preroll / flower $2,092 · edible-liquid / tincture $1,955 · disposable-cartridge / concentrate $1,778 …
   Result: 20120 Cartridge −9,311 while 20140/20130/20030 are overstated; 20030 Infused Flower +10,866 holds cost that was sold as infused prerolls.
(c) 20200 Accessories −1,044.50: COGS relieved; no purchase ever posts to 20200 (non-cannabis stock is received outside manifests).
Net: the ledger inventory ($10.3k) understates the shelf ($142.2k) by about $131.9k. That gap is about pre-Nov stock (≈$59k on hand + $63k already sold out of the books) plus the remainder to be explained in Slice 3.

### Q14 Cash
10110 Tills: debited by every sale's FULL total ($423,691.76, cash AND card/debit tenders all to 10110) and credited only by till-closes ($253,737). The $169,934 till balance is mostly non-cash tenders and 73 unposted till-close drafts ($155,413). Template TILL-CLOSE has tol_abs_cents = 500, so any over/short above $5 becomes a draft (73 of 201).
10100 Vault +$253,806: nothing ever moves cash out (0 deposit journals; 16 bags 'counted' $109,178 + 9 'undeclared'; seal_journal_id NULL on all).
Drawers: 203 reconciled, 2 closed, 2 open. Net over/short −$6,398.42.

### Q15 Bank / cards (Plaid) — NOT IN THE BOOKS
Since 11-01: GREENBUS …6048 173 lines (in $459,127, out $363,126); GREENREL …6228 127 lines; cards 1268 / 7977 / 3557. 0 booked, 0 matched, 0 reconciliations. 10200 Bank has no lines.

### Q16 Liabilities never relieved
AP 30000 −$177,970.32 (no vendor payments). Excise 32000 −$106,670.88, sales tax 32100 −$26,970.66 (no remittances). No payroll or operating expenses in the GL at all.

### Q17 Setup
gl_conversion_config: cutover 2026-11-01 / OB date 2026-10-31 (rehearsal). Periods 2026 and 2027 exist for all 4 entities, all open. All 7 posting templates are active and approved.

### Q14 correction (20:55)
There is no tender/payment table: sales are cash (card buyers use the ATM). So the $169,934 in 10110 is NOT card money. It is the 73 unposted till-close drafts ($155,413) plus about $14.5k from 2 open and 2 closed-not-reconciled drawers, and from sales of days whose close has not posted.

## 2026-12-24 04:30–05:05 UTC — Slice BA-8: payroll parallel run (Sage + Greenway, Q1 2027)
- BA-8a (#2032) and BA-8b (#2033) merged: 2027 statewide rates plus year-aware engine (Pub. 15-T 2027 tables; SS $192,300, SUTA $82,000 and PFML bases by pay date; refuses a year with no tables).
- DB measured: payroll_runs 0, payroll_run_lines 0, payroll_ytd_accumulators 0, payroll_sage_comparisons 0, filed_form_941_totals 0; employees active 9, employee_w4 10; 26 pay periods in 2027 (Q1: 1/8, 1/22, 2/5, 2/19, 3/5, 3/19).
- F1 (TOP): pay-run tax detail and YTD are never persisted. savePayrollLines writes only net/gross/taxes/deductions/bank; applyRunToYtd has no caller; postPayrollRun sends p_run_id null (D-68). Effects: FUTA keeps charging past $7,000 from about 2/5; the 941, WA quarterly, ESD upload, 940 and W-2 screens stay empty. Fix plan in the report §6 (one additive migration: payroll_runs.pay_period_id, needs owner OK).
- F2: 2027 ESD UI/EAF and L&I 6403 rates not on file (owner notices). F4: no EFTPS deposit record (941 line 13 unknown). Semiweekly depositor: every Friday payday is due the following Wednesday.
- Report: docs/books-accuracy/BA-8-PAYROLL-PARALLEL-RUN-REPORT.md (+PDF), PR #2034.

## 2026-12-24: BA-15 merged (PR #2039)

- Discard a wrong draft: owner only, reason required, full copy kept in the audit trail (migration 0391, owner-applied). Posted entries are untouched.
- Send a reconciled drawer to the books again from its history page.
- Books Health: 20 checks and a guided walk-through on top.
- Found by the refusal-catalogue test before push: the three new database refusals had no plain-English text. Added to gl-refusal-core and reused by the Discard screen.
- For the audit: accounting stores that ignore read errors; form stores that do not page line reads; duplicate date, money and percent helpers; the unused payroll payment journal builder; no landing page at /admin/books; inventory audit `pendingJournalFor()` has no screen.

## 2026-12-24: PR #2040 merged (c91158a), audit planned

- Accounting Home, six more returns on the calendar, one LIQ-1295 due-date rule, reads that name their errors. No migrations.
- Audit strategy written (owner copy). 10 passes, 5,018 checklist items generated from the code. Findings continue at GW-037.
- New while planning: cogs-position-core (COGS both ways) is reached by no screen; Greenway Merchandising LLC (merch website) has no books here and no returns on the calendar; no accounting chapter in docs/audit/bible.
- The audit itself has not started.

## 2026-12-24: PR #2041 merged (89e3eb5), all eight gaps built

- Statement drill-down, 1099 vendor totals, payroll reports, repeating entries, budgets, checks and pay statements, Filing Center, COGS both ways. No migrations. CI clean.
- Fixed GW-063: prior-year profit was never carried to 40300, so the 2027 trial balance would have been out by the 2026 profit.
- Fixed GW-064: a one-month income statement printed the year-to-date figure.
- Built GW-065: itemized pay statement (WAC 296-126-040).
- CI caught two real slips before merge: payroll report links built from pieces, and a capped (1,000 row) direct-deposit read. Both fixed.
- PR #2042 (receipts, 0393) is a draft on hold until Supabase auto-deploy is confirmed off or the owner has run 0393.
- Owner facts: LIQ-1295 November mailed certified 12/21; DOR November filed; 280E applies in full; Costco Visa, Synchrony and Capital One are personal.
- Audit checklist regenerated: 5,056 items. The audit has not started.
