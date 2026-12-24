/**
 * src/lib/payroll/payroll-rates-2026.ts  (books-15)
 *
 * GREENWAY'S ACTUAL RATE TABLE. Every row traced to a document.
 *
 * This is the file a person edits when a rate notice arrives in the mail. It is
 * deliberately the ONLY place a rate number appears, and it is deliberately data
 * rather than logic, so that changing a rate never means changing code.
 *
 * HOW TO ADD NEXT YEAR'S RATE (the whole procedure):
 *   1. Close the current row by setting `effectiveTo` to the last day it
 *      applied - usually December 31. "Usually" is doing real work in that
 *      sentence: close the row on the last day the rate LEGALLY APPLIED, which
 *      is a question about the statute, not about the calendar. WA Cares is set
 *      biennially, so its row spans two years; everything else here is annual.
 *      NEVER leave `effectiveTo: null` to mean "still current" - that is the
 *      defect books-26 fixed, and it costs a wrong paycheck rather than an
 *      error message.
 *   2. Add a new row starting the next day.
 *   3. Put the notice or news release in `documentId` and `note`.
 * If you forget step 1, the registry REFUSES to build and tells you which two
 * rows collide. If you forget step 2, the first paycheck of the new year
 * REFUSES rather than quietly reusing last year's number.
 *
 * WHY THE OLD ROWS STAY: amended returns and prior-quarter corrections have to
 * be computed with the rate that was actually in force at the time. Deleting
 * history is how a correction gets recomputed with a rate that never applied to
 * it.
 *
 * PURE DATA. No I/O.
 */

import type { PayrollRateRow } from "@/lib/payroll/payroll-rate-registry-core";
import { PayrollRateRegistry } from "@/lib/payroll/payroll-rate-registry-core";

/**
 * WA PAID FAMILY & MEDICAL LEAVE.
 *
 * ESD recalculates this EVERY OCTOBER for the following January. The 2025->2026
 * move was 0.92% -> 1.13%, a 22.8% increase, which is exactly the size of error
 * a hardcoded constant would have introduced silently.
 *
 * BECAUSE IT IS ANNUAL, EVERY PFML ROW CLOSES ON DECEMBER 31. RCW
 * 50A.10.030(6)(a): "On or around October 20th of each year, the commissioner
 * must calculate the total premium rate". The version taking effect 2028-01-01
 * changes the METHOD but not the frequency - "Annually, the commissioner must
 * set the total premium rate based on the annual report". A PFML row left
 * open-ended would therefore hand next year's payroll THIS year's premium, and
 * do it silently. books-26 found exactly that: all three rows below carried
 * `effectiveTo: null`, so on 2027-01-01 - the day of Michael's first payroll -
 * the registry served 1.13% instead of refusing. Closing them converts a wrong
 * paycheck into a refusal that names the missing notice.
 *
 * The employee/employer split is a share OF THE TOTAL premium, not a rate on
 * wages. Storing it as a share is what lets the total change without anyone
 * having to remember to restate the split.
 *
 * Michael has fewer than 50 employees, so RCW 50A.10.030(5)(a) relieves him of
 * the EMPLOYER 28.57%. It does NOT relieve him of collecting and remitting the
 * employee 71.43%. The employer row is still recorded because the waiver is a
 * fact about his headcount, not about the rate, and headcount changes.
 */
const PFML_ROWS: PayrollRateRow[] = [
  {
    key: "pfml_total",
    effectiveFrom: "2025-01-01",
    effectiveTo: "2025-12-31",
    value: 920, // 0.92%
    unit: "milli_percent",
    authorityId: "esd-pfml-2026-rate-announcement",
    documentId: "esd-news-release-2025-10-29",
    note: "2025 PFML total premium 0.92% of wages. Kept on file so a corrected 2025 quarter is recomputed with the rate that actually applied.",
  },
  {
    key: "pfml_total",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 1_130, // 1.13%
    unit: "milli_percent",
    authorityId: "esd-pfml-2026-rate-announcement",
    documentId: "esd-news-release-2025-10-29",
    note: "2026 PFML total premium 1.13% of wages, up from 0.92%. ESD announced 2025-10-29. Closes 2026-12-31 because RCW 50A.10.030(6)(a) resets this rate every year; the 2027 figure arrives around October 20 2026.",
  },
  {
    key: "pfml_employee_share_of_total",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 71_430, // 71.43% OF THE PREMIUM, not of wages
    unit: "milli_percent",
    authorityId: "esd-pfml-2026-rate-announcement",
    documentId: "esd-news-release-2025-10-29",
    note: "Employees pay 71.43% of the PFML premium. This is a share of the premium, not a rate on wages.",
  },
  {
    key: "pfml_employer_share_of_total",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 28_570, // 28.57% OF THE PREMIUM
    unit: "milli_percent",
    authorityId: "esd-pfml-2026-rate-announcement",
    documentId: "esd-news-release-2025-10-29",
    note: "Employers pay 28.57% of the PFML premium - but Greenway has under 50 employees and is relieved of this portion by RCW 50A.10.030(5)(a). Recorded because the waiver depends on headcount, which can change.",
  },
  // BA-8: 2027. ESD news release Oct. 16, 2026. 1.2% is the RCW 50A.10.030
  // statutory ceiling, which the registry permits (the check is "greater than").
  {
    key: "pfml_total",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 1_200, // 1.2%
    unit: "milli_percent",
    authorityId: "esd-pfml-2027-rate-announcement",
    documentId: "esd-news-release-2026-10-16",
    note: "2027 PFML total premium 1.2% of wages, up from 1.13%. ESD announced 2026-10-16. Closes 2027-12-31 because RCW 50A.10.030 resets the rate every year.",
  },
  {
    key: "pfml_employee_share_of_total",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 70_700, // 70.7% OF THE PREMIUM, not of wages
    unit: "milli_percent",
    authorityId: "esd-pfml-2027-rate-announcement",
    documentId: "esd-news-release-2026-10-16",
    note: "Employees pay 70.7% of the 2027 PFML premium (down from 71.43%). A share of the premium, not a rate on wages: 1.2% x 70.7% = 0.8484% of wages withheld.",
  },
  {
    key: "pfml_employer_share_of_total",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 29_300, // 29.3% OF THE PREMIUM
    unit: "milli_percent",
    authorityId: "esd-pfml-2027-rate-announcement",
    documentId: "esd-news-release-2026-10-16",
    note: "Employers pay 29.3% of the 2027 PFML premium - waived for Greenway while it has fewer than 50 employees (RCW 50A.10.030(5)(a)). Recorded because the waiver depends on headcount.",
  },
];

/**
 * WA CARES.
 *
 * 0.58% of GROSS WAGES WITH NO CAP, and 100% employee-funded.
 *
 * Two traps live in this one levy:
 *
 *  1. NO WAGE BASE. WA Cares uses the same wage DEFINITION as PFML but not the
 *     same wage CAP - it has none. A high earner who tops out of Social
 *     Security and PFML keeps paying WA Cares on every dollar. Reusing the PFML
 *     wage-base row here would under-withhold exactly the people most likely to
 *     notice. There is deliberately no `wa_cares_wage_base` key.
 *
 *  2. THE RATE-SETTER CHANGED. RCW 50B.04.080(1) moved rate-setting to the
 *     pension funding council effective 2026-01-01, biennially, "at a rate no
 *     greater than .58 percent." That is a CEILING. The rate can go down, and
 *     the next opportunity is 2028. Verified against the agency's own employer
 *     page and FAQ, which both still state 0.58% as of 2026-08.
 *
 *  3. THIS IS THE ONLY ROW IN THE FILE THAT DOES NOT CLOSE ON A DECEMBER 31
 *     OF THE CURRENT YEAR, AND THE REASON IS THE WORD "BIENNIALLY". The exact
 *     text is: "Beginning January 1, 2026, and biennially thereafter, the
 *     premium rate shall be set by the pension funding council at a rate no
 *     greater than .58 percent." A biennium that BEGINS 2026-01-01 covers 2026
 *     AND 2027, so the row legitimately reaches into Michael's first payroll
 *     year and closes 2027-12-31. The next council setting governs 2028.
 *
 *     Do not "tidy" this to 2026-12-31 to match its neighbours: that would
 *     refuse a 2027 paycheck the statute already answers, and a refusal with
 *     no notice to go fetch is a dead end. Do not restore `effectiveTo: null`
 *     either - that was the books-26 defect, and it silently served 0.58%
 *     into 2028 and every year after, where NO enacted rate exists.
 */
const WA_CARES_ROWS: PayrollRateRow[] = [
  {
    key: "wa_cares_total",
    effectiveFrom: "2023-07-01",
    effectiveTo: "2027-12-31",
    value: 580, // 0.58%
    unit: "milli_percent",
    authorityId: "rcw-50b-04-080-wa-cares",
    documentId: "wacaresfund-employers-page-2026",
    note: "WA Cares 0.58% of gross wages, NO wage cap, 100% employee-paid. Set by the pension funding council BIENNIALLY from 2026-01-01 at no more than 0.58%, so this row covers both 2026 and 2027 and closes 2027-12-31. Still 0.58% as of August 2026 per the agency employer page. The 2028 rate needs the council's next setting.",
  },
];

/**
 * WA UNEMPLOYMENT (SUTA) - Michael's own account.
 *
 * There is no public SUTA rate. ESD computes one per employer from that
 * employer's benefit-charge history and mails it every December. It cannot be
 * derived, only read off the notice, which is why the engine refuses without it.
 *
 * ES Reference Number 000-073905-00-0. The 0.4% total is 0.37% UI plus the 0.03%
 * Employment Administration Fund surcharge, and the EAF is not optional.
 *
 * CORRECTED IN books-41. This block used to say the EAF "is not separately
 * reportable, so the total is what gets applied", and carried only the combined
 * 0.40% row. Greenway's filed Q2 2026 return contradicts both halves of that
 * sentence. It reports UI and EAF on separate lines, and applying the combined
 * rate does not reproduce it:
 *
 *   0.37% of 68,923.45 = 255.016765 -> 255.02   (filed: 255.02)
 *   0.03% of 68,923.45 =  20.677035 ->  20.68   (filed:  20.68)
 *                                       ------
 *                                       275.70   (filed: 275.70)
 *   0.40% of 68,923.45 = 275.6938   -> 275.69   -- one cent short of the filing
 *
 * The cent is not a rounding preference. RCW 50.24.010 and RCW 50.24.014(2)(b)
 * each command half-cent rounding on contributions under that section, so two
 * separate statutory accounts round twice. The components are now on file as
 * their own rows, and `findSutaComponentViolations` insists they still add to
 * the headline total. The total row is kept because the ESD notice really does
 * print one, and two screens quote it.
 */
const WA_SUTA_ROWS: PayrollRateRow[] = [
  {
    key: "wa_suta_total",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 400, // 0.40% = 0.37% UI + 0.03% EAF
    unit: "milli_percent",
    authorityId: "esd-suta-rate-structure",
    documentId: "esd-2026-tax-rate-notice-000-073905-00-0",
    note: "Greenway 2026 unemployment rate 0.40% total (0.37% UI + 0.03% Employment Administration Fund). Employer-paid only; never withheld from an employee. This is the headline figure on the notice; the quarterly return is built from the two component rows below, which round separately.",
  },
  {
    key: "wa_suta_ui",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 370, // 0.37%
    unit: "milli_percent",
    authorityId: "esd-suta-rate-structure",
    documentId: "esd-2026-tax-rate-notice-000-073905-00-0",
    note: "Greenway 2026 unemployment insurance rate 0.37%, the experience-rated component. Reproduces the filed Q2 2026 UI line of $255.02 exactly. Employer-paid only: RCW 50.24.010 makes deducting any part of it from a worker unlawful.",
  },
  {
    key: "wa_suta_eaf",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 30, // 0.03% = 0.02% (RCW 50.24.014(1)(a)) + 0.01% (RCW 50.24.014(1)(b))
    unit: "milli_percent",
    authorityId: "esd-suta-rate-structure",
    documentId: "esd-2026-tax-rate-notice-000-073905-00-0",
    note: "Employment Administration Fund surcharge 0.03%, which is itself two statutory accounts stacked: 0.02% under RCW 50.24.014(1)(a) plus 0.01% under RCW 50.24.014(1)(b). Reproduces the filed Q2 2026 EAF line of $20.68 exactly. Employer-paid only; RCW 50.24.014(2)(a) makes deducting it unlawful.",
  },
  {
    key: "wa_suta_wage_base",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 7_820_000, // $78,200.00
    unit: "cents",
    authorityId: "esd-suta-rate-structure",
    documentId: "esd-2026-tax-rate-notice-000-073905-00-0",
    note: "2026 WA unemployment taxable wage base $78,200.00 per employee per year.",
  },
  // BA-8: the 2027 BASE only. The 2027 UI and EAF RATES arrive on Greenway's
  // own ESD rate notice and are deliberately NOT here until that notice is in
  // hand - so a 2027 pay run still refuses on SUTA and names the notice.
  {
    key: "wa_suta_wage_base",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 8_200_000, // $82,000.00
    unit: "cents",
    authorityId: "esd-2027-taxable-wage-base",
    documentId: "esd-news-release-2026-06-10",
    note: "2027 WA unemployment taxable wage base $82,000.00 per employee per year, up from $78,200. ESD news release 2026-06-10. The 2027 UI/EAF rates are NOT implied by this row.",
  },
];

/**
 * L&I WORKERS' COMPENSATION - Michael's own account and risk class.
 *
 * Account 521,756-00. Risk class 6403 (Stores: Specialty Groceries).
 * Experience factor 0.9.
 *
 * Stored in MILLI-CENTS PER HOUR because the State quotes five decimal places of
 * a dollar and integer cents physically cannot hold $0.16445. This is the defect
 * books-14 fixed: the engine used to derive the employee share as half the
 * medical aid rate and produced $0.067185/hr against a true $0.16445/hr.
 *
 * Both sides are read off the notice. We do not re-derive a split the State has
 * already computed and printed.
 */
const LNI_ROWS: PayrollRateRow[] = [
  {
    key: "lni_employee_rate",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 16_445, // $0.16445/hr
    unit: "milli_cents_per_hour",
    authorityId: "lni-premium-rate-formula",
    documentId: "lni-2026-rate-notice-521756-00",
    note: "L&I employee share $0.16445 per hour worked, risk class 6403, experience factor 0.9. Read off the notice, never derived.",
  },
  {
    key: "lni_employer_rate",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 39_485, // $0.39485/hr
    unit: "milli_cents_per_hour",
    authorityId: "lni-premium-rate-formula",
    documentId: "lni-2026-rate-notice-521756-00",
    note: "L&I employer share $0.39485 per hour worked. Employee plus employer equals the $0.55930 total premium on the notice.",
  },
];

/**
 * SOCIAL SECURITY WAGE BASE.
 *
 * Federal, published annually by SSA. Included here so that every wage base in
 * the system lives in one dated table rather than some in a registry and some in
 * a constant - a split that guarantees one of them gets updated and the other
 * does not.
 */
const FICA_ROWS: PayrollRateRow[] = [
  {
    key: "fica_oasdi_wage_base",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 18_450_000, // $184,500.00
    unit: "cents",
    authorityId: "ssa-2026-contribution-benefit-base",
    documentId: "ssa-contribution-and-benefit-base-2026",
    note: "2026 Social Security (OASDI) taxable wage base $184,500.00, verified against SSA's published table. Medicare has no wage base. PFML uses this same ceiling by law (RCW 50A.10.030(4)); WA Cares deliberately does not.",
  },
  {
    key: "fica_oasdi_wage_base",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 19_230_000, // $192,300.00
    unit: "cents",
    authorityId: "ssa-2027-contribution-benefit-base",
    documentId: "ssa-contribution-and-benefit-base-2027",
    note: "2027 Social Security (OASDI) taxable wage base $192,300.00 per SSA, which also states the 2027 employee maximum of $11,922.60. PFML shares this ceiling (RCW 50A.10.030(4)); WA Cares and Medicare have none.",
  },
];

/**
 * WASHINGTON MINIMUM WAGE - the legal floor under every hourly rate.
 *
 * WHY A RATE ROW AND NOT A CONSTANT. RCW 49.46.020(2)(b) has L&I recalculate
 * this every September 30, effective the following January 1. It is therefore
 * exactly the same shape of fact as a PFML premium: a number that is only true
 * for a stated span of dates. books-26 moved it here so that asking for the
 * minimum wage on a date we have no announcement for REFUSES, instead of
 * handing back last year's floor and quietly authorising an underpayment.
 *
 * WHY MILLI-CENTS PER HOUR. The statute says the adjusted rate "shall be
 * calculated to the nearest cent", so the legal figure is always whole cents
 * and $17.13 is exact. The unit is milli-cents anyway, to match the L&I rows
 * above and the `minimumWageMilliCentsAtHire` field the employee record already
 * stores. One unit for every per-hour figure in the system beats two units and
 * a conversion nobody remembers to do.
 *
 * PORT ORCHARD IS NOT A LOCAL-MINIMUM-WAGE CITY. Seattle, SeaTac, Tukwila,
 * Renton, Burien, Everett and Bellingham set their own higher floors. Greenway
 * is in Port Orchard (Kitsap County), which is not on that list, so the state
 * figure is the operative one. That is a fact about Greenway's address rather
 * than about Washington, so it is recorded here where the rate lives, and it is
 * the first thing to re-check if Greenway ever opens a second location.
 */
const MINIMUM_WAGE_ROWS: PayrollRateRow[] = [
  {
    key: "wa_minimum_wage",
    effectiveFrom: "2025-01-01",
    effectiveTo: "2025-12-31",
    value: 1_666_000, // $16.66/hr
    unit: "milli_cents_per_hour",
    authorityId: "lni-minimum-wage-announcement",
    documentId: "lni-2025-minimum-wage-announcement",
    note: "2025 Washington minimum wage $16.66/hour. Kept on file because a rate paid in 2025 has to be tested against the floor that applied in 2025, not against today's.",
  },
  {
    key: "wa_minimum_wage",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    value: 1_713_000, // $17.13/hr
    unit: "milli_cents_per_hour",
    authorityId: "lni-minimum-wage-announcement",
    documentId: "lni-2026-minimum-wage-announcement",
    note: "2026 Washington minimum wage $17.13/hour, up from $16.66. Closes 2026-12-31: RCW 49.46.020(2)(b) has L&I announce the next figure on September 30 2026, effective 2027-01-01. Until that notice exists this system refuses rather than reusing $17.13.",
  },
  {
    key: "wa_minimum_wage",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 1_773_000, // $17.73/hr
    unit: "milli_cents_per_hour",
    authorityId: "lni-2027-minimum-wage-announcement",
    documentId: "lni-news-release-26-17",
    note: "2027 Washington minimum wage $17.73/hour, up 3.5% from $17.13. L&I news release 26-17, 2026-09-30, effective 2027-01-01.",
  },
];

/**
 * THE FEDERAL MINIMUM WAGE — a different number, for a different statute.
 *
 * WHY THIS ROW WAS ADDED IN books-37. Not from a code review. From running the
 * assembled net-pay chain against a real creditor order and watching it refuse:
 *
 *   "I cannot cap this garnishment, because the federal ceiling is measured
 *    against thirty times the federal minimum hourly wage and no federal figure
 *    is on file for this pay date."
 *
 * That refusal was correct, and it meant `garnishment-core.ts` — the entire
 * books-36 slice, the full CCPA support matrix, all of it tested — could not
 * compute one order for want of a single missing input. The arithmetic was
 * never the problem. The registry was.
 *
 * WHY IT IS NOT THE STATE FIGURE. 15 U.S.C. 1673(a)(2) protects thirty times
 * the FEDERAL wage; RCW 6.27.150 protects thirty-five times the STATE wage. At
 * $7.25 versus $17.13 the state floor is far higher and will govern nearly
 * every Greenway cheque — but the engine has to run BOTH tests to know that,
 * and substituting the state figure for the federal one would silently change
 * which law is being applied.
 *
 * WHERE THE NUMBER COMES FROM. DOL Wage and Hour Division Fact Sheet #30
 * (December 2024), mirrored in this repository and verified character-for-
 * character on every commit, which states it three times, including as a
 * section heading: "MAXIMUM GARNISHMENT OF DISPOSABLE EARNINGS (GENERALLY)
 * BASED ON CURRENT FEDERAL MINIMUM WAGE OF $7.25 PER HOUR". Not recalled —
 * quoted, from a source already under the verbatim gate.
 *
 * WHY THE ROW CLOSES INSTEAD OF RUNNING FOREVER. $7.25 has stood since July
 * 2009 and it is genuinely tempting to write `effectiveTo: null`. That is the
 * reasoning that produces a stale rate on the day it finally moves, and a stale
 * federal floor is not neutral: it UNDER-protects the employee and lets a
 * creditor take more than the law allows.
 *
 * WHERE THE ROW CLOSES, AND A FIRST ATTEMPT THAT THE SUITE REJECTED. My first
 * version ended this row on 2026-08-22 — the day the fact sheet was retrieved —
 * reasoning that a row should not outlive its evidence. A test caught it:
 * "still serves every rate on 2026-12-31, so the fix did not overshoot", which
 * requires every key to answer on the last day of 2026. It was right and the
 * instinct behind my date was wrong, for two reasons worth writing down.
 *
 * First, a retrieval date is a fact about ME, not about the law. Nothing
 * happened to the federal minimum wage on 2026-08-22; I merely read a document
 * that day. Encoding it as a legal boundary would make the system refuse a
 * September cheque because of when a file was downloaded, which is a refusal
 * Michael could not act on — there would be no notice to go and fetch.
 *
 * Second, it breaks the convention this file's own procedure states: close a
 * row "on the last day the rate LEGALLY APPLIED, which is a question about the
 * statute, not about the calendar". The federal wage changes only by act of
 * Congress, and none is in force. So the honest boundary is the end of the
 * period we have actually checked — the calendar year — which lines this row up
 * with every other row here and turns the annual rate review into one job
 * instead of two.
 *
 * The row therefore ends 2026-12-31. A 2027 cheque refuses and names the
 * missing figure, which is the same behaviour as every other rate in this file
 * and the same reason: a refusal costs five minutes, an over-garnishment costs
 * an employee money they were entitled to keep.
 *
 * FOLLOW-UP RECORDED HONESTLY: the wage itself is set by 29 U.S.C. 206(a)(1),
 * which this repository has NOT mirrored. We are relying on the enforcing
 * agency's published statement of a figure fixed elsewhere. Mirroring the
 * statute would upgrade this from agency guidance to primary law.
 */
const FEDERAL_MINIMUM_WAGE_ROWS: PayrollRateRow[] = [
  {
    key: "federal_minimum_wage",
    effectiveFrom: "2009-07-24",
    // Closed at the year boundary, like every other row in this file. NOT at
    // the document's retrieval date - see the header for why that was wrong.
    effectiveTo: "2026-12-31",
    value: 725_000, // $7.25/hr, in milli-cents per hour
    unit: "milli_cents_per_hour",
    authorityId: "federal-minimum-wage-fs30",
    documentId: "dol-whd-fact-sheet-30",
    note: "Federal minimum wage $7.25/hour, in force since 2009-07-24 and quoted verbatim from DOL Fact Sheet #30 (December 2024), mirrored at docs/authorities/federal/dol-whd-fact-sheet-30.txt and re-verified character-for-character on every commit. Used ONLY for the 15 U.S.C. 1673(a)(2) garnishment floor - thirty times this figure per workweek. Washington's own floor under RCW 6.27.150 is thirty-five times the state minimum wage and is far higher, so it normally governs; both are computed and the engine reports which one bound. Closed 2026-12-31 like every other row here: the wage moves only by act of Congress and none is pending, but a rate left open-ended is how a stale figure reaches a real paycheck, and a stale federal floor lets a creditor take more than the law allows.",
  },
  {
    key: "federal_minimum_wage",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    value: 725_000, // $7.25/hr
    unit: "milli_cents_per_hour",
    authorityId: "lni-2027-minimum-wage-announcement",
    documentId: "lni-news-release-26-17",
    note: "Federal minimum wage still $7.25/hour for 2027: L&I release 26-17 (2026-09-30) states \"The federal minimum wage remains $7.25 an hour.\" A separate 2027 row on 2027-dated evidence, rather than stretching the 2026 row past what Fact Sheet #30 was checked for. Used only for the 15 U.S.C. 1673(a)(2) garnishment floor.",
  },
];

/** Every rate Greenway uses, as dated evidenced rows. */
export const GREENWAY_RATE_ROWS: readonly PayrollRateRow[] = [
  ...PFML_ROWS,
  ...WA_CARES_ROWS,
  ...WA_SUTA_ROWS,
  ...LNI_ROWS,
  ...FICA_ROWS,
  ...MINIMUM_WAGE_ROWS,
  ...FEDERAL_MINIMUM_WAGE_ROWS,
];

/**
 * The built registry.
 *
 * Built at module load ON PURPOSE. If someone introduces an overlapping or
 * malformed row, the import fails immediately and loudly instead of producing a
 * wrong paycheck at the end of the month. Rule 14: make the wrong thing
 * impossible, not merely discouraged.
 */
export const GREENWAY_RATES: PayrollRateRegistry =
  PayrollRateRegistry.create(GREENWAY_RATE_ROWS);
