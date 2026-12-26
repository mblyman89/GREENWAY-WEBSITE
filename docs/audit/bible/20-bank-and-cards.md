# Audit chapter 20: Bank, cards and payments

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

Main checking 6048, ATM checking 6228, business MasterCard 7977. Personal cards paid from the store (Costco Visa 1268, Synchrony, Capital One) are owner draws, account 41000.

## 2. How it works, with anchors

```
Plaid feed ─► plaid_transactions ─► bank-expense-service#recordBankExpenseLines
                                      ├─ vendor-rule-core (owner's saved rules first)
                                      ├─ expense-classification-core#SEED_EXPENSE_RULES (then built-in rules)
                                      ├─ bank-expense-core#planBankExpense ─► draft entry, source_ref = the bank line id
                                      └─ card-payment-core#planCardPayment ─► `card-payment:<id>`  Dr 33000 or 41000, Cr 10200
bank-match-service ─► gl_post_bank_match (0189) ─► gl_bank_matches ─► gl_bank_reconcile ─► gl_sign_off_bank_reconciliation
```

**Sign rule:** in the bank feed a POSITIVE amount is money going OUT. In the ledger positive is a debit. `gl_bank_sign_agrees` checks the turn.

**Lines the expense screen refuses on purpose** (`vendor-rule-core.ts#notAnExpense`): IRS, DOR, DSHS, ESD, L&I, transfers, withdrawals, checks, card payments. Each has its own door.

**Whose books:** each bank account belongs to one company. A rule also names a company. If they differ, the line is refused (`ACCOUNT_BOOKS_MISMATCH`). That is a good safety for personal spending and the reason landholding bills are stuck (GW-096).

**The owner's facts (12/25), needed for every rule:**

| Payee or card | Books | Entry |
|---|---|---|
| MasterCard 7977 | Store | 33000 |
| Costco Visa 1268, Synchrony, Capital One | Personal | 41000 draw |
| Two payees on 7977 the owner named as personal | Personal | 41000 draw. Do not write their names in the repository |
| PSE, Astound, Waste Management | Landholding, paid by the store | Pair through 36000 (GW-096) |

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| **Tie-out 8.** Ledger = statement | Cannot be done yet: 0 of about 5,900 lines matched | `s6_lines`, `s6_rules` | Screen built 12/26 (PR pending). First real statement: 12/31/2026 |
| Card payment 11/12 | $10,000.00 to 33000 and $6,507.66 to 41000, as the owner confirmed | `s6_citipay` | Pass |
| Deposit clearing | Query asks for a column that does not exist | `s4_plaidcols`, code | **Finding** GW-080 |
| Bills paid for the landholding company | Refused by design, no other door | `s6_out` | **Finding** GW-096 |
| Card refunds | 5, $410.90, were refused; rule fixed 12/25 | `s6_citi` | **Finding** GW-098 |
| Checks linked to bills | 115, $289,950.34, none linked | `s6_chk` | **Finding** GW-099 |
| **Tie-out 11.** Payables = unpaid bills | Report and ledger agree ($177,970.32), but payments are missing, so both overstate what is owed | `s6_vpay` | **Finding** GW-099 |
| **Tie-out 18.** Owed between companies | $0.00 on both sides; nothing has been booked yet | `s6_ents` | Partly |
| Card feed is refreshed daily | Yes, since 12/25, by the morning bank job | code, test | OK (GW-048 fixed) |

## 4. What is right (do not break it)

- Everything from the bank becomes a DRAFT. Nothing posts without the owner.
- Tax payments, transfers and card payments cannot be booked as expenses by accident.
- The same bank line cannot be booked twice: its id is the key.
- Unknown payees are left unknown. No artificial guess is filed.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-039: No bank or card account has been reconciled

**Status:** PARTLY FIXED; the screen, the database and the Books Health check work. It closes when the 12/31/2026 statements are signed off

**Anchors**

- `supabase/migrations/0189_bank_matching.sql:556` · `v_cutover`
- `src/lib/accounting/bank-match-core.ts:398` · `LINE_IN_THE_SAND`

**What happens.** Every feed line since 11/1 is unmatched, no rules exist, no opening balance is entered and no reconciliation has been started.

**Why it matters.** Until the bank agrees to the books, nothing else in the books is proven.

**Proof.** Live 12/24: about 5,900 lines, 0 matched, 0 rules, 0 vendor payments, 0 reconciliations. About 14 of 507 card and checking lines would classify by themselves.

**Fix**

1. Fix the doors in order: GW-080, GW-096, GW-097, GW-098, GW-099, then GW-113.
2. Then the owner enters opening balances and reconciles month by month, 12/31/2026 first.

**Tests that must fail before the fix**

- A complete test month reconciles to $0.00 with every kind of line in it.

**Owner does.** Save the 12/31/2026 statements for 6048, 6228 and card 7977. After the opening balance is posted, compare each one on Bank, Reconcile.

---

### 🔴 GW-080: The bank deposit clearing screen can never work

**Status:** FIXED (PR #2049, merged in #2054)

**Anchors**

- `src/lib/accounting/deposit-clearing-service.ts:172` · `undepositedBalanceMinor`
- `src/lib/accounting/deposit-clearing-service.ts:93` · `UNDEPOSITED_ACCOUNT`

**What happens.** It filters gl_journal_lines on a column called `account_code`. That column does not exist; the line stores `account_id`. The read fails, the function returns null, and the screen refuses. The read is not paged past 1,000 rows either.

**Why it matters.** No bank deposit can be matched to the cash it came from.

**Proof.** Column list of the live table compared with the query. Same query fails on the local copy.

**Fix**

1. Add `gl_accounts!inner(code)` to the select and filter with `.eq('gl_accounts.code', UNDEPOSITED_ACCOUNT)`. bank-match-service.ts and refund-posting-service.ts already do it this way.
2. Also filter on the store's entity, and decide how a reversed clearing is treated (today only `posted` is read).
3. Read in pages with the project's existing paging helper.
4. Then run scripts/audit-bible/columns.cjs, which exists to find this kind of mistake.

**Tests that must fail before the fix**

- With 1,500 lines on the account the balance is still right.
- Clearing $77,060 leaves the correct remainder.

**Owner does.** After the fix: clear 12/21 $77,060 and 11/27 $88,660. Leave 11/3 $51,900; it is October's cash.

---

### 🔴 GW-096: Bills paid for the landholding company cannot be recorded at all

**Status:** FIXED (PR #2051, merged in #2054); the yearly settle-up is a question for the CPA

**Anchors**

- `src/lib/accounting/bank-expense-core.ts:182` · `ACCOUNT_BOOKS_MISMATCH`
- `src/lib/accounting/expense-classification-core.ts:329` · `SEED_EXPENSE_RULES`
- `src/lib/accounting/posting-service.ts:444` · `submitIntercompanyPair`
- `src/lib/accounting/intercompany-service.ts`

**What happens.** The rules correctly say that power, internet, garbage, water, repairs and county tax belong to the landholding company. The bank line is on the store's account. The screen refuses any line whose company is not the account's company, so the bill cannot be entered by any path.

**Why it matters.** These costs are deductible for the landholding company and trapped by 280E if they land in the store. That is the owner's stated reason for the arrangement. Today they are in neither set of books.

**Proof.** PSE 4 for $898.44 and Waste Management 2 for $316.66 since 11/1 refuse; Astound has no rule; Kitsap County $5,947.28 unexplained. Full 2026: PSE 24 for $5,369.79, Astound 12 for $2,433.92, Waste Management 12 for $1,811.32. The same refusal hits every seeded landholding payee (Port Orchard water, Arrow Lumber, Home Depot, Lowe's, Generac, Kitsap treasury) and the ATM account fee ($6.19).

**What a fix touches.** Do not hand-code these to the store as a shortcut. It would turn a deductible cost into one 280E disallows.

**Fix**

1. When the rule's company differs from the account's company, call submitIntercompanyPair instead of refusing. Store: debit 36000, credit 10200. Landholding: debit the expense, credit 36000.
2. Both halves are approved together (GW-114).
3. Add a seed rule for Astound to landholding internet.
4. Add a yearly settle-up step: the landholding company repays the store, or rent is set off. Without it 36000 only grows, and an unpaid balance can be read as the store paying the owner's other company. Ask the CPA which.
5. Keep the bills in the landholding company's name where possible. Owner's record of the arrangement should be one written page (lease or expense agreement).

**Tests that must fail before the fix**

- PSE line on 6048: two balanced entries, 36000 equal and opposite.
- Tie-out 18 is zero.
- Reversing one reverses both.

**Owner does.** Hold these bills until the fix. Tell me what the Kitsap County $5,947.28 is.

---

### 🟠 GW-048: The business credit card is not updated by any scheduled job

**Status:** FIXED: refreshed every morning

**Anchors**

- `src/app/api/cron/ach-bank-watch/route.ts`
- `src/lib/platform/job-watch-core.ts:86` · `oldFeeds`
- `src/lib/platform/job-watch-store.ts:53` · `loadBusinessFeeds`

**What happens.** The card feed updates only when someone presses refresh.

**Why it matters.** A forgotten refresh leaves a gap in the card history.

**Proof.** No cron route mentions it; checked all 24 on 12/25.

**Fix**

1. Done: the morning bank job refreshes every connection that holds a business account, the card included.
2. Done: Platform health shows when each one last updated, and the daily email warns after 3 days.

**Tests that must fail before the fix**

- The daily run fetches every business connection.
- A feed over 3 days old, or never updated, is named.

---

### 🟠 GW-049: Two $35,000 tax payments look like personal estimated tax

**Status:** OPEN

**Anchors**

- `src/lib/accounting`

**What happens.** They were paid from the store account in 2026.

**Why it matters.** An S corporation shareholder's own tax is a draw, not a store expense.

**Proof.** Carried from the strategy report. Not settled with the owner.

**Fix**

1. Book to 41000 once the owner confirms.

**Owner does.** Confirm these were your own estimated tax payments.

---

### 🟠 GW-050: Building bills are paid by the store for the landholding company

**Status:** SETTLED (decision made; build is GW-096)

**Anchors**

- `src/lib/accounting`

**What happens.** Question answered by the owner 12/25: PSE, Astound and Waste Management belong to the landholding company; the store pays them.

**Why it matters.** See GW-096.

**Proof.** Owner's message 12/25.

**Fix**

1. Fix GW-096.

---

### 🟠 GW-097: Personal charges on the business card have no rule

**Status:** FIXED: one press on the line, then a saved rule

**Anchors**

- `src/lib/accounting/vendor-rule-core.ts:271` · `isPersonalRule`
- `src/lib/accounting/expense-classification-core.ts:174` · `RULE_OWNER_DRAW_ACCOUNT`
- `src/components/admin/books/RecordBankExpensesPanel.tsx`

**What happens.** The owner confirmed that two payees on the business MasterCard are personal. They must go to owner draws (41000). One charge can be sent to draws by hand today (codeOneBankLine). There is no way to say 'always personal', so each new one waits.

**Why it matters.** Personal costs in business expenses are one of the first things an examiner looks for.

**Proof.** 6 charges for $1,140.00 and one for $46.70 on the MasterCard since 11/1. The payees are not named here on purpose; they are in the feed.

**Fix**

1. Done: 'Always personal' on a bank or card line opens the rule form ready to save. The rule lives in the database, not in code.
2. Done: the entry says 'Personal (owner draw)' instead of the payee's name.
3. Done: a personal rule never posts by itself. Each charge waits in Drafts.

**Tests that must fail before the fix**

- A saved personal rule sends the next charge to 41000 as a draft.

**Owner does.** Press 'Always personal' once for each personal payee, then use the personal card for personal costs.

---

### 🟠 GW-098: Card refunds have nowhere to go

**Status:** FIXED 12/25

**Anchors**

- `src/lib/accounting/bank-expense-core.ts:130` · `isCardRefund`

**What happens.** The expense door accepts only money going out. A refund on the card is refused.

**Why it matters.** Expenses stay too high and the card can never reconcile.

**Proof.** Live 12/25: 5 settled Amazon refunds on the business card, $410.90 since 11/1.

**Fix**

1. Done: a refund on a card debits the card and credits the payee's expense account. No rule: pick the account by hand like any charge. It always waits as a draft.
2. Money coming into a bank account is still refused here; it can be a deposit or a loan.
3. Not done: linking to the original purchase. The draft says to check that both went to the same account.

**Tests that must fail before the fix**

- A $50.00 refund from a payee with a rule reduces that expense by $50.00.

---

### 🟠 GW-099: Paper checks cannot be matched to the bills they pay

**Status:** FIXED (PR #2077); payments typed on the print-checks page are still dated by the day they were typed, and none exist yet

**Anchors**

- `src/lib/accounting/vendor-payment-service.ts:71` · `draftVendorPayment`
- `src/lib/accounting/vendor-payment-service.ts:46` · `listVendorPaymentsForBooks`

**What happens.** The vendor payment door books payments made in the app. The store pays most vendors by check from Sage, so there is no payment record. The door also dates a payment by when it was typed, not by the check date.

**Why it matters.** Unpaid bills in the books will show about $178,000 as still owed, most of it already paid.

**Proof.** 115 checks for $289,950.34 since 11/1 with no link. Unpaid bills in the ledger: $177,970.32 across 76 bills. Vendor payments recorded: 0.

**Fix**

1. Add 'this check paid these bills' to the bank line: pick the vendor, tick the bills, post to accounts payable. Checks for bills before 11/1 go to the opening payables balance.
2. Date the entry by the check date, or the clearing date if unknown. Never by created_at.
3. Import the Sage check register once to fill the payee for the 115.

**Tests that must fail before the fix**

- One check pays two bills: both closed, payables down by the check.
- A check typed 1/3 with date 12/30 posts in December.

**Owner does.** Open Vendor payments, file the suggested checks, then pick the bills for the rest. Approve the drafts.

---

### 🟠 GW-113: Bank matching has a fixed start date and leaves out the credit card

**Status:** FIXED; card statements have a screen on Bank, Reconcile

**Anchors**

- `supabase/migrations/0189_bank_matching.sql:556` · `v_cutover`
- `src/lib/accounting/bank-match-core.ts:398` · `LINE_IN_THE_SAND`

**What happens.** The database function has 2026-01-01 written in it, and it only accepts four cash accounts (10200, 10300, 10400, 10900). The Citi card account 33000 is not among them.

**Why it matters.** The card can never be reconciled, although it holds many of the expenses.

**Proof.** Read in the migration 12/25, lines 556, 636 and 835.

**Fix**

1. Read the date from gl_cutover_date().
2. Accept 33000 with the sign turned around, because a card is money owed.
3. Same change in bank-match-core.ts, tested against the same cases.

**Tests that must fail before the fix**

- A card statement with charges, a payment, a refund and interest reconciles to $0.00.

---

### 🟠 GW-115: The known unbooked bank lines since 11/1

**Status:** OPEN

**Anchors**

- `src/lib/accounting/bank-expense-service.ts:173` · `recordBankExpenseLines`
- `src/lib/accounting/bank-expense-service.ts:435` · `alreadyExplained`

**What happens.** Not a code fault: a worklist, so nothing is forgotten when the doors open.

**Why it matters.** Each of these is a real transaction missing from the books.

**Proof.** Main 6048: ATM to store transfers 18 for $255,787.30; DOR 11/27 $16,693.69; IRS 7 for $11,418.64 plus $1,636.71 on 12/24; health insurance $6,282.48; Citi payments $16,507.66; cash withdrawals $14,630.00; DSHS $304.25; ESD $247.38; bank analysis fee $763.54 (76040); personal $1,279.52, $6,000.00 and $1,000.00. Card 7977: NinjaTech 3 for $7,100.00 (73010); Amazon 10 for $3,955.72 (76010); 34 unknown for $3,244.21; interest $119.35 and late fee $30.00. Already booked correctly: 11/12 $10,000.00 to 33000 and $6,507.66 to 41000.

**Fix**

1. Work through the list with the owner after the fixes.
2. `alreadyExplained` ignores whether the linked entry was reversed. After a reversal the line looks explained forever. Add the reversed filter its payroll twin already has.

**Tests that must fail before the fix**

- Reverse a bank expense: the line becomes open again.

**Owner does.** Explain the $14,630 of cash withdrawals from the main account. Set the card to autopay to stop late fees.

---

### 🟠 GW-128: Loans and equipment for the ATM or landholding company are booked to the store's bank account

**Status:** FIXED (PR #2051, merged in #2054)

**Anchors**

- `src/lib/accounting/loan-journal-core.ts`
- `src/lib/accounting/fixed-asset-journal-core.ts`
- `src/app/admin/books/loans/page.tsx`
- `src/app/admin/books/fixed-assets/page.tsx`

**What happens.** The loan and fixed-asset screens let the owner pick any of the three companies, but the bank side is always account 10200 (the store's operating bank). A loan payment or purchase for the ATM business never touches its own bank, 10300. One for the landholding company credits a bank account that company does not have, and no 36000 entry shows that the store paid.

**Why it matters.** The landholding company would show negative cash, the store's bank would not reconcile to the real one, and the amount owed between the companies would be missing. The building and its loan are where this matters most, because the landholding company's costs are the ones kept outside 280E.

**Proof.** Ran the real rule functions on 12/25 with a $1,000.00 test payment, draw and equipment purchase. For both `atm` and `landholding` the bank line was 10200 every time. Live chart: 10300 is 'Bank - ATM Vault Account' and 10200 has no company limit, so the database accepts it. Live today: 0 loan entries and 0 asset entries, so nothing is wrong in the books yet. The owner said on 12/24 that there are only two bank accounts and that landholding bills are paid from the main one.

**What a fix touches.** Use the same two-company entry as GW-096. Do not write a second one.

**Fix**

1. Choose the bank by company: greenway 10200, atm 10300.
2. For landholding, draft two linked entries: store Dr 36000 / Cr 10200, and landholding Dr the loan, interest or asset / Cr 36000. Reuse the builder made for GW-096.
3. Loan money received for landholding is the mirror image.
4. Change the label 'From the bank (10200)' on the fixed-asset screen to name the account that will be used.

**Tests that must fail before the fix**

- An ATM loan payment credits 10300.
- A landholding loan payment makes two entries, each balanced, and 36000 nets to zero across both companies.
- A store loan payment is unchanged.

**Owner does.** Until this is fixed, do not use the loan or fixed-asset screens for the ATM or landholding company.

---

### 🟡 GW-046: The store's checking account pays a personal Visa

**Status:** NOT-A-BUG (owner confirmed: owner draw)

**Anchors**

- `src/lib/accounting`

**What happens.** The owner confirmed 12/24 it is personal.

**Why it matters.** It must never become a business expense.

**Proof.** Costco Visa ending 1268; booked to 41000.

**Fix**

1. Nothing. Keep as an owner draw.

---

### 🟡 GW-047: The store's checking account pays Synchrony and Capital One

**Status:** NOT-A-BUG (owner confirmed: owner draw)

**Anchors**

- `src/lib/accounting`

**What happens.** The owner confirmed 12/24 they are personal.

**Why it matters.** Same as GW-046.

**Proof.** Booked to 41000.

**Fix**

1. Nothing. Keep as owner draws.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **Statements:** no PDF statement was available, so balances were not compared with the bank's own paper.
- **Loans:** screens exist, no live loans; code read only.
- **Vendor ACH payments:** the approval chain is described in chapter 13 and was not re-tested.
- **Crypto:** GW-121 only. Not part of the store's books.

## 7. What SHOULD never happen

- A personal cost is booked as a business expense.
- A cost of one company is booked in another without a due-to and due-from pair.
- A bank line is explained twice, or never.
- A month is closed with an unreconciled account.
