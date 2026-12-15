"use server";

/**
 * /admin/registers/deposit-bags — server actions (Fix Phase 2.6 · G-04, G-14).
 *
 * The owner's flow (original request): night count -> morning recount -> seal
 * the bag -> safe -> bank. The owner's rules (00-OWNER-REQUEST-VERBATIM.md
 * L87–93):
 *   D23 counted cash sits UNSEALED in the store safe overnight;
 *   D24 "no second count at night, just the recount in the morning by any
 *       employee" — one person at night, a DIFFERENT person in the morning;
 *   D25 "anyone can seal the bag, I am the only one to take cash to the bank";
 *       REPLACED by D181 (2026-11-04): "I am the only one to seal the bag and
 *       take it to the bank." Sealing is owner-only now, like the bank run;
 *   D26 tamper-evident pre-numbered bags;
 *   D27 "warning only please" — an undeclared bag warns, never blocks;
 *   D21 a reason is required only over $5.
 *
 * Who may press what:
 *   night count, morning recount        -> orders.manage (any staff login)
 *     plus the PIN of the employee who did the count/seal, so the record
 *     names the PERSON, not the shared back-office login.
 *   seal, bank run                      -> requireBooksAccess (owner only, D181/D25)
 *
 * Every write goes through deposit-bag-store.ts (service role). Migration
 * 0316 removed the staff write policy and made a sealed bag permanent
 * (F-03-9). Every action writes an audit row, refusals included where they
 * matter (a same-person recount, a counts-differ recount without a reason).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { parseDenoms, denomTotalMinor, formatCents } from "@/lib/registers/cash";
import { getEmployeeByPin } from "@/lib/staffing/store";
import { isValidPin } from "@/lib/staffing/time";
import { pinPadBlocked, notePinFailure, notePinSuccess } from "@/lib/security/pin-throttle-store";
import { pacificToday } from "@/lib/reports/timezone";
import {
  DEPOSIT_BAG_PIN_SCOPE,
  parseBusinessDay,
  checkNightCount,
  nightVsExpected,
  checkMorningRecount,
  compareNightMorning,
  checkRecountReason,
  statusAfterRecount,
  checkSeal,
  depositCashInSafeMinor,
  depositShapeNotice,
  checkBankRecord,
  sealedLeftBehind,
  RECOUNT_SAME_PERSON_ERROR,
} from "@/lib/registers/deposit-bag-flow-core";
import { checkAssembledDeposit, sealReconcileWarning } from "@/lib/registers/shift-end-core";
import { sealerCheck } from "@/lib/registers/guided-cash-core";
import { canReadBooks } from "@/lib/accounting/books-view-core";
import { employeeIdForStaff } from "@/lib/staffing/tips-store";
import {
  bagForDay,
  bagDrawers,
  drawersForDay,
  getBag,
  insertNightCount,
  listBags,
  saveBanked,
  saveMorningRecount,
  saveSeal,
} from "@/lib/registers/deposit-bag-store";
import { postSealForBag, describeSealPost } from "@/lib/accounting/seal-bag-posting-service";
import { getAtmDropSettings } from "@/lib/registers/atm-drop-settings-store";
import { getLatestAtmTerminalStatus } from "@/lib/atm/store";
import { refreshLiveAtmStatus } from "@/lib/atm/sync-server";
import { atmTopOff } from "@/lib/registers/atm-daily-fill-core";
import { atmLoadsSince } from "@/lib/registers/atm-daily-fill-store";
import {
  ATM_REFRESH_MIN_SECONDS,
  BAG_PULL_FLAG_TEXT,
  bagTotalAfterPull,
  minutesBetween,
  parseBagAtmPull,
  pullSentence,
  type BagAtmPull,
} from "@/lib/registers/deposit-bag-atm-pull-core";

const BASE = "/admin/registers/deposit-bags";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(msg: string): never {
  redirect(`${BASE}?error=` + encodeURIComponent(msg));
}

function done(msg: string): never {
  revalidatePath(BASE);
  revalidatePath("/admin/registers");
  revalidatePath("/admin/registers/eod");
  redirect(`${BASE}?done=` + encodeURIComponent(msg));
}

/** The employee behind a PIN, throttled like the till pad. */
async function employeeFromPin(pin: string, who: string): Promise<{ id: string; full_name: string; isOwner?: boolean }> {
  if (!pin) fail(`Enter the PIN of ${who}. Nothing was saved.`);
  if (!isValidPin(pin)) fail("A PIN is 4–6 digits. Nothing was saved.");
  const locked = await pinPadBlocked(DEPOSIT_BAG_PIN_SCOPE);
  if (locked) fail(locked);
  const emp = await getEmployeeByPin(pin);
  if (!emp) {
    await notePinFailure(DEPOSIT_BAG_PIN_SCOPE);
    fail("No active employee has that PIN. Nothing was saved.");
  }
  await notePinSuccess(DEPOSIT_BAG_PIN_SCOPE);
  const e = emp as NonNullable<typeof emp>;
  return { id: e.id, full_name: e.full_name, isOwner: e.is_owner === true };
}

/* ── D198e: $20s out of the deposit for the ATM, while the bag is built ──────
 * Owner: "a way for the morning employees to exclude 20s from the daily deposit for use in the
 * atm ... so it can reconcile what was taken out, by who, and then the daily sync will match the
 * money to the cash loaded into the machine."
 * Fraud triangle: the builder's PIN names the puller; a second PIN names the witness (owner policy);
 * the server re-reads the expected deposit and the ATM's last PAI reading itself; a pull the reading
 * does not support needs a written reason; the pull is written in the same insert as the bag and is
 * write-once (0347); the morning blind recount checks the bag holds expected - pull; the owner's ATM
 * match page needs a PAI cash load of exactly that many $20s. Every pull and every refusal is audited.
 */
async function readBagPull(
  formData: FormData,
  ctx: { session: { userId: string; email: string | null }; builder: { id: string; full_name: string; isOwner?: boolean }; expectedDepositMinor: number | null; day: string; form: "assembled" | "counted" },
): Promise<{ pull: BagAtmPull | null; witnessName: string | null }> {
  const wanted = formData.get("atm_pull") === "on";
  const twentiesText = str(formData, "atm_twenties");
  if (!wanted && (twentiesText === "" || twentiesText === "0")) return { pull: null, witnessName: null };
  const settings = await getAtmDropSettings();
  const witnessPin = str(formData, "atm_witness_pin");
  const witness = wanted && witnessPin !== "" ? await employeeFromPin(witnessPin, "the witness") : null;
  const status = wanted ? await getLatestAtmTerminalStatus(settings.terminalId) : null;
  // D198i: $20s already taken for the ATM since that reading count as loaded (no second top-off
  // from one stale figure). A failed read falls back to 0 = the D198e check, never a block.
  const since = status?.capturedAt ? await atmLoadsSince(status.capturedAt, settings.terminalId) : null;
  const pendingSinceReadingMinor = since && since.ok ? since.items.reduce((t, i) => t + i.amountMinor, 0) : 0;
  const parsed = parseBagAtmPull({
    wanted,
    twentiesText,
    maxTwenties: settings.maxTwentiesPerDrop,
    expectedDepositMinor: ctx.expectedDepositMinor,
    terminalId: settings.terminalId,
    builderId: ctx.builder.id,
    witnessId: witness?.id ?? null,
    witnessPolicy: settings.witness,
    // Owner master PIN: the owner building the bag needs no second PIN.
    ownerOverride: ctx.builder.isOwner === true || witness?.isOwner === true,
    reading: status ? { balanceCents: status.balanceCents, capturedAt: status.capturedAt } : null,
    fillToCents: settings.fillToCents,
    reason: str(formData, "atm_pull_reason"),
    nowIso: new Date().toISOString(),
    pendingSinceReadingMinor,
  });
  if (!parsed.ok) {
    // A refused pull is evidence too (someone tried): audited, then shown.
    await recordAudit({
      actorId: ctx.session.userId,
      actorEmail: ctx.session.email,
      action: "deposit_bag.atm_pull_refused",
      entityType: "deposit_bag",
      entityId: null,
      after: {
        businessDay: ctx.day,
        form: ctx.form,
        code: parsed.code,
        twentiesTyped: twentiesText.slice(0, 20),
        builderId: ctx.builder.id,
        builderName: ctx.builder.full_name,
        witnessId: witness?.id ?? null,
        expectedDepositMinor: ctx.expectedDepositMinor,
        atmBalanceSeenCents: status?.balanceCents ?? null,
        atmBalanceSeenAt: status?.capturedAt ?? null,
      },
    });
    fail(parsed.error);
  }
  return { pull: parsed.pull, witnessName: witness?.full_name ?? null };
}

async function auditBagPull(
  session: { userId: string; email: string | null },
  bagId: string,
  bag: { bagNo: string; day: string; expectedDepositMinor: number | null; bagTotalMinor: number | null },
  pull: BagAtmPull,
  builderName: string,
  witnessName: string | null,
): Promise<void> {
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.atm_pull",
    entityType: "deposit_bag",
    entityId: bagId,
    after: {
      bagNo: bag.bagNo,
      businessDay: bag.day,
      twenties: pull.twenties,
      amountMinor: pull.amountMinor,
      terminalId: pull.terminalId,
      pulledBy: pull.pulledBy,
      pulledByName: builderName,
      witnessedBy: pull.witnessedBy,
      witnessedByName: witnessName,
      flags: pull.flags,
      reason: pull.reason,
      atmBalanceSeenCents: pull.balanceSeenCents,
      atmBalanceSeenAt: pull.balanceSeenAt,
      expectedDepositMinor: bag.expectedDepositMinor,
      bagTotalAfterPullMinor: bag.bagTotalMinor,
    },
  });
}

function pullDoneText(pull: BagAtmPull | null, builderName: string, witnessName: string | null): string {
  if (!pull) return "";
  const flags = pull.flags.length ? ` Flagged for the owner: ${pull.flags.map((f) => BAG_PULL_FLAG_TEXT[f]).join(" ")}` : "";
  return ` ${pullSentence(pull, builderName, witnessName)} Load them into the ATM now; the morning PAI sync matches them to the cash load.${flags}`;
}

/* ── 1. Night count (SOP-03 §4.5–4.6): one person, bag left UNSEALED ─────── */

export async function nightCountAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const dayRes = parseBusinessDay(str(formData, "business_day"), pacificToday());
  if (!dayRes.ok) fail(dayRes.error);
  const day = dayRes.day;
  const denoms = parseDenoms((k) => formData.get(`night_${k}`) as string | null);
  const countMinor = denomTotalMinor(denoms);
  const closer = await employeeFromPin(str(formData, "night_pin"), "the employee who counted the deposit");

  const existing = await bagForDay(day);
  if (!existing.ok) fail(`The bags for ${day} could not be read: ${existing.error}. Nothing was saved.`);
  const drawers = await drawersForDay(day);
  if (!drawers.ok) fail(`${drawers.error} Nothing was saved.`);

  const chk = checkNightCount({
    bagNo: str(formData, "bag_no"),
    countMinor,
    closerId: closer.id,
    existingBagNoForDay: existing.bagNo,
    note: str(formData, "night_note"),
  });
  if (!chk.ok) fail(chk.error);
  // D198e: the bag should hold the expected deposit less any $20s taken out for the ATM.
  const { pull, witnessName } = await readBagPull(formData, {
    session,
    builder: closer,
    expectedDepositMinor: drawers.expected.expectedMinor,
    day,
    form: "counted",
  });
  const bagExpectedMinor = bagTotalAfterPull(drawers.expected.expectedMinor, pull?.amountMinor ?? null);
  const vs = nightVsExpected(countMinor, bagExpectedMinor);

  const saved = await insertNightCount({
    bagNo: chk.bagNo,
    businessDay: day,
    countMinor,
    denoms,
    closerId: closer.id,
    expected: drawers.expected,
    note: chk.note,
    pull,
  });
  if (!saved.ok) fail(saved.error);
  if (pull) {
    await auditBagPull(session, saved.id, { bagNo: chk.bagNo, day, expectedDepositMinor: drawers.expected.expectedMinor, bagTotalMinor: bagExpectedMinor }, pull, closer.full_name, witnessName);
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.night_counted",
    entityType: "deposit_bag",
    entityId: saved.id,
    after: {
      bagNo: chk.bagNo,
      businessDay: day,
      nightCountMinor: countMinor,
      nightCountedBy: closer.id,
      nightCountedByName: closer.full_name,
      expectedMinor: drawers.expected.expectedMinor,
      atmPullMinor: pull?.amountMinor ?? null,
      bagExpectedMinor,
      diffFromExpectedMinor: vs.diffMinor,
      expectedProblems: drawers.expected.problems,
      note: chk.note,
      ...(saved.linkError ? { drawerLinkError: saved.linkError } : {}),
    },
  });
  done(
    `Bag ${chk.bagNo} counted at ${formatCents(countMinor)} by ${closer.full_name} for ${day}. ${vs.sentence}` +
      `${pullDoneText(pull, closer.full_name, witnessName)} ` +
      "Put it in the store safe UNSEALED, with the night sheet; a different employee recounts it in the morning (D23, D24)." +
      (saved.linkError ? ` The drawers could not be linked to the bag (${saved.linkError}); the bag itself is saved.` : ""),
  );
}

/* ── 1b. Night: assembled and verified (Fix Phase 6, G-65, owner D82) ───────
 * The owner, Q-E-4: "Please change it to assembled and verified at night, and
 * blind counted in the morning." The closer puts each till's takings and
 * drops in the bag and ticks the till once its stack matches the screen's
 * line. No denomination count at night. The bag's night figure is the sum of
 * the ticked lines (the expected deposit); night_denoms stays empty, which
 * is how the bag log and the EOD report know it was assembled. The morning
 * blind recount by a different employee (D24) is the independent count.
 */
export async function nightAssembleAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const dayRes = parseBusinessDay(str(formData, "business_day"), pacificToday());
  if (!dayRes.ok) fail(dayRes.error);
  const day = dayRes.day;
  const closer = await employeeFromPin(str(formData, "assemble_pin"), "the employee who assembled the deposit");

  const existing = await bagForDay(day);
  if (!existing.ok) fail(`The bags for ${day} could not be read: ${existing.error}. Nothing was saved.`);
  const drawers = await drawersForDay(day);
  if (!drawers.ok) fail(`${drawers.error} Nothing was saved.`);

  // The server works the lines out again; the ticks only say which stacks
  // the closer checked. A page that showed older figures cannot slip through.
  const asm = checkAssembledDeposit({
    expectedMinor: drawers.expected.expectedMinor,
    problems: drawers.expected.problems,
    lines: drawers.expected.lines,
    confirmedIds: formData.getAll("confirm_session").map((v) => String(v)),
  });
  if (!asm.ok) fail(asm.error);

  // D198e: $20s taken out of the assembled stacks for the ATM. The bag then holds the ticked total
  // less the pull - that is the figure saved and the one the morning blind recount must find.
  const { pull, witnessName } = await readBagPull(formData, {
    session,
    builder: closer,
    expectedDepositMinor: asm.countMinor,
    day,
    form: "assembled",
  });
  const bagMinor = asm.countMinor - (pull?.amountMinor ?? 0);

  const chk = checkNightCount({
    bagNo: str(formData, "bag_no"),
    countMinor: bagMinor,
    closerId: closer.id,
    existingBagNoForDay: existing.bagNo,
    note: str(formData, "night_note"),
  });
  if (!chk.ok) fail(chk.error);

  const saved = await insertNightCount({
    bagNo: chk.bagNo,
    businessDay: day,
    countMinor: bagMinor,
    denoms: null,
    closerId: closer.id,
    expected: drawers.expected,
    note: chk.note,
    pull,
  });
  if (!saved.ok) fail(saved.error);
  if (pull) {
    await auditBagPull(session, saved.id, { bagNo: chk.bagNo, day, expectedDepositMinor: asm.countMinor, bagTotalMinor: bagMinor }, pull, closer.full_name, witnessName);
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.night_assembled",
    entityType: "deposit_bag",
    entityId: saved.id,
    after: {
      bagNo: chk.bagNo,
      businessDay: day,
      method: "assembled",
      nightCountMinor: bagMinor,
      assembledStacksMinor: asm.countMinor,
      atmPullMinor: pull?.amountMinor ?? null,
      nightCountedBy: closer.id,
      nightCountedByName: closer.full_name,
      expectedMinor: drawers.expected.expectedMinor,
      confirmedSessions: asm.confirmed,
      note: chk.note,
      ...(saved.linkError ? { drawerLinkError: saved.linkError } : {}),
    },
  });
  done(
    `Bag ${chk.bagNo} assembled and verified at ${formatCents(bagMinor)} by ${closer.full_name} for ${day} ` +
      `(${asm.confirmed.length} till stack${asm.confirmed.length === 1 ? "" : "s"} checked against the screen` +
      `${pull ? `, ${formatCents(asm.countMinor)} before the ATM pull` : ""}).` +
      `${pullDoneText(pull, closer.full_name, witnessName)} ` +
      "Put it in the store safe UNSEALED, with the night sheet; a different employee counts it blind in the morning (D23, D24, D82)." +
      (saved.linkError ? ` The drawers could not be linked to the bag (${saved.linkError}); the bag itself is saved.` : ""),
  );
}

/* ── 2. Morning recount (SOP-03 §4.10): a DIFFERENT employee ─────────────── */

export async function morningRecountAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const bagId = str(formData, "bag_id");
  if (!bagId) fail("Missing bag.");
  const got = await getBag(bagId);
  if (!got.ok) fail(`The bag could not be read: ${got.error}. Nothing was saved.`);
  if (!got.bag) fail("That bag was not found. Nothing was saved.");
  const bag = got.bag;
  const denoms = parseDenoms((k) => formData.get(`morning_${k}`) as string | null);
  const countMinor = denomTotalMinor(denoms);
  const recounter = await employeeFromPin(str(formData, "morning_pin"), "the employee doing the morning recount");

  const chk = checkMorningRecount({
    status: bag.status,
    sealed: bag.sealedAt !== null,
    nightCounterId: bag.nightCountedBy,
    recounterId: recounter.id,
    countMinor,
    ownerOverride: recounter.isOwner === true,
  });
  if (!chk.ok) {
    if (chk.error === RECOUNT_SAME_PERSON_ERROR) {
      await recordAudit({
        actorId: session.userId,
        actorEmail: session.email,
        action: "deposit_bag.recount_refused",
        entityType: "deposit_bag",
        entityId: bag.id,
        after: { bagNo: bag.bagNo, reason: "same_person_as_night_count", employeeId: recounter.id, employeeName: recounter.full_name },
      });
    }
    fail(chk.error);
  }

  const night = bag.nightCountMinor ?? countMinor;
  const cmp = compareNightMorning(night, countMinor);
  const reason = checkRecountReason(cmp.diffMinor, str(formData, "variance_reason"));
  if (!reason.ok) {
    // D21: over $5 needs a reason before the bag can be declared. Keep the
    // refused count in the Security Log so a second try cannot hide it.
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "deposit_bag.recount_refused",
      entityType: "deposit_bag",
      entityId: bag.id,
      after: { bagNo: bag.bagNo, reason: "difference_over_5_without_reason", nightCountMinor: night, morningCountMinor: countMinor, diffMinor: cmp.diffMinor, employeeId: recounter.id },
    });
    fail(`${cmp.sentence} ${reason.error} Do not seal the bag; recount with the manager (SOP-03 §4.10).`);
  }
  const status = statusAfterRecount(cmp, reason.reason);
  const saved = await saveMorningRecount({ bagId: bag.id, countMinor, denoms, recounterId: recounter.id, reason: reason.reason, status });
  if (!saved.ok) fail(saved.error);

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.recounted",
    entityType: "deposit_bag",
    entityId: bag.id,
    after: {
      bagNo: bag.bagNo,
      businessDay: bag.businessDay,
      nightCountMinor: bag.nightCountMinor,
      morningCountMinor: countMinor,
      diffMinor: cmp.diffMinor,
      overFiveDollars: cmp.needsReason,
      reason: reason.reason,
      recountedBy: recounter.id,
      recountedByName: recounter.full_name,
      status,
    },
  });
  done(
    `${cmp.sentence} Recounted by ${recounter.full_name}. ` +
      (status === "counted" ? `Bag ${bag.bagNo} is ready to seal.` : `Bag ${bag.bagNo} is NOT ready to seal.`),
  );
}

/* ── 3. Seal (SOP-03 §4.11): the owner only (D181 replaces D25); posts 10400 <- 10100 ─────────── */

export async function sealBagAction(formData: FormData): Promise<void> {
  // D181: "I am the only one to seal the bag and take it to the bank."
  // Owner-only gate first (it redirects anyone else before any read).
  const session = await requireBooksAccess();
  const bagId = str(formData, "bag_id");
  if (!bagId) fail("Missing bag.");
  const got = await getBag(bagId);
  if (!got.ok) fail(`The bag could not be read: ${got.error}. Nothing was saved.`);
  if (!got.bag) fail("That bag was not found. Nothing was saved.");
  const bag = got.bag;
  const sealer = await employeeFromPin(str(formData, "seal_pin"), "Michael (the only one who seals)");
  const who = sealerCheck({
    isOwner: canReadBooks(session.profile.role),
    ownerEmployeeId: await employeeIdForStaff(session.profile.id),
    pinEmployeeId: sealer.id,
  });
  if (!who.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "deposit_bag.seal_refused",
      entityType: "deposit_bag",
      entityId: bag.id,
      after: { bagNo: bag.bagNo, businessDay: bag.businessDay, pinEmployeeId: sealer.id, reason: "not_owner_pin" },
    });
    fail(who.error);
  }

  const chk = checkSeal(bag, { bagNo: str(formData, "seal_bag_no") || bag.bagNo, sealerId: sealer.id });
  if (!chk.ok) fail(chk.error);

  const saved = await saveSeal({ bagId: bag.id, bagNo: chk.bagNo, amountMinor: chk.amountMinor, sealerId: sealer.id });
  if (!saved.ok) fail(saved.error);

  // Fix Phase 6 (G-66, owner D87): the reconcile window closes at the seal.
  // Either manager may reconcile, night or morning; a drawer in this bag
  // still unreconciled is a WARNING here (and in the audit), never a block,
  // because the cash is already counted three times and must get to the safe.
  const inBag = await bagDrawers(bag.id);
  const reconcileWarn = inBag.ok ? sealReconcileWarning(inBag.drawers) : null;

  // The bag is sealed (a physical fact). Now the books.
  const post = await postSealForBag(bag.id);

  // F-03-10: the $10,000 shape mirror, at seal time. Never a block.
  const all = await listBags({ sinceDay: bag.businessDay });
  const leftInSafe = all.ok ? depositCashInSafeMinor(all.bags, [bag.id]) : null;
  const shape = leftInSafe === null ? null : depositShapeNotice(chk.amountMinor, leftInSafe);

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.sealed",
    entityType: "deposit_bag",
    entityId: bag.id,
    after: {
      bagNo: chk.bagNo,
      originalBagNo: bag.bagNo !== chk.bagNo ? bag.bagNo : undefined,
      businessDay: bag.businessDay,
      amountMinor: chk.amountMinor,
      sealedBy: sealer.id,
      sealedByName: sealer.full_name,
      books: post.kind,
      ...(post.kind === "posted" ? { journalId: post.journalId, journalNo: post.journalNo, duplicate: post.duplicate, sourceRef: post.sourceRef } : { code: post.code, message: post.message }),
      ...(shape ? { depositShapeNotice: shape.code } : {}),
      ...(reconcileWarn && inBag.ok
        ? { unreconciledDrawers: inBag.drawers.filter((d) => d.status === "open" || d.status === "closed").map((d) => d.sessionId) }
        : {}),
    },
  });
  if (reconcileWarn) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "deposit_bag.sealed_unreconciled",
      entityType: "deposit_bag",
      entityId: bag.id,
      after: { bagNo: chk.bagNo, businessDay: bag.businessDay, warning: reconcileWarn },
    });
  }
  done(
    `Bag ${chk.bagNo} sealed at ${formatCents(chk.amountMinor)} by ${sealer.full_name}. Put it in the "SEALED — TO BANK" slot of the store safe. ` +
      describeSealPost(post) +
      (shape ? ` ${shape.message}` : "") +
      (reconcileWarn ? ` ${reconcileWarn}` : ""),
  );
}

/** Retry the books entry for a sealed bag whose post failed. Idempotent by bag id. */
export async function retrySealPostAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const bagId = str(formData, "bag_id");
  if (!bagId) fail("Missing bag.");
  const post = await postSealForBag(bagId);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.seal_post_retried",
    entityType: "deposit_bag",
    entityId: bagId,
    after: { books: post.kind, ...(post.kind === "posted" ? { journalId: post.journalId, duplicate: post.duplicate } : { code: post.code, message: post.message }) },
  });
  if (post.kind !== "posted") fail(describeSealPost(post));
  done(describeSealPost(post));
}

/* ── 4. Bank run (SOP-03 §4.13): the owner only (D25) ───────────────────── */

export async function bankRunAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const ids = formData.getAll("bag_ids").map((v) => String(v)).filter(Boolean);
  const bankedOn = str(formData, "banked_on");
  const all = await listBags({ sinceDay: pacificToday() });
  if (!all.ok) fail(`The bags could not be read: ${all.error}. Nothing was saved.`);
  const chk = checkBankRecord(all.bags, ids, bankedOn, str(formData, "bank_note"));
  if (!chk.ok) fail(chk.error);
  const left = sealedLeftBehind(all.bags, ids);
  // SOP-03 §4.14: take ALL sealed bags; if any stay behind, write why AT THE TIME.
  if (left.length > 0 && !chk.note) {
    fail(
      `${left.length === 1 ? "Bag" : "Bags"} ${left.map((b) => b.bagNo).join(", ")} ${left.length === 1 ? "is" : "are"} sealed and not ticked. ` +
        "Take every sealed bag (SOP-03 §4.14), or write in the note why it stays behind. Nothing was saved.",
    );
  }
  const shape = depositShapeNotice(chk.totalMinor, depositCashInSafeMinor(all.bags, ids));
  const saved = await saveBanked({ bagIds: chk.bags.map((b) => b.id), bankedOn: bankedOn, ownerStaffId: session.userId, note: chk.note });
  if (!saved.ok) fail(saved.error);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "deposit_bag.banked",
    entityType: "deposit_bag",
    entityId: saved.saved.join(","),
    after: {
      bankedOn,
      bags: chk.bags.map((b) => ({ id: b.id, bagNo: b.bagNo, businessDay: b.businessDay })),
      totalMinor: chk.totalMinor,
      note: chk.note,
      leftBehind: left.map((b) => b.bagNo),
      ...(shape ? { depositShapeNotice: shape.code } : {}),
      savedCount: saved.saved.length,
    },
  });
  const skipped = chk.bags.length - saved.saved.length;
  done(
    `${saved.saved.length} ${saved.saved.length === 1 ? "bag" : "bags"} (${formatCents(chk.totalMinor)}) recorded as taken to the bank on ${bankedOn}. ` +
      (skipped > 0 ? `${skipped} were already recorded and were not written twice. ` : "") +
      "When the bank deposit shows on Books → Bank, press Clear against bags on that line. " +
      (shape ? shape.message : ""),
  );
}

/* ── D198e: the "Cash in the ATM" card ──────────────────────────────────────
 * Owner: "a small current cash in atm card on the deposit bag page that acts like a button, when
 * pressed, it updates the card to show the current amount, so they know how much, if any is needed
 * from that days deposit bag." Asks PAI's Terminal Status report now (stored as a snapshot, the
 * same row the daily sync writes), at most once a minute; a press inside the minute returns the
 * snapshot just taken. Every live read is audited (who looked, what it said).
 */
export type AtmCashCardState = {
  ok: boolean;
  balanceCents: number | null;
  capturedAt: string | null;
  terminalId: string;
  needSentence: string;
  needTwenties: number | null;
  /** D198i: how loud the need is (danger = the ATM needs $20s to reach the daily fill amount). */
  needTone: "danger" | "warn" | "ok" | "muted";
  message: string | null;
  /** The server's clock when this state was made; the card ages the reading against it (render stays pure). */
  serverNowIso: string;
};

export async function refreshAtmCashAction(prev: AtmCashCardState | null, _form?: FormData): Promise<AtmCashCardState> {
  void _form;
  const session = await requirePermission("orders.manage");
  const settings = await getAtmDropSettings();
  const terminalId = settings.terminalId;
  const shape = async (balanceCents: number | null, capturedAt: string | null, message: string | null, ok: boolean): Promise<AtmCashCardState> => {
    // D198i: the same top-off figure as the page banner: daily fill amount - (reading + $20s taken since).
    const nowIso = new Date().toISOString();
    const since = capturedAt ? await atmLoadsSince(capturedAt, terminalId) : null;
    const t = atmTopOff({
      fillToCents: settings.fillToCents,
      reading: balanceCents === null ? null : { balanceCents, capturedAt },
      pending: since && since.ok ? since.items : [],
      nowIso,
      maxTwentiesPerLoad: settings.maxTwentiesPerDrop,
      terminalId,
    });
    return { ok, balanceCents, capturedAt, terminalId, needSentence: t.headline, needTwenties: t.kind === "needs" ? t.needTwenties : null, needTone: t.tone, message, serverNowIso: nowIso };
  };
  const latest = await getLatestAtmTerminalStatus(terminalId);
  const nowIso = new Date().toISOString();
  const ageMin = latest ? minutesBetween(latest.capturedAt, nowIso) : null;
  if (latest && ageMin !== null && ageMin >= 0 && ageMin * 60 < ATM_REFRESH_MIN_SECONDS) {
    return shape(latest.balanceCents, latest.capturedAt, "Read from PAI less than a minute ago.", true);
  }
  const live = await refreshLiveAtmStatus(terminalId);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "atm.live_status_refresh",
    entityType: "atm_terminal",
    entityId: terminalId,
    after: live.ok
      ? { from: "deposit_bags_card", balanceCents: live.balanceCents, capturedAt: live.capturedAt, status: live.status }
      : { from: "deposit_bags_card", error: live.error },
  });
  // D198i: re-render the page so the loud top-off banner follows the new reading.
  revalidatePath(BASE);
  if (!live.ok) {
    // Keep showing the last figure we had, clearly dated, with the reason the live read failed.
    const fallback = latest ?? (prev && prev.capturedAt ? { balanceCents: prev.balanceCents, capturedAt: prev.capturedAt } : null);
    return shape(fallback?.balanceCents ?? null, fallback?.capturedAt ?? null, `Could not read the ATM just now: ${live.error}`, false);
  }
  return shape(live.balanceCents, live.capturedAt, null, true);
}
