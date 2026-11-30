"use server";

/**
 * CV-ML - "Add the lines Cultivera left out" of a rebuilt Cultivera manifest, from the vendor's own
 * WCIA transfer document (cultivera-missing-lines-core / -store).
 *
 *   loadMissingLinesDocAction  -> fetch the vendor's link (or take the pasted JSON), keep it in the
 *                                 private pos-raw bucket by its sha256, show the preview. Writes no row.
 *   applyMissingLinesAction    -> re-plan ON THE SERVER from the kept document, refuse unless it is
 *                                 exactly the plan the manager previewed (digest), then add the lots.
 *   rollbackMissingLinesAction -> remove only added lots nothing has touched.
 *
 * All need inventory.manage; Apply and Rollback need the attestation tick, and are audited.
 */
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { fetchTransferJson } from "@/lib/inventory/transfer-fetch";
import { applyMissingLines, rollbackMissingLines, saveMissingLinesDoc } from "@/lib/inventory/cultivera-missing-lines-store";
import { MISSING_LINES_AUDIT, isSafeManifestId, isSha256, missingLinesHref } from "@/lib/inventory/cultivera-missing-lines-core";

const MAX_DOC_BYTES = 5_000_000;

function manifestIdFrom(formData: FormData): string {
  const id = String(formData.get("manifestId") ?? "").trim();
  if (!isSafeManifestId(id)) redirect(missingLinesHref("", { error: "Pick the manifest first." }));
  return id;
}

function httpsUrl(v: string): string | null {
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function loadMissingLinesDocAction(formData: FormData): Promise<void> {
  await requirePermission("inventory.manage");
  const manifestId = manifestIdFrom(formData);
  const url = String(formData.get("docUrl") ?? "").trim();
  const pasted = String(formData.get("docJson") ?? "").trim();
  let target = "";
  try {
    let text = "";
    let src = "";
    if (url) {
      const safe = httpsUrl(url);
      if (!safe) throw new Error("The link must start with https://.");
      const r = await fetchTransferJson(safe);
      if (!r.ok) throw new Error(`Could not get the vendor's document: ${r.error}`);
      text = r.jsonText;
      src = r.finalUrl || safe;
    } else if (pasted) {
      text = pasted;
    } else {
      throw new Error("Paste the vendor's transfer link (or the JSON itself).");
    }
    if (Buffer.byteLength(text, "utf8") > MAX_DOC_BYTES) throw new Error("That document is too large to be a transfer manifest.");
    try {
      JSON.parse(text);
    } catch {
      throw new Error("That is not JSON. Use the vendor's WCIA transfer link (the .json one) or paste its contents.");
    }
    const admin = createSupabaseAdminClient();
    const { sha } = await saveMissingLinesDoc(admin, manifestId, text);
    target = missingLinesHref(manifestId, { doc: sha, src });
  } catch (err) {
    unstable_rethrow(err);
    target = missingLinesHref(manifestId, { error: err instanceof Error ? err.message : String(err) });
  }
  redirect(target);
}

export async function applyMissingLinesAction(formData: FormData): Promise<void> {
  const session = await requirePermission("inventory.manage");
  const manifestId = manifestIdFrom(formData);
  const sha = String(formData.get("doc") ?? "");
  const digest = String(formData.get("digest") ?? "");
  const src = httpsUrl(String(formData.get("src") ?? "").trim());
  if (!isSha256(sha)) redirect(missingLinesHref(manifestId, { error: "Load the vendor's document first." }));
  if (String(formData.get("attest") ?? "") !== "1") {
    redirect(missingLinesHref(manifestId, { doc: sha, src: src ?? undefined, error: "Tick the box to confirm you checked the lines against the vendor's manifest and invoice." }));
  }
  if (!/^[0-9a-f]{64}$/.test(digest)) redirect(missingLinesHref(manifestId, { doc: sha, src: src ?? undefined, error: "Preview the lines first." }));
  let target = "";
  try {
    const admin = createSupabaseAdminClient();
    const r = await applyMissingLines(admin, manifestId, sha, { actorId: session.userId, expectedDigest: digest, docUrl: src });
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: MISSING_LINES_AUDIT.applied,
      entityType: "inbound_manifest",
      entityId: manifestId,
      after: {
        docSha256: sha,
        docUrl: src,
        digest,
        added: r.added,
        labsCreated: r.labsCreated,
        labsReused: r.labsReused,
        eventLogged: r.eventLogged,
        summary: r.plan.summary,
        warnings: r.plan.warnings,
      },
    });
    const units = r.plan.summary.addUnits;
    target = missingLinesHref(manifestId, {
      done: `Added ${r.added.length} lot(s), ${units} unit(s), under the barcodes CCRS already holds. They are on the menu register now; adjust any quantity from the lot page.${r.eventLogged ? "" : " (The manifest timeline note could not be written.)"}`,
    });
  } catch (err) {
    unstable_rethrow(err);
    const msg = err instanceof Error ? err.message : String(err);
    try {
      await recordAudit({
        actorId: session.userId,
        actorEmail: session.email,
        action: MISSING_LINES_AUDIT.refused,
        entityType: "inbound_manifest",
        entityId: manifestId,
        after: { docSha256: sha, digest, error: msg.slice(0, 1000) },
      });
    } catch {
      // The refusal is shown on the page either way.
    }
    target = missingLinesHref(manifestId, { doc: sha, src: src ?? undefined, error: msg });
  }
  revalidatePath("/admin/menu-imports/missing-lines");
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  redirect(target);
}

export async function rollbackMissingLinesAction(formData: FormData): Promise<void> {
  const session = await requirePermission("inventory.manage");
  const manifestId = manifestIdFrom(formData);
  if (String(formData.get("attest") ?? "") !== "1") {
    redirect(missingLinesHref(manifestId, { error: "Tick the box to confirm you want the added lots removed." }));
  }
  let target = "";
  try {
    const admin = createSupabaseAdminClient();
    const r = await rollbackMissingLines(admin, manifestId, session.userId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: MISSING_LINES_AUDIT.rolledBack,
      entityType: "inbound_manifest",
      entityId: manifestId,
      after: { removed: r.removed, remove: r.remove, kept: r.kept, remainingAdded: r.remainingAdded },
    });
    target = missingLinesHref(manifestId, {
      done: `Removed ${r.removed} added lot(s).${r.kept.length ? ` Kept ${r.kept.length}: ${r.kept.map((k) => `${k.barcode} (${k.why})`).join("; ")}.` : ""}`,
    });
  } catch (err) {
    unstable_rethrow(err);
    target = missingLinesHref(manifestId, { error: err instanceof Error ? err.message : String(err) });
  }
  revalidatePath("/admin/menu-imports/missing-lines");
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  redirect(target);
}
