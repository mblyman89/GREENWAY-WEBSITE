import "server-only";

/**
 * src/lib/compliance/ccrs-filing-status.ts  (Slice 106)
 *
 * SERVER reader for the monthly LIQ-1295 deadline picture, so the back office can
 * flag an UNFILED month before and after its statutory due date.
 *
 * VERIFIED FACT — two distinct WA cannabis-retail obligations (see
 * docs/COMPLIANCE_HARDENING_ROADMAP.md, grounded in LCB guides + WAC/RCW):
 *   1. CCRS file uploads are WEEKLY seed-to-sale traceability (WAC 314-55-083).
 *   2. The LIQ-1295 Retailer Sales & Tax report + excise PAYMENT is MONTHLY,
 *      due the 20th of the following month (rolled off weekends/holidays), even
 *      with no sales; a 2% late penalty accrues after the due date
 *      (RCW 69.50.535, WAC 314-55-089 / 314-55-092).
 *
 * This reader models obligation #2, the one with a hard statutory date and a
 * money penalty. A month is "filed" when, and only when, the owner signed it off
 * on the compliance calendar. It used to be inferred from a full-month CCRS
 * export, but exporting traceability files neither files the LIQ-1295 nor pays
 * the excise, so an export could silence the reminder for an unpaid tax.
 *
 * All the date math lives in the PURE, tsx-tested `ccrs-deadline-core`; this file
 * only does I/O (Supabase read) + assembly.
 */

import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import {
  reportingDeadlineOverview,
  type PeriodDeadline,
} from "@/lib/compliance/ccrs-deadline-core";
import { getDoneMap } from "@/lib/compliance/compliance-calendar-store";
import type { ObligationContext } from "@/lib/compliance/obligation-waiver-core";
import { getObligationContext } from "@/lib/compliance/obligation-waiver-store";

export type CcrsFilingOverview = {
  /** True when we can judge the months (service configured). */
  available: boolean;
  /** Newest-first monthly deadlines over the lookback window. */
  periods: PeriodDeadline[];
  /** Single most urgent UNFILED period (oldest overdue first), or null. */
  mostUrgent: PeriodDeadline | null;
  /** Any period past due and not signed off. */
  anyOverdue: boolean;
};

const EMPTY: CcrsFilingOverview = {
  available: false,
  periods: [],
  mostUrgent: null,
  anyOverdue: false,
};

/**
 * The monthly deadline overview relative to `todayIso`, from the calendar's
 * sign-offs. Unreadable sign-offs read as none, so the deadline nags.
 *
 * @param todayIso   ISO YYYY-MM-DD "today" (caller supplies for testability).
 * @param opts.holidays        optional ISO holiday dates that also roll the 20th.
 * @param opts.soonDays        "due soon" window in days (default 5).
 * @param opts.lookbackMonths  how many prior months to evaluate (default 3).
 */
export async function getCcrsFilingOverview(
  todayIso: string,
  opts?: {
    holidays?: ReadonlySet<string>;
    soonDays?: number;
    lookbackMonths?: number;
    /** S-12d: pass to skip the read; omitted = read it (every caller gets it). */
    ctx?: ObligationContext;
  },
): Promise<CcrsFilingOverview> {
  if (!isSupabaseServiceConfigured) return EMPTY;

  const signedOff = new Set(Object.keys((await getDoneMap()).liq1295 ?? {}));

  // S-12d: first day of sales + written dismissals. Fails safe (EMPTY_CONTEXT).
  const ctx = opts?.ctx ?? (await getObligationContext());
  const overview = reportingDeadlineOverview(todayIso, signedOff, {
    holidays: opts?.holidays,
    soonDays: opts?.soonDays,
    lookbackMonths: opts?.lookbackMonths,
    ctx,
  });

  return {
    available: true,
    periods: overview.periods,
    mostUrgent: overview.mostUrgentUnfiled,
    anyOverdue: overview.anyOverdue,
  };
}
