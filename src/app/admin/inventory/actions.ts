"use server";

import { isNonCannabisSide, cannabisLotTargetRefusal, CANNABIS_LINE_RULE } from "@/lib/compliance/cannabis-line-core";
import { revalidatePath } from "next/cache";
import { revalidatePromotionSurfaces } from "@/lib/promotions/revalidate-promotions";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { duplicateDeliveryGuard, guardStepForStatus } from "@/lib/inventory/duplicate-delivery-guard-core";
import { suspectedDuplicateOf } from "@/lib/inventory/intake-store";
// D207d: attach the COA document (pasted link / uploaded PDF) to one lot.
import { MANUAL_COA_ANCHOR, MANUAL_COA_AUDIT, checkManualCoaUpload, parseManualCoaLink } from "@/lib/inventory/lot-coa-manual-core";
import { attachCoaDocumentToLot, fetchManualCoaPdf } from "@/lib/inventory/lot-coa-manual-store";
import { can } from "@/lib/auth/roles";
import {
  evaluateLotLifecycleChange,
  LOT_STATUS_AUDIT_ACTION,
  LOT_STATUS_REFUSED_AUDIT_ACTION,
} from "@/lib/inventory/lot-lifecycle-core";
import { evaluateManualAdjustment } from "@/lib/inventory/manual-adjustment-core";
import {
  createAdjustment,
  updateLotStatus,
  getLotGateFacts,
  updateLotDetails,
  updateLotReceivedDate,
  getLotById,
  listLotsForBulkFill,
  applyBulkFill,
} from "@/lib/inventory/store";
// SLICE 8 — bulk fill of the fields the one-time Cultivera import never carried.
import {
  planBulkFill,
  formatFillValue,
  BULK_FILLABLE_FIELDS,
  CANNABIS_COST_FROM_MANIFEST,
  type BulkFillField,
} from "@/lib/inventory/bulk-fill-core";
import { pacificToday } from "@/lib/reports/timezone";
import { bulkReturnParams } from "@/lib/inventory/inventory-url-core";
// SLICE 18 - the back-office undo for the register's "86" button.
import { restoreProductToSale } from "@/lib/inventory/restore-to-sale-store";
import { parseLotEditInput, buildLotEditSummary, crossVendorBrandNote, decideVendorChange } from "@/lib/inventory/lot-edit-core";
import { parseReceivedDateInput, buildReceivedDateSummary } from "@/lib/inventory/received-date-core";
import { getVendorById, getBrandById } from "@/lib/vendors/store";
import { revalidatePublicMenuSurfaces } from "@/lib/site/public-surfaces";
import { propagateLotCorrections } from "@/lib/inventory/lot-propagation-store";
import { LOT_STRAIN_PROPAGATED_AUDIT } from "@/lib/inventory/lot-strain-propagation-core";
import {
  LOT_DETAILS_PROPAGATED_AUDIT,
  changedNameFacts,
  hasNameChange,
  lotDetailsBanner,
  strainTypeChanged,
} from "@/lib/inventory/lot-details-propagation-core";
// Option A: per-product website Type/Category override (migration 0150).
import {
  parseClassificationEdit,
  resolveOverrideValue,
  buildClassificationAuditSummary,
} from "@/lib/inventory/lot-website-classification-core";
import {
  getOverrideForKey,
  upsertOverride,
} from "@/lib/pos/product-classification-overrides";
import { listWebsiteCategoryTypes, listInventoryTypes } from "@/lib/pos/types-store";
import { validateCategoryDraft } from "@/lib/pos/category-registry-core";
import { validateInventoryTypeDraft } from "@/lib/pos/type-registry-core";
import { resolveWebsiteCategoryForLot } from "@/lib/inventory/website-category-resolver-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
// T-324: after-tax price correction (pure math + write path).
import { parsePriceCorrection } from "@/lib/inventory/price-correction-core";
import { applyLotAfterTaxPrice, getLotPriceState } from "@/lib/inventory/price-write-store";
import { lotOnboardVerdict, offMenuPriceStep, ONBOARD_ANCHOR } from "@/lib/inventory/lot-onboard-core";
import { listDraftsForKey, findOpenDraftForLot } from "@/lib/inventory/lot-link-store";
import { seedDraftsForManifest, approveDraftWithPrice } from "@/lib/inventory/catalog-drafts";
import { sharedSizeFloor, sharedFloorRefusal, checkOwnerSizePick, type SizeLot } from "@/lib/inventory/lot-size-link-core";
import { listLotsSharingSize, listActiveLotsForKey, setLotSizeLink } from "@/lib/inventory/lot-size-link-store";
// SLICE 18A: the compliance-classification editor. The RULES are the same pure
// gate the receiving door uses (18-0) — imported, never re-implemented, so the
// two doors into this store cannot drift apart.
import {
  assessReceivingClassification,
  validateReceivingClassificationChoice,
} from "@/lib/inventory/receiving-classification-core";
// The write goes to the menu because that is the only surface the register
// enforces from (live-menu.ts:94-100).
import { applyClassificationToMenu } from "@/lib/inventory/classification-status-store";
// S37: the two narrow "fill only when empty" doors on the lot page.
import {
  productLinkEligibility,
  coaLinkEligibility,
  refusalMessage,
  parseLinkKeyInput,
  parseLabResultChoice,
  resolveKeyEvidence,
  resolutionLabel,
  PRODUCT_LINK_ANCHOR,
  COA_ANCHOR,
} from "@/lib/inventory/lot-link-core";
import {
  loadProductKeyEvidence,
  linkLotProductKey,
  labResultExists,
  linkLotLabResult,
} from "@/lib/inventory/lot-link-store";

/**
 * Fix Phase 1.2 (G-23): the lot page's Adjust quantity box.
 *
 * The reason list, the note rules (required where CCRS reports Other or
 * Theft, E13), the incident reference for Theft / Seizure and the no-below-
 * zero pre-check are decided by evaluateManualAdjustment
 * (manual-adjustment-core.ts). Receive (add), Destruction and Recall removal
 * are refused (owner decision D39). The write is atomic and strict
 * (createAdjustment -> applyLotDelta) and writes an inventory_lot.adjusted
 * audit row.
 */
export async function adjustLotAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const rawQty = formData.get("qty_delta");
  const reason = (formData.get("reason") as string | null)?.trim() ?? "";
  const note = (formData.get("note") as string | null) ?? null;
  const incidentReference = (formData.get("incident_reference") as string | null) ?? null;
  const qtyDelta = typeof rawQty === "string" && rawQty.trim() !== "" ? Number(rawQty) : NaN;

  const lot = await getLotById(lotId);
  if (!lot) redirect("/admin/inventory");

  const decision = evaluateManualAdjustment({
    reason,
    qtyDelta,
    note,
    incidentReference,
    onHand: lot.on_hand_qty,
    lotStatus: lot.status,
  });
  if (!decision.ok) {
    const msg = decision.refusals.map((r) => r.message).join(" ");
    redirect(`/admin/inventory/${lotId}?error=${encodeURIComponent(msg.slice(0, 900))}#adjust`);
  }

  const result = await createAdjustment(
    {
      lotId,
      qtyDelta: decision.qtyDelta,
      reason: decision.reason,
      note: decision.note,
      incidentReference: decision.incidentReference,
    },
    session.userId,
    session.email,
  );
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  if (!result.ok) {
    redirect(`/admin/inventory/${lotId}?error=${encodeURIComponent(result.error.slice(0, 900))}#adjust`);
  }
  await revalidatePublicMenuSurfaces();
  // R74 S32: the menu size moved with the lot; say so when it could not.
  const extra = [decision.noteWarning, result.menuStock].filter((x): x is string => Boolean(x)).join(" ");
  if (extra) {
    redirect(`/admin/inventory/${lotId}?saved=1&lot_msg=${encodeURIComponent(extra.slice(0, 600))}#adjust`);
  }
  redirect(`/admin/inventory/${lotId}?saved=1#adjust`);
}

/**
 * Fix Phase 1.1 (G-19 + G-22): the lot page's Lifecycle status box.
 *
 * Before: any inventory.manage login could write any of five statuses,
 * including Active (no go-live check) and Destroyed (no destruction record),
 * with no reason and no audit row (F-04-2, F-05a-1, F-05a-2).
 *
 * Now every change goes through evaluateLotLifecycleChange
 * (lot-lifecycle-core.ts): Active runs the go-live check Finalize runs;
 * Destroyed is refused (SOP-15 only); a reason is required; Recalled -> other
 * needs inventory.recall.release (owner + admin, D37) and a clearance
 * reference. The write is compare-and-set on the status the rules saw, and
 * every change (and every refusal) writes an audit row: who, from, to, when,
 * reason, reference.
 */
export async function setLotStatusAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const toStatus = (formData.get("status") as string | null)?.trim() ?? "";
  const reason = (formData.get("status_reason") as string | null) ?? "";
  const reference = (formData.get("status_reference") as string | null) ?? "";

  const current = await getLotGateFacts(lotId);
  if (!current) redirect(`/admin/inventory/${lotId}?error=save`);

  // D215 (owner: "It's a duplicate, please remove it. Then build 1-3"): a lot
  // whose delivery is a suspected DUPLICATE of another live delivery is never
  // made Active without the owner's explicit "this is NOT a duplicate" tick -
  // the Green Revolution copy's ten lots were activated one by one and showed
  // 150 phantom units. Taking stock off the shelf is never blocked.
  const dupStep = guardStepForStatus(toStatus);
  const dupGuard = duplicateDeliveryGuard({
    step: dupStep,
    suspect: dupStep === "activate" && current.manifestId ? await suspectedDuplicateOf(current.manifestId) : null,
    confirmedNotDuplicate: formData.get("not_duplicate") === "1",
  });
  if (!dupGuard.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: LOT_STATUS_REFUSED_AUDIT_ACTION,
      entityType: "inventory_lot",
      entityId: lotId,
      before: { status: current.status },
      after: {
        requested: toStatus,
        reason: reason.trim().slice(0, 500) || null,
        reference: reference.trim().slice(0, 200) || null,
        refusals: [dupGuard.code],
      },
    });
    redirect(`/admin/inventory/${lotId}?error=${encodeURIComponent(dupGuard.message.slice(0, 900))}#lifecycle`);
  }

  const decision = evaluateLotLifecycleChange({
    fromStatus: current.status,
    toStatus,
    reason,
    reference,
    canReleaseRecall: can(session.profile.role, "inventory.recall.release"),
    gateFacts: current.facts,
  });
  if (!decision.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: LOT_STATUS_REFUSED_AUDIT_ACTION,
      entityType: "inventory_lot",
      entityId: lotId,
      before: { status: current.status },
      after: {
        requested: toStatus,
        reason: reason.trim().slice(0, 500) || null,
        reference: reference.trim().slice(0, 200) || null,
        refusals: decision.refusals.map((r) => r.code),
      },
    });
    const msg = decision.refusals.map((r) => r.message).join(" ");
    redirect(`/admin/inventory/${lotId}?error=${encodeURIComponent(msg.slice(0, 900))}#lifecycle`);
  }

  const result = await updateLotStatus(lotId, decision.from, decision.to, session.userId);
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  if (!result.ok) {
    redirect(`/admin/inventory/${lotId}?error=${encodeURIComponent(result.error.slice(0, 600))}#lifecycle`);
  }
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: LOT_STATUS_AUDIT_ACTION,
    entityType: "inventory_lot",
    entityId: lotId,
    before: { status: decision.from },
    after: {
      status: decision.to,
      reason: decision.reason,
      reference: decision.reference,
      releases_recall: decision.releasesRecall,
      go_live_checked: decision.to === "active",
      ...(dupGuard.overridden ? { confirmed_not_duplicate: true } : {}),
    },
  });
  // A status change moves what the register and the website may sell.
  revalidatePublicMenuSurfaces();
  redirect(`/admin/inventory/${lotId}?saved=1#lifecycle`);
}

/**
 * SLICE 2 — set a lot's RECEIVED DATE (owner-mandated compliance fix).
 *
 * Owner request, verbatim: "For lots that don't have a receive date, I want
 * them flagged for me to add one." Before this there was no such capability
 * anywhere in the app — `lot-edit-core.ts` whitelists four descriptive fields
 * and explicitly locks dates.
 *
 * Why this date IS safe to hand-enter when the others are not: the received
 * date is not a derived number, it is a FACT FROM THE PAPERWORK that the
 * Cultivera export simply failed to carry. The owner reading it off the
 * manifest is the most authoritative source available. What stays locked is
 * `created_at` (the immutable FIFO ordering key) and `expires_on` (which comes
 * from the COA).
 *
 * Validated by the PURE core, attributed to whoever set it, audited.
 */
export async function updateLotReceivedDateAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const parsed = parseReceivedDateInput(formData.get("received_on") as string | null);
  if (!parsed.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(parsed.error));
  }

  const before = await getLotById(lotId);
  if (!before) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That lot no longer exists."));
  }
  // `received_on` is now a first-class column on InventoryLot (migration 0214),
  // so this reads straight off the typed row — no cast needed.
  const beforeReceivedOn = before.received_on ?? null;

  const result = await updateLotReceivedDate(lotId, parsed.receivedOn, session.userId);
  if (!result.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(result.error));
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.received_date_set",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { received_on: beforeReceivedOn },
    after: {
      received_on: parsed.receivedOn,
      received_on_source: parsed.receivedOn ? "owner_entered" : null,
      changes: [buildReceivedDateSummary(beforeReceivedOn, parsed.receivedOn)],
    },
  });

  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  redirect(`/admin/inventory/${lotId}?saved=1`);
}

function lotErr(lotId: string, anchor: string, msg: string): never {
  redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(msg) + `#${anchor}`);
}

/**
 * S37 — link a lot that has NO product key to a key that really exists.
 *
 * Narrow door, not an edit: LOCKED_LOT_FIELDS still lists pos_product_key.
 * Refuses when the lot already has a key (pure check for the message, then
 * the guard in the UPDATE for the race), requires the key to resolve on the
 * published menu or in Product Onboarding, writes provenance
 * (owner_entered) and an audit event.
 */
export async function linkLotProductAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const parsed = parseLinkKeyInput(formData.get("pos_product_key") as string | null);
  if (!parsed.ok) lotErr(lotId, PRODUCT_LINK_ANCHOR, parsed.error);

  const before = await getLotById(lotId);
  if (!before) lotErr(lotId, PRODUCT_LINK_ANCHOR, "That lot no longer exists.");
  const gate = productLinkEligibility(before);
  if (!gate.ok) lotErr(lotId, PRODUCT_LINK_ANCHOR, refusalMessage(gate.reason));

  const found = await loadProductKeyEvidence(parsed.value);
  if (!found.ok) lotErr(lotId, PRODUCT_LINK_ANCHOR, found.error);
  const resolved = resolveKeyEvidence(found.evidence);
  if (!resolved.ok) lotErr(lotId, PRODUCT_LINK_ANCHOR, resolved.error);

  const result = await linkLotProductKey(lotId, parsed.value, session.userId);
  if (!result.ok) lotErr(lotId, PRODUCT_LINK_ANCHOR, result.error);
  if (!result.linked) lotErr(lotId, PRODUCT_LINK_ANCHOR, refusalMessage("key_already_set"));

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.product_linked",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { pos_product_key: before.pos_product_key ?? null },
    after: {
      pos_product_key: parsed.value,
      pos_product_key_source: "owner_entered",
      resolved_from: resolved.where,
      changes: [`Linked to product key ${parsed.value} (found on ${resolutionLabel(resolved.where)})`],
    },
  });

  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  redirect(`/admin/inventory/${lotId}?saved=1#${PRODUCT_LINK_ANCHOR}`);
}

/**
 * S37 — attach an ALREADY-IMPORTED lab result to a lot that has none.
 * Refuses when a COA is already linked (message + guard in the UPDATE),
 * verifies the lab result exists, audits the link.
 */
export async function linkLotCoaAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const choice = parseLabResultChoice(formData.get("lab_result_id") as string | null);
  if (!choice.ok) lotErr(lotId, COA_ANCHOR, choice.error);

  const before = await getLotById(lotId);
  if (!before) lotErr(lotId, COA_ANCHOR, "That lot no longer exists.");
  const gate = coaLinkEligibility(before);
  if (!gate.ok) lotErr(lotId, COA_ANCHOR, refusalMessage(gate.reason));

  const exists = await labResultExists(choice.value);
  if (!exists.ok) lotErr(lotId, COA_ANCHOR, exists.error);
  if (!exists.exists) lotErr(lotId, COA_ANCHOR, "That lab result no longer exists. Search again.");

  const result = await linkLotLabResult(lotId, choice.value, session.userId);
  if (!result.ok) lotErr(lotId, COA_ANCHOR, result.error);
  if (!result.linked) lotErr(lotId, COA_ANCHOR, refusalMessage("coa_already_linked"));

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.coa_linked",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { lab_result_id: before.lab_result_id ?? null },
    after: { lab_result_id: choice.value, changes: [`Attached lab result ${choice.value}`] },
  });

  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  redirect(`/admin/inventory/${lotId}?saved=1#${COA_ANCHOR}`);
}

/**
 * D207d - "help me unlock these last three manifests and the one off lots that
 * need coas": the lot page's "Attach the COA document" box. A pasted COA link
 * (Google Drive / Dropbox / a lab's link) or an uploaded PDF; the certificate
 * for this lot is read, attached fill-only (never replaces a lab result, never
 * a destroyed lot) and audited. The upload wins when both are given.
 */
export async function attachLotCoaDocumentAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const before = await getLotById(lotId);
  if (!before) lotErr(lotId, MANUAL_COA_ANCHOR, "That lot no longer exists.");
  const gate = coaLinkEligibility(before);
  if (!gate.ok) lotErr(lotId, MANUAL_COA_ANCHOR, refusalMessage(gate.reason));

  const file = formData.get("coa_file");
  const linkRaw = (formData.get("coa_link") as string | null) ?? "";
  let bytes: Uint8Array | null = null;
  let label = "";
  let source = "";
  if (file && typeof file === "object" && "arrayBuffer" in file && (file as File).size > 0) {
    const f = file as File;
    const buf = new Uint8Array(await f.arrayBuffer());
    const chk = checkManualCoaUpload(f.name, f.size, buf.subarray(0, 8));
    if (!chk.ok) lotErr(lotId, MANUAL_COA_ANCHOR, chk.error);
    else {
      bytes = buf;
      label = chk.label;
      source = "upload";
    }
  } else {
    const link = parseManualCoaLink(linkRaw);
    if (!link.ok) lotErr(lotId, MANUAL_COA_ANCHOR, link.error);
    else {
      const got = await fetchManualCoaPdf(link.url);
      if (!got.ok) lotErr(lotId, MANUAL_COA_ANCHOR, got.error);
      else {
        bytes = got.bytes;
        label = link.label;
        source = link.url;
      }
    }
  }
  if (!bytes) lotErr(lotId, MANUAL_COA_ANCHOR, "Paste the COA link or choose the PDF first.");

  const res = await attachCoaDocumentToLot(lotId, bytes as Uint8Array, label, session.userId);
  if (!res.ok) lotErr(lotId, MANUAL_COA_ANCHOR, res.error);
  const done = res as Extract<typeof res, { ok: true }>;

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: MANUAL_COA_AUDIT,
    entityType: "inventory_lot",
    entityId: lotId,
    before: { lab_result_id: before.lab_result_id ?? null },
    after: {
      lab_result_id: done.labId,
      labtest_id: done.labtestId,
      matched_by: done.by,
      reused: done.reused,
      archived: done.archived,
      source: source === "upload" ? `uploaded ${label}` : source.slice(0, 300),
      changes: [`Attached COA ${done.labtestId} from ${source === "upload" ? "an uploaded PDF" : "a pasted link"}`],
    },
  });

  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/fix-later");
  redirect(`/admin/inventory/${lotId}?saved=1&lot_msg=${encodeURIComponent(done.note)}#${MANUAL_COA_ANCHOR}`);
}

/**
 * SLICE 77 — correct the descriptive linkage on a lot: vendor, brand, strain
 * name, strain type. These are the ONLY legally hand-editable lot fields
 * (lot-edit-core is the whitelist gatekeeper); quantities, lot codes, costs,
 * LCB classification and COA links stay locked to manifests + audited
 * adjustments. Vendor/brand ids are verified against the REAL vendors/brands
 * tables, vendor⇄brand consistency is enforced, and the change lands in the
 * audit trail as a plain-English "old → new" summary.
 */
export async function updateLotDetailsAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const parsed = parseLotEditInput({
    vendor_id: formData.get("vendor_id") as string | null,
    brand_id: formData.get("brand_id") as string | null,
    strain_name: formData.get("strain_name") as string | null,
    strain_type: formData.get("strain_type") as string | null,
  });
  if (!parsed.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(parsed.error));
  }
  const patch = parsed.patch;

  const before = await getLotById(lotId);
  if (!before) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That lot no longer exists."));
  }

  // Verify the ids point at REAL rows (never trust form input).
  const [vendor, brand] = await Promise.all([
    patch.vendor_id ? getVendorById(patch.vendor_id) : Promise.resolve(null),
    patch.brand_id ? getBrandById(patch.brand_id) : Promise.resolve(null),
  ]);
  if (patch.vendor_id && !vendor) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That vendor isn't in the vendors database — pick one from the list."));
  }
  if (patch.brand_id && !brand) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That brand isn't in the brands database — pick one from the list."));
  }
  // VB S1 (owner, verbatim): "Changing vendors should be hard blocked by all
  // but the owner." Enforced HERE, not only by the disabled select: a
  // non-owner's form that names a different vendor is refused outright.
  const vendorGate = decideVendorChange(before.vendor_id, patch.vendor_id, can(session.profile.role, "vendors.reassign"));
  if (!vendorGate.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(vendorGate.error));
  }
  // VB S1: a brand whose home vendor differs is ALLOWED (it used to refuse
  // here: "That brand belongs to a different vendor" - the owner's "will not
  // let me change the brand"). It earns a plain note instead.
  const homeVendor =
    brand?.vendor_id && brand.vendor_id !== patch.vendor_id ? await getVendorById(brand.vendor_id) : null;
  const crossNote = crossVendorBrandNote(brand?.display_name ?? null, brand, patch.vendor_id, homeVendor?.display_name ?? null);

  const result = await updateLotDetails(lotId, patch, session.userId);
  if (!result.ok) {
    redirect(`/admin/inventory/${lotId}?error=save`);
  }

  const summary = buildLotEditSummary(
    {
      vendor: before.vendor_name,
      brand: before.brand_name,
      strain_name: before.strain_name,
      strain_type: before.strain_type,
    },
    {
      vendor: vendor?.display_name ?? null,
      brand: brand?.display_name ?? null,
      strain_name: patch.strain_name,
      strain_type: patch.strain_type,
    },
  );
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.details_edited",
    entityType: "inventory_lot",
    entityId: lotId,
    before: {
      vendor: before.vendor_name,
      brand: before.brand_name,
      strain_name: before.strain_name,
      strain_type: before.strain_type,
    },
    after: { changes: summary, patch },
  });

  // R33: a lot edit used to stop at inventory_lots — the website card, the
  // approved onboarding draft and the strain knowledge overlay never heard
  // about it, so the customer site kept the old strain type / vendor / brand.
  // Push the correction everywhere that shows it (the pure plans live in
  // lot-strain-propagation-core + lot-details-propagation-core).
  const strainChanged = strainTypeChanged(before.strain_type, patch.strain_type);
  const names = changedNameFacts(
    {
      vendorName: before.vendor_name,
      vendorId: before.vendor_id,
      brandName: before.brand_name,
      brandId: before.brand_id,
      strainName: before.strain_name,
    },
    {
      vendorName: vendor?.display_name ?? null,
      vendorId: patch.vendor_id,
      brandName: brand?.display_name ?? null,
      brandId: patch.brand_id,
      strainName: patch.strain_name,
    },
  );
  let banner = "";
  if (strainChanged || hasNameChange(names)) {
    const outcome = await propagateLotCorrections({
      lotId,
      strainType: strainChanged ? { value: patch.strain_type } : null,
      names,
      target: { strainName: patch.strain_name, vendorId: patch.vendor_id, brandId: patch.brand_id },
    });
    if (outcome.strain) {
      await recordAudit({
        actorId: session.userId,
        actorEmail: session.email,
        action: LOT_STRAIN_PROPAGATED_AUDIT,
        entityType: "inventory_lot",
        entityId: lotId,
        before: { strain_type: before.strain_type },
        after: { ...outcome.strain },
      });
    }
    if (outcome.details) {
      await recordAudit({
        actorId: session.userId,
        actorEmail: session.email,
        action: LOT_DETAILS_PROPAGATED_AUDIT,
        entityType: "inventory_lot",
        entityId: lotId,
        before: { names },
        after: { ...outcome.details },
      });
    }
    if (outcome.websiteChanged) revalidatePublicMenuSurfaces();
    banner = lotDetailsBanner(outcome.strain, outcome.details);
  }

  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  const msg = [banner, crossNote].filter(Boolean).join(" ");
  redirect(`/admin/inventory/${lotId}?saved=1` + (msg ? `&lot_msg=${encodeURIComponent(msg)}` : ""));
}

/**
 * R33 — "Send to website": re-push THIS lot's current strain type to its
 * website cards + approved drafts. Used by the drift notice on the lot page
 * when the live card shows a different type than the lot (e.g. a card
 * published before R33, when lot edits never reached the website).
 */
export async function pushLotStrainTypeAction(lotId: string) {
  const session = await requirePermission("inventory.manage");
  const lot = await getLotById(lotId);
  if (!lot) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That lot no longer exists."));
  }
  if (!lot.strain_type) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("Pick a strain type for this lot first, then send it to the website."));
  }
  const outcome = await propagateLotCorrections({
    lotId,
    strainType: { value: lot.strain_type },
    names: {},
    target: { strainName: lot.strain_name, vendorId: lot.vendor_id, brandId: lot.brand_id },
  });
  if (outcome.strain) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: LOT_STRAIN_PROPAGATED_AUDIT,
      entityType: "inventory_lot",
      entityId: lotId,
      before: { strain_type: lot.strain_type, trigger: "send_to_website" },
      after: { ...outcome.strain },
    });
  }
  if (outcome.websiteChanged) revalidatePublicMenuSurfaces();
  const banner = lotDetailsBanner(outcome.strain, null);
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  redirect(`/admin/inventory/${lotId}?saved=1` + (banner ? `&lot_msg=${encodeURIComponent(banner)}` : ""));
}

/**
 * Option A — correct ONE product's WEBSITE Type & Category (the values our menu
 * filters by), from the Inventory Detail corrections section. This is the
 * per-product override the pros have: the system auto-resolves Type/Category on
 * import/onboarding, but if that was wrong the owner re-files THIS product here.
 *
 * It behaves EXACTLY like the onboarding approval card:
 *   - pick an EXISTING website category / product type, OR
 *   - create a new one on the fly ("__new__" / "__new_type__"), which is saved
 *     into the SAME registries the Types & Categories page manages
 *     (website_category_types / inventory_types) and is then reusable
 *     everywhere, OR
 *   - keep the current override, OR clear it back to auto-resolution.
 *
 * It NEVER touches the CCRS/LCB columns (inventory_lots.category /
 * inventory_type stay locked — the WA traceability source of truth). The choice
 * is stored in product_classification_overrides (keyed by pos_product_key) and
 * wins at read time on the menu and in the back office. The form is never
 * trusted: every pick is whitelisted against the LIVE registries, and every
 * change lands in the audit trail as a plain-English "old → new" summary.
 *
 * Degrades safely before migration 0150 (upsert returns a friendly message).
 */
export async function updateLotWebsiteClassificationAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const lot = await getLotById(lotId);
  if (!lot) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That lot no longer exists."));
  }
  const key = (lot.pos_product_key ?? "").trim();
  if (!key) {
    redirect(
      `/admin/inventory/${lotId}?error=` +
        encodeURIComponent("This lot isn't linked to a POS product key yet, so it can't be re-filed."),
    );
  }

  // LIVE registries — the closed vocabularies every pick is checked against.
  const [categoryRegistry, typeRegistry, currentOverride] = await Promise.all([
    listWebsiteCategoryTypes({ includeInactive: false }),
    listInventoryTypes({ includeInactive: false }),
    getOverrideForKey(key),
  ]);

  const parsed = parseClassificationEdit(
    {
      website_category: formData.get("website_category") as string | null,
      house_type: formData.get("house_type") as string | null,
      new_category_label: formData.get("new_category_label") as string | null,
      new_type_label: formData.get("new_type_label") as string | null,
    },
    {
      validCategoryValues: categoryRegistry.map((c) => c.value),
      validTypeLabels: typeRegistry.map((t) => t.label),
    },
    // Phase 0.4 (G-31, D48): every inventory lot is cannabis (it came from a
    // CCRS manifest), so it can never be filed under a non-cannabis category
    // or type. Refused outright; no override for anyone.
    {
      cannabisLot: true,
      nonCannabisTypeLabels: typeRegistry.filter((t) => isNonCannabisSide(t.website_category)).map((t) => t.label),
    },
  );
  if (!parsed.ok) {
    if (parsed.error.includes("crosses the cannabis line") || parsed.error.includes(CANNABIS_LINE_RULE)) {
      await recordAudit({
        actorId: session.userId,
        actorEmail: session.email,
        action: "cannabis_line.refused",
        entityType: "inventory_lot",
        entityId: lotId,
        after: {
          entry_point: "lot_classification_override",
          pos_product_key: key,
          website_category: formData.get("website_category"),
          new_category_label: formData.get("new_category_label"),
          house_type: formData.get("house_type"),
        },
      });
    }
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(parsed.error));
  }

  // The effective website category BEFORE this edit — the override if set, else
  // the auto-resolution. Needed to map a newly-created product type, and for
  // the audit "old → new" summary.
  const beforeResolution = await resolveWebsiteCategoryForLot({
    posProductKey: lot.pos_product_key,
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    category: lot.category,
  });
  const beforeCategory = currentOverride?.website_category ?? beforeResolution.websiteCategory;
  const beforeType = currentOverride?.house_type ?? null;

  const admin = createSupabaseAdminClient();

  // Create-on-the-fly: website category ("__new__"). Same pure gatekeeper as
  // Settings → Types, same table, same audit — then the new value is the pick.
  let createdCategory: string | null = null;
  if (parsed.category.kind === "create") {
    const v = validateCategoryDraft({
      label: parsed.category.newLabel,
      existingValues: categoryRegistry.map((c) => c.value),
    });
    if (!v.ok) {
      redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(v.error));
    }
    const { error } = await admin.from("website_category_types").insert({
      value: v.value,
      label: v.label,
      helper: "",
      sort_order: v.sort_order,
      is_active: true,
      is_system: false,
    });
    if (error) {
      redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(error.message));
    }
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "website_category.created",
      entityType: "website_category_type",
      entityId: v.value,
      after: { value: v.value, label: v.label, created_during: "inventory_detail_correction" },
    });
    createdCategory = v.value;
  }

  // Create-on-the-fly: product type ("__new_type__"). Mapped to the website
  // category this product files under (the just-chosen/created category if any,
  // otherwise the current effective category) so the new type is grouped
  // correctly everywhere from day one.
  let createdType: string | null = null;
  if (parsed.type.kind === "create") {
    const v = validateInventoryTypeDraft({
      label: parsed.type.newLabel,
      existingKeys: typeRegistry.map((t) => t.key),
    });
    if (!v.ok) {
      redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(v.error));
    }
    const mappedCategory =
      createdCategory ??
      (parsed.category.kind === "set" ? parsed.category.value : null) ??
      beforeCategory ??
      null;
    // Phase 0.4 (G-31): a type created from a cannabis lot is cannabis.
    const typeRefusal = cannabisLotTargetRefusal(mappedCategory);
    if (typeRefusal) {
      redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(typeRefusal));
    }
    const { error } = await admin.from("inventory_types").insert({
      key: v.key,
      label: v.label,
      notes: "Created during an inventory-detail correction.",
      website_category: mappedCategory,
      is_active: true,
      is_system: false,
    });
    if (error) {
      redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(error.message));
    }
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inventory_type.created",
      entityType: "inventory_type",
      entityId: v.key,
      after: {
        key: v.key,
        label: v.label,
        website_category: mappedCategory,
        created_during: "inventory_detail_correction",
      },
    });
    createdType = v.label;
  }

  // Fold each decision against the CURRENT stored override to get the new
  // stored values. "keep" preserves the existing override; "clear" nulls it.
  const nextCategory = resolveOverrideValue(
    parsed.category,
    currentOverride?.website_category ?? null,
    createdCategory,
  );
  const nextType = resolveOverrideValue(
    parsed.type,
    currentOverride?.house_type ?? null,
    createdType,
  );

  const result = await upsertOverride(
    key,
    { website_category: nextCategory, house_type: nextType, note: currentOverride?.note ?? null },
    session.userId,
  );
  if (!result.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(result.error));
  }

  const summary = buildClassificationAuditSummary(
    { category: beforeCategory, type: beforeType },
    { category: nextCategory, type: nextType },
  );
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.website_classification_edited",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { pos_product_key: key, website_category: beforeCategory, house_type: beforeType },
    after: {
      pos_product_key: key,
      website_category: nextCategory,
      house_type: nextType,
      changes: summary,
    },
  });

  // The override wins at read time on the menu and in the back office, so
  // refresh both surfaces.
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  // R33: the full public refresh (data tag + every page incl. /menu/products/[id]),
  // not just "/menu" — a bare path left the 60s data cache and the PDP stale.
  revalidatePublicMenuSurfaces();
  redirect(`/admin/inventory/${lotId}?saved=1`);
}

/**
 * T-324 — correct the AFTER-TAX (out-the-door) SELL price of ONE lot, from the
 * Inventory Detail corrections section.
 *
 * The owner types the price the customer pays at the register (tax already
 * folded in). We:
 *   1. HARD-BLOCK any price below the statutory cost+tax floor
 *      (ceil(cost × divisor) — RCW 69.50.357 / WAC 314-55-155; CCRS/LCB do not
 *      tolerate below-acquisition-cost pricing) with a plain-English reason.
 *   2. Write the new price to EXACTLY this lot's menu variant
 *      (source_variant_id = "${pos_product_key}-onboarded") on every LIVE menu
 *      version — the published one (customers see it immediately) and any
 *      staged one — and re-derive that card's "starting at" rollup to the
 *      cheapest variant. It NEVER touches any sibling variant's price, so
 *      mastered-together products are completely unaffected.
 *   3. Record the change in the audit trail (old → new, base + tax breakdown).
 *
 * The category that drives the tax divisor + floor is the SAME website category
 * the menu/cart use for this product (resolveWebsiteCategoryForLot), so the
 * back office can never disagree with what the register charges.
 */
export async function updateLotAfterTaxPriceAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const lot = await getLotById(lotId);
  if (!lot) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That lot no longer exists."));
  }
  const key = (lot.pos_product_key ?? "").trim();
  if (!key) {
    redirect(
      `/admin/inventory/${lotId}?error=` +
        encodeURIComponent(
          "This lot isn't linked to a POS product key yet, so it has no menu price to edit. The link is made automatically when the product goes onto the menu.",
        ),
    );
  }

  // The website category the menu/cart use for THIS product — the single source
  // of truth for the tax divisor and the floor (never guess the category).
  const resolution = await resolveWebsiteCategoryForLot({
    posProductKey: lot.pos_product_key,
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    category: lot.category,
  });

  // Validate + reverse-math + HARD FLOOR, all in the pure core (identical math
  // to the display formula and the register's floor).
  const parsed = parsePriceCorrection({
    afterTaxDollars: formData.get("after_tax_price") as string | null,
    costMinor: lot.unit_cost_minor_units,
    category: resolution.websiteCategory,
  });
  if (!parsed.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(parsed.error));
  }

  // R74 S30: the lot's own size (0294) when linked, so one size of a
  // multi-size Cultivera card can be priced without onboarding.
  const target = { posProductKey: key, menuSourceVariantId: lot.menu_source_variant_id ?? null };
  const state = await getLotPriceState(target);
  if (state.status === "ambiguous") {
    redirect(
      `/admin/inventory/${lotId}?error=` +
        encodeURIComponent(
          "This product has several sizes on one menu card and this lot isn't linked to one yet. Pick this lot's size in \"Which size is this lot?\" first, then set the price.",
        ) + "#lot-size",
    );
  }
  if (state.status !== "priced") {
    redirect(
      `/admin/inventory/${lotId}?error=` +
        encodeURIComponent(
          state.status === "not-on-menu"
            ? "This product isn't on the published menu, so there is no menu price to set yet. Publish the import (or approve it at onboarding) first."
            : "The menu price couldn't be read right now, so nothing was saved. Try again in a moment.",
        ),
    );
  }

  // The price is ONE menu price shared by every lot that sells at it, so the
  // legal floor is the highest cost + tax among those lots, not just this one.
  let sharingLots: SizeLot[] = [];
  try {
    sharingLots =
      state.kind === "linked"
        ? await listLotsSharingSize(key, lot.menu_source_variant_id ?? "")
        : await listActiveLotsForKey(key); // one-size card / onboarded variant: every lot of the key shares it
  } catch (err) {
    redirect(
      `/admin/inventory/${lotId}?error=` +
        encodeURIComponent(`Couldn't check the other lots that share this price (${err instanceof Error ? err.message : "read failed"}), so nothing was saved.`),
    );
  }
  const floor = sharedSizeFloor([{ id: lot.id, lot_code: lot.lot_code, product_name: lot.product_name, unit_cost_minor_units: lot.unit_cost_minor_units }, ...sharingLots], resolution.websiteCategory);
  const sharedRefusal = sharedFloorRefusal(parsed.afterTaxMinor, floor, state.sizeLabel);
  if (sharedRefusal) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(sharedRefusal));
  }

  const before = lot; // captured for the audit "old → new"
  const result = await applyLotAfterTaxPrice(target, parsed.afterTaxMinor);
  if (!result.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(result.error));
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.after_tax_price_edited",
    entityType: "inventory_lot",
    entityId: lotId,
    before: {
      pos_product_key: key,
      product_name: before.product_name,
      cost_minor_units: before.unit_cost_minor_units,
      after_tax_minor_units: state.priceMinor,
    },
    after: {
      pos_product_key: key,
      // R74 S30: which menu price changed and how many lots share it.
      price_match: state.kind,
      menu_source_variant_id: state.kind === "linked" ? lot.menu_source_variant_id ?? null : null,
      size_label: state.sizeLabel,
      lots_sharing_price: floor.lotCount,
      shared_floor_minor_units: floor.floorMinor,
      website_category: resolution.websiteCategory,
      after_tax_minor_units: parsed.afterTaxMinor,
      pre_tax_base_minor_units: parsed.baseMinor,
      tax_inclusive_divisor: parsed.divisor,
      cost_tax_floor_minor_units: parsed.floorMinor,
      menu_versions_updated: result.variantsUpdated,
    },
  });

  // The variant/card price is what the menu + POS bundle read, so refresh both
  // the back office and the customer menu.
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  // R33: the full public refresh (data tag + every page incl. /menu/products/[id]),
  // not just "/menu" — a bare path left the 60s data cache and the PDP stale.
  revalidatePublicMenuSurfaces();
  redirect(`/admin/inventory/${lotId}?saved=1`);
}

/**
 * R74 S30 — "Which size is this lot?" The owner links a lot to one size of
 * its own menu card (inventory_lots.menu_source_variant_id, source "owner",
 * which imports never overwrite), or clears the link. The choices are re-read
 * here from the PUBLISHED card; a size of any other product is refused.
 */
export async function setLotSizeAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const dest = `/admin/inventory/${lotId}`;
  const lot = await getLotById(lotId);
  if (!lot) redirect(dest + "?error=" + encodeURIComponent("That lot no longer exists."));
  const key = (lot.pos_product_key ?? "").trim();
  if (!key) redirect(dest + "?error=" + encodeURIComponent("Link this lot to its product first; then its sizes appear here.") + "#product-link");

  const clear = String(formData.get("clear") ?? "") === "1";
  let sizeId: string | null = null;
  let sizeLabel: string | null = null;
  if (!clear) {
    // The card's sizes, read WITHOUT the current link so the full list shows.
    const state = await getLotPriceState({ posProductKey: key, menuSourceVariantId: null });
    if (state.status !== "priced" && state.status !== "ambiguous") {
      redirect(dest + "?error=" + encodeURIComponent("This product isn't on the published menu, so it has no sizes to pick from yet.") + "#lot-size");
    }
    const pick = checkOwnerSizePick(formData.get("size") as string | null, state.sizes);
    if (!pick.ok) redirect(dest + "?error=" + encodeURIComponent(pick.error) + "#lot-size");
    sizeId = pick.sourceVariantId;
    sizeLabel = pick.option.label;
  }
  const res = await setLotSizeLink(lotId, sizeId);
  if (!res.ok) redirect(dest + "?error=" + encodeURIComponent(res.error) + "#lot-size");
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: clear ? "inventory_lot.size_link_cleared" : "inventory_lot.size_link_set",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { menu_source_variant_id: res.previous, menu_source_variant_source: res.previousSource },
    after: { menu_source_variant_id: sizeId, menu_source_variant_source: sizeId ? "owner" : null, size_label: sizeLabel },
  });
  revalidatePath(dest);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  redirect(dest + "?saved=1#lot-size");
}

/**
 * SLICE 8 — BULK FILL: complete the fields the one-time Cultivera import never
 * carried, across many lots at once.
 *
 * Owner request, verbatim: "Cultivera's data is garbage, and we will need a way
 * to add those fields if they don't exist in the Cultivera data ... allow me to
 * enter that data the one time and then it respects the locked fields rules
 * that protect my license from compliance issues."
 *
 * THE SHAPE OF THE SAFETY (three independent layers, deliberately redundant):
 *
 *  1. The PURE planner (bulk-fill-core) decides eligibility from rows we read
 *     HERE, server-side. The client's posted row data is never trusted — the
 *     form supplies only ids and a value.
 *  2. This action re-reads every selected lot from the database immediately
 *     before planning, so a stale page cannot cause a wrong write.
 *  3. The store writer re-asserts blankness IN THE WHERE CLAUSE, so a row
 *     filled in another tab between preview and confirm matches zero rows and
 *     is reported as skipped rather than overwritten.
 *
 * DRAFTS-ONLY (standing rule 3): `mode=preview` computes and returns the plan
 * WITHOUT writing anything. Only an explicit `mode=apply` — which the UI reaches
 * from the confirm button on the preview — performs writes. The research calls
 * this the "changes preview"; the standing rules call it owner review. They are
 * the same requirement, so the implementation serves both.
 */
export async function bulkFillLotsAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const field = String(formData.get("field") ?? "") as BulkFillField;
  const rawValue = formData.get("value") as string | null;
  const mode = String(formData.get("mode") ?? "preview");
  const ids = formData
    .getAll("lot_ids")
    .map((v) => String(v).trim())
    .filter(Boolean);

  // Round 12: return to the SAME filtered list (e.g. the Cultivera gap
  // worklist) instead of dropping every filter. Sanitised by the pure core.
  const returnQs = bulkReturnParams(formData.get("return_qs") as string | null);
  const back = (params: Record<string, string>) => {
    const q = new URLSearchParams(returnQs);
    q.set("bulk", "1");
    for (const [k, v] of Object.entries(params)) q.set(k, v);
    redirect(`/admin/inventory?${q.toString()}`);
  };

  // Phase 0.5 (G-27, D38): "absolutely not. That's illegal. Cost comes from
  // the state CCRS manifest created by the vendor." Unit cost is not a Bulk
  // fill field; a hand-crafted post asking for it is refused by name.
  if ((field as string) === "unit_cost_minor_units") {
    back({ bulkError: CANNABIS_COST_FROM_MANIFEST });
  }
  if (!(BULK_FILLABLE_FIELDS as readonly string[]).includes(field)) {
    back({ bulkError: "Pick a field to fill." });
  }
  if (ids.length === 0) {
    back({ bulkError: "Select at least one lot first." });
  }

  // Layer 2: read the CURRENT state of every selected lot. Cap-immune.
  const lots = await listLotsForBulkFill(ids);

  // Layer 1: the pure planner makes every decision.
  const plan = planBulkFill({
    field,
    rawValue,
    lots,
    todayPacific: pacificToday(),
  });
  if (!plan.ok) {
    back({ bulkError: plan.error });
    return;
  }

  // DRAFTS-ONLY: preview writes NOTHING. The owner sees exactly what would
  // change, then confirms.
  if (mode !== "apply") {
    back({
      bulkField: field,
      bulkValue: String(rawValue ?? ""),
      bulkPreview: String(plan.apply.length),
      bulkSkipped: String(plan.skip.length),
      bulkIds: plan.apply.map((p) => p.lotId).join(","),
    });
    return;
  }

  // Layer 3: apply, one row at a time, each with its own blankness guard.
  let filled = 0;
  let raced = 0;
  const failures: string[] = [];
  for (const item of plan.apply) {
    const res = await applyBulkFill(item.lotId, field, item.value, session.userId);
    if (!res.ok) {
      failures.push(item.lotId);
    } else if (res.filled) {
      filled += 1;
    } else {
      // Matched zero rows: something filled it first. Not an error — a skip.
      raced += 1;
    }
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.bulk_filled",
    entityType: "inventory_lot",
    entityId: plan.apply[0]?.lotId ?? "bulk",
    before: { field, blank_on: plan.apply.length },
    after: {
      field,
      value: plan.value,
      value_display: formatFillValue(field, plan.value),
      source: "owner_entered",
      requested: ids.length,
      filled,
      skipped_ineligible: plan.skip.length,
      skipped_raced: raced,
      failed: failures.length,
      lot_ids: plan.apply.map((p) => p.lotId),
      basis:
        "One-time Cultivera migration enrichment: the import recorded these fields as blank and to be set during enrichment (import-lot-core.ts:291-302). Blanks filled from paperwork; no evidenced value was overwritten.",
    },
  });

  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  // R33: the full public refresh (data tag + every page incl. /menu/products/[id]),
  // not just "/menu" — a bare path left the 60s data cache and the PDP stale.
  revalidatePublicMenuSurfaces();
  back({
    bulkDone: String(filled),
    bulkSkipped: String(plan.skip.length + raced),
    ...(failures.length ? { bulkFailed: String(failures.length) } : {}),
  });
}

/**
 * SLICE 18A — set the COMPLIANCE CLASSIFICATION for one product, from the
 * Inventory Detail corrections section.
 *
 * ───────────────────────────────────────────────────────────────────────────
 * WHY THIS WRITES TO THE MENU AND NOT JUST THE LOT
 *
 * The register enforces the two special limits from the MENU row
 * (live-menu.ts:94-100). Nothing reads those flags back off `inventory_lots`
 * to decide a limit. So an edit that only touched the lot would report
 * "Saved", show the new value on this page, and change nothing at all at the
 * till — a silent no-op, which is worse than an error because nobody
 * investigates a success.
 *
 * The write therefore goes to `menu_items` on the published version plus any
 * staged intake versions, exactly like the after-tax price correction does
 * (price-write-store.ts:259-313), and the lot row is updated alongside it as
 * PROVENANCE so the receiving dock's warning and CCRS-style reporting stay
 * honest about this product.
 *
 * The validation rules are NOT re-implemented here. They come from the same
 * pure gate the receiving door uses (18-0), so the answer a manager gives on
 * this page and the answer a receiver gives at onboarding are checked by one
 * set of rules. tests/compliance/classification-status-parity.test.ts pins
 * that agreement.
 * ───────────────────────────────────────────────────────────────────────────
 */
export async function updateLotComplianceClassificationAction(
  lotId: string,
  formData: FormData,
) {
  const session = await requirePermission("inventory.manage");

  const lot = await getLotById(lotId);
  if (!lot) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("That lot no longer exists."));
  }
  const key = (lot.pos_product_key ?? "").trim();
  if (!key) {
    redirect(
      `/admin/inventory/${lotId}?error=` +
        encodeURIComponent(
          "This lot isn't linked to a POS product key yet, so there's no menu listing to classify.",
        ),
    );
  }

  // Re-derive the shelf SERVER-SIDE. The form is never trusted to say whether
  // a product is in scope: a stale tab, or a hand-edited request, could
  // otherwise disable the gate for a product that needs it most.
  const resolution = await resolveWebsiteCategoryForLot({
    posProductKey: lot.pos_product_key,
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    category: lot.category,
  });
  const override = await getOverrideForKey(key);
  const effectiveCategory = override?.website_category ?? resolution.websiteCategory;

  const assessment = assessReceivingClassification({
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    resolvedWebsiteCategory: effectiveCategory,
  });

  const choice = validateReceivingClassificationChoice({
    assessment,
    otherwiseTaken: formData.get("otherwise_taken") as string | null,
    unitsPerPackage: formData.get("units_per_package") as string | null,
    lowThcLiquid: formData.get("low_thc_liquid") as string | null,
    unitThcMg: formData.get("unit_thc_mg") as string | null,
  });
  if (!choice.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(choice.error));
  }

  // 1. THE ENFORCEMENT WRITE. Do this FIRST: if the menu can't be updated the
  //    change has not taken effect anywhere that matters, and we must not
  //    leave the lot row claiming a classification the register isn't using.
  const applied = await applyClassificationToMenu(key, {
    otherwiseTaken: choice.otherwiseTaken,
    unitsPerPackage: choice.unitsPerPackage,
    lowThcLiquid: choice.lowThcLiquid,
    unitThcMg: choice.unitThcMg,
  });
  if (!applied.ok) {
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent(applied.error));
  }

  // 2. THE PROVENANCE WRITE. Best-effort by design: the enforcement write has
  //    already succeeded, so failing the whole action here would tell the
  //    owner nothing was saved when in fact the register IS enforcing the new
  //    answer. Record the shortfall in the audit instead of lying.
  let lotWriteError: string | null = null;
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("inventory_lots")
      .update({
        otherwise_taken: choice.otherwiseTaken,
        units_per_package: choice.unitsPerPackage,
        low_thc_liquid: choice.lowThcLiquid,
        unit_thc_mg: choice.unitThcMg,
        updated_by: session.userId,
      })
      .eq("id", lotId);
    if (error) lotWriteError = error.message;
  } catch (err) {
    lotWriteError = err instanceof Error ? err.message : String(err);
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.compliance_classification_edited",
    entityType: "inventory_lot",
    entityId: lotId,
    before: {
      pos_product_key: key,
      otherwise_taken: lot.otherwise_taken ?? null,
      units_per_package: lot.units_per_package ?? null,
      low_thc_liquid: lot.low_thc_liquid ?? null,
      unit_thc_mg: lot.unit_thc_mg ?? null,
    },
    after: {
      pos_product_key: key,
      otherwise_taken: choice.otherwiseTaken,
      units_per_package: choice.unitsPerPackage,
      low_thc_liquid: choice.lowThcLiquid,
      unit_thc_mg: choice.unitThcMg,
      provenance: choice.provenance,
      resolved_website_category: effectiveCategory,
      menu_versions_updated: applied.versionsUpdated,
      menu_rows_updated: applied.rowsUpdated,
      // Present ONLY when the provenance write failed, so a reader can tell
      // "the register is enforcing this but the lot row disagrees".
      ...(lotWriteError ? { lot_row_write_failed: lotWriteError } : {}),
      basis:
        "WAC 314-55-095(1)(d)(i)(D) ten-unit 'otherwise taken into the body' limit and (E)/(F) low-THC liquid limit. Set by a manager on the inventory detail page; written to the published menu (the surface the register enforces from) and mirrored onto the lot row as provenance.",
    },
  });

  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  // R33: the full public refresh (data tag + every page incl. /menu/products/[id]),
  // not just "/menu" — a bare path left the 60s data cache and the PDP stale.
  revalidatePublicMenuSurfaces();
  // Phase 4b (G-32 item 10, F-05b-13): a failed lot-row copy is shown, not hidden behind "saved".
  redirect(
    `/admin/inventory/${lotId}?` +
      (lotWriteError ? `class_warn=${encodeURIComponent(lotWriteError.slice(0, 300))}` : "saved=1"),
  );
}

/**
 * SLICE 18 — RESTORE TO SALE: the undo the "86" button never had.
 *
 * Owner: "I will test that while you build the proper restore to sale button."
 *
 * `/api/pos/stock-flag` lets the register pull a listing off the menu, and its
 * own header promised that "bringing an item back is a back-office action".
 * Slice 16 recon proved that action did not exist anywhere under src/app/admin
 * — every 86 was permanent. This is it.
 *
 * SAFETY: this does NOT set "in-stock". It recomputes the status from the live
 * lot units via the pure `decideRestore`, so the one-way property the flag was
 * protecting survives: an item with nothing on the shelf cannot be restored,
 * and the refusal says so plainly. Recall holds and hidden cards outrank stock.
 */
export async function restoreProductToSaleAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");

  const productKey = (formData.get("productKey") as string | null)?.trim() ?? "";
  // Where to send the manager back to — the banner lives on the list page, but
  // the same action is usable from a lot detail page.
  const returnTo = (formData.get("returnTo") as string | null)?.trim() ?? "/admin/inventory";
  const safeReturn = returnTo.startsWith("/admin/inventory") ? returnTo : "/admin/inventory";

  const result = await restoreProductToSale(productKey, {
    userId: session.userId,
    email: session.email,
  });

  // The published menu is what the register, the website and the back office
  // all read, so every surface that could show the stale status is revalidated.
  revalidatePath("/admin/inventory");
  revalidatePromotionSurfaces(); // D195: Promotions re-check price/cost/size/link/status
  // R33: the full public refresh (data tag + every page incl. /menu/products/[id]),
  // not just "/menu" — a bare path left the 60s data cache and the PDP stale.
  revalidatePublicMenuSurfaces();

  const params = new URLSearchParams();
  params.set(result.ok ? "restored" : "restoreError", result.message);
  redirect(`${safeReturn}?${params.toString()}`);
}

/**
 * R28 - "Re-read lab certificate" on the lot page. Reads the lot's lab JSON
 * and COA PDF again (always through LlamaParse as well as the text layer, so
 * the best reading wins), stores the read on lab_results, fills the KB
 * product's empty cannabinoid/terpene fields, and - when something was read -
 * rebuilds the delivery's menu update so a product held for a missing fact can
 * go out with the certificate's figures. Never throws to the page: every
 * outcome is a banner code (coa-panel-core coaRereadCode/coaRereadCopy).
 */
export async function rereadLotCoaAction(lotId: string) {
  const session = await requirePermission("inventory.manage");
  const { extractCoaForLot } = await import("@/lib/inventory/coa-extract");
  const { coaRereadCode, LAB_CERT_ANCHOR } = await import("@/lib/inventory/coa-panel-core");
  let code: string = "error";
  let restaged = false;
  let summary: Record<string, unknown> = {};
  try {
    const run = await extractCoaForLot(lotId, session.userId);
    code = coaRereadCode(run);
    summary = { read: run.read, ok: run.ok, partial: run.partial, failed: run.failed, kbFilled: run.kbFilled, errors: run.errors.slice(0, 3) };
    if (run.read > 0 && run.manifestId) {
      // R30: marry the fresh read to the delivery's onboarding rows (and the
      // strain library) before the menu update is rebuilt. Never throws.
      try {
        const { attachLabFactsToManifestDrafts } = await import("@/lib/catalog/lab-facts-attach");
        const { LAB_FACTS_ATTACH_EVENT, labFactsAttachNote } = await import("@/lib/catalog/lab-facts-attach-core");
        const { logManifestEvent } = await import("@/lib/inventory/intake-store");
        const labRun = await attachLabFactsToManifestDrafts(run.manifestId, session.userId);
        summary.labAttach = { attached: labRun.attached, facts: labRun.facts, kept: labRun.kept, strainsUpdated: labRun.strainsUpdated, unmigrated: labRun.unmigrated, errors: labRun.errors.slice(0, 3) };
        const labNote = labFactsAttachNote(labRun);
        if (labNote) await logManifestEvent(run.manifestId, LAB_FACTS_ATTACH_EVENT, labNote, session.userId);
      } catch (err) {
        console.error("[inventory] COA re-read lab attach failed:", err);
      }
      try {
        const { stageIntakeMenuVersionForManifest } = await import("@/lib/pos/intake-menu-staging");
        const outcome = await stageIntakeMenuVersionForManifest(run.manifestId, session.userId);
        restaged = outcome.staged;
        summary.restage = { staged: outcome.staged, published: outcome.published, reason: outcome.reason ?? null, withheld: outcome.withheld ?? 0 };
      } catch (err) {
        console.error("[inventory] COA re-read restage failed:", err);
        summary.restage = { error: err instanceof Error ? err.message : String(err) };
      }
    }
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inventory_lot.coa_reread",
      entityType: "inventory_lot",
      entityId: lotId,
      after: { code, ...summary },
    });
  } catch (err) {
    console.error("[inventory] rereadLotCoaAction failed:", err);
    code = "error";
  }
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory/drafts");
  revalidatePath("/admin/knowledge-base/products");
  redirect(`/admin/inventory/${lotId}?coa=${code}${restaged ? "&restaged=1" : ""}#${LAB_CERT_ANCHOR}`);
}


/**
 * D207 - "Send to Product Onboarding" for ONE lot whose product is on no
 * published menu card and has no onboarding row (e.g. a delivery refused by
 * accident whose lots were set back to active). Re-checks the verdict on the
 * server, then seeds exactly this lot's draft through the SAME finalize
 * seeder (price suggestion, 2x floor, identity stamp), reads every error and
 * audits. It never changes the lot itself, the menu, or CCRS.
 */
export async function sendLotToOnboardingAction(lotId: string) {
  const session = await requirePermission("inventory.manage");
  const lot = await getLotById(lotId);
  if (!lot) lotErr(lotId, ONBOARD_ANCHOR, "That lot no longer exists.");
  const key = (lot.pos_product_key ?? "").trim();
  const state = await getLotPriceState({ posProductKey: lot.pos_product_key, menuSourceVariantId: lot.menu_source_variant_id ?? null });
  const drafts = key ? await listDraftsForKey(key) : [];
  const verdict = lotOnboardVerdict(
    {
      status: lot.status,
      disposition: (lot as { disposition?: string | null }).disposition ?? null,
      is_sample: lot.is_sample,
      pos_product_key: lot.pos_product_key,
      manifest_id: lot.manifest_id,
    },
    state.status,
    drafts,
  );
  if (verdict.kind === "open_draft" || verdict.kind === "approved") {
    redirect(`/admin/inventory/${lotId}?onb=exists#${ONBOARD_ANCHOR}`);
  }
  if (verdict.kind !== "send") lotErr(lotId, ONBOARD_ANCHOR, verdict.reason);

  const res = await seedDraftsForManifest(lot.manifest_id as string, session.userId, { lotIds: [lotId] });
  if (res.firstError) lotErr(lotId, ONBOARD_ANCHOR, `Onboarding row could not be made: ${res.firstError}`);
  if (res.draftsCreated === 0) {
    // The planner skipped it (a draft appeared, or the key reached the menu
    // between the page load and the click) - say so, never pretend.
    const again = await listDraftsForKey(key);
    if (again && again.some((d) => d.status === "draft" || d.status === "approved")) {
      redirect(`/admin/inventory/${lotId}?onb=exists#${ONBOARD_ANCHOR}`);
    }
    lotErr(lotId, ONBOARD_ANCHOR, "No onboarding row was made (the product may already be on the menu). Reload the page.");
  }

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.sent_to_onboarding",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { on_menu: false, drafts: (drafts ?? []).length },
    after: {
      pos_product_key: key,
      manifest_id: lot.manifest_id,
      disposition: (lot as { disposition?: string | null }).disposition ?? null,
      drafts_created: res.draftsCreated,
      changes: [`Sent to Product Onboarding (key ${key})`],
    },
  });
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory/drafts");
  redirect(`/admin/inventory/${lotId}?onb=sent#${ONBOARD_ANCHOR}`);
}

/**
 * D208 - "I want to set the price in the detail page like all the others."
 *
 * A lot whose product is on no menu card (the five CANNA PROCESSING lots on a
 * delivery refused by mistake) had no price box: the price lives on the menu
 * card, and the card only appears when an onboarding row is approved. This
 * action does that from the lot page, in one step, through the SAME doors:
 *   1. re-check the lot (lotOnboardVerdict, never the form);
 *   2. no onboarding row yet -> seed exactly this lot's row (finalize seeder);
 *   3. approve that row at the typed after-tax price (approveDraftWithPrice:
 *      the 2x cost floor, category, compliance and volume gates all run, and
 *      the approval stages + publishes the menu as onboarding does);
 *   4. re-read the menu to say honestly whether it is live or waiting.
 * The lot's own Website category / Product type picks are passed as the
 * classification so the gate has a person's answer. Every outcome is audited.
 */
export async function setOffMenuLotPriceAction(lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const lot = await getLotById(lotId);
  if (!lot) lotErr(lotId, ONBOARD_ANCHOR, "That lot no longer exists.");
  const key = (lot.pos_product_key ?? "").trim();

  const resolution = await resolveWebsiteCategoryForLot({
    posProductKey: lot.pos_product_key,
    productName: lot.product_name,
    inventoryType: lot.inventory_type,
    category: lot.category,
  });
  const parsed = parsePriceCorrection({
    afterTaxDollars: formData.get("after_tax_price") as string | null,
    costMinor: lot.unit_cost_minor_units,
    category: resolution.websiteCategory,
  });
  if (!parsed.ok) lotErr(lotId, ONBOARD_ANCHOR, parsed.error);

  const state = await getLotPriceState({ posProductKey: lot.pos_product_key, menuSourceVariantId: lot.menu_source_variant_id ?? null });
  if (state.status === "priced" || state.status === "ambiguous") {
    // It reached the menu since the page loaded: the normal price box applies.
    redirect(`/admin/inventory/${lotId}?error=` + encodeURIComponent("This product is on the menu now. Reload the page and use the price box."));
  }
  if (state.status === "unavailable") lotErr(lotId, ONBOARD_ANCHOR, "The menu couldn't be read right now, so nothing was saved. Try again in a moment.");

  const drafts = key ? await listDraftsForKey(key) : [];
  const verdict = lotOnboardVerdict(
    {
      status: lot.status,
      disposition: (lot as { disposition?: string | null }).disposition ?? null,
      is_sample: lot.is_sample,
      pos_product_key: lot.pos_product_key,
      manifest_id: lot.manifest_id,
    },
    state.status,
    drafts,
  );
  const step = offMenuPriceStep(verdict);
  if (step.kind === "refuse") lotErr(lotId, ONBOARD_ANCHOR, step.reason);

  let seeded = 0;
  if (step.kind === "seed_then_approve") {
    const res = await seedDraftsForManifest(lot.manifest_id as string, session.userId, { lotIds: [lotId] });
    if (res.firstError) lotErr(lotId, ONBOARD_ANCHOR, `Onboarding row could not be made: ${res.firstError}`);
    seeded = res.draftsCreated;
  }
  const found = await findOpenDraftForLot(key, lotId);
  if (!found.ok) lotErr(lotId, ONBOARD_ANCHOR, found.error);
  if (!found.draftId) {
    lotErr(lotId, ONBOARD_ANCHOR, "No onboarding row could be found or made for this product, so the price was not saved. Reload the page.");
  }

  // The person's own classification picks on this lot (Website category /
  // Product type), so the approval gate has a human answer.
  const override = await getOverrideForKey(key);
  const result = await approveDraftWithPrice(found.draftId, parsed.afterTaxMinor, session.userId, {
    chosenWebsiteCategory: override?.website_category ?? null,
    chosenHouseType: override?.house_type ?? null,
  });
  if (!result.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inventory_lot.off_menu_price_refused",
      entityType: "inventory_lot",
      entityId: lotId,
      after: { pos_product_key: key, draft_id: found.draftId, drafts_seeded: seeded, after_tax_minor_units: parsed.afterTaxMinor, error: result.error ?? null },
    });
    lotErr(
      lotId,
      ONBOARD_ANCHOR,
      `The price was not saved: ${result.error ?? "the approval was refused"}` +
        (seeded > 0 ? " (An onboarding row was made for it; you can also finish it in Product Onboarding.)" : ""),
    );
  }

  const after = await getLotPriceState({ posProductKey: lot.pos_product_key, menuSourceVariantId: lot.menu_source_variant_id ?? null });
  const live = after.status === "priced";
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.off_menu_price_set",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { on_menu: false, drafts: (drafts ?? []).length },
    after: {
      pos_product_key: key,
      draft_id: found.draftId,
      drafts_seeded: seeded,
      after_tax_minor_units: parsed.afterTaxMinor,
      pre_tax_base_minor_units: parsed.baseMinor,
      website_category: override?.website_category ?? resolution.websiteCategory,
      house_type: override?.house_type ?? null,
      live_menu_price_minor_units: live ? after.priceMinor : null,
      on_menu: live,
      changes: [`Price set to $${(parsed.afterTaxMinor / 100).toFixed(2)} out-the-door from the lot page (approved onto the menu)`],
    },
  });
  revalidatePath(`/admin/inventory/${lotId}`);
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/drafts");
  revalidatePromotionSurfaces();
  revalidatePublicMenuSurfaces();
  redirect(`/admin/inventory/${lotId}?onb=${live ? "priced" : "priced_pending"}#${ONBOARD_ANCHOR}`);
}
