/**
 * src/lib/payroll/officer-coverage-core.ts   (GW-101)
 *
 * Are the company's officers covered by state unemployment? By default they
 * are not (RCW 50.04.165), unless the company asked ESD to cover them all
 * (RCW 50.24.160). Only ESD can say which is true here, so until the owner
 * records its answer every check is charged, exactly as before. Pure.
 *
 * Sources, read 12/26/2026 (Pacific): RCW 50.04.165 and 50.24.160; ESD
 * "Unemployment coverage for corporate officers"; Paid Leave Employer Toolkit
 * v26.1; IRS Instructions for Form 940 (2026), "Worksheet - Line 10".
 */

export type OfficerCoverageRow = {
  readonly savedSeq: number;
  readonly covered: boolean;
  readonly officerIds: readonly string[];
  readonly fromPayday: string;
  readonly answerDate: string;
  readonly answer: string;
  readonly setByName: string;
};

export type OfficerCoverage =
  | { readonly kind: "unknown" }
  | { readonly kind: "covered"; readonly fromPayday: string }
  | { readonly kind: "not_covered"; readonly fromPayday: string; readonly officerIds: readonly string[] };

/** The last answer saved that has started by this payday. No answer is "unknown", never "not covered". */
export function officerCoverageOn(rows: readonly OfficerCoverageRow[], payday: string): OfficerCoverage {
  let found: OfficerCoverageRow | null = null;
  for (const r of rows) if (r.fromPayday <= payday && (found === null || r.savedSeq > found.savedSeq)) found = r;
  if (found === null) return { kind: "unknown" };
  return found.covered ? { kind: "covered", fromPayday: found.fromPayday } : { kind: "not_covered", fromPayday: found.fromPayday, officerIds: found.officerIds };
}

export const leftOutOfUnemployment = (c: OfficerCoverage, employeeId: string): boolean => c.kind === "not_covered" && c.officerIds.includes(employeeId);

export const OFFICER_COVERAGE_FACTS: readonly { readonly text: string; readonly source: string }[] = [
  { text: "Officers are not covered by state unemployment unless the company asked ESD to cover all of them. Being an officer means the board appointed them, not that they have a title.", source: "RCW 50.04.165, 50.24.160" },
  { text: "Not covered: no state unemployment tax on their pay, and they can't collect unemployment from this job. The company must tell each officer that in writing.", source: "RCW 50.04.165" },
  { text: "To cover them, send ESD the voluntary election form by March 1, June 1, September 1 or December 1 for that quarter. It lasts at least two calendar years.", source: "ESD, coverage for corporate officers" },
  { text: "Paid Leave, WA Cares and L&I are separate. Officers stay on those reports either way.", source: "Paid Leave Employer Toolkit v26.1" },
  { text: "Federal unemployment tax still applies. The staff's state wages usually earn enough credit to cover the officers too. If they don't, the yearly Form 940 adds the rest, at most $378 an officer.", source: "IRS Instructions for Form 940 (2026), line 10 worksheet" },
];

const quarterOf = (day: string): string => `${day.slice(0, 4)}Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;

/**
 * An answer starts on the first payday of a quarter, because ESD's report holds
 * one answer per person per quarter. A quarter with a payday already in the
 * books is gone.
 */
export function officerCoverageStarts(openPaydays: readonly string[], lastPostedPayday: string | null): readonly string[] {
  const seen = new Set(lastPostedPayday === null ? [] : [quarterOf(lastPostedPayday)]);
  return [...openPaydays].sort().filter((d) => {
    if (d < "2027-01-01" || seen.has(quarterOf(d))) return false;
    seen.add(quarterOf(d));
    return true;
  });
}

export type OfficerChoice =
  | { readonly ok: true; readonly covered: boolean; readonly officerIds: readonly string[]; readonly fromPayday: string; readonly answerDate: string; readonly answer: string }
  | { readonly ok: false; readonly message: string };

export function checkOfficerChoice(input: {
  readonly covered: string;
  readonly officerIds: readonly string[];
  readonly fromPayday: string;
  readonly answerDate: string;
  readonly answer: string;
  readonly starts: readonly string[];
  readonly employeeIds: readonly string[];
  readonly today: string;
}): OfficerChoice {
  const no = (message: string): OfficerChoice => ({ ok: false, message });
  if (input.covered !== "yes" && input.covered !== "no") return no("Pick what ESD said: covered or not covered.");
  const covered = input.covered === "yes";
  const officerIds = [...new Set(input.officerIds)];
  if (officerIds.length === 0) return no("Tick each person who is an officer.");
  if (officerIds.some((id) => !input.employeeIds.includes(id))) return no("One of those people is not on the employee list any more. Reload the page.");
  if (!input.starts.includes(input.fromPayday)) return no("Pick a payday from the list.");
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(input.answerDate) || Number.isNaN(Date.parse(input.answerDate)) || input.answerDate > input.today) return no("Enter the day ESD answered. It can't be in the future.");
  const answer = input.answer.trim().replace(/\s+/g, " ");
  if (answer.length < 3 || answer.length > 300) return no("Write what ESD told you and how, 3 to 300 letters.");
  return { ok: true, covered, officerIds, fromPayday: input.fromPayday, answerDate: input.answerDate, answer };
}

export function __runOfficerCoverageCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  const ok = (c: boolean, m: string) => {
    if (!c) throw new Error(`officer-coverage-core: ${m}`);
    passed += 1;
  };
  const row = (savedSeq: number, covered: boolean, fromPayday: string): OfficerCoverageRow => ({ savedSeq, covered, officerIds: ["a"], fromPayday, answerDate: "2026-12-30", answer: "letter", setByName: "Owner" });
  ok(officerCoverageOn([], "2027-01-08").kind === "unknown", "no answer is unknown");
  ok(!leftOutOfUnemployment(officerCoverageOn([], "2027-01-08"), "a"), "unknown leaves nobody out");
  const no = [row(1, false, "2027-01-08")];
  ok(leftOutOfUnemployment(officerCoverageOn(no, "2027-01-08"), "a") && !leftOutOfUnemployment(officerCoverageOn(no, "2027-01-08"), "b"), "only the officers named");
  ok(officerCoverageOn(no, "2027-01-07").kind === "unknown", "not before it starts");
  const elected = [...no, row(2, true, "2027-04-02")];
  ok(officerCoverageOn(elected, "2027-03-19").kind === "not_covered" && officerCoverageOn(elected, "2027-04-02").kind === "covered", "an election starts later");
  const days = ["2027-01-22", "2027-01-08", "2027-04-02", "2027-04-16", "2027-07-09"];
  ok(officerCoverageStarts(days, null).join() === "2027-01-08,2027-04-02,2027-07-09", "first payday of each quarter");
  ok(officerCoverageStarts(days.slice(0, 1), "2027-01-08").length === 0 && officerCoverageStarts(days, "2027-01-08")[0] === "2027-04-02", "a started quarter is gone");
  const good = { covered: "no", officerIds: ["a", "a"], fromPayday: "2027-01-08", answerDate: "2026-12-30", answer: "  ESD  letter ", starts: ["2027-01-08"], employeeIds: ["a", "b"], today: "2026-12-31" };
  const c = checkOfficerChoice(good);
  ok(c.ok && !c.covered && c.officerIds.length === 1 && c.answer === "ESD letter", "a good answer is cleaned and kept");
  for (const bad of [{ covered: "" }, { officerIds: [] }, { officerIds: ["z"] }, { fromPayday: "2027-01-22" }, { answerDate: "2027-01-01" }, { answerDate: "" }, { answer: " a " }]) ok(!checkOfficerChoice({ ...good, ...bad }).ok, `refused: ${JSON.stringify(bad)}`);
  return { passed, failed: 0 };
}
