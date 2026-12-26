/**
 * src/lib/payroll/payday-ready-store.ts   (GW-104)   -   SERVER-ONLY, read only
 *
 * Facts for the "ready for payday" list. Bank and Social Security numbers are
 * only tested for being there; they never leave this file. Every read error is
 * returned, because a list that could not read must not say "done".
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { payRunRatesOn } from "@/lib/payroll/net-pay-ui-core";
import { datedRates, type PayRateRow } from "@/lib/payroll/pay-rate-core";
import { minimumWageDays, paydayItems, type PaydayItem } from "@/lib/payroll/payday-ready-core";
import { PAYROLL_PEOPLE_OR } from "@/lib/payroll/payroll-onboarding-store";
import { PAYROLL_STARTS } from "@/lib/payroll/payroll-payment-core";
import { loadRateRegistry } from "@/lib/payroll/rate-notice-store";
import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

type Period = { id: string; start_date: string; end_date: string; pay_date: string; pay_frequency: string; status: string };
type Person = {
  id: string; full_name: string | null; ssn_last_four: string | null; hire_date: string | null;
  bank_routing: string | null; bank_account_number: string | null; w2_first_name_and_initial: string | null; w2_last_name: string | null;
};
type PayRow = PayRateRow & { id: string; pay_frequency: string | null };
type Owned = { id: string; employee_id: string };

export type PaydayReady = { readonly periodId: string; readonly payDate: string; readonly items: readonly PaydayItem[] };

/** The next payday this system pays, or null when none is on the calendar. */
export async function loadNextPaydayReady(): Promise<{ ok: true; value: PaydayReady | null } | { ok: false; message: string }> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: "The database is not connected here." };
  const db = createSupabaseAdminClient();
  const today = pacificToday();
  const from = today > PAYROLL_STARTS ? today : PAYROLL_STARTS;
  const [next, first] = await Promise.all([
    db.from("pay_periods").select("id, start_date, end_date, pay_date, pay_frequency, status").eq("pay_frequency", "biweekly").gte("pay_date", from).order("pay_date", { ascending: true }).limit(1).maybeSingle(),
    db.from("pay_periods").select("start_date").eq("pay_frequency", "biweekly").gte("pay_date", PAYROLL_STARTS).order("pay_date", { ascending: true }).limit(1).maybeSingle(),
  ]);
  if (next.error) return { ok: false, message: next.error.message };
  if (first.error) return { ok: false, message: first.error.message };
  const period = next.data as Period | null;
  if (!period) return { ok: true, value: null };

  const [people, pay, w4s, openings, policy, registry] = await Promise.all([
    readAll<Person>("the people on payroll", (a, b) =>
      db.from("employees")
        .select("id, full_name, ssn_last_four, hire_date, bank_routing, bank_account_number, w2_first_name_and_initial, w2_last_name")
        .neq("employment_status", "terminated").or(PAYROLL_PEOPLE_OR).order("full_name", { ascending: true }).order("id", { ascending: true }).range(a, b)),
    readAll<PayRow>("the pay rates", (a, b) =>
      db.from("employee_pay").select("id, employee_id, basis, hourly_rate_milli_cents, effective_from, effective_to, is_current, pay_frequency").order("id", { ascending: true }).range(a, b)),
    readAll<Owned>("the W-4s", (a, b) => db.from("employee_w4").select("id, employee_id").eq("is_current", true).order("id", { ascending: true }).range(a, b)),
    readAll<Owned>("the sick leave balances", (a, b) => db.from("sick_leave_ledger").select("id, employee_id").eq("entry_kind", "carry_in").order("id", { ascending: true }).range(a, b)),
    db.from("sick_leave_policy").select("id").eq("id", 1).maybeSingle(),
    loadRateRegistry(),
  ]);
  if (!people.ok) return { ok: false, message: people.error };
  if (!pay.ok) return { ok: false, message: pay.error };
  if (!w4s.ok) return { ok: false, message: w4s.error };
  if (!openings.ok) return { ok: false, message: openings.error };
  if (policy.error) return { ok: false, message: policy.error.message };

  const w4 = new Set(w4s.value.map((r) => r.employee_id));
  const opened = new Set(openings.value.map((r) => r.employee_id));
  const minimums = registry.ok
    ? minimumWageDays(period.start_date, period.end_date).flatMap((day) => {
        const w = registry.registry.lookupValue("wa_minimum_wage", day, "milli_cents_per_hour");
        return w.ok ? [{ day, minimumMilliCents: w.value }] : [];
      })
    : [];
  const started = (first.data as { start_date: string } | null)?.start_date ?? null;

  return {
    ok: true,
    value: {
      periodId: period.id,
      payDate: period.pay_date,
      items: paydayItems({
        today,
        startDate: period.start_date,
        endDate: period.end_date,
        payDate: period.pay_date,
        approved: period.status === "approved" || period.status === "locked",
        people: people.value.flatMap((p) => {
          const mine = pay.value.filter((r) => r.employee_id === p.id);
          const current = mine.find((r) => r.is_current === true);
          // The owner is paid once a year, on a calendar of his own.
          if (current && current.pay_frequency !== period.pay_frequency) return [];
          return [{
            name: p.full_name ?? "(no name on file)",
            hasW4: w4.has(p.id),
            hasPay: current !== undefined,
            hasSsn: Boolean(p.ssn_last_four),
            hasBank: Boolean(p.bank_routing && p.bank_account_number),
            hasW2Name: Boolean(p.w2_first_name_and_initial?.trim() && p.w2_last_name?.trim()),
            hasOpeningSick: opened.has(p.id),
            hiredOn: p.hire_date,
            rates: current?.basis === "hourly" ? datedRates(mine) : [],
          }];
        }),
        missingRates: registry.ok ? payRunRatesOn(period.pay_date, registry.registry).missingRates.map((m) => m.label) : null,
        minimums,
        hasSickPolicy: policy.data !== null,
        openingAsOf: started === null ? null : addPacificDays(started, -1),
      }),
    },
  };
}
