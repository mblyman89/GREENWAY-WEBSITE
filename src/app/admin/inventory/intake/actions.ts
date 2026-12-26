"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { parseVendorJson, type ParsedManifest } from "@/lib/inventory/intake-parser";
import { fetchTransferJson } from "@/lib/inventory/transfer-fetch";
import {
  stageManifest,
  rejectManifest,
  setLotDisposition,
  finalizeManifestDispositions,
  gatherSampleCapNotice,
  logManifestEvent,
  setManifestInvoiceOverride,
  dismissDuplicateManifest,
  setLotVendorInventoryId,
  setLotDockCount,
  suspectedDuplicateOf,
} from "@/lib/inventory/intake-store";
import { recordAudit } from "@/lib/auth/audit";
import { checkInvoiceTotal } from "@/lib/inventory/invoice-total-check-core";
import { duplicateDeliveryGuard } from "@/lib/inventory/duplicate-delivery-guard-core";
import { normalizeOwnerVendorId } from "@/lib/compliance/ccrs-transfer-core";
import { sendSampleCapVendorNotice } from "@/lib/compliance/sample-cap-notify";
import { normalizeRejection } from "@/lib/inventory/intake-disposition-core";
import { isMigrationStockResult, receiptEventFor } from "@/lib/inventory/manifest-event-labels-core";
import { shouldMarkArrivedOnFinalize } from "@/lib/inventory/finalize-label-core";
import { MISSING_LINES_REFUSAL } from "@/lib/inventory/intake-staging-core";
import {
  parseCcrsManifestCsv,
  ccrsToParsedManifest,
  ccrsTransportToParsed,
} from "@/lib/inventory/ccrs-manifest-csv-core";
import { parsePdfManifest } from "@/lib/inventory/pdf-extract";
import { makeCapturingRecovery } from "@/lib/inbound-email/llamaparse-recovery";
import { recordManifestParseStatus } from "@/lib/inbound-email/llamaparse-status-server";

/** Shared: parse + stage a JSON payload, redirect on each failure mode. */
async function stageJsonText(
  jsonText: string,
  actorId: string,
  sourceUrl: string | null,
) {
  const parsed = parseVendorJson(jsonText);
  if (!parsed.ok) {
    redirect(`/admin/inventory/intake?error=parse`);
  }
  if (parsed.manifest.lines.length === 0) {
    redirect(`/admin/inventory/intake?error=nolines`);
  }

  let rawPayload: unknown = jsonText;
  try {
    rawPayload = JSON.parse(jsonText);
  } catch {
    rawPayload = jsonText;
  }

  const staged = await stageManifest(parsed.manifest, rawPayload, actorId, {
    sourceUrl,
  });
  revalidatePath("/admin/inventory/intake");
  if (!staged.ok) {
    redirect(`/admin/inventory/intake?error=save`);
  }
  redirect(`/admin/inventory/intake/${staged.manifestId}?staged=1`);
}

export async function importManifestAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const jsonText = (formData.get("json_text") as string | null)?.trim() ?? "";
  if (!jsonText) {
    redirect("/admin/inventory/intake?error=empty");
  }
  await stageJsonText(jsonText, session.userId, null);
}

/**
 * Import by pasting the WCIA "Transfer Data Link" URL from the order email.
 * We fetch the JSON server-side (collapsing the doubled-prefix link bug) so the
 * employee never has to open and copy the raw JSON — and never has to click each
 * per-product COA link, since the transfer JSON already embeds them all.
 */
export async function importManifestFromUrlAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const url = (formData.get("transfer_url") as string | null)?.trim() ?? "";
  if (!url) {
    redirect("/admin/inventory/intake?error=emptyurl");
  }

  const fetched = await fetchTransferJson(url);
  if (!fetched.ok) {
    redirect(`/admin/inventory/intake?error=fetch`);
  }

  await stageJsonText(fetched.jsonText, session.userId, fetched.finalUrl);
}

/**
 * Import the OFFICIAL Washington CCRS Transportation Manifest CSV (the file the
 * sending licensee uploads to CCRS, or its downloadable template). Grounded in
 * the LCB spec (see src/lib/inventory/ccrs-manifest-csv-core.ts). CCRS carries
 * only identifiers + quantities + lab-test id — NOT product names/prices/COAs —
 * so the staged lines are sparse DRAFTS that staff enrich during review. We also
 * seed the transport chain-of-custody + ETA from the manifest header.
 */
export async function importManifestCsvAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const csvText = (formData.get("csv_text") as string | null)?.trim() ?? "";
  if (!csvText) {
    redirect("/admin/inventory/intake?error=emptycsv");
  }

  const parsed = parseCcrsManifestCsv(csvText);
  if (!parsed.ok) {
    redirect("/admin/inventory/intake?error=csvparse");
  }
  const mapped = ccrsToParsedManifest(parsed);
  if (mapped.lines.length === 0) {
    redirect("/admin/inventory/intake?error=nolines");
  }

  // Adapt to the shared ParsedManifest shape stageManifest expects. The CCRS
  // header's transport block rides along on the H15a `transport` channel, so
  // stageManifest seeds chain-of-custody + ETA the same way it does for WCIA
  // JSON and PDF manifests (one path, one audit-trail note).
  const manifest: ParsedManifest = {
    manifest_number: mapped.manifest_number,
    vendor_label: mapped.vendor_label,
    vendor_license: mapped.vendor_license,
    transfer_date: mapped.transfer_date,
    source_format: "ccrs-csv",
    lines: mapped.lines,
    warnings: mapped.warnings,
    transport: ccrsTransportToParsed(mapped.transport),
  };

  const staged = await stageManifest(manifest, csvText, session.userId, {
    sourceUrl: null,
  });
  revalidatePath("/admin/inventory/intake");
  if (!staged.ok) {
    redirect("/admin/inventory/intake?error=save");
  }

  redirect(`/admin/inventory/intake/${staged.manifestId}?staged=1&csv=1`);
}

/**
 * Import a WA LCB "Internal Shipping Document (Third Party)" PDF (the manifest a
 * vendor emails as a PDF instead of, or alongside, the JSON). Text is extracted
 * with unpdf (serverless-safe) and parsed by pdf-manifest-core. The PDF carries
 * NO price/COA, so the staged lines are SPARSE DRAFTS (lot id, product name,
 * type, shipped qty) that staff enrich during review — same drafts-only rule as
 * the CSV path. Prefer the JSON when available; this is for PDF-only manifests.
 */
export async function importManifestPdfAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const file = formData.get("pdf_file");
  if (!(file instanceof File) || file.size === 0) {
    redirect("/admin/inventory/intake?error=emptypdf");
  }
  const f = file as File;
  const name = (f.name ?? "").toLowerCase();
  const type = (f.type ?? "").toLowerCase();
  if (!name.endsWith(".pdf") && !type.includes("pdf")) {
    redirect("/admin/inventory/intake?error=notpdf");
  }

  const bytes = new Uint8Array(await f.arrayBuffer());
  // LlamaParse-primary (vision) for manual uploads too — a scanned or
  // partial-text PDF uploaded by hand gets the same full read as the intake.
  // PR-A: a capturing recovery remembers which engine won so we can record an
  // authoritative, manifest-tagged parse-status row after staging.
  const cap = makeCapturingRecovery();
  const parsed = await parsePdfManifest(bytes, cap.recover);
  if (!parsed.ok) {
    // Distinguish "not a manifest" from "unreadable/scanned" for the reviewer.
    const code = parsed.text == null ? "pdfscanned" : "pdfparse";
    redirect(`/admin/inventory/intake?error=${code}`);
  }

  const staged = await stageManifest(parsed.manifest, parsed.text, session.userId, {
    sourceUrl: null,
  });
  // PR-A: record the parse status against the staged manifest (best-effort).
  await recordManifestParseStatus(parsed.manifest.manifest_number, cap.lastOutcome(), {
    actorId: session.userId,
  });
  revalidatePath("/admin/inventory/intake");
  if (!staged.ok) {
    redirect("/admin/inventory/intake?error=save");
  }
  redirect(`/admin/inventory/intake/${staged.manifestId}?staged=1&pdf=1`);
}

// S-11 (GAP M-8): the legacy acceptManifestAction was RETIRED. It flipped every
// quarantined lot to active WITHOUT the lot-activation compliance gate (CCRS id,
// COA on record, passing lab result). All manifest acceptance now goes through
// finalizeManifestAction → finalizeManifestDispositions, which evaluates every
// accepted lot against evaluateLotBatchActivation and HOLDS dirty lots.
// A grep-guard (scripts/compliance/check-activation-gate.ts) fails the checks
// if an ungated activation path ever reappears.

export async function setManifestLifecycleAction(manifestId: string, status: "in_transit" | "received") {
  const session = await requirePermission("inventory.manage");
  const { setManifestLifecycle } = await import("@/lib/inventory/intake-store");
  const result = await setManifestLifecycle(manifestId, status, session.userId);
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  revalidatePath("/admin/inventory/intake");
  if (!result.ok) {
    redirect(`/admin/inventory/intake/${manifestId}?error=lifecycle`);
  }

  // ── books-81: THE RECEIVING WIRE ──────────────────────────────────────
  // Marking a delivery "received" is the moment its cost becomes inventory,
  // so this is where the goods-receipt journal is raised. Until now the
  // builder existed and nothing called it, which is why the census scored
  // vendor_cycle.goods_received as reachable=MISSING (D-61 / D-34).
  //
  // The physical fact and the accounting fact are recorded SEPARATELY and in
  // that order, deliberately. The goods really did arrive; refusing to record
  // that because the books had a question would put the warehouse out of step
  // with reality and encourage people to work around the system. So the
  // status flip above always stands, and a refusal here is surfaced as a
  // banner on the same page rather than by rolling back the receipt.
  //
  // The refusal is NOT swallowed: `booksError` carries the reason to the
  // screen. A silent catch would recreate the exact defect this slice closes
  // — a wire that looks connected and posts nothing.
  let booksNote = "";
  if (status === "received") {
    try {
      const { postManifestReceipt } = await import("@/lib/accounting/receipt-service");
      // The Pacific business date the goods physically arrived. Built from
      // the repo's existing `pacificParts` helper rather than `toISOString()`,
      // which would roll a late-afternoon Pacific delivery onto TOMORROW's
      // date in UTC and land it in the wrong accounting period. Passed
      // explicitly so the caller owns the business-date decision.
      const { pacificParts } = await import("@/lib/reports/timezone");
      const p = pacificParts(new Date());
      const receivedDate = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
      const booked = await postManifestReceipt(manifestId, receivedDate);
      booksNote = booked.ok || isMigrationStockResult(booked)
        ? `&books=${encodeURIComponent(booked.code)}`
        : `&booksError=${encodeURIComponent(booked.message.slice(0, 300))}`;
      // S29: the answer also lands on the delivery's permanent timeline, so a
      // refusal is still visible on the Accounting tab after a reload (the
      // URL param only covers the immediate redirect, F-120).
      // logManifestEvent never throws, so the timeline write cannot cost the
      // operator the receipt.
      const ev = receiptEventFor(booked);
      await logManifestEvent(manifestId, ev.eventType, ev.note, session.userId);
    } catch (err) {
      const thrown = err instanceof Error ? err.message : String(err);
      booksNote = `&booksError=${encodeURIComponent(
        `The delivery was marked received, but the books could not be updated: ${thrown}`.slice(0, 300),
      )}`;
      const ev = receiptEventFor({ thrown });
      await logManifestEvent(manifestId, ev.eventType, ev.note, session.userId);
    }
  }

  redirect(`/admin/inventory/intake/${manifestId}?lifecycle=${status}${booksNote}`);
}

/**
 * W5 — human-confirmed manifest ↔ PO link (suggest-and-confirm; never auto).
 * `po_id` empty/absent = unlink. No-op-safe pre-migration-0102 (store returns
 * a plain error the page shows in its banner).
 */
export async function linkManifestPoAction(manifestId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const poId = ((formData.get("po_id") as string | null) ?? "").trim() || null;
  const { setManifestPoLink } = await import("@/lib/inventory/po-link-store");
  const result = await setManifestPoLink(manifestId, poId, session.userId);
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  if (!result.ok) {
    redirect(
      `/admin/inventory/intake/${manifestId}?error=polink&capmsg=${encodeURIComponent(result.error)}`,
    );
  }
  redirect(`/admin/inventory/intake/${manifestId}?polink=${poId ? "linked" : "unlinked"}`);
}

export async function archiveCoasAction(manifestId: string) {
  await requirePermission("inventory.manage");
  const { archiveCoasForManifest } = await import("@/lib/inventory/coa-archive");
  const count = await archiveCoasForManifest(manifestId);
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  redirect(`/admin/inventory/intake/${manifestId}?archived=${count}`);
}

export async function updateManifestTransportAction(
  manifestId: string,
  formData: FormData,
) {
  const session = await requirePermission("inventory.manage");
  const { updateManifestTransport } = await import("@/lib/inventory/intake-store");
  const str = (k: string) => ((formData.get(k) as string | null) ?? "").trim() || null;
  const result = await updateManifestTransport(
    manifestId,
    {
      transporter_name: str("transporter_name"),
      transporter_license: str("transporter_license"),
      driver_name: str("driver_name"),
      driver_license_number: str("driver_license_number"),
      vehicle_description: str("vehicle_description"),
      vehicle_plate: str("vehicle_plate"),
      vehicle_vin: str("vehicle_vin"),
      departed_at: str("departed_at"),
      arrived_at: str("arrived_at"),
      route_notes: str("route_notes"),
      eta_date: str("eta_date"),
    },
    session.userId,
  );
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  if (!result.ok) {
    redirect(`/admin/inventory/intake/${manifestId}?error=transport`);
  }
  redirect(`/admin/inventory/intake/${manifestId}?transport=1`);
}

/**
 * "Run AI extract" — the owner-requested on-demand button (hybrid pattern).
 *
 * SCOPED TO ONE MANIFEST by design: it takes a single `manifestId`, re-reads
 * ONLY that manifest's ARCHIVED documents (never a table-wide loop, so it can
 * never touch another vendor's order), re-runs the LlamaParse-primary parse,
 * records an HONEST AI status (so the table badge is never blank), and
 * backfills any transport field that is still empty (fill-only-empty — it never
 * overwrites a value staff already verified). It NEVER re-classifies, never
 * changes line items, and never touches the accept/activate path — so it cannot
 * endanger the CCRS-critical intake. Idempotent: safe to click repeatedly.
 *
 * Why re-read the ARCHIVE (not the live email): the email webhook can race its
 * own attachments (docs settle a few seconds later), which is exactly why an
 * auto-run right at arrival sometimes saw an incomplete set. The archive is the
 * settled, complete copy — so the button always reads the real documents.
 */
export async function reExtractManifestAiAction(manifestId: string) {
  const session = await requirePermission("inventory.manage");

  const { getManifestById } = await import("@/lib/inventory/store");
  const manifest = await getManifestById(manifestId);
  if (!manifest) {
    redirect(`/admin/inventory/intake/${manifestId}?error=aiextract`);
  }

  const { downloadManifestDocs } = await import("@/lib/inventory/manifest-docs");
  const docs = await downloadManifestDocs(manifestId);
  const pdfDocs = docs.filter(
    (d) =>
      (d.contentType ?? "").toLowerCase().includes("pdf") ||
      d.filename.toLowerCase().endsWith(".pdf"),
  );
  if (pdfDocs.length === 0) {
    // Honest, non-blank status even when there's nothing to read.
    await recordManifestParseStatus(manifest.manifest_number, {
      engine: "none",
      ok: false,
      error: "No archived PDF documents to read for this manifest",
      note: "no pdf on file",
    });
    revalidatePath(`/admin/inventory/intake/${manifestId}`);
    redirect(`/admin/inventory/intake/${manifestId}?ai=nodocs`);
  }

  // Prefer the manifest-role PDF, else fall back to the first PDF (an invoice).
  const ordered = [...pdfDocs].sort((a, b) => {
    const rank = (r: string) => (r === "manifest" ? 0 : r === "invoice" ? 1 : 2);
    return rank(a.role) - rank(b.role);
  });

  // R26 — read EVERY archived document (not just the first that parses):
  //  - transport: one GROUNDED reading per PDF (doc-transport-core: layout
  //    parser, Contingency Manifest positions, Cultivera invoice, markdown-
  //    aware labels; vision values must appear in the PDF's own text layer);
  //    every reading whose manifest # matches this row folds in, fill-only-
  //    empty (mergeMatchingDonors), so the invoice can fill what the manifest
  //    lacked;
  //  - invoice/order #: scanned across ALL docs incl. the transfer JSON
  //    (invoice-number-core) and PERSISTED (migration 0245) — it used to be
  //    found and then only shown in the redirect URL.
  const { readPdfLayer } = await import("@/lib/inventory/pdf-extract");
  const { readDocTransport } = await import("@/lib/inventory/doc-transport-core");
  const { mergeMatchingDonors } = await import("@/lib/inventory/manifest-merge-core");
  const { selectInvoiceNumber, invoiceDocRole } = await import("@/lib/inventory/invoice-number-core");
  const { backfillManifestTransport, recordInvoiceNumberDetected } = await import(
    "@/lib/inventory/intake-store"
  );
  type Donor = import("@/lib/inventory/manifest-merge-core").TransportDonor;
  type InvDoc = import("@/lib/inventory/invoice-number-core").InvoiceSourceDoc;

  const cap = makeCapturingRecovery();
  let filledFields = 0;
  let usedRole = "";
  let parsedOk = false;
  const donors: Donor[] = [];
  const invoiceDocs: InvDoc[] = [];
  let droppedCount = 0;

  for (const doc of ordered) {
    if (doc.role === "coa") continue; // a lab report is never transport / invoice
    const res = await parsePdfManifest(doc.bytes.slice(), cap.recover);
    const layer = await readPdfLayer(doc.bytes.slice());
    if (res.ok) {
      parsedOk = true;
      if (!usedRole) usedRole = doc.role;
    }
    invoiceDocs.push({
      role: invoiceDocRole(doc.role),
      label: doc.filename,
      text: res.text ?? null,
      layerText: layer.text,
    });
    const read = readDocTransport({
      visionText: res.text ?? null,
      layerText: layer.text,
      page1: layer.page1,
      layoutManifestNumber: res.ok ? res.manifest.manifest_number : null,
      layoutTransport: res.ok ? (res.manifest.transport ?? null) : null,
    });
    droppedCount += read.dropped.length;
    if (read.donor) {
      donors.push(read.donor);
      if (!usedRole) usedRole = doc.role;
    }
  }
  // The archived transfer JSON (WCIA) keeps its locked precedence for the #.
  for (const doc of docs) {
    if (doc.role !== "transfer-json") continue;
    try {
      invoiceDocs.push({
        role: "transfer-json",
        label: doc.filename,
        payload: JSON.parse(new TextDecoder().decode(doc.bytes)),
      });
    } catch {
      /* not JSON — skip */
    }
  }

  const transport = mergeMatchingDonors(manifest.manifest_number, donors);
  if (transport) {
    filledFields = await backfillManifestTransport(
      manifestId,
      transport,
      session.userId,
      `Run AI extract (${donors.length} document${donors.length === 1 ? "" : "s"}, text-layer grounded${droppedCount ? `; ${droppedCount} unverified value(s) dropped` : ""})`,
    );
  }
  const invoicePick = selectInvoiceNumber(invoiceDocs);
  if (invoicePick) {
    await recordInvoiceNumberDetected(manifestId, invoicePick, session.userId);
  }
  // Display value for the banner: found invoice/order #, else manifest #.
  const readInvoice: string | null = invoicePick?.value ?? manifest.manifest_number ?? null;

  // Record the honest AI status against the manifest number (never blank).
  await recordManifestParseStatus(
    manifest.manifest_number,
    cap.lastOutcome() ?? {
      engine: "none",
      ok: false,
      error: parsedOk
        ? "Parsed via basic text (AI recovery did not run)"
        : "Could not read the archived PDF",
      note: parsedOk ? "text fallback" : "unreadable",
    },
    { actorId: session.userId },
  );

  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  revalidatePath("/admin/inventory/intake"); // R26: the Invoice # column may have changed
  const params = new URLSearchParams({
    ai: "1",
    filled: String(filledFields),
    role: usedRole || "document",
  });
  if (readInvoice) params.set("inv", readInvoice);
  redirect(`/admin/inventory/intake/${manifestId}?${params.toString()}`);
}

/**
 * Correct the Invoice/Order # for one manifest (migration 0151). The value the
 * intake table shows is derived from the vendor payload; this lets the owner
 * override it when it's wrong (or clear the override with a blank value).
 * Additive-only — touches ONLY the invoice_number_override column. Scoped to a
 * single manifestId; never loops the table.
 */
export async function setInvoiceNumberAction(manifestId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const value = ((formData.get("invoice_number") as string | null) ?? "").trim();

  const res = await setManifestInvoiceOverride(manifestId, value, session.userId);

  // Revalidate both the list (Invoice # column) and the detail page.
  revalidatePath("/admin/inventory/intake");
  revalidatePath(`/admin/inventory/intake/${manifestId}`);

  if (!res.ok) {
    // NOTE: use the `invoice=` param (not `error=`) so the failure banner stays
    // on the email hero table where the edit happens. Routing it through the
    // shared `error=` param would force it into MANUAL_ERROR_CODES and wrongly
    // auto-open the Manual tools tab (see receiving-tabs-core.ts).
    redirect("/admin/inventory/intake?invoice=error");
  }
  redirect(`/admin/inventory/intake?invoice=${res.cleared ? "cleared" : "saved"}`);
}

/**
 * Reject the WHOLE manifest at the dock. Requires a reason (guard rail).
 * Refused product never enters inventory and is NEVER destroyed; we file
 * nothing with CCRS (the vendor corrects their own manifest).
 */
export async function rejectManifestAction(manifestId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const norm = normalizeRejection(
    formData.get("reason_code") as string | null,
    formData.get("reason_text") as string | null,
  );
  if (!norm.ok) {
    redirect(`/admin/inventory/intake/${manifestId}?error=reason`);
  }
  const result = await rejectManifest(manifestId, session.userId, {
    reasonCode: norm.value.reasonCode,
    reasonText: norm.value.reasonText,
  });
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  revalidatePath("/admin/inventory/intake");
  revalidatePath("/admin/inventory");
  if (!result.ok) {
    redirect(`/admin/inventory/intake/${manifestId}?error=reject`);
  }
  redirect(`/admin/inventory/intake/${manifestId}?rejected=1`);
}

/**
 * R36 #2 - DISMISS a duplicate manifest row (the same email delivered twice).
 * NOT a rejection: nothing is refused at the dock, nothing is filed with
 * CCRS, and the duplicate's never-received lines are removed so they never
 * clutter Inventory. The invoice #, documents and empty transport fields the
 * duplicate carried move to the kept row. All checks + writes happen in ONE
 * database transaction (migration 0255 dismiss_duplicate_manifest).
 *
 * `back` returns the owner to where he pressed it ("list" = the Receiving
 * table; anything else = the KEPT manifest's review page).
 */
export async function dismissDuplicateManifestAction(
  duplicateId: string,
  keepId: string,
  back: "list" | "detail",
  formData: FormData,
) {
  const session = await requirePermission("inventory.manage");
  const reasonRaw = formData.get("reason");
  const reason = typeof reasonRaw === "string" ? reasonRaw : null;
  const res = await dismissDuplicateManifest(duplicateId, keepId, session.userId, reason);
  revalidatePath("/admin/inventory/intake");
  revalidatePath(`/admin/inventory/intake/${duplicateId}`);
  revalidatePath(`/admin/inventory/intake/${keepId}`);
  revalidatePath("/admin/inventory");
  const params = new URLSearchParams();
  if (res.ok) {
    // R36 #2: the owner-visible audit row (Settings -> Audit log), in addition
    // to the manifest_events written inside the SQL transaction. Only on
    // success: a refusal changed nothing, so there is nothing to audit.
    const { recordAudit } = await import("@/lib/auth/audit");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "manifest.dismiss_duplicate",
      entityType: "inbound_manifest",
      entityId: duplicateId,
      before: { status: "live duplicate", keptManifestId: keepId },
      after: { status: "dismissed", duplicateOf: keepId, reason, summary: res.summary },
    });
    params.set("dismissed", res.summary.slice(0, 400));
  } else {
    params.set("dismisserr", res.error.slice(0, 400));
  }
  if (back === "list") redirect(`/admin/inventory/intake?${params.toString()}`);
  // Success lands on the KEPT row (the dismissed one is gone from the table);
  // a refusal stays on the row the owner was looking at.
  redirect(`/admin/inventory/intake/${res.ok ? keepId : duplicateId}?${params.toString()}`);
}

/**
 * Set a single lot's disposition. Reject requires a reason. Used by the
 * per-line accept/reject controls on the manifest review screen.
 */
export async function setLotDispositionAction(
  manifestId: string,
  lotId: string,
  disposition: "accepted" | "rejected_at_dock",
  formData: FormData,
) {
  const session = await requirePermission("inventory.manage");
  if (disposition === "rejected_at_dock") {
    const norm = normalizeRejection(
      formData.get("reason_code") as string | null,
      formData.get("reason_text") as string | null,
    );
    if (!norm.ok) {
      redirect(`/admin/inventory/intake/${manifestId}?error=reason`);
    }
    await setLotDisposition(lotId, "rejected_at_dock", session.userId, {
      reasonCode: norm.value.reasonCode,
      reasonText: norm.value.reasonText,
    });
  } else {
    await setLotDisposition(lotId, "accepted", session.userId);
  }
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  redirect(`/admin/inventory/intake/${manifestId}?lot=${disposition}`);
}

/**
 * Fix Phase 3.1 (G-16, F-04-1, owner D29): enter the dock count for one line,
 * "18 of 20". Manager-only like the rest of Receiving (D30: inventory.manage).
 * The store validates (planDockCount), writes guarded on the quantity it read,
 * logs the timeline event and the audit row. The result comes back as
 * ?count=short|refused|cleared|error with its sentence in ?countmsg=.
 */
export async function setLotDockCountAction(manifestId: string, lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const base = `/admin/inventory/intake/${manifestId}`;
  const res = await setLotDockCount(
    manifestId,
    lotId,
    {
      counted: formData.get("counted_qty"),
      reasonCode: formData.get("short_reason_code") as string | null,
      reasonText: formData.get("short_reason_text") as string | null,
    },
    session.userId,
  );
  revalidatePath(base);
  if (!res.ok) redirect(`${base}?count=error&countmsg=${encodeURIComponent(res.error.slice(0, 400))}#manifest-lines`);
  const flag = res.kind === "short" ? "short" : res.kind === "clear" ? "cleared" : "refused";
  redirect(`${base}?count=${flag}&countmsg=${encodeURIComponent(res.note.slice(0, 400))}#manifest-lines`);
}

/**
 * R6-2: type or confirm the VENDOR's inventory id for one received lot.
 * CCRS InventoryTransfer needs "the original ... InventoryExternalIdentifier
 * from the producer" [FAQ L0058-L0059]; a PDF read may have picked a batch
 * number instead, so a person confirms it here and it is stamped
 * owner_entered (trusted).
 */
export async function setLotVendorIdAction(manifestId: string, lotId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const norm = normalizeOwnerVendorId(formData.get("vendor_inventory_external_id"));
  if (!norm.ok) redirect(`/admin/inventory/intake/${manifestId}?vendorid=invalid`);
  const res = await setLotVendorInventoryId(manifestId, lotId, norm.value, session.userId);
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  redirect(`/admin/inventory/intake/${manifestId}?vendorid=${res.ok ? "saved" : "error"}`);
}

/**
 * Finalize the manifest after per-lot decisions: activate accepted lots, leave
 * refused ones out of inventory, and stamp the derived status
 * (accepted | rejected | partially_accepted).
 */
/**
 * Slice H11b — batch Transfer-Link importer. Fetches + stages a CHUNK of
 * transfer URLs (the client panel slices the pasted list into small chunks so
 * hundreds of links never hit one serverless timeout). Returns structured
 * per-URL results instead of redirecting.
 *
 * DRAFTS-ONLY: every staged manifest lands status='pending' with quarantine
 * lots, exactly like the single-URL importer — a human still reviews and
 * finalizes each one. Duplicate detection: a URL whose source_url was already
 * imported, or whose parsed manifest_number already exists, is skipped so
 * re-pasting an overlapping list never double-stages.
 */
export async function importManifestBatchAction(
  urls: string[],
): Promise<import("@/lib/inventory/batch-import-core").BatchUrlResult[]> {
  const session = await requirePermission("inventory.manage");
  const { parseUrlList, MAX_BATCH_URLS } = await import("@/lib/inventory/batch-import-core");
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { isSupabaseServiceConfigured } = await import("@/lib/supabase/env");

  type BatchUrlResult = import("@/lib/inventory/batch-import-core").BatchUrlResult;
  const results: BatchUrlResult[] = [];
  if (!isSupabaseServiceConfigured) {
    return (Array.isArray(urls) ? urls : []).map((url) => ({
      url: String(url),
      status: "save_failed" as const,
      detail: "Supabase service role not configured.",
      manifestId: null,
    }));
  }

  // Re-validate server-side (never trust the client list): clean, http(s),
  // de-duplicated, capped.
  const cleaned = parseUrlList((Array.isArray(urls) ? urls : []).join("\n"));
  const admin = createSupabaseAdminClient();

  for (const url of cleaned.urls.slice(0, MAX_BATCH_URLS)) {
    // 1) Duplicate by source_url (exact match on the cleaned URL).
    const { data: byUrl } = await admin
      .from("inbound_manifests")
      .select("id, manifest_number")
      .eq("source_url", url)
      .limit(1);
    const urlHit = (byUrl as { id: string; manifest_number: string | null }[] | null)?.[0];
    if (urlHit) {
      results.push({
        url,
        status: "duplicate",
        detail: urlHit.manifest_number
          ? `Already imported as ${urlHit.manifest_number}.`
          : "This link was already imported.",
        manifestId: urlHit.id,
      });
      continue;
    }

    // 2) Fetch the transfer JSON (collapses the doubled-prefix bug, 15s cap).
    const fetched = await fetchTransferJson(url);
    if (!fetched.ok) {
      results.push({ url, status: "fetch_failed", detail: fetched.error, manifestId: null });
      continue;
    }

    // 3) Parse.
    const parsed = parseVendorJson(fetched.jsonText);
    if (!parsed.ok) {
      results.push({
        url,
        status: "parse_failed",
        detail: "The JSON didn't parse as a vendor manifest.",
        manifestId: null,
      });
      continue;
    }
    if (parsed.manifest.lines.length === 0) {
      results.push({
        url,
        status: "no_lines",
        detail: "No line items were found in that transfer.",
        manifestId: null,
      });
      continue;
    }

    // 4) Duplicate by manifest number (same transfer re-shared under a new URL).
    if (parsed.manifest.manifest_number) {
      const { data: byNum } = await admin
        .from("inbound_manifests")
        .select("id")
        .eq("manifest_number", parsed.manifest.manifest_number)
        .limit(1);
      const numHit = (byNum as { id: string }[] | null)?.[0];
      if (numHit) {
        results.push({
          url,
          status: "duplicate",
          detail: `Manifest ${parsed.manifest.manifest_number} was already imported.`,
          manifestId: numHit.id,
        });
        continue;
      }
    }

    // 5) Stage as a pending draft (same path as the single-URL importer).
    let rawPayload: unknown = fetched.jsonText;
    try {
      rawPayload = JSON.parse(fetched.jsonText);
    } catch {
      rawPayload = fetched.jsonText;
    }
    const staged = await stageManifest(parsed.manifest, rawPayload, session.userId, {
      sourceUrl: fetched.finalUrl,
    });
    if (!staged.ok) {
      results.push({ url, status: "save_failed", detail: staged.error, manifestId: null });
      continue;
    }
    // Fix Phase 3.2b (F-04-11): say a line that did not save, here too.
    const missing = staged.lineFailures ? ` ${staged.lineFailures.count} line(s) did not save; open it before finalizing.` : "";
    results.push({
      url,
      status: "staged",
      detail: parsed.manifest.manifest_number
        ? `Staged ${parsed.manifest.manifest_number} (${parsed.manifest.lines.length} lines).${missing}`
        : `Staged (${parsed.manifest.lines.length} lines).${missing}`,
      manifestId: staged.manifestId,
    });
  }

  // Surface anything the server-side re-validation dropped so counts add up.
  for (const bad of cleaned.invalid) {
    results.push({
      url: bad,
      status: "fetch_failed",
      detail: "Not a valid http(s) URL.",
      manifestId: null,
    });
  }

  revalidatePath("/admin/inventory/intake");
  return results;
}

/**
 * Slice H11a — promote ONE manifest's product facts into KB drafts on demand.
 * Useful for manifests staged before this bridge existed, or a re-run after a
 * vendor/brand link was fixed. Drafts-only + idempotent (safe to repeat).
 */
export async function promoteManifestToKbAction(manifestId: string) {
  const session = await requirePermission("inventory.manage");
  const { promoteManifestToKb } = await import("@/lib/inventory/manifest-kb-bridge");
  const result = await promoteManifestToKb(manifestId, session.userId);
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  if (!result.ok) {
    redirect(`/admin/inventory/intake/${manifestId}?error=kbpromote`);
  }
  redirect(
    `/admin/inventory/intake/${manifestId}?kb=${result.outcome.promoted}&kbstrains=${result.outcome.strainsEnriched}&kblicense=${result.outcome.vendorLicenseFilled ? 1 : 0}`,
  );
}

/**
 * Slice H11a — BACKFILL: promote every staged manifest (except whole-manifest
 * rejections) into KB drafts. Built for the owner's historical upload of
 * hundreds of transfer JSONs: upload/stage them all, click once. Idempotent.
 *
 * H12g: kept for API compatibility, but the intake page now uses the CHUNKED
 * client panel below (listKbBackfillManifestIdsAction +
 * promoteManifestChunkToKbAction) — one giant serverless sweep could outlive
 * the function timeout, which is why the owner never saw a confirmation.
 */
export async function backfillKbFromManifestsAction() {
  const session = await requirePermission("inventory.manage");
  const { backfillKbFromManifests } = await import("@/lib/inventory/manifest-kb-bridge");
  const result = await backfillKbFromManifests(session.userId);
  revalidatePath("/admin/inventory/intake");
  if (!result.ok) {
    redirect(`/admin/inventory/intake?error=kbbackfill`);
  }
  redirect(
    `/admin/inventory/intake?kbdone=${result.result.manifestsProcessed}&kbnew=${result.result.promoted}&kberr=${result.result.errors}`,
  );
}

/**
 * SLICE 67 — re-run the intelligence engines (word-by-word fact
 * extraction, house-type labeler, display-name builder) over the lots and
 * published menu items that were received BEFORE those engines shipped.
 * Fill-only and idempotent: the pure planner (reprocess-core.ts) writes a
 * fact only when the column is NULL, the value is arithmetic-VERIFIED, and
 * no reviewer has touched it — so re-running is always safe.
 */
export async function reprocessIntelligenceAction() {
  await requirePermission("inventory.manage");
  const { reprocessIntelligence } = await import("@/lib/inventory/reprocess-store");
  const result = await reprocessIntelligence();
  revalidatePath("/admin/inventory/intake");
  if (!result.ok) {
    console.error("[reprocess] pass failed:", result.message);
    redirect(`/admin/inventory/intake?error=reprocess`);
  }
  // The published menu's rows may have changed — refresh the website.
  revalidatePath("/menu");
  revalidatePath("/(site)", "layout") /* PERF-S6: public site only, not /admin */;
  redirect(
    `/admin/inventory/intake?repdone=1&replots=${result.lotsPatched}&repitems=${result.itemsPatched}&reperr=${result.errors}`,
  );
}

/**
 * Slice H12g — list the manifests the KB backfill would process (every
 * staged manifest except whole-manifest rejections, oldest first). The
 * client panel chunks these ids and promotes them a few at a time so every
 * server call finishes fast and progress is visible.
 */
export async function listKbBackfillManifestIdsAction(): Promise<
  { ok: true; ids: string[] } | { ok: false; error: string }
> {
  await requirePermission("inventory.manage");
  const { isSupabaseServiceConfigured } = await import("@/lib/supabase/env");
  if (!isSupabaseServiceConfigured) {
    return { ok: false, error: "Supabase service role not configured." };
  }
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const admin = createSupabaseAdminClient();
  // SLICE 5C — `.limit(1000)` sits EXACTLY on PostgREST's cap
  // (chunked-in.ts:13-14). This action feeds the client panel that chunks and
  // promotes manifests, so a silently short id list meant the panel would
  // report a tidy "done" having never seen the manifests past row 1,000.
  // Paged completely; an unprovable read fails loudly rather than under-
  // reporting the work.
  const { pagedAllChecked } = await import("@/lib/supabase/chunked-in");
  const { rows, verdict } = await pagedAllChecked<{ id: string }>(
    async (from, to) => {
      const { data, error } = await admin
        .from("inbound_manifests")
        .select("id")
        // R36: a dismissed duplicate is not a manifest either.
        .not("status", "in", "(rejected,dismissed)")
        .order("created_at", { ascending: true })
        // Unique tiebreak — `created_at` is not unique.
        .order("id", { ascending: true })
        .range(from, to);
      if (error) return { rows: [], ok: false };
      return { rows: (data as { id: string }[] | null) ?? [], ok: true };
    },
    { maxRows: 100_000 },
  );
  if (!verdict.complete) {
    return {
      ok: false,
      error: `Could not read the full manifest list — ${verdict.message} Please try again.`,
    };
  }
  return { ok: true, ids: rows.map((r) => r.id) };
}

/**
 * Slice H12g — promote a small CHUNK of manifests into KB drafts and return
 * structured per-manifest outcomes (no redirect — the client panel renders
 * live progress and the final confirmation). Drafts-only + idempotent,
 * exactly like the single-manifest promote.
 */
export async function promoteManifestChunkToKbAction(
  manifestIds: string[],
): Promise<import("@/lib/inventory/kb-backfill-core").KbChunkOutcome[]> {
  const session = await requirePermission("inventory.manage");
  const { KB_BACKFILL_CHUNK_SIZE } = await import("@/lib/inventory/kb-backfill-core");
  const { promoteManifestToKb } = await import("@/lib/inventory/manifest-kb-bridge");

  // Server-side re-validation: never trust the client's chunking.
  const ids = [...new Set((manifestIds ?? []).map((s) => String(s).trim()).filter(Boolean))].slice(
    0,
    KB_BACKFILL_CHUNK_SIZE,
  );

  const outcomes: import("@/lib/inventory/kb-backfill-core").KbChunkOutcome[] = [];
  for (const manifestId of ids) {
    const res = await promoteManifestToKb(manifestId, session.userId);
    if (res.ok) {
      outcomes.push({
        manifestId,
        ok: true,
        promoted: res.outcome.promoted,
        strainsEnriched: res.outcome.strainsEnriched,
        vendorLicenseFilled: res.outcome.vendorLicenseFilled,
        error: null,
      });
    } else {
      outcomes.push({
        manifestId,
        ok: false,
        promoted: 0,
        strainsEnriched: 0,
        vendorLicenseFilled: false,
        error: res.error,
      });
    }
  }
  revalidatePath("/admin/inventory/intake");
  return outcomes;
}

export async function finalizeManifestAction(manifestId: string, formData?: FormData) {
  const session = await requirePermission("inventory.manage");
  // SLICE 101 — the owner's rule: a PARTIAL finalize must carry a why-partial
  // note (audit trail). The store validates BEFORE touching any lot; a missing
  // note on a partial redirects back with a specific, fixable error.
  const partialNote = (formData?.get("partial_note") as string | null) ?? null;
  // R31 — ONE BUTTON. The owner: "every other button ... should be clicked and
  // processed by the finalize manifest button." "Mark received" was the last
  // step finalize did not do, so it is folded in here: a delivery still marked
  // pending / in transit is stamped received (status + received_at + timeline)
  // BEFORE the line decisions run, exactly as if the button had been pressed.
  // Never blocks the finalize; see markArrivedOnFinalize below.
  // D215 (owner: "It's a duplicate, please remove it. Then build 1-3"): a
  // delivery that looks like a DUPLICATE of another live delivery is never
  // finalized (its lots would go Active a second time) unless the owner ticks
  // "I checked: this is NOT a duplicate". Checked BEFORE anything is touched.
  const dupGuard = duplicateDeliveryGuard({
    step: "finalize",
    suspect: await suspectedDuplicateOf(manifestId),
    confirmedNotDuplicate: formData?.get("not_duplicate") === "1",
  });
  if (!dupGuard.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "manifest.finalize_refused_duplicate",
      entityType: "inbound_manifest",
      entityId: manifestId,
      after: { refusals: [dupGuard.code], message: dupGuard.message.slice(0, 500) },
    });
    redirect(`/admin/inventory/intake/${manifestId}?error=suspected_duplicate`);
  }
  if (dupGuard.overridden) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "manifest.finalize_confirmed_not_duplicate",
      entityType: "inbound_manifest",
      entityId: manifestId,
      after: { confirmed_not_duplicate: true },
    });
  }
  // GW-095: a person reads the total off the invoice; a difference from the
  // lines must be ticked. Checked and saved BEFORE any line is touched.
  const { loadInvoiceTotalFacts, saveTypedInvoiceTotal } = await import("@/lib/inventory/invoice-adjustments-store");
  const totalFacts = await loadInvoiceTotalFacts(manifestId);
  if (!totalFacts.ok) redirect(`/admin/inventory/intake/${manifestId}?error=invoice_total_read`);
  const totalCheck = checkInvoiceTotal({
    facts: totalFacts.facts,
    typed: (formData?.get("invoice_total") as string | null) ?? null,
    confirmed: formData?.get("invoice_total_differs") === "1",
  });
  if (!totalCheck.ok) redirect(`/admin/inventory/intake/${manifestId}?error=${totalCheck.code}`);
  if (totalCheck.totalMinor !== null) {
    const saved = await saveTypedInvoiceTotal(manifestId, totalCheck.totalMinor, totalFacts.facts, totalCheck.difference, session.userId);
    if (!saved.ok) redirect(`/admin/inventory/intake/${manifestId}?error=invoice_total_read`);
  }
  await markArrivedOnFinalize(manifestId, session.userId);
  // Fix Phase 3.2b (F-04-11): the "missing lines go back with the driver"
  // tick, shown only when lines did not save at staging.
  const missingLinesConfirmed = formData?.get("missing_lines_confirmed") === "1";
  const result = await finalizeManifestDispositions(manifestId, session.userId, { partialNote, missingLinesConfirmed });
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  revalidatePath("/admin/inventory/intake");
  revalidatePath("/admin/inventory");
  if (!result.ok) {
    // H16b Samples Slice B: a sample-cap hard block is a DISTINCT, explainable
    // refusal (WAC 314-55-096 quarterly cap) — surface the specific reason so the
    // reviewer knows the manifest cannot be accepted (not a generic error).
    const isCapBlock = /quarterly\s+.*cap|314-55-096/i.test(result.error);
    if (isCapBlock) {
      redirect(
        `/admin/inventory/intake/${manifestId}?error=sample_cap&capmsg=${encodeURIComponent(result.error)}`,
      );
    }
    // SLICE 101 — missing why-partial note: a specific, fixable banner (the
    // reviewer types the note and finalizes again; nothing was touched).
    if (/note explaining why is required/i.test(result.error)) {
      redirect(`/admin/inventory/intake/${manifestId}?error=partial_note`);
    }
    // Fix Phase 3.2b (F-04-11): lines that did not save at staging and were
    // not confirmed as going back. Nothing was touched.
    if (result.error.includes(MISSING_LINES_REFUSAL)) {
      redirect(`/admin/inventory/intake/${manifestId}?error=missing_lines`);
    }
    redirect(`/admin/inventory/intake/${manifestId}?error=finalize`);
  }
  // ── books-83: THE VENDOR-BILL WIRE (D-34, closes D-61) ───────────────────
  // Finalizing is the moment Greenway owes the vendor money: the lots have
  // been accepted or refused, so what is owed is finally knowable. This repo
  // has no separate bill-entry screen on purpose — vendor-payments/actions.ts
  // records that an accepted manifest IS "the WCIA invoice" — so the payable
  // is raised here, from the same lot arithmetic the payables screen uses.
  //
  // Only when something was actually ACCEPTED. A wholly rejected manifest
  // (derivedStatus 'rejected') means nothing arrived and nothing is owed;
  // posting a payable for it would invent a liability.
  //
  // The service derives `goodsAlreadyReceived` from the LEDGER rather than
  // being told, and refuses when it cannot tell. See D-61 / D-66.
  //
  // Refusals are NOT swallowed: `booksError` carries the reason to the screen,
  // which renders it. The acceptance itself always stands — the goods really
  // did arrive, and rolling that back because the books had a question would
  // put the warehouse out of step with reality.
  //
  // ── books-91: THE OUTCOME IS NOW WRITTEN DOWN (D-71) ───────────────────
  // Until this slice the books outcome lived ONLY in the redirect URL. That is
  // a receipt written in disappearing ink: navigate away, refresh, or finalize
  // from a phone that dropped the redirect, and the reason the payable was
  // refused is gone forever, with no trace in the database that the attempt was
  // ever made. Michael hit exactly that — inventory moved, the menu updated, and
  // the pending journal entry he was promised never appeared, with nothing
  // anywhere to say why.
  //
  // So every outcome, success and refusal alike, is now logged to
  // manifest_events, which the manifest page already renders as the permanent
  // timeline. The URL banner still fires for the person standing at the screen;
  // the timeline is what is still there tomorrow.
  // R31 — the goods receipt (books-81) now rides finalize too. It runs AFTER
  // the decisions, so lots refused at the dock are already "rejected" and are
  // not capitalised, and BEFORE the vendor bill, so the bill finds the receipt
  // in the ledger and credits Goods Received Not Invoiced (D-61) instead of
  // debiting inventory a second time.
  const receiptNote = await postReceiptOnFinalize(
    manifestId,
    session.userId,
    result.activated + result.blocked.length,
  );
  let booksNote = "";
  if (result.activated > 0) {
    try {
      const { postManifestVendorBill } = await import("@/lib/accounting/vendor-bill-service");
      // Pacific business day, built from the repo's own helper rather than
      // toISOString(), which would roll a late-afternoon Pacific finalize onto
      // TOMORROW in UTC and land the payable in the wrong period.
      const { pacificParts } = await import("@/lib/reports/timezone");
      const p = pacificParts(new Date());
      const invoiceDate = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
      const billed = await postManifestVendorBill(manifestId, invoiceDate);
      // R50 S2a: migration stock is "none needed", not an error banner.
      booksNote = billed.ok || isMigrationStockResult(billed)
        ? `&books=${encodeURIComponent(billed.code)}`
        : `&booksError=${encodeURIComponent(billed.message.slice(0, 300))}`;
      // The durable half. `logManifestEvent` is best-effort by construction and
      // never throws, so a timeline write can NEVER cost the operator their
      // acceptance — the goods really did arrive either way.
      if (isMigrationStockResult(billed)) {
        // R50 S2a (§1.4): stock moved from Cultivera was paid before the
        // switch. Its own quiet event, never an open refusal.
        await logManifestEvent(manifestId, "vendor_bill_migration_stock", `${billed.code}: ${billed.message}`, session.userId);
      } else {
        await logManifestEvent(
          manifestId,
          billed.ok ? "vendor_bill_posted" : "vendor_bill_refused",
          `${billed.code}: ${billed.message}`,
          session.userId,
        );
      }
    } catch (err) {
      const reason = `The delivery was accepted, but the payable could not be recorded: ${
        err instanceof Error ? err.message : String(err)
      }`;
      booksNote = `&booksError=${encodeURIComponent(reason.slice(0, 300))}`;
      await logManifestEvent(manifestId, "vendor_bill_refused", reason, session.userId);
    }
  } else {
    // NOT a silent skip. A finalize that activates nothing raises no payable on
    // purpose (nothing arrived, so nothing is owed) — but "on purpose" has to be
    // written down, or it is indistinguishable from the wire being broken.
    await logManifestEvent(
      manifestId,
      "vendor_bill_skipped",
      "No lot was activated by this finalize, so no vendor bill was raised. " +
        "Nothing arrived that is owed for. This is the correct outcome for a " +
        "fully rejected or fully held manifest, and it is recorded here so the " +
        "absence of a payable is evidence rather than a mystery.",
      session.userId,
    );
  }

  // R31: one banner slot. A bill refusal wins (it is the newer fact); a receipt
  // refusal shows when the bill had nothing to say against it. Both outcomes are
  // on the durable timeline either way.
  if (receiptNote && !booksNote.startsWith("&booksError=")) booksNote = receiptNote;

  redirect(
    `/admin/inventory/intake/${manifestId}?finalized=${result.derivedStatus}&accepted=${result.activated}&rejected=${result.rejected}&drafts=${result.draftsCreated}&held=${result.blocked.length}${booksNote}`,
  );
}

/**
 * R31 — the "Mark received" half of finalize, step 1 (physical fact only).
 *
 * Only a delivery still marked pending / in transit is touched; one already
 * received keeps its original received_at (the dock-to-shelf clock in
 * dock-to-shelf-core starts there and must not move). Best-effort and never
 * throws: setManifestLifecycle returns a result rather than throwing, and a
 * failure is written to the timeline instead of costing the owner the finalize.
 * The books half is postReceiptOnFinalize, after the line decisions.
 */
async function markArrivedOnFinalize(manifestId: string, userId: string | null): Promise<void> {
  const { getManifestById } = await import("@/lib/inventory/store");
  const m = await getManifestById(manifestId);
  if (!m || !shouldMarkArrivedOnFinalize(m.status)) return;
  const { setManifestLifecycle } = await import("@/lib/inventory/intake-store");
  const flipped = await setManifestLifecycle(
    manifestId,
    "received",
    userId,
    "Marked received by Finalize (R31: one button does the whole receive).",
  );
  if (!flipped.ok) {
    await logManifestEvent(manifestId, "note", `Finalize could not stamp the delivery received: ${flipped.error}`.slice(0, 2000), userId);
  }
}

/**
 * R31 — the "Mark received" half of finalize, step 2 (the books).
 *
 * Raises the goods-receipt journal for what was actually accepted (accepted +
 * held lots; dock refusals excluded by receipt-service#receivableLots). Skipped
 * when nothing was accepted (nothing arrived, nothing to capitalise) and when
 * the ledger ALREADY holds this manifest's receipt (it was marked received the
 * old way): re-posting a smaller set of lots under the same key would be a
 * conflict, not a duplicate (posting-core's idempotency rule). Returns the URL
 * fragment for a refusal, or "" — a success stays quiet because the vendor
 * bill's line is the one the owner is waiting for.
 */
async function postReceiptOnFinalize(manifestId: string, userId: string | null, acceptedCount: number): Promise<string> {
  if (acceptedCount <= 0) return "";
  try {
    const { getManifestById } = await import("@/lib/inventory/store");
    const m = await getManifestById(manifestId);
    const { findReceiptJournal } = await import("@/lib/accounting/receipt-evidence");
    const evidence = await findReceiptJournal(m?.manifest_number ?? null, manifestId);
    if (evidence.kind === "raised") return "";
    const { postManifestReceipt } = await import("@/lib/accounting/receipt-service");
    const { pacificParts } = await import("@/lib/reports/timezone");
    const p = pacificParts(new Date());
    const receivedDate = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    const booked = await postManifestReceipt(manifestId, receivedDate);
    const ev = receiptEventFor(booked);
    await logManifestEvent(manifestId, ev.eventType, ev.note, userId);
    return booked.ok || isMigrationStockResult(booked) ? "" : `&booksError=${encodeURIComponent(booked.message.slice(0, 300))}`;
  } catch (err) {
    const thrown = err instanceof Error ? err.message : String(err);
    const ev = receiptEventFor({ thrown });
    await logManifestEvent(manifestId, ev.eventType, ev.note, userId);
    return `&booksError=${encodeURIComponent(ev.note.slice(0, 300))}`;
  }
}

/**
 * H16b Samples vendor-notice: email the supplying processor that their sample
 * delivery is on hold because accepting it would exceed the WAC 314-55-096
 * quarterly incoming cap (the Slice B block). Manual, owner-approved: the
 * reviewer clicks "Notify vendor" on the blocked banner. Sends TO the vendor
 * (when an email is on file) + an internal copy to ORDER_STAFF_EMAILS, logs a
 * `sample_cap_vendor_notified` manifest event, and redirects with a result
 * flag. Never sends for a manifest that is not actually over cap.
 */
export async function notifyVendorSampleCapAction(manifestId: string) {
  const session = await requirePermission("inventory.manage");
  const gathered = await gatherSampleCapNotice(manifestId);
  revalidatePath(`/admin/inventory/intake/${manifestId}`);

  // Nothing to notify: not configured, or the manifest is not (or no longer)
  // over cap. Refuse rather than send a misleading notice.
  if (!gathered) {
    redirect(`/admin/inventory/intake/${manifestId}?error=notify_unavailable`);
  }
  if (!gathered.blocked) {
    redirect(`/admin/inventory/intake/${manifestId}?error=notify_notblocked`);
  }

  const sent = await sendSampleCapVendorNotice({
    vendorEmail: gathered.vendorEmail,
    notice: gathered.notice,
  });

  // Audit trail: record what actually went out (or why it did not).
  const note = !sent.configured
    ? "Sample-cap vendor notice NOT sent: email is not configured (RESEND_API_KEY / ORDER_EMAIL_FROM)."
    : sent.missingVendorEmail
      ? `Sample-cap vendor notice: no vendor email on file — internal copy ${
          sent.sentToStaff ? "sent to staff" : "NOT sent"
        }.`
      : `Sample-cap vendor notice sent to ${gathered.vendorEmail}${
          sent.sentToStaff ? " (internal copy sent)" : ""
        }.`;
  await logManifestEvent(manifestId, "sample_cap_vendor_notified", note, session.userId);

  const flag = !sent.configured
    ? "unconfigured"
    : sent.missingVendorEmail
      ? "noemail"
      : sent.sentToVendor
        ? "sent"
        : "failed";
  redirect(`/admin/inventory/intake/${manifestId}?notified=${flag}`);
}

// ---------------------------------------------------------------------------
// S32 (bible S32.2, D-R2-4): the match review - remember where a look-alike
// product belongs. The answer is validated against the delivery's CURRENT
// merge_ambiguous warning (never trusts the hidden inputs past that), saved
// to intake_merge_decisions (0239), put on the delivery's timeline + audit
// log, then the delivery's menu update is rebuilt so the choice takes effect
// now (the same re-stage call S30's fact review uses).
// ---------------------------------------------------------------------------

function matchPageHref(manifestId: string, identity: string, extra: Record<string, string>, back?: string | null): string {
  const qs = new URLSearchParams({ identity, ...extra });
  const b = typeof back === "string" ? back.trim() : "";
  if (b.startsWith("/admin/") && !b.startsWith("//")) qs.set("back", b);
  return `/admin/inventory/intake/${manifestId}/match?${qs.toString()}`;
}

export async function saveMergeDecisionAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const { parseMergeDecisionForm, validateMergeDecision, mergeDecisionEventNote, mergeSaveResultCode } = await import(
    "@/lib/pos/merge-review-core"
  );
  const get = (n: string) => {
    const v = formData.get(n);
    return typeof v === "string" ? v : "";
  };
  const back = get("back");
  const form = parseMergeDecisionForm(get);
  if (!form.ok) {
    const m = get("manifestId").trim().toLowerCase();
    if (/^[0-9a-f-]{36}$/.test(m)) {
      redirect(matchPageHref(m, get("identity").trim(), { merge: "error", merge_msg: form.error }, back));
    }
    redirect("/admin/inventory/intake?error=save");
  }
  let code = "error";
  let message: string | null = null;
  try {
    const { loadMatchReview } = await import("@/lib/pos/merge-review-server");
    const review = await loadMatchReview(form.manifestId, form.identity);
    if (!review.ok) {
      message = "This delivery's menu update could not be read. Nothing was saved.";
    } else {
      const checked = validateMergeDecision(
        {
          manifestId: form.manifestId,
          identity: form.identity,
          decision: form.decision,
          targetCardKey: form.targetCardKey,
          candidateCardKeys: form.candidateCardKeys,
          note: form.note,
        },
        review.warning,
      );
      if (!checked.ok) {
        message = checked.error;
      } else {
        const { saveMergeDecision } = await import("@/lib/pos/merge-decision-store");
        const saved = await saveMergeDecision(checked.value, session.userId);
        if (!saved.migrated) {
          code = "migration";
        } else if (!saved.ok) {
          message = saved.error ?? "Saving failed.";
        } else {
          const { recordAudit } = await import("@/lib/auth/audit");
          await recordAudit({
            actorId: session.userId,
            actorEmail: session.email,
            action: `intake_merge_decision.${checked.value.decision}`,
            entityType: "intake_merge_decision",
            entityId: checked.value.identity,
            after: {
              manifestId: checked.value.manifestId,
              decision: checked.value.decision,
              targetCardKey: checked.value.targetCardKey,
              candidateCardKeys: checked.value.candidateCardKeys,
              ownCardKey: checked.value.ownCardKey,
              note: checked.value.note,
            },
          });
          await logManifestEvent(
            checked.value.manifestId,
            "merge_decision_saved",
            mergeDecisionEventNote(checked.value),
            session.userId,
          );
          const { stageIntakeMenuVersionForManifest } = await import("@/lib/pos/intake-menu-staging");
          const outcome = await stageIntakeMenuVersionForManifest(checked.value.manifestId, session.userId);
          code = mergeSaveResultCode(checked.value.decision, outcome);
        }
      }
    }
  } catch (err) {
    console.error("[intake] saveMergeDecisionAction failed:", err);
    code = "error";
    message = err instanceof Error ? err.message : "Saving the choice failed.";
  }
  revalidatePath(`/admin/inventory/intake/${form.manifestId}`);
  revalidatePath("/admin/publish");
  revalidatePath("/admin/menu-imports");
  const extra: Record<string, string> = { merge: code };
  if (code === "error" && message) extra.merge_msg = message.slice(0, 300);
  redirect(matchPageHref(form.manifestId, form.identity, extra, back));
}

export async function forgetMergeDecisionAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const { isMergeIdentity } = await import("@/lib/pos/merge-review-core");
  const manifestId = String(formData.get("manifestId") ?? "").trim().toLowerCase();
  const identity = String(formData.get("identity") ?? "").trim();
  const back = String(formData.get("back") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(manifestId) || !isMergeIdentity(identity)) {
    redirect("/admin/inventory/intake?error=save");
  }
  let code = "error";
  let message: string | null = null;
  try {
    const { forgetMergeDecision } = await import("@/lib/pos/merge-decision-store");
    const r = await forgetMergeDecision(identity);
    if (!r.migrated) code = "migration";
    else if (!r.ok) message = r.error ?? "Forgetting failed.";
    else {
      code = "forgotten";
      if (r.deleted) {
        const { recordAudit } = await import("@/lib/auth/audit");
        await recordAudit({
          actorId: session.userId,
          actorEmail: session.email,
          action: "intake_merge_decision.forget",
          entityType: "intake_merge_decision",
          entityId: identity,
          after: { manifestId },
        });
        await logManifestEvent(manifestId, "merge_decision_forgotten", `${identity} \u2192 choice forgotten`, session.userId);
      }
    }
  } catch (err) {
    console.error("[intake] forgetMergeDecisionAction failed:", err);
    code = "error";
    message = err instanceof Error ? err.message : "Forgetting the choice failed.";
  }
  revalidatePath(`/admin/inventory/intake/${manifestId}`);
  revalidatePath("/admin/publish");
  const extra: Record<string, string> = { merge: code };
  if (code === "error" && message) extra.merge_msg = message.slice(0, 300);
  redirect(matchPageHref(manifestId, identity, extra, back));
}

/**
 * Fix Phase 3.1a - "Re-read COAs from this delivery's documents". Reads every
 * certificate in the delivery's ARCHIVED lab PDFs (the settled copy, same
 * reasoning as reExtractManifestAiAction) with the per-certificate reader,
 * matches each line WITHOUT a lab result (lab id first, then a unique
 * product-name match that the line then shows as "matched by name - verify"),
 * and fills only EMPTY lab results (guarded link; never replaces one, never a
 * destroyed lot). Ambiguous and unmatched lines are named, never guessed.
 * Manager permission (inventory.manage); audited; one timeline event.
 */
export async function rereadDeliveryCoasAction(manifestId: string) {
  const session = await requirePermission("inventory.manage");
  const base = `/admin/inventory/intake/${manifestId}`;
  const { getManifestById } = await import("@/lib/inventory/store");
  const manifest = await getManifestById(manifestId);
  if (!manifest) redirect(`${base}?coa=error&coamsg=${encodeURIComponent("That delivery could not be loaded.")}`);

  const { readDeliveryCoas, attachCertificateToLot } = await import("@/lib/inventory/coa-delivery-store");
  const { listManifestLots, listLotVendorIds } = await import("@/lib/inventory/intake-store");
  const core = await import("@/lib/inventory/coa-bundle-core");

  // Fix Phase 3.4 (F-04-24). Owner, verbatim: "when i click the reread coa in
  // the receiving detail page, i want it to re read every document sent in
  // that email." First every non-lab document: empty unit costs filled by lot
  // id from the invoice, the invoice #, credits / printed total, and a vendor
  // name when the row has none. Then the lab documents, as before.
  const { rereadAllDeliveryDocs, describeRereadAll } = await import("@/lib/inventory/invoice-adjustments-store");
  const all = await rereadAllDeliveryDocs(manifestId, session.userId);
  const allNote = describeRereadAll(all);
  const read = await readDeliveryCoas(manifestId, { recover: true });
  if (read.certs.length === 0) {
    const why = `${allNote} ${core.coaUnreadNote(read.unread) ?? "No lab (COA) documents are on file for this delivery."}`;
    await logManifestEvent(manifestId, "coa_reread", why, session.userId);
    revalidatePath(base);
    redirect(`${base}?coa=nodocs&coamsg=${encodeURIComponent(why.slice(0, 400))}#manifest-lines`);
  }

  const lots = await listManifestLots(manifestId);
  const vendorIdMap = await listLotVendorIds(manifestId);
  const vendorIds = new Map<string, string | null>();
  for (const [k, v] of vendorIdMap ?? new Map()) vendorIds.set(k, v.vendorId);
  const plan = core.planCoaBundle(read.certs, core.lotsForMatch(lots, vendorIds));
  const certByKey = new Map(read.certs.map((c) => [c.key, c]));
  let linked = 0;
  let changed = 0;
  const errors: string[] = [];
  for (const m of plan.matches) {
    const cert = certByKey.get(m.certKey);
    if (!cert) continue;
    const res = await attachCertificateToLot(manifestId, m.lineKey, cert, m.by, m.evidence, session.userId, read.docs.get(cert.docLabel) ?? null);
    if (!res.ok) {
      if (errors.length < 3) errors.push(res.error);
      continue;
    }
    if (res.linked) linked += 1;
    else changed += 1;
  }
  const nameOf = (lotId: string) => lots.find((l) => l.id === lotId)?.product_name ?? "a line";
  const note =
    `${allNote} ` +
    core.coaBundleNote({ docs: read.docs.size - read.unread.length, certs: read.certs, lineCount: lots.length, plan, lineLabel: nameOf }) +
    (changed > 0 ? ` ${changed} line(s) changed while reading (already had a lab result) - left as they were.` : "") +
    (errors.length > 0 ? ` Not saved: ${errors.join("; ")}.` : "") +
    (read.unread.length > 0 ? ` ${core.coaUnreadNote(read.unread)}` : "");
  await logManifestEvent(manifestId, "coa_reread", note, session.userId);
  const { recordAudit } = await import("@/lib/auth/audit");
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "manifest.coa_reread",
    entityType: "inbound_manifest",
    entityId: manifestId,
    before: { linesWithoutLab: lots.filter((l) => !l.lab_result_id).length },
    after: { linked, byName: plan.matches.filter((x) => x.by === "name").length, unmatched: plan.unmatchedLines.length, ambiguous: plan.ambiguous.length, note },
  });
  revalidatePath(base);
  revalidatePath("/admin/inventory/intake");
  redirect(`${base}?coa=reread&coamsg=${encodeURIComponent(note.slice(0, 600))}#manifest-lines`);
}

/**
 * Fix Phase 3.1a - attach ONE certificate (read from this delivery's lab
 * documents) to ONE line, by hand. The form carries the certificate key AND
 * the lab test id that was on screen; a mismatch (the documents read
 * differently now) is refused, never a different certificate. Fills an
 * EMPTY lab result only. Audited as inventory_lot.coa_linked (the lot page's
 * action name) + a delivery timeline event.
 */
export async function attachDeliveryCoaAction(manifestId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const base = `/admin/inventory/intake/${manifestId}`;
  const lotId = String(formData.get("lotId") ?? "").trim();
  const choice = String(formData.get("cert") ?? "").trim();
  const sep = choice.lastIndexOf("|");
  const certKey = sep > 0 ? choice.slice(0, sep) : "";
  const shownId = sep > 0 ? choice.slice(sep + 1) : "";
  const fail = (msg: string): never => redirect(`${base}?coa=error&coamsg=${encodeURIComponent(msg.slice(0, 400))}#manifest-lines`);
  if (!lotId || !certKey || !shownId) fail("Choose a certificate for the line first.");

  const { readDeliveryCoas, attachCertificateToLot } = await import("@/lib/inventory/coa-delivery-store");
  const { pickCertificate } = await import("@/lib/inventory/coa-bundle-core");
  const read = await readDeliveryCoas(manifestId);
  const pick = pickCertificate(read.certs, certKey, shownId);
  if (!pick.ok) return fail(pick.reason);
  const res = await attachCertificateToLot(manifestId, lotId, pick.cert, "manual", "chosen by hand on the receiving page", session.userId, read.docs.get(pick.cert.docLabel) ?? null);
  if (!res.ok) return fail(res.error);
  if (!res.linked) return fail("That line already has a lab result (or changed meanwhile); nothing was replaced.");

  const label = `${shownId}${pick.cert.sampleName ? ` ("${pick.cert.sampleName}")` : ""}`;
  await logManifestEvent(manifestId, "coa_linked_by_hand", `Lab result ${label} attached by hand to one line.`, session.userId);
  const { recordAudit } = await import("@/lib/auth/audit");
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inventory_lot.coa_linked",
    entityType: "inventory_lot",
    entityId: lotId,
    before: { lab_result_id: null },
    after: { lab_result_id: res.labId, labtest_external_identifier: shownId, reused: res.reused, via: "receiving page (emailed certificate)", changes: [`Attached lab result ${shownId}`] },
  });
  revalidatePath(base);
  redirect(`${base}?coa=linked&coamsg=${encodeURIComponent(`Attached ${label}.`)}#manifest-lines`);
}

/* ------------------------------------------------------------------ *
 * Fix Phase 3.2a (G-17 / F-04-4): the vendor_intake@ mailbox check.
 * Owner (verbatim): "If an invoice and manifest don't make it to the table
 * and I know it's in the email account because I have it open and looking
 * at it, I need a way to ask the system to grab the ones it missed or failed
 * to get. ... I want this table to receive every manifest, no exceptions."
 * Every action needs inventory.manage and writes an audit row.
 * ------------------------------------------------------------------ */

const EMAIL_TAB = "/admin/inventory/intake?tab=email";

function backToEmailTab(params: URLSearchParams): never {
  revalidatePath("/admin/inventory/intake");
  redirect(`${EMAIL_TAB}&${params.toString()}#needs-attention`);
}

/** "Check the mailbox now": the 15-minute check, run at once (14 days back). */
export async function checkMailboxNowAction() {
  const session = await requirePermission("inventory.manage");
  const { runReconcile } = await import("@/lib/inbound-email/inbound-reconcile-store");
  const { describeRun } = await import("@/lib/inbound-email/inbound-reconcile-core");
  const r = await runReconcile({ trigger: "manual" });
  const { recordAudit } = await import("@/lib/auth/audit");
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "inbound_email.check_mailbox",
    entityType: "inbound_email_log",
    entityId: null,
    before: null,
    after: { onTable: r.onTable, recovered: r.recovered, recoveredStaged: r.recoveredStaged, deferred: r.deferred, tooNew: r.tooNew, autoRetried: r.autoRetried, errors: r.errors.slice(0, 5) },
  });
  const params = new URLSearchParams();
  params.set(r.configured && r.errors.length === 0 ? "mailcheck" : "mailcheckerr", describeRun(r).slice(0, 600));
  backToEmailTab(params);
}

/** "Try again" on one email that failed / got stuck: fetch it again from where it came from. */
export async function retryInboundEmailAction(logId: string) {
  const session = await requirePermission("inventory.manage");
  const { retryInboundEmail } = await import("@/lib/inbound-email/inbound-reconcile-store");
  const r = await retryInboundEmail(logId, session.userId, "retry");
  const params = new URLSearchParams();
  if (r.ok) {
    const { recordAudit } = await import("@/lib/auth/audit");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inbound_email.retry",
      entityType: "inbound_email_log",
      entityId: logId,
      before: null,
      after: { disposition: r.disposition, staged: r.staged, manifestIds: r.manifestIds },
    });
    params.set(
      r.staged > 0 ? "mailretry" : "mailretryerr",
      r.staged > 0
        ? `Fetched again: ${r.staged} manifest${r.staged === 1 ? "" : "s"} made. It is on the table now.`
        : `Fetched again, but it still did not make a manifest (${r.disposition.replace("_", " ")}): ${r.note}`.slice(0, 600),
    );
  } else {
    params.set("mailretryerr", r.error.slice(0, 600));
  }
  backToEmailTab(params);
}

/** "Resolved": close a failure on purpose, with a reason (audited). */
/**
 * D230 "Reopen and try again": undo Resolved on a failed email (closed by
 * mistake, or before the intake learned its format) and fetch it again.
 */
export async function reopenInboundEmailAction(logId: string) {
  const session = await requirePermission("inventory.manage");
  const { reopenInboundEmail } = await import("@/lib/inbound-email/inbound-reconcile-store");
  const r = await reopenInboundEmail(logId, session.userId);
  const params = new URLSearchParams();
  if (r.ok) {
    const { recordAudit } = await import("@/lib/auth/audit");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inbound_email.reopen",
      entityType: "inbound_email_log",
      entityId: logId,
      before: r.before,
      after: r.retry.ok
        ? { resolved_at: null, disposition: r.retry.disposition, staged: r.retry.staged, manifestIds: r.retry.manifestIds }
        : { resolved_at: null, error: r.retry.error },
    });
    if (r.retry.ok && r.retry.staged > 0) {
      params.set("mailretry", `Reopened and fetched again: ${r.retry.staged} manifest${r.retry.staged === 1 ? "" : "s"} made. It is on the table now.`);
    } else if (r.retry.ok) {
      params.set("mailretryerr", `Reopened and fetched again, but it still did not make a manifest (${r.retry.disposition.replace("_", " ")}): ${r.retry.note}`.slice(0, 600));
    } else {
      params.set("mailretryerr", `Reopened (it is back under Needs attention), but the fetch did not run: ${r.retry.error}`.slice(0, 600));
    }
  } else {
    params.set("mailretryerr", r.error.slice(0, 600));
  }
  backToEmailTab(params);
}

export async function resolveInboundEmailAction(logId: string, formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const { resolveInboundEmail } = await import("@/lib/inbound-email/inbound-reconcile-store");
  const r = await resolveInboundEmail(logId, formData.get("reason"), formData.get("note"), session.userId);
  const params = new URLSearchParams();
  if (r.ok) {
    const { recordAudit } = await import("@/lib/auth/audit");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inbound_email.resolve",
      entityType: "inbound_email_log",
      entityId: logId,
      before: r.before,
      after: r.after,
    });
    params.set("mailresolved", "Marked Resolved. It is off the Needs attention list (the row and its reason stay on the email table).");
  } else {
    params.set("mailresolveerr", r.error.slice(0, 600));
  }
  backToEmailTab(params);
}

/** "Find an email": search the mailbox for the owner's words and pull in what the table does not have. */
export async function findInboundEmailAction(formData: FormData) {
  const session = await requirePermission("inventory.manage");
  const { findAndIngest } = await import("@/lib/inbound-email/inbound-reconcile-store");
  const r = await findAndIngest(formData.get("q"), formData.get("days"), session.userId);
  const params = new URLSearchParams();
  if (r.ok) {
    const { recordAudit } = await import("@/lib/auth/audit");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "inbound_email.find",
      entityType: "inbound_email_log",
      entityId: null,
      before: null,
      after: { query: r.shown, found: r.found, onTable: r.onTable, pulledIn: r.pulledIn, staged: r.staged, retried: r.retried },
    });
    const parts: string[] = [];
    if (r.found === 0) parts.push(`No email in the mailbox matches "${r.shown}". Try the sender's address, a word from the subject, or more days.`);
    else {
      parts.push(`Found ${r.found} email${r.found === 1 ? "" : "s"} matching "${r.shown}".`);
      if (r.pulledIn > 0) parts.push(`Pulled in ${r.pulledIn} the table did not have.`);
      if (r.retried > 0) parts.push(`Fetched ${r.retried} failed one${r.retried === 1 ? "" : "s"} again.`);
      if (r.pulledIn === 0 && r.retried === 0) parts.push("They are all on the table already.");
      parts.push(`${r.staged} made a manifest.`);
    }
    if (r.notes.length > 0) parts.push(`Notes: ${r.notes.join("; ")}`);
    params.set(r.found > 0 && r.notes.length === 0 ? "mailfind" : "mailfinderr", parts.join(" ").slice(0, 700));
  } else {
    params.set("mailfinderr", r.error.slice(0, 600));
  }
  backToEmailTab(params);
}

/**
 * D214 - "add to the repo with a button to attach them all": attach every COA
 * the vendor's kept WCIA transfer links (src/data/wcia-transfers) to the lots
 * of this delivery that have none. Matching is the vendor's own declaration
 * (line inventory id === lot code, exactly); each certificate PDF is fetched
 * with the guarded fetcher, read, and must hold exactly one certificate.
 * Fill-only (never replaces a lab result, never a destroyed lot). Audited per
 * lot (inventory_lot.coa_attached_from_transfer) and once for the delivery.
 */
export async function attachTransferCoasAction(manifestId: string) {
  const session = await requirePermission("inventory.manage");
  const base = `/admin/inventory/intake/${manifestId}`;
  const { attachTransferCoasForManifest } = await import("@/lib/inventory/coa-transfer-bundle-store");
  const core = await import("@/lib/inventory/coa-transfer-bundle-core");
  const { getManifestById } = await import("@/lib/inventory/store");
  const manifest = await getManifestById(manifestId);
  if (!manifest) redirect(`${base}?coa=error&coamsg=${encodeURIComponent("That delivery could not be loaded.")}#manifest-lines`);
  const number = manifest.manifest_number ?? "";

  const out = await attachTransferCoasForManifest(manifestId, session.userId);
  const { recordAudit } = await import("@/lib/auth/audit");
  if (!out.ok) {
    await logManifestEvent(manifestId, core.TRANSFER_COA_EVENT, `COAs from the vendor's transfer not attached: ${out.error}`.slice(0, 2000), session.userId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: core.TRANSFER_COA_MANIFEST_AUDIT,
      entityType: "inbound_manifest",
      entityId: manifestId,
      before: null,
      after: { ok: false, error: out.error },
    });
    redirect(`${base}?coa=error&coamsg=${encodeURIComponent(out.error.slice(0, 400))}#manifest-lines`);
  }
  const done = out as Extract<typeof out, { ok: true }>;
  const note = core.transferCoaNote(number, done.result);
  for (const l of done.linkedLotIds) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: core.TRANSFER_COA_AUDIT,
      entityType: "inventory_lot",
      entityId: l.lotId,
      before: { lab_result_id: null },
      after: {
        lab_result_id: l.labId,
        labtest_id: l.labtestId,
        reused: l.reused,
        matched_by: "the vendor's transfer (line inventory id = lot code)",
        transfer: number,
        changes: [`Attached COA ${l.labtestId} from the vendor's transfer ${number}`],
      },
    });
  }
  await logManifestEvent(manifestId, core.TRANSFER_COA_EVENT, note.slice(0, 2000), session.userId);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: core.TRANSFER_COA_MANIFEST_AUDIT,
    entityType: "inbound_manifest",
    entityId: manifestId,
    before: null,
    after: { ok: true, ...done.result, note },
  });
  revalidatePath(base);
  revalidatePath("/admin/inventory/intake");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/fix-later");
  for (const l of done.linkedLotIds) revalidatePath(`/admin/inventory/${l.lotId}`);
  const kind = done.result.attached > 0 ? "transfer" : "error";
  redirect(`${base}?coa=${kind}&coamsg=${encodeURIComponent(note.slice(0, 600))}#manifest-lines`);
}
