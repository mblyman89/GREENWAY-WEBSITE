/**
 * src/lib/payroll/pay-run-tabs-core.ts   (GW-091, GW-102)   PURE
 *
 * Which staff tabs come out of a paycheck. Owner's words (0302): "deduct it from
 * their pay if over n number of days old".
 *
 * THE LAW. During employment a deduction is allowed when the employee
 * "expressly authorizes the deduction in writing and in advance for a lawful
 * purpose for the benefit of the employee" (WAC 296-126-028(2); buying the
 * employer's goods is its own example). RCW 49.52.060 asks for the same advance
 * written authorization. The person ticks that at the register before the tab
 * opens, and the words are saved on the tab (ack_text). A tab without them is
 * never taken from pay.
 *
 * WHOLE TABS, OLDEST FIRST, NEVER MORE THAN THE CHECK. A tab that does not fit
 * waits for the next payday.
 *
 * ONCE. Posting marks a tab with its pay period. Marked tabs always stay on
 * that payday, so opening it again shows the same check.
 */
import { isDueForDeduction, type LoanStatus } from "@/lib/pos/employee-loan-core";
import type { VoluntaryDeduction } from "./net-pay-core";

export type PayTab = {
  readonly id: string;
  readonly employeeId: string;
  readonly amountCents: number;
  readonly status: LoanStatus;
  readonly takenDay: string;
  readonly settleNote: string | null;
  /** The written authorization saved when the tab was opened. */
  readonly ackText: string | null;
};

/** Saved in the settle note, so a tab always knows its payday. */
export function payTag(periodId: string): string {
  return `[pay period ${periodId}]`;
}

export function pickTabs(i: {
  readonly tabs: readonly PayTab[];
  readonly periodId: string;
  readonly payDateIso: string;
  readonly deductDays: number;
  readonly alreadyPosted: boolean;
  /** Net pay before any tab, or null when the check cannot be worked out. */
  readonly netCents: number | null;
}): { readonly taken: readonly PayTab[]; readonly waiting: readonly PayTab[]; readonly unauthorized: readonly PayTab[] } {
  const mine = i.tabs.filter((t) => t.status === "deducted" && (t.settleNote ?? "").includes(payTag(i.periodId)));
  const taken = [...mine];
  const waiting: PayTab[] = [];
  const unauthorized: PayTab[] = [];
  if (!i.alreadyPosted) {
    let left = (i.netCents ?? 0) - mine.reduce((s, t) => s + t.amountCents, 0);
    const due = i.tabs
      .filter((t) => isDueForDeduction({ id: t.id, employeeId: t.employeeId, amountMinor: t.amountCents, status: t.status, takenDay: t.takenDay }, i.payDateIso, i.deductDays))
      .sort((a, b) => a.takenDay.localeCompare(b.takenDay) || a.id.localeCompare(b.id));
    for (const t of due) {
      if (!t.ackText?.trim()) unauthorized.push(t);
      else if (t.amountCents <= left) {
        taken.push(t);
        left -= t.amountCents;
      } else waiting.push(t);
    }
  }
  return { taken, waiting, unauthorized };
}

export function tabDeductions(taken: readonly PayTab[]): VoluntaryDeduction[] {
  return taken.map((t) => ({ label: `Staff tab from ${t.takenDay}`, amountCents: t.amountCents, writtenAuthorizationOnFile: !!t.ackText?.trim() }));
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const sum = (ts: readonly PayTab[]) => ts.reduce((s, t) => s + t.amountCents, 0);

export function tabNotes(name: string, p: ReturnType<typeof pickTabs>): string[] {
  const out: string[] = [];
  if (p.taken.length) out.push(`${money(sum(p.taken))} comes out for ${p.taken.length} staff tab${p.taken.length === 1 ? "" : "s"} (${p.taken.map((t) => t.takenDay).join(", ")}). ${name} agreed to this in writing at the register.`);
  if (p.waiting.length) out.push(`${money(sum(p.waiting))} of staff tabs did not fit on this check and will come out next payday.`);
  if (p.unauthorized.length) out.push(`${money(sum(p.unauthorized))} of staff tabs has no written permission saved, so it was not taken. Collect it in cash.`);
  return out;
}

export function __runPayRunTabsTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`FAIL pay-run-tabs-core: ${m}`);
    }
  };
  const t = (id: string, amountCents: number, takenDay: string, over: Partial<PayTab> = {}): PayTab => ({ id, employeeId: "e", amountCents, status: "open", takenDay, settleNote: null, ackText: "I authorize", ...over });
  const run = (tabs: PayTab[], over: Partial<Parameters<typeof pickTabs>[0]> = {}) =>
    pickTabs({ tabs, periodId: "P1", payDateIso: "2027-01-08", deductDays: 14, alreadyPosted: false, netCents: 10000, ...over });
  ok(run([t("a", 2000, "2026-12-01")]).taken.length === 1, "a due tab comes out");
  ok(run([t("a", 2000, "2026-12-30")]).taken.length === 0, "a new tab does not");
  const many = run([t("b", 6000, "2026-12-05"), t("a", 5000, "2026-12-01"), t("c", 4000, "2026-12-06")]);
  ok(many.taken.map((x) => x.id).join() === "a,c" && many.waiting.map((x) => x.id).join() === "b", "oldest first, whole tabs, never past the check");
  ok(run([t("a", 2000, "2026-12-01")], { netCents: null }).taken.length === 0, "no check, nothing taken");
  const noAck = run([t("a", 2000, "2026-12-01", { ackText: " " })]);
  ok(noAck.taken.length === 0 && noAck.unauthorized.length === 1, "no written permission, never taken");
  const mine = t("a", 2000, "2026-12-01", { status: "deducted", settleNote: `x ${payTag("P1")}` });
  ok(run([mine, t("b", 1000, "2026-12-02")], { alreadyPosted: true }).taken.map((x) => x.id).join() === "a", "a posted payday keeps its own tabs and takes no more");
  ok(run([mine], { periodId: "P2" }).taken.length === 0, "a tab taken on one payday is never on another");
  ok(run([t("p", 100, "2026-01-01", { status: "paid" })]).taken.length === 0, "paid tabs are left alone");
  ok(tabDeductions([t("a", 2000, "2026-12-01")])[0].writtenAuthorizationOnFile, "the authorization travels with the deduction");
  ok(tabNotes("Sam", many).length === 2 && tabNotes("Sam", noAck)[0].includes("in cash"), "the check explains itself");
  return { passed, failed };
}
