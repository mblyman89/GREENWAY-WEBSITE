/**
 * src/lib/payroll/pay-rate-store.ts   (GW-140)
 *
 * Reads everybody's dated rates and saves a raise. The rules are in
 * pay-rate-core; the save is one database step (0398). The service role skips
 * the database gates, so callers check access first.
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { checkRaise, datedRates, firstDayUnderMinimum, planRateChange, rateOnDay, type DatedRate, type PayRateRow, type RatePeriod } from "./pay-rate-core";
import { loadRateRegistry } from "./rate-notice-store";
import { loadRunsInBooks } from "./runs-in-books-store";

export type PayRatePerson = {
  readonly id: string;
  readonly name: string;
  readonly rates: readonly DatedRate[];
  /** The rate today. */
  readonly todayMilliCents: number | null;
  /** The first day this person would be under the Washington minimum, or null. */
  readonly under: { readonly day: string; readonly minimumMilliCents: number } | null;
};
export type PayRateBoard = { readonly people: readonly PayRatePerson[]; readonly today: string };
type Result<T> = { ok: true; value: T } | { ok: false; message: string };
type Row = PayRateRow & { id: string };
type Person = { id: string; full_name: string };

const OFF = "The database is not connected here, so nothing was read or saved.";
const COLUMNS = "id, employee_id, basis, hourly_rate_milli_cents, effective_from, effective_to, is_current";

async function read(): Promise<Result<{ people: Person[]; rows: Row[] }>> {
  const admin = createSupabaseAdminClient();
  const [people, rows] = await Promise.all([
    readAll<Person>("the people on payroll", (a, b) =>
      admin.from("employees").select("id, full_name").neq("employment_status", "terminated").order("full_name", { ascending: true }).order("id", { ascending: true }).range(a, b)),
    readAll<Row>("the pay rates", (a, b) => admin.from("employee_pay").select(COLUMNS).order("id", { ascending: true }).range(a, b)),
  ]);
  if (!people.ok) return { ok: false, message: people.error };
  if (!rows.ok) return { ok: false, message: rows.error };
  return { ok: true, value: { people: people.value, rows: rows.value } };
}

/** Everybody on an hourly rate. */
export async function loadPayRates(): Promise<Result<PayRateBoard>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: OFF };
  const [facts, registry] = await Promise.all([read(), loadRateRegistry()]);
  if (!facts.ok) return facts;
  if (!registry.ok) return registry;
  const today = pacificToday();
  // The minimum changes on January 1, so today and the next January 1 are enough.
  const days = [today, `${Number(today.slice(0, 4)) + 1}-01-01`].flatMap((day) => {
    const w = registry.registry.lookupValue("wa_minimum_wage", day, "milli_cents_per_hour");
    return w.ok ? [{ day, minimumMilliCents: w.value }] : [];
  });
  const people = facts.value.people.flatMap((p) => {
    const mine = facts.value.rows.filter((r) => r.employee_id === p.id);
    if (!mine.some((r) => r.is_current === true && r.basis === "hourly")) return [];
    const rates = datedRates(mine);
    return [{ id: p.id, name: p.full_name, rates, todayMilliCents: rateOnDay(rates, today), under: firstDayUnderMinimum(rates, days) }];
  });
  return { ok: true, value: { people, today } };
}

export type RaiseSaved = { readonly name: string; readonly before: DatedRate; readonly kind: "raise" | "correction"; readonly reopened: number };

export async function saveRaise(input: { employeeId: string; milliCents: number | null; startsOn: string; note: string }): Promise<Result<RaiseSaved>> {
  if (!isSupabaseServiceConfigured) return { ok: false, message: OFF };
  const no = (message: string) => ({ ok: false as const, message });
  const [facts, registry] = await Promise.all([read(), loadRateRegistry()]);
  if (!facts.ok) return facts;
  if (!registry.ok) return registry;
  const person = facts.value.people.find((p) => p.id === input.employeeId);
  if (!person) return no("One of these people is no longer on payroll. Reload the page.");
  const mine = facts.value.rows.filter((r) => r.employee_id === person.id);
  const current = mine.find((r) => r.is_current === true);
  const rates = datedRates(mine);
  const wage = /^\d{4}-\d{2}-\d{2}$/.test(input.startsOn) ? registry.registry.lookupValue("wa_minimum_wage", input.startsOn, "milli_cents_per_hour") : null;
  const check = checkRaise({
    name: person.full_name,
    rates,
    newMilliCents: input.milliCents,
    startsOn: input.startsOn,
    today: pacificToday(),
    minimumMilliCents: wage?.ok ? wage.value : null,
  });
  if (!check.ok) return no(check.error);

  const db = createSupabaseAdminClient();
  const periods = await readAll<{ id: string; label: string; end_date: string; pay_date: string; status: RatePeriod["status"] }>("the pay periods", (a, b) =>
    db.from("pay_periods").select("id, label, end_date, pay_date, status").gte("end_date", input.startsOn).order("id", { ascending: true }).range(a, b));
  if (!periods.ok) return no(`${person.full_name}: ${periods.error} Nothing was changed.`);
  // A payday can come before its period ends, so start a little early.
  const runs = await loadRunsInBooks(db, addPacificDays(input.startsOn, -31), null);
  if (!runs.ok) return no(`${person.full_name}: ${runs.error} Nothing was changed.`);
  const plan = planRateChange({
    startsOn: input.startsOn,
    periods: periods.value.map((p) => ({ id: p.id, label: p.label, endDate: p.end_date, payDate: p.pay_date, status: p.status })),
    postedPayDates: new Set(runs.value.counted.map((r) => r.pay_date)),
  });
  if (!plan.ok) return no(`${person.full_name}: ${plan.error}`);

  const { data, error } = await db.rpc("employee_pay_set_rate", {
    p_employee_id: person.id,
    p_expected_pay_id: current?.id,
    p_hourly_rate_milli_cents: input.milliCents,
    p_starts_on: input.startsOn,
    p_minimum_wage_milli_cents: wage?.ok ? wage.value : null,
    p_note: input.note.slice(0, 300),
  });
  if (error) {
    if (error.code === "PGRST202") return no("Raises cannot be saved yet: migration 0398_dated_pay_rates.sql has not been run. Nothing was changed.");
    if (error.message.includes("PAY_RATE_CHANGED")) return no(`${person.full_name}: the rate changed while this page was open. Reload and try again. Nothing was changed.`);
    return no(`${person.full_name}: the rate was not saved. ${error.message}`);
  }
  return { ok: true, value: { name: person.full_name, before: rates[rates.length - 1], kind: check.kind, reopened: Number((data as { reopened?: number } | null)?.reopened ?? 0) } };
}
