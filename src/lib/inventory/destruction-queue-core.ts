/**
 * src/lib/inventory/destruction-queue-core.ts   (GW-093)   PURE
 *
 * What is waiting to be destroyed, how long it has waited, and the next step.
 *
 * WAC 314-55-097 says how waste is made unusable and what is recorded. It sets
 * no number of days, and the store hold is 0 (D67). So "overdue" here is a
 * store reminder, not a legal deadline: 7 days, because CCRS is reported
 * weekly (WAC 314-55-083(4)) and a unit waiting longer has been reported as on
 * hand at least once more than it needed to be.
 */
import { holdElapsed } from "./disposition-core";

export const DESTRUCTION_OVERDUE_DAYS = 7;
const DAY_MS = 86_400_000;

export type OpenDestruction = {
  readonly quantity: number;
  readonly reason: string;
  readonly earliest_destroy_at: string | null;
  readonly created_at: string;
};

/** Whole days since it could first be destroyed; null while the hold runs or the date is unreadable. */
export function daysWaiting(e: OpenDestruction, nowMs: number): number | null {
  const from = Date.parse(e.earliest_destroy_at ?? e.created_at);
  if (!Number.isFinite(from) || from > nowMs) return null;
  return Math.floor((nowMs - from) / DAY_MS);
}

export function isOverdue(e: OpenDestruction, nowMs: number): boolean {
  const d = daysWaiting(e, nowMs);
  return d !== null && d >= DESTRUCTION_OVERDUE_DAYS;
}

/** The ones that may be recorded together: hold over, and never a recall (WAC 314-55-225). */
export function canRecordTogether(e: OpenDestruction, nowMs: number): boolean {
  return e.reason !== "recall" && holdElapsed(e.earliest_destroy_at, nowMs);
}

/** One sentence: exactly what to do next with this one. */
export function destructionNextStep(e: OpenDestruction, nowMs: number): string {
  if (e.reason === "recall") return "Stop: recalled product goes back to the vendor. Tell the admin before doing anything.";
  if (!holdElapsed(e.earliest_destroy_at, nowMs)) return "Leave it in quarantine until the hold ends.";
  const d = daysWaiting(e, nowMs);
  const wait = d === null || d < 1 ? "" : ` Waiting ${d} day${d === 1 ? "" : "s"}.`;
  return `Next: on camera and with a witness, grind it, mix it with at least as much other waste, put it in the bin, then record it here.${wait}`;
}

export type DestructionQueue = { readonly open: number; readonly overdue: number; readonly overdueUnits: number; readonly oldestDays: number };

export function summarizeDestructionQueue(rows: readonly OpenDestruction[], nowMs: number): DestructionQueue {
  const late = rows.filter((r) => isOverdue(r, nowMs));
  return {
    open: rows.length,
    overdue: late.length,
    overdueUnits: late.reduce((sum, r) => sum + Number(r.quantity), 0),
    oldestDays: Math.max(0, ...late.map((r) => daysWaiting(r, nowMs) ?? 0)),
  };
}

/** The line on the Admin home page; null when nothing is late. */
export function destructionReminder(q: DestructionQueue): string | null {
  if (q.overdue === 0) return null;
  const units = Number.isInteger(q.overdueUnits) ? String(q.overdueUnits) : q.overdueUnits.toFixed(2);
  return `${q.overdue} returned or pulled item${q.overdue === 1 ? "" : "s"} (${units} unit${units === "1" ? "" : "s"}) still to destroy and record. The oldest has waited ${q.oldestDays} days.`;
}

/** What to say after recording several at once. */
export function batchResultMessage(done: number, errors: readonly string[]): string {
  const said = [...new Set(errors)].join(" ");
  return `${done} of ${done + errors.length} recorded. ${errors.length} not recorded: ${said}`;
}

export function __runDestructionQueueTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`FAIL destruction-queue-core: ${m}`);
    }
  };
  const now = Date.parse("2026-12-26T08:00:00Z");
  const e = (o: Partial<OpenDestruction>): OpenDestruction => ({ quantity: 1, reason: "other", earliest_destroy_at: "2026-12-19T08:00:00Z", created_at: "2026-12-19T08:00:00Z", ...o });
  ok(daysWaiting(e({}), now) === 7 && isOverdue(e({}), now), "exactly 7 days is overdue");
  ok(!isOverdue(e({ earliest_destroy_at: "2026-12-19T08:00:01Z" }), now), "one second under 7 days is not");
  ok(daysWaiting(e({ earliest_destroy_at: "2026-12-27T08:00:00Z" }), now) === null, "hold still running");
  ok(daysWaiting(e({ earliest_destroy_at: null }), now) === 7, "no hold date: from when it was made");
  ok(daysWaiting(e({ earliest_destroy_at: "bad" }), now) === null, "unreadable date is not guessed");
  ok(canRecordTogether(e({}), now) && !canRecordTogether(e({ reason: "recall" }), now), "a recall is never in the group");
  ok(!canRecordTogether(e({ earliest_destroy_at: "2026-12-27T08:00:00Z" }), now), "a held one is never in the group");
  ok(destructionNextStep(e({}), now).includes("Waiting 7 days"), "says how long");
  ok(destructionNextStep(e({ reason: "recall" }), now).startsWith("Stop"), "recall stops");
  ok(destructionNextStep(e({ earliest_destroy_at: "2026-12-27T08:00:00Z" }), now).includes("hold ends"), "hold says wait");
  const q = summarizeDestructionQueue([e({ quantity: 3 }), e({ earliest_destroy_at: "2026-11-02T08:00:00Z" }), e({ earliest_destroy_at: "2026-12-25T08:00:00Z" })], now);
  ok(q.open === 3 && q.overdue === 2 && q.overdueUnits === 4 && q.oldestDays === 54, "counts");
  ok(destructionReminder(q)?.includes("2 returned or pulled items (4 units)") === true, "reminder");
  ok(destructionReminder(summarizeDestructionQueue([], now)) === null, "nothing late, nothing said");
  ok(batchResultMessage(2, ["A.", "A."]) === "2 of 4 recorded. 2 not recorded: A.", "each reason said once");
  return { passed, failed };
}
