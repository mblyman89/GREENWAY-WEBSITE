/**
 * src/lib/accounting/payroll-void-service.ts   (GW-143)   SERVER-ONLY
 *
 * Undo a payroll nobody was paid from. The rules are in payroll-void-core.ts.
 *
 * The run is marked void LAST. Every step before it can be done twice without
 * harm, so if one fails the owner presses the button again and it carries on.
 * The bank file goes first: nothing may be undone while money can still leave.
 */
import "server-only";

import { requireStaff } from "@/lib/auth/session";
import { voidAchFile } from "@/lib/payments/ach-file-ledger-store";
import { releaseSickLeave } from "@/lib/payroll/pay-run-sick-store";
import { reopenTabs } from "@/lib/payroll/pay-run-tabs-store";
import { loadPayrollOwing } from "@/lib/payroll/payroll-payment-store";
import { checkPayrollVoid, quarterOf } from "@/lib/payroll/payroll-void-core";
import { loadRunsInBooks } from "@/lib/payroll/runs-in-books-store";
import { rebuildYtdFromLines } from "@/lib/payroll/ytd-store";
import { pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createBooksClient } from "@/lib/supabase/books-client";
import { approveAndPostJournal, discardDraft } from "./approval-service";
import { canReadBooks } from "./books-view-core";
import { explainGlRefusal } from "./gl-refusal-core";

export type VoidPayrollResult = { readonly ok: boolean; readonly message: string; readonly payDate?: string };

type Step = { readonly ok: true } | { readonly ok: false; readonly message: string };

/** Take the entry out of the books: throw away a draft, reverse a posted one. */
async function undoEntry(journalId: string | null, reason: string): Promise<Step> {
  if (journalId === null) return { ok: true };
  const books = await createBooksClient();
  const { data, error } = await books.from("gl_journals").select("status").eq("id", journalId).maybeSingle();
  if (error) return { ok: false, message: error.message };
  const status = (data as { status: string } | null)?.status;
  if (status === undefined) return { ok: false, message: "the entry could not be found" };
  if (status === "reversed") return { ok: true };
  if (status === "draft") {
    const gone = await discardDraft(journalId, reason);
    return gone.ok ? { ok: true } : { ok: false, message: gone.message };
  }
  // A second press returns the reversal already waiting, so it is never made twice.
  const made = await books.rpc("gl_reverse_journal", { p_journal_id: journalId, p_reason: reason });
  if (made.error) {
    const why = explainGlRefusal(made.error);
    return { ok: false, message: `${why.title} ${why.whatToDo}` };
  }
  const posted = await approveAndPostJournal(String(made.data), "Payroll voided");
  return posted.ok ? { ok: true } : { ok: false, message: posted.message };
}

export async function voidPayrollRun(input: { readonly runId: string; readonly reason: string; readonly nobodyPaid: boolean }): Promise<VoidPayrollResult> {
  const no = (message: string): VoidPayrollResult => ({ ok: false, message });
  const session = await requireStaff();
  if (!canReadBooks(session.profile.role)) return no("Only the owner can void a payroll. Nothing was changed.");
  const actorId = session.profile.id;
  const db = createSupabaseAdminClient();

  const found = await db.from("payroll_runs").select("id, pay_date, status, gl_journal_id").eq("id", input.runId).maybeSingle();
  if (found.error) return no(`The payroll could not be read: ${found.error.message}. Nothing was changed.`);
  if (!found.data) return no("That payroll was not found. Reload the page.");
  const run = found.data as { id: string; pay_date: string; status: string; gl_journal_id: string | null };
  const year = Number(run.pay_date.slice(0, 4));
  const q = quarterOf(run.pay_date);

  const [file, owing, books, filed, periods, people] = await Promise.all([
    db.from("ach_files").select("id, status").eq("kind", "payroll").eq("source_id", run.id).neq("status", "voided").maybeSingle(),
    loadPayrollOwing(pacificToday(), db),
    loadRunsInBooks(db, run.pay_date, `${year}-12-31`),
    db.from("filed_form_941_totals").select("id").eq("tax_year", q.year).eq("quarter", q.quarter).limit(1),
    db.from("pay_periods").select("id").eq("pay_date", run.pay_date),
    db.from("payroll_run_lines").select("employee_id").eq("run_id", run.id).order("id", { ascending: true }).range(0, 999),
  ]);
  const unread =
    file.error?.message ?? (owing.ok ? null : owing.error) ?? (books.ok ? null : books.error) ?? filed.error?.message ?? periods.error?.message ?? people.error?.message ?? null;
  if (unread !== null || !owing.ok || !books.ok) return no(`Not everything could be checked, so nothing was changed: ${unread}`);

  const inBooks = books.value.counted.some((r) => r.id === run.id);
  const live = file.data as { id: string; status: string } | null;
  const check = checkPayrollVoid({
    reason: input.reason,
    nobodyPaid: input.nobodyPaid,
    runStatus: run.status,
    payDate: run.pay_date,
    fileStatus: live?.status ?? null,
    paymentsRecorded: inBooks ? owing.value.payments.filter((p) => p.target === run.pay_date).length : 0,
    laterPaydaysInBooks: inBooks ? [...new Set(books.value.counted.filter((r) => r.pay_date > run.pay_date).map((r) => r.pay_date))] : [],
    quarterFiled: inBooks && (filed.data ?? []).length > 0,
  });
  if (!check.ok) return check;

  const stopped = (what: string, why: string) => no(`${what}: ${why} The payroll is not void yet. Fix that and press Void again: it carries on from here and does nothing twice.`);

  if (live !== null) {
    const f = await voidAchFile({ fileId: live.id, actorId, reason: check.reason });
    if (!f.ok) return stopped("The bank file could not be voided", f.error);
  }
  const entry = await undoEntry(run.gl_journal_id, check.reason);
  if (!entry.ok) return stopped("The entry in the books could not be undone", entry.message);

  // Another run for the same payday may be the real one. What it took stays taken.
  const otherRun = books.value.counted.some((r) => r.pay_date === run.pay_date && r.id !== run.id);
  if (!otherRun) {
    for (const p of (periods.data ?? []) as { id: string }[]) {
      const sick = await releaseSickLeave(p.id);
      if (!sick.ok) return stopped("The sick leave could not be given back", sick.message);
      const tabs = await reopenTabs(p.id);
      if (!tabs.ok) return stopped("The staff tabs could not be opened again", tabs.message);
    }
  }
  const ids = [...new Set(((people.data ?? []) as { employee_id: string | null }[]).flatMap((l) => (l.employee_id === null ? [] : [l.employee_id])))];
  const ytd = await rebuildYtdFromLines(ids, year);
  if (!ytd.ok) return stopped("The year-to-date totals could not be updated", ytd.message);

  const marked = await db.from("payroll_runs").update({ status: "void", updated_by: actorId }).eq("id", run.id).select("id");
  if (marked.error || (marked.data ?? []).length !== 1) return stopped("The payroll could not be marked void", marked.error?.message ?? "no row changed.");
  return {
    ok: true,
    payDate: run.pay_date,
    message: "This payroll is void. It is out of the books, the tax returns and the year-to-date totals, and its sick days and staff tabs are open again. To pay this payday, fix what was wrong, then post it again from Accounting, Pay Run.",
  };
}
