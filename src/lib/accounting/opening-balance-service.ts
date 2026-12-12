import "server-only";

/**
 * src/lib/accounting/opening-balance-service.ts   (BK8, bible I-02 / I-05)
 *
 * The opening balance worksheet doors. The table (0176) and its two
 * functions have existed since the start; nothing in the app could write a
 * row or press the button. These are thin wires:
 *
 *   stageOpeningRow   -> insert into gl_opening_balances (status 'staged').
 *                        The row trigger and CHECKs validate account, evidence
 *                        and amount; a frozen (posted) worksheet refuses edits.
 *   excludeOpeningRow -> status 'excluded' with a reason (>= 3 chars).
 *   deleteStagedRow   -> removes a STAGED row only (never a posted one; the
 *                        gl_ob_frozen trigger refuses that anyway).
 *   blessOpeningBalances       -> rpc gl_bless_opening_balances (owner, idempotent:
 *                                 a second press returns the original journal).
 *   closeOpeningBalanceEquity  -> rpc gl_close_opening_balance_equity.
 *
 * Session client (RLS: is_owner()) so the database is the gate, not this file.
 */

import { createBooksClient } from "@/lib/supabase/books-client";

export type ObResult = { ok: true; message: string } | { ok: false; message: string };

function msg(e: { message?: string } | null | undefined): string {
  return (e?.message ?? "unknown error").replace(/^GL_[A-Z_]+:\s*/, "");
}

async function entityId(code: string): Promise<string | null> {
  const db = await createBooksClient();
  const { data } = await db.from("gl_entities").select("id").eq("code", code).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

export type StageInput = {
  entityCode: string;
  accountCode: string;
  amountCents: number; // signed: positive = debit balance
  evidenceKind: string;
  evidenceRef: string;
  evidenceNote: string | null;
  userId: string | null;
};

export async function stageOpeningRow(i: StageInput): Promise<ObResult> {
  if (!Number.isInteger(i.amountCents) || i.amountCents === 0) {
    return { ok: false, message: "Enter a non-zero amount (debit positive, credit negative)." };
  }
  const id = await entityId(i.entityCode);
  if (!id) return { ok: false, message: `There is no set of books called ${i.entityCode}.` };
  const db = await createBooksClient();
  const { error } = await db.from("gl_opening_balances").insert({
    entity_id: id,
    account_code: i.accountCode.trim(),
    amount_cents: i.amountCents,
    evidence_kind: i.evidenceKind,
    evidence_ref: i.evidenceRef.trim(),
    evidence_note: i.evidenceNote,
    status: "staged",
    prepared_by: i.userId,
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: `Staged ${i.accountCode}.` };
}

export async function excludeOpeningRow(rowId: string, reason: string): Promise<ObResult> {
  if (reason.trim().length < 3) return { ok: false, message: "Give a reason (3+ characters)." };
  const db = await createBooksClient();
  const { error } = await db
    .from("gl_opening_balances")
    .update({ status: "excluded", exclusion_reason: reason.trim() })
    .eq("id", rowId)
    .eq("status", "staged");
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Row excluded." };
}

export async function deleteStagedRow(rowId: string): Promise<ObResult> {
  const db = await createBooksClient();
  const { error } = await db
    .from("gl_opening_balances")
    .delete()
    .eq("id", rowId)
    .in("status", ["staged", "excluded"]);
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: "Row removed." };
}

function outcome(data: unknown, fallback: string): string {
  const d = (data ?? {}) as { message?: string; outcome?: string };
  return d.message ?? d.outcome ?? fallback;
}

export async function blessOpeningBalances(entityCode: string, memo: string | null): Promise<ObResult> {
  const db = await createBooksClient();
  const { data, error } = await db.rpc("gl_bless_opening_balances", {
    p_entity_code: entityCode,
    p_memo: memo,
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: outcome(data, "Opening balances posted.") };
}

export async function closeOpeningBalanceEquity(entityCode: string, memo: string | null): Promise<ObResult> {
  const db = await createBooksClient();
  const { data, error } = await db.rpc("gl_close_opening_balance_equity", {
    p_entity_code: entityCode,
    p_memo: memo,
  });
  if (error) return { ok: false, message: msg(error) };
  return { ok: true, message: outcome(data, "Opening Balance Equity closed.") };
}
