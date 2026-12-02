"use server";

/**
 * D298: "make it easier to search for images from my media library".
 * Image pickers only get the newest pictures up front; this searches the
 * whole published library by words (title, file name, alt text, description).
 */
import { requireStaff } from "@/lib/auth/session";
import { publicUrlForKey, searchMedia } from "@/lib/media/store";
import type { MediaChoice } from "@/components/admin/ContentImageField";

export async function searchMediaLibraryAction(q: string, allowVideo = false): Promise<MediaChoice[]> {
  await requireStaff();
  const rows = await searchMedia(q, { limit: 60, imagesOnly: !allowVideo }).catch(() => []);
  return rows
    .filter((a) => {
      const m = a.mime_type ?? "";
      return m.startsWith("image/") || (allowVideo && m.startsWith("video/"));
    })
    .map((a) => ({ id: a.id, url: publicUrlForKey(a.storage_key) ?? a.public_url ?? "", title: a.title ?? a.filename ?? "Image", usageType: a.usage_type ?? null, mimeType: a.mime_type ?? null }))
    .filter((m) => m.url);
}
