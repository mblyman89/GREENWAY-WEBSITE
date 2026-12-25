/**
 * src/lib/accounting/staff-tab-journal-core.ts   (GW-091)   PURE
 *
 * The books half of a staff tab. Owner's words (0302): "keep track of these
 * unpaid for products and then deduct it from their pay".
 *
 *   sale rung on a tab     DR 12100 / CR revenue and taxes   sale-journal-core.ts
 *   paid in cash           DR 10100 / CR 12100               here
 *   forgiven               DR 71070 / CR 12100               here
 *   taken out of pay       CR 12100 inside the payroll entry payroll-posting-core.ts
 *   sale voided            CR 12100 inside the refund entry  refund-journal-core.ts
 *   sold before GW-091     DR 12100 / CR 10110               here (moved out of till cash)
 *
 * Cash paid on a tab goes in the SAFE, never a drawer: a drawer's expected cash
 * is worked out from its sales, so extra cash in it counts as "over".
 */
import type { JournalDraft, JournalLineDraft } from "./ledger-core";
import { EMPLOYEE_TAB_ACCOUNT, TILL_ACCOUNT } from "./sale-journal-core";

export const TAB_SAFE_ACCOUNT = "10100";
/** 71070 Employee Benefits & Insurance: a forgiven tab is something given to staff. */
export const TAB_FORGIVEN_ACCOUNT = "71070";

export type TabEntryKind = "owed" | "paid" | "forgiven";

export function tabSourceRef(loanId: string, kind: TabEntryKind): string {
  return `employee-tab:${loanId}:${kind}`;
}

export type TabEntryInput = {
  readonly kind: TabEntryKind;
  readonly loanId: string;
  readonly employeeName: string;
  readonly amountCents: number;
  /** Pacific day: the sale day for "owed", the day it was settled otherwise. */
  readonly day: string;
};

export type TabEntryResult =
  | { readonly kind: "journal"; readonly journal: JournalDraft; readonly explanation: string }
  | { readonly kind: "refused"; readonly code: "TAB_BAD_AMOUNT" | "TAB_BAD_DAY"; readonly explanation: string };

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export function buildTabEntry(i: TabEntryInput): TabEntryResult {
  if (!Number.isSafeInteger(i.amountCents) || i.amountCents <= 0) {
    return { kind: "refused", code: "TAB_BAD_AMOUNT", explanation: "The tab amount must be whole cents and more than zero. Nothing was recorded." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.day)) {
    return { kind: "refused", code: "TAB_BAD_DAY", explanation: "The tab has no usable date. Nothing was recorded." };
  }
  const who = i.employeeName.trim() || "Employee";
  const line = (lineNo: number, accountCode: string, amountCents: number, description: string, costClass: JournalLineDraft["costClass"] = "none"): JournalLineDraft => ({
    lineNo,
    accountCode,
    entityCode: "greenway",
    amountCents,
    costClass,
    description,
  });
  const c = i.amountCents;
  const made = {
    owed: {
      memo: `Staff tab moved out of till cash - ${who}`,
      lines: [line(1, EMPLOYEE_TAB_ACCOUNT, c, `Owed by ${who}`), line(2, TILL_ACCOUNT, -c, "No cash was received for this sale")],
      explanation: `${money(c)} moved from till cash to what ${who} owes the store.`,
    },
    paid: {
      memo: `Staff tab paid in cash - ${who}`,
      lines: [line(1, TAB_SAFE_ACCOUNT, c, "Cash put in the safe"), line(2, EMPLOYEE_TAB_ACCOUNT, -c, `Paid by ${who}`)],
      explanation: `${money(c)} from ${who} is in the safe and no longer owed.`,
    },
    forgiven: {
      memo: `Staff tab forgiven - ${who}`,
      lines: [line(1, TAB_FORGIVEN_ACCOUNT, c, `Given to ${who}`, "nondeductible_280e"), line(2, EMPLOYEE_TAB_ACCOUNT, -c, "No longer owed")],
      explanation: `${money(c)} owed by ${who} is now a cost of the store.`,
    },
  }[i.kind];
  return {
    kind: "journal",
    explanation: made.explanation,
    journal: { entityCode: "greenway", journalDate: i.day, sourceKind: "bank", sourceRef: tabSourceRef(i.loanId, i.kind), memo: made.memo, lines: made.lines },
  };
}

export type TabTieOut = { readonly owedCents: number; readonly booksCents: number; readonly gapCents: number };

/** "Receivable equals the open tabs list" (plus supply run cash still out, which shares 12100). */
export function tieStaffTabs(i: { readonly openTabCents: number; readonly openAdvanceCents: number; readonly booksCents: number }): TabTieOut {
  const owedCents = i.openTabCents + i.openAdvanceCents;
  return { owedCents, booksCents: i.booksCents, gapCents: i.booksCents - owedCents };
}

export function __runStaffTabJournalTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`FAIL staff-tab-journal-core: ${m}`);
    }
  };
  const base = { loanId: "L1", employeeName: "Sam", amountCents: 2275, day: "2026-11-18" };
  const of = (kind: TabEntryKind) => {
    const r = buildTabEntry({ ...base, kind });
    if (r.kind !== "journal") throw new Error(`${kind} must build`);
    return r.journal;
  };
  for (const k of ["owed", "paid", "forgiven"] as const) {
    ok(of(k).lines.reduce((s, l) => s + l.amountCents, 0) === 0, `${k} balances`);
    ok(of(k).sourceRef === `employee-tab:L1:${k}`, `${k} has its own reference`);
  }
  ok(of("owed").lines[0].accountCode === "12100" && of("owed").lines[1].accountCode === "10110", "owed: 12100 up, till down");
  ok(of("paid").lines[0].accountCode === "10100" && of("paid").lines[1].accountCode === "12100", "paid: safe up, 12100 down");
  ok(of("forgiven").lines[0].accountCode === "71070" && of("forgiven").lines[0].costClass === "nondeductible_280e", "forgiven is a 280E cost");
  ok(!of("paid").lines.some((l) => l.accountCode === "10110"), "paid never touches a drawer");
  ok(buildTabEntry({ ...base, kind: "paid", amountCents: 0 }).kind === "refused", "zero refused");
  ok(buildTabEntry({ ...base, kind: "paid", amountCents: 1.5 }).kind === "refused", "fractions refused");
  ok(buildTabEntry({ ...base, kind: "paid", day: "11/18" }).kind === "refused", "bad day refused");
  ok(tieStaffTabs({ openTabCents: 44265, openAdvanceCents: 0, booksCents: 44265 }).gapCents === 0, "receivable equals the open tabs list");
  ok(tieStaffTabs({ openTabCents: 44265, openAdvanceCents: 5000, booksCents: 0 }).gapCents === -49265, "a gap is the books less what is owed");
  return { passed, failed };
}
