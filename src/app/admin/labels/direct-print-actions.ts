"use server";

/**
 * D289 — direct Brother printing through the shop Pi.
 *
 * The browser draws each unique label at the printer's own dot grid and
 * encodes it as Brother raster lines (brother-raster-core). Here we re-check
 * every byte (checkRasterLines: pixels only, no control codes), add the size /
 * cut / quality commands ourselves and queue the job for the Pi.
 */

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import {
  buildJob,
  describeJob,
  encodeRasterLines,
  fromBase64,
  jobToWire,
  mediaByKey,
  rasterGeometry,
  sanitizeDirectOptions,
  testPatternBitmap,
  type JobPage,
} from "@/lib/printing/brother-raster-core";
import {
  cancelLabelJob,
  getLabelJob,
  getLabelPrinterSettings,
  isLabelAgentOnline,
  queueLabelJob,
  requeueLabelJob,
  updateLabelPrinterSettings,
  type LabelJobStatus,
  type LabelPrinterSettings,
} from "@/lib/printing/label-printer-store";

export type DirectQueueInput = {
  title: string;
  mediaKey: string;
  feedIn: number;
  options: unknown;
  pages: Array<{ raster: string; lines: number; copies: number }>;
};

export type DirectResult = { ok: true; jobId: string; summary: string } | { ok: false; error: string; migrationMissing?: boolean };

export async function queueDirectLabelPrintAction(input: DirectQueueInput): Promise<DirectResult> {
  const session = await requirePermission("inventory.manage");
  const media = mediaByKey(input?.mediaKey);
  if (!media) return { ok: false, error: "Unknown Brother label size." };
  const options = sanitizeDirectOptions(input.options);
  const feedIn = Number(input.feedIn);
  const geo = rasterGeometry(media, Number.isFinite(feedIn) ? feedIn : 1, options.hiRes);
  if (!Array.isArray(input.pages) || input.pages.length === 0 || input.pages.length > 200) return { ok: false, error: "Nothing to print." };
  const pages: JobPage[] = [];
  for (const p of input.pages) {
    const raster = typeof p?.raster === "string" ? fromBase64(p.raster) : null;
    if (!raster) return { ok: false, error: "A label image didn't upload correctly. Try again." };
    if (p.lines !== geo.lines) return { ok: false, error: "Label length changed while sending. Try again." };
    pages.push({ raster, lines: p.lines, copies: Math.floor(Number(p.copies)) || 0 });
  }
  const built = buildJob(media, pages, options);
  if (!built.ok) return { ok: false, error: built.error };
  const summary = describeJob(media, feedIn, options, built.job.labels);
  const res = await queueLabelJob({
    title: String(input.title ?? "Labels"),
    mediaKey: media.key,
    labels: built.job.labels,
    summary,
    payload: jobToWire(built.job),
    queuedBy: session.userId,
  });
  if (!res.ok) return { ok: false, error: res.migrationMissing ? "Direct printing needs migration 0373 (docs/MIGRATIONS_TO_RUN.md)." : res.error, migrationMissing: res.migrationMissing };
  return { ok: true, jobId: res.id, summary };
}

export type DirectStatus = {
  configured: boolean;
  online: boolean;
  host: string | null;
  lastPollAt: string | null;
  printer: LabelPrinterSettings["last_status"];
  migrationMissing: boolean;
};

export async function getDirectPrinterStatusAction(): Promise<DirectStatus> {
  await requirePermission("inventory.manage");
  const s = await getLabelPrinterSettings();
  return {
    configured: !!s?.poll_token && !!s?.printer_host,
    online: isLabelAgentOnline(s?.last_poll_at ?? null),
    host: s?.printer_host ?? null,
    lastPollAt: s?.last_poll_at ?? null,
    printer: s?.last_status ?? null,
    migrationMissing: !s,
  };
}

export async function getDirectJobAction(id: string): Promise<{ status: LabelJobStatus; note: string | null } | null> {
  await requirePermission("inventory.manage");
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const j = await getLabelJob(id);
  return j ? { status: j.status, note: j.error_note } : null;
}

/** One test label at the chosen size (border + cross), built on the server. */
export async function directTestPrintAction(mediaKey: string, feedIn: number, rawOptions: unknown): Promise<DirectResult> {
  const session = await requirePermission("inventory.manage");
  const media = mediaByKey(mediaKey);
  if (!media) return { ok: false, error: "Unknown Brother label size." };
  const options = sanitizeDirectOptions(rawOptions);
  const geo = rasterGeometry(media, feedIn, options.hiRes);
  const raster = encodeRasterLines(testPatternBitmap(geo), media);
  const built = buildJob(media, [{ raster, lines: geo.lines, copies: 1 }], { ...options, cut: options.cut === "none" ? "none" : "each" });
  if (!built.ok) return { ok: false, error: built.error };
  const summary = `Test label · ${describeJob(media, feedIn, options, 1)}`;
  const res = await queueLabelJob({ title: "Test label", mediaKey: media.key, labels: 1, summary, payload: jobToWire(built.job), queuedBy: session.userId });
  if (!res.ok) return { ok: false, error: res.migrationMissing ? "Direct printing needs migration 0373 (docs/MIGRATIONS_TO_RUN.md)." : res.error };
  return { ok: true, jobId: res.id, summary };
}

// ── Equipment → Label printer tab ─────────────────────────────────────────

function hostOk(h: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(h) ? h.split(".").every((p) => Number(p) <= 255) : /^[a-z0-9]([a-z0-9-]{0,62}\.)*[a-z0-9-]{1,63}$/i.test(h);
}

export async function saveLabelPrinterAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const session = await requirePermission("settings.manage");
  const host = String(formData.get("printer_host") ?? "").trim();
  const port = Math.round(Number(formData.get("printer_port") ?? 9100)) || 9100;
  if (host && !hostOk(host)) return { ok: false, error: "Enter the printer's IP address, like 192.168.1.50." };
  if (port < 1 || port > 65535) return { ok: false, error: "Port must be 1–65535 (the Brother uses 9100)." };
  const res = await updateLabelPrinterSettings({ printer_host: host || null, printer_port: port });
  if (!res.ok) return { ok: false, error: res.migrationMissing ? "Run migration 0373 first." : res.error };
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "label_printer.settings_update", entityType: "label_printer_settings", entityId: "1", after: { printer_host: host, printer_port: port } });
  revalidatePath("/admin/equipment");
  return { ok: true };
}

export async function rotateLabelTokenAction(): Promise<{ ok: boolean; token?: string; error?: string }> {
  const session = await requirePermission("settings.manage");
  const token = randomBytes(18).toString("hex");
  const res = await updateLabelPrinterSettings({ poll_token: token });
  if (!res.ok) return { ok: false, error: res.migrationMissing ? "Run migration 0373 first." : res.error };
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "label_printer.token_rotate", entityType: "label_printer_settings", entityId: "1" });
  revalidatePath("/admin/equipment");
  return { ok: true, token };
}

export async function cancelLabelJobAction(id: string): Promise<void> {
  await requirePermission("inventory.manage");
  await cancelLabelJob(id);
  revalidatePath("/admin/equipment");
}

export async function requeueLabelJobAction(id: string): Promise<void> {
  await requirePermission("inventory.manage");
  await requeueLabelJob(id);
  revalidatePath("/admin/equipment");
}
