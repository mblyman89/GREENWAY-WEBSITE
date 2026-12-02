import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs } from "@/components/admin/ux";
import { Button } from "@/components/admin/ui";
import { getMedia, whereUsed, publicUrlForKey } from "@/lib/media/store";
import { isAiConfigured } from "@/lib/ai/provider";
import { MediaMetaEditor } from "@/components/admin/media/MediaMetaEditor";
import {
  updateMediaMetaAction,
  setMediaStatusAction,
  deleteMediaAction,
  suggestMediaAltAction,
  suggestMediaMetaAction,
  suggestMediaAllAction,
  suggestProductLinksAction,
  acceptProductLinkAction,
  rejectProductLinkAction,
  routeLogoForReviewAction,
  pendingProductLinks,
} from "../actions";
import { ProductLinkPanel } from "@/components/admin/media/ProductLinkPanel";
import { describeAssetNowAction, reviewMediaAction } from "../ai-actions";
import { pickListParams, withListParams } from "@/lib/media/return-state-core";
import { MediaDetailV2 } from "@/components/admin/media/MediaDetailV2";
import { MediaBriaPanel } from "@/components/admin/media/MediaBriaPanel";
import { setAutoPublishAction, toggleCollectionItemAction } from "../library-actions";
import { loadCollections, loadCollectionsForMedia, loadDuplicates, loadMediaByIds, loadSimilar } from "@/lib/media/library-v2-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

function isImage(mime: string | null): boolean {
  return Boolean(mime && mime.startsWith("image/"));
}

function prettyBytes(n: number | null): string {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function MediaDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string; note?: string; q?: string; status?: string; usage?: string }>;
}) {
  await requirePermission("media.manage");
  const { id } = await params;
  const sp = await searchParams;
  const { saved, error, note } = sp;
  // H12d: the library's filter state rides along in the URL — the back link
  // returns to the exact filtered view, and every form round-trips it via
  // returnTo so saving/publishing never loses the filters.
  const listParams = pickListParams(sp);
  const backHref = withListParams("/admin/media", listParams);
  const selfHref = withListParams(`/admin/media/${id}`, listParams);

  const asset = await getMedia(id);
  if (!asset) notFound();

  const url = publicUrlForKey(asset.storage_key);
  const usages = await whereUsed(id);
  const inUse = usages.length > 0;

  // H10d: pending drafts-only product-link suggestions for this asset.
  const pendingLinks = (await pendingProductLinks(id)).map((p) => ({
    suggestionId: p.suggestion.id,
    productId: p.productId,
    productName: p.productName,
    brandSlug: p.brandSlug,
    score: p.score,
    reasons: p.reasons,
  }));
  const hasLogoReviewTag = (asset.tags ?? []).includes("needs-logo-review");

  // D221 M7: similar pictures, duplicate copies, collections, vendor + publisher names.
  const [similar, duplicates, colls, memberOf, names] = await Promise.all([
    loadSimilar(asset.id, 24),
    loadDuplicates(asset.id, asset.canonical_id ?? null),
    loadCollections(),
    loadCollectionsForMedia(asset.id),
    (async () => {
      if (!isSupabaseServiceConfigured) return { vendor: null as string | null, publisher: null as string | null, error: null as string | null };
      const admin = createSupabaseAdminClient();
      const [v, p] = await Promise.all([
        asset.vendor_id ? admin.from("vendors").select("display_name").eq("id", asset.vendor_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        asset.published_by ? admin.from("staff_profiles").select("full_name,email").eq("id", asset.published_by).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      const pd = p.data as { full_name: string | null; email: string } | null;
      return {
        vendor: (v.data as { display_name: string } | null)?.display_name ?? null,
        publisher: pd ? pd.full_name || pd.email : null,
        error: v.error?.message ?? p.error?.message ?? null,
      };
    })(),
  ]);
  const similarRows = await loadMediaByIds(similar.hits.map((h) => h.media_id));
  const v2Error = similar.error || duplicates.error || colls.error || memberOf.error || names.error || similarRows.error;

  return (
    <div>
      <AdminPageHeader
        title={asset.title || asset.filename}
        subtitle="Edit metadata, control visibility, and review where this asset is used."
        // H13a: breadcrumb + back link both return to the FILTERED library
        // (backHref carries q/status/usage), so the in-page back button and the
        // breadcrumb behave like the browser back button did.
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Media Library", href: backHref },
              { label: asset.title || asset.filename },
            ]}
          />
        }
        action={
          <Link
            href={backHref}
            className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 hover:border-[var(--admin-accent)] hover:text-white"
          >
            ← Back to library
          </Link>
        }
      />

      <div className="space-y-6 px-5 py-6 sm:px-8">
        {saved && (
          <div className="rounded-lg border border-[var(--admin-accent)]/40 bg-[var(--admin-accent)]/10 px-4 py-2 text-sm text-[var(--admin-accent)]">{note || "Saved."}</div>
        )}
        {error && (
          <div className="rounded-lg border border-[var(--admin-orange)]/40 bg-[var(--admin-orange)]/10 px-4 py-2 text-sm text-[var(--admin-orange)]">{error}</div>
        )}

        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          {/* Preview + status */}
          <div className="space-y-4">
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black p-3">
              {isImage(asset.mime_type) && url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={url} alt={asset.alt_text ?? ""} className="h-full w-full object-contain" />
              ) : asset.mime_type?.startsWith("video/") && url ? (
                // R44: full player for staff (controls; never autoplays here).
                <video src={url} controls muted playsInline preload="metadata" className="h-full w-full object-contain" />
              ) : (
                <span className="text-6xl">{asset.mime_type === "application/pdf" ? "📄" : "🗂"}</span>
              )}
            </div>

            <dl className="space-y-1 rounded-xl border border-white/10 bg-[#0a0a0a] p-4 text-xs text-white/60">
              <div className="flex justify-between"><dt>Filename</dt><dd className="truncate pl-2 text-white/80">{asset.filename}</dd></div>
              <div className="flex justify-between"><dt>Type</dt><dd className="text-white/80">{asset.mime_type ?? "—"}</dd></div>
              <div className="flex justify-between"><dt>Size</dt><dd className="text-white/80">{prettyBytes(asset.size_bytes)}</dd></div>
              {asset.width && asset.height ? (
                <div className="flex justify-between"><dt>Dimensions</dt><dd className="text-white/80">{asset.width} × {asset.height}px</dd></div>
              ) : null}
              <div className="flex justify-between"><dt>Status</dt><dd className="font-semibold text-white/80">{asset.status}</dd></div>
              {url && (
                <div className="pt-2">
                  <a href={url} target="_blank" rel="noreferrer" className="text-[var(--admin-accent)] hover:underline">Open public URL ↗</a>
                </div>
              )}
            </dl>

            {/* Status controls */}
            <form action={setMediaStatusAction} className="flex flex-wrap gap-2 rounded-xl border border-white/10 bg-[#0a0a0a] p-4">
              <input type="hidden" name="id" value={asset.id} />
              <input type="hidden" name="returnTo" value={selfHref} />
              <span className="w-full text-xs font-medium text-white/50">Visibility</span>
              <Button type="submit" name="status" value="published" variant="confirm" size="sm">Publish</Button>
              <Button type="submit" name="status" value="draft" variant="neutral" size="sm">Draft</Button>
              <Button type="submit" name="status" value="archived" variant="neutral" size="sm">Archive</Button>
            </form>
          </div>

          {/* Metadata form */}
          <div className="space-y-6">
            <MediaMetaEditor
              id={asset.id}
              initial={{
                title: asset.title ?? "",
                description: asset.description ?? "",
                alt_text: asset.alt_text ?? "",
                usage_type: asset.usage_type ?? "",
                tags: (asset.tags ?? []).join(", "),
              }}
              mimeType={asset.mime_type}
              filename={asset.filename}
              aiEnabled={isAiConfigured}
              formAction={updateMediaMetaAction}
              suggestAlt={suggestMediaAltAction}
              suggestMeta={suggestMediaMetaAction}
              suggestAll={suggestMediaAllAction}
            />

            {/* D221 M3/M4: the AI closer look + the review decision for this picture */}
            <div className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5 text-sm">
              <p className="font-semibold text-white">AI closer look</p>
              <p className="mt-1 text-xs text-white/50">
                Status: <span className="text-white/80">{asset.ai_status ?? "pending"}</span>
                {asset.seo_title ? <> · SEO title: <span className="text-white/80">{asset.seo_title}</span></> : null}
              </p>
              {asset.ai_caption ? <p className="mt-2 text-white/70">{asset.ai_caption}</p> : null}
              {asset.ai_description ? <p className="mt-1 text-xs text-white/50">{asset.ai_description}</p> : null}
              {isImage(asset.mime_type) && isAiConfigured && (
                <form action={describeAssetNowAction} className="mt-3">
                  <input type="hidden" name="id" value={asset.id} />
                  <input type="hidden" name="return_to" value={selfHref} />
                  <Button type="submit" variant="neutral" size="sm">Describe now</Button>
                  <span className="ml-2 text-[11px] text-white/40">Fills alt text and SEO; never overwrites what a person typed.</span>
                </form>
              )}
              {(asset.review_state === "needs_review" || asset.review_state === "rejected") && (
                <form action={reviewMediaAction} className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] p-3">
                  <input type="hidden" name="id" value={asset.id} />
                  <input type="hidden" name="return_to" value={selfHref} />
                  <span className="w-full text-xs text-[var(--admin-gold)]">
                    {asset.review_state === "rejected" ? "Rejected (kept, never deleted)." : asset.review_note ?? "Waiting for review."}
                  </span>
                  <Button type="submit" name="decision" value="accept" variant="confirm" size="sm">{asset.review_state === "rejected" ? "Un-reject" : "Looks right"}</Button>
                  {asset.review_state === "needs_review" && (
                    <>
                      <Button type="submit" name="decision" value="product" variant="neutral" size="sm">It&apos;s a product photo</Button>
                      <Button type="submit" name="decision" value="logo" variant="neutral" size="sm">It&apos;s a logo</Button>
                      <Button type="submit" name="decision" value="reject" variant="danger" size="sm">Reject</Button>
                    </>
                  )}
                </form>
              )}
            </div>

            {/* D300: BRIA background tools (RMBG 2.0 cut-out, product, shadow, packshot, new / blurred background, crop, remove subject) */}
            {isImage(asset.mime_type) && url && asset.mime_type !== "image/svg+xml" ? (
              <MediaBriaPanel src={url} title={asset.title ?? asset.filename ?? "Picture"} mediaId={asset.id} />
            ) : null}

            {/* D221 M5 + M7: SEO/AI fields with badges, provenance + undo, duplicates, similar, collections */}
            <MediaDetailV2
              asset={asset}
              selfHref={selfHref}
              vendorName={names.vendor}
              publishedByName={names.publisher}
              similar={similar.hits}
              similarRows={similarRows.rows}
              duplicates={duplicates}
              collections={colls.collections}
              memberOf={memberOf.ids}
              readError={v2Error}
              autoPublishAction={setAutoPublishAction}
              collectionAction={toggleCollectionItemAction}
            />

            {/* H10d: product-link drafts + logo-validation routing */}
            <ProductLinkPanel
              mediaId={asset.id}
              usageType={asset.usage_type}
              pending={pendingLinks}
              hasLogoReviewTag={hasLogoReviewTag}
              suggestLinks={suggestProductLinksAction}
              acceptAction={acceptProductLinkAction}
              rejectAction={rejectProductLinkAction}
              routeLogoAction={routeLogoForReviewAction}
            />

            {/* Where used */}
            <div className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5">
              <p className="text-sm font-semibold text-white">Where used</p>
              {inUse ? (
                <ul className="mt-3 space-y-1.5 text-sm text-white/70">
                  {usages.map((u, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-white/60">{u.entity_type}</span>
                      <span className="text-white/50">{u.field_key ?? "—"}</span>
                      {u.entity_type === "vendor" && (
                        <Link href={`/admin/vendors/${u.entity_id}`} className="text-[var(--admin-accent)] hover:underline">view vendor →</Link>
                      )}
                      {u.entity_type === "menu_card_fallback" && (
                        <Link href={`/admin/menu-card-fallbacks#cat-${encodeURIComponent(u.entity_id)}`} className="text-[var(--admin-accent)] hover:underline">
                          {u.entity_id} menu card fallback →
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-white/40">Not used anywhere yet — safe to delete.</p>
              )}
            </div>

            {/* Delete */}
            <form action={deleteMediaAction} className="rounded-xl border border-[var(--admin-orange)]/20 bg-[var(--admin-orange)]/5 p-5">
              <input type="hidden" name="id" value={asset.id} />
              <input type="hidden" name="returnTo" value={backHref} />
              <p className="text-sm font-semibold text-[var(--admin-orange)]">Danger zone</p>
              <p className="mt-1 text-xs text-white/50">
                {inUse
                  ? "This asset is in use and cannot be deleted. Replace it on the linked entity first."
                  : "Permanently remove this asset and its file. This cannot be undone."}
              </p>
              <Button type="submit" disabled={inUse} variant="danger" className="mt-3">
                Delete asset
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
