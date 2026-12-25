/**
 * src/lib/payroll/wa-cares-exemption-core.ts   (GW-100)
 *
 * WHO IS EXEMPT FROM THE WA CARES PREMIUM, AND FROM WHAT DAY.
 *
 * The owner's instruction for this audit (verbatim):
 *   "fine tooth comb"
 *
 * What was wrong: the pay run told the tax engine, for every person on every
 * check, that nobody had claimed an exemption. A person with an approved letter
 * on file would have been charged anyway, and the employer is solely
 * responsible for paying that back.
 *
 * The law, read 12/25/2026:
 *   RCW 50B.04.085(4)  an approved exemption starts the first day of the quarter
 *                      after approval.
 *   RCW 50B.04.085(6)  the employee must give written notice to every employer.
 *   RCW 50B.04.085(8)  an employer must not deduct after being notified, must
 *                      keep the notification, and is solely responsible for
 *                      refunding deductions taken after the notice.
 *
 * ONE SOURCE OF TRUTH: the approval letter in the employee's document list.
 * The old yes/no box on the employee record (employees.wa_cares_exempt) has no
 * screen. If it says yes and there is no letter, both the pay run and the ESD
 * file stop and say so, because that is a claim nobody can prove.
 *
 * PURE. No database, no clock.
 */

/** The document list key for the approval letter. */
export const WA_CARES_EXEMPTION_DOC_KEY = "wa_cares_exemption";

export type WaCaresLetter = {
  readonly documentId: string;
  /** "missing" | "on_file" | "signed", as stored. */
  readonly status: string;
  /** YYYY-MM-DD: the day the exemption starts here. Null when nobody typed it. */
  readonly startsOn: string | null;
};

export type WaCaresDecision =
  | { readonly kind: "not_exempt" }
  | { readonly kind: "exempt"; readonly documentId: string }
  | { readonly kind: "refuse"; readonly message: string; readonly whatToDo: string };

/**
 * Decide for one person on one day (a payday, or the last day of a quarter).
 */
export function decideWaCares(args: {
  readonly employeeName: string;
  readonly onDay: string;
  readonly letter: WaCaresLetter | null;
  /** employees.wa_cares_exempt. */
  readonly flagOnRecord: boolean;
}): WaCaresDecision {
  const { employeeName, onDay, letter, flagOnRecord } = args;
  const held = letter !== null && (letter.status === "on_file" || letter.status === "signed");
  if (!held) {
    if (!flagOnRecord) return { kind: "not_exempt" };
    return {
      kind: "refuse",
      message:
        `${employeeName}'s record says they are exempt from WA Cares, but there is no approval ` +
        `letter on file. The State wants the letter kept, and without it the premium has to be taken.`,
      whatToDo:
        "Open Staffing, this employee, Documents. If you have the State's approval letter, set " +
        "\"WA Cares exemption approval letter\" to On file and enter the day it starts. If you do " +
        "not have one, tell your developer so the exempt mark is taken off the record.",
    };
  }
  if (letter.startsOn === null || !/^\d{4}-\d{2}-\d{2}$/.test(letter.startsOn)) {
    return {
      kind: "refuse",
      message:
        `${employeeName}'s WA Cares exemption letter is marked on file with no date, so the ` +
        `system cannot tell whether it covers this payday.`,
      whatToDo:
        "Open Staffing, this employee, Documents, and enter the day the exemption starts, or the " +
        "day you were given the letter if that is later.",
    };
  }
  if (onDay < letter.startsOn) return { kind: "not_exempt" };
  return { kind: "exempt", documentId: letter.documentId };
}

export function __runWaCaresExemptionCoreTests(): { passed: number; failed: number } {
  let n = 0;
  const t = (ok: boolean, label: string) => {
    if (!ok) throw new Error(`wa-cares-exemption-core: ${label}`);
    n += 1;
  };
  const letter: WaCaresLetter = { documentId: "d1", status: "on_file", startsOn: "2027-04-01" };
  const base = { employeeName: "Dana Reed", onDay: "2027-04-02", letter, flagOnRecord: false };
  const a = decideWaCares(base);
  t(a.kind === "exempt" && a.documentId === "d1", "letter on file exempts and names the letter");
  t(decideWaCares({ ...base, onDay: "2027-04-01" }).kind === "exempt", "starts on the day itself");
  t(decideWaCares({ ...base, onDay: "2027-03-31" }).kind === "not_exempt", "not the day before");
  t(decideWaCares({ ...base, letter: null }).kind === "not_exempt", "no letter, no claim: charged");
  t(
    decideWaCares({ ...base, letter: { ...letter, status: "missing" } }).kind === "not_exempt",
    "a letter marked missing is not a letter",
  );
  const flagged = decideWaCares({ ...base, letter: null, flagOnRecord: true });
  t(flagged.kind === "refuse" && flagged.message.includes("Dana Reed"), "flag without letter stops by name");
  t(
    decideWaCares({ ...base, letter: { ...letter, startsOn: null } }).kind === "refuse",
    "undated letter stops",
  );
  return { passed: n, failed: 0 };
}
