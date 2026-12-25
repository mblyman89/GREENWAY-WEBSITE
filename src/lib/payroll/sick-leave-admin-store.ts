/**
 * src/lib/payroll/sick-leave-admin-store.ts   (GW-071)   -   SERVER-ONLY
 *
 * What the owner types in about sick leave: the rules, opening balances from
 * Sage, extra hours and corrections. pay-run-sick-core.ts decides what is
 * allowed; this saves it. Owner check is the caller's.
 *
 * The owner's words: "I give extra on demand".
 */
import "server-only";

import { createHash } from "node:crypto";

import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { planLedgerEntry, type PolicyRow } from "./pay-run-sick-core";
import { loadFirstDayPaidHere } from "./pay-run-sick-store";

export type SickSettings = {
  readonly people: readonly { readonly id: string; readonly fullName: string }[];
  readonly policy: PolicyRow | null;
  /** The last day Sage pays, which is what an opening balance is as of. */
  readonly openingAsOf: string | null;
};

const POLICY_COLUMNS =
  "accrual_hundredth_minutes_per_hour, carryover_cap_minutes, usable_after_days, usage_increment_minutes, verification_after_days, verification_required";

export async function loadSickSettings(): Promise<{ ok: true; value: SickSettings } | { ok: false; message: string }> {
  const db = createSupabaseAdminClient();
  const [people, policy, first] = await Promise.all([
    db.from("employees").select("id, full_name").eq("active", true).order("full_name", { ascending: true }),
    db.from("sick_leave_policy").select(POLICY_COLUMNS).eq("id", 1).maybeSingle(),
    loadFirstDayPaidHere(),
  ]);
  if (people.error) return { ok: false, message: people.error.message };
  if (policy.error) return { ok: false, message: policy.error.message };
  if (!first.ok) return first;
  return {
    ok: true,
    value: {
      people: ((people.data ?? []) as { id: string; full_name: string | null }[]).map((p) => ({ id: p.id, fullName: p.full_name ?? "(no name on file)" })),
      policy: policy.data as PolicyRow | null,
      openingAsOf: first.day === null ? null : addPacificDays(first.day, -1),
    },
  };
}

export async function saveSickPolicy(row: PolicyRow): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await createSupabaseAdminClient()
    .from("sick_leave_policy")
    .upsert({ id: 1, ...row, updated_at: new Date().toISOString() }, { onConflict: "id" });
  return error ? { ok: false, message: error.message } : { ok: true };
}

/** One opening balance per person: its id comes from the person. */
function openingId(employeeId: string): string {
  const h = createHash("sha256").update(`sick-opening:${employeeId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function addSickEntry(input: {
  readonly employeeId: string;
  readonly kind: string;
  readonly hours: string;
  readonly reason: string;
  readonly actorId: string;
}): Promise<{ ok: true; id: string; minutes: number } | { ok: false; problems: readonly string[] }> {
  const first = await loadFirstDayPaidHere();
  if (!first.ok) return { ok: false, problems: [first.message] };
  if (first.day === null && input.kind === "carry_in") {
    return { ok: false, problems: ["The 2027 pay calendar is not set up yet, so there is no date to put an opening balance on. Set up the calendar first."] };
  }
  const today = pacificToday();
  const plan = planLedgerEntry({
    ...input,
    today,
    firstDayPaidHere: first.day ?? today,
    dayBefore: (iso) => addPacificDays(iso, -1),
  });
  if (!plan.ok) return { ok: false, problems: plan.problems };

  const { data, error } = await createSupabaseAdminClient()
    .from("sick_leave_ledger")
    .insert({
      ...plan.entry,
      ...(plan.entry.entry_kind === "carry_in" ? { id: openingId(input.employeeId) } : {}),
      created_by_staff_id: input.actorId,
    })
    .select("id")
    .single();
  if (error) {
    return {
      ok: false,
      problems: [
        error.code === "23505"
          ? "This person already has an opening balance. To change it, add a correction for the difference."
          : `Nothing was saved: ${error.message}`,
      ],
    };
  }
  return { ok: true, id: (data as { id: string }).id, minutes: plan.entry.minutes };
}
