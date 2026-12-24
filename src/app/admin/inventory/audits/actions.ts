"use server";

/**
 * src/app/admin/inventory/audits/actions.ts   (slice books-12)
 *
 * THE WRITE PATH FOR THE AUDITING HUB.
 *
 * ---------------------------------------------------------------------------
 * THE ONE RULE THAT SHAPES THIS WHOLE FILE
 * ---------------------------------------------------------------------------
 * These actions do not decide anything. Every question of "is this allowed" is
 * already answered by the pure cores (`canMoveStatus`, `readinessOf`,
 * `gateSessionForPosting`) and re-answered by the database constraints from
 * migration 0191. This file's only job is to carry the question to the store
 * and carry the answer back to the screen WITHOUT SOFTENING IT.
 *
 * A second copy of a rule is one copy too many: the copies drift, and the one
 * that drifts is always the one the user sees.
 *
 * ---------------------------------------------------------------------------
 * WHY REFUSALS ARE REDIRECTED, NOT THROWN
 * ---------------------------------------------------------------------------
 * A thrown error becomes a stack trace or a blank page. A refusal is not a
 * crash -- it is the system working correctly and declining. Michael asked to
 * be "told why and how", so every refusal returns to the page it came from with
 * its own sentence intact, where `WhyBlockedPanel` can pair it with a remedy.
 *
 * The message is passed through verbatim. It is never replaced with "Something
 * went wrong", which is the single least useful sentence in software.
 *
 * ---------------------------------------------------------------------------
 * WHY EVERY ACTION RE-CHECKS PERMISSION
 * ---------------------------------------------------------------------------
 * A server action is a public HTTP endpoint. The page that renders the button
 * checking a permission does NOT protect the action behind it -- anyone can
 * post to the endpoint directly. `requirePermission` is therefore called inside
 * every action, not merely on the page.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import {
  createAuditSession,
  saveCountLine,
  saveLineReason,
  moveSessionStatus,
  claimCount,
  submitCount,
  cancelAudit,
  reassignCount,
} from "@/lib/inventory/audit-hub-store";
import { VARIANCE_REASONS } from "@/lib/inventory/audit-hub-guidance-core";
import { draftOwedAuditEntry, postAuditSession } from "@/lib/inventory/inventory-audit-store";
import { inventoryAccountByCategory } from "@/lib/inventory/audit-posting-accounts";
import type { AuditSessionStatus } from "@/lib/inventory/inventory-audit-post-core";
import { isImportId } from "@/lib/inventory/flagged-count-scope-core";
import { MAX_CHUNK_LOTS, MIN_CHUNK_LOTS, checkChunkLots, isCountGenerator, rotationFromSetting, type RotationState } from "@/lib/inventory/count-generators-core";
import { getRotation, saveRotation } from "@/lib/inventory/count-generators-store";
import { checkMinutesPerLot, checkSessionMinutes, lotsForMinutes } from "@/lib/inventory/count-time-core";
import { getCountPace, getOwnerMinutesPerLot, saveOwnerMinutesPerLot } from "@/lib/inventory/count-time-store";
import { pacificToday } from "@/lib/reports/timezone";
import { syncStatusesAfterAuditPost } from "@/lib/inventory/lot-count-check-store";

const HUB = "/admin/inventory/audits";

/**
 * Send a refusal back to a page as a query string.
 *
 * `code` travels alongside `message` on purpose. The message is what Michael
 * reads; the code is what `remediesForBlocker` can match on without depending
 * on prose, so re-wording a message never silently removes its remedy.
 */
function refuse(path: string, code: string, message: string): never {
  const q = new URLSearchParams({ refusalCode: code, refusal: message });
  // R14b: the path may already carry a query (audits/new?fromImport=<id>).
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q.toString()}`);
}

/** Read one required field, refusing rather than coercing a missing value. */
function requiredField(form: FormData, name: string): string {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
}

// ═══════════════════════════════════════════════════════════════════════════
// 1) PLAN AND CREATE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create an audit over an explicit list of lots.
 *
 * THE SCOPE RATIONALE IS MANDATORY, and that is not paperwork for its own sake.
 * An audit whose scope has no recorded reason cannot later be defended as
 * anything other than "we counted what we felt like counting" -- which is
 * exactly the criticism a scope is supposed to answer. Writing the reason
 * BEFORE the numbers are known is what makes the result evidence.
 */
export async function createAuditAction(form: FormData): Promise<void> {
  // books-23, owner only. Creating an audit decides what gets counted, and the
  // scope is the part a reviewer attacks first.
  //   "4, yes, I am the only one that can approve an audit and create an audit.
  //    Anything accounting, bookkeeping, taxes, finance, should be hard gated to
  //    me only."  -- Michael, books-23
  // inventory.manage would have included manager.
  const session = await requirePermission("inventory.audit");

  const label = requiredField(form, "label");
  const scopeRationale = requiredField(form, "scopeRationale");
  const lotIds = form.getAll("lotId").filter((v): v is string => typeof v === "string");
  // R14b: a flagged-products count (audits/new?fromImport=<id>) bounces a
  // refusal back to the same flagged scope. Validated as a UUID first, so the
  // value can never smuggle another path or query into the redirect.
  const fromImportRaw = form.get("fromImport");
  // G-40: a generator tab bounces a refusal back to the same tab (allow-listed name only).
  const genRaw = form.get("gen");
  const gen = isCountGenerator(genRaw) && genRaw !== "due" ? genRaw : null;
  const newPath = isImportId(fromImportRaw)
    ? `${HUB}/new?fromImport=${fromImportRaw.trim()}`
    : gen
      ? `${HUB}/new?gen=${gen}`
      : `${HUB}/new`;

  if (scopeRationale.length < 10) {
    refuse(
      newPath,
      "SCOPE_RATIONALE_TOO_THIN",
      "Write one honest sentence about why THESE lots. 'Highest value and longest since " +
        "counted' is enough. The reason is what separates an audit from a spot check, and " +
        "it has to be written down before the numbers are known to be worth anything.",
    );
  }

  const result = await createAuditSession({ label, lotIds, scopeRationale });
  if (!result.ok) {
    refuse(newPath, result.refusal.code, result.refusal.message);
  }

  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.create",
    entityType: "inventory_audit_sessions",
    entityId: result.data.sessionId,
    after: { label, lots: lotIds.length, scopeRationale, ...(gen ? { generator: gen } : {}) },
  });

  // G-40: a vendor-of-the-day count moves the rotation on to the next chunk /
  // vendor and records today, so the cockpit stops reminding. Best-effort: the
  // count exists either way, and a failed save only means the same vendor is
  // proposed again tomorrow (it can never lose a count).
  if (gen === "vendor") {
    await advanceRotation(form, session.profile.id, { lastPlannedOn: pacificToday(), lastPlannedLabel: label.slice(0, 200) });
  }

  revalidatePath(HUB);
  redirect(`${HUB}/${result.data.sessionId}`);
}

/** Read the next pointer the planner proposed (hidden fields) and save it, sanitised. */
async function advanceRotation(
  form: FormData,
  byId: string,
  extra: Partial<Pick<RotationState, "lastPlannedOn" | "lastPlannedLabel">> = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const current = await getRotation();
  const next = rotationFromSetting({
    ...current,
    vendorId: requiredField(form, "nextVendorId"),
    vendorKey: requiredField(form, "nextVendorKey"),
    vendorName: requiredField(form, "nextVendorName"),
    chunk: Number(requiredField(form, "nextChunk")),
    ...extra,
  });
  return saveRotation(next, byId);
}

/**
 * G-40: the owner sets how many lots a vendor-of-the-day count holds. A big
 * vendor is split into counts of about this size (whole products only).
 */
export async function saveRotationSettingsAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.audit");
  const back = `${HUB}/new?gen=vendor`;
  // Fix Phase 4.5c: the size can be given in MINUTES of counting time; it is
  // turned into lots at the pace the planner shows (count-time-core), and
  // lots stay the stored unit.
  const minutesRaw = String(form.get("chunkMinutes") ?? "").trim();
  let fromMinutes: number | null = null;
  if (minutesRaw) {
    const m = checkSessionMinutes(minutesRaw);
    if (!m.ok) refuse(back, "CHUNK_MINUTES_INVALID", `${m.message} Nothing was saved.`);
    fromMinutes = m.value;
  }
  const pace = fromMinutes === null ? null : await getCountPace();
  const checked = fromMinutes !== null && pace
    ? checkChunkLots(lotsForMinutes(fromMinutes, pace, MIN_CHUNK_LOTS, MAX_CHUNK_LOTS))
    : checkChunkLots(form.get("chunkLots"));
  if (!checked.ok) refuse(back, "CHUNK_LOTS_INVALID", checked.message);
  const current = await getRotation();
  // A new size re-cuts the chunks, so the vendor restarts at its first part.
  const saved = await saveRotation({ ...current, chunkLots: checked.value, chunk: 0 }, session.profile.id);
  if (!saved.ok) refuse(back, "ROTATION_SAVE_FAILED", `The size was not saved: ${saved.error}`);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.rotation_chunk_size",
    entityType: "site_settings",
    entityId: "count_vendor_rotation",
    before: { chunkLots: current.chunkLots },
    after: fromMinutes !== null && pace
      ? { chunkLots: checked.value, fromMinutes, minutesPerLot: pace.minutesPerLot, paceSource: pace.source }
      : { chunkLots: checked.value },
  });
  revalidatePath(`${HUB}/new`);
  redirect(back);
}

/** Fix Phase 4.5c: the owner's minutes-per-lot, used until counts are measured. */
export async function saveCountPaceAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.audit");
  const back = `${HUB}/new?gen=vendor`;
  const checked = checkMinutesPerLot(form.get("minutesPerLot"));
  if (!checked.ok) refuse(back, "PACE_INVALID", checked.message);
  const before = await getOwnerMinutesPerLot();
  const saved = await saveOwnerMinutesPerLot(checked.value, session.profile.id);
  if (!saved.ok) refuse(back, "PACE_SAVE_FAILED", `The pace was not saved: ${saved.error}`);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.count_pace",
    entityType: "site_settings",
    entityId: "count_pace",
    before: { minutesPerLot: before },
    after: { minutesPerLot: checked.value },
  });
  revalidatePath(`${HUB}/new`);
  revalidatePath(`${HUB}/full-count`);
  redirect(back);
}

/** G-40: skip today's vendor (or chunk) without creating a count. */
export async function skipVendorAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.audit");
  const back = `${HUB}/new?gen=vendor`;
  const before = await getRotation();
  const saved = await advanceRotation(form, session.profile.id);
  if (!saved.ok) refuse(back, "ROTATION_SAVE_FAILED", `The rotation did not move: ${saved.error}`);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.rotation_skip",
    entityType: "site_settings",
    entityId: "count_vendor_rotation",
    before: { vendorName: before.vendorName, chunk: before.chunk },
    after: { vendorName: requiredField(form, "nextVendorName"), chunk: Number(requiredField(form, "nextChunk")) },
  });
  revalidatePath(`${HUB}/new`);
  redirect(back);
}

// ═══════════════════════════════════════════════════════════════════════════
// 2) COUNT
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Record one counted quantity.
 *
 * NOTE WHAT IS NOT HERE: there is no "counted qty defaults to the system qty"
 * convenience, and no way to submit a blank as a zero. `saveCountLine` refuses
 * a negative, and a blank never reaches it at all. Blank means nobody looked;
 * zero means somebody looked and found nothing. Those are different facts and
 * the difference is the whole point of the exercise.
 */
export async function saveCountAction(form: FormData): Promise<void> {
  // books-23: counting is floor work, so this is the ONE action in this file that
  // is not owner-only.
  //   "For question 3, yes any employee can count, it should be a blind count
  //    without cost, variances, or the approve button."  -- Michael, books-23
  // What a counter can do from here is bounded by the data, not by trust: the
  // count sheet they post from carries no cost, no variance and no system
  // quantity, and this action writes a quantity and nothing else. It cannot
  // approve, cannot post, and cannot set a reason.
  const session = await requirePermission("inventory.count");

  const sessionId = requiredField(form, "sessionId");
  const lotId = requiredField(form, "lotId");
  const raw = requiredField(form, "qty");
  const captureMethod = requiredField(form, "captureMethod") === "scan" ? "scan" : "manual";
  const back = `${HUB}/${sessionId}/count`;

  if (raw === "") {
    refuse(
      back,
      "BLANK_IS_NOT_ZERO",
      "No quantity was entered. If the shelf is empty, type 0 deliberately -- that is a real " +
        "count and it is useful information. Leaving it blank tells the system nobody looked, " +
        "which is a different thing entirely.",
    );
  }

  const qty = Number(raw);
  if (!Number.isFinite(qty)) {
    refuse(
      back,
      "NOT_A_NUMBER",
      `"${raw}" is not a quantity the system can use. Enter digits only -- for grams a decimal ` +
        "like 3.5 is fine.",
    );
  }

  // Fix Phase 4.1 (G-36, D60): which count and how. A re-scan never silently
  // becomes a second count -- the sheet asks first, and sends the answer here.
  const rawTarget = requiredField(form, "target");
  const target: "count" | "recount" = rawTarget === "recount" ? "recount" : "count";
  const rawMode = requiredField(form, "mode");
  const mode: "add" | "replace" | "restart" | "third" =
    rawMode === "replace" || rawMode === "restart" || rawMode === "third" ? rawMode : "add";

  const result = await saveCountLine({
    sessionId,
    lotId,
    qty,
    captureMethod,
    target,
    mode,
  });
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }

  // Deliberately NOT recording the quantity in the audit log payload. The
  // security log is readable by more people than the count sheet is, and a
  // counter who can read back the last entered number is no longer counting
  // blind. The fact that a count happened is logged; the number is not.
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.count",
    entityType: "inventory_audit_lines",
    entityId: `${sessionId}:${lotId}`,
    after: { recorded: result.data.recorded, captureMethod, target, mode },
  });

  revalidatePath(back);
}

/**
 * Attach a reason to a variance.
 *
 * In Washington, product that disappears with no explanation is treated as a
 * SALE and taxed accordingly. "Unknown" is a legitimate answer -- sometimes it
 * is the only honest one -- but it is the most expensive answer on the list,
 * so it must be chosen deliberately rather than arrived at by leaving a box
 * empty.
 */
export async function saveReasonAction(form: FormData): Promise<void> {
  // books-23, owner only. This is not data entry, it is a TAX POSITION: the
  // reason decides whether missing product is shrink or an unreported sale. A
  // manager should not be picking that, and the comment above explains what the
  // wrong pick costs.
  const session = await requirePermission("inventory.audit");

  const sessionId = requiredField(form, "sessionId");
  const lotId = requiredField(form, "lotId");
  const reasonCode = requiredField(form, "reasonCode");
  const rawNote = requiredField(form, "reasonNote");
  const back = `${HUB}/${sessionId}`;

  if (reasonCode === "") {
    refuse(
      back,
      "MISSING_REASON",
      "Pick a reason before saving. A difference with no reason is treated by the state as a " +
        "sale you did not report.",
    );
  }

  // G-37: only the six reasons the database accepts (0326 reason_code_ck).
  if (!VARIANCE_REASONS.some((r) => r.code === reasonCode)) {
    refuse(back, "AUDIT_BAD_REASON", `"${reasonCode}" is not one of the reasons on the list. Pick one of the listed reasons.`);
  }

  const result = await saveLineReason({
    sessionId,
    lotId,
    reasonCode,
    reasonNote: rawNote === "" ? null : rawNote,
  });
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }

  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.reason",
    entityType: "inventory_audit_lines",
    entityId: `${sessionId}:${lotId}`,
    // G-37: a reason can be corrected until approval, so the old one is kept.
    before: result.data.before,
    after: { reasonCode, reasonNote: rawNote === "" ? null : rawNote },
  });

  revalidatePath(back);
}

/**
 * D56 "Only one employee per scoped count." Start counting claims the count.
 * Floor work: inventory.count. The database refuses a second claimer.
 */
export async function claimCountAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.count");
  const sessionId = requiredField(form, "sessionId");
  const back = `${HUB}/${sessionId}/count`;
  const result = await claimCount(sessionId);
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.claim",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    after: { claimedByName: result.data.claimedByName },
  });
  revalidatePath(back);
  revalidatePath("/admin/inventory/cycle-counts");
}

/**
 * D55 "pressing I'm done should sent the cycle count back to the inventory
 * audit page linking back to the one that initiated the count. It should
 * notify me in the main /admin cockpit command center."
 * The database refuses while any lot is blank (AUDIT_BLANK_LINES) and refuses
 * anyone but the claimer. After this the counts are locked.
 */
export async function finishCountAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.count");
  const sessionId = requiredField(form, "sessionId");
  const back = `${HUB}/${sessionId}/count`;
  const result = await submitCount(sessionId);
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.submit",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    after: { status: result.data.status },
  });
  revalidatePath(HUB);
  revalidatePath(`${HUB}/${sessionId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/inventory/cycle-counts");
  redirect("/admin/inventory/cycle-counts?ok=1");
}

/** G-33 req 4: cancel needs a written reason. Owner only. */
export async function cancelAuditAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.audit");
  const sessionId = requiredField(form, "sessionId");
  const reason = requiredField(form, "reason");
  const back = `${HUB}/${sessionId}`;
  if (reason.length < 5) {
    refuse(back, "AUDIT_CANCEL_REASON", "Write why this audit is being cancelled. The reason stays with the record.");
  }
  const result = await cancelAudit(sessionId, reason);
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.cancel",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    before: { status: result.data.from },
    after: { status: "cancelled", reason },
  });
  revalidatePath(HUB);
  revalidatePath(back);
  revalidatePath("/admin/inventory/cycle-counts");
}

/** D56: the owner moves a count to another person, or frees it. */
export async function reassignAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.audit");
  const sessionId = requiredField(form, "sessionId");
  const staffRaw = requiredField(form, "staffId");
  const back = `${HUB}/${sessionId}`;
  const result = await reassignCount(sessionId, staffRaw === "" ? null : staffRaw);
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.reassign",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    after: { staffId: staffRaw === "" ? null : staffRaw, claimedByName: result.data.claimedByName },
  });
  revalidatePath(back);
  revalidatePath("/admin/inventory/cycle-counts");
}

// ═══════════════════════════════════════════════════════════════════════════
// 3) MOVE THE STATUS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Advance a session.
 *
 * `approvedBy` is passed as the signed-in user and is never taken from the
 * form. A client-supplied approver id would let the browser name somebody else
 * as the person who approved an inventory adjustment, which is the exact
 * signature an auditor looks for.
 */
export async function moveStatusAction(form: FormData): Promise<void> {
  // books-23, owner only. This action approves scope and approves results, and
  // `inventory_audit_sessions` is owner-only in the database (migration 0191).
  // Gating it any wider would invite a manager into a screen the database then
  // refuses -- and the tempting "fix" for that is loosening the DATABASE.
  const session = await requirePermission("inventory.audit");

  const sessionId = requiredField(form, "sessionId");
  const to = requiredField(form, "to") as AuditSessionStatus;
  const back = `${HUB}/${sessionId}`;

  const result = await moveSessionStatus({
    sessionId,
    to,
    approvedBy: session.profile.id,
  });
  if (!result.ok) {
    refuse(back, result.refusal.code, result.refusal.message);
  }

  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.status",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    after: { status: result.data.status },
  });

  revalidatePath(HUB);
  revalidatePath(back);
}

// ═══════════════════════════════════════════════════════════════════════════
// 4) POST — the step that was missing
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Move the shelf and DRAFT the journal entry.
 *
 * ---------------------------------------------------------------------------
 * WHAT WAS WRONG BEFORE THIS EXISTED
 * ---------------------------------------------------------------------------
 * `postAuditSession` and `previewAuditPosting` have been correct, and covered by
 * mutation testing, since slice books-12. Nothing called them. The engine that
 * turns a counted difference into a journal entry was complete, tested, and
 * connected to no button in the application -- while the screen that showed an
 * approved audit told the owner:
 *
 *   "the journal entry [is] handled through the posting path, which reviews the
 *    entry with you before anything reaches the ledger"
 *
 * There was no posting path. An audit could be counted, reasoned, approved and
 * signed, and the books would never hear about it. That is the same hole the old
 * cycle-count code left, reached by a longer route.
 *
 * Michael, books-23:
 *   "letting someone cycle counts process something without a way to post it to
 *    the ledger would have been a killer. Let's make sure we correct that
 *    properly."
 *
 * This action is the wire. It is deliberately thin -- every decision it needs
 * has already been made somewhere that can be tested without a database.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS DRAFTS AND DOES NOT POST
 * ---------------------------------------------------------------------------
 *   "Yes I meant create the draft and await my approval before auto posting."
 *                                                    -- Michael, books-23, Q1
 *
 * `postAuditSession` calls `submitJournal` WITHOUT `autoPost`, so the entry
 * lands in drafts. Note what "post" means in each half of this system, because
 * the two meanings sit one function call apart:
 *
 *   posting the AUDIT   = correcting the shelf + drafting the entry  (this action)
 *   posting the JOURNAL = the owner approving that draft in the books
 *
 * The shelf move is not reversible by a second click, so it is not left pending;
 * the accounting consequence is, so it is. That asymmetry is the whole design.
 *
 * ---------------------------------------------------------------------------
 * WHERE THE ACCOUNT NUMBERS COME FROM
 * ---------------------------------------------------------------------------
 * `inventoryAccountByCategory()` derives all 21 inventory accounts from the
 * chart of accounts rather than accepting a hand-typed map. The only
 * `accountByCategory` that existed before this slice was a two-entry test
 * fixture, `{ flower: "20140", edible: "20150" }`, in which "edible" is not a
 * real category slug and 20150 is not an edible account. Had that shape been
 * copied into production, every audit would have refused ACCOUNT_UNRESOLVED for
 * a reason nobody could see. Eighteen accounts in the old Sage file were typo'd
 * "GRWNY" for "GRNWY"; a derived map cannot be typo'd.
 */
export async function postAuditAction(form: FormData): Promise<void> {
  // Owner alone. This writes to the general ledger, and the posting RPC itself
  // raises INVENTORY_AUDIT_FORBIDDEN unless is_owner() (migration 0192), so a
  // wider gate here would only invite someone into a database refusal.
  const session = await requirePermission("inventory.audit");

  const sessionId = requiredField(form, "sessionId");
  const back = `${HUB}/${sessionId}`;

  if (sessionId === "") {
    refuse(back, "MISSING_SESSION", "That audit could not be identified, so nothing was posted.");
  }

  const result = await postAuditSession(sessionId, inventoryAccountByCategory());
  if (!result.ok) {
    // Verbatim. A refusal here is the system declining for a reason the owner
    // needs to read -- an unresolved account, a session that is not approved, a
    // correction that would drive a lot negative.
    refuse(back, result.refusal.code, result.refusal.message);
  }

  // register-scan-fixes D: the post set on_hand_qty directly; make Active /
  // Sold out follow the counted quantity (audited, never fails the post).
  await syncStatusesAfterAuditPost(sessionId, session.profile.id);

  // Recorded AFTER the write, with the journal id, so the Security Log entry can
  // be tied to the entry it produced. `warnings` is included because a posting
  // that half-succeeded -- shelf moved, link back not written -- is exactly the
  // event that looks like nothing happened when read later.
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.post",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    after: {
      lotsMoved: result.data.lotsMoved,
      netCents: result.data.netCents,
      grossCents: result.data.grossCents,
      journalId: result.data.journalId,
      journalNo: result.data.journalNo,
      warnings: result.data.warnings,
    },
  });

  revalidatePath(back);
  revalidatePath(HUB);
  // The books drafts list is now different, and it is a different route segment,
  // so it needs saying explicitly or the owner sees a stale draft count.
  revalidatePath("/admin/books/journal");
  revalidatePath("/admin/books/drafts");
}

/**
 * Draft the entry a posted audit still owes (the shelf moved, the entry did
 * not get in). Same permission as posting; moves no stock; makes a draft only.
 */
export async function draftOwedEntryAction(form: FormData): Promise<void> {
  const session = await requirePermission("inventory.audit");
  const sessionId = requiredField(form, "sessionId");
  const result = await draftOwedAuditEntry(sessionId, inventoryAccountByCategory());
  if (!result.ok) refuse(HUB, result.refusal.code, result.refusal.message);

  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "inventory_audit.owed_entry",
    entityType: "inventory_audit_sessions",
    entityId: sessionId,
    after: { journalId: result.data.journalId, journalNo: result.data.journalNo, linked: result.data.linked },
  });
  revalidatePath(HUB);
  revalidatePath(`${HUB}/${sessionId}`);
  revalidatePath("/admin/books/journal");
  revalidatePath("/admin/books/drafts");
  redirect(`${HUB}?done=${encodeURIComponent(result.data.message)}`);
}
