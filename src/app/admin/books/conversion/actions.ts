"use server";

/**
 * BK8 (I-02 / I-05): the opening balance worksheet doors. Owner-only and
 * audited; the database (0176 triggers, CHECKs, is_owner RLS and the two
 * security-definer functions) does the real validation.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/atm/atm-core";
import {
  stageOpeningRow,
  excludeOpeningRow,
  deleteStagedRow,
  blessOpeningBalances,
  closeOpeningBalanceEquity,
  approveOpeningInventory,
} from "@/lib/accounting/opening-balance-service";
import { runYearEndStep } from "@/lib/accounting/year-end-step-service";

const BASE = "/admin/books/conversion";

function back(entity: string, ok: boolean, message: string): never {
  redirect(`${BASE}?entity=${encodeURIComponent(entity)}&${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function stageOpeningRowAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  const cents = dollarsToCents(String(fd.get("amount") ?? ""));
  const side = String(fd.get("side") ?? "debit");
  const signed = cents == null ? 0 : side === "credit" ? -Math.abs(cents) : Math.abs(cents);
  const r = await stageOpeningRow({
    entityCode: entity,
    accountCode: String(fd.get("account_code") ?? ""),
    amountCents: signed,
    evidenceKind: String(fd.get("evidence_kind") ?? "sage_trial_balance"),
    evidenceRef: String(fd.get("evidence_ref") ?? ""),
    evidenceNote: String(fd.get("evidence_note") ?? "").trim() || null,
    userId: session.userId,
  });
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.opening.stage", entityType: "gl_opening_balances", entityId: entity, after: { ok: r.ok, account: fd.get("account_code"), cents: signed } });
  revalidatePath(BASE);
  back(entity, r.ok, r.message);
}

export async function excludeOpeningRowAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  const id = String(fd.get("row_id") ?? "");
  const reason = String(fd.get("reason") ?? "");
  const r = await excludeOpeningRow(id, reason);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.opening.exclude", entityType: "gl_opening_balances", entityId: id, after: { ok: r.ok, reason } });
  revalidatePath(BASE);
  back(entity, r.ok, r.message);
}

export async function deleteOpeningRowAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  const id = String(fd.get("row_id") ?? "");
  const r = await deleteStagedRow(id);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.opening.delete", entityType: "gl_opening_balances", entityId: id, after: { ok: r.ok } });
  revalidatePath(BASE);
  back(entity, r.ok, r.message);
}

export async function blessOpeningBalancesAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  if (String(fd.get("confirm") ?? "") !== "POST") {
    back(entity, false, "Type POST to confirm. Opening balances cannot be edited after this.");
  }
  const memo = String(fd.get("memo") ?? "").trim() || null;
  const r = await blessOpeningBalances(entity, memo);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.opening.bless", entityType: "gl_opening_balances", entityId: entity, after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  revalidatePath("/admin/books/trial-balance");
  back(entity, r.ok, r.message);
}

export async function closeOpeningEquityAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  const memo = String(fd.get("memo") ?? "").trim() || null;
  const r = await closeOpeningBalanceEquity(entity, memo);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.opening.close_equity", entityType: "gl_opening_balances", entityId: entity, after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  back(entity, r.ok, r.message);
}

/**
 * BA-2. Owner, verbatim: "Can you build it so I can just approve the beginning
 * inventory balances and they move into the correct places in the books?"
 * Stages the shelf the system holds as 200xx rows plus the 40400 credit. It
 * never posts: Bless is still the only door to the journal. Typed APPROVE.
 */
export async function approveOpeningInventoryAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  if (String(fd.get("confirm") ?? "").trim().toUpperCase() !== "APPROVE") {
    back(entity, false, "Type APPROVE to stage the opening inventory.");
  }
  const r = await approveOpeningInventory(entity, session.userId);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.opening.approve_inventory", entityType: "gl_opening_balances", entityId: entity, after: { ok: r.ok, stagedCents: r.stagedCents ?? null, message: r.message } });
  revalidatePath(BASE);
  back(entity, r.ok, r.message);
}


/** GW-134: start the 2027 books. The database checks the owner, the date and the words again. */
export async function yearEndStepAction(fd: FormData) {
  const session = await requireBooksAccess();
  const entity = String(fd.get("entity") ?? "greenway");
  const r = await runYearEndStep(String(fd.get("confirm") ?? ""));
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.year_end.step", entityType: "gl_year_end_runs", entityId: "2027-01-01", after: { ok: r.ok, message: r.message } });
  revalidatePath("/admin/books", "layout");
  back(entity, r.ok, r.message);
}
