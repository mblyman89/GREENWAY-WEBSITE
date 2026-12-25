/**
 * src/lib/accounting/refund-catch-up-core.ts   (GW-074)
 *
 * Which finished days handed money back and have no refund entry in the books.
 * Used by the morning job (which drafts them) and by Books Health (which shows
 * the ones still missing), so the two can never disagree. Pure. Money in cents.
 */
import { REFUND_COGS_SOURCE_SUFFIX } from "@/lib/accounting/refund-cogs-core";
import { REFUND_DAY_SOURCE_PREFIX, refundDaySourceRef } from "@/lib/accounting/refund-journal-core";

export type RefundEvent = { day: string; refundCents: number };
export type RefundDayGap = { day: string; refundCents: number; count: number };

/**
 * Oldest first. A day with money handed back needs its refund entry; a day of
 * exchanges only (no cash) needs its cost entry. Any existing entry counts,
 * posted, draft or reversed: this never makes a second one.
 */
export function refundDaysWithoutEntry(events: readonly RefundEvent[], existingRefs: ReadonlySet<string>, today: string): RefundDayGap[] {
  const by = new Map<string, RefundDayGap>();
  for (const e of events) {
    if (e.day >= today) continue; // the day is still running
    const g = by.get(e.day) ?? { day: e.day, refundCents: 0, count: 0 };
    g.refundCents += Math.max(0, e.refundCents);
    g.count += 1;
    by.set(e.day, g);
  }
  return [...by.values()]
    .filter((g) => !existingRefs.has(g.refundCents > 0 ? refundDaySourceRef(g.day) : `${refundDaySourceRef(g.day)}${REFUND_COGS_SOURCE_SUFFIX}`))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function __runRefundCatchUpTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`FAIL refund-catch-up: ${m}`);
    }
  };
  const ev: RefundEvent[] = [
    { day: "2026-12-03", refundCents: 1200 },
    { day: "2026-12-03", refundCents: 2500 },
    { day: "2026-12-01", refundCents: 4000 },
    { day: "2026-12-05", refundCents: 0 },
    { day: "2026-12-06", refundCents: 900 },
  ];
  const a = refundDaysWithoutEntry(ev, new Set(), "2026-12-06");
  ok(a.map((g) => g.day).join() === "2026-12-01,2026-12-03,2026-12-05", "finished days only, oldest first");
  ok(a[1]!.refundCents === 3700 && a[1]!.count === 2, "one total per day");
  const b = refundDaysWithoutEntry(ev, new Set([`${REFUND_DAY_SOURCE_PREFIX}:2026-12-03`, "refunds:2026-12-05#cogs"]), "2026-12-06");
  ok(b.length === 1 && b[0]!.day === "2026-12-01", "a day already entered is skipped");
  ok(refundDaysWithoutEntry(ev, new Set(["refunds:2026-12-03#cogs"]), "2026-12-06").some((g) => g.day === "2026-12-03"), "a cost entry alone does not cover the money");
  ok(refundDaysWithoutEntry([], new Set(), "2026-12-06").length === 0, "nothing to do");
  return { passed, failed };
}
