# Audit chapter 23: Ledger, periods and reports

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

How an entry gets into the books, how it is approved, corrected and reported, and what stops it from being changed. The database locks themselves are in chapter 16.

## 2. How it works, with anchors

```
any door ─► posting-service.ts#submitJournal ─► gl_submit_journal ─► draft ─► approval-service.ts#approveAndPostJournal ─► posted
            (or posting-core.ts#submitTemplated)                      │                                                     │
                                                                      └► #discardDraft                                      └► period-service.ts#reverseJournal
posted lines ─► trial-balance-core.ts#buildTrialBalance, ledger-store.ts#getGeneralLedger, every report
```

All under `src/lib/accounting/`. Months are opened and closed by `period-service.ts#closePeriod` and `#reopenPeriod`.

**Accounting templates that exist:** ATM-SETTLE, DEPOSIT-CLEAR, POS-SALE, PURCHASE, SEAL-BAG, SUPPLY-RUN, TILL-CLOSE.

### Every ledger key

The key (`source_ref`) stops the same event from posting twice. Search the ledger for one of these to trace any number.

| Event | Key | Built in |
|---|---|---|
| Sale, income half | `order:<id>#revenue` | `sale-posting-service.ts` |
| Sale, cost half | `order:<id>#cogs` | `sale-posting-service.ts` |
| Refunds for a day | `refunds:<day>` | `refund-posting-service.ts` |
| Drawer closes | `till-close:<date>` | `deposit-fifo-core.ts` and the till door |
| Bag sealed | `seal-bag:<bag id>` | `seal-bag-posting-service.ts` |
| Deposit reached the bank | `deposit-clear:<transaction id>` | `bank-deposit-door-service.ts` |
| Stock received | `manifest:<number>#receipt` | `receipt-journal-core.ts` |
| Vendor bill | `manifest:<number>` | the purchase door |
| Supply run advance and settle | `supply-advance:<run id>`, `supply-settle:<run id>` | `supply-run-posting-service.ts` |
| Inventory count | `audit:<session id>` | `src/lib/inventory/inventory-audit-store.ts` |
| Card payment | `card-payment:<transaction id>` | `card-payment-core.ts` |
| ATM settlement | `atm-settle:<terminal>:<date>` | `src/lib/atm/atm-settlement-service.ts` |
| Entry between two companies | `<natural key>:greenway` and `:atm` | `cash-moves-core.ts`, `src/lib/atm/atm-sweep-core.ts` |
| Vendor payment | `vendor-pay:<payment id>` | `vendor-payment-journal-core.ts` |
| ATM sweep, one entry per company | `atm-sweep:<date>:<to>:<cents>#<n>:greenway` and `:atm` | `src/lib/atm/atm-sweep-core.ts`, `bank-auto-match-core.ts` |
| Loan drawn and paid | `loan-draw:<loan id>`, `loan-pay:<payment id>` | `loan-journal-core.ts` |
| Fixed asset bought and depreciated | `fa-acq:<entity>:<tag>`, `depr:<entity>:<tag>:<year>` | `fixed-asset-journal-core.ts` |
| Excise paid | `excise-remit:YYYY-MM` | `excise-remit-service.ts` |
| B&O accrued | `bo-accrual:<period>:<entity>` | `wa-dor-core.ts` |
| State return paid | `dor-remit:<period>:greenway` or `:atm`; with no ATM B&O in the month, `dor-remit:<period>` alone | `wa-dor-core.ts` |
| Payroll | `payroll:<entity>:<start>:<end>:<paydate>`, then `:paid:<date>` | `payroll-cogs-core.ts` |

After a reversal the key stays used. That is GW-109, and it affects **every row above**.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| Every posted entry balances | 0 unbalanced; every status and month nets to 0 | `s9_unbal`, `s9_state` | Pass |
| Posted numbers have no gaps or repeats | 0 | `s9_inv` | Pass |
| No key is used twice | 0 | `s9_inv` | Pass |
| Lines belong to the entry's company | 0 wrong | `s9_inv` | Pass |
| No posted entry in the future, or before the cut-over | 0 and 0 | `s9_inv` | Pass |
| No account used in the wrong set of books | 0 | `s9_inv` | Pass |
| Every cost line has a cost class | 0 missing | `s9_inv` | Pass |
| Months exist | 2026 and 2027, 48 each (4 companies × 12), all open | `s9_inv` | Pass |
| Drafts do not pile up | 79 waiting: 76 bank, 3 purchase | `s9_state` | **Finding** GW-043 |
| An entry can be corrected | Reversing works; the corrected version cannot be posted | local copy | **Finding** GW-109 |
| A posted line cannot be changed | It can be moved to another entry | local copy | **Finding** GW-088 |
| Last year's profit moves to retained earnings | Was missing; built | PR #2041 | Fixed GW-063 |
| A one-month statement shows one month | Was year to date; corrected | PR #2041 | Fixed GW-064 |
| Report numbers open to their entries | Yes; receipts not attached yet | PR #2041, #2042 | **Finding** GW-056 |

## 4. What is right (do not break it)

- The database, not the screen, checks that an entry balances. Keep it there.
- Automatic entries post by themselves only for approved kinds; everything else waits as a draft.
- Two-company entries are **created** in one transaction. Only the approval is separate (GW-114).
- Live totals: 17,012 sale entries, 182 bank entries and 151 purchase entries posted since 11/1.
- `/admin/books/unbooked-sales` already reposts missed sales. Use it for GW-045; do not build another.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-063: Last year's profit was not carried to retained earnings

**Status:** FIXED (PR #2041)

**Anchors**

- `src/lib/accounting`

**What happens.** Fixed in PR #2041.

**Why it matters.** The 2027 balance sheet would have been out by the whole 2026 profit.

**Proof.** Unit tests in PR #2041.

**Fix**

1. Prove on 1/1/2027 with live numbers.

---

### 🔴 GW-064: A one-month income statement printed the year to date

**Status:** FIXED (PR #2041)

**Anchors**

- `src/lib/accounting`

**What happens.** Fixed in PR #2041.

**Why it matters.** The number was wrong for any single month.

**Proof.** Unit tests in PR #2041.

**Fix**

1. None.

---

### 🔴 GW-109: After an entry is reversed, the correct version cannot be posted

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `supabase/migrations/0174_gl_posting_service.sql:19` · `idempotency`
- `gl_reverse_journal` (database)
- `gl_submit_journal` (database)

**What happens.** Each automatic entry has a key that stops it from posting twice. Reversing an entry leaves its key in use. If the corrected version has the same amounts, the system answers 'already recorded' and returns the reversed entry. If the amounts are different, it refuses with GL_POST_CONFLICT and tells you to reverse the original, which you already did.

**Why it matters.** The normal way to fix a mistake, reverse and post again, leaves the sale or bill out of the books, silently when the amounts are the same.

**Proof.** PROVEN on the local copy 12/24. Live: 0 automatic entries reversed so far.

**What a fix touches.** GW-115 (bank lines), GW-119.

**Fix**

1. In gl_submit_journal, when the found journal is reversed, allow a new one with the key plus `#r2`, `#r3` and so on, and link it to the reversed one. Do not clear the key from the reversed entry.
2. Every service that looks up an entry by source_ref must take the one that is not reversed. Check: alreadyExplained, sale posting, refund posting, purchase bills, payroll.
3. Report 'reversed and not replaced' on Books Health.

**Tests that must fail before the fix**

- Post, reverse, post again: two entries plus the reversal, net equal to the correct amount.
- Posting a third time returns the second entry and adds nothing.

**Owner does.** Do not reverse an automatic entry until this is fixed. Ask first.

---

### 🟠 GW-043: 79 draft entries have waited since November

**Status:** OPEN

**Anchors**

- `src/app/admin/books/drafts/actions.ts`

**What happens.** They are not in any report until approved.

**Why it matters.** November and December reports are incomplete.

**Proof.** Live 12/24: bank November 38 for $87,658.91, bank December 38 for $79,909.07, purchases 3 for $6,322.05. 44 of the drawer drafts differ by $25 or less.

**Fix**

1. The tolerance change to $25 (docs/sql ba5) lets the 44 post by themselves.

**Owner does.** Run ba5, then approve or discard the rest.

---

### 🟠 GW-056: Reports did not open down to the entry behind a number

**Status:** PARTLY FIXED (PR #2041; #2042 waiting)

**Anchors**

- `src/app/admin/books`

**What happens.** Statement lines now open their entries (PR #2041). Attaching receipts waits for PR #2042 and migration 0393.

**Why it matters.** Every number should lead to its paper.

**Proof.** PR #2041 merged; PR #2042 on hold for GW-066.

**Fix**

1. Merge #2042 after the owner runs 0393 or turns off automatic deploys.

**Owner does.** Run migration 0393 or turn off 'Deploy to production'.

---

### 🟠 GW-061: The system description has no accounting chapters

**Status:** OPEN

**Anchors**

- `docs/audit/bible`

**What happens.** The LCB expects records to be kept and explained for five years (WAC 314-55-087).

**Why it matters.** An examiner may ask how a number is made.

**Proof.** This audit book now covers the logic; a short plain-English version is still missing.

**Fix**

1. After the fixes, write a 10-page 'How our books work' for an examiner.

---

### 🟡 GW-058: The same small helpers are written more than once

**Status:** OPEN

**Anchors**

- `src/lib/accounting`

**What happens.** Date and money helpers exist in several files.

**Why it matters.** A fix in one place misses the others.

**Proof.** Carried from the strategy report.

**Fix**

1. Replace as files are touched. Do not do a big rewrite.

---

### 🟡 GW-059: Finished code that nothing uses

**Status:** OPEN

**Anchors**

- `src/lib/accounting/period-close-core.ts`
- `src/lib/accounting/basis-aaa-core.ts`
- `src/lib/accounting/cogs-position-core.ts`

**What happens.** These have tests but no screen or job.

**Why it matters.** The owner paid for a close checklist and shareholder basis that he cannot open.

**Proof.** No importers outside tests, checked 12/24.

**Fix**

1. Connect period-close-core to the close button (GW-119).
2. Give basis a screen before the first 2027 draw.
3. Delete cogs-position-core if the COGS screen replaced it.

---

### 🟡 GW-114: One half of an entry between two companies can be approved without the other

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `src/lib/accounting/posting-service.ts:444` · `submitIntercompanyPair`
- `gl_submit_intercompany_pair` (database)
- `src/app/admin/books/drafts/actions.ts:80` · `postDraftAction`
- `src/app/admin/books/drafts/actions.ts:39` · `bulkPostDraftsAction`

**What happens.** Creating the pair is safe: the database writes both drafts in one transaction. But the Drafts screen approves each entry by itself, and gl_post_journal does not look for the partner. If the second approval is refused or forgotten, one company has the entry and the other does not.

**Why it matters.** The companies would then disagree about what they owe each other (tie-out 18).

**Proof.** Read in code and in the database functions 12/25. An earlier note said the CREATION could be half done; that was wrong and is corrected here. No intercompany entries exist yet.

**What a fix touches.** Needed before GW-096.

**Fix**

1. Approving one half approves both, in one database transaction. Discarding already works this way (0391); copy it.
2. Reversing one half reverses both.
3. Books Health: list any intercompany_ref whose halves have different statuses.

**Tests that must fail before the fix**

- Second half is in a closed period: neither posts.
- Approve one: both are posted.

---

### 🟡 GW-119: Smaller ledger points

**Status:** PARTLY FIXED (PR #2050, merged in #2054); the month checklist is not tied to the close button yet

**Anchors**

- `gl_reverse_journal` (database)
- `supabase/migrations/0172_gl_foundation.sql:206` · `locked`
- `gl_close_period` (database)

**What happens.** (a) A second press of Reverse can leave a stray draft. (b) gl_reverse_journal has 2026-01-01 written in it instead of the cut-over date. (c) Periods can be 'closed' but the stronger 'locked' state is never set by anything. (d) Closing a period checks only for drafts, not for unposted sales, unreconciled banks or missing refunds.

**Why it matters.** Month-end close is weaker than Sage's: it does not prove the month is complete.

**Proof.** (a) and (b) seen on the local copy; (c) and (d) read in 0172 on 12/25.

**Fix**

1. (a) Return the existing reversal.
2. (b) Use gl_cutover_date().
3. (c) Set 'locked' after the tax return is filed; owner only; no reopening.
4. (d) Connect the finished but unused period-close-core.ts checklist (GW-059) to the close button.

**Tests that must fail before the fix**

- Reversing twice returns one reversal.
- A locked month refuses every write.

---

### 🟡 GW-120: The books status page is out of date

**Status:** OPEN

**Anchors**

- `src/lib/accounting/ledger-census-data.ts`
- `src/lib/accounting/ledger-census-core.ts`

**What happens.** The census lists which money flows reach the ledger, written by hand. Several entries say PARTIAL or MISSING for things now built, or describe doors that never ran.

**Why it matters.** The owner would read it as today's truth.

**Proof.** Entries around lines 883 to 956 compared with the code 12/25.

**Fix**

1. Update the entries from chapters 17 to 23.
2. Better: show the live count of entries per flow next to each one, so a door that has never been used says so.

**Tests that must fail before the fix**

- A flow with zero journals is shown as 'never used'.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **UNVERIFIED: each of the 43 reports against the ledger, one by one.** The balance, the statements and the tax balances were checked. The rest read the same posted lines but were not totalled by hand.
- **UNVERIFIED: closing a month live.** No month has been closed. The rule was read (GW-119).
- **UNVERIFIED: the 1/1/2027 profit roll** on real data. It can only be proven on 1/1 or later.
- **UNVERIFIED: Sage against these books** for November and December. The Sage year-end export is needed.
- Opening balances have not been entered, so the balance sheet is **not complete** yet.

## 7. What SHOULD never happen

- A posted entry is edited or deleted. Correct it by reversal only.
- A plug, suspense or rounding entry hides a difference.
- A report shows zero because a read failed.
- One company's entry is posted without its partner.
- A month is closed while its sales, refunds, bank or drafts are unfinished.
