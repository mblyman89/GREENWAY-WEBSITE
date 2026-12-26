# Audit chapter 18: Drawers, vault, ATM and deposits

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

All physical cash from the first float of the day to the bank deposit. This store is cash only, so an examiner will start here.

## 2. How it works, with anchors

```
 customer ─► TILL 10110 ──close──► VAULT 10100 ──seal bag──► UNDEPOSITED 10400 ──bank line──► BANK 10200
              ▲   │                    │
        float │   └ over/short 50920   └── ATM load ──► (store) due from ATM 36000 ║ (ATM company) ATM cash 10300
              │                                                                    ║ daily settlement: 10300 ► ATM bank, fee ► 51000
```

| Step | Code | Key | Entry | Times used since 11/1 |
|---|---|---|---|---|
| Sale | sale-posting-service#postSaleForOrder | `order:<id>#revenue` | Dr 10110 | 8,506 |
| Close drawer | registers/drawer-posting-service#postDrawerCloseForSession | `till-close:<session>` | Dr 10100, Cr 10110, difference 50920 | 129 posted, 76 draft |
| Open drawer | cash-moves-service#draftTillOpen | `till-open:<session>` | Dr 10110, Cr 10100 | 0 |
| ATM load | cash-moves-service#draftAtmLoad | `atm-load:<date>:<cents>#<n>` | Store Dr 36000 Cr 10100; ATM Dr 10300 Cr 36000 | **0** |
| Seal bag | seal-bag-posting-service#postSealForBag | `seal-bag:<bag>` | Dr 10400, Cr 10100 | 16 on 12/25, $109,178.16 |
| Clear deposit | deposit-clearing-service | `deposit-clear:<bank line>` | Dr 10200, Cr 10400 per day, oldest first | **0**, cannot work (GW-080) |
| ATM settlement | ATM service | `atm-settle:<...>` | ATM company | 53 |

**The bill-swap rule:** changing a hundred for twenties makes no entry. That is correct.

**Automatic post limits** (templates, `s4_tpl`): TILL-CLOSE posts by itself up to $25.00 difference, as the owner decided (ba5 ran 12/25; it was $5.00).

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| **Tie-out 6.** Drawer count = expected cash | 211 sessions, 207 reconciled, net -$4,477.17 | `s4_sess` | **Finding** GW-044 |
| Till account = drawers | $22,655.51 = 21,484.00 + 622.59 refunds + 508.30 tabs + 93.50 - 1.68 - 51.20 | `s4_gltill` | Pass, every difference named |
| **Tie-out 7.** Cash bags = bank deposits | 25 bags, 0 sealed on 12/24 (16 sealed on 12/25, 9 wait: $53,692.91); 29 of 54 days have none. Deposits $51,900, $88,660, $77,060 | `s4_bagsall`, `s4_bankdep` | **Finding** GW-079 |
| ATM loads in the books | 0 of 94 ($247,100) | `s4_loads` | **Finding** GW-079 |
| ATM settlements in the books | 53 of 53, $246,760.00 dispensed; fee income $7,577.50 matches 51000 to the cent | `s4_atm`, `s8_atm` | Pass |
| Drops have a witness | 21 of 99 ATM; 18 of 32 safe | `s4_drops` | **Finding** GW-092 |
| Drops total | $147,270: ATM $94,960, safe $52,310 | `s4_drop_month` | Pass |
| Safe has been counted | 3 counts since 11/1 | `s4_safe` | Partly |
| Staff tabs | 13 for $508.30, booked as cash | `s4_tabs` | **Finding** GW-091 |
| All closes booked | 2 were refused (a $0 count, and one below the float); rule fixed 12/25 | `s4_refs` | **Finding** GW-090 |

## 4. What is right (do not break it)

- The till account explains itself to the cent once the four known gaps are listed. The sale and close entries are right.
- Over and short goes to its own account. Nothing forces a drawer to balance.
- The deposit entry credits one line per business day, oldest first, so a bank deposit points back to named days.
- The ATM company's own books (settlement and fee) tie exactly to the processor.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-079: The vault in the books only grows: ATM loads and bank deposits never take cash out of it

**Status:** PARTLY FIXED (PR #2049, merged in #2054); 16 old bags sealed 12/25; 96 old ATM loads drafted 12/26 UTC; 9 bags wait

**Anchors**

- `src/lib/accounting/cash-moves-service.ts:51` · `draftAtmLoad`
- `src/lib/accounting/seal-bag-posting-service.ts:57` · `postSealForBag`
- `src/lib/accounting/deposit-clearing-service.ts:172` · `undepositedBalanceMinor`
- `src/lib/accounting/bank-deposit-door-service.ts`

**What happens.** Closing a drawer moves cash from the till to the vault. The three steps that take it out again (seal a deposit bag, load the ATM, clear the deposit at the bank) all have code, and none has run once.

**Why it matters.** The balance sheet says the store holds over a quarter of a million dollars in the vault that is not there. For a cash business under audit this is the first number an examiner would ask about.

**Proof.** Live 12/24: vault posted +$257,455.36. ATM loads 94 for $247,100 with 0 entries. Bank deposits 11/27 $88,660 and 12/21 $77,060 with 0 entries (11/3 $51,900 belongs to October). Deposit bags: 25 made, none sealed, 29 of 54 days have no bag. Update 12/25: ba5b ran. 16 bags sealed for $109,178.16 (debit 10400, credit 10100). 9 bags, $53,692.91, were left alone. Update 12/26 (UTC): ba5c ran, 96 loads for $253,220.00 as drafts, both halves paired. ba5d ran, 4 bank withdrawals for $14,630.00 as drafts. Nothing posts until the owner approves.

**What a fix touches.** The ATM drop at the drawer (99 drops, $94,960) already moves till to vault. The load must leave the VAULT (store: debit 36000, credit 10100; ATM company: debit 10300, credit 36000), not the till, or cash is taken out twice.

**Fix**

1. Fix the deposit door (GW-080) first.
2. Old bags: ba5b_seal_and_bank_old_bags.sql ran 12/25 and matched what it promised. Old loads: ba5c_draft_atm_loads.sql ran 12/26 (UTC): 96 pairs, $253,220.00, two more than on 12/24 because the machine was filled since. They wait on the Drafts page.
3. New loads: draft one pair per load after each ATM sync, through draftAtmLoad. Do not post for the owner.
4. Deposit bags: sealing should be part of the closing screen, not a separate task nobody does.
5. Add to Books Health: vault balance against the last safe count, and ATM cash against the machine's own balance.
6. Owner, 12/25: somebody recounted the older waiting bags, but nobody knows who. The recounter is left blank. Do not enter a name.
7. Owner, corrected later on 12/25: bag DG62640576 is probably still at home with nothing taken out. He will check. An earlier note here said it was opened and used; do not rely on that. If it is whole: recount it, then seal it on the Deposit bags screen. If cash is missing: record the amount and what for, then seal what is left. Do not force a match either way.
8. New practice from 12/25: take the twenties for the ATM first, then bag the rest and keep the bag whole. For some weeks deposits will not match bags one to one.
9. Build: a 'cash taken from the safe' step (amount, purpose, who, witness, receipt) that offers ATM, business expense with a receipt, moved to another deposit, or owner draw. Each books its own entry, so an opened bag still explains itself.

**Tests that must fail before the fix**

- A synced ATM load produces exactly one draft; running the sync again adds none.
- After seal, clear and load for a test day, vault equals the counted safe.
- A bag of $3,000.00 with $400.00 taken out and $2,600.00 deposited leaves nothing in 10400 and names where the $400.00 went.

**Owner does.** Check bag DG62640576. If it is whole, recount it and seal it on the screen. If anything was taken, write down how much and what for. From now on write a slip in the bag for any cash taken out: date, amount, purpose, initials. Count the safe this week.

---

### 🟠 GW-044: Drawers are $4,477.17 short since 11/1, mostly from typing mistakes on a few days

**Status:** OPEN

**Anchors**

- `src/app/admin/registers`
- `src/lib/accounting/register-cash-journal-core.ts:286` · `TILL_CLOSE_COUNT_ZERO`

**What happens.** The larger differences are counts typed wrong, not missing money: a pair of opposite errors, or a count typed as zero. Each needs a recount note.

**Why it matters.** Over/short is a real expense account. An unexplained shortage of this size is an audit question, and the real shortages are hidden behind the typing errors.

**Proof.** The strategy report said $6,398.42; corrections made since then brought it to $4,477.17. 211 sessions, 207 reconciled. Large ones: 11/1 -$1,853.00 and -$2,778.00 (one typed as 0); 11/15 -$1,290.00 and -$579.80; 11/22 +$1,901.75; 12/10 -$1,039.10 and -$941.60; 12/18 +$594.40. Tie-out: tills in the books $22,655.51 = drawers $21,484.00 + refunds not booked $622.59 + staff tabs $508.30 + $93.50 - $1.68 - $51.20. Fully explained.

**Fix**

1. Give the owner a one-screen list of sessions over $25 with a 'correct the count' button that keeps the original number and the reason.
2. At closing, ask 'Are you sure?' when the difference is over $100 or the count is 0.

**Tests that must fail before the fix**

- Closing with a count of 0 and sales above 0 asks for a second entry.

**Owner does.** Fix the counts for 11/1 and 12/15. Reconcile 11/25, 12/23 and both 12/24 drawers.

---

### 🟠 GW-090: A drawer that closes below its starting float is never booked

**Status:** FIXED 12/25

**Anchors**

- `src/lib/accounting/register-cash-journal-core.ts:286` · `TILL_CLOSE_COUNT_ZERO`
- `src/lib/accounting/register-cash-journal-core.ts:303` · `floatLowByMinor`

**What happens.** The close entry is refused when the count is under the float, and nothing tells the owner that the day has no entry.

**Why it matters.** Two days are missing from the cash accounts.

**Proof.** Live 12/25: 631967ef (11/1) has a typed count of $0.00 against $2,778.00 expected. bd8b349e (12/15) was left with $147.85, which is $19.65 below its $167.50 float, but it is OVER by $143.55 because $3,110.00 was dropped to the safe or ATM. (The first writing of this card said $147.85 under the float; that was the count, not the gap.)

**Fix**

1. Done: a close below the float is booked. Only the drops reach the vault, the till account ends at the counted cash, over/short is counted minus expected. Over $5.00 it waits as a draft, as before.
2. Done: a count of exactly $0.00 with a float is refused and says to correct the count.
3. Books Health already lists both days (Every drawer close is in the books).
4. Owner: correct the 11/1 count, then press Send to the books on both drawers.
5. Still by hand: a top-up of a low drawer from the safe needs its own entry; Float came from vault books the whole float, not the difference.

**Tests that must fail before the fix**

- A close $147.85 under the float posts a balanced entry with that amount in over/short.
- A $0.00 count is refused.

---

### 🟠 GW-091: Staff tabs are booked as cash received, and paying one posts nothing

**Status:** FIXED (PR #2047, merged in #2054)

**Anchors**

- `src/lib/pos/employee-loan-store.ts:147` · `settleEmployeeLoan`
- `src/app/admin/staffing/employee-tabs/actions.ts:36` · `settleLoanAction`
- `src/lib/accounting/staff-tab-posting-service.ts:114` · `postTab`

**What happens.** A purchase on a staff tab is a completed sale, so the ledger puts the total in the till. No cash was received. Marking the tab paid only changes its status.

**Why it matters.** Till cash is overstated and there is no record in the books that the employee owes the store. A tab taken from wages would also need written permission (GW-102).

**Proof.** 13 tabs for $508.30, 10 still open for $442.65.

**What a fix touches.** Tab sales are still sales for tax and CCRS. Only the cash side changes.

**Fix**

1. A tab sale debits 12100 Employee Advances Receivable, not the till.
2. Cash paid on a tab goes to the safe (10100). Forgiven goes to 71070. Taken out of pay credits 12100 inside the payroll entry.
3. Voiding an unpaid tab sale hands back no cash and cancels the tab. A return waits until the tab is paid.
4. Tabs sold before the fix move from till cash to 12100 with the button on Employee Tabs, or docs/sql/gw091_staff_tabs_to_receivable.sql.
5. Books Health compares the list with the books.

**Tests that must fail before the fix**

- A tab sale leaves till cash unchanged.
- Receivable equals the open tabs list.

**Owner does.** Press Post to the books on the 10 open tabs ($442.65), or run docs/sql/gw091_staff_tabs_to_receivable.sql, then approve them. Say where the $88.40 collected on 11/27 was put.

---

### 🟡 GW-092: Many cash drops have no witness recorded

**Status:** OPEN

**Anchors**

- `src/lib/atm/atm-drop-match-core.ts:85` · `witnessPolicy`

**What happens.** The witness is optional by policy and often left out.

**Why it matters.** The witness is the main proof that a drop was really made.

**Proof.** Since 11/1: 78 of 99 ATM drops and 14 of 32 safe drops have no witness. Totals: ATM $94,960, safe $52,310.

**Fix**

1. Owner sets the policy to required, or accepts the risk in writing here.

**Owner does.** Decide: require a second person on every drop?

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **Physical count of the safe:** only the owner can do this.
- **A full day walked end to end on a test drawer,** with refund, drop, ATM load, seal and deposit: do this after GW-074, 079, 080, 090 and 091 are fixed. It is the acceptance test for this chapter.
- **Bags whose cash was used or mixed:** they cannot be matched one to one. See the owner's notes in GW-079.
- **ATM machine's own balance against 10300:** not possible until loads are booked.

## 7. What SHOULD never happen

- The vault balance in the books is higher than the safe.
- A deposit reaches the bank with no bag, or a bag leaves with no deposit.
- A drawer closes and no entry appears, with nobody told.
- The same person counts and recounts.
- A name is entered for a recount when nobody knows who did it.
- Cash leaves a bag or the safe with no slip saying how much, why and who.
