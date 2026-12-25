/**
 * src/app/admin/books/drafts/actions.ts   (slice books-85, closes D-67)
 *
 * The one server action behind the Post button.
 *
 * It trusts nothing the browser sends except the journal id, and even that is
 * re-read from the database before anything happens. The permission check, the
 * approval decision and the posting rules all live server-side in
 * approval-service.ts / approval-core.ts and in the database itself; this file
 * is a thin wire, deliberately.
 *
 * Errors are RETURNED, never thrown. A thrown error here would replace the
 * refusal sentence — which is the whole point of the control — with an error
 * boundary that says nothing useful.
 */

"use server";

import { revalidatePath } from "next/cache";

import {
  approveAndPostJournal,
  discardDraft,
  type ApprovalResult,
  type DiscardResult,
} from "@/lib/accounting/approval-service";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { draftRefundsForDay, type RefundDraftOutcome } from "@/lib/accounting/refund-posting-service";
import { recordAudit } from "@/lib/auth/audit";
import { sanitizeBulkIds, summarizeBulk, type BulkItem } from "@/lib/accounting/draft-queue-core";

/**
 * P2 (bible 16 §16.7): approve the ticked drafts in one click — Sage Intacct's
 * bulk approve. It is NOT a shortcut around the guards: each id goes through
 * approveAndPostJournal exactly as the single button does, one at a time, so
 * period, balance, policy and self-approval checks all still fire per entry.
 * Rule 3 is untouched: nothing here is auto-posted; a human ticked each row.
 */
export async function bulkPostDraftsAction(rawIds: unknown): Promise<{
  posted: number;
  refused: number;
  message: string;
  reasons: { code: string; count: number; example: string }[];
}> {
  const session = await requireBooksAccess();
  const ids = sanitizeBulkIds(rawIds);
  const items: BulkItem[] = [];
  for (const id of ids) {
    try {
      const r = await approveAndPostJournal(id, "bulk approve (Waiting to Post)");
      // Its other half, earlier in this list, already posted it (GW-114).
      const withPartner = !r.ok && r.code === "GL_ALREADY_POSTED" && items.some((i) => i.ok);
      items.push({ journalId: id, ok: r.ok || withPartner, code: r.code, message: r.message });
    } catch (err) {
      items.push({ journalId: id, ok: false, code: "POST_FAILED", message: err instanceof Error ? err.message : String(err) });
    }
  }
  const summary = summarizeBulk(items);
  await recordAudit({
    actorId: session.userId,
    actorEmail: null,
    action: "books.drafts.bulk_post",
    entityType: "gl_journal",
    entityId: null,
    after: {
      requested: ids.length,
      posted: summary.posted,
      refused: summary.refused,
      postedIds: items.filter((i) => i.ok).map((i) => i.journalId),
      reasons: summary.reasons.map((r) => `${r.code}×${r.count}`),
    },
  });
  if (summary.posted > 0) {
    revalidatePath("/admin/books/drafts");
    revalidatePath("/admin/books/ledger");
  }
  return summary;
}

export async function postDraftAction(
  journalId: string,
  note?: string,
): Promise<ApprovalResult> {
  try {
    const result = await approveAndPostJournal(journalId, note);
    if (result.ok) {
      // The draft has left the queue and the ledger has grown, so both screens
      // are now stale.
      revalidatePath("/admin/books/drafts");
      revalidatePath("/admin/books/ledger");
    }
    return result;
  } catch (err) {
    return {
      ok: false,
      code: "POST_FAILED",
      message:
        "Couldn't post that just now, and the reason is not one the books recognise: " +
        (err instanceof Error ? err.message : String(err)) +
        " Nothing was posted. Try again, and if it keeps happening do not work around it.",
      journalNo: null,
    };
  }
}

/**
 * BA-15: throw a wrong draft away, with a reason. The database refuses anything
 * posted and keeps a full copy in its own append-only audit trail; the row
 * below is the back-office activity log's line about it.
 */
export async function discardDraftAction(journalId: string, reason: string): Promise<DiscardResult> {
  const session = await requireBooksAccess();
  let result: DiscardResult;
  try {
    result = await discardDraft(String(journalId ?? ""), reason);
  } catch (err) {
    result = {
      ok: false,
      code: "DISCARD_FAILED",
      message: `The draft could not be discarded: ${err instanceof Error ? err.message : String(err)} Reload the list to see whether it is still there.`,
      journalIds: [],
      remake: null,
    };
  }
  await recordAudit({
    actorId: session.userId,
    actorEmail: null,
    action: result.ok ? "books.drafts.discarded" : "books.drafts.discard_refused",
    entityType: "gl_journal",
    entityId: journalId || null,
    after: { reason: String(reason ?? "").slice(0, 500), code: result.code, journalIds: [...result.journalIds] },
  });
  if (result.ok) {
    revalidatePath("/admin/books/drafts");
    revalidatePath("/admin/books/health");
  }
  return result;
}

/**
 * Fix Phase 2.8 (G-48 · F-15-14). THE REFUND DOOR.
 *
 * G-48, verbatim: "a daily draft journal for customer refunds (debit 50910
 * Returns & Refunds and the tax liabilities as applicable, credit cash)
 * awaiting owner approval". Owner basis books-23: "Anything accounting,
 * bookkeeping, taxes, finance, should be hard gated to me only."
 *
 * The owner gate runs BEFORE anything is read. The service only drafts
 * (no autoPost); the entry then waits in the list below for Post.
 */
export async function draftRefundsAction(businessDay: string): Promise<RefundDraftOutcome> {
  const session = await requireBooksAccess();
  const day = (businessDay ?? "").trim();
  let outcome: RefundDraftOutcome;
  try {
    outcome = await draftRefundsForDay(day);
  } catch (err) {
    outcome = {
      kind: "failed",
      businessDay: day,
      code: "REFUND_DRAFT_FAILED",
      message: `The refunds could not be drafted: ${err instanceof Error ? err.message : String(err)}. Nothing was written.`,
    };
  }
  await recordAudit({
    actorId: session.userId,
    actorEmail: null,
    action: "books.refunds.drafted",
    entityType: "business_day",
    entityId: day || null,
    after: {
      kind: outcome.kind,
      code: outcome.kind === "drafted" ? (outcome.duplicate ? "DUPLICATE" : "DRAFTED") : outcome.code,
      journalId: outcome.kind === "drafted" ? outcome.journalId : null,
      refundCents: outcome.kind === "drafted" ? outcome.totals.refundCents : null,
      // Fix Phase 2.8b: the cost-back entry's own result.
      cogsKind: outcome.cogs?.kind ?? null,
      cogsCode:
        outcome.cogs?.kind === "drafted"
          ? outcome.cogs.duplicate
            ? "DUPLICATE"
            : "DRAFTED"
          : outcome.cogs?.kind === "refused" || outcome.cogs?.kind === "failed"
            ? outcome.cogs.code
            : null,
      cogsCostCents: outcome.cogs?.kind === "drafted" || outcome.cogs?.kind === "nothing" ? outcome.cogs.totals.costCents : null,
    },
  });
  if ((outcome.kind === "drafted" && !outcome.duplicate) || (outcome.cogs?.kind === "drafted" && !outcome.cogs.duplicate)) {
    revalidatePath("/admin/books/drafts");
  }
  return outcome;
}
