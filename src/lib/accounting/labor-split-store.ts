/**
 * src/lib/accounting/labor-split-store.ts   (GW-082)
 *
 * Reads and saves documented time splits (gl_payroll_allocations). Goes through
 * the signed-in owner's own connection, so the database's own rules (0188:
 * owner only, evidence required for receiving) are the last word.
 */
import "server-only";

import { createBooksClient } from "@/lib/supabase/books-client";
import type { LaborSplitRow } from "./labor-split-core";

export type SavedSplit = {
  readonly id: string;
  readonly employee_id: string;
  readonly labor_role_code: string;
  readonly share_milli_pct: number;
  readonly effective_from: string;
  readonly effective_to: string | null;
  readonly document_ref: string;
  readonly basis_note: string;
  readonly days_of_records: number;
  readonly active: boolean;
};

export type SplitPerson = {
  readonly id: string;
  readonly fullName: string;
  readonly roleCode: string | null;
  readonly splitBasisPoints: number | null;
};

export async function loadLaborSplits(): Promise<
  | { readonly ok: true; readonly people: readonly SplitPerson[]; readonly splits: readonly SavedSplit[] }
  | { readonly ok: false; readonly message: string }
> {
  const db = await createBooksClient();
  const [people, pay, splits] = await Promise.all([
    db.from("employees").select("id, full_name").eq("active", true).order("full_name"),
    db.from("employee_pay").select("employee_id, labor_role_code, cogs_split_basis_points").eq("is_current", true),
    db
      .from("gl_payroll_allocations")
      .select(
        "id, employee_id, labor_role_code, share_milli_pct, effective_from, effective_to, document_ref, basis_note, days_of_records, active",
      )
      .order("effective_from", { ascending: false }),
  ]);
  const error = people.error ?? pay.error ?? splits.error;
  if (error) return { ok: false, message: error.message };
  const payBy = new Map(
    ((pay.data ?? []) as { employee_id: string; labor_role_code: string | null; cogs_split_basis_points: number | null }[]).map(
      (p) => [p.employee_id, p],
    ),
  );
  return {
    ok: true,
    people: ((people.data ?? []) as { id: string; full_name: string | null }[]).map((p) => ({
      id: p.id,
      fullName: p.full_name ?? "(no name on file)",
      roleCode: payBy.get(p.id)?.labor_role_code ?? null,
      splitBasisPoints: payBy.get(p.id)?.cogs_split_basis_points ?? null,
    })),
    splits: (splits.data ?? []) as unknown as SavedSplit[],
  };
}

function dayBefore(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/**
 * Save a new split and end the old one the day before.
 *
 * The new rows go in FIRST. If the second step fails, the person's rows add up
 * to more than 100% and payroll refuses to post until it is fixed. The other
 * order could leave nobody's split on file and quietly fall back.
 */
export async function saveLaborSplit(
  rows: readonly LaborSplitRow[],
  approvedBy: string,
  today: string,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  const { employee_id: employeeId, effective_from: from } = rows[0];
  const db = await createBooksClient();

  const later = await db
    .from("gl_payroll_allocations")
    .select("id")
    .eq("employee_id", employeeId)
    .eq("active", true)
    .gt("effective_from", from)
    .limit(1);
  if (later.error) return { ok: false, message: later.error.message };
  if ((later.data ?? []).length > 0) {
    return {
      ok: false,
      message: "This person already has a split that starts later than that date. Pick a later start date.",
    };
  }

  const saved = await db
    .from("gl_payroll_allocations")
    .upsert(
      rows.map((r) => ({ ...r, approved_by: approvedBy, approved_on: today })),
      { onConflict: "employee_id,labor_role_code,effective_from" },
    )
    .select("id");
  if (saved.error) return { ok: false, message: saved.error.message };
  const ids = ((saved.data ?? []) as { id: string }[]).map((r) => r.id);
  if (ids.length !== rows.length) {
    return { ok: false, message: "The split was not saved. Only the owner can save one." };
  }

  const old = await db
    .from("gl_payroll_allocations")
    .select("id, effective_from, effective_to")
    .eq("employee_id", employeeId)
    .eq("active", true)
    .not("id", "in", `(${ids.join(",")})`);
  if (old.error) return { ok: false, message: halfSaved(old.error.message) };
  for (const o of (old.data ?? []) as { id: string; effective_from: string; effective_to: string | null }[]) {
    if (o.effective_to !== null && o.effective_to < from) continue;
    const change = o.effective_from === from ? { active: false } : { effective_to: dayBefore(from) };
    const upd = await db.from("gl_payroll_allocations").update(change).eq("id", o.id);
    if (upd.error) return { ok: false, message: halfSaved(upd.error.message) };
  }
  return { ok: true };
}

const halfSaved = (why: string) =>
  `The new split was saved but the old one could not be ended (${why}). Payroll will not post until this is fixed. Press Save again.`;
