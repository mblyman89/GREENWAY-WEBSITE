# Books / Accounting — CPA/CFO walk-through findings (2026-12-13)

Scope: every page under the **Accounting** menu (35 nav items, 63 routes incl. sub-sheets and all Reports Center reports), plus the Supabase books tables. Read-only on production data.
Images: `docs/books-overhaul/shots/before/NN-slug.jpg` (full page, 1440 viewport). The `NN-slug` named below is the image label. After-shots use the same label under `shots/after/`.
Metrics for every page: `metrics_before.txt`. DB evidence: `DB_FINDINGS.md`. Plan and progress: `PLAN.md`.

## 0. The headline, as a CFO would put it

The engine is better than the screens. Every journal balances, posting is one-way, and sales, COGS, purchases, till-close and ATM settle all post automatically. But from the owner's chair:

1. **The review queue was broken.** `/admin/books/drafts` crashed on a bad column name, so 46 till-close drafts ($97,111 of debits, Nov 1–Dec 11) were invisible. Three of them hold large shortages: $1,853.00, $1,290.00 and $579.80. **FIXED on branch** (F-DRAFTS-500).
2. **Five deliveries had no bill**, so AP and inventory are understated by those deliveries. Four were blocked by "EndProduct": 172 lots, all mapped since D160 except one lot with a legacy inventory type. The fifth is all free samples and was never a problem. **FIXED on branch:** the mapper and the page. The owner still needs to press *Retry bill* after deploy.
3. **The bank account is not in the books.** 10200 Bank–Operating shows $0, but the Plaid feed for …6048 has 140 settled lines since Nov 1, including ~$242k of checks and ~$184k of transfers in. None of them is journaled. Until that happens the balance sheet cannot be right, AP never shows a payment, and the tax liabilities (excise −$86,288.70, sales tax −$21,780.63) are never relieved. **Owner decision / data work**, not a code bug (DB-6).
4. **Cash is overstated.** Vault is $185,740 and Tills $156,604, because deposit bags are never sealed (all 16 are stuck at `counted`). The 10400 Undeposited → bank step therefore never fires (DB-7).
5. **Inventory has 9 negative sub-accounts** (worst: Cartridge −$9,848.41). The cause is sales costed from lots whose purchase bill never posted, which ties back to item 2 and to the absent opening balances (DB-4).
6. **No opening balances and no expenses.** The P&L is sales minus COGS only: opex is $0 and net income equals gross profit ($98,656). That is expected until bank lines are booked, but the statements should say so in one line, not in an essay.

On usability, the median books page holds **~1,350 words**, mostly explanation. The worst pages run 7,000–11,000 words and 10,000–20,000px tall. The working table often starts below the first screen (financial statements: y≈1,600; Sage: 950). Only ATM and Sage had tabs.

## 1. Global (all admin pages)

| ID | Finding | Status |
|---|---|---|
| F-NAV-OVERFLOW | At 1440px the top bar (menu 1,163px + account block 335px) makes **every admin page 1,620px wide**. The page scrolls sideways and the right ~180px is cut off. Visible on the right edge of every before-shot. | **Fixed on branch:** the account block is now an initials menu (AdminTopNav) |
| F-NAV-GROUPS | The Accounting menu has 35 items in one mega-menu. Payroll forms (940/941/W-2/WA quarterly/new-hire) sit beside daily bookkeeping. | Plan: regroup into Daily · Month-end · Reports · Payroll · Setup & help |
| F-HELP-INLINE | Help text sits inline above the work on ~40 pages. Help-block counts: trial balance 46, form-941 52, wa-quarterly 52, garnishments 61. | Plan: a Help tab on every page |

## 2. Page by page

W = words, H = page height px (before).

### Daily bookkeeping
- **10-books_drafts** (W250, H900): needs the queue first. **Broken:** "column gl_journal_lines.account_code does not exist". Explanations and the worked example sat beneath. → Tabs **Waiting (n) · Draft refunds · Help**. **Done on branch.**
- **32-books_purchases** (W7,534): the 5 refusal notes are up to 17,267 characters each, repeating one paragraph per lot. A free-sample delivery is listed as a problem. The freight form sits above the list. → **Bills to fix (n) · No bill due · Freight-in · Help**, with one-line reasons and the full text folded. **Done on branch.**
- **55-books_unbooked-sales** (W10,700, H11,284): 1 refused sale ($51.20, an order with no lines, which is correct to refuse) plus 300 "booked with a flag" rows of machine notes in cents ("revenue 6833c, excise 2528c…"). → **Refused · Flagged · Help**, with flags shown in dollars.
- **07-books_cash-moves** (H1,449, 31 buttons): "Float came from vault" repeats on every drawer row, including still-open drawers. Two unrelated tasks share one page. → **Drawer floats · ATM loads · Help**.
- **05-books_bank** (W3,779, H8,581, 41 buttons): should be the busiest month-end page. Its first screen is an essay ("the only place a mistake can balance perfectly and still be wrong"), followed by 4 stacked workflows with sign-wall essays between them. DB: 0 matches, 0 reconciliations. → **Match · Bank charges · Deposits · Help**.
- **20-books_intercompany** (79 rows, 158 inputs): fine as a list. The explanation belongs in Help. → **Transfers · Help**.
- **60-books_wa-taxes** (W147): clean, two numbered steps. Uses the old name "Waiting to Post".
- **56-books_vendor-payments** (W74): empty, because AP is paid by check from the bank, not recorded on manifests. It only fills once bank lines are booked as vendor payments.
- **12-books_fixed-assets / 25-books_loans / 09-books_conversion**: small and clean. Conversion's opening-balance worksheet is the missing step behind DB-4/DB-5.

### Ledger & statements
- **24-books_ledger**: the default view (all accounts, all year) crashed Chrome at 3.3GB. One account for 13 days = 36,309 words / 89,217px, one line per POS sale. → **Account picker with balances** by default, per-account view **paged**, a **daily summary** option, and Help in a tab.
- **54-books_trial-balance** (W5,253, H11,427): the TB is ~62 lines (~1,500px). Underneath sit 7 essays. The unusual-side flags are good. → **Trial balance · Help**.
- **11-books_financial-statements** (W2,690, H6,885): 3 of 4 statements say BLOCKED with Reg S-X/§1368 text inline, and the first number appears at y≈1,600. The balance sheet says "blocked" yet renders. → **Income statement · Balance sheet · Help**, statement first, with a one-line draft banner.
- **04-books_accounts** (W4,507, H13,188): 177 accounts, 4 essays at the top. → **Accounts · Help**.
- **21-books_journal** (W4,535): the entry form sits between 3 essays. → **Write entry · Help**.
- **31-books_periods** (198 inputs): 48 months (4 entities × 12) from Jan 2026, though books start 2026-11-01. Landholding/personal have no activity. → **Months · Reverse an entry**.
- **22-books_learn**: a course, fine. Belongs under Setup & help.
- **51-books_sage**: already tabbed (11 tabs). Leave it.
- **08-books_company** (W3,221): setup form with 13 help blocks. → **Company · Help**.

### Reports Center
- **33-books_reports** is the model page (search, period picks, grouped cards). Keep it.
- Individual reports are mostly clean (W250–900). Exceptions:
  - **39-books_reports_journal**: 100 tables / 20,132px. Needs paging.
  - **50-books_reports_vendor-ledger**: 47 tables / 8,561px, every vendor open.
  - **48-books_reports_unpaid-bills**: 6,108px.
- **62-reports_excise**: "Location address / City / Contact e-mail is missing", setup data missing on the excise return. Owner to fill in.

### Payroll (not live: first payroll 2027-01-01)
These are the wordiest pages:
- 30 payroll-setup: 11,075 words
- 57 wa-quarterly: 10,272
- 19 garnishments: 8,898
- 15 form-941: 7,159
- 17 form-w2: 5,890
- 26 net-pay: 4,201
- 29 payroll: 3,485

Each stacks "N things are missing" + the form + box-by-box law + related returns on one page. → Uniform tabs **Work · Missing (n) · Box by box · Help**. Lower priority (no payroll yet); same pattern.

### ATM
- 01-atm is already tabbed.
- 02-atm_drops (6,541 words, 637 inputs, 233 questions) → **Questions · Drops · PAI loads · People & rules · Sign-off · Help**.
- 03-atm_settings: clean.

## 3. Database findings (detail in DB_FINDINGS.md)
- **DB-1:** all journals balance (posted: pos_sale 13,264; purchase 122; till-close 95; atm-settle 42).
- **DB-2:** 46 till-close drafts hidden.
- **DB-3:** 5 unbilled manifests (stale refusals; 177/178 lots map with D160; 1 legacy type; 1 all-sample).
- **DB-4:** 9 negative inventory accounts.
- **DB-5:** no opening balances; all periods open.
- **DB-6:** 140 bank lines with no journal; 10200 = $0.
- **DB-7:** 16 deposit bags all `counted`.
- **DB-8:** 25 drawers closed, not reconciled.
- **DB-9:** AP −$143,764.76, never relieved.
- **DB-10:** tax payables never relieved.
- **DB-11:** opex $0.
