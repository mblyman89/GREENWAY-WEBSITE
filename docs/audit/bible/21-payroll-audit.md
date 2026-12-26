# Audit chapter 21: Payroll, employees and payroll taxes

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`). Second read on 12/25: the pay run, hours, payments, bank file and return files, at `45e0eb9`.
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

Time punches, gross pay, withholding, net pay, year-to-date totals, the ledger entry, deposits, and the federal and state forms. Chapter 13 describes the older manual-entry flow; **this chapter replaces it wherever they disagree.**

No pay run exists yet in this system (live: 0 runs, 0 lines, 0 year-to-date rows). So the **rules** were tested, but no real paycheck could be. The three months beside Sage from January are the real proof.

## 2. How it works, with anchors

```
punches (time_entries) ─► timesheet-core.ts ─► hours, overtime ─► gross (hourly only: GW-081)
                                                        │
W-4, rates, YTD before pay date ────────────────────────┤
                                                        ▼
pay-run-store.ts#loadPayRun ─► pay-run-core.ts#computePayRunLine ─► pay-run-persist-store.ts#saveComputedPayRun
                                                        │
             ┌──────────────────────────────────────────┼─────────────────────────────┐
             ▼                                          ▼                             ▼
ytd-store.ts#applyRunToYtd           payroll-posting-service.ts#postPayrollRun    ACH file, pay statement
             │                       (gl_post_payroll_run)                            │
             ▼                                          ▼                             ▼
form-940/941/w2 stores, wa-quarterly        ledger 31xxx liabilities        payroll-payment-store.ts
```

| Step | Anchor (all under `src/lib/payroll/` unless shown) |
|---|---|
| Load a run | `pay-run-store.ts#loadPayRun` |
| Work out one person | `pay-run-core.ts#computePayRunLine` |
| Which W-4 applies on the pay date | `pay-run-core.ts#chooseW4` |
| Save | `pay-run-persist-store.ts#saveComputedPayRun` |
| Year-to-date before the pay date | `ytd-store.ts#loadYtdBeforePayDate` |
| Apply and undo year-to-date | `ytd-store.ts#applyRunToYtd`, `#unapplyRunFromYtd` |
| Deposit due dates | `payroll-deposit-schedule-core.ts#determineDepositSchedule` |
| Approve hours, change a punch | `timesheet-store.ts`, `hours-edit-store.ts#openHoursForEdit` |
| Stops before a check may be paid | `pay-run-checks-core.ts` |
| Bank file | `payroll-store.ts#generatePayrollNacha`, `payroll-guardrails-core.ts` |
| State upload files | `esd-upload-store.ts#buildEsdUpload` |
| Rates | `payroll-rates-2026.ts`, `payroll-rate-registry-core.ts` |
| Sick leave | `sick-leave-core.ts`, `sick-leave-store.ts` |
| Preview and post to the ledger | `src/lib/accounting/payroll-posting-service.ts#previewPayrollPosting`, `#postPayrollRun` |
| Forms | `form-941-core.ts`, `form-940-core.ts`, `form-w2-core.ts`, `wa-quarterly-core.ts` |

**Ledger keys:** the run is `payroll:<entity>:<start>:<end>:<paydate>` and its payment adds `:paid:<date>` (`src/lib/accounting/payroll-cogs-core.ts`). The start, end and pay date are in the key, so a correction to the same run meets GW-109.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| Federal withholding, 2026 and 2027 tables | 4,686 comparisons with IRS Publication 15-T, all equal | Pub 15-T, code | Pass |
| Social Security limit | $184,500 (2026) and $192,300 (2027), present in the rates file | SSA, code | Pass, but see GW-103 and GW-117 |
| Paid Family Leave, WA Cares | 1.2% and 0.58% for 2027 | state sites, code | Pass |
| State unemployment | 0.40% on $78,200 (2026) and $82,000 (2027). The rate is the rate on file; the 2027 letter has not been entered | code, `s7_rates` (0 letters) | Partly |
| L&I | $0.16445 employee and $0.39485 employer per hour on file; the 2027 letter has not been entered | code, `s7_rates` | Partly |
| FUTA | 0.6% must be the net; the code credits only 0.40% | 26 USC 3302(b) | **Finding** GW-070 |
| Deposit due dates | Correct for the cases tested, holidays included | Pub 15, code | Pass |
| Overtime above 40 hours | 6 people-weeks since 10/26, 22.89 overtime hours, found by the time system | `s7_ot` | Pass |
| Meal breaks and punches | 207 of 257 shifts over 5 hours; almost no meal punches; longest punch 32.25 h | `s7_brk`, `s7_long` | **Finding** GW-105 |
| Salaried pay | $0.00, no warning | code and its own test | **Finding** GW-081 |
| Paid sick leave | Never earned, never paid | call search, `s7_sick` | **Finding** GW-071 |
| The payroll entry can post | Refused for any manager with a split; no screen to enter one | `s7_alloc` (0 rows), `s7_split` | **Finding** GW-082 |
| Setup for the first run | 9 of 9 without bank details, 9 of 9 without a W-2 name, 10 W-4s on file | `s7_emp`, `s7_counts` | **Finding** GW-104 |
| Legal names reach the W-2 | Setup threw them away | code, live counts; `gw149-w2-names.test.ts` | **Fixed** GW-149 |
| Owner's health premium | No screen to enter it | code, live counts, Notice 2008-1 | **Fixed** GW-150 |
| 2026 W-2 boxes | Codes TT and TP are filled in from the pay runs. Box 14b is still missing | 2026 IRS instructions, code; `tip-switch.test.ts` | **Finding** GW-151 |
| Working through lunch | Allowed when the employee asks and the owner agrees. Now recorded per person, off to start | WAC 296-126-092; L&I ES.C.6.1; `lunch-choice.test.ts` | **Fixed** GW-155 |
| Cash tips | Counted, not taxed on the paycheck. A switch now does it, off by the owner's choice | 26 USC 6053(a), 3121(q); `tip-switch.test.ts` | **Fixed** GW-154 |
| 2027 minimum wage | 4 of 8 hourly rates are below $17.73. The pay run now stops on them | `s7_pay` | **Finding** GW-104, GW-138 |
| Hours approved before posting | Not asked | code | **Finding** GW-136 |
| Every kind of wage order is taken | 2 of the kinds on the form were skipped | form list against engine list | **Finding** GW-139 |
| Rate on the day worked | Each day is paid at its own rate; a raise has a start day | code, test | **Fixed** GW-140 |
| Which runs the returns count | One rule: in the books and not reversed. The rest are named on the screen | code, 9 files; `gw143-void-payroll.test.ts` | **Fixed** GW-143 |
| Paid Leave and WA Cares files | Column order, dates of birth and exemptions match ESD's CSV specification v8; wages over the cap were missing | ESD Toolkit v26.1, code | **Finding** GW-145, GW-146 |
| Tax payment amounts and due dates | 941, FUTA $500 rule, ESD, L&I, support within 5 business days | code | Pass |
| Bonus overtime | Spread over the weeks it was earned | 29 CFR 778.209(b), code | Pass |
| Double posting | The run uses the pay period's own id, so a second post finds the first | code | Pass |

## 4. What is right (do not break it)

- Withholding math matches the IRS tables to the cent. Do not refactor it without re-running the comparison.
- The refusal behind GW-082 is **right**. Keep the refusal and add the screen.
- Year-to-date totals are read **before the pay date**, so a late run does not count itself.
- Pay periods for 2026 were loaded and every dated period passed the date check (`s7_per`).
- Rates are chosen by pay date, which is the correct federal rule: wages are taxed when paid.

- A pay run is saved before it is posted, and its lines keep their ids, so a retry never makes a second paycheck.
- A missing state or L&I rate refuses to save. It never becomes zero.
- The bank file is released once, after the bank's cut-off is checked, and names everyone who must be paid by paper check.
- Sick leave is never earned at less than the state minimum, and part minutes go the employee's way.
- Only the owner can open the payroll books.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-041: 2026 federal payroll deposits were made late and in batches

**Status:** OPEN

**Anchors**

- `src/lib/accounting/ledger-census-data.ts`

**What happens.** Deposits run through Sage were sent several paydays at a time.

**Why it matters.** The IRS charges 2% to 10% for late deposits.

**Proof.** Carried from the strategy report. Deposit due dates in this system were tested and are right.

**Fix**

1. Nothing to fix here for 2026.
2. From 1/1/2027 the due date shows on each pay run and on the calendar. Test that the reminder arrives.

**Owner does.** Pay each federal deposit on the date shown. Ask the CPA about penalties for 2026.

---

### 🔴 GW-065: There was no printable pay statement

**Status:** FIXED (PR #2041)

**Anchors**

- `src/lib/accounting/reports/report-catalog.ts`

**What happens.** Built in PR #2041.

**Why it matters.** WAC 296-126-040 requires one each payday.

**Proof.** Reviewed in PR #2041.

**Fix**

1. Compare one with a Sage stub in January.

---

### 🔴 GW-070: Federal unemployment tax (FUTA) is calculated about nine times too high

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/payroll-withholding-core.ts:1343` · `computeFutaForPeriod`
- `src/lib/payroll/payroll-withholding-core.ts:941` · `FUTA_MAX_CREDIT_MILLI_PCT`
- `src/lib/payroll/payroll-tax-authorities.ts:457` · `IRC_3302_FUTA_CREDIT`
- `src/lib/payroll/payroll-withholding-guidance-core.ts`

**What happens.** The code gives a credit equal to the state rate actually paid (0.40%). The law gives the credit as if the employer paid the highest state rate or 5.4%, whichever is lower. With state tax paid on time the credit is 5.4% and the net tax is 0.6%.

**Why it matters.** Each employee would show $392.00 a year instead of $42.00. For nine people that is $3,528.00 instead of $378.00, booked as an expense and deposited. It would not match Sage or Form 940.

**Proof.** 26 USC 3302(b), quoted in our own file: '...if throughout the taxable year he had been subject under such State law to the highest rate applied thereunder... or to a rate of 5.4 percent, whichever rate is lower.' The code comment at that line misreads it as 'lower of the actual state rate or 5.4%'. The self-test pins the wrong answer ('net FUTA is $80.00, NOT the folklore 0.6%').

**What a fix touches.** Pay run totals, payroll journal, deposit planner, employer cost report, Form 940 checks.

**Fix**

1. Set the credit to 5.4% when state tax is paid on time and there is no credit reduction. Keep the late-payment (90%) and credit-reduction branches.
2. The state rate must still be known for SUTA, but must not change FUTA.
3. Correct the wrong self-test, the guidance text and the comment. Form 940 code already uses 0.6%; make the two tie.
4. Ship before the first payday, 1/8/2027.

**Tests that must fail before the fix**

- $2,000 of wages, state rate 0.40%, paid on time: FUTA $12.00.
- A full year at or above $7,000 gives exactly $42.00.
- Sum of pay-run FUTA equals Form 940 line 8 when nothing is late.

---

### 🔴 GW-071: Sick leave is never earned automatically, and approved sick leave is never paid

**Status:** FIXED (PR #2046, 42544a6)

**Anchors**

- `src/lib/payroll/sick-leave-core.ts:383` · `accrueForPeriod`
- `src/lib/payroll/sick-leave-store.ts:487` · `decideRequest`
- `src/lib/payroll/pay-run-store.ts`
- `src/lib/payroll/pay-run-core.ts`

**What happens.** `accrueForPeriod` is written and tested but nothing calls it, so no accrual rows are ever saved. Approving a request writes the time used to the sick leave ledger, but the pay run never reads it, so the hours are not on the paycheck.

**Why it matters.** WAC 296-128-620(1) (opened 12/25) requires at least one hour for every 40 worked, a statement of the balance each month, and payment at the normal rate. A denied or unpaid claim is an L&I complaint.

**Proof.** Call search 12/25: the only occurrence of `accrueForPeriod(` outside tests is its definition. No reference to sick leave in the pay run files.

**What a fix touches.** Overtime must ignore sick hours. Wages, taxes and the COGS split must include them. There is no button that voids a posted pay run today, so nothing to undo yet; when one is built it must clear both.

**Fix**

1. When a pay run is finalized, write one accrual row per employee from that period's worked hours. Key it by run and employee so it can run twice safely.
2. Add approved, unpaid sick time to the pay run as its own earning line, and mark the request paid with the run id.
3. Undo both if the run is voided.
4. Load opening balances from Sage before the first run.
5. Print the balance on the pay statement.
6. Built 12/25: a payday owes every approved day not yet paid, from the first pay period this system pays (12/21/2026). Days are stamped with the pay period before the books are touched, so a retry never pays twice. Accrual rows have one id per person per period.

**Tests that must fail before the fix**

- 80 hours worked gives 120 minutes accrued, once, even if finalized twice.
- Approved 8 hours appears on the next paycheck and never on a second one.

**Owner does.** On Sick Leave Balances: press Save on the rules, and enter each person's opening balance from Sage as of 12/20.

---

### 🔴 GW-081: A salaried person is paid $0.00 with no warning

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/timesheet-core.ts:175` · `SALARY_WITH_PUNCHES`
- `src/lib/payroll/timesheet-core.ts:453` · `computePeriodHours`
- `src/lib/payroll/pay-run-store.ts`

**What happens.** The timesheet engine returns $0 gross for an exempt, salaried employee and says the salary is calculated elsewhere. Nothing calculates it. The pay run takes the $0 as the gross pay.

**Why it matters.** An S-corporation officer who works must receive reasonable wages. A silent $0 paycheck is the worst outcome: it looks finished.

**Proof.** `tests/compliance/timesheet-core.test.ts` asserts 0 with the comment 'salary is computed elsewhere'. The only other mention of salary in the pay run files is a comment.

**Fix**

1. Add the salary per period to the pay record and use it as gross.
2. Until then refuse the run with a plain message naming the person.

**Tests that must fail before the fix**

- A salaried person with no salary amount stops the run.
- 26 periods add up to the annual salary to the cent.

**Owner does.** Tell us your officer salary and how often you take it.

---

### 🔴 GW-082: The payroll entry will be refused, because managers have no saved time split and there is no screen to enter one

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/accounting/payroll-posting-service.ts:152` · `readAllocations`
- `src/lib/accounting/payroll-posting-core.ts:237` · `PayrollPostingRefusal`
- `gl_payroll_allocations` (database)

**What happens.** An employee whose cost-of-goods share is not 0% or 100% needs a documented split in `gl_payroll_allocations`. The table is empty and no screen writes to it. The refusal itself is right: an undocumented split would not survive a 280E audit.

**Why it matters.** The first payroll on 1/8 can be paid but not booked.

**Proof.** Live: 0 allocation rows. Code search: only the posting service, reset tools and schema lists mention the table. Eight of nine active employees have the manager role.

**Fix**

1. Build one screen: employee, role, percent, start date, document, how it was measured. Reuse the attachment feature from PR #2042 for the study.
2. Show the missing splits on the payroll checklist before the run, not after it.

**Tests that must fail before the fix**

- A 40/60 split with a document posts and balances.
- No document: refused with a link to the screen.

**Owner does.** Write down how each manager's hours divide between receiving stock and everything else, and how you measured it.

---

### 🔴 GW-136: Payroll could be posted for hours nobody approved, and hours could change after they were paid

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/hours-edit-store.ts:12` · `openHoursForEdit`
- `src/lib/payroll/pay-run-checks-core.ts:102` · `tooEarlyToApprove`
- `src/lib/payroll/pay-run-checks-core.ts:117` · `planHoursEdit`
- `src/lib/accounting/payroll-posting-core.ts:223` · `PAYROLL_HOURS_NOT_APPROVED`
- `src/lib/staffing/store.ts:821` · `updatePunchTimes`
- `src/lib/staffing/store.ts:858` · `createManualPunch`
- `src/app/admin/staffing/actions.ts`

**What happens.** Posting never asked whether the pay period was approved. A pay period could be approved before it was over. A manager could change a punch in an approved or already paid period and nothing said so. The change log kept the new times but not the old ones.

**Why it matters.** Approval is the main control over wages. An unapproved or later-changed punch means the paycheck, the books and the time card disagree. WAC 296-126-050(2)(a) (opened 12/25) requires three years of hours worked, rates and amounts paid.

**Proof.** Read of the posting service and both punch edit paths 12/25: no read of the period status. No code writes the `locked` status the design describes. Live 12/25: period 12/7 to 12/20 approved, 12/21 to 1/3 planned.

**Fix**

1. Posting stops unless the period is approved.
2. Approval is refused until the day after the period ends.
3. A punch in a period already in the books cannot be edited. In an approved period it can, and the approval comes off so it must be approved again.
4. The change log now keeps the old times beside the new ones.

**Tests that must fail before the fix**

- `gw136-pay-run-checks.test.ts`: both edit paths ask the pay period before they write.
- `payroll-posting-core.test.ts`: a period that is not approved cannot post.

---

### 🔴 GW-138: The pay run never compared a wage with the minimum wage

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/pay-run-checks-core.ts:27` · `belowMinimumWage`
- `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`

**What happens.** Any hourly rate was accepted, even one below the Washington minimum. The first payday, 1/8/2027, includes 1/1 to 1/3, when the minimum rises from $17.13 to $17.73.

**Why it matters.** RCW 49.46.020 sets the minimum and RCW 49.46.090 makes the employer liable for the difference, plus the employee's legal fees. An agreement to work for less is no defence.

**Proof.** Read of the pay run 12/25: no use of the minimum wage. Live (`s7_pay`): 4 of 8 hourly rates are below $17.73.

**Fix**

1. Each day worked is compared with the minimum in force on that day. One day below it stops that check, with the date and the rate needed.

**Tests that must fail before the fix**

- `gw102-bonus-holiday-pay.test.ts`: $17.13 pays December days and stops on a January day; $17.73 passes.

**Owner does.** Before posting the 1/8 payroll, open Payroll setup, Raises, and give the four people at least $17.73 starting 2027-01-01. December days stay at the old rate (GW-140).

---

### 🔴 GW-139: Consumer debt and student loan orders could be entered but were never taken from the check

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/garnishment-store.ts:273` · `WAGE_ORDER_KINDS_PRICED`
- `src/lib/payroll/pay-run-checks-core.ts:75` · `orderOnPayday`

**What happens.** The order form offers both kinds. The pay run left them out without a message. It also ignored an order's own start and end dates.

**Why it matters.** A court can make an employer that does not answer a writ pay the debt itself (RCW 6.27.200, opened 12/25). Taking money before or after the order's dates is a wage claim. RCW 6.27.150 and 6.27.350(1).

**Proof.** The form's list and the pay run's list were compared 12/25: two kinds were missing. The calculation for both already existed. Live: 0 wage orders, so nobody was affected.

**Fix**

1. Both kinds are now calculated. An order is taken only between its dates. A kind the engine cannot price stops the check.
2. Still open, small: the 60-day expiry warning on the entry form does not cover student loans.

**Tests that must fail before the fix**

- `gw136-pay-run-checks.test.ts`: every kind the form offers can be priced.

---

### 🔴 GW-143: A wrong payroll run could not be voided, and the tax returns counted runs that were never posted or were reversed

**Status:** FIXED (PR #2058)

**Anchors**

- `src/lib/payroll/runs-in-books-core.ts:32` · `sortRuns`
- `src/lib/payroll/runs-in-books-store.ts:18` · `loadRunsInBooks`
- `src/lib/payroll/payroll-void-core.ts:25` · `checkPayrollVoid`
- `src/lib/accounting/payroll-void-service.ts:54` · `voidPayrollRun`
- `src/components/admin/payroll/VoidPayrollCard.tsx`
- `src/components/admin/payroll/RunsNotCountedNote.tsx`

**What happens.** Many messages said to void a run, but no button or code did it. The 941, 940, W-2, state returns and year-to-date totals left out only voided runs. So a saved draft, or a run whose ledger entry was reversed, still counted as wages. The tax payments page counted only posted runs, so the two disagreed.

**Why it matters.** Wages would be reported, and tax paid, on a payroll that never happened. The returns would not match the books. It also pushes later checks past yearly limits too early.

**Proof.** Search 12/25: no code writes `void` to `payroll_runs`, and `unapplyRunFromYtd` has no caller. The filters were read in all six files. Live: 0 pay runs, so nothing was ever wrong on a return.

**What a fix touches.** Every payroll return, year to date, sick leave, bonuses, tabs and the bank file.

**Fix**

1. One rule decides which runs count: it has an entry in the books and that entry is not reversed. The 941, 940, W-2, state returns, ESD file, year to date, sick leave, holiday hours and payments all use it.
2. The return screens name every payroll left out and why, and every payroll counted whose entry still waits for approval. The ESD file stops if a payroll was left out.
3. Payroll, open the run, 'Void this payroll' (owner only, with a reason). It voids an unsent bank file, takes the entry out of the books, gives back sick days and staff tabs, rebuilds year to date, and marks the run void last. If it stops half way, pressing it again carries on.
4. It refuses when the bank has the file, when a payment is recorded, when a later payday is in the books, or when that quarter's 941 is filed. Each message says what to do instead.
5. Posting the payday again makes a new run. The void one stays as a record.

**Tests that must fail before the fix**

- `gw143-void-payroll.test.ts`: post, void, post again counts once on the 941 and the year; a saved draft is on no return and is named; a stop half way is not called void and a second press finishes it; sent files, filed quarters and failed reads change nothing.

**Owner does.** Do not reverse a payroll entry by hand. Use the Void button on the run. If anyone was paid from it, do not void it: fix the difference on the next payday.

---

### 🔴 GW-149: The legal name typed at payroll setup was thrown away, so no W-2 could be made

**Status:** FIXED (PR #2059)

**Anchors**

- `src/lib/payroll/payroll-onboarding-store.ts:379` · `saveEmployeePayrollSetup`
- `src/lib/payroll/w2-identity-core.ts`
- `src/lib/payroll/w2-identity-store.ts`

**What happens.** Setup asks for the legal first and last name and then never saved them. No other screen could enter them. The W-2, the state wage file and the new hire report all stop without them. The new hire report also showed blank company boxes when the company profile could not be read.

**Why it matters.** W-2s are due January 31. The new hire report is due within 20 days of the hire. Social Security matches the name and the number together.

**Proof.** Live 12/26: 9 of 9 active employees have no W-2 name. All 9 have a tax number, address, date of birth, hire date and W-4.

**Fix**

1. Payroll setup now saves the legal name.
2. A card on Payroll setup lists everybody. Each name is typed from the Social Security card and ticked before it is saved. A wrong name stops the whole save.
3. A company profile that cannot be read stops the new hire report.

**Tests that must fail before the fix**

- `gw149-w2-names.test.ts`: only ticked names are saved, a bad name saves nothing, a failed read is said.

**Owner does.** Open Payroll setup, go to 'Names for W-2s and state reports', and type the 9 names from the cards.

---

### 🟠 GW-057: Payroll summary, payroll taxes and employer cost reports were missing

**Status:** FIXED (PR #2041)

**Anchors**

- `src/lib/accounting/reports/report-catalog.ts`

**What happens.** Built in PR #2041.

**Why it matters.** Sage has them.

**Proof.** In the report catalog; they show nothing until the first pay run.

**Fix**

1. Check them against the first run.

---

### 🟠 GW-100: The WA Cares exemption is ignored

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/pay-run-core.ts:644` · `employeeClaimsWaCaresExemption`
- `src/lib/payroll/pay-run-core.ts:643` · `waCaresExemptionApprovalDocumentId`

**What happens.** The pay run always passes 'no exemption', even if one is recorded on the employee.

**Why it matters.** 0.58% would be taken from someone the state has exempted, and must be paid back.

**Proof.** Both values are literals (`null` and `false`) in the pay-run input. Read 12/25.

**Fix**

1. Read the exemption and its approval document from the employee record and pass them in. The engine already handles them.

**Tests that must fail before the fix**

- Exempt employee with an approval on file: $0.00.

**Owner does.** Tell us if anyone has an ESD exemption letter.

---

### 🟠 GW-101: Corporate officers may not be covered by state unemployment, and there is no setting for it

**Status:** FIXED IN CODE (GW-101 slice, 0409): ready for ESD's answer

**Anchors**

- `src/lib/payroll/payroll-withholding-core.ts:1343` · `computeFutaForPeriod`
- `src/lib/payroll/pay-run-core.ts`

**What happens.** RCW 50.04.165 says officer services are not covered employment unless the company elects to cover all officers under RCW 50.24.160. The app always charges SUTA.

**Why it matters.** The company could pay and report state unemployment tax for officers who are not covered, or owe a written notice it never gave.

**Proof.** Both statutes opened 12/25. If the employer does not elect coverage it must tell the officers in writing. The 2025 Form 940 as filed has $0.00 on line 9 and nothing on line 10, so it left nobody out of state unemployment. That shows how it was filed, not that coverage was elected.

**Fix**

1. Add an officer flag and an 'elected coverage' setting with a document.
2. If not elected: no SUTA for officers. FUTA still applies, and the credit rules for uncovered wages were checked in the 2026 Form 940 instructions (line 10 worksheet).

**Tests that must fail before the fix**

- Officer without election: SUTA $0.00.

**Owner does.** Ask ESD whether the company elected officer coverage (status@esd.wa.gov or 855-829-9243). Record the answer on Payroll Rates before the 1/8/2027 payday. If it was not elected, give each officer the written notice.

---

### 🟠 GW-102: Holiday pay, bonuses, tips, tab deductions and other voluntary deductions cannot go on a paycheck

**Status:** PARTLY FIXED (PR #2053, #2054, and the tip switch GW-154): tabs, bonuses, holiday pay and tips done; other deductions open

**Anchors**

- `src/lib/payroll/pay-run-core.ts:220` · `PayRunEmployeeInput`
- `src/lib/payroll/pay-run-store.ts`

**What happens.** Gross pay is worked hours times rate. There is no input for other earnings or deductions, and tips are not included in FICA or W-2 wages.

**Why it matters.** A December bonus or a tab paid by payroll would have to be handled outside the system, so it would be missing from W-2s.

**Proof.** Read of the pay-run inputs. Sage and QuickBooks both support these.

**Fix**

1. Add typed earning and deduction lines (taxable or not, in overtime or not).
2. Washington limits what may be deducted from wages. Keep a written authorization, signed BEFORE the deduction, for a lawful purpose and for the employee's benefit (WAC 296-126-028, opened 12/25; its example is goods bought from the employer).
3. Done 12/25: staff tabs older than the set number of days come out of the paycheck by themselves, only with the written permission saved at the register, whole tabs only, never more than the check.
4. Done 12/25: the owner adds a gift bonus, an earned bonus or holiday pay on the Pay Run (0397). Each joins gross once, so taxes, the books, the W-2, the pay statement and the state hours all see it. An earned bonus adds the extra overtime half (29 CFR 778.209(b), 778.110(b)).
5. Done 12/25: cash tips can be taxed on the paycheck when the owner turns it on (GW-154).
6. Still open: other voluntary deductions such as health insurance, and an earned bonus for longer than one pay period.

**Tests that must fail before the fix**

- A $100 bonus is taxed and appears in W-2 box 1, 3 and 5.

---

### 🟠 GW-103: The W-2 Social Security check only works for 2026

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/form-w2-core.ts:863` · `box4CeilingCentsFor`
- `src/lib/payroll/ytd-core.ts`

**What happens.** `box4CeilingCentsFor` returns null for any year except 2026, so the over-withholding check is skipped for 2027. The year-to-date code also defaults to the 2026 wage base.

**Why it matters.** The first W-2s this system makes will be for 2027, without that safety check.

**Proof.** Read in code: `if (taxYear !== 2026) return null`. The 2027 base ($192,300) is already in the rates file.

**Fix**

1. Derive the limit from the rates registry for the year asked for.
2. Remove the 2026 default in ytd-core. Make the year required.

**Tests that must fail before the fix**

- 2027 returns 6.2% of $192,300 = $11,922.60.

---

### 🟠 GW-104: The first payroll cannot run yet: setup data is missing

**Status:** PARTLY FIXED 12/25: the checklist is built, the data still has to be typed in

**Anchors**

- `src/lib/payroll/pay-run-store.ts`
- `src/lib/payroll/rate-notice-core.ts`
- `src/lib/payroll/payday-ready-core.ts:56` · `paydayItems`
- `src/lib/payroll/payday-ready-store.ts`

**What happens.** Bank details, W-2 names, and the 2027 L&I, ESD and paid family leave rate notices are not entered.

**Why it matters.** Pay date is 1/8/2027.

**Proof.** Live 12/24: 9 active employees, 9 missing bank details, 9 missing the W-2 legal name, 0 rate notices, 0 pay runs. Four of the eight hourly rates are below the 2027 minimum wage of $17.73.

**Fix**

1. Done 12/25: the Pay Run screen opens with a checklist for the next payday. It says what is done, what stops the run and what can wait, and names each person.
2. No change to the pay run itself: it refuses correctly.

**Tests that must fail before the fix**

- A rate that falls under the minimum on January 1 stops, and a dated raise clears it.
- Anything that can't be read never shows as done.

**Owner does.** Before 1/8: enter bank details, type the legal names on Payroll setup (GW-149), upload the 2027 rate letters, raise four wages to at least $17.73 from 1/1.

---

### 🟠 GW-105: Long shifts show almost no meal breaks, and some punches are clearly wrong

**Status:** FIXED (GW-105 slice): a clock-out after more than 5 hours with no lunch needs a yes or no, kept on the punch; the register and Time Clock say when lunch is due

**Anchors**

- `src/lib/payroll/timesheet-core.ts:453` · `computePeriodHours`
- `src/lib/payroll/timesheet-core.ts:165` · `LONGEST_PUNCH_MINUTES`

**What happens.** Employees rarely clock a meal break. Some shifts were never clocked out and run for more than 15 hours.

**Why it matters.** WAC 296-126-092 requires a 30-minute meal period on shifts over five hours. Without a record, the employer has to prove it was given, and missed meals must be paid.

**Proof.** Live 11/1 to 12/24: 257 shifts, 207 longer than five hours, about 12 with a break punch. Longest punches: 32.25 h (11/7), two of 15.25 h (11/1), breaks of 16.3 h and 16.5 h. Manager edits: 31.

**Fix**

1. Warn the employee and manager at 4.5 hours, unless the person asked to work through lunch.
2. Ask at clock-out: 'Did you get your 30-minute meal?' and store the answer, unless the person asked to work through lunch.
3. Done 12/25: a punch or break longer than 16 hours stops that person's hours until a manager corrects it.
4. Done 12/25: each person's request to work through lunch is recorded, with a form to sign (GW-155).

**Tests that must fail before the fix**

- A 6-hour shift with no break cannot be clocked out without an answer.

**Owner does.** Fix the four long punches. Have each person who wants to skip lunch sign the form, then turn it on for them.

---

### 🟠 GW-129: Two garnishments on one paycheck can take more than the legal limit

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/garnishment-core.ts`
- `src/lib/payroll/net-pay-core.ts`
- `src/lib/payroll/garnishment-store.ts`

**What happens.** Each order is limited correctly by itself. When there are several, the only combined limit is the whole of disposable pay. So two ordinary creditor orders take 25% each, and two support orders can take the entire check.

**Why it matters.** Federal law limits the total taken, not each order. The employer could owe the employee money that was wrongly withheld.

**Proof.** Ran the real `computeAllOrders` on 12/25 with $2,000.00 of disposable pay for two weeks. Two creditor orders took $1,000.00 (50%); the limit is 25%, $500.00. Child support $1,000.00 plus a creditor took $1,500.00; with support already above 25%, the creditor must get $0. Two child support orders took all $2,000.00; the most federal law ever allows for support is 65%. Law: 15 USC 1673(a) and (b) ('aggregate disposable earnings'), and 29 CFR 870.11(b)(2) with example (iv). The single-order limits were compared with RCW 6.27.150 (35 times the federal wage or 75%; 50 times the state wage or 85%; 35 times the state wage or 80%) and match. Live: 0 wage orders, so nobody has been affected.

**What a fix touches.** Net pay and the wage-order board both call this function, so one fix covers both.

**Fix**

1. Track the total taken so far on the check, and limit each later order to what its own combined limit leaves.
2. Ordinary orders (creditor, consumer debt, student loan): nothing more once 25% or more has already been taken. Support: total taken may not pass 50% to 65%, as the order states.
3. Count tax levies that come first toward the total, as example (i) in 29 CFR 870.11(b)(2) does.
4. Read the Washington rules for several creditor writs and for child support before coding. They were not checked in this audit.

**Tests that must fail before the fix**

- Two creditor orders on $2,000.00 take $500.00 in total.
- Support at 50% plus a creditor takes $0 for the creditor.
- Two support orders never pass the stated support percentage.
- One order alone gives the same answer as today.

**Owner does.** If a second order ever arrives for the same employee before this is fixed, work out the amounts with the agency and do not rely on the screen.

---

### 🟠 GW-131: L&I hours for a salaried person are not worked out until the owner picks a method

**Status:** OPEN

**Anchors**

- `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`
- `src/lib/payroll/pay-run-salary-core.ts`

**What happens.** A salaried check has no hours from the time clock, so no L&I premium is worked out on it. The pay run says so on that person's line.

**Why it matters.** L&I is charged on hours. WAC 296-17-31021(2) lets an employer report a salaried person's actual hours or an assumed 160 hours a month, but the choice is the employer's and must be used the same way all year.

**Proof.** WAC 296-17-31021(2), opened 12/25. Live 12/25: one salaried person, the owner. A corporate officer may also have chosen not to be covered at all, and no such form is in the system.

**What a fix touches.** Only the owner's yearly check today.

**Fix**

1. Record on the employee: not covered, actual hours, or 160 a month.
2. Use it on the pay run and on the L&I quarterly report.

**Tests that must fail before the fix**

- A covered salaried person on 160 a month reports 480 hours for a full quarter.
- A person not covered reports none and pays no premium.

**Owner does.** Tell me whether you, as an officer, are covered by L&I, and if so which of the two methods your account uses.

---

### 🟠 GW-132: The Washington quarterly return refuses any quarter with a part hour in it

**Status:** FIXED (PR #2046, 42544a6)

**Anchors**

- `src/lib/payroll/wa-quarterly-core.ts:601` · `buildWaQuarter`
- `src/lib/payroll/wa-quarterly-store.ts:234` · `loadWaQuarter`

**What happens.** The return stops with a refusal when anybody's hours for the quarter are not a whole number. Real time punches almost never add up to a whole number.

**Why it matters.** The first real quarter (due 4/30/2027) could not be built on that screen.

**Proof.** Read of `validateWaQuarterRequest` 12/25: it refuses when `Number.isInteger(s.hours)` is false. The hours come from punches kept to a hundredth of an hour. ESD's own file instructions say to round hours up to the next whole number, and the ESD upload file already does.

**Fix**

1. Report each person's ESD hours rounded up to the next whole hour, the same as the upload file.
2. Use the exact hours for the L&I premium until L&I's own rounding rule is confirmed on their form.
3. Built 12/25: ESD hours are worked plus paid sick (WAC 192-310-040); L&I hours are worked only. Each person's quarter is rounded up once.

**Tests that must fail before the fix**

- A person with 487.35 hours is reported to ESD as 488 and the return is built.

---

### 🟠 GW-133: Somebody who leaves in the middle of a pay period is left off that pay run

**Status:** FIXED (PR #2046, 42544a6)

**Anchors**

- `src/lib/payroll/timesheet-store.ts:380` · `computeTimesheetForPeriod`

**What happens.** The timesheet read active employees only. When a person is marked as left, their hours from earlier in the same period disappear from the timesheet and from the pay run, with no message.

**Why it matters.** RCW 49.48.010(2) (opened 12/25) requires the wages of a person who leaves to be paid at the end of the established pay period. Missing them is a wage claim.

**Proof.** Read of `computeTimesheetForPeriod` 12/25: the employee read had `active = true`. No live effect: this system has not paid anyone yet.

**Fix**

1. Include everyone who clocked in during the period, active or not. Read punches in pages so a busy period can never be cut short.

**Tests that must fail before the fix**

- A person who left on day 3 is on the timesheet with 3 days of hours; a person who left before the period is not.

---

### 🟠 GW-137: A W-4 that could not be read stopped the headline but not the Post button

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`

**What happens.** When somebody's W-4 record failed to load, the page warned, but the check was still worked out and could be posted.

**Why it matters.** The employer owes the federal tax it should have withheld. 26 CFR 31.3402(f)(2)-1 sets what to use when there is no valid W-4; a failed read is not that case.

**Proof.** Read of `loadPayRun` 12/25: the unreadable list fed the summary only. Live: every active employee has a W-4 on file.

**Fix**

1. An unreadable W-4 is a stop on that person's check, by name.

**Tests that must fail before the fix**

- `gw136-pay-run-checks.test.ts` holds the wiring.

---

### 🟠 GW-140: Hours are paid at today's rate, not the rate on the day worked

**Status:** FIXED (PR #2060); live since 12/25

**Anchors**

- `src/lib/payroll/pay-run-store.ts:217` · `loadPayRun`
- `src/lib/payroll/timesheet-core.ts:453` · `computePeriodHours`
- `src/lib/payroll/timesheet-store.ts:380` · `computeTimesheetForPeriod`
- `src/lib/payroll/pay-rate-core.ts:43` · `rateOnDay`
- `src/lib/payroll/pay-rate-store.ts:70` · `saveRaise`

**What happens.** There is one current rate per person. A raise in the middle of a period pays every day at the new rate. The pay record keeps the hire date as its start date, and an old rate gets no end date, so the day of a raise cannot be found later. Replacing a rate or a W-4 is two writes; if the second fails, the person has none.

**Why it matters.** WAC 296-126-050(2)(a) requires the rates of pay to be kept three years. With two rates in one week, overtime uses their weighted average (29 CFR 778.115). An old pay statement worked out again shows the new rate.

**Proof.** Read of the pay save and the timesheet 12/25. Live 12/26: 10 pay records, all current, no history yet, so nobody was paid wrong.

**Fix**

1. Payroll setup has a Raises section: a new rate and its first day. The old rate ends the day before and is kept (0398).
2. Each hour is paid at the rate of its day. A shift over midnight is cut at midnight. Overtime in a week with two rates uses the weighted average.
3. The minimum wage check and sick pay use the rate of that day. The pay statement prints each rate.
4. A raise cannot start inside a payday already in the books. Approved hours it touches need approval again.
5. The setup form saves the W-4 and pay record in one database step, and cannot change a rate that is on file.
6. Pay statements are still worked out again from the punches. They stay the same because paid days cannot change, and a difference is called out on the page.

**Tests that must fail before the fix**

- `gw140-dated-rates.test.ts`: December at $17.13 and January at $17.73, 44 hours at two rates, a New Year's Eve shift, the statement, and the refusals.
- `dated-pay-rates-0398-pg-check.sql`: the save itself on a real database.

**Owner does.** Before the 1/8 payroll, open Payroll setup, Raises, and give the four people at least $17.73 starting 2027-01-01.

---

### 🟠 GW-141: A W-4 claiming exemption never ran out

**Status:** FIXED (PR #2058)

**Anchors**

- `src/lib/payroll/pay-run-core.ts:130` · `chooseW4`
- `src/lib/payroll/pay-run-core.ts:176` · `exemptW4LastDay`

**What happens.** An exempt W-4 was used for good. Nothing asked for a new one each year.

**Why it matters.** IRS Publication 15 section 9: an exempt W-4 lasts one year. Without a new one by February 15 the employer must withhold as single with no other entries, and owes the tax if it does not.

**Proof.** Read of `chooseW4` 12/25. Live: 0 exempt W-4s, so nobody is affected today.

**Fix**

1. After February 15 of the next year the pay run stops using it, withholds as single, and says so on the line. From January 1 the line asks for a new one.

**Tests that must fail before the fix**

- `w4-read-back.test.ts`: a 2026 exempt W-4 still works on 2/15/2027 and is single on 2/19/2027.

**Owner does.** If anyone gives you a W-4 marked exempt, ask for a new one every January.

---

### 🟠 GW-142: A holiday payday or a final check was refused by the bank file, with no way past it

**Status:** FIXED (PR #2058)

**Anchors**

- `src/lib/payroll/payroll-guardrails-core.ts:37` · `CADENCE_DAYS`
- `src/lib/payroll/payroll-guardrails-core.ts:157` · `evaluatePayrollGuardrails`
- `src/lib/payroll/payroll-store.ts:652` · `generatePayrollNacha`

**What happens.** The bank file needed 14 full days between paydays, for the run and for each person, and nobody could override it. Paying a day early because of a bank holiday made 13. A final check a few days after a payday was refused too. It also demanded an uploaded Sage register even for a payroll this system worked out itself.

**Why it matters.** RCW 49.48.010 requires final pay by the end of the pay period. A late payroll is a wage complaint. The rule was the owner's own fraud control, so it should be loosened with care, not removed.

**Proof.** Read 12/25: `gap < CADENCE_DAYS` is a block with `overridable: false`. 1/8/2027 is 15 days after 12/24/2026, so the first payday is not affected.

**Fix**

1. Two paydays that are both on the pay calendar may be as close as 10 days, so a holiday move passes. The same period twice, or an off-calendar payment, is still refused.
2. The owner can release a final or corrected check for up to 3 people by typing a reason. The reason is kept with the bank file.
3. A posted payroll this system calculated is its own source document. No Sage register is needed.

**Tests that must fail before the fix**

- `gw142-holiday-and-final-check.test.ts`: a Friday payday moved to Thursday passes; the same period twice is refused; an extra check needs a reason and 3 people or fewer.

**Owner does.** If somebody leaves, type the reason on the payroll page when it asks, then make the bank file.

---

### 🟠 GW-144: The bank file screen could change what a calculated paycheck comes to

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/pay-run-persist-core.ts:252` · `achEditRefusal`
- `src/lib/payroll/payroll-store.ts:446` · `savePayrollLines`

**What happens.** On a payroll the system worked out, the bank file screen refused changes to gross, taxes and deductions but let the net be typed over.

**Why it matters.** The bank would pay one amount while the books and the pay statement show another. It is also the easiest way for a dishonest person to raise one deposit.

**Proof.** Read of `achEditRefusal` 12/25: net was not compared.

**Fix**

1. The net is refused too, unless it puts a wrong net back to gross less taxes and deductions. Bank details can still be changed there.

**Tests that must fail before the fix**

- `gw144-gw145-net-and-wa-cares.test.ts`

---

### 🟠 GW-145: The Washington quarterly return charged WA Cares on people the state has exempted

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/wa-quarterly-core.ts:601` · `buildWaQuarter`
- `src/lib/payroll/wa-quarterly-store.ts:234` · `loadWaQuarter`

**What happens.** GW-100 fixed the paycheck and the upload file. The quarterly total still used everybody's wages.

**Why it matters.** The return would be higher than what was withheld, and the company would pay the difference. ESD's Employer Toolkit v26.1 (December 2026) page 19 leaves exempt employees out.

**Proof.** Read of the return 12/25: 0.58% of all gross wages. Live: 0 employees marked exempt, so no figure changes today.

**Fix**

1. Use the WA Cares wages saved on each pay line, which are zero for an exempt person.

**Tests that must fail before the fix**

- `gw144-gw145-net-and-wa-cares.test.ts`: two people with $10,000.00 each, one exempt, owe $58.00 and not $116.00.

---

### 🟠 GW-146: The Paid Leave upload stopped reporting wages above the Social Security limit

**Status:** FIXED (PR #2057)

**Anchors**

- `src/lib/payroll/esd-upload-store.ts:184` · `buildEsdUpload`
- `src/lib/payroll/esd-paid-leave-csv-core.ts`

**What happens.** The GrossWages column carried the capped Paid Leave wages. Once somebody passed $192,300 the rest of their pay was left out.

**Why it matters.** ESD's Toolkit v26.1 page 19: over the cap you 'must stop withholding premiums' but 'continue to report their wages'. WA Cares has no cap, so its premium would have been too low.

**Proof.** Read of the upload 12/25, against the ESD CSV specification v8 ('Employee's total gross wages paid to them this quarter') and the Toolkit. Only somebody paid over $192,300 a year is affected, which today could only be the owner's yearly pay.

**Fix**

1. Send all gross wages. ESD applies the cap itself.

**Tests that must fail before the fix**

- `gw144-gw145-net-and-wa-cares.test.ts` keeps the capped figure out of the file.

---

### 🟠 GW-150: An owner's health premium had no screen, so it could not reach his W-2

**Status:** FIXED (PR #2059)

**Anchors**

- `src/lib/payroll/form-w2-store.ts:601` · `loadW2s`
- `src/lib/payroll/w2-identity-core.ts:65` · `checkPremium`
- `src/lib/payroll/form-w2-core.ts`

**What happens.** The W-2 reads an owner's company-paid health premium, but nothing could enter it or say which employee is an owner. An owner with a premium and no payday that year got no W-2. The HSA note said company HSA money is never taxable, which is wrong for an owner of more than 2%.

**Why it matters.** A premium the company pays for an owner of more than 2% is pay in box 1, not in boxes 3 and 5. He can deduct it on his own return only if the company paid it and it is on the W-2 (IRS Notice 2008-1). Company HSA money for him is also part of his pay (IRS Notice 2005-8).

**Proof.** Live 12/26: 0 premiums on file, 0 employees marked as an owner.

**Fix**

1. A card on Payroll setup marks the owner and saves the yearly premium, with where the figure came from. It refuses a premium he paid himself.
2. A W-2 is made for an owner with a premium even without a payday.

**Tests that must fail before the fix**

- `gw149-w2-names.test.ts`: whole cents, one row a year, only for owners of more than 2%, and a W-2 with no payday.

**Owner does.** Say who pays the premium and the HSA: the company, or you. If the company pays into your HSA, ask the CPA before the owner's payday, because this system does not add it to pay yet. The premium is also subject to income tax withholding, and the pay run does not withhold on it.

---

### 🟠 GW-151: The W-2 does not show overtime premium or cash tips in box 12

**Status:** PARTLY FIXED (with GW-154): codes TT and TP done; box 14b open

**Anchors**

- `src/lib/payroll/form-w2-core.ts:147` · `BOX_12_CODE_SPECS`
- `src/lib/payroll/form-w2-store.ts:601` · `loadW2s`

**What happens.** From 2026 the W-2 has two new box 12 codes: TT for the extra half of time-and-a-half, and TP for cash tips. Tips also need a job code in box 14b, and the old box 14 is now 14a. This system leaves box 12 empty and has no such codes.

**Why it matters.** Employees use these figures to deduct overtime and tips on their own return (2026 IRS instructions for W-2 and W-3, codes TP and TT, box 14b).

**Proof.** Read of the W-2 code and the 2026 IRS instructions 12/26.

**Fix**

1. Done 12/25: each pay run saves the overtime premium and any cash tips it taxed.
2. Done 12/25: the W-2 shows TT for the overtime premium, and TP for tips taxed on the paycheck. Neither goes on the W-3.
3. Still open: box 14b, the job code for tips. It matters only once tips are taxed. Cannabis tips do not count for the tip deduction today, so the code would be 000 (91 FR 19026, opened 12/25).

**Tests that must fail before the fix**

- 10 overtime hours at $20 an hour show $100.00 under TT, not $300.00.
- A tip amount without a job code is refused.

**Owner does.** The 2026 W-2s come from Sage. Before you file them in January, check that box 12 shows code TT for anybody who had overtime, and TP for tips.

---

### 🟠 GW-152: The yearly unemployment return (Form 940) can never be finished on screen

**Status:** FIXED: the books fill in the form; the credit reduction and any other deposit are typed once a year (0408). State tax never paid now goes through the worksheet too.

**Anchors**

- `src/lib/payroll/form-940-store.ts:138` · `loadForm940`
- `src/app/admin/books/form-940/page.tsx`

**What happens.** Form 940 stops until it has the state unemployment tax paid on time and late, the state taxable wages, the state rate, the credit reduction rate, the weeks with an employee, and whether each person is covered by the state. The page asks for them, but no screen saves them. The page only passes in the deposits and the quarters.

**Why it matters.** The first return from this system is for 2027, due 1/31/2028. Without the state facts the 5.4% credit cannot be worked out, and the form stays unfinished.

**Proof.** Read of the page, the loader and the form rules 12/26. The form rules themselves match the IRS worksheet.

**Fix**

1. Fill in what the books already know: the state rate, state taxable wages, state payments by date, and weeks with pay.
2. Give the few remaining facts a place to be typed and saved for the year: credit reduction, last year's figures, and who is not covered.

**Tests that must fail before the fix**

- A full year paid on time finishes with line 12 equal to line 8.
- A missing fact still stops the form and names it.

---

### 🟠 GW-153: Schedule B (Form 941) refused to print in many ordinary quarters over a cent or two

**Status:** FIXED (PR #2063)

**Anchors**

- `src/lib/payroll/form-941-schedule-b-core.ts:98` · `scheduleBLiability`
- `src/app/admin/books/form-941/sheet/page.tsx`

**What happens.** Line 7 of the 941 rounds each person's taxes on their own. Schedule B rounded once for the whole store. The two could differ by a cent or two, and the schedule then refused to print and called it a real disagreement.

**Why it matters.** The daily tax sheet must match line 12 exactly. Without it, a semiweekly depositor's return is not complete.

**Proof.** 200 made-up quarters of ten people and six paydays went through the real tax engine and the real 941. Schedule B refused 84 of them. After the fix it printed all 200, each equal to line 12.

**Fix**

1. The store's share of the tax is now what line 12 leaves after the money withheld.
2. That is allowed only up to one cent per person plus one. A bigger gap still refuses.

**Tests that must fail before the fix**

- 200 ordinary quarters all match line 12 to the cent.
- With nine people, a gap of 10 cents prints and 11 cents refuses.

---

### 🟠 GW-154: Cash tips are tracked but never taxed on the paycheck, and staff have no monthly tip report to sign

**Status:** FIXED, OFF BY OWNER'S CHOICE: the switch is built and starts off

**Anchors**

- `src/lib/payroll/tip-switch-core.ts:88` · `tipsForRun`
- `src/lib/payroll/tip-switch-store.ts`
- `src/app/admin/books/pay-run/TipSwitchCard.tsx`
- `src/app/admin/staffing/tips/statement/page.tsx`

**What happens.** The drawer count records every tip. None of it reached payroll, the 941, the W-2 or the state reports. Staff signed a paper saying they report tips on their own 1040.

**Why it matters.** Federal law has staff report tips of $20 or more a month to the store in writing by the 10th of the next month (26 USC 6053(a)). The store then withholds tax and pays its own 7.65% (26 USC 3102(c), 3111). A signed paper does not change that. The IRS can bill the store its 7.65% later (26 USC 3121(q)), and can charge staff half of the unpaid tax as a penalty (26 USC 6652(b)).

**Proof.** Read of the pay run, the forms and the law text 12/25.

**Fix**

1. Done: a switch on the Pay Run screen, with a start payday, a reason and a history. It starts off, and nothing changes while it is off.
2. Done: when on, tips add to income tax, Social Security, Medicare and both unemployment taxes. They stay out of Paid Leave, WA Cares, gross pay and take-home pay.
3. Done: when on, a pay run with a missing tip count stops. It never uses zero.
4. Done: a monthly tip report on the Tip Tracker for each person to check and sign.

**Tests that must fail before the fix**

- $100 of tips takes $7.65 of Social Security and Medicare and leaves Paid Leave alone.
- The 941 moves tips from line 5a to 5b and line 12 stays the same.

**Owner does.** Keeping it off is your choice. Talk it over with your CPA. Handing out the monthly tip report for signing costs nothing and is the first thing the law asks for.

---

### 🟠 GW-155: Staff agreed to work through lunch, but nothing recorded who agreed

**Status:** FIXED: the switch is built and starts off

**Anchors**

- `src/lib/staffing/lunch-choice-core.ts:39` · `worksThroughLunch`
- `src/lib/staffing/lunch-choice-store.ts`
- `src/app/admin/staffing/lunch/page.tsx`
- `supabase/migrations/0401_lunch_choices.sql`

**What happens.** The owner says all employees agreed to work through lunch. The agreement was only spoken, so every long shift showed as a missed lunch.

**Why it matters.** Washington allows it when the employee and the employer both agree, and the employee can end it at any time. L&I recommends a written request (WAC 296-126-092; L&I policy ES.C.6.1 question 8). Without a record the store has to prove it from memory. The paid 10-minute rest breaks can never be given up (question 9).

**Proof.** Both texts opened 12/25. Live 11/1 to 12/24: 207 of 257 shifts were over five hours and about 12 had a break punch.

**Fix**

1. Done: a store switch and one choice per person, each with a first day, a note and a history. Both must be on. No choice can be made for past days.
2. Done: only the owner can turn a lunch off. A manager can turn one back on, because that is the employee's right.
3. Done: a request form for each person to print and sign.
4. Done: the no-lunch warnings leave out people who asked, on all six screens. A lunch under 30 minutes and an open break still show. Pay is not touched.

**Tests that must fail before the fix**

- A 7-hour shift is flagged until the store and the person both agree.
- Nothing that works out hours or pay reads the choices.

**Owner does.** Print the forms, have each person sign, then turn on the store switch and each person.

---

### 🟡 GW-117: The Social Security wage limit defaults to 2026 when the year is not passed

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/ytd-core.ts`

**What happens.** The year-to-date helper has `wageBaseCents = OASDI_WAGE_BASE_2026_CENTS` as its default argument.

**Why it matters.** A forgotten argument in January gives last year's limit with no error.

**Proof.** Read in code. Pay-run callers do pass the pay-date year today.

**Fix**

1. Make the year a required argument.

**Tests that must fail before the fix**

- The project does not compile when the year is missing.

---

### 🟡 GW-147: Form 941 has no line for the extra Medicare tax on pay over $200,000

**Status:** OPEN

**Anchors**

- `src/lib/payroll/form-941-core.ts:286` · `fractionsOfCents`
- `src/lib/payroll/form-941-store.ts`

**What happens.** The pay run withholds the extra 0.9% correctly. The 941 has no line 5d, so the amount looks like a rounding error too large to accept, and the return refuses.

**Why it matters.** It refuses rather than files a wrong figure, so it is safe, but the return cannot be finished in that quarter.

**Proof.** Read 12/25: line 5e is 5a plus 5c only, while the withheld total includes the extra tax. Matters only if one person is paid more than $200,000 in a year.

**Fix**

1. Add line 5d: Medicare wages above $200,000 in the calendar year times 0.9%, and include it in 5e and in the line 7 comparison.

**Tests that must fail before the fix**

- Pay of $250,000 in one check gives line 5d $450.00 and line 7 within rounding.

**Owner does.** Tell me if your yearly pay will be over $200,000.

---

### 🟡 GW-148: Some payroll screens hid a read that failed, or left out people who left

**Status:** FIXED (PR #2058)

**Anchors**

- `src/lib/payroll/timesheet-store.ts:615` · `loadTimesheetProgress`
- `src/lib/payroll/time-card-store.ts`
- `src/app/admin/staffing/actions.ts`

**What happens.** The timesheet progress panel hid a failed calculation. A failed read of a break reason was ignored. The time card page read active employees only and did not read in pages. The time clock treated a failed check for an open shift as no open shift, so it could have opened a second one. The bank file list treated a failed read as no file.

**Why it matters.** A blank looks like 'nothing to do'. The pay run itself is not affected: it includes people who left (GW-133) and stops on a failed read.

**Proof.** Read 12/25.

**Fix**

1. Each screen now says in words what it could not read. The clock refuses to punch until it can check for an open shift.
2. Time cards include people who left but worked in the period, and read in pages.
3. The search for a live bank file, and the list of payrolls, stop on a failed read.

**Tests that must fail before the fix**

- `gw148-failed-reads-say-so.test.ts`: a failed read never opens a second shift or looks like an empty list; somebody who left mid-period has a time card.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **UNVERIFIED: any real paycheck.** There are none. Compare the first January runs with Sage, line by line.
- **Garnishment limits, partly checked.** One order at a time matches RCW 6.27.150 and 15 USC 1673. Several orders together follow it too since GW-129 was fixed. **UNVERIFIED:** the Washington rules for several creditor writs and for child support. Nobody has a wage order on file (0 live).
- **UNVERIFIED: Forms 941, 940, W-2, W-3 and the state quarterlies with real figures.** They need pay runs. The 940 rules match the IRS worksheet, but its state facts cannot be typed (GW-152).
- **UNVERIFIED: whether officers are covered** by state unemployment (GW-101). Only ESD can say.
- **UNVERIFIED: pay runs voided after payment, pay in a new quarter for old work, and reaching a wage limit mid-run.** Write these as tests with the FUTA fix.
- **Files still to read line by line:** Schedule B, W-2 and W-3, the cost-of-goods split, new-hire report, tips, final pay, and the printed pay statement.
- The `owner_officer` pay role was seen in live data but its cost-of-goods treatment was not traced.

## 7. What SHOULD never happen

- Anyone is paid $0.00 without a stop.
- An employee loses sick leave he earned by law.
- A pay run posts with an undocumented cost-of-goods split.
- A rate is used for a pay date it does not cover.
- A payroll fix edits a posted run instead of reversing it.
- A payroll posts for hours nobody approved, or hours change after they were paid.
- A wage is below the minimum on any day worked.
- A return counts a payroll that is not in the books.
- The bank pays a different net from the one in the books.
- Any person's name, pay or tax number is written into this repository.
