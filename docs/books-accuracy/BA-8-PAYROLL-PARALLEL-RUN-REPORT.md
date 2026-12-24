# BA-8 — Running payroll in Greenway and Sage 50 side by side (Q1 2027), and how we earn the right to switch Sage off

Prepared 24 December 2026 for Michael Blyman, Greenway Marijuana. Every number in this report was read from the live database, from code on `main` at commit `ba810e4`, or from a published government source named in the text. Where something is not known, the report says so rather than estimating.

## 1. What you asked for, in your words

You wrote: "I only want to keep Sage and our system in sync with regard to payroll, end to end, calculating fit, ss, med, etc and the related reports and forms, 941, weekly tax payments, wa saw, l&I, etc. … I want to start running payroll through our system Jan 1, and I will run payroll in Sage at the same time … 3 months, if we are accurate, then we cut Sage out … don't worry about details that don't match between the systems like categories and types … Worry and focus heavy and hard on making sure our books match Sage so we can compare taxes and forms and reports and such."

This report is the answer to that request and nothing wider. It covers each tax on each paycheck, then each federal deposit, then each quarterly return (federal 941, ESD's quarterly report through EAMS/SAW, Paid Leave and WA Cares, and the L&I quarterly), then the annual forms (940, W-2/W-3). It does not cover account names, categories, item types or anything else that can legitimately differ between the two systems without changing a single tax dollar.

## 2. The short version

The paycheck engine is ready for 1 January. Every 2027 rate that applies to everyone is now loaded and tied to a source. That covers the federal withholding tables, the Social Security wage base, the WA unemployment wage base, the Paid Leave premium and split, WA Cares and the minimum wages. The engine also picks the year from the pay date, so a 2027 paycheck can never quietly use 2026 tables. That work is merged as BA-8a (PR #2032) and BA-8b (PR #2033), and CI is green on both.

Two kinds of gap remain. The first is three numbers only your own notices can supply: your 2027 ESD unemployment rate (UI, plus the 0.03% EAF surcharge), and your 2027 L&I risk-class 6403 hourly rates. Until those arrive, the pay run will refuse rather than guess. That refusal is the system working correctly.

The second gap is structural and is the most important finding in this report. **Our pay run computes every tax correctly but does not yet save the per-check tax detail anywhere the quarterly and annual forms read from.** It does not update year-to-date totals either. Section 6 explains exactly what that breaks, and when it starts to matter: about the third paycheck of January for federal unemployment (FUTA). It also gives the build plan. Until that is built, the per-check Sage comparison works fully, while the 941, WA quarterly, 940 and W-2 comparisons have nothing to compare.

## 3. How the parallel run works, one pay date at a time

Your 2027 pay calendar is already in the system: 26 biweekly pay dates, the first on Friday 8 January 2027 (covering 21 December 2026 to 3 January 2027). Q1 contains six pay dates: 8 and 22 January, 5 and 19 February, and 5 and 19 March. The next one, 2 April, belongs to Q2 because a paycheck's tax quarter is decided by the date it is paid, not by the days it covers.

On each pay date the routine is the same, and it takes about ten minutes once it is familiar.

First, run payroll in Sage exactly as you do today, and print or save Sage's Payroll Register for that check date. Then open **Payroll Center → Compare with Sage** in our system and pick the same pay period. Our side of that screen is not a separate estimate. It is produced by the same engine that will cut checks after cut-over: the screen loads the pay period's approved time cards, each employee's W-4, the rates in force on the pay date, and each employee's year-to-date totals. It then runs the identical calculation. Type or paste Sage's numbers per employee, and the screen puts them side by side with the difference and a verdict in every cell.

The tolerances are fixed in code and shown on the screen, so a verdict is never a matter of opinion:

| Item | Tolerance | Why |
| --- | --- | --- |
| Hours, regular and overtime | Must match exactly | Same punches, same 40-hour workweek |
| Gross pay | One cent | Rounding only |
| Social Security, Medicare, Paid Leave, WA Cares, L&I, and every employer tax line | Two cents | Flat-rate taxes, so rounding only |
| Federal income tax | Five dollars | Sage may use the wage-bracket tables while we use the percentage method; both are lawful under Pub. 15-T and they differ by small amounts |
| Net pay | Six dollars | Carries the federal difference through |

Any red cell on gross, hours, Social Security, Medicare, Paid Leave, WA Cares or L&I is a real disagreement, and it must be explained before the next pay date. The usual causes, in the order they are found in practice, are these:

- a time-card edit made in one system and not the other;
- a W-4 change entered in one system only;
- a rate typed into Sage that differs from the notice;
- a pre-tax deduction set up differently.

A federal-tax difference inside five dollars is expected. A federal difference outside five dollars almost always means the two systems hold different W-4 data for that person (filing status, the Step 2 box, or the Step 3/4 amounts). Fix it by making both match the signed form.

## 4. Each tax, how we compute it, and what Sage must be set to

This section is the checklist for making Sage and Greenway use the same inputs. If both systems use the same inputs, every flat-rate tax must agree to the cent, and federal must agree within the bracket-versus-percentage difference.

**Federal income tax.** We use IRS Publication 15-T (2027), Worksheet 1A with the 2027 Percentage Method Tables for automated payroll. The 2027 edition is mirrored in the repository, and its tables were checked mechanically for continuity and for the Step 2 halving identity. In 2027 every bracket threshold moved up for inflation while the rates did not change. The line 1g standard amounts stayed at $12,900 (married filing jointly) and $8,600 (otherwise). A worked check shows the size of the change: a $2,000 biweekly single filer has $153.54 withheld under the 2027 tables against $156.15 under 2026's. **Sage must have its 2027 payroll tax update installed before the 8 January run.** Sage's own year-end checklist puts installing the latest payroll tax update first for exactly this reason. If Sage still has 2026 tables, it will withhold about $2.61 more per such check, and the comparison will show that difference on every line.

**Social Security (OASDI).** 6.2% for the employee and 6.2% for the employer, up to the 2027 wage base of **$192,300** (SSA). No current employee approaches the base. It is still loaded and tested, because a ceiling that is wrong is invisible until somebody's year crosses it.

**Medicare.** 1.45% each, with no wage base. The 0.9% additional Medicare applies above $200,000 of an employee's year-to-date wages. Nobody approaches it, but the engine handles it.

**FUTA (federal unemployment).** Employer only. 6.0% less the state credit, which nets to 0.6% for a Washington employer with no credit reduction, on the first **$7,000** of each employee's wages per year. This is the tax most sensitive to year-to-date totals: at 80 hours a check, an employee at $31.00 an hour crosses $7,000 on the third check of the year (5 February), the $55,000 salaried employee on the fourth (19 February), and an employee at the $17.73 minimum on the fifth (5 March). Sage tracks this automatically. **Ours needs the year-to-date save described in section 6**, or it will keep charging FUTA after the base has been reached.

**WA unemployment (SUTA), reported through ESD's EAMS/SAW.** Employer only. Your 2027 rate is on the rate notice ESD mails in December. It has two parts: the experience-rated UI rate, and the 0.03% Employment Administration Fund. Your 2026 rates (0.37% UI plus 0.03% EAF) reproduce your filed Q2 2026 return exactly: UI $255.02 and EAF $20.68. The 2027 taxable wage base is **$82,000** (ESD, announced 10 June 2026). **Action:** send the 2027 notice so the two rate rows can be added; until then the pay run names this as the missing rate and refuses. In Sage, check that the SUI rate matches the notice and that the wage base reads $82,000. An earlier review found a stale 0.64% in Sage's setup, which would make every SUTA line disagree.

**Paid Family and Medical Leave.** The 2027 total premium is **1.2%** of wages, split **70.7%** employee and **29.3%** employer (ESD, announced 16 October 2026). That makes the employee withholding 0.8484% of wages. Greenway has fewer than 50 employees, so the employer share is waived under RCW 50A.10.030(5)(a) and is zero. PFML shares the Social Security wage base as its ceiling. In Sage, set the PFML employee rate to the 2027 figure and the employer rate to zero.

**WA Cares (long-term care).** 0.58% of all wages, employee only, with no ceiling. This is unchanged for 2027.

**L&I (workers' compensation).** This is an hourly rate per hour worked, not a percentage. It is split between an employee share (withheld) and an employer share, for risk class 6403 with your experience factor. The 2026 figures are $0.16445 per hour employee and $0.39485 per hour employer. The 2027 figures come from your L&I rate notice, which arrives in December. **Action:** send it. The comparison depends on hours matching exactly, and they must.

**Minimum wage guard.** Washington's 2027 minimum is $17.73 an hour (L&I release 26-17). The pay run refuses any hourly rate below it. Your lowest 2026 hourly rate in the system ($17.13) will be refused on a 2027 pay date until it is raised. That is correct, and it is something to fix in both systems before 8 January.

## 5. Deposits: the "weekly tax payments"

Your 2026 Form 941 for Q2 reported $14,204.57 of total tax on line 12 and came with a populated Schedule B. Per IRS Publication 15, only semiweekly depositors file Schedule B, and four quarters at that level is about $56,800, above the $50,000 lookback threshold. Both facts point the same way: **Greenway is a semiweekly depositor.** The system's deposit-schedule module encodes both proofs and refuses to default to "monthly" when history is missing.

The semiweekly rule is: wages paid Wednesday, Thursday or Friday are deposited by the following Wednesday, and wages paid Saturday through Tuesday by the following Friday. Every Greenway payday is a Friday, so every deposit is due the following Wednesday. In Q1 those are 13 and 27 January, 10 and 24 February, and 10 and 24 March, plus 7 April for the 2 April payroll.

For each pay date, the amount Sage tells you to deposit is its Tax Liability report for that check date. Sage's help describes that report as showing "your payroll tax liabilities; this information can help you fill out employment tax forms and make federal tax deposits." Our equivalent is the sum, across that pay run, of four figures: federal income tax withheld, employee and employer Social Security, employee and employer Medicare, and additional Medicare. The two must agree to within the per-check federal tolerance multiplied by the number of employees. In practice they agree to a few dollars, and that difference is entirely federal-method rounding.

What the system does **not** yet have is a place to record the deposit you actually made through EFTPS. The 941 screen therefore reports deposits as unknown, and line 13 (total deposits) cannot be compared. This is finding F4 below. Until it exists, keep the EFTPS acknowledgement numbers in a simple list. They are needed for the 941 anyway, and they are the evidence that every deposit was on time. That evidence is also what earns the ten-day filing extension the 941 screen already explains.

## 6. The main gap: pay-run tax detail is not saved, so the forms have nothing to read

This is the finding that matters most for the three-month test, so it is described precisely.

The database already has the right tables. `payroll_run_lines` has a column for every figure a form needs: federal income tax, employee Social Security, Medicare and additional Medicare, employee Paid Leave, WA Cares and L&I, each employer tax, each taxable-wage base, and L&I hours. `payroll_ytd_accumulators` holds each employee's running year totals and has a database-enforced guard against the same run being added twice. The 941, 940, W-2/W-3 and WA quarterly screens are all written to read from these tables.

What is missing is the step that writes to them. Measured today, both `payroll_runs` and `payroll_run_lines` have zero rows, and `payroll_ytd_accumulators` has zero rows. The code paths explain why:

- The pay run screen computes every tax and posts the wage journal to the books. It does not create a `payroll_runs` row or write the per-employee tax lines.
- The year-to-date writer (`applyRunToYtd`, with its double-post protection) exists, is tested, and has no caller.
- The posting call sends the database an explicit empty run id, with the reason written at the call site. Nothing links a pay period to a payroll run. That is recorded as defect D-68.

The consequences for the parallel run, in the order they will be noticed:

1. **FUTA will start to disagree with Sage at about the third paycheck.** Year-to-date stays at zero, so our engine never sees that an employee has crossed the $7,000 FUTA base. Sage does. The comparison screen will show our FUTA still charging 0.6% while Sage's drops to zero, first for the highest-paid employees on 5 February and for everyone working full biweekly hours by 5 March. The same blindness would apply to the Social Security and SUTA wage bases, but no Greenway employee will reach those in Q1.
2. **The Q1 Form 941 screen will be empty in April**, because it sums `payroll_run_lines` by pay date. So will the WA quarterly (ESD, Paid Leave and WA Cares, and L&I) screen and the ESD upload file.
3. **The 940 and W-2/W-3 screens will be empty in January 2028**, for the same reason.

None of this affects the accuracy of a paycheck in the Q1 comparison except FUTA, which is employer-only and does not change anyone's net pay. It does mean that "the forms match Sage" cannot yet be demonstrated. Since that is half of what the three months are meant to prove, this must be built before the 941 comparison in April. To keep FUTA clean, it should be built before the 5 February pay date.

**The build, using only what already exists:**

1. When the owner posts a pay run, create the `payroll_runs` row for that pay date, or reuse it on a re-post.
2. Write one `payroll_run_lines` row per employee from the engine's own tax results: every tax column, every taxable-wage column, and L&I hours.
3. Add each line to that employee's year totals through the existing `applyRunToYtd`. Its guards already stop a retry or a double-click from doubling a year.
4. Pass the run id to the existing posting function. The database's existing "this run changed after it was posted" guard then starts working, which closes D-68.

Step 1 needs one decision: how a pay period and a run find each other. The clean answer is a nullable `pay_period_id` column on `payroll_runs`, which is a migration. Migrations are frozen at 0389 under the current rules, so this needs your go-ahead. The alternative is a unique label convention with no schema change, and it is weaker. **Recommendation: approve one small, additive migration** (one nullable column and one unique index) as the first January slice. Everything else in the build uses existing tables, existing functions and the existing screens.

## 7. Quarterly: the Form 941 and the Washington returns

At the end of March, both systems produce their quarterly returns, and the comparison is line by line.

**Form 941.** Sage produces it through Reports & Forms → Forms → Tax Forms → Payroll Tax Forms → 941/Schedule B (that is Sage's own documented path). Ours is at Books → Form 941 for Q1 2027. The lines that must agree are:

- line 1 (employee count for the pay period that includes 12 March);
- line 2 (wages);
- line 3 (federal income tax);
- lines 5a and 5c (Social Security and Medicare wages and tax);
- line 5d (additional Medicare);
- line 6 (total before adjustments);
- line 7 (fractions-of-cents adjustment);
- line 12 (total tax);
- the Schedule B daily liabilities.

The Schedule B entries are dated by pay date, one per payroll, so in Q1 there are six. Once you file, enter the filed totals on the 941 screen's "filed totals" panel; that table exists and is empty today. The system then shows filed-versus-computed for every line and keeps it as the permanent record. Your Q2 2026 figures are the reference for scale: line 3 federal income tax $3,659.35, line 5a Social Security tax $8,546.51, line 5c Medicare tax $1,998.78, line 12 total $14,204.57. Those three add to $14,204.64; the 7-cent difference to line 12 is the kind of rounding line 7 exists to absorb, and it is a useful first test that both systems handle it the same way.

**ESD quarterly (EAMS/SAW).** Total gross wages, taxable wages under the $82,000 base, the employee count, hours, the UI tax and the EAF tax. Our WA quarterly screen produces these, along with the EAMS upload file. Its built-in "compare with Sage" panel has a labelled box for each figure, with the exact Sage report to copy it from: the Quarterly Earnings Report and the State Quarterly (SUI) report.

**Paid Leave and WA Cares.** Employee Paid Leave premiums (and the employer share, zero while under 50 employees), and WA Cares premiums, both by quarter. They are reported through the same ESD account and compared in the same panel.

**L&I quarterly.** Hours by risk class and the premium due, employee and employer shares. Hours must match exactly; the premium must match within two cents.

All of these read the saved pay-run lines from section 6, so they come alive when that build lands.

## 8. Annual: Form 940 and W-2/W-3

These are outside the three-month window but belong to the same chain. The annual comparison screens already exist. The 940 compares lines 3 through 16d, including FUTA liability by quarter. The W-3 compares the W-2 count and boxes 1 through 6, 12a and 16. Both read the same saved lines and year totals as the quarterly screens. If Q1 matches line for line, the 940's Q1 liability (line 16a) and the W-2 year-to-date figures will match too, because they are sums of the same numbers.

## 9. When it is safe to switch Sage off

The decision should rest on evidence the system can show you, not on a feeling at the end of March. These are the proposed exit criteria. All must hold for the full quarter:

1. **Every paycheck.** On all six Q1 pay dates, every employee line is green within tolerance on hours, gross, Social Security, Medicare, Paid Leave, WA Cares, L&I and every employer tax. Federal must be within $5 on every line, and any federal difference must be explained by method rather than by data.
2. **Every deposit.** For each of the six deposits, the Greenway liability for that pay date agrees with Sage's Tax Liability report and with the amount actually paid through EFTPS, and every deposit was on time.
3. **The 941.** Every line of Greenway's Q1 941, including the Schedule B, equals Sage's, and equals the return you actually file.
4. **The Washington returns.** ESD (gross, taxable, UI, EAF, headcount), Paid Leave, WA Cares and L&I hours and premium all agree with Sage and with what you file.
5. **Year-to-date.** Each employee's Greenway year totals equal Sage's YTD columns on the 19 March register. This is the proof that section 6's build works.
6. **No unexplained correction.** No pay run needed a correction in Greenway that was not also needed in Sage.

If all six hold, run the 2 April payroll in Greenway only, keeping Sage's Q1 data as the archive. If any fails, the fix is made, a seventh pay date is compared, and the decision moves to the end of April. A month of extra parallel running costs little. A wrong 941 can carry penalties.

## 10. Findings register

**F1: pay-run tax detail and year-to-date totals are not saved (section 6). The most important item.** The tables and the guarded writer exist; the write step and the pay-period-to-run link (D-68) do not. FUTA comparison breaks at about the third check; the 941, WA quarterly, 940 and W-2 screens stay empty. Needs one small additive migration with your approval; otherwise only existing parts.

**F2: three account-specific 2027 rates are not on file.** The ESD UI rate, the ESD EAF rate, and the L&I 6403 employee and employer hourly rates. These come only from your December notices. The pay run refuses clearly until they are loaded.

**F3: the engine used 2026 tables for every year. Fixed in BA-8b (PR #2033).** The 2027 Pub. 15-T tables and the 2027 Social Security, Paid Leave and SUTA wage bases are now selected by pay date, and a year with no tables on file refuses.

**F4: no record of EFTPS deposits.** The 941 screen cannot show line 13 or check timeliness. The deposit-schedule and Schedule B logic exist; what is missing is a place to record "paid $X on date Y, EFTPS number Z." Until then, keep the acknowledgement numbers.

**F5: the Payroll Center banner says "Sage stays your payroll of record."** During the parallel run that is exactly right. It should be changed only on the cut-over day.

**F6: the comparison tools exist and match the plan.** These are the per-check Compare with Sage screen, the WA quarterly comparison panel, the annual 940/W-3 comparison, and the filed-941 totals table. All four were measured to have no data yet; they are ready to receive it.

**F7: the rate refusal messages are now plain and actionable** (BA-8a and BA-8b): they say what is missing, where it comes from, and that there is no rate-entry screen, so the notice is sent to the developer.

**F8: a missing L&I rate is a soft note on the illustration screens but a hard stop in the pay run.** That is the safer direction and is correct, but it means the first 2027 run cannot be calculated until the L&I notice is loaded.

## 11. Sage-side checklist before 8 January

These keep the comparison honest. They are settings in Sage that must equal the notices:

- install the Sage 2027 payroll tax update;
- set the 2027 SUI (UI) rate from the ESD notice, replacing the stale 0.64% seen earlier;
- confirm EAF is 0.03%;
- confirm the SUI wage base is $82,000;
- set PFML to the 2027 rates (1.2% total, 70.7% employee, so 0.8484% of wages withheld), with the employer share at zero;
- confirm WA Cares at 0.58%;
- enter the 2027 L&I 6403 hourly rates from the notice;
- confirm the Social Security wage base reads $192,300;
- raise any hourly rate below $17.73 in both systems.

## 12. The 2027 rates now in the system, and where each comes from

| Rate | 2027 value | Source |
| --- | --- | --- |
| Federal income tax withholding | Pub. 15-T (2027) Percentage Method Tables; line 1g $12,900 / $8,600 | IRS Publication 15-T (2027), mirrored in docs/authorities |
| Social Security wage base | $192,300 (employee maximum $11,922.60) | Social Security Administration |
| Medicare | 1.45% each, 0.9% additional above $200,000 | IRC 3101/3111 |
| FUTA | 0.6% net on $7,000 | IRC 3301/3302 |
| WA unemployment wage base | $82,000 | ESD, 10 June 2026 |
| WA unemployment UI and EAF | **Not yet on file**: from your 2027 rate notice | ESD rate notice |
| Paid Leave premium | 1.2% total; 70.7% employee / 29.3% employer (employer waived under 50 employees) | ESD, 16 October 2026; RCW 50A.10.030 |
| WA Cares | 0.58%, employee only, no ceiling | RCW 50B.04 |
| L&I 6403 | **Not yet on file**: from your 2027 rate notice | L&I rate notice |
| WA minimum wage | $17.73 per hour | L&I news release 26-17, 30 September 2026 |
| Federal minimum wage | $7.25 per hour | U.S. Department of Labor; restated in L&I release 26-17 |

## 13. Order of work from here

1. **Now:** you send the ESD 2027 rate notice and the L&I 2027 rate notice. The rows are added with the notice as evidence, and the pay run can then calculate a 2027 check.
2. **Before 8 January:** complete the Sage checklist in section 11 and fix any hourly rate under $17.73 in both systems.
3. **First January slice:** build F1, which needs your approval for one small migration. Target: before the 5 February pay date, so FUTA stays in step.
4. **Second January slice:** build F4, a place to record each EFTPS deposit against its pay date.
5. **Every pay date in Q1:** run the comparison in section 3 and resolve every red cell before the next pay date.
6. **First week of April:** compare the 941 and the Washington returns line by line, enter the filed totals, and apply the exit criteria in section 9.

## Sources

- IRS Publication 15-T (2027), Federal Income Tax Withholding Methods: https://www.irs.gov/pub/irs-pdf/p15t.pdf (mirrored at docs/authorities/federal/irs-pub-15-t-2027.txt)
- IRS Publication 15 (Employer's Tax Guide), deposit schedules and the lookback rule: https://www.irs.gov/publications/p15
- IRS, About Form 941: https://www.irs.gov/forms-pubs/about-form-941
- Social Security Administration, contribution and benefit base: https://www.ssa.gov/oact/cola/cbb.html
- Washington ESD, unemployment taxable wage base and rate notices: https://esd.wa.gov/employer-taxes
- Washington Paid Leave, premium rates: https://paidleave.wa.gov/premiums
- Washington L&I, minimum wage (news release 26-17): https://lni.wa.gov/workers-rights/wages/minimum-wage/
- Sage 50 Help, (Payroll) Tax Liability Report: https://help-sage50.na.sage.com/en-us/2024/Content/Reports_Forms/Employees/Tax_Liability_Report.htm
- Sage 50 Community Hub, Step 3: Print or e-File Quarterly Forms: https://communityhub.sage.com/us/sage50_us/sage50us-yearend/w/yearend_checklists/214/step-3-print-or-e-file-quarterly-forms
