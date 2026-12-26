/**
 * src/lib/payroll/payroll-void-core.ts   (GW-143)   PURE
 *
 * When a payroll may be voided. A void says "this payday never happened", so it
 * is only for one nobody was paid from. Money that already left needs a
 * correction on the next payday instead.
 */
export const PAYROLL_VOID_REASON_MIN = 10;

export type VoidFacts = {
  readonly reason: string;
  /** The owner ticked "nobody was paid from this". */
  readonly nobodyPaid: boolean;
  readonly runStatus: string;
  readonly payDate: string;
  /** The live bank file for this run: released = made but not sent. */
  readonly fileStatus: string | null;
  readonly paymentsRecorded: number;
  readonly laterPaydaysInBooks: readonly string[];
  readonly quarterFiled: boolean;
};

export type VoidCheck = { readonly ok: true; readonly reason: string } | { readonly ok: false; readonly message: string };

export function checkPayrollVoid(f: VoidFacts): VoidCheck {
  const no = (message: string): VoidCheck => ({ ok: false, message });
  const reason = f.reason.trim();
  if (f.runStatus === "void") return no("This payroll is already void. Nothing was changed.");
  if (reason.length < PAYROLL_VOID_REASON_MIN) return no(`Write what was wrong with it first (${PAYROLL_VOID_REASON_MIN} letters or more). Nothing was changed.`);
  if (reason.length > 300) return no("Keep the reason under 300 letters. Nothing was changed.");
  if (!f.nobodyPaid) return no("Tick the box that says nobody was paid from this payroll. If somebody was paid, do not void it: fix the difference on the next payday. Nothing was changed.");
  if (f.fileStatus !== null && f.fileStatus !== "released") {
    return no("The bank already has this payroll's file, so it cannot be voided here. Call Timberland Bank to stop it. If they do, void the file on the ACH files page, then come back. Nothing was changed.");
  }
  if (f.paymentsRecorded > 0) {
    return no(`Payroll Payments shows money already sent for the ${f.payDate} payday. Fix the difference on the next payday instead. If that payment was recorded by mistake, reverse it first. Nothing was changed.`);
  }
  if (f.laterPaydaysInBooks.length > 0) {
    return no(`A later payday (${f.laterPaydaysInBooks.join(", ")}) is already in the books and its taxes were worked out on top of this one. Void the newest first and work back. Nothing was changed.`);
  }
  if (f.quarterFiled) {
    return no("The 941 for this quarter is already filed with this payroll on it. Voiding it now would need a corrected 941 (Form 941-X). Talk to your CPA first. Nothing was changed.");
  }
  return { ok: true, reason };
}

export function quarterOf(payDate: string): { year: number; quarter: number } {
  return { year: Number(payDate.slice(0, 4)), quarter: Math.ceil(Number(payDate.slice(5, 7)) / 3) };
}

export function __runPayrollVoidTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`payroll-void-core FAILED: ${name}`);
    }
  };
  const base: VoidFacts = { reason: " Wrong hours for one person ", nobodyPaid: true, runStatus: "draft", payDate: "2027-01-08", fileStatus: null, paymentsRecorded: 0, laterPaydaysInBooks: [], quarterFiled: false };
  const says = (over: Partial<VoidFacts>, word: string) => {
    const r = checkPayrollVoid({ ...base, ...over });
    return !r.ok && r.message.includes(word) && r.message.includes("Nothing was changed");
  };
  const good = checkPayrollVoid(base);
  ok("a clean one may be voided, reason trimmed", good.ok && good.reason === "Wrong hours for one person");
  ok("a file made but not sent is fine", checkPayrollVoid({ ...base, runStatus: "file_generated", fileStatus: "released" }).ok);
  ok("a sent file is refused", says({ fileStatus: "uploaded" }, "Timberland"));
  ok("an approved file is refused", says({ fileStatus: "bank_approved" }, "Timberland"));
  ok("already void", says({ runStatus: "void" }, "already void"));
  ok("short reason", says({ reason: "wrong" }, "what was wrong"));
  ok("box not ticked", says({ nobodyPaid: false }, "Tick the box"));
  ok("money recorded", says({ paymentsRecorded: 1 }, "money already sent"));
  ok("later payday", says({ laterPaydaysInBooks: ["2027-01-22"] }, "2027-01-22"));
  ok("filed quarter", says({ quarterFiled: true }, "941-X"));
  ok("quarters", quarterOf("2027-03-31").quarter === 1 && quarterOf("2027-04-01").quarter === 2 && quarterOf("2027-12-24").quarter === 4);
  return { passed, failed };
}
