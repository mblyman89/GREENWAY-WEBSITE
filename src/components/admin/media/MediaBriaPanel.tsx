"use client";

/**
 * D300 - BRIA background tools on a Media file's own page. The result is a
 * new Media file; "Open it" goes straight to it.
 */
import { useRouter } from "next/navigation";
import { BriaBackgroundStudio } from "./BriaBackgroundStudio";

export function MediaBriaPanel({ src, title, mediaId }: { src: string; title: string; mediaId: string }) {
  const router = useRouter();
  return (
    <BriaBackgroundStudio
      src={src}
      title={title}
      place="media"
      entityId={mediaId}
      useLabel="Show in Media"
      onUse={() => router.push("/admin/media?q=bria")}
    />
  );
}
