import "server-only";

/**
 * src/lib/accounting/staff-tab-posting-service.ts   (GW-091)
 *
 * Books a staff tab: read the tab, ask staff-tab-journal-core.ts, submit a DRAFT.
 * The owner approves it on Waiting to Post like any other entry.
 *
 * 12100 is only ever credited for a tab it was debited with, so a tab whose sale
 * went to till cash (sold before GW-091) is moved to 12100 first.
 *
 * A failed entry never undoes the tab: the cash really changed hands. The screen
 * says so and "Post to the books" retries. The source ref makes a retry safe.
 */
import { practiceEntries } from "@/lib/accounting/books-start";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { chunkedIn } from "@/lib/supabase/chunked-in";
import { submitJournal } from "@/lib/accounting/posting-service";
import { EMPLOYEE_TAB_ACCOUNT, TILL_ACCOUNT } from "@/lib/accounting/sale-journal-core";
import { buildTabEntry, tabSourceRef, type TabEntryKind } from "@/lib/accounting/staff-tab-journal-core";
import { VOIDED_TAB_NOTE } from "@/lib/pos/employee-loan-core";
import { pacificDayKey } from "@/lib/reports/timezone";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type TabPostOutcome =
  | { kind: "posted"; duplicate: boolean; message: string }
  | { kind: "none"; message: string }
  | { kind: "failed"; code: string; message: string };

type LoanRow = {
  id: string;
  employee_id: string;
  order_id: string | null;
  amount_minor: number;
  status: string;
  taken_at: string;
  settled_at: string | null;
  settle_note: string | null;
};

/** What the books say about one tab. */
export type TabBooks = {
  /** "receivable" = 12100 was debited; "till" = the old way, counted as till cash; "none" = its sale is not in the books. */
  sale: "receivable" | "till" | "none";
  /** The settling entry exists (draft or posted). */
  settled: boolean;
};

type JournalRow = { id: string; source_ref: string; gl_journal_lines: { amount_cents: number | string; gl_accounts: { code: string } | { code: string }[] | null }[] };

/** Read what the books hold for these tabs. Throws on a failed read, never guesses. */
export async function readTabBooks(admin: Admin, loans: readonly Pick<LoanRow, "id" | "order_id">[]): Promise<Map<string, TabBooks>> {
  const refs = loans.flatMap((l) => [
    ...(l.order_id ? [l.order_id] : []),
    ...(["owed", "paid", "forgiven"] as const).map((k) => tabSourceRef(l.id, k)),
  ]);
  const rows = await chunkedIn(refs, async (chunk) => {
    const { data, error } = await admin
      .from("gl_journals")
      .select("id, source_ref, gl_journal_lines(amount_cents, gl_accounts!inner(code))")
      .in("source_ref", chunk)
      .in("status", ["draft", "posted"]);
    if (error) throw new Error(`The books could not be read: ${error.message}`);
    return (data ?? []) as unknown as JournalRow[];
  });
  const byRef = new Map(rows.map((r) => [r.source_ref, r]));
  // GW-134: a 2026 tab settled in 2027 was opened by an entry now in the archive.
  for (const p of await practiceEntries(admin, refs.filter((r) => !byRef.has(r)))) {
    byRef.set(p.source_ref, { source_ref: p.source_ref, gl_journal_lines: p.lines.map((l) => ({ amount_cents: l.amount_cents, gl_accounts: { code: l.account_code } })) } as unknown as JournalRow);
  }
  const debits = (r: JournalRow | undefined, code: string) =>
    (r?.gl_journal_lines ?? []).some((l) => {
      const a = Array.isArray(l.gl_accounts) ? l.gl_accounts[0] : l.gl_accounts;
      return a?.code === code && Number(l.amount_cents) > 0;
    });
  const out = new Map<string, TabBooks>();
  for (const l of loans) {
    const sale = l.order_id ? byRef.get(l.order_id) : undefined;
    const moved = byRef.has(tabSourceRef(l.id, "owed"));
    out.set(l.id, {
      sale: moved || debits(sale, EMPLOYEE_TAB_ACCOUNT) ? "receivable" : debits(sale, TILL_ACCOUNT) ? "till" : "none",
      settled: byRef.has(tabSourceRef(l.id, "paid")) || byRef.has(tabSourceRef(l.id, "forgiven")),
    });
  }
  return out;
}

async function submit(admin: Admin, loan: LoanRow, name: string, kind: TabEntryKind, day: string): Promise<TabPostOutcome> {
  const built = buildTabEntry({ kind, loanId: loan.id, employeeName: name, amountCents: Number(loan.amount_minor), day });
  if (built.kind !== "journal") return { kind: "failed", code: built.code, message: built.explanation };
  const r = await submitJournal(
    {
      entityCode: built.journal.entityCode,
      journalDate: built.journal.journalDate,
      sourceKind: built.journal.sourceKind,
      sourceRef: tabSourceRef(loan.id, kind),
      memo: built.journal.memo ?? "",
      lines: built.journal.lines.map((l) => ({ accountCode: l.accountCode, amountCents: l.amountCents, costClass: l.costClass, description: l.description ?? undefined })),
      // autoPost NOT set: the owner approves it on Waiting to Post.
    },
    admin,
  );
  if (!r.ok) return { kind: "failed", code: r.code ?? "GL_REFUSED", message: r.message };
  const duplicate = r.outcome === "duplicate";
  return { kind: "posted", duplicate, message: duplicate ? "Already in the books, not booked twice." : `${built.explanation} The entry waits for you on Waiting to Post.` };
}

/**
 * Bring one tab's entries up to date: what is owed, then how it was settled.
 * Safe to press again.
 */
export async function postTab(loanId: string, client?: Admin): Promise<TabPostOutcome> {
  if (!client && !isSupabaseServiceConfigured) return { kind: "failed", code: "NOT_CONFIGURED", message: "The database is not configured, so nothing was posted." };
  const admin = client ?? createSupabaseAdminClient();
  try {
    const { data, error } = await admin
      .from("employee_product_loans")
      .select("id, employee_id, order_id, amount_minor, status, taken_at, settled_at, settle_note")
      .eq("id", loanId)
      .maybeSingle();
    if (error) return { kind: "failed", code: "READ_FAILED", message: `The tab could not be read: ${error.message}` };
    const loan = data as LoanRow | null;
    if (!loan) return { kind: "failed", code: "TAB_NOT_FOUND", message: "That tab was not found. Nothing was posted." };
    const [books, emp] = await Promise.all([
      readTabBooks(admin, [loan]),
      admin.from("employees").select("full_name").eq("id", loan.employee_id).maybeSingle(),
    ]);
    if (emp.error) return { kind: "failed", code: "READ_FAILED", message: `The employee could not be read: ${emp.error.message}` };
    const name = ((emp.data as { full_name: string | null } | null)?.full_name ?? "").trim();
    const b = books.get(loan.id)!;
    const settledHere = loan.status === "paid" || (loan.status === "forgiven" && !(loan.settle_note ?? "").startsWith(VOIDED_TAB_NOTE));

    if (b.sale === "none") {
      return { kind: "none", message: "The sale behind this tab is not in the books (it is from before the books start, or it is on Sales not in the books), so there is nothing to clear." };
    }
    if (b.sale === "till") {
      // Already paid in cash the old way: the sale counted it as till cash, and cash did come in.
      if (loan.status === "paid") return { kind: "none", message: "This sale was booked as till cash and the cash has since come in, so nothing more is needed." };
      const moved = await submit(admin, loan, name, "owed", pacificDayKey(loan.taken_at));
      if (moved.kind === "failed" || !settledHere) return moved;
    }
    if (!settledHere) return { kind: "none", message: "This tab is already in the books as money owed to the store." };
    return await submit(admin, loan, name, loan.status as "paid" | "forgiven", pacificDayKey(loan.settled_at ?? loan.taken_at));
  } catch (err) {
    return { kind: "failed", code: "READ_FAILED", message: err instanceof Error ? err.message : String(err) };
  }
}

/** One sentence for the banner. */
export function describeTabPost(o: TabPostOutcome): string {
  return o.kind === "failed" ? `NOT IN THE BOOKS: ${o.message} The tab itself is saved; press "Post to the books" to try again.` : o.message;
}
