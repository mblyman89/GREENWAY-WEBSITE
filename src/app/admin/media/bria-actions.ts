"use server";

/**
 * D300 - BRIA background studio actions (every studio + the Media library).
 * The result is always a NEW Media file; the original is kept.
 */
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { isBriaConfigured, rmbgStatus, runBria, type BriaOut, type RmbgEngine, type RmbgStatus } from "@/lib/media/bria-server";
import { BRIA_TOOLS, type BriaTool } from "@/lib/media/bria-core";

export type BriaPlace = "newsletter" | "print" | "banner" | "merch" | "media";

const PLACES: Record<BriaPlace, { usageType: string; tags: string[]; entityType: string }> = {
  newsletter: { usageType: "newsletter", tags: ["newsletter"], entityType: "blog_post" },
  print: { usageType: "banner", tags: ["print-studio"], entityType: "print_design" },
  banner: { usageType: "banner", tags: ["banner-studio"], entityType: "banner_design" },
  merch: { usageType: "merch", tags: ["merch", "merch-art"], entityType: "merch_design" },
  media: { usageType: "other", tags: ["media-library"], entityType: "media_asset" },
};

export async function briaReadyAction(): Promise<boolean> {
  await requirePermission("content.edit");
  return isBriaConfigured();
}

/** D301: which RMBG 2.0 engines are on (free Space / paid API) and whether HF_TOKEN is set. */
export async function briaStatusAction(): Promise<RmbgStatus> {
  await requirePermission("content.edit");
  return rmbgStatus();
}

export async function briaRunAction(p: { tool: BriaTool; url: string; opts?: unknown; title?: string; place: BriaPlace; entityId?: string; engine?: RmbgEngine | null }): Promise<BriaOut> {
  const session = await requirePermission("content.edit");
  const place = PLACES[p?.place] ? p.place : "media";
  const cfg = PLACES[place];
  const tool = (BRIA_TOOLS.some((t) => t.key === p?.tool) ? p.tool : "cutout") as BriaTool;
  const out = await runBria({
    tool,
    url: String(p?.url ?? ""),
    opts: p?.opts,
    title: String(p?.title ?? "Picture").slice(0, 90),
    feature: `${place}.bria.${tool}`,
    usageType: cfg.usageType,
    tags: cfg.tags,
    entityType: cfg.entityType,
    entityId: String(p?.entityId ?? place).slice(0, 80),
    actorId: session.userId,
    actorEmail: session.email,
    engine: p?.engine === "free" || p?.engine === "paid" ? p.engine : null,
  });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: `media.bria.${tool}`, entityType: cfg.entityType, entityId: String(p?.entityId ?? place).slice(0, 80), after: { ok: out.ok, place, mediaId: out.ok ? out.mediaId : null } }).catch(() => {});
  return out;
}
