# Audit chapter 21: Payroll, employees and payroll taxes

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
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
| 2027 minimum wage | 4 of 8 hourly rates are below $17.73 | `s7_pay` | **Finding** GW-104 |

## 4. What is right (do not break it)

- Withholding math matches the IRS tables to the cent. Do not refactor it without re-running the comparison.
- The refusal behind GW-082 is **right**. Keep the refusal and add the screen.
- Year-to-date totals are read **before the pay date**, so a late run does not count itself.
- Pay periods for 2026 were loaded and every dated period passed the date check (`s7_per`).
- Rates are chosen by pay date, which is the correct federal rule: wages are taxed when paid.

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

- `src/lib/payroll/timesheet-core.ts:169` · `SALARY_WITH_PUNCHES`
- `src/lib/payroll/timesheet-core.ts:438` · `computePeriodHours`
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
- `src/lib/accounting/payroll-posting-core.ts:234` · `PayrollPostingRefusal`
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

- `src/lib/payroll/pay-run-core.ts:602` · `employeeClaimsWaCaresExemption`
- `src/lib/payroll/pay-run-core.ts:601` · `waCaresExemptionApprovalDocumentId`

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

**Status:** OPEN

**Anchors**

- `src/lib/payroll/payroll-withholding-core.ts:1343` · `computeFutaForPeriod`
- `src/lib/payroll/pay-run-core.ts`

**What happens.** RCW 50.04.165 says officer services are not covered employment unless the company elects to cover all officers under RCW 50.24.160. The app always charges SUTA.

**Why it matters.** The company could pay and report state unemployment tax for officers who are not covered, or owe a written notice it never gave.

**Proof.** Both statutes opened 12/25. If the employer does not elect coverage it must tell the officers in writing.

**Fix**

1. Add an officer flag and an 'elected coverage' setting with a document.
2. If not elected: no SUTA for officers. FUTA still applies, and the credit rules for uncovered wages need checking first (UNVERIFIED).

**Tests that must fail before the fix**

- Officer without election: SUTA $0.00.

**Owner does.** Ask ESD whether the company elected officer coverage.

---

### 🟠 GW-102: Holiday pay, bonuses, tips, tab deductions and other voluntary deductions cannot go on a paycheck

**Status:** PARTLY FIXED (PR #2053, merged in #2054): tabs, bonuses and holiday pay done; tips and other deductions open

**Anchors**

- `src/lib/payroll/pay-run-core.ts:191` · `PayRunEmployeeInput`
- `src/lib/payroll/pay-run-store.ts`

**What happens.** Gross pay is worked hours times rate. There is no input for other earnings or deductions, and tips are not included in FICA or W-2 wages.

**Why it matters.** A December bonus or a tab paid by payroll would have to be handled outside the system, so it would be missing from W-2s.

**Proof.** Read of the pay-run inputs. Sage and QuickBooks both support these.

**Fix**

1. Add typed earning and deduction lines (taxable or not, in overtime or not).
2. Washington limits what may be deducted from wages. Keep a written authorization, signed BEFORE the deduction, for a lawful purpose and for the employee's benefit (WAC 296-126-028, opened 12/25; its example is goods bought from the employer).
3. Done 12/25: staff tabs older than the set number of days come out of the paycheck by themselves, only with the written permission saved at the register, whole tabs only, never more than the check.
4. Done 12/25: the owner adds a gift bonus, an earned bonus or holiday pay on the Pay Run (0397). Each joins gross once, so taxes, the books, the W-2, the pay statement and the state hours all see it. An earned bonus adds the extra overtime half (29 CFR 778.209(b), 778.110(b)).
5. Still open: tips on the paycheck (staff must report them each month, IRS Pub. 15 section 6), other voluntary deductions such as health insurance, and an earned bonus for longer than one pay period.

**Tests that must fail before the fix**

- A $100 bonus is taxed and appears in W-2 box 1, 3 and 5.

---

### 🟠 GW-103: The W-2 Social Security check only works for 2026

**Status:** FIXED (PR #2045)

**Anchors**

- `src/lib/payroll/form-w2-core.ts:822` · `box4CeilingCentsFor`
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

**Status:** OPEN

**Anchors**

- `src/lib/payroll/pay-run-store.ts`
- `src/lib/payroll/rate-notice-core.ts`

**What happens.** Bank details, W-2 names, and the 2027 L&I, ESD and paid family leave rate notices are not entered.

**Why it matters.** Pay date is 1/8/2027.

**Proof.** Live 12/24: 9 active employees, 9 missing bank details, 9 missing the W-2 legal name, 0 rate notices, 0 pay runs. Four of the eight hourly rates are below the 2027 minimum wage of $17.73.

**Fix**

1. No fix to the engine: it refuses correctly. Show one 'ready for payday' checklist with these items and links.

**Owner does.** Before 1/8: enter bank details and legal names, upload the 2027 rate letters, raise four wages to at least $17.73 from 1/1.

---

### 🟠 GW-105: Long shifts show almost no meal breaks, and some punches are clearly wrong

**Status:** OPEN

**Anchors**

- `src/lib/payroll/timesheet-core.ts:438` · `computePeriodHours`

**What happens.** Employees rarely clock a meal break. Some shifts were never clocked out and run for more than 15 hours.

**Why it matters.** WAC 296-126-092 requires a 30-minute meal period on shifts over five hours. Without a record, the employer has to prove it was given, and missed meals must be paid.

**Proof.** Live 11/1 to 12/24: 257 shifts, 207 longer than five hours, about 12 with a break punch. Longest punches: 32.25 h (11/7), two of 15.25 h (11/1), breaks of 16.3 h and 16.5 h. Manager edits: 31.

**Fix**

1. Warn the employee and manager at 4.5 hours.
2. Ask at clock-out: 'Did you get your 30-minute meal?' and store the answer.
3. Refuse to finalize a pay run with an open or over-14-hour punch until a manager explains it.

**Tests that must fail before the fix**

- A 6-hour shift with no break cannot be clocked out without an answer.

**Owner does.** Fix the four long punches. Remind staff to clock meals.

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

- `src/lib/payroll/pay-run-store.ts:210` · `loadPayRun`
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

- `src/lib/payroll/wa-quarterly-core.ts:578` · `buildWaQuarter`
- `src/lib/payroll/wa-quarterly-store.ts:230` · `loadWaQuarter`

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

- `src/lib/payroll/timesheet-store.ts:373` · `computeTimesheetForPeriod`

**What happens.** The timesheet read active employees only. When a person is marked as left, their hours from earlier in the same period disappear from the timesheet and from the pay run, with no message.

**Why it matters.** RCW 49.48.010(2) (opened 12/25) requires the wages of a person who leaves to be paid at the end of the established pay period. Missing them is a wage claim.

**Proof.** Read of `computeTimesheetForPeriod` 12/25: the employee read had `active = true`. No live effect: this system has not paid anyone yet.

**Fix**

1. Include everyone who clocked in during the period, active or not. Read punches in pages so a busy period can never be cut short.

**Tests that must fail before the fix**

- A person who left on day 3 is on the timesheet with 3 days of hours; a person who left before the period is not.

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

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **UNVERIFIED: any real paycheck.** There are none. Compare the first January runs with Sage, line by line.
- **Garnishment limits, partly checked.** One order at a time matches RCW 6.27.150 and 15 USC 1673. Several orders together do not (GW-129). **UNVERIFIED:** the Washington rules for several creditor writs and for child support. Nobody has a wage order on file (0 live).
- **UNVERIFIED: Forms 941, 940, W-2, W-3 and the state quarterlies line by line.** They need pay runs. FUTA (GW-070) already makes the 940 wrong.
- **UNVERIFIED: whether officers are covered** by state unemployment (GW-101). Only ESD can say.
- **UNVERIFIED: pay runs voided after payment, pay in a new quarter for old work, and reaching a wage limit mid-run.** Write these as tests with the FUTA fix.
- The `owner_officer` pay role was seen in live data but its cost-of-goods treatment was not traced.

## 7. What SHOULD never happen

- Anyone is paid $0.00 without a stop.
- An employee loses sick leave he earned by law.
- A pay run posts with an undocumented cost-of-goods split.
- A rate is used for a pay date it does not cover.
- A payroll fix edits a posted run instead of reversing it.
- Any person's name, pay or tax number is written into this repository.
