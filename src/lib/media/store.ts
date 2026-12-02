/**
 * src/lib/media/store.ts
 *
 * Server-side media library service (split delivery model — migration 0012):
 *   • PUBLIC `media` bucket  → website-facing imagery (logos, banners, hero /
 *     carousel, blog covers, product images). Served via the public CDN
 *     endpoint with stable, cacheable URLs.
 *   • PRIVATE `media-private` bucket → restricted documents (newsletter PDFs and
 *     any future private files). Served ONLY through short-lived signed URLs.
 *
 * This is the industry-standard approach (Wix / Squarespace / Shopify): public
 * read for content meant to be displayed, signed URLs for restricted files.
 */
import "server-only";
import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured, supabaseUrl } from "@/lib/supabase/env";
import type { MediaAsset } from "@/lib/supabase/types";
import { probeImageDimensions } from "./image-dimensions";
import { usageEntityId } from "@/lib/ai/kb/writeback-text-core";
import { makeBlurDataUrl, saveBlurForAsset } from "./blur-server";
import { optimizeImageBuffer } from "./image-optimize-server";
import { contentHashFromStorageKey, isMissingColumn, isUniqueViolation } from "./provenance-core";

/** Public bucket for site imagery (public = true after migration 0012). */
const MEDIA_BUCKET = "media";
/** USAGE-2: content-hashed keys are immutable → cache for one year (seconds, as storage-js expects a string). */
export const MEDIA_UPLOAD_CACHE_CONTROL_SECONDS = "31536000";
/** Private bucket for restricted documents (newsletter PDFs, etc.). */
export const MEDIA_PRIVATE_BUCKET = "media-private";

/**
 * Stable public CDN URL for an image stored in the public `media` bucket. Only
 * valid once the bucket is public (migration 0012); before that the endpoint
 * 400s, which is exactly the blank-thumbnail bug this migration fixes.
 */
export function publicUrlForKey(storageKey: string): string | null {
  if (!supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/${MEDIA_BUCKET}/${storageKey}`;
}

/**
 * Mint a short-lived signed URL for a restricted file in the PRIVATE bucket
 * (e.g. a newsletter PDF). Default expiry 1 hour. Returns null if storage is
 * not configured or signing fails.
 */
export async function signedUrlForPrivateKey(
  storageKey: string,
  expiresInSeconds = 60 * 60,
): Promise<string | null> {
  if (!isSupabaseServiceConfigured) return null;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(MEDIA_PRIVATE_BUCKET)
      .createSignedUrl(storageKey, expiresInSeconds);
    if (error || !data) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export type UploadMediaInput = {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  altText?: string;
  title?: string;
  description?: string;
  usageType?: string; // canonical purpose id (see taxonomy.ts)
  tags?: string[];
  uploadedBy: string | null;
  status?: "draft" | "published";
  /** Provenance, e.g. `crawl:<url>` for harvested images (Slice H3). */
  source?: string;
  /** e.g. "pending-review" for harvested images awaiting a rights check. */
  licenseStatus?: string;
  /** R54: false = store the bytes exactly as given (default: web-optimise big JPEG/PNG/WebP). */
  optimize?: boolean;
};

/**
 * D221 M2: the live row already holding this file, or null. Looks by exact
 * storage key first (works before and after 0352), then by content_hash
 * (0352; same bytes saved under another folder). Archived copies never count.
 */
export async function findLiveMediaForKey(storageKey: string): Promise<MediaAsset | null> {
  const admin = createSupabaseAdminClient();
  const byKey = await admin
    .from("media_assets")
    .select("*")
    .eq("storage_key", storageKey)
    .neq("status", "archived")
    .order("created_at", { ascending: true })
    .limit(1);
  const hit = (byKey.data as MediaAsset[] | null)?.[0];
  if (hit) return hit;
  const hash = contentHashFromStorageKey(storageKey);
  if (!hash) return null;
  const byHash = await admin
    .from("media_assets")
    .select("*")
    .eq("content_hash", hash)
    .neq("status", "archived")
    .order("created_at", { ascending: true })
    .limit(1);
  if (byHash.error && isMissingColumn(byHash.error)) return null; // 0352 not applied yet
  return (byHash.data as MediaAsset[] | null)?.[0] ?? null;
}

export async function uploadMedia(rawInput: UploadMediaInput): Promise<MediaAsset> {
  return (await uploadMediaDetailed(rawInput)).asset;
}

/**
 * D221 M2: upload, or reuse the row that already holds these exact bytes.
 *
 * Why this exists: the menu saves looked for an existing copy by the hash of
 * the DOWNLOADED bytes, but the file is stored under the hash of the
 * web-optimised (WebP) bytes - so the look-up missed and every re-save of the
 * same menu picture inserted another row for the same file. Dedupe now
 * happens here, on the key that is actually stored, and a racing second save
 * that hits 0352's unique index re-reads the winner instead of failing.
 */
export async function uploadMediaDetailed(
  rawInput: UploadMediaInput,
): Promise<{ asset: MediaAsset; deduped: boolean }> {
  const admin = createSupabaseAdminClient();
  // R54 Slice A: one web-ready master (WebP, ≤ 3840 px) for every upload path
  // that goes through here. Skips GIF/SVG/PDF; any failure keeps the original.
  let input = rawInput;
  if (rawInput.optimize !== false && rawInput.mimeType.startsWith("image/")) {
    const opt = await optimizeImageBuffer({ buffer: rawInput.buffer, mime: rawInput.mimeType, filename: rawInput.filename });
    if (opt) input = { ...rawInput, buffer: opt.buffer, mimeType: opt.mime, filename: opt.filename };
  }
  const hash = crypto.createHash("sha256").update(input.buffer).digest("hex");
  const ext = extFromFilename(input.filename) || extFromMime(input.mimeType);
  const folder = input.usageType ? input.usageType.replace(/[^a-z0-9-]/gi, "-") : "uploads";
  const storageKey = `${folder}/${hash.slice(0, 16)}-${sanitize(input.filename)}${ext && !input.filename.toLowerCase().endsWith(ext) ? ext : ""}`;

  // USAGE-2: the storage key embeds the content hash, so the bytes behind a
  // given URL never change — a new image always gets a new key. Tell the
  // Storage CDN (and browsers) to hold it for a year instead of storage-js's
  // default 1 hour, so repeat views of menu/brand photos are served from the
  // CDN edge rather than re-egressing from the bucket every hour.
  const already = await findLiveMediaForKey(storageKey);
  if (already) return { asset: already, deduped: true };

  const { error: upErr } = await admin.storage.from(MEDIA_BUCKET).upload(storageKey, input.buffer, {
    contentType: input.mimeType,
    upsert: true,
    cacheControl: MEDIA_UPLOAD_CACHE_CONTROL_SECONDS,
  });
  if (upErr) throw new Error(`Storage upload failed: ${upErr.message}`);

  // Probe pixel dimensions for raster images (dependency-free header parse).
  const dims = input.mimeType.startsWith("image/")
    ? probeImageDimensions(input.buffer, input.mimeType)
    : null;

  const { data, error } = await admin
    .from("media_assets")
    .insert({
      storage_key: storageKey,
      public_url: publicUrlForKey(storageKey),
      filename: input.filename,
      mime_type: input.mimeType,
      size_bytes: input.buffer.length,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      alt_text: input.altText ?? null,
      title: input.title ?? input.filename,
      description: input.description ?? null,
      usage_type: input.usageType ?? null,
      tags: input.tags ?? [],
      status: input.status ?? "draft",
      source: input.source ?? null,
      license_status: input.licenseStatus ?? null,
      uploaded_by: input.uploadedBy,
    })
    .select("*")
    .single();
  if (error && isUniqueViolation(error)) {
    // Another save of the same file won the race (0352 unique content_hash).
    const winner = await findLiveMediaForKey(storageKey);
    if (winner) return { asset: winner, deduped: true };
  }
  if (error || !data) throw new Error(`media_assets insert failed: ${error?.message}`);
  // R45-S2: tiny blur preview for banners (best-effort, separate UPDATE so a
  // database without migration 0266 still accepts the upload unchanged).
  const blur = await makeBlurDataUrl(input.buffer, input.mimeType);
  if (blur) await saveBlurForAsset((data as MediaAsset).id, blur);
  return { asset: data as MediaAsset, deduped: false };
}

/**
 * R44: add the Media Library row for a file the BROWSER uploaded straight to
 * Storage (bypassing Vercel's 4.5 MB Function body cap). The caller has already
 * verified the object exists with the declared size + type; this only inserts
 * the catalogue row, mirroring uploadMedia's columns exactly.
 */
export type RegisterUploadedMediaInput = {
  storageKey: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  altText?: string;
  title?: string;
  usageType?: string;
  tags?: string[];
  uploadedBy: string | null;
  status?: "draft" | "published";
  description?: string;
};

export async function registerUploadedMedia(input: RegisterUploadedMediaInput): Promise<MediaAsset> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("media_assets")
    .insert({
      storage_key: input.storageKey,
      public_url: publicUrlForKey(input.storageKey),
      filename: input.filename,
      mime_type: input.mimeType,
      size_bytes: input.sizeBytes,
      width: input.width,
      height: input.height,
      alt_text: input.altText ?? null,
      title: input.title ?? input.filename,
      description: input.description ?? null,
      usage_type: input.usageType ?? null,
      tags: input.tags ?? [],
      status: input.status ?? "draft",
      source: "upload:direct",
      license_status: null,
      uploaded_by: input.uploadedBy,
    })
    .select("*")
    .single();
  if (error && isUniqueViolation(error)) {
    // D221 M2: this exact file is already in the library - reuse that row.
    const existing = await findLiveMediaForKey(input.storageKey);
    if (existing) return existing;
  }
  if (error || !data) throw new Error(`media_assets insert failed: ${error?.message}`);
  return data as MediaAsset;
}

export async function listMedia(opts?: { usageType?: string; status?: string; limit?: number }): Promise<MediaAsset[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  let q = admin.from("media_assets").select("*").order("created_at", { ascending: false }).limit(opts?.limit ?? 200);
  if (opts?.usageType) q = q.eq("usage_type", opts.usageType);
  if (opts?.status) q = q.eq("status", opts.status);
  const { data } = await q;
  return (data as MediaAsset[] | null) ?? [];
}

/**
 * D298: search the WHOLE published library by words (title, file name, alt
 * text, description, usage), newest first. Pickers only get the latest 200
 * up front; this finds anything older.
 */
export function mediaSearchTerm(q: unknown): string {
  return String(q ?? "").replace(/[,()%*_\\'"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
export async function searchMedia(q: string, opts?: { limit?: number; imagesOnly?: boolean }): Promise<MediaAsset[]> {
  const term = mediaSearchTerm(q);
  if (!isSupabaseServiceConfigured || term.length < 2) return [];
  const admin = createSupabaseAdminClient();
  const like = `%${term}%`;
  let query = admin
    .from("media_assets")
    .select("*")
    .eq("status", "published")
    .or(["title", "filename", "alt_text", "description", "usage_type"].map((c) => `${c}.ilike.${like}`).join(","))
    .order("created_at", { ascending: false })
    .limit(Math.min(120, opts?.limit ?? 60));
  if (opts?.imagesOnly) query = query.like("mime_type", "image/%");
  const { data } = await query;
  return (data as MediaAsset[] | null) ?? [];
}

/**
 * Batch-resolve a set of media asset ids to their public URLs. Returns a Map
 * keyed by media id; ids without a published/known asset are simply absent.
 * Used by visual grids (products) to render thumbnails without N+1 queries.
 */
export async function resolveMediaUrls(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0 || !isSupabaseServiceConfigured) return out;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("media_assets")
    .select("id, storage_key")
    .in("id", unique);
  for (const row of (data as { id: string; storage_key: string }[] | null) ?? []) {
    const url = publicUrlForKey(row.storage_key);
    if (url) out.set(row.id, url);
  }
  return out;
}

export async function getMedia(id: string): Promise<MediaAsset | null> {
  if (!isSupabaseServiceConfigured) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("media_assets").select("*").eq("id", id).maybeSingle();
  return (data as MediaAsset | null) ?? null;
}

export async function setMediaStatus(id: string, status: "draft" | "published" | "archived"): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("media_assets").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateMediaMeta(
  id: string,
  meta: { alt_text?: string; title?: string; description?: string; tags?: string[]; usage_type?: string },
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("media_assets").update(meta).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Record that an asset is used by an entity (vendor/brand/etc.) at a field. */
export async function recordUsage(mediaAssetId: string, entityType: string, rawEntityId: string, fieldKey: string): Promise<void> {
  // Vendor-menu KB identities are NUL-joined; PostgreSQL text refuses U+0000,
  // so these inserts used to fail silently (2026-11-04). Store "a/b/c" instead.
  const entityId = usageEntityId(rawEntityId);
  const admin = createSupabaseAdminClient();
  // Clear any prior usage for this exact slot, then record the new one.
  await admin.from("media_usages").delete().match({ entity_type: entityType, entity_id: entityId, field_key: fieldKey });
  await admin.from("media_usages").insert({ media_asset_id: mediaAssetId, entity_type: entityType, entity_id: entityId, field_key: fieldKey });
}

/** SLICE 71: clear the usage ledger for a slot (e.g. a product removed its last image). */
export async function clearUsage(entityType: string, rawEntityId: string, fieldKey: string): Promise<void> {
  const entityId = usageEntityId(rawEntityId);
  const admin = createSupabaseAdminClient();
  await admin.from("media_usages").delete().match({ entity_type: entityType, entity_id: entityId, field_key: fieldKey });
}

export async function whereUsed(mediaAssetId: string): Promise<{ entity_type: string; entity_id: string; field_key: string | null }[]> {
  if (!isSupabaseServiceConfigured) return [];
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("media_usages")
    .select("entity_type, entity_id, field_key")
    .eq("media_asset_id", mediaAssetId);
  return (data as { entity_type: string; entity_id: string; field_key: string | null }[] | null) ?? [];
}

export async function countMedia(): Promise<{ total: number; published: number }> {
  if (!isSupabaseServiceConfigured) return { total: 0, published: 0 };
  const admin = createSupabaseAdminClient();
  const [{ count: total }, { count: published }] = await Promise.all([
    admin.from("media_assets").select("id", { count: "exact", head: true }),
    admin.from("media_assets").select("id", { count: "exact", head: true }).eq("status", "published"),
  ]);
  return { total: total ?? 0, published: published ?? 0 };
}

function sanitize(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 60) || "asset";
}
function extFromFilename(name: string): string {
  const m = name.toLowerCase().match(/\.(png|jpe?g|webp|gif|svg|pdf)$/);
  return m ? `.${m[1]}` : "";
}
function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/svg+xml": ".svg",
    "application/pdf": ".pdf",
  };
  return map[mime] ?? "";
}
